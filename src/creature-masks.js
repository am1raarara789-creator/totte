// Draws the sea creatures from YOUR grey mask layers (assets/creatures/<creature>-<layer>.png, 480 × 320).
// Grey = how many dots: dark grey → big/dense dots, light grey → small/sparse, empty → none.
//   body  → dark ink dots on a light base · belly → light ink · fins + extra → accent ink · eye → drawn as it is
// The style of the dots comes from the resource: round halftone "dots", square "pixels", speckled "grain",
// or "tiles": small square tiles with a letter on each, like the koi in "Ask the pond" (type and scale patterns).
// The stages: Baby = small, pale fins → Growing = bright accent fins → Evolved = + extras, full size → Rare = + shimmer.

// ── Values to tweak ──
export const MASK_CREATURES = ["goldfish", "lobster", "jellyfish", "seahorse", "shark"];
const LAYERS = ["fins", "extra", "body", "belly", "eye"];
const OUT_W = 960, OUT_H = 640;      // drawn at 2× the mask size, so the dots stay crisp
const DOT_CELL = 11;                 // halftone grid size (px, at 2×)
const PIXEL_CELL = 13;               // pixel-style square size
const GRAIN_CELL = 5;                // grain: one chance of a speck per this many px
const TILE_CELL = 34;                // tiles: one tile (with its gap) per this many px
const TILE_GAP = 4;                  // tiles: the white gap between tiles
const TILE_LETTERS = "abcdefghijklmnopqrstuvwxyz";   // tiles: the characters printed on them
const TILE_PATCH = 0.58;             // tiles: above this "patch" value a body tile turns fully the main colour (koi markings)
const STAGE_SCALE = { Baby: 0.72, Growing: 0.86, Evolved: 1, Rare: 1.04 };

const masks = {};                    // "goldfish-body" → { data, eye image }
let ready = false;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// Load all the mask pictures once, before anything is drawn
export async function loadMasks() {
  const scratch = document.createElement("canvas");
  scratch.width = 480; scratch.height = 320;
  const g = scratch.getContext("2d", { willReadFrequently: true });
  await Promise.all(MASK_CREATURES.flatMap((name) => LAYERS.map(async (layer) => {
    const key = `${name}-${layer}`;
    try {
      const img = await loadImage(`assets/creatures/${key}${layer === "eye" ? "@2x" : ""}.png`);
      if (layer === "eye") { masks[key] = { img }; return; }
      g.clearRect(0, 0, 480, 320);
      g.drawImage(img, 0, 0, 480, 320);
      masks[key] = { data: g.getImageData(0, 0, 480, 320).data };
    } catch { /* a missing layer is simply skipped */ }
  })));
  ready = true;
}
export const masksReady = () => ready;

// How much ink a mask asks for at a point: 0 (none) … 1 (full), from its greyness and see-through-ness
function inkAt(mask, x, y) {
  const mx = Math.min(479, Math.max(0, Math.round(x / 2))), my = Math.min(319, Math.max(0, Math.round(y / 2)));
  const i = (my * 480 + mx) * 4, d = mask.data;
  const alpha = d[i + 3] / 255;
  if (alpha < 0.35) return -1;                                   // outside this layer
  const lum = (0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]) / 255;
  return Math.min(1, (1 - lum) * 1.1 + 0.08);
}

// A predictable "random" number (same creature → same speckles every time)
function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

const hexToRgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const mix = (a, b, t) => { const A = hexToRgb(a), B = hexToRgb(b); return `rgb(${A.map((v, k) => Math.round(v + (B[k] - v) * t)).join(",")})`; };

