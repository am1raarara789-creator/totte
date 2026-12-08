// Your collection, saved in this browser so it survives refreshes.
//   • Resources (with uploaded images) live in IndexedDB — the browser's built-in database, which can hold real image files.
//   • Small settings (like "starter items already added") live in localStorage.
// If the browser blocks storage (e.g. a private window), the collection works in memory for this visit.

import { FRESH_START } from "./exhibition.js";   // exhibition mode: start with an empty collection on every refresh

// ── Values to tweak ──
const DB_NAME = "fetch";
const DB_VERSION = 2;                     // 1 = resources only; 2 adds groups and boards (existing resources are kept)
const STORE = "resources";
const OPEN_TIMEOUT_MS = 3000;             // if the database hasn't opened by then, work in memory for this visit (never load empty)
const SEEDED_KEY = "fetch-seeded-v1";     // set once the starter resources have been added
const ADD_STARTERS = false;   // true = a first visit starts with ~10 example resources; false = it starts empty
const STARTERS_CLEARED_KEY = "totte-starters-cleared-v1";   // set once old example resources were taken out
const OLD_SAVED_KEY = "fetch-saved";      // the "Saved" list from the earlier version of fetch
export const GRAPHIC_HATCH_EVERY = 3;     // every 3rd graphic you add hatches a creature (the others float in as objects)
export const CATEGORIES = ["typography", "graphics", "illustrations", "photography", "textures", "patterns", "shapes", "colors", "sound", "video", "references"];
export const CATEGORY_LABELS = { typography: "Typography", graphics: "Graphics", illustrations: "Illustrations",
  photography: "Photography", textures: "Textures", patterns: "Patterns", shapes: "Shapes", colors: "Colours",
  sound: "Sound", video: "Video", references: "References" };

// ── Files you can upload ──
export const MAX_FILE_MB = 200;   // biggest file you can add (they're kept inside the browser, so huge videos fill it up)
// What the file picker offers: pictures, fonts, sound and video
export const ACCEPT_FILES = "image/*,audio/*,video/*,.ttf,.otf,.woff,.woff2,.mp3,.wav,.m4a,.ogg,.mp4,.mov,.webm";
// What kind of file this is: "image", "font", "audio", "video", or null (something we can't use).
// Some files (fonts especially, and iPad files) arrive without a type, so the name's ending counts too.
export function fileKind(f) {
  if (!f) return null;
  const type = f.type || "", name = (f.name || "").toLowerCase();
  if (type.startsWith("image/") || /\.(jpe?g|png|gif|webp|heic|heif|avif|bmp|svg)$/.test(name)) return "image";
  if (type.startsWith("font/") || /\.(ttf|otf|woff2?)$/.test(name)) return "font";
  if (type.startsWith("audio/") || /\.(mp3|wav|m4a|ogg|aac|flac)$/.test(name)) return "audio";
  if (type.startsWith("video/") || /\.(mp4|mov|webm|m4v)$/.test(name)) return "video";
  return null;
}
export const CATEGORY_FOR_KIND = { font: "typography", audio: "sound", video: "video" };
// Checks a file before it's added; returns a message for you if it can't be, or "" if it's fine
export function fileProblem(f) {
  if (!fileKind(f)) return "That file type can't be added. Try an image, a font (.ttf .otf .woff), sound (.mp3 .wav .m4a) or video (.mp4 .mov .webm).";
  if (f.size > MAX_FILE_MB * 1024 * 1024) return `That file is over ${MAX_FILE_MB} MB, too big to keep in the browser.`;
  return "";
}

// ── The database ──
// Three tables ("object stores"): resources, groups (folders you sort resources into) and boards (moodboards).
const TABLES = [STORE, "groups", "boards"];
let dbPromise = null;
const memory = Object.fromEntries(TABLES.map((t) => [t, new Map()]));   // fallback when IndexedDB isn't available
let useMemory = false;

function openDb() {
  dbPromise ??= new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) { reject(new Error("no IndexedDB")); return; }
    setTimeout(() => reject(new Error("database took too long to open")), OPEN_TIMEOUT_MS);   // ignored if it already opened
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    // First visit, or an older version: add whichever tables are missing. Existing ones (and your resources) stay untouched.
    request.onupgradeneeded = () => {
      const db = request.result;
      TABLES.forEach((t) => { if (!db.objectStoreNames.contains(t)) db.createObjectStore(t, { keyPath: "id" }); });
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();   // let another tab upgrade or delete the database instead of getting stuck
      if (!FRESH_START) { resolve(db); return; }
      // Exhibition mode: empty everything before anything else can read it
      const wipe = db.transaction(TABLES, "readwrite");
      TABLES.forEach((t) => wipe.objectStore(t).clear());
      wipe.oncomplete = () => resolve(db);
      wipe.onerror = () => reject(wipe.error);
    };
    request.onerror = () => reject(request.error);
  }).catch((error) => { console.warn("totte: storage unavailable, keeping the collection in memory", error); useMemory = true; return null; });
  return dbPromise;
}

