// The unified search: one mood in, ranked real resources per category out.
//   1. the mood engine writes different search words per category
//   2. every source that serves that category is asked, all at the same time
//   3. results are turned into the standard format, duplicates removed, ranked by mood fit,
//      and each gets a short "why it matches"
// It also keeps a queue per category, so flinging a find away can bring the *next* real result
// (loading the next page from the source when the queue runs low).
import { CATEGORIES } from "./model.js";
import { loadMoods, interpret, moodWords } from "./mood.js";
import fontsource from "./adapters/fontsource.js";
import iconify from "./adapters/iconify.js";
import openverse from "./adapters/openverse.js";
import cleveland from "./adapters/cleveland.js";
import polyhaven from "./adapters/polyhaven.js";
import shapes from "./adapters/shapes.js";
import { palettesAdapter } from "./adapters/curated.js";

// ── Values to tweak ──
const QUERIES_USED = { typography: 1, stickers: 2, illustrations: 2, shapes: 1, icons: 2, textures: 2, palettes: 1, photos: 2 }; // search phrases per category
const REFILL_BELOW = 3;   // when fewer unused results than this are left, ask the sources for the next page
const LAZY = new Set(["photos"]); // only searched when asked for (the Library's "Photos" tab)

// Which sources serve which category, in order of preference
const ROUTES = {
  stickers: [openverse, iconify],       // rawpixel cut-outs + emoji-style stickers
  illustrations: [openverse],           // SVG drawings (mostly Wikimedia Commons)
  shapes: [shapes],                     // totte's shape maker + your art/shapes/
  icons: [iconify],
  typography: [fontsource],
  palettes: [palettesAdapter],
  textures: [polyhaven, openverse],
  photos: [openverse, cleveland],
};

export const ALL_SOURCES = [openverse, iconify, shapes, fontsource, palettesAdapter, polyhaven, cleveland];

let state = null;   // the current search: plan, ranked pools, page cursors, source status

// ── Ranking ──

// Score a resource by how many on-mood words appear in its title and tags; explain the best hits.
function rank(resource, words) {
  const text = [resource.title, ...resource.mood_tags, ...resource.style_tags].join(" ").toLowerCase();
  const hits = words.filter((w) => w.length > 2 && text.includes(w));
  let score = hits.length;
  if (resource.category === "typography" && resource.mood_tags[0]?.startsWith("suggested")) score += 5;
  if (resource.category === "typography" && resource.mood_tags[0] === "from your font list") score += 4;
  if (resource.category === "palettes") score += resource.mood_tags.length * 2;
  if (resource.category === "shapes") score += resource.mood_tags.length * 2 + (resource.origin === "yours" ? 6 : 0);
  if (resource.extra.cutout) score += 1; // real cut-out objects first among stickers
  if (resource.preview_url || resource.category === "typography" || resource.category === "palettes") score += 0.5;
  const why = resource.category === "typography"
    ? `${resource.mood_tags[0] || "font"}${resource.extra.fontCategory ? ` · ${resource.extra.fontCategory}` : ""}`
    : hits.length ? `matches ${[...new Set(hits)].slice(0, 3).map((h) => `“${h}”`).join(", ")}` : "related result";
  return { ...resource, score, why };
}

// ── Asking the sources ──

async function ask(category, adapter, query, page) {
  const key = `${adapter.id}|${query}`;
  try {
    const { items, next } = await adapter.search({ category, query, plan: state.plan, page });
    state.cursors[category][key] = { adapter, query, next };
    state.status[adapter.id] = { name: adapter.name, origin: adapter.origin, ok: true, count: (state.status[adapter.id]?.count || 0) + items.length };
    return items;
  } catch (error) {
    console.warn(`totte: ${adapter.name} failed for “${query}”:`, error.message);
    state.cursors[category][key] = { adapter, query, next: null };
    state.status[adapter.id] = { name: adapter.name, origin: adapter.origin, ok: false, error: error.message, count: state.status[adapter.id]?.count || 0 };
    return [];
  }
}

