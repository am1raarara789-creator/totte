// Global search: press "/" (or ⌘K / Ctrl+K, or the search box in the top bar) on any page.
// Finds resources, creatures, groups and boards, and offers a few actions. ↑ ↓ to move, Enter to open, Esc to close.
import { app, el } from "../app.js";
import { CATEGORY_LABELS } from "../store.js";
import { preview } from "./preview.js";
import { SPECIES } from "../creatures.js";
import { openCapture } from "./capture.js";
import { showCollectionFiltered } from "../views/collection.js";

// ── Values to tweak ──
const MAX_RESOURCES = 8;   // resource results shown at most
const RECENT = 5;          // with an empty search: this many recently viewed resources

const dialog = document.getElementById("search-dialog");
let input, results, rows = [], current = 0;

const words = (q) => q.toLowerCase().split(/\s+/).filter(Boolean);
const hits = (text, q) => words(q).every((w) => text.toLowerCase().includes(w));

function resourceText(i) {
  return [i.title, i.notes, i.source_name, i.creator, i.font_family, CATEGORY_LABELS[i.category], ...(i.tags || []), ...(i.colors || [])].join(" ");
}

function build(q) {
  const out = [];   // [group, { label, meta, icon (node or text), run }]
  if (!q) {
    app.items.filter((i) => i.viewed_at).sort((a, b) => b.viewed_at - a.viewed_at).slice(0, RECENT)
      .forEach((i) => out.push(["Recently viewed", { label: i.title, meta: CATEGORY_LABELS[i.category], icon: preview(i, { sample: "Aa" }), run: () => app.openResource(i.id) }]));
  } else {
    app.items.filter((i) => hits(resourceText(i), q)).slice(0, MAX_RESOURCES)
      .forEach((i) => out.push(["Resources", { label: i.title, meta: CATEGORY_LABELS[i.category], icon: preview(i, { sample: "Aa" }), run: () => app.openResource(i.id) }]));
    app.creatures.filter((c) => hits(`${c.name} ${SPECIES[c.species]?.name}`, q))
      .forEach((c) => out.push(["Creatures", { label: c.name, meta: SPECIES[c.species]?.name, icon: "◖", run: () => app.openCreature(c.id) }]));
    app.groups.filter((g) => hits(g.name, q))
      .forEach((g) => out.push(["Groups", { label: g.name, meta: "Group", icon: "▤", run: () => showCollectionFiltered({ group: g.id }) }]));
    app.boards.filter((b) => hits(b.name, q))
      .forEach((b) => out.push(["Boards", { label: b.name, meta: `${b.items.length} pieces`, icon: "▦", run: () => { location.hash = `boards/${b.id}`; } }]));
    const tags = [...new Set(app.items.flatMap((i) => i.tags || []))].filter((t) => hits(t, q)).slice(0, 4);
    tags.forEach((t) => out.push(["Tags", { label: `#${t}`, meta: "Show in collection", icon: "#", run: () => showCollectionFiltered({ tag: t }) }]));
  }
  // actions are always offered
  if (q) out.push(["Actions", { label: `Discover “${q}” in free libraries`, meta: "Fetch", icon: "↗", run: () => { location.hash = "fetch/discover"; setTimeout(() => {
    const box = document.getElementById("discover-input"); box.value = q; document.getElementById("discover-form").requestSubmit(); }, 60); } }]);
  out.push(["Actions", { label: "Add a resource", meta: "Upload, paste or link", icon: "+", run: () => openCapture() }]);
  [["aquarium", "Aquarium"], ["collection", "Collection"], ["boards", "Boards"], ["species", "Species"], ["fetch", "Fetch"]]
    .filter(([, name]) => !q || hits(name, q))
    .forEach(([hash, name]) => out.push(["Go to", { label: name, meta: "Page", icon: "→", run: () => { location.hash = hash; } }]));
  return out;
}

function draw() {
  const q = input.value.trim();
  const found = build(q);
  results.innerHTML = "";
  rows = [];
  let group = null;
  if (q && !found.some(([g]) => g !== "Actions" && g !== "Go to")) results.append(el("p", "none", `Nothing in your library matches “${q}”.`));
  found.forEach(([g, r]) => {
    if (g !== group) { results.append(el("div", "label group-label", g)); group = g; }
    const b = el("button", "result");
    b.type = "button";
    b.setAttribute("role", "option");
    const icon = typeof r.icon === "string" ? el("span", "glyph", r.icon) : r.icon;
    b.append(icon, el("span", "t", r.label), el("span", "m", r.meta || ""));
    b.addEventListener("click", () => choose(r));
    b.addEventListener("mousemove", () => highlight(rows.indexOf(b)));
    results.append(b);
    rows.push(b);
    b.run = r.run;
  });
  highlight(0);
}

function highlight(i) {
  current = Math.max(0, Math.min(rows.length - 1, i));
  rows.forEach((r, k) => r.classList.toggle("is-current", k === current));
  rows[current]?.scrollIntoView({ block: "nearest" });
}

function choose(r) {
  dialog.close();
  document.querySelectorAll("dialog[open]").forEach((d) => d.close());
  r.run();
}

export function openSearch() {
  if (dialog.open) return;
  dialog.innerHTML = "";
  // the field: input + key hints on the left, a round arrow button on the right (like "Ask the pond")
  input = el("input", "palette-input");
  input.type = "search";
  input.placeholder = "Search resources, creatures, groups, boards…";
  input.setAttribute("aria-label", "Search everything");
  const go = el("button", "round-go", "→");
  go.type = "button";
  go.setAttribute("aria-label", "Open the highlighted result");
  go.addEventListener("click", () => rows[current] && choose({ run: rows[current].run }));
  const left = el("div");
  left.append(input, el("small", "hints", "esc close · ↑↓ move · ↵ open"));
  const field = el("div", "ask-field");
  field.append(left, go);
  results = el("div", "results");
  results.setAttribute("role", "listbox");
  dialog.append(field, results);
  input.addEventListener("input", draw);
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); highlight(current + 1); }
    if (e.key === "ArrowUp") { e.preventDefault(); highlight(current - 1); }
    if (e.key === "Enter" && rows[current]) { e.preventDefault(); choose({ run: rows[current].run }); }
  });
  dialog.showModal();
  draw();
  input.focus();
}

export function setupSearch() {
  document.getElementById("search-open").addEventListener("click", openSearch);
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
  window.addEventListener("keydown", (e) => {
    const typing = e.target.closest?.("input, textarea, select, [contenteditable]");
    if ((e.key === "/" && !typing && !document.querySelector("dialog[open]")) || (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey))) {
      e.preventDefault();
      openSearch();
    }
  });
}
