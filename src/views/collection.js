// Collection: every resource you've saved.
//   · four layouts: Gallery (a tidy masonry grid with names), Float, Ring and Scatter (freer, picture-only).
//     Ring is one big flat circle of small pictures; scrolling the page turns it one piece at a time.
//   · search, filters (type, favourites/aquarium/…, groups, tags: pick several), five sorts
//   · Select mode: tick resources, then favourite / group / board / category / tags / aquarium / delete them all at once
//   · "Rediscover": something you saved a while ago and haven't opened since; "Surprise me": open a random one
// Every resource is one "tile" element that stays on the page; a layout only MOVES the tiles,
// so switching layouts (or filtering) animates smoothly.
import { app, onChange, el, toast, removeResources, reload } from "../app.js";
import { CATEGORIES, CATEGORY_LABELS, saveResource, saveRecord } from "../store.js";
import { preview } from "../ui/preview.js";
import { ask } from "../ui/ask.js";

// ── Values to tweak ──
const DEFAULT_VIEW = "gallery";
const VIEW_KEY = "fetch-collection-view";   // remembers the layout you picked
const GALLERY_COL = 220;     // ideal gallery column width (px); the number of columns follows the screen
const GAP = 16;              // space between tiles (px)
const FREE_SIZE = [110, 190];      // smallest and largest tile in Float / Ring (px)
const SCATTER_SIZE = [130, 250];   // smallest and largest piece in the Scatter pile (px)
const SCATTER_TILT = 50;           // Scatter: pieces are turned up to half this many degrees either way
const PILE_DENSITY = 0.38;         // Scatter: how tightly the pile packs (smaller = more overlap)
// Ring (a flat circle that turns as you scroll)
const RING_STEP_PX = 140;    // how far you scroll to turn the circle by one piece
const RING_MIN_SLOTS = 16;   // with fewer pieces than this, they repeat round the circle so it's always full
const RING_MARGIN = 60;      // space between the circle and the stage edge (px); shrinks on narrow screens
const RING_SIZE = [36, 104]; // smallest and largest size of one picture (px); it follows the circle's size
const RING_CURRENT = 1.25;   // the piece at the top (the one named in the middle) is this much bigger
const TOP_TAGS = 16;         // how many tags are offered as filters
const REDISCOVER_DAYS = 3;   // a resource has to be at least this old (and not opened since) to be rediscovered
const QUICK = [              // the "Show" filters: [id, label, test]
  ["fav", "Favourites", (i) => i.favorite],
  ["tank", "In aquarium", (i) => i.in_aquarium],
  ["viewed", "Viewed this week", (i) => Date.now() - (i.viewed_at || 0) < 7 * 864e5],
  ["upload", "My uploads", (i) => i.origin === "upload" || i.origin === "capture"],
  ["web", "From the web", (i) => i.origin === "web" || i.origin === "extension" || i.origin === "link"],
];