function addToPool(category, items) {
  const pool = state.pools[category];
  const seen = new Set(pool.map((r) => r.id).concat(pool.map((r) => r.preview_url).filter(Boolean)));
  pool.forEach((r) => seen.add(`${r.source_name}|${r.title.toLowerCase()}`));
  // Skip repeats: same id, same picture, or the same title from the same source ("White petunias" ×4)
  const fresh = items.filter((r) => {
    const key = `${r.source_name}|${r.title.toLowerCase()}`;
    if (seen.has(r.id) || (r.preview_url && seen.has(r.preview_url)) || seen.has(key)) return false;
    seen.add(key);
    return true;
  })
    .map((r) => rank(r, state.words));
  // Keep already-shown results where they are; sort only the new ones, best first
  fresh.sort((a, b) => b.score - a.score);
  pool.push(...fresh);
}

async function searchCategory(category) {
  const plan = state.plan;
  const queries = ["typography", "palettes", "shapes"].includes(category)
    ? [plan.text]
    : plan.queries[category].slice(0, QUERIES_USED[category]);
  const jobs = ROUTES[category].flatMap((adapter) => queries.map((q) => ask(category, adapter, q, 0)));
  const batches = await Promise.all(jobs);
  // Interleave sources so one site doesn't fill the whole category
  const mixed = [];
  for (let i = 0; batches.some((b) => i < b.length); i++) batches.forEach((b) => b[i] && mixed.push(b[i]));
  addToPool(category, mixed);
}

// ── Public functions ──

// Search everything for a mood. Returns { plan, pools, status } — pools are ranked lists per category.
export async function searchMood(text) {
  await loadMoods();
  const plan = interpret(text);
  state = {
    plan, words: moodWords(plan),
    pools: Object.fromEntries(CATEGORIES.map((c) => [c, []])),
    used: Object.fromEntries(CATEGORIES.map((c) => [c, 0])),
    cursors: Object.fromEntries(CATEGORIES.map((c) => [c, {}])),
    status: {},
  };
  await Promise.all(CATEGORIES.filter((c) => !LAZY.has(c)).map(searchCategory));
  return { plan, pools: state.pools, status: state.status };
}

// Search a category that hasn't been searched yet (e.g. photos, when the Library asks for them).
export async function ensureCategory(category) {
  if (!state || state.pools[category].length || Object.keys(state.cursors[category]).length) return;
  await searchCategory(category);
}

// Rebuild a search from a saved snapshot (offline): same pools, no more pages to load.
export async function restoreSearch(snapshot) {
  await loadMoods();
  const plan = interpret(snapshot.vibe);
  state = {
    plan, words: moodWords(plan),
    pools: Object.fromEntries(CATEGORIES.map((c) => [c, (snapshot.pools?.[c] || []).map((r) => ({ ...r, origin: r.origin === "live" ? "snapshot" : r.origin, fetched_on: r.fetched_on || snapshot.made }))])),
    used: Object.fromEntries(CATEGORIES.map((c) => [c, 0])),
    cursors: Object.fromEntries(CATEGORIES.map((c) => [c, { snapshot: { next: null } }])),
    status: { snapshot: { name: `Saved snapshot (${snapshot.made})`, origin: "snapshot", ok: true, count: 0 } },
  };
  return { plan, pools: state.pools, status: state.status };
}

// Take the next unused result of a category (used for the first board and for spares).
export async function nextResult(category) {
  if (!state) return null;
  const left = state.pools[category].length - state.used[category];
  if (left < REFILL_BELOW) await loadMore(category);
  const item = state.pools[category][state.used[category]];
  if (item) state.used[category] += 1;
  return item || null;
}

// Ask every source that still has pages for the next one.
export async function loadMore(category) {
  const open = Object.values(state.cursors[category]).filter((c) => c.next !== null);
  const batches = await Promise.all(open.map((c) => ask(category, c.adapter, c.query, c.next)));
  addToPool(category, batches.flat());
}

export function currentSearch() {
  return state;
}
