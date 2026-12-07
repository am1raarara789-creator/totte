// Shared state for every page: your collection, your creatures, and small helpers (toast messages,
// opening pop-ups). Pages call onChange() to redraw whenever something changes.
import { allResources, allOf, seedIfFirstVisit, onCollectionChange, saveResource, deleteResource } from "./store.js";
import { loadCreatures, saveCreatures, SPECIES, lookOf, stageIndex, hatches, creatureFor } from "./creatures.js";

export const app = {
  items: [],              // your collection (newest first)
  byId: new Map(),        // the same items, looked up by id
  creatures: [],          // your creatures (saved in localStorage)
  groups: [],             // folders you sort resources into: { id, name }
  boards: [],             // moodboards: { id, name, items: [{ id, x, y, w }] }
  openResource: () => {}, // set by main.js: open a resource's detail pop-up
  openCreature: () => {}, // set by main.js: open a creature's profile pop-up
};

const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);
const emit = () => listeners.forEach((fn) => fn());

// Reload the collection from storage, hatch any species it has unlocked, and redraw every page
export async function reload() {
  [app.items, app.groups, app.boards] = await Promise.all([allResources(), allOf("groups"), allOf("boards")]);
  app.byId = new Map(app.items.map((i) => [i.id, i]));
  hatch();
  emit();
}

// Every pattern, colour or texture in your aquarium is a creature: make the ones that are missing
// (the tank plays their unlock animation) and remove creatures whose resource is gone or taken out
function hatch() {
  // Starter resources never hatch a creature: every coloured creature should show something the visitor added
  // (a picture whose creature you removed is marked no_creature, so it doesn't hatch again)
  const wanted = app.items.filter((i) => hatches(i) && i.in_aquarium && i.origin !== "starter" && !i.no_creature);
  const wantedIds = new Set(wanted.map((i) => i.id));
  const before = app.creatures.length;
  app.creatures = app.creatures.filter((c) => wantedIds.has(c.born));
  let changed = app.creatures.length !== before;
  for (const item of [...wanted].reverse()) {          // oldest first, so creatures keep their order
    if (app.creatures.some((c) => c.born === item.id)) continue;
    const species = creatureFor(item);
    app.creatures.push({ id: `cr-${item.id}`, species, name: SPECIES[species].name, born: item.id, applied: [item.id] });
    changed = true;
  }
  if (changed) saveCreatures(app.creatures);
}

// Change creatures, save them, and announce any that moved up a stage
// (the profile and the tank listen for "creature-evolved" to play their evolution animation)
export function updateCreatures(change) {
  const stageNow = (c) => stageIndex(lookOf(c, app.byId).stage);
  const before = new Map(app.creatures.map((c) => [c.id, stageNow(c)]));
  change(app.creatures);
  saveCreatures(app.creatures);
  hatch();
  emit();
  for (const c of app.creatures) {
    if (before.has(c.id) && stageNow(c) > before.get(c.id)) {
      window.dispatchEvent(new CustomEvent("creature-evolved", { detail: { id: c.id, stage: lookOf(c, app.byId).stage } }));
    }
  }
}

export async function startApp() {
  app.creatures = loadCreatures();
  await seedIfFirstVisit();
  onCollectionChange(reload);
  await reload();
}

// Remember when a resource was last opened or used, without redrawing every page
// (sorting by "Recently viewed" / "Recently used" reads these)
export function markViewed(item) { item.viewed_at = Date.now(); saveResource(item, { quiet: true }); }
export function markUsed(item) { item.used_at = Date.now(); saveResource(item, { quiet: true }); }

// How many creatures a resource has been fed to (or hatched)
export const creaturesUsing = (id) => app.creatures.filter((c) => c.applied?.includes(id) || c.born === id);

// Resources that belong with this one: same group, shared tags, same category, similar colours.
// A simple score, highest first. No AI needed: these are things you decided yourself.
export function relatedTo(item, limit = 8) {
  const tags = new Set(item.tags || []);
  const groups = new Set(item.groups || []);
  const near = (a, b) => {
    const n = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const [x, y] = [n(a), n(b)];
    return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) < 60;
  };
  return app.items.filter((o) => o.id !== item.id).map((o) => {
    let score = 0;
    (o.tags || []).forEach((t) => { if (tags.has(t)) score += 3; });
    (o.groups || []).forEach((g) => { if (groups.has(g)) score += 4; });
    if (o.category === item.category) score += 1;
    if ((item.colors || []).some((a) => (o.colors || []).some((b) => near(a, b)))) score += 2;
    return [score, o];
  }).filter(([score]) => score >= 2).sort((a, b) => b[0] - a[0]).slice(0, limit).map(([, o]) => o);
}

// A short message at the bottom of the screen, optionally with one button (e.g. "Undo")
let toastTimer;
export function toast(text, ms = 2600, action = null) {
  const box = document.getElementById("toast");
  box.textContent = text;
  if (action) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "toast-action";
    b.textContent = action.label;
    b.addEventListener("click", () => { box.classList.remove("is-on"); action.run(); });
    box.append(b);
  }
  box.classList.toggle("has-action", !!action);
  // a "popover" sits above open pop-up windows, so the message is never hidden behind one
  if (box.showPopover) { try { box.hidePopover(); } catch { /* wasn't showing */ } box.showPopover(); }
  box.classList.add("is-on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove("is-on"), ms);
}

// Delete resources, with a few seconds to change your mind: "Undo" puts them back exactly as they were
// (same id, picture and date, so creatures that were fed them get them back too)
const UNDO_MS = 7000;
export async function removeResources(items) {
  if (!items.length) return;
  const copies = items.map((i) => ({ ...i }));
  for (const item of items) await deleteResource(item.id);
  const what = items.length === 1 ? `“${items[0].title}”` : `${items.length} resources`;
  toast(`Deleted ${what}`, UNDO_MS, {
    label: "Undo",
    run: async () => {
      for (const copy of copies) await saveResource(copy);
      toast(`Restored ${what}`);
    },
  });
}

// Small helper used everywhere: make an element with a class and text (text is never treated as HTML)
export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

// Only allow normal web links and the site's own files (never "javascript:" tricks hidden in data)
export function safeUrl(url) {
  if (typeof url !== "string") return null;
  return /^https?:\/\//.test(url) || /^(boards|art|data)\//.test(url) || url.startsWith("data:image/") || url.startsWith("blob:") ? url : null;
}
