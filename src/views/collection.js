// Collection: every resource you've saved, as a searchable, filterable grid.
import { app, onChange, el, toast, updateCreatures, removeResources } from "../app.js";
import { CATEGORIES, CATEGORY_LABELS, clearResources, saveResource } from "../store.js";
import { drawCreature, lookOf, whiteLook } from "../creatures.js";
import { setupArchive, showArchive, setArchiveMode, resumeArchive } from "./archive.js";

// ── Values to tweak ──
const DEFAULT_VIEW = "float";            // Float, Ring, Tilt or Gallery
const VIEW_KEY = "fetch-collection-view";  // remembers the view you picked
let view = DEFAULT_VIEW;
try { view = localStorage.getItem(VIEW_KEY) || DEFAULT_VIEW; } catch { /* fine */ }
import { preview } from "../ui/preview.js";

// ── Values to tweak ──
const TOP_TAGS = 14;          // how many tags are offered as filters

const grid = document.getElementById("collection-grid");
const search = document.getElementById("collection-search");
const sort = document.getElementById("collection-sort");
const categoryChips = document.getElementById("collection-categories");
const tagChips = document.getElementById("collection-tags");
const count = document.getElementById("collection-count");

const filters = { category: "all", tag: null };
// Select mode: tick several resources, then act on them all at once
let selecting = false;
const selected = new Set();
const $ = (id) => document.getElementById(id);

function matches(item) {
  const q = search.value.trim().toLowerCase();
  if (filters.category !== "all" && item.category !== filters.category) return false;
  if (filters.tag && !(item.tags || []).includes(filters.tag)) return false;
  if (q && ![item.title, item.notes, item.source_name, ...(item.tags || [])].join(" ").toLowerCase().includes(q)) return false;
  return true;
}

function sorted(list) {
  if (sort.value === "old") return [...list].sort((a, b) => a.created - b.created);
  if (sort.value === "az") return [...list].sort((a, b) => a.title.localeCompare(b.title));
  return list; // already newest first
}

function chip(label, active, onClick) {
  const b = el("button", `chip${active ? " is-active" : ""}`, label);
  b.type = "button";
  b.addEventListener("click", onClick);
  return b;
}

function drawFilters() {
  categoryChips.innerHTML = "";
  const counts = Object.fromEntries(CATEGORIES.map((c) => [c, app.items.filter((i) => i.category === c).length]));
  categoryChips.append(chip(`All ${app.items.length}`, filters.category === "all", () => { filters.category = "all"; render(); }));
  CATEGORIES.forEach((c) => categoryChips.append(chip(`${CATEGORY_LABELS[c]} ${counts[c] || ""}`.trim(), filters.category === c, () => { filters.category = c; render(); })));

  tagChips.innerHTML = "";
  const tally = new Map();
  app.items.forEach((i) => (i.tags || []).forEach((t) => tally.set(t, (tally.get(t) || 0) + 1)));
  [...tally.entries()].sort((a, b) => b[1] - a[1]).slice(0, TOP_TAGS)
    .forEach(([t]) => tagChips.append(chip(`#${t}`, filters.tag === t, () => { filters.tag = filters.tag === t ? null : t; render(); })));
}

function card(item) {
  const b = el("button", "res-card");
  b.type = "button";
  b.setAttribute("aria-label", `${item.title}, ${CATEGORY_LABELS[item.category]}. Open details`);
  const info = el("div", "res-info");
  info.append(el("span", "res-title", item.title));
  const meta = el("span", "res-meta", CATEGORY_LABELS[item.category]);
  if (item.in_aquarium) meta.append(el("span", "in-tank", "· in aquarium"));
  info.append(meta);
  if (item.colors?.length && item.category !== "colors") {
    const dots = el("span", "res-dots");
    item.colors.slice(0, 5).forEach((hex) => { const d = el("span"); d.style.background = hex; dots.append(d); });
    info.append(dots);
  }
  b.append(preview(item), info);
  if (selecting) {
    b.classList.add("is-selectable");
    b.classList.toggle("is-selected", selected.has(item.id));
    b.setAttribute("aria-pressed", String(selected.has(item.id)));
    b.setAttribute("aria-label", `${item.title} — ${selected.has(item.id) ? "selected" : "not selected"}`);
  }
  b.addEventListener("click", () => {
    if (!selecting) return app.openResource(item.id);
    if (selected.has(item.id)) selected.delete(item.id); else selected.add(item.id);
    render();
  });
  return b;
}