// Paint one layer in the chosen style. ink = the dot colour, base = colour shown under/between the dots (or null)
function paintLayer(ctx, mask, style, ink, base, rand, strength = 1) {
  if (style === "tiles") return paintTiles(ctx, mask, ink, base, rand, strength);
  if (style === "pixels") {
    for (let y = 0; y < OUT_H; y += PIXEL_CELL) for (let x = 0; x < OUT_W; x += PIXEL_CELL) {
      const v = inkAt(mask, x + PIXEL_CELL / 2, y + PIXEL_CELL / 2);
      if (v < 0) continue;
      ctx.fillStyle = base ? mix(base, ink, Math.min(1, v * strength)) : ink;
      ctx.fillRect(x + 1, y + 1, PIXEL_CELL - 2, PIXEL_CELL - 2);
    }
    return;
  }
  if (base) {   // the light base colour inside the shape, so the dots sit on something
    for (let y = 0; y < OUT_H; y += 3) for (let x = 0; x < OUT_W; x += 3) {
      if (inkAt(mask, x, y) >= 0) { ctx.fillStyle = base; ctx.fillRect(x, y, 3, 3); }
    }
  }
  ctx.fillStyle = ink;
  if (style === "grain") {
    for (let y = 0; y < OUT_H; y += GRAIN_CELL) for (let x = 0; x < OUT_W; x += GRAIN_CELL) {
      const v = inkAt(mask, x, y);
      if (v < 0) continue;
      for (let k = 0; k < 3; k++) if (rand() < Math.min(1, v * v * strength * 1.5 + v * 0.25)) {   // darker grey → far more specks
        const s = 1.6 + rand() * 2.6;
        ctx.fillRect(x + rand() * GRAIN_CELL, y + rand() * GRAIN_CELL, s, s);
      }
    }
    return;
  }
  // round halftone dots on a slanted grid (every other row shifted, like print)
  for (let row = 0, y = 0; y < OUT_H; y += DOT_CELL * 0.87, row++) {
    for (let x = (row % 2) * DOT_CELL / 2; x < OUT_W; x += DOT_CELL) {
      const v = inkAt(mask, x, y);
      if (v <= 0) continue;
      const r = Math.sqrt(Math.min(1, v * strength)) * DOT_CELL * 0.62;
      if (r < 0.6) continue;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
  }
}

// Tiles: a pale tile per cell with a letter on it. On the body, soft "patches" of tiles take the full
// main colour (like koi markings); everywhere else the tile is a pale mix and the letter carries the colour.
function paintTiles(ctx, mask, ink, base, rand, strength) {
  const size = TILE_CELL - TILE_GAP;
  ctx.font = `500 ${Math.round(size * 0.62)}px "IBM Plex Mono", ui-monospace, monospace`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const patchSeed = rand() * 100;
  for (let y = 0; y < OUT_H; y += TILE_CELL) for (let x = 0; x < OUT_W; x += TILE_CELL) {
    const v = inkAt(mask, x + TILE_CELL / 2, y + TILE_CELL / 2);
    if (v < 0) continue;
    // a smooth wave across the body decides where the patches are
    const patch = (Math.sin(x / 90 + patchSeed) + Math.sin(y / 70 - patchSeed * 0.7) + 2) / 4;
    const solid = base && patch > TILE_PATCH;
    const tile = solid ? ink : mix(base || "#f4f4f2", ink, Math.min(0.45, v * strength * 0.35));
    const letter = solid ? mix(ink, "#ffffff", 0.55) : mix(base || "#f4f4f2", ink, 0.85);
    ctx.fillStyle = tile;
    ctx.fillRect(x + TILE_GAP / 2, y + TILE_GAP / 2, size, size);
    ctx.fillStyle = letter;
    ctx.fillText(TILE_LETTERS[Math.floor(rand() * TILE_LETTERS.length)], x + TILE_CELL / 2, y + TILE_CELL / 2 + 1);
  }
}

// Which dot style a look gets, from the pattern its resources gave it
export function styleOf(look) {
  if (["lines", "scales"].includes(look.pattern)) return "tiles";
  if (["pixels", "triangles"].includes(look.pattern)) return "pixels";
  if (["stripes", "waves"].includes(look.pattern)) return "grain";
  return "dots";
}

// Returns a PNG picture (as a data URL) of the creature, or null if the masks aren't loaded yet
export function paintMasked(name, look, seed = 1) {
  if (!ready) return null;
  const [main, light, accent] = look.colors;
  const style = styleOf(look);
  const stage = look.stage || "Growing";
  const layer = (l) => masks[`${name}-${l}`];
  const full = document.createElement("canvas");
  full.width = OUT_W; full.height = OUT_H;
  const ctx = full.getContext("2d");
  const rand = seeded(seed);

  // back to front: fins and extras (accent) → body (dark dots on a light base) → belly (light) → eye
  // babies have soft, pale fins; from Growing on the fins take the bright accent colour
  if (layer("fins")) paintLayer(ctx, layer("fins"), style, stage === "Baby" ? light : accent, null, rand, stage === "Baby" ? 0.7 : 1.15);
  if ((stage === "Evolved" || stage === "Rare") && layer("extra")) paintLayer(ctx, layer("extra"), style, accent, null, rand, 1.15);
  if (layer("body")) paintLayer(ctx, layer("body"), style, main, light, rand);
  if (layer("belly")) paintLayer(ctx, layer("belly"), style, light, null, rand, 0.9);
  if (layer("eye")?.img) ctx.drawImage(layer("eye").img, 0, 0, OUT_W, OUT_H);

  // Rare: a soft pearly shimmer over the whole creature
  if (stage === "Rare") {
    ctx.globalCompositeOperation = "source-atop";
    const shine = ctx.createLinearGradient(0, 0, OUT_W, OUT_H);
    shine.addColorStop(0, "rgba(255,180,240,0.28)"); shine.addColorStop(0.5, "rgba(170,240,255,0.32)"); shine.addColorStop(1, "rgba(255,240,170,0.28)");
    ctx.fillStyle = shine; ctx.fillRect(0, 0, OUT_W, OUT_H);
    ctx.globalCompositeOperation = "source-over";
  }

  // smaller when young: shrink the drawing into the middle of the picture
  const out = document.createElement("canvas");
  out.width = OUT_W; out.height = OUT_H;
  const s = STAGE_SCALE[stage] || 1;
  out.getContext("2d").drawImage(full, (OUT_W * (1 - s)) / 2, (OUT_H * (1 - s)) / 2, OUT_W * s, OUT_H * s);
  return out.toDataURL("image/png");
}
