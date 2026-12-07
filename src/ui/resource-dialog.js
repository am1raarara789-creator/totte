// A resource's detail view: a large preview on the left, everything known about it on the right.
//   · source, creator, licence, tags, groups, boards, colours (click a swatch to copy it)
//   · favourite, copy link, open original, download, aquarium in/out, add to group or board, edit, delete
//   · save its colours as a new Colour resource (a palette that can hatch a creature)
//   · which creatures it has shaped, feed it to a creature, and related resources
import { app, el, toast, safeUrl, removeResources, markViewed, markUsed, creaturesUsing, relatedTo, reload } from "../app.js";
import { CATEGORY_LABELS, saveResource, saveRecord, imageOf, mediaOf } from "../store.js";
import { preview } from "./preview.js";
import { lookOf, drawCreature, hatches } from "../creatures.js";
import { chooseOrMake, showCollectionFiltered } from "../views/collection.js";

const dialog = document.getElementById("resource-dialog");
let startEdit = () => {};
const ORIGINS = { upload: "Your upload", web: "Discovered online", starter: "Starter resource", saved: "Saved earlier",
  link: "Saved link", capture: "Quick capture", extension: "Saved with the browser bubble", palette: "Made from a palette" };

function link(text, href, className = "") {
  const a = el("a", className, text);
  a.href = href;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  return a;
}
function button(text, className, onClick) {
  const b = el("button", className, text);
  b.type = "button";
  b.addEventListener("click", onClick);
  return b;
}
function fact(list, label, value) {
  if (value == null || value === "") return;
  list.append(el("dt", "", label));
  const dd = el("dd");
  dd.append(value instanceof Node ? value : document.createTextNode(String(value)));
  list.append(dd);
}
async function copy(text, what) {
  try { await navigator.clipboard.writeText(text); toast(`Copied ${what}`); } catch { toast(text, 5000); }
}
const host = (url) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } };

// A small strip of resources (related) or creatures (applied to)
function strip(items, make) {
  const box = el("div", "strip");
  items.forEach((x) => box.append(make(x)));
  return box;
}
function section(label, content) {
  const s = el("div", "section");
  s.append(el("span", "label", label), content);
  return s;
}

