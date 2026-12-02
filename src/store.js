// Your collection, saved in this browser so it survives refreshes.
//   • Resources (with uploaded images) live in IndexedDB — the browser's built-in database, which can hold real image files.
//   • Small settings (like "starter items already added") live in localStorage.
// If the browser blocks storage (e.g. a private window), the collection works in memory for this visit.

import { FRESH_START } from "./exhibition.js";   // exhibition mode: start with an empty collection on every refresh

// ── Values to tweak ──
const DB_NAME = "fetch";
const STORE = "resources";
const OPEN_TIMEOUT_MS = 3000;             // if the database hasn't opened by then, work in memory for this visit (never load empty)
const SEEDED_KEY = "fetch-seeded-v1";     // set once the starter resources have been added
const OLD_SAVED_KEY = "fetch-saved";      // the "Saved" list from the earlier version of fetch
export const CATEGORIES = ["typography", "graphics", "illustrations", "photography", "textures", "patterns", "shapes", "colors"];
export const CATEGORY_LABELS = { typography: "Typography", graphics: "Graphics", illustrations: "Illustrations",
  photography: "Photography", textures: "Textures", patterns: "Patterns", shapes: "Shapes", colors: "Colors" };

// ── The database ──
let dbPromise = null;
const memory = new Map();       // fallback when IndexedDB isn't available
let useMemory = false;

function openDb() {
  dbPromise ??= new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) { reject(new Error("no IndexedDB")); return; }
    setTimeout(() => reject(new Error("database took too long to open")), OPEN_TIMEOUT_MS);   // ignored if it already opened
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "id" }); // first visit: make the table
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();   // let another tab upgrade or delete the database instead of getting stuck
      if (!FRESH_START) { resolve(db); return; }
      // Exhibition mode: empty the collection before anything else can read it
      const wipe = db.transaction(STORE, "readwrite");
      wipe.objectStore(STORE).clear();
      wipe.oncomplete = () => resolve(db);
      wipe.onerror = () => reject(wipe.error);
    };
    request.onerror = () => reject(request.error);
  }).catch((error) => { console.warn("totte: storage unavailable, keeping the collection in memory", error); useMemory = true; return null; });
  return dbPromise;
}

// Run one database operation and wait for it to finish
async function run(mode, action) {
  const db = await openDb();
  if (useMemory || !db) return action(null)?.result;   // memory mode: the actions hand back { result } like a real request ("?." = skip if nothing came back)
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const request = action(transaction.objectStore(STORE));
    transaction.oncomplete = () => resolve(request?.result);
    transaction.onerror = () => reject(transaction.error);
  });
}

// ── Change notifications (so every page redraws when the collection changes) ──
const listeners = new Set();
export const onCollectionChange = (fn) => listeners.add(fn);
const changed = () => listeners.forEach((fn) => fn());

// ── Reading and writing resources ──
export async function allResources() {
  const list = await run("readonly", (s) => (s ? s.getAll() : { result: [...memory.values()] }));
  return (list || []).sort((a, b) => b.created - a.created);   // newest first
}

export async function getResource(id) {
  return run("readonly", (s) => (s ? s.get(id) : { result: memory.get(id) }));
}

export async function saveResource(item) {
  const now = Date.now();
  const full = { tags: [], colors: [], in_aquarium: true, notes: "", ...item, id: item.id || `res-${now}-${Math.random().toString(36).slice(2, 7)}`, created: item.created || now, updated: now };
  await run("readwrite", (s) => (s ? s.put(full) : memory.set(full.id, full)));
  changed();
  return full;
}

export async function deleteResource(id) {
  await run("readwrite", (s) => (s ? s.delete(id) : memory.delete(id)));
  changed();
}

// Remove every resource at once (the starters are not added back: the "seeded" flag stays set)
export async function clearResources() {
  await run("readwrite", (s) => (s ? s.clear() : memory.clear()));
  changed();
}