// Run one database operation on a table and wait for it to finish.
// `action` gets the real table, or null in memory mode (then it uses `memory[table]` and hands back { result }).
async function run(table, mode, action) {
  const db = await openDb();
  if (useMemory || !db) return action(null)?.result;   // "?." = skip if nothing came back
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(table, mode);
    const request = action(transaction.objectStore(table));
    transaction.oncomplete = () => resolve(request?.result);
    transaction.onerror = () => reject(transaction.error);
  });
}

// ── Change notifications (so every page redraws when something changes) ──
const listeners = new Set();
export const onCollectionChange = (fn) => listeners.add(fn);
const changed = () => listeners.forEach((fn) => fn());

const newId = (prefix) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

// ── Reading and writing resources ──
export async function allResources() {
  const list = await run(STORE, "readonly", (s) => (s ? s.getAll() : { result: [...memory[STORE].values()] }));
  return (list || []).sort((a, b) => b.created - a.created);   // newest first
}

export async function getResource(id) {
  return run(STORE, "readonly", (s) => (s ? s.get(id) : { result: memory[STORE].get(id) }));
}

// Save a resource. Every resource has the same fields, so older saves get sensible defaults.
// { quiet: true } saves without redrawing every page (used for small things like "last viewed").
export async function saveResource(item, { quiet = false } = {}) {
  const now = Date.now();
  // A graphic decides once, when it's first saved as a graphic, whether it's one of the few that hatch a creature
  if (item.category === "graphics" && item.hatch === undefined && item.origin !== "starter") {
    const all = await run(STORE, "readonly", (s) => (s ? s.getAll() : { result: [...memory[STORE].values()] }));
    const mine = (all || []).filter((r) => r.category === "graphics" && r.origin !== "starter" && r.id !== item.id).length;
    item = { ...item, hatch: (mine + 1) % GRAPHIC_HATCH_EVERY === 0 };
  }
  const full = { tags: [], colors: [], in_aquarium: true, notes: "", favorite: false, groups: [], viewed_at: 0, used_at: 0,
    ...item, id: item.id || newId("res"), created: item.created || now, updated: quiet ? item.updated || now : now };
  await run(STORE, "readwrite", (s) => (s ? s.put(full) : memory[STORE].set(full.id, full)));
  if (!quiet) changed();
  return full;
}

export async function deleteResource(id) {
  await run(STORE, "readwrite", (s) => (s ? s.delete(id) : memory[STORE].delete(id)));
  changed();
}

// Remove every resource at once (the starters are not added back: the "seeded" flag stays set)
export async function clearResources() {
  await run(STORE, "readwrite", (s) => (s ? s.clear() : memory[STORE].clear()));
  changed();
}

// ── Groups and boards (same pattern, their own tables) ──
// group: { id, name, created }
// board: { id, name, created, updated, items: [{ id (resource id), x, y, w }] }  (x, y, w are shares of the canvas, 0–1)
export async function allOf(table) {
  const list = await run(table, "readonly", (s) => (s ? s.getAll() : { result: [...memory[table].values()] }));
  return (list || []).sort((a, b) => a.created - b.created);
}
export async function saveRecord(table, record) {
  const now = Date.now();
  const full = { ...record, id: record.id || newId(table.slice(0, 3)), created: record.created || now, updated: now };
  await run(table, "readwrite", (s) => (s ? s.put(full) : memory[table].set(full.id, full)));
  changed();
  return full;
}
export async function deleteRecord(table, id) {
  await run(table, "readwrite", (s) => (s ? s.delete(id) : memory[table].delete(id)));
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
// The same for an uploaded font, sound or video file (kept in item.media, its kind in item.media_kind)
export function mediaOf(item) {
  if (!(item.media instanceof Blob)) return null;
  if (!blobUrls.has(`m-${item.id}`) || blobUrls.get(`m-${item.id}`).blob !== item.media) {
    blobUrls.set(`m-${item.id}`, { blob: item.media, url: URL.createObjectURL(item.media) });
  }
  return blobUrls.get(`m-${item.id}`).url;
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

// Browsers that already got the example resources: take them out once (only those, never anything you added)
async function clearStarters() {
  try { if (localStorage.getItem(STARTERS_CLEARED_KEY) === "yes") return; } catch { /* storage blocked */ }
  for (const item of await allResources()) if (item.origin === "starter") await deleteResource(item.id);
  try { localStorage.setItem(STARTERS_CLEARED_KEY, "yes"); localStorage.setItem(SEEDED_KEY, "yes"); } catch { /* fine */ }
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
  if (!ADD_STARTERS) return clearStarters();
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