export function openResource(id) {
  const item = app.byId.get(id);
  if (!item) return;
  markViewed(item);
  dialog.innerHTML = "";

  const wrap = el("div", "detail");
  // ── Left: the resource itself, as large as possible ──
  const visual = el("div", "detail-visual");
  const media = mediaOf(item);
  if (item.media_kind === "video" && media) {
    // a video: the full player, with sound
    const v = el("video", "detail-player");
    v.controls = true; v.playsInline = true; v.preload = "metadata";
    if (imageOf(item)) v.poster = imageOf(item);
    v.src = media;
    visual.append(v);
  } else {
    visual.append(preview(item, { sample: item.title.length < 18 ? item.title : "Aa Bb Cc 123" }));
    if (item.media_kind === "audio" && media) {
      const a = el("audio", "detail-player");   // a sound: its play bar under the card
      a.controls = true; a.preload = "metadata";
      a.src = media;
      visual.append(a);
    }
  }

  // ── Right: information and actions ──
  const info = el("div", "detail-info");
  const kicker = el("div", "detail-kicker");
  kicker.append(el("span", "cat", CATEGORY_LABELS[item.category] || item.category),
    el("span", "", `· Added ${new Date(item.created).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}`));
  info.append(kicker, el("h2", "", item.title));

  const facts = el("dl", "facts");
  if (safeUrl(item.source_url)) fact(facts, "Source", link(item.source_name || host(item.source_url), item.source_url));
  if (safeUrl(item.page_url) && item.page_url !== item.source_url) fact(facts, "Found on", link(host(item.page_url), item.page_url));
  fact(facts, "Creator", item.creator);
  if (item.license_name) {
    const lic = el("span");
    lic.append(safeUrl(item.license_url) ? link(item.license_name, item.license_url) : document.createTextNode(item.license_name));
    const notes = [item.commercial_ok === true ? "commercial use OK" : item.commercial_ok === false ? "not for commercial use" : null,
      item.attribution_required === false ? "no credit needed" : item.attribution_required ? "credit the creator" : null].filter(Boolean);
    if (notes.length) lic.append(document.createTextNode(` · ${notes.join(" · ")}`));
    fact(facts, "Licence", lic);
  }
  fact(facts, "Font", item.font_family);
  fact(facts, "From", ORIGINS[item.origin] + (item.preview_only ? " (preview size only)" : ""));
  if (item.tags?.length) {
    const tags = el("div", "membership");
    item.tags.forEach((t) => tags.append(button(`#${t}`, "chip tag", () => { dialog.close(); showCollectionFiltered({ tag: t }); })));
    fact(facts, "Tags", tags);
  }
  const groups = app.groups.filter((g) => (item.groups || []).includes(g.id));
  if (groups.length) {
    const box = el("div", "membership");
    groups.forEach((g) => box.append(button(g.name, "chip", () => { dialog.close(); showCollectionFiltered({ group: g.id }); })));
    fact(facts, "Groups", box);
  }
  const boards = app.boards.filter((b) => b.items.some((x) => x.id === item.id));
  if (boards.length) {
    const box = el("div", "membership");
    boards.forEach((b) => box.append(button(b.name, "chip", () => { dialog.close(); location.hash = `boards/${b.id}`; })));
    fact(facts, "Boards", box);
  }
  info.append(facts);

  // Colours: copy one, or keep the whole palette as its own resource
  if (item.colors?.length) {
    const palette = el("div", "palette");
    item.colors.forEach((hex) => {
      const s = button("", "", () => copy(hex, hex));
      s.style.background = hex;
      s.title = `Copy ${hex}`;
      s.setAttribute("aria-label", `Copy ${hex}`);
      palette.append(s);
    });
    palette.append(button("Copy all", "button quiet small", () => copy(item.colors.join(" "), "the palette")));
    if (item.category !== "colors") {
      palette.append(button("Save as palette", "button small", async () => {
        const made = await saveResource({ title: `${item.title} palette`, category: "colors", colors: item.colors, tags: item.tags || [],
          source_url: item.source_url || null, origin: "palette", from_id: item.id, in_aquarium: true });
        toast(`Saved “${made.title}”. Palettes hatch a creature in the aquarium`, 4000, { label: "Open", run: () => openResource(made.id) });
      }));
    }
    info.append(section("Palette", palette));
  }
  if (item.notes) info.append(el("p", "notes", item.notes));

  // Creatures it has shaped, and feeding it to one
  const using = creaturesUsing(item.id);
  if (using.length) {
    info.append(section(`Applied to ${using.length} creature${using.length === 1 ? "" : "s"}`, strip(using, (c) => {
      const b = button("", "", () => app.openCreature(c.id));
      const mini = el("div", "creature-mini");
      mini.innerHTML = drawCreature(c.species, lookOf(c, app.byId), { title: c.name });   // our own SVG
      b.append(mini, el("span", "", c.name));
      return b;
    })));
  }
  if (app.creatures.length) {
    const feed = el("div", "feed-row");
    app.creatures.filter((c) => !using.includes(c)).slice(0, 6).forEach((c) => feed.append(button(c.name, "button small", () => {
      markUsed(item);
      app.openCreature(c.id, item.id);   // the profile shows a preview of the change before you confirm
    })));
    if (feed.children.length) info.append(section("Apply to a creature", feed));
  }

  const related = relatedTo(item);
  if (related.length) {
    info.append(section("Related", strip(related, (r) => {
      const b = button("", "", () => openResource(r.id));
      b.append(preview(r, { sample: "Aa" }), el("span", "", r.title));
      return b;
    })));
  }

  // ── Actions ──
  const actions = el("div", "detail-actions");
  const fav = button(item.favorite ? "★ Favourite" : "☆ Favourite", "button fav-toggle", async () => {
    const saved = await saveResource({ ...item, favorite: !item.favorite });
    toast(saved.favorite ? "Added to favourites" : "Removed from favourites");
    await reload();   // read the saved version before drawing again
    openResource(item.id);
  });
  fav.setAttribute("aria-pressed", !!item.favorite);
  actions.append(fav);
  const original = safeUrl(item.source_url) || safeUrl(item.page_url);
  if (original) {
    actions.append(link("Open original ↗", original, "button"));
    actions.append(button("Copy link", "button", () => copy(original, "the link")));
  }
  const file = media || safeUrl(item.image instanceof Blob ? imageOf(item) : item.download_url || item.image_url);
  if (media) {
    // an uploaded font, sound or video: download it with its original name
    const a = link("Download", media, "button");
    a.download = item.file_name || item.title;
    a.removeAttribute("target");
    actions.append(a);
  } else if (file) {
    const a = link(item.image instanceof Blob ? "Download" : "Open file", file, "button");
    if (item.image instanceof Blob) { a.download = `${item.title}.${(item.image.type.split("/")[1] || "png").replace("jpeg", "jpg")}`; a.removeAttribute("target"); }
    actions.append(a);
  }
  // a picture whose creature was removed: let it hatch again
  if (item.no_creature && hatches(item) && item.origin !== "starter") {
    actions.append(button("Hatch creature again", "button", async () => {
      await saveResource({ ...item, no_creature: false, in_aquarium: true });
      toast("Its creature is hatching in the aquarium");
      await reload();
      openResource(item.id);
    }));
  }
  actions.append(button(item.in_aquarium ? "Take out of aquarium" : "Put in aquarium", "button", async () => {
    await saveResource({ ...item, in_aquarium: !item.in_aquarium });
    toast(item.in_aquarium ? "Taken out of the aquarium" : "Now floating in your aquarium");
    await reload();   // read the saved version before drawing again
    openResource(item.id);
  }));
  actions.append(button("Add to group", "button", async () => {
    const gid = await chooseOrMake("groups", "Add to a group");
    if (!gid) return;
    await saveResource({ ...item, groups: [...new Set([...(item.groups || []), gid])] });
    toast(`Added to “${app.groups.find((g) => g.id === gid)?.name || "group"}”`);
    await reload();   // read the saved version before drawing again
    openResource(item.id);
  }));
  actions.append(button("Add to board", "button", async () => {
    const bid = await chooseOrMake("boards", "Add to a board");
    if (!bid) return;
    const board = app.boards.find((b) => b.id === bid);
    if (!board.items.some((x) => x.id === item.id)) {
      const k = board.items.length;
      await saveRecord("boards", { ...board, items: [...board.items, { id: item.id, x: 0.05 + (k % 5) * 0.18, y: 0.06 + Math.floor(k / 5) * 0.28, w: 0.16 }] });
    }
    markUsed(item);
    toast(`Added to “${board.name}”`, 4000, { label: "Open board", run: () => { dialog.close(); location.hash = `boards/${bid}`; } });
    await reload();   // read the saved version before drawing again
    openResource(item.id);
  }));
  const right = el("div", "right");
  right.append(button("Edit", "button quiet", () => { dialog.close(); startEdit(item); }),
    button("Delete", "button quiet danger", async () => { dialog.close(); await removeResources([item]); }));   // with "Undo"
  actions.append(right);
  info.append(actions);

  wrap.append(visual, info);
  const close = button("×", "icon-button sheet-close", () => dialog.close());
  close.setAttribute("aria-label", "Close");
  dialog.append(close, wrap);
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}

export function setupResourceDialog({ onEdit }) {
  startEdit = onEdit;
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); }); // click outside closes
}

