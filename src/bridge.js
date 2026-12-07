// The bridge: how things saved with the totte browser extension (the floating bubble) arrive in THIS library.
//
// A website and a browser extension can't share a database, so the extension keeps an "outbox" of captures.
// When totte is open, the extension's small helper script on this page hands the outbox over through
// window.postMessage; this file saves each capture as a normal resource (same id, so never twice) and
// answers with "ack" so the extension can empty its outbox. It also tells the extension a few colours
// from your collection, so the bubble can take on your palette.
//
// Messages FROM the extension:  { source: "totte-extension", type: "captures", items: [capture, …] }
//                               { source: "totte-extension", type: "hello" }
// Messages TO the extension:    { source: "totte-site", type: "ready" | "ack" | "palette", … }
import { app, onChange, toast } from "./app.js";
import { saveResource, getResource, CATEGORIES } from "./store.js";
import { extractColors } from "./colors.js";

// ── Values to tweak ──
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;   // ignore anything bigger (a broken or hostile message)
const TINT_COLOURS = 4;                     // how many of your colours the bubble may use

const fromExtension = (e) => e.source === window && e.data && e.data.source === "totte-extension";
const send = (message) => window.postMessage({ source: "totte-site", ...message }, location.origin);
const httpUrl = (url) => (typeof url === "string" && /^https?:\/\//.test(url) && url.length < 4000 ? url : null);
const text = (value, max = 300) => (typeof value === "string" ? value.slice(0, max).trim() : "");

// A picture sent as a data: address → a file (Blob) the library can keep
async function toBlob(dataUrl) {
  if (typeof dataUrl !== "string" || !/^data:image\/(png|jpeg|webp|gif|avif);base64,/.test(dataUrl)) return null;
  if (dataUrl.length * 0.75 > MAX_IMAGE_BYTES) return null;
  try { return await (await fetch(dataUrl)).blob(); } catch { return null; }
}

// One capture from the extension → one resource
async function store(capture) {
  const id = `ext-${String(capture.id || "").replace(/[^a-z0-9-]/gi, "").slice(0, 60)}`;
  if (id === "ext-") return null;
  if (await getResource(id)) return id;            // already here: just acknowledge it again
  const image = await toBlob(capture.image);
  const imageUrl = httpUrl(capture.image_url);
  const pageUrl = httpUrl(capture.page_url);
  const isPicture = !!(image || imageUrl);
  if (!isPicture && !pageUrl) return null;   // nothing usable: don't save it (it's still acknowledged, so it leaves the outbox)
  const category = CATEGORIES.includes(capture.category) ? capture.category : isPicture ? "graphics" : "references";
  const item = {
    id,
    title: text(capture.title, 120) || text(capture.page_title, 120) || "Saved from the web",
    category,
    image,
    image_url: image ? null : imageUrl,
    source_url: imageUrl || pageUrl,
    page_url: pageUrl,
    source_name: text(capture.page_title, 120) || null,
    tags: Array.isArray(capture.tags) ? capture.tags.map((t) => text(t, 30).toLowerCase()).filter(Boolean).slice(0, 12) : [],
    notes: text(capture.notes, 2000),
    preview_only: !!capture.preview_only,          // only a small preview could be saved (e.g. from Google Images)
    origin: "extension",
    in_aquarium: isPicture && capture.in_aquarium !== false,
    created: Number(capture.created) || Date.now(),
  };
  if (isPicture) {
    const url = image ? URL.createObjectURL(image) : imageUrl;
    item.colors = await extractColors(url);
  }
  await saveResource(item);
  return id;
}

async function receive(items) {
  if (!Array.isArray(items) || !items.length) return;
  const saved = [], done = [];
  for (const capture of items.slice(0, 50)) {
    try {
      const id = await store(capture);
      done.push(capture.id);                     // handled (saved, already here, or unusable): the outbox can let it go
      if (id) saved.push({ capture: capture.id, id });
    } catch (error) { console.warn("totte: couldn't save a capture, it stays in the outbox", error); }
  }
  send({ type: "ack", ids: done });
  if (saved.length) {
    const first = saved[0].id;
    toast(saved.length === 1 ? "1 capture arrived from the browser bubble" : `${saved.length} captures arrived from the browser bubble`, 5000,
      { label: "Open", run: () => app.openResource(first) });
  }
}

// The most common colours in your collection, for the bubble's tint
function tellPalette() {
  const tally = new Map();
  app.items.forEach((i) => (i.colors || []).forEach((c) => tally.set(c, (tally.get(c) || 0) + 1)));
  const colors = [...tally.entries()].sort((a, b) => b[1] - a[1]).slice(0, TINT_COLOURS).map(([c]) => c);
  send({ type: "palette", colors });
}

export function setupBridge() {
  window.addEventListener("message", (e) => {
    if (!fromExtension(e)) return;
    if (e.data.type === "captures") receive(e.data.items);
    if (e.data.type === "hello") { send({ type: "ready" }); tellPalette(); }
  });
  send({ type: "ready" });   // "I'm open: send me anything waiting"
  let paletteTimer;
  onChange(() => { clearTimeout(paletteTimer); paletteTimer = setTimeout(tellPalette, 1500); });
}