// ── Showing a resource's picture ──
// Uploaded images are stored as files ("Blobs"); the page needs a temporary address for them.
const blobUrls = new Map();
export function imageOf(item) {
  if (item.image instanceof Blob) {
    if (!blobUrls.has(item.id) || blobUrls.get(item.id).blob !== item.image) {
      blobUrls.set(item.id, { blob: item.image, url: URL.createObjectURL(item.image) });
    }
    return blobUrls.get(item.id).url;
  }
  return item.image_url || null;
}

// ── Turning a found resource (from the live search engine) into a collection item ──
const FROM_SEARCH = { typography: "typography", stickers: "graphics", icons: "graphics", illustrations: "illustrations",
  photos: "photography", textures: "textures", shapes: "shapes", palettes: "colors" };

export function fromSearchResult(r) {
  return {
    title: r.title,
    category: FROM_SEARCH[r.category] || "graphics",
    tags: [...new Set([...(r.mood_tags || []), ...(r.style_tags || [])].map((t) => String(t).toLowerCase()).filter((t) => t.length < 20))].slice(0, 6),
    source_url: r.source_url && !r.source_url.startsWith("data:") ? r.source_url : null,
    image_url: r.category === "typography" || r.category === "palettes" ? null : (r.extra?.flat_preview || r.preview_url),
    download_url: r.download_url && !r.download_url.startsWith("data:") ? r.download_url : null,
    cutout: !!r.extra?.cutout,                 // rawpixel stickers: cut out their flat background when shown
    font_family: r.extra?.family || null,
    font_google: !!r.extra?.google,
    colors: r.extra?.colors || (r.category === "shapes" ? r.extra?.colours || [] : []),
    creator: r.creator || null,
    license_name: r.license_name || null,
    license_url: r.license_url || null,
    commercial_ok: r.commercial_ok ?? null,
    attribution_required: r.attribution_required ?? null,
    source_name: r.source_name || null,
    origin: "web",
    notes: "",
  };
}

// ── First visit: add a few real starter resources, and bring over anything saved in the old version ──
const STARTERS = [   // [snapshot file, category in the snapshot, position]
  ["boards/quiet-seaside-zine-90s-japan.json", "stickers", 0], ["boards/quiet-seaside-zine-90s-japan.json", "stickers", 2],
  ["boards/quiet-seaside-zine-90s-japan.json", "illustrations", 0], ["boards/quiet-seaside-zine-90s-japan.json", "typography", 1],
  ["boards/quiet-seaside-zine-90s-japan.json", "palettes", 1], ["boards/two-colour-riso.json", "stickers", 1],
  ["boards/swiss-editorial-grid.json", "illustrations", 0], ["boards/quiet-seaside-zine-90s-japan.json", "textures", 0],
  ["boards/two-colour-riso.json", "palettes", 0], ["boards/quiet-seaside-zine-90s-japan.json", "shapes", 0],
];

export async function seedIfFirstVisit() {
  if (FRESH_START) return;   // exhibition mode: every visitor starts with an empty collection
  let seeded = false;
  try { seeded = localStorage.getItem(SEEDED_KEY) === "yes"; } catch { /* storage blocked */ }
  if (seeded || (await allResources()).length) return;
  const files = {};
  let t = Date.now() - STARTERS.length * 1000;
  for (const [file, category, index] of STARTERS) {
    try {
      files[file] ??= await (await fetch(file)).json();
      const r = files[file].pools?.[category]?.[index];
      if (r) await saveResource({ ...fromSearchResult(r), origin: "starter", created: (t += 1000) });
    } catch { /* a missing snapshot just means fewer starters */ }
  }
  try {
    const old = JSON.parse(localStorage.getItem(OLD_SAVED_KEY) || "[]");
    for (const r of old) await saveResource({ ...fromSearchResult(r), origin: "saved" });
    localStorage.setItem(SEEDED_KEY, "yes");
  } catch { /* fine */ }
}