const $ = (id) => document.getElementById(id);
const stage = $("stage"), search = $("collection-search"), sort = $("collection-sort");
const filters = { categories: new Set(), quick: new Set(), groups: new Set(), tags: new Set() };
let view = DEFAULT_VIEW;
try { view = localStorage.getItem(VIEW_KEY) || DEFAULT_VIEW; } catch { /* storage blocked: fine */ }
if (!["gallery", "float", "ring", "scatter"].includes(view)) view = DEFAULT_VIEW;   // e.g. the old "Tilt" layout
let selecting = false;
const selected = new Set();
const tiles = new Map();      // resource id → { el, item, ratio }
const ratios = new Map();     // resource id → picture width / height, learned when it loads
const hash = (text) => [...String(text)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const rand = (id, salt) => (hash(id + salt) % 1000) / 1000;   // a "random" number that is always the same for this resource

// ── Which resources are shown, in which order ──
function matches(item) {
  const q = search.value.trim().toLowerCase();
  if (filters.categories.size && !filters.categories.has(item.category)) return false;
  for (const id of filters.quick) if (!QUICK.find((x) => x[0] === id)[2](item)) return false;
  if (filters.groups.size && !(item.groups || []).some((g) => filters.groups.has(g))) return false;
  for (const t of filters.tags) if (!(item.tags || []).includes(t)) return false;
  if (q && ![item.title, item.notes, item.source_name, item.source_url, item.creator, item.font_family, CATEGORY_LABELS[item.category], ...(item.tags || [])]
    .join(" ").toLowerCase().includes(q)) return false;
  return true;
}
function sorted(list) {
  const by = { old: (a, b) => a.created - b.created, az: (a, b) => a.title.localeCompare(b.title),
    used: (a, b) => (b.used_at || 0) - (a.used_at || 0) || b.created - a.created,
    viewed: (a, b) => (b.viewed_at || 0) - (a.viewed_at || 0) || b.created - a.created }[sort.value];
  return by ? [...list].sort(by) : list;   // "new": already newest first
}
const visible = () => sorted(app.items.filter(matches));
const anyFilter = () => search.value.trim() || Object.values(filters).some((s) => s.size);

// ── Filter chips ──
function chip(label, active, onClick, extraClass = "", count = null) {
  const b = el("button", `chip ${extraClass}${active ? " is-active" : ""}`, label);
  b.type = "button";
  b.setAttribute("aria-pressed", active);
  if (count != null) b.append(el("span", "count", count));
  b.addEventListener("click", onClick);
  return b;
}
const toggle = (set, value) => () => { set.has(value) ? set.delete(value) : set.add(value); render(); };

function drawFilters() {
  const cats = $("filter-categories");
  cats.innerHTML = "";
  cats.append(chip("All", !filters.categories.size, () => { filters.categories.clear(); render(); }, "", app.items.length));
  CATEGORIES.forEach((c) => {
    const n = app.items.filter((i) => i.category === c).length;
    if (n || filters.categories.has(c)) cats.append(chip(CATEGORY_LABELS[c], filters.categories.has(c), toggle(filters.categories, c), "", n));
  });

  const quick = $("filter-quick");
  quick.innerHTML = "";
  QUICK.forEach(([id, label, test]) => quick.append(chip(label, filters.quick.has(id), toggle(filters.quick, id), "", app.items.filter(test).length)));

  const groups = $("filter-groups");
  groups.innerHTML = "";
  app.groups.forEach((g) => groups.append(chip(g.name, filters.groups.has(g.id), toggle(filters.groups, g.id), "", app.items.filter((i) => (i.groups || []).includes(g.id)).length)));
  const add = chip("+ New group", false, async () => {
    const name = await ask({ title: "New group", label: "Name", placeholder: "e.g. Poster references" });
    if (name) { await saveRecord("groups", { name }); toast(`Made the group “${name}”`); }
  }, "tag");
  groups.append(add);

  const tags = $("filter-tags");
  tags.innerHTML = "";
  const tally = new Map();
  app.items.forEach((i) => (i.tags || []).forEach((t) => tally.set(t, (tally.get(t) || 0) + 1)));
  [...tally.entries()].sort((a, b) => b[1] - a[1]).slice(0, TOP_TAGS)
    .forEach(([t]) => tags.append(chip(`#${t}`, filters.tags.has(t), toggle(filters.tags, t), "tag")));
  $("tags-row").hidden = !tally.size;
}

// ── Tiles ──
function makeTile(item) {
  const tile = el("button", "tile");
  tile.type = "button";
  const frame = el("div", "frame");
  const pic = preview(item, { sample: item.title.length < 10 ? item.title : "Aa", motion: "ready" });   // videos play in Float view (see layout)
  const img = pic.querySelector("img");
  if (img) img.addEventListener("load", () => {
    const r = img.naturalWidth / img.naturalHeight;
    if (r && Math.abs((ratios.get(item.id) || 1) - r) > 0.05) { ratios.set(item.id, r); scheduleLayout(); }
  });
  frame.append(pic, el("span", "tick", "✓"));
  if (item.favorite) frame.append(el("span", "fav", "★"));
  const cap = el("div", "cap");
  cap.append(el("span", "name", item.title), el("span", "kind", CATEGORY_LABELS[item.category] || ""));
  tile.append(frame, cap);
  tile.setAttribute("aria-label", `${item.title}, ${CATEGORY_LABELS[item.category] || ""}`);
  tile.addEventListener("click", () => {
    if (!selecting && view === "ring" && ringFront !== item.id) return turnTo(item.id);   // another piece: turn it to the top first
    if (!selecting) return app.openResource(item.id);
    selected.has(item.id) ? selected.delete(item.id) : selected.add(item.id);
    tile.classList.toggle("is-selected", selected.has(item.id));
    drawSelectBar();
  });
  tile.style.setProperty("--delay", `${-rand(item.id, "d") * 9}s`);
  tile.style.setProperty("--tilt", `${(rand(item.id, "t") - 0.5) * SCATTER_TILT}deg`);
  return tile;
}

// Make sure there's one tile per resource, rebuilt when the resource changed
function syncTiles() {
  const alive = new Set(app.items.map((i) => i.id));
  for (const [id, t] of tiles) if (!alive.has(id)) { t.el.remove(); tiles.delete(id); }
  for (const item of app.items) {
    const t = tiles.get(item.id);
    if (t && t.item.updated === item.updated && t.item.favorite === item.favorite) { t.item = item; continue; }
    const fresh = makeTile(item);
    if (t) { fresh.style.transform = t.el.style.transform; fresh.style.width = t.el.style.width; t.el.replaceWith(fresh); }
    else { fresh.classList.add("is-hidden"); stage.append(fresh); }
    tiles.set(item.id, { el: fresh, item });
  }
}

// ── Layouts: each returns positions { id: [x, y, width] } and the stage height ──
function layoutGallery(list, W) {
  const cols = Math.max(2, Math.round((W + GAP) / (GALLERY_COL + GAP)));
  const w = (W - GAP * (cols - 1)) / cols;
  const heights = Array(cols).fill(0);
  const pos = {};
  for (const item of list) {
    const c = heights.indexOf(Math.min(...heights));         // shortest column first (masonry)
    const ratio = Math.min(2, Math.max(0.6, ratios.get(item.id) || 1));
    pos[item.id] = [c * (w + GAP), heights[c], w];
    heights[c] += w / ratio + 30 + GAP;                       // picture + caption
  }
  return { pos, height: Math.max(...heights, 0) };
}
function layoutFloat(list, W) {
  // spread across a field that grows with the number of resources; each has its own spot
  const per = Math.max(3, Math.floor(W / 200));
  const rows = Math.ceil(list.length / per);
  const H = Math.max(520, rows * 210);
  const pos = {};
  list.forEach((item, i) => {
    const size = FREE_SIZE[0] + rand(item.id, "s") * (FREE_SIZE[1] - FREE_SIZE[0]);
    const cellW = W / per, cellH = H / Math.max(rows, 1);
    const col = i % per, row = Math.floor(i / per);
    pos[item.id] = [col * cellW + rand(item.id, "x") * Math.max(0, cellW - size), row * cellH + rand(item.id, "y") * Math.max(0, cellH - size), size];
  });
  return { pos, height: H };
}
function layoutScatter(list, W) {
  // one dense pile in the middle (like Twomuch.Studio): a sunflower spiral, so pieces overlap evenly.
  // The pile grows with the number of pieces; it's wider than tall, and never wider than the page.
  const avg = (SCATTER_SIZE[0] + SCATTER_SIZE[1]) / 2;
  const reach = Math.sqrt((list.length * avg * avg * PILE_DENSITY) / Math.PI);
  const rx = Math.max(60, Math.min(W / 2 - SCATTER_SIZE[1] / 2, reach * 1.35)), ry = Math.max(50, reach * 0.8);
  const H = Math.max(560, 2 * ry + SCATTER_SIZE[1] + 80);
  const cx = W / 2, cy = H / 2;
  const pos = {};
  list.forEach((item, i) => {
    const size = SCATTER_SIZE[0] + rand(item.id, "s") * (SCATTER_SIZE[1] - SCATTER_SIZE[0]);
    const a = i * 2.39996, d = Math.sqrt((i + 0.5) / list.length);   // 2.39996 rad = the "golden angle"
    const ratio = Math.min(1.6, Math.max(0.7, ratios.get(item.id) || 1));
    pos[item.id] = [cx + Math.cos(a) * d * rx - size / 2, cy + Math.sin(a) * d * ry - size / ratio / 2, size];
  });
  return { pos, height: H };
}
const LAYOUTS = { gallery: layoutGallery, float: layoutFloat, scatter: layoutScatter };

// ── Ring: a flat circle that turns ──
// The stage is made tall (one RING_STEP_PX of scrolling per piece). While you scroll through it, the circle is
// held in place on screen (like position: sticky) and the scroll distance becomes its rotation.
// The piece at the top of the circle is the current one: its name sits in the empty middle.
const centre = el("button", "ring-centre");      // name of the current piece (click: open it)
const hintLabel = el("span", "ring-corner left", "Scroll to explore");
const counter = el("span", "ring-corner right");
let ringFront = null;                              // id of the current piece
let ringList = [];
let echoes = [];                                   // extra copies that fill the circle when there are few pieces
let echoKey = "";

centre.type = "button";
centre.addEventListener("click", () => ringFront && app.openResource(ringFront));

function pinHeight() { return Math.min(820, Math.max(440, innerHeight - 40)); }

// Copies (just pictures) so a short list still makes a full circle, like the reference
function makeEchoes(list, copies) {
  const key = `${list.map((i) => i.id).join()}|${copies}`;
  if (key === echoKey) return;
  echoKey = key;
  echoes.forEach((e) => e.el.remove());
  echoes = [];
  for (let c = 1; c < copies; c++) list.forEach((item) => {
    const e = el("button", "tile ring-echo");
    e.type = "button";
    e.tabIndex = -1;
    e.setAttribute("aria-hidden", "true");
    const frame = el("div", "frame");
    frame.append(preview(item, { sample: "Aa" }));
    e.append(frame);
    e.addEventListener("click", () => (ringFront === item.id ? app.openResource(item.id) : turnTo(item.id)));
    stage.append(e);
    echoes.push({ el: e, item, copy: c });
  });
}

function layoutRingTurn() {
  const list = ringList;
  const W = stage.clientWidth;
  if (!W || !list.length) return;
  const H = pinHeight();
  const N = list.length;
  const copies = Math.ceil(RING_MIN_SLOTS / N);
  makeEchoes(list, copies);
  const slots = N * copies;
  const top = stage.getBoundingClientRect().top;
  const held = Math.min((N - 1) * RING_STEP_PX, Math.max(0, 20 - top));   // how far into the ring you've scrolled
  const turn = held / RING_STEP_PX;                                        // 0 → first piece on top, 1 → second…
  const R0 = Math.min(W, H) / 2 - Math.min(RING_MARGIN, W * 0.04);   // phones: the circle uses almost the full width
  const size = Math.min(RING_SIZE[1], Math.max(RING_SIZE[0], ((Math.PI * 2 * R0) / slots) * 0.62));
  const R = R0 - size * 0.3;
  const cx = W / 2, cy = held + H / 2;
  const current = Math.round(turn) % N;
  const place = (node, item, k) => {
    const a = -Math.PI / 2 + ((k - turn) * Math.PI * 2) / slots;        // slot k, turned; -π/2 = the top
    const isCurrent = k % N === current && k < N;
    const ratio = Math.min(1.33, Math.max(0.75, ratios.get(item.id) || 1));
    const w = size * (isCurrent ? RING_CURRENT : 1);
    node.style.width = `${w}px`;
    node.style.transform = `translate(${cx + Math.cos(a) * R - w / 2}px, ${cy + Math.sin(a) * R - w / ratio / 2}px)`;
    node.style.zIndex = isCurrent ? 2 : 1;
    node.querySelector(".preview").style.setProperty("--ratio", ratio);
  };
  list.forEach((item, i) => place(tiles.get(item.id).el, item, i));
  echoes.forEach((e) => place(e.el, e.item, e.copy * N + list.indexOf(e.item)));
  const atFront = list[current];
  ringFront = atFront.id;
  centre.replaceChildren(el("span", "kind", CATEGORY_LABELS[atFront.category] || ""), el("span", "name", atFront.title), el("span", "open", "Open →"));
  centre.style.cssText = `left:${cx}px;top:${cy}px;max-width:${Math.max(160, R * 1.3)}px`;
  counter.textContent = `${String(current + 1).padStart(2, "0")} — ${String(N).padStart(2, "0")}`;
  hintLabel.style.top = counter.style.top = `${held + H - 34}px`;
}

// Turn the circle until this piece is at the top (by scrolling the page)
function turnTo(id) {
  const i = ringList.findIndex((x) => x.id === id);
  if (i < 0) return;
  const top = stage.getBoundingClientRect().top + scrollY;
  window.scrollTo({ top: top - 20 + i * RING_STEP_PX, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

function layout() {
  const list = visible();
  const W = stage.clientWidth;
  if (!W) return;   // the page is hidden: lay out when it's shown
  // videos play silently in Float view, and stay still (their first frame) in the others
  stage.querySelectorAll(".tile video").forEach((v) => (view === "float" ? v.play().catch(() => {}) : v.pause()));
  if (view === "ring") {
    ringList = list;
    stage.style.height = `${list.length ? pinHeight() + (list.length - 1) * RING_STEP_PX : 0}px`;
    const shown = new Set(list.map((i) => i.id));
    for (const [id, t] of tiles) {
      t.el.classList.toggle("is-hidden", !shown.has(id));
      t.el.tabIndex = shown.has(id) ? 0 : -1;
    }
    if (!centre.isConnected) stage.append(centre, hintLabel, counter);
    layoutRingTurn();
    list.forEach((item) => stage.append(tiles.get(item.id).el));
    return;
  }
  centre.remove(); hintLabel.remove(); counter.remove();
  echoes.forEach((e) => e.el.remove()); echoes = []; echoKey = "";
  for (const [, t] of tiles) t.el.style.zIndex = "";
  const free = view !== "gallery";
  const { pos, height } = LAYOUTS[view](list, free ? W - 32 : W);
  const pad = free ? 16 : 0;
  stage.style.height = `${list.length ? height + pad * 2 : 0}px`;
  const shown = new Set(list.map((i) => i.id));
  for (const [id, t] of tiles) {
    const on = shown.has(id);
    t.el.classList.toggle("is-hidden", !on);
    t.el.tabIndex = on ? 0 : -1;
    if (!on) continue;
    const [x, y, w] = pos[id];
    t.el.style.width = `${w}px`;
    t.el.style.transform = `translate(${x + pad}px, ${y + pad}px)`;
    t.el.querySelector(".preview").style.setProperty("--ratio", view === "gallery" || view === "scatter" ? Math.min(2, Math.max(view === "scatter" ? 0.7 : 0.6, ratios.get(id) || 1)) : 1);
  }
  // keep keyboard order the same as the visual order
  list.forEach((item) => stage.append(tiles.get(item.id).el));
}
let layoutQueued = false;
function scheduleLayout() {
  if (layoutQueued) return;
  layoutQueued = true;
  requestAnimationFrame(() => { layoutQueued = false; layout(); });
}

// ── Empty states, count, rediscover ──
function drawEmpty(count) {
  const box = $("collection-empty");
  box.innerHTML = "";
  box.hidden = count > 0;
  if (count) return;
  if (!app.items.length) {
    box.append(el("h3", "", "Your collection is empty"),
      el("p", "", "Upload an image, save a link, or discover free resources. Everything you add lives here, and patterns, colours and textures hatch creatures in your aquarium."));
    const row = el("div", "form-actions");
    const add = el("a", "button primary", "Add a resource"); add.href = "#fetch";
    const disc = el("a", "button", "Discover free resources"); disc.href = "#fetch/discover";
    row.append(add, disc);
    box.append(row);
  } else {
    box.append(el("h3", "", "Nothing matches"), el("p", "", "Try fewer filters or a different search."));
    const clear = el("button", "button", "Clear filters");
    clear.type = "button";
    clear.addEventListener("click", clearFilters);
    box.append(clear);
  }
}
function clearFilters() {
  search.value = "";
  Object.values(filters).forEach((s) => s.clear());
  render();
}

function drawRediscover() {
  const slot = $("rediscover-slot");
  slot.innerHTML = "";
  const old = app.items.filter((i) => Date.now() - i.created > REDISCOVER_DAYS * 864e5 && (i.viewed_at || 0) < Date.now() - REDISCOVER_DAYS * 864e5);
  if (!old.length) return;
  // the same pick all day, so it doesn't jump around every time something changes
  const pick = old[hash(new Date().toDateString()) % old.length];
  const card = el("button", "rediscover");
  card.type = "button";
  const text = el("div");
  const days = Math.round((Date.now() - pick.created) / 864e5);
  text.append(el("span", "label", "Rediscover"), el("strong", "", pick.title), el("span", "meta", `Saved ${days} days ago, not opened since`));
  card.append(preview(pick, { sample: "Aa" }), text);
  card.addEventListener("click", () => app.openResource(pick.id));
  slot.append(card);
}

// ── Select mode and bulk actions ──
function setSelecting(on) {
  selecting = on;
  if (!on) selected.clear();
  stage.classList.toggle("is-selecting", on);
  $("collection-select").setAttribute("aria-pressed", on);
  $("collection-select").textContent = on ? "Cancel" : "Select";
  tiles.forEach((t, id) => t.el.classList.toggle("is-selected", selected.has(id)));
  drawSelectBar();
}
function drawSelectBar() {
  $("select-bar").hidden = !selecting;
  $("select-count").textContent = `${selected.size} selected`;
  $("select-bar").querySelectorAll("button:not([data-bulk=all]):not([data-bulk=done])").forEach((b) => { b.disabled = !selected.size; });
}
const picked = () => [...selected].map((id) => app.byId.get(id)).filter(Boolean);

async function bulk(action) {
  const items = picked();
  const n = items.length;
  const saveAll = async (change) => { for (const i of items) await saveResource(change({ ...i })); };
  if (action === "all") { visible().forEach((i) => selected.add(i.id)); setSelecting(true); return; }
  if (action === "done") return setSelecting(false);
  if (!n) return;
  if (action === "fav") {
    const on = !items.every((i) => i.favorite);
    await saveAll((i) => ({ ...i, favorite: on }));
    toast(on ? `Favourited ${n}` : `Removed ${n} from favourites`);
  } else if (action === "tank") {
    const on = !items.every((i) => i.in_aquarium);
    await saveAll((i) => ({ ...i, in_aquarium: on }));
    toast(on ? `${n} now floating in your aquarium` : `Took ${n} out of the aquarium`);
  } else if (action === "category") {
    const c = await ask({ title: `Change category of ${n}`, choices: CATEGORIES.map((c) => [c, CATEGORY_LABELS[c]]), confirm: "Change" });
    if (!c) return;
    await saveAll((i) => ({ ...i, category: c }));
    toast(`Moved ${n} to ${CATEGORY_LABELS[c]}`);
  } else if (action === "tags") {
    const text = await ask({ title: `Add tags to ${n}`, label: "Tags (comma separated)", placeholder: "poster, warm" });
    if (!text) return;
    const add = text.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
    await saveAll((i) => ({ ...i, tags: [...new Set([...(i.tags || []), ...add])] }));
    toast(`Tagged ${n}`);
  } else if (action === "group") {
    const id = await chooseOrMake("groups", `Add ${n} to a group`);
    if (!id) return;
    await saveAll((i) => ({ ...i, groups: [...new Set([...(i.groups || []), id])] }));
    toast(`Added ${n} to “${app.groups.find((g) => g.id === id)?.name}”`);
  } else if (action === "board") {
    const id = await chooseOrMake("boards", `Add ${n} to a board`);
    if (!id) return;
    const board = app.boards.find((b) => b.id === id);
    const have = new Set(board.items.map((x) => x.id));
    const extra = items.filter((i) => !have.has(i.id)).map((i, k) => ({ id: i.id, x: 0.05 + ((board.items.length + k) % 5) * 0.18, y: 0.06 + Math.floor((board.items.length + k) / 5) * 0.28, w: 0.16 }));
    await saveRecord("boards", { ...board, items: [...board.items, ...extra] });
    toast(`Added ${extra.length} to “${board.name}”`, 4000, { label: "Open board", run: () => { location.hash = `boards/${id}`; } });
  } else if (action === "delete") {
    const yes = await ask({ title: `Delete ${n} resource${n === 1 ? "" : "s"}?`, text: "You can undo this for a few seconds afterwards.", confirm: "Delete", danger: true });
    if (!yes) return;
    setSelecting(false);
    await removeResources(items);
  }
}

// Pick an existing group/board, or make a new one on the spot
export async function chooseOrMake(table, title) {
  const list = table === "groups" ? app.groups : app.boards;
  const NEW = "__new";
  const id = list.length ? await ask({ title, choices: [...list.map((x) => [x.id, x.name]), [NEW, "New…"]], confirm: "Add" }) : NEW;
  if (id !== NEW) return id;
  const name = await ask({ title: table === "groups" ? "New group" : "New board", label: "Name" });
  if (!name) return null;
  const made = await saveRecord(table, table === "groups" ? { name } : { name, items: [] });
  await reload();   // so the new group/board is in app.groups / app.boards straight away
  return made.id;
}

// ── Drawing everything ──
function render() {
  syncTiles();
  drawFilters();
  const list = visible();
  $("collection-count").textContent = anyFilter()
    ? `${list.length} of ${app.items.length} resources`
    : `${app.items.length} resource${app.items.length === 1 ? "" : "s"} · ${app.groups.length} group${app.groups.length === 1 ? "" : "s"}`;
  stage.className = `stage is-${view}${view !== "gallery" ? " is-free" : ""}${selecting ? " is-selecting" : ""}`;
  $("collection-pill-count").textContent = list.length;
  $("collection-views").querySelectorAll("button").forEach((b) => {
    b.classList.toggle("is-active", b.dataset.view === view);
    b.setAttribute("aria-selected", b.dataset.view === view);
  });
  drawEmpty(list.length);
  stage.hidden = !list.length;
  drawRediscover();
  scheduleLayout();
  drawSelectBar();
}

export function setupCollection() {
  search.addEventListener("input", render);
  sort.addEventListener("change", render);
  $("collection-views").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    view = b.dataset.view;
    try { localStorage.setItem(VIEW_KEY, view); } catch { /* fine */ }
    render();
  });
  $("collection-select").addEventListener("click", () => setSelecting(!selecting));
  $("select-bar").addEventListener("click", (e) => { const b = e.target.closest("[data-bulk]"); if (b) bulk(b.dataset.bulk); });
  $("surprise").addEventListener("click", () => {
    const list = visible().length ? visible() : app.items;
    if (!list.length) return toast("Add something first, then I can surprise you.");
    app.openResource(list[Math.floor(Math.random() * list.length)].id);
  });
  window.addEventListener("keydown", (e) => { if (e.key === "Escape" && selecting && !document.querySelector("dialog[open]")) setSelecting(false); });
  new ResizeObserver(scheduleLayout).observe(stage);
  // Ring: scrolling turns it; ← → turn it one piece
  let turnQueued = false;
  window.addEventListener("scroll", () => {
    if (view !== "ring" || turnQueued || $("page-collection").hidden) return;
    turnQueued = true;
    requestAnimationFrame(() => { turnQueued = false; layoutRingTurn(); });
  }, { passive: true });
  window.addEventListener("keydown", (e) => {
    if (view !== "ring" || $("page-collection").hidden || document.querySelector("dialog[open]") || e.target.closest?.("input, textarea, select")) return;
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const i = ringList.findIndex((x) => x.id === ringFront) + (e.key === "ArrowRight" ? 1 : -1);
    if (ringList[i]) turnTo(ringList[i].id);
  });
  onChange(render);
  render();
}

// Show the collection filtered to one tag / group (used by the detail view's chips)
export function showCollectionFiltered({ tag, group } = {}) {
  clearFilters();
  if (tag) filters.tags.add(tag);
  if (group) filters.groups.add(group);
  location.hash = "collection";
  render();
}
