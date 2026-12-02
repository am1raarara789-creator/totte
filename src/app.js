// Shared state for every page: your collection, your creatures, and small helpers (toast messages,
// opening pop-ups). Pages call onChange() to redraw whenever something changes.
import { allResources, seedIfFirstVisit, onCollectionChange, saveResource, deleteResource } from "./store.js";
import { loadCreatures, saveCreatures, SPECIES, lookOf, stageIndex, hatches, creatureFor } from "./creatures.js";

export const app = {
  items: [],              // your collection (newest first)
  byId: new Map(),        // the same items, looked up by id
  creatures: [],          // your creatures (saved in localStorage)
  openResource: () => {}, // set by main.js: open a resource's detail pop-up
  openCreature: () => {}, // set by main.js: open a creature's profile pop-up
};

const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);
const emit = () => listeners.forEach((fn) => fn());

// Reload the collection from storage, hatch any species it has unlocked, and redraw every page
export async function reload() {
  app.items = await allResources();
  app.byId = new Map(app.items.map((i) => [i.id, i]));
  hatch();
  emit();
}

// Every pattern, colour or texture in your aquarium is a creature: make the ones that are missing
// (the tank plays their unlock animation) and remove creatures whose resource is gone or taken out
function hatch() {
  // Starter resources never hatch a creature: every coloured creature should show something the visitor added
  const wanted = app.items.filter((i) => hatches(i) && i.in_aquarium && i.origin !== "starter");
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
