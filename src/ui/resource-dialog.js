// A resource's detail pop-up: big preview, everything known about it, and what you can do with it:
// visit the original, download, put it in / take it out of the aquarium, feed it to a creature, edit, delete.
import { app, el, toast, safeUrl, removeResources } from "../app.js";
import { CATEGORY_LABELS, saveResource, imageOf } from "../store.js";
import { preview } from "./preview.js";
import { SPECIES } from "../creatures.js";

const dialog = document.getElementById("resource-dialog");
let startEdit = () => {};

function link(text, href, className = "button") {
  const a = el("a", className, text);
  a.href = href;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  return a;
}

function row(rows, label, value) {
  if (value == null || value === "") return;
  rows.append(el("dt", "", label));
  const dd = el("dd");
  dd.append(value instanceof Node ? value : document.createTextNode(String(value)));
  rows.append(dd);
}

export function openResource(id) {
  const item = app.byId.get(id);
  if (!item) return;
  dialog.innerHTML = "";
  const close = el("button", "sheet-close", "×");
  close.setAttribute("aria-label", "Close");
  close.addEventListener("click", () => dialog.close());
  const body = el("div", "sheet-body");

  const big = preview(item, { sample: item.title.length < 18 ? item.title : "Aa Bb Cc 123" });
  big.classList.add("detail-preview");
  body.append(big, el("p", "detail-kind", CATEGORY_LABELS[item.category]), el("h2", "detail-title", item.title));

  const rows = el("dl", "detail-rows");
  if (item.tags?.length) row(rows, "Tags", item.tags.map((t) => `#${t}`).join("  "));
  if (safeUrl(item.source_url)) row(rows, "Source", link(item.source_name || new URL(item.source_url).hostname, item.source_url, ""));
  row(rows, "Creator", item.creator);
  if (item.license_name) {
    const lic = el("span");
    lic.append(safeUrl(item.license_url) ? link(item.license_name, item.license_url, "") : document.createTextNode(item.license_name));
    const facts = [item.commercial_ok === true ? "commercial use OK" : item.commercial_ok === false ? "not for commercial use" : null,
      item.attribution_required === false ? "no credit needed" : item.attribution_required ? "credit the creator" : null].filter(Boolean);
    if (facts.length) lic.append(document.createTextNode(` · ${facts.join(" · ")}`));
    row(rows, "Licence", lic);
  }
  if (item.font_family) row(rows, "Font", item.font_family);
  if (item.colors?.length) {
    const swatches = el("div", "swatch-row");
    item.colors.forEach((hex) => {
      const s = el("button");
      s.type = "button";
      s.style.background = hex;
      s.title = `Copy ${hex}`;
      s.setAttribute("aria-label", `Copy ${hex}`);
      s.addEventListener("click", async () => { try { await navigator.clipboard.writeText(hex); toast(`Copied ${hex}`); } catch { toast(hex); } });
      swatches.append(s);
    });
    row(rows, "Colours", swatches);
  }
  row(rows, "Added", new Date(item.created).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }));
  row(rows, "From", { upload: "Your upload", web: "Discovered online", starter: "Starter resource", saved: "Saved earlier" }[item.origin]);
  body.append(rows);
  if (item.notes) body.append(el("p", "detail-notes", item.notes));

  // ── Actions ──
  const actions = el("div", "sheet-actions");
  if (safeUrl(item.source_url)) actions.append(link("Visit original ↗", item.source_url, "button primary"));
  const file = safeUrl(item.image instanceof Blob ? imageOf(item) : item.download_url || item.image_url);
  if (file) {
    const a = link(item.image instanceof Blob ? "Download image" : "Open file", file);
    if (item.image instanceof Blob) { a.download = `${item.title}.${(item.image.type.split("/")[1] || "png").replace("jpeg", "jpg")}`; a.removeAttribute("target"); }
    actions.append(a);
  }
  const tank = el("button", "button", item.in_aquarium ? "Remove from aquarium" : "Add to aquarium");
  tank.type = "button";
  tank.addEventListener("click", async () => {
    await saveResource({ ...item, in_aquarium: !item.in_aquarium });
    toast(item.in_aquarium ? "Taken out of the aquarium" : "Now floating in your aquarium 🫧");
    dialog.close();
  });
  actions.append(tank);

  // Feed it to a creature → opens that creature's profile with this resource previewed
  const feedRow = el("div", "feed-row");
  feedRow.append(el("span", "feed-label", "Feed to"));
  app.creatures.forEach((c) => {
    const feed = el("button", "button small", c.name);
    feed.type = "button";
    feed.title = `Preview what ${item.title} does to ${c.name} the ${SPECIES[c.species].name}`;
    feed.addEventListener("click", () => { dialog.close(); app.openCreature(c.id, item.id); });
    feedRow.append(feed);
  });

  const edit = el("button", "button", "Edit");
  edit.type = "button";
  edit.addEventListener("click", () => { dialog.close(); startEdit(item); });
  const del = el("button", "button danger", "Delete");
  del.type = "button";
  del.addEventListener("click", async () => {
    dialog.close();
    await removeResources([item]);   // shows "Deleted … · Undo"
  });
  actions.append(edit, del);
  body.append(actions);
  if (app.creatures.length) body.append(feedRow);

  dialog.append(close, body);
  if (!dialog.open) dialog.showModal();
}

export function setupResourceDialog({ onEdit }) {
  startEdit = onEdit;
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); }); // click outside closes
}