function drawSelectBar() {
  // forget ticks on resources that no longer exist
  [...selected].forEach((id) => { if (!app.byId.has(id)) selected.delete(id); });
  $("select-bar").hidden = !selecting;
  $("collection-select").textContent = selecting ? "Cancel" : "Select";
  $("collection-select").setAttribute("aria-pressed", String(selecting));
  $("select-count").textContent = `${selected.size} selected`;
  ["select-tank-in", "select-tank-out", "select-delete"].forEach((id) => { $(id).disabled = !selected.size; });
}

function setSelecting(on) {
  selecting = on;
  selected.clear();
  render();
}

const chosen = () => app.items.filter((i) => selected.has(i.id));

async function setInTank(inTank) {
  const items = chosen().filter((i) => !!i.in_aquarium !== inTank);
  for (const item of items) await saveResource({ ...item, in_aquarium: inTank });
  toast(inTank ? `${items.length} put in your aquarium 🫧` : `${items.length} taken out of your aquarium`);
  setSelecting(false);
}

function render() {
  drawSelectBar();
  drawFilters();
  const shown = sorted(app.items.filter(matches));
  count.textContent = `${app.items.length} resource${app.items.length === 1 ? "" : "s"} collected${shown.length !== app.items.length ? ` · showing ${shown.length}` : ""}`;
  grid.innerHTML = "";
  // Float / Ring / Tilt show the floating archive; Gallery (and select mode) show the grid
  const gallery = view === "gallery" || selecting;
  grid.hidden = !gallery;
  $("archive").hidden = gallery;
  document.querySelectorAll("#collection-views button").forEach((b) => {
    const on = b.dataset.view === (selecting ? "gallery" : view);
    b.classList.toggle("is-active", on);
    b.setAttribute("aria-selected", String(on));
  });
  const archiveEmpty = $("archive-empty");
  archiveEmpty.innerHTML = "";
  if (!gallery) {
    setArchiveMode(view);
    showArchive(shown);
    if (!shown.length) archiveEmpty.append(emptyState());
    return;
  }
  if (!shown.length) { grid.append(emptyState()); return; }
  shown.forEach((item) => grid.append(card(item)));
}

function emptyState() {
  if (app.items.length) return el("p", "empty-state", "Nothing matches. Try another search or filter.");
  {
    // nothing collected yet: a plain white fish asks for its first resource
    const empty = el("div", "empty-state empty-fish");
    const fish = el("div");
    fish.innerHTML = drawCreature("goldfish", whiteLook(lookOf({ species: "goldfish", applied: [] }, app.byId)), { title: "A plain white goldfish" });   // our own drawing
    const go = el("a", "button primary", "Fetch your first resource →");
    go.href = "#fetch";
    empty.append(fish, el("p", "", "Add a pattern or a colour to bring me to life!"), el("p", "sub small", "Upload or drop an image anywhere, or discover free ones."), go);
    return empty;
  }
}

// "Clear collection": delete every resource and make the creatures unfed babies again, so you can start fresh
async function clearAll() {
  const n = app.items.length;
  if (!n) return toast("Your collection is already empty.");
  if (!confirm(`Delete all ${n} resources from your collection? Your creatures go back to being babies. This can't be undone.`)) return;
  await clearResources();
  updateCreatures((creatures) => creatures.forEach((c) => { c.applied = []; }));
  toast("Collection cleared — fetch your own resources to fill it up.");
}

function setView(next) {
  view = next;
  try { localStorage.setItem(VIEW_KEY, view); } catch { /* fine */ }
  if (selecting && view !== "gallery") selecting = false;
  render();
}

export function setupCollection() {
  setupArchive();
  document.querySelectorAll("#collection-views button").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
  // start the floating animation again whenever you come back to the Collection
  window.addEventListener("hashchange", () => { if (location.hash === "#collection") requestAnimationFrame(resumeArchive); });
  document.getElementById("collection-clear").addEventListener("click", clearAll);
  $("collection-select").addEventListener("click", () => setSelecting(!selecting));
  $("select-done").addEventListener("click", () => setSelecting(false));
  $("select-all").addEventListener("click", () => { app.items.filter(matches).forEach((i) => selected.add(i.id)); render(); });
  $("select-tank-in").addEventListener("click", () => setInTank(true));
  $("select-tank-out").addEventListener("click", () => setInTank(false));
  $("select-delete").addEventListener("click", async () => { const items = chosen(); setSelecting(false); await removeResources(items); });
  window.addEventListener("keydown", (e) => { if (e.key === "Escape" && selecting && !document.querySelector("dialog[open]")) setSelecting(false); });
  search.addEventListener("input", render);
  sort.addEventListener("change", render);
  onChange(render);
  render();
}
