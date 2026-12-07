// The creatures: species, how your resources change them, and how they're drawn (SVG, built from parts:
// body, tail, fins, pattern, eye, sheen, decorations).
//
// THE RULES (deterministic: the same resources always give the same look)
//   • colours  — a Colors resource, or the main colours read from any picture → body and fin colours
//   • pattern  — Textures / Patterns / Typography → dots, stripes, scales, triangles, waves or "type lines"
//   • fins     — Shapes / Graphics / Illustrations → petal fins (floral), crystal fins (geometric),
//                round fins (soft / bubbly) or flowing fins (waves, ribbons)
//   • sheen    — anything tagged iridescent / pearl / holo / shimmer → a pearlescent glow
//   • stage    — 0 resources = Baby, 1–2 = Growing, 3+ = Evolved, and the species' special combination = Rare
import { paintMasked, masksReady, MASK_CREATURES } from "./creature-masks.js";
// The pets use your mask designs too: which design each species is drawn as
const MASK_OF = { petalfin: "goldfish", pearlfin: "seahorse", dreamscale: "jellyfish", crystalfish: "lobster" };
import { warmth } from "./colors.js";

// ── Values to tweak ──
const CREATURES_KEY = "fetch-creatures-v1";
const STAGES = ["Baby", "Growing", "Evolved", "Rare"];
const STAGE_SCALE = { Baby: 0.72, Growing: 0.86, Evolved: 1, Rare: 1.04 };   // creatures grow as they evolve
export { STAGES };

export const SPECIES = {
  petalfin: {
    name: "Petalfin", rarity: "Common", colors: ["#1e2c4d", "#7fe0f0", "#ff4fa0"], fins: "petal", dots: "dots",
    personality: "Gentle and curious. Drifts towards warm light and anything that blooms.",
    rareName: "Blossom Petalfin", rareHint: "petal fins + a warm palette + a texture",
    isRare: (t) => t.fins === "petal" && t.warm > 0.08 && t.categories.some((c) => c === "textures" || c === "patterns"),
  },
  crystalfish: {
    name: "Crystalfish", rarity: "Uncommon", colors: ["#1b2a3a", "#ffd36e", "#ff5a3c"], fins: "crystal", dots: "pixels",
    personality: "Precise and a little shy. Catches the light at sharp angles.",
    rareName: "Prism Crystalfish", rareHint: "crystal fins + a cool palette + a triangle pattern",
    isRare: (t) => t.fins === "crystal" && t.warm < -0.05 && t.pattern === "triangles",
    unlock: { hint: "Grow your collection to 15 resources", test: (items) => items.length >= 15,
      progress: (items) => [items.length, 15, "resources"] },
  },
  pearlfin: {
    name: "Pearlfin", rarity: "Common", colors: ["#2b3a66", "#d9f3ff", "#b48cff"], fins: "flowing", dots: "dots",
    personality: "Calm and dreamy. Glows softly when you visit.",
    rareName: "Moonpearl", rareHint: "a pearlescent sheen + a photo + a palette",
    isRare: (t) => t.sheen && t.categories.includes("photography") && t.categories.includes("colors"),
  },
  dreamscale: {
    name: "Dreamscale", rarity: "Rare", colors: ["#2a1f4f", "#8be3d1", "#ff4fd8"], fins: "round", dots: "pixels",
    personality: "Unpredictable and playful. Wears every idea you give it at once.",
    rareName: "Kaleidoscale", rareHint: "resources from 5 different categories",
    isRare: (t) => new Set(t.categories).size >= 5,
    unlock: { hint: "Evolve any creature to stage 3 (feed it 3 resources)", test: (items, creatures) => creatures.some((c) => c.applied.length >= 3),
      progress: (items, creatures) => [Math.max(0, ...creatures.map((c) => c.applied.length)), 3, "fed to one creature"] },
  },
};

// ── Your creature designs (assets/creatures/). They start plain white, like the Totte logo,
// and take their colours and pattern from the pattern / colour / texture that unlocks them. ──
const WHITE = ["#ffffff", "#ffffff", "#ffffff"];
const MASK_SPECIES = {
  goldfish: { name: "Goldfish", rarity: "Common", unlockHint: "Add a colour palette (or a texture)", personality: "Bright and bubbly. Shows off every colour it's given." },
  jellyfish: { name: "Jellyfish", rarity: "Uncommon", unlockHint: "Add a colour palette or a texture", personality: "Soft and drifting. Glows in the colours of the moment." },
  shark: { name: "Shark", rarity: "Uncommon", unlockHint: "Add a pattern", personality: "Fast and sharp-eyed. Loves a strong, graphic pattern." },
  lobster: { name: "Lobster", rarity: "Rare", unlockHint: "Add a pattern, or a few graphics", personality: "Patient and a little grumpy. Collects tiny details." },
  seahorse: { name: "Seahorse", rarity: "Rare", unlockHint: "Add a texture, or a few graphics", personality: "Shy and elegant. Curls up around rough, tactile things." },
};
for (const [id, sp] of Object.entries(MASK_SPECIES)) {
  SPECIES[id] = {
    ...sp, colors: WHITE, fins: "round", dots: "dots",
    rareName: `Prismatic ${sp.name}`, rareHint: "feed it things from 3 different categories",
    isRare: (t) => new Set(t.categories).size >= 3,
  };
}
export const isMaskSpecies = (id) => id in MASK_SPECIES;

// Not yet in this version: shown as silhouettes on the Species page
export const UNDISCOVERED = [
  { name: "Glassjelly", hint: "Undiscovered — a future species", shape: "jelly" },
  { name: "Coralwing", hint: "Undiscovered — a future species", shape: "ray" },
];

// ── Saved creatures ──
const STARTERS = [
  { id: "cr-momo", species: "petalfin", name: "Momo", applied: [] },
  { id: "cr-opal", species: "pearlfin", name: "Opal", applied: [] },
];
const NEW_NAMES = { crystalfish: "Quartz", dreamscale: "Mirage", petalfin: "Peony", pearlfin: "Nacre" };

export function loadCreatures() {
  try {
    const saved = JSON.parse(localStorage.getItem(CREATURES_KEY));
    // keep only creatures made from your designs (the old starter pets are gone)
    if (Array.isArray(saved)) return saved.filter((c) => isMaskSpecies(c.species) && c.born);
  } catch { /* storage blocked: start fresh */ }
  return [];
}

export function saveCreatures(list) {
  try { localStorage.setItem(CREATURES_KEY, JSON.stringify(list)); } catch { /* private window */ }
}

// Hatch species whose unlock condition your collection now meets. Returns the newly hatched creatures.
export function checkUnlocks(creatures, items) {
  return [];   // species no longer hatch on their own: every creature comes from a pattern, colour or texture you add
  const hatched = [];
  for (const [id, sp] of Object.entries(SPECIES)) {
    if (!sp.unlock || creatures.some((c) => c.species === id)) continue;
    if (sp.unlock.test(items, creatures)) hatched.push({ id: `cr-${id}-${Date.now()}`, species: id, name: NEW_NAMES[id] || sp.name, applied: [] });
  }
  return hatched;
}

// ── From resources to a look ──
const hash = (text) => [...String(text)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
const has = (text, words) => words.some((w) => text.includes(w));

// What one resource does to a creature: every resource changes the dot pattern (by its words, or, if none
// match, by a fixed choice based on its id); its colours recolour the dots; shapes / graphics / illustrations
// also change the fins.
export const PATTERNS = ["dots", "pixels", "stripes", "scales", "triangles", "waves", "lines"];
export function effectOf(item) {
  const text = `${item.title} ${(item.tags || []).join(" ")} ${item.notes || ""}`.toLowerCase();
  const effect = { colors: (item.colors || []).slice(0, 5), category: item.category };
  if (has(text, ["iridescent", "pearl", "holo", "opal", "shimmer", "glitter", "nacre", "rainbow", "glass"])) effect.sheen = true;

  effect.pattern = item.category === "typography" ? "lines"
    : has(text, ["pixel", "8-bit", "8bit", "mosaic", "retro game", "bitmap", "tile"]) ? "pixels"
    : has(text, ["dot", "polka", "halftone", "spot", "bubble", "riso"]) ? "dots"
    : has(text, ["stripe", "line", "linen", "wood", "grain", "rain"]) ? "stripes"
    : has(text, ["scale", "fish", "shell", "brick", "feather"]) ? "scales"
    : has(text, ["geometric", "grid", "triangle", "crystal", "concrete", "check", "diamond", "swiss"]) ? "triangles"
    : has(text, ["wave", "water", "sea", "sand", "beach", "marble", "ocean"]) ? "waves"
    : PATTERNS[hash(item.id) % PATTERNS.length];

  if (["shapes", "graphics", "illustrations"].includes(item.category)) {
    effect.fins = has(text, ["flower", "floral", "petal", "blossom", "botanical", "leaf", "rose", "lily", "garden", "sakura"]) ? "petal"
      : has(text, ["geometric", "crystal", "triangle", "star", "diamond", "angular", "burst", "zigzag", "grid"]) ? "crystal"
      : has(text, ["wave", "ribbon", "line", "flow", "squiggle", "swirl"]) ? "flowing"
      : has(text, ["circle", "bubble", "round", "blob", "soft", "cloud"]) ? "round"
      : ["petal", "crystal", "round", "flowing"][hash(item.id) % 4];
    if (effect.fins === "petal") effect.decor = "flower";
    if (effect.fins === "crystal") effect.decor = "sparkle";
  }
  return effect;
}

// Order a resource's colours for halftone printing: darkest = main dots, lightest = highlight dots,
// most colourful of the rest = fringe and fins
function inks(colors) {
  const info = colors.map((hex) => {
    const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    return { hex, light: (0.3 * r + 0.59 * g + 0.11 * b) / 255, sat: (Math.max(r, g, b) - Math.min(r, g, b)) / 255 };
  });
  if (info.length === 1) return [info[0].hex, info[0].hex, info[0].hex];
  const byLight = [...info].sort((a, b) => a.light - b.light);
  const dark = byLight[0], light = byLight[byLight.length - 1];
  const rest = info.filter((c) => c !== dark && c !== light).sort((a, b) => b.sat - a.sat);
  return [dark.hex, light.hex, (rest[0] || light).hex];
}

// Everything a creature looks like, from its species and the resources applied to it (in order)
export function lookOf(creature, itemsById, extra = null) {
  const sp = SPECIES[creature.species];
  const applied = creature.applied.map((id) => itemsById.get(id)).filter(Boolean);
  if (extra) applied.push(extra);                       // used to PREVIEW a resource before applying it
  const look = { colors: [...sp.colors], pattern: sp.dots, fins: sp.fins, sheen: false, decor: null, categories: [] };
  let fromPalette = false;   // a Colors resource beats colours read from pictures
  for (const item of applied) {
    const e = effectOf(item);
    look.categories.push(item.category);
    // Starter resources may change pattern and fins, but never colours: those only come from the visitor's own additions
    if (item.origin !== "starter" && e.colors.length && (item.category === "colors" || !fromPalette)) {
      look.colors = inks(e.colors);
      if (item.category === "colors") fromPalette = true;
    }
    if (e.pattern) look.pattern = e.pattern;
    if (e.fins) look.fins = e.fins;
    if (e.decor) look.decor = e.decor;
    if (e.sheen) look.sheen = true;
  }
  look.warm = look.colors.reduce((sum, c) => sum + warmth(c), 0) / look.colors.length;
  const count = applied.length;
  const rare = count >= 3 && sp.isRare(look);
  look.stage = rare ? "Rare" : count >= 3 ? "Evolved" : count >= 1 ? "Growing" : "Baby";
  look.applied = applied;
  return look;
}

export const stageIndex = (stage) => STAGES.indexOf(stage);

// Every resource in the aquarium becomes its own little creature. Its species comes from the kind of resource,
// and its colours, skin pattern and fins come from the resource itself (via lookOf, as if it had been fed it).
// Patterns, colours and textures hatch into creatures, and so does every few graphics (store.js marks those
// with hatch: true when they're saved); everything else (an object, a photo, a font…) drops into the tank as itself.
export const HATCHING_CATEGORIES = ["patterns", "colors", "textures"];
export const hatches = (item) => HATCHING_CATEGORIES.includes(item.category) || (item.category === "graphics" && item.hatch === true);
// Which of your creature designs a resource becomes: two choices per kind, picked by the resource itself
const CREATURES_BY_CATEGORY = {
  colors: ["goldfish", "jellyfish"],
  patterns: ["shark", "lobster"],
  textures: ["seahorse", "jellyfish"],
  graphics: ["lobster", "seahorse"],
};
export function creatureFor(item) {
  const options = CREATURES_BY_CATEGORY[item.category] || MASK_CREATURES;
  return options[[...String(item.id)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 3) % options.length];
}
export function resourceCreature(item, itemsById) {
  const species = creatureFor(item);
  return { species, look: lookOf({ species, applied: [item.id] }, itemsById) };
}
// The same creature before anything is infused into it: plain white
export const whiteLook = (look) => ({ ...look, colors: WHITE });

// What a creature needs for its next stage, in plain words
export function nextStep(creature, look) {
  const fed = look.applied.length;
  if (look.stage === "Baby") return "Feed it 1 resource to start Growing.";
  if (look.stage === "Growing") return `Feed it ${3 - fed} more resource${3 - fed === 1 ? "" : "s"} to evolve.`;
  if (look.stage === "Evolved") return `Rare evolution: ${SPECIES[creature.species].rareHint}.`;
  return "Fully evolved — this is its rarest form.";
}

// Plain-language description of a look, for the profile
export function describe(look) {
  const out = [];
  out.push(look.warm > 0.08 ? "Warm-toned colours" : look.warm < -0.05 ? "Cool-toned colours" : "Soft neutral colours");
  out.push({ dots: "Halftone dots", pixels: "Pixel squares", stripes: "Striped halftone", scales: "Letter tiles",
    triangles: "Triangle facets", waves: "Wavy halftone", lines: "Letter tiles" }[look.pattern]);
  out.push({ petal: "Petal-shaped fins", crystal: "Crystal fins", round: "Round, bubbly fins", flowing: "Long flowing fins" }[look.fins]);
  if (look.sheen) out.push("Pearlescent sheen");
  if (look.decor === "flower" && stageIndex(look.stage) >= 2) out.push("A little flower crown");
  if (look.decor === "sparkle" && stageIndex(look.stage) >= 2) out.push("Sparkles that follow it");
  return out;
}

// ── Drawing: HALFTONE fish (inspired by the fish in the Figma file) ──
// The fish's outline (body, tail, fins) is filled with a grid of dots, like a halftone print:
//   • dot SIZE follows the light — a darker back, a lighter belly — times the pattern below
//   • dot SHAPE and rhythm come from the pattern: round dots, square pixels, stripes, scales, triangles, waves, type lines
//   • edge dots get an offset colour "fringe", like misregistered CMYK printing (from Growing on)
// Drawn on a canvas once per look and reused (cached), so swimming stays smooth.

const DRAW_W = 480, DRAW_H = 320, PX = 2;      // canvas size; the fish is designed in a 240 × 160 box
const GRID = { dots: 4.6, pixels: 5.2, stripes: 4.4, scales: 4.8, triangles: 6, waves: 4.4, lines: 5.2 };   // dot spacing per pattern (smaller = finer halftone)
const FRINGE = 1.3;                             // how far the colour fringe is offset (in the 240 × 160 box)

export const BODY = {
  petalfin: "M58 84 C70 58 110 36 150 40 C186 44 206 66 208 82 C206 97 186 111 150 116 C110 122 74 108 58 84Z",   // deep-bodied, like the Figma halftone fish
  crystalfish: "M55 80 L108 38 L182 48 L210 80 L182 112 L108 122Z",                                                  // angular, like the Figma low-poly fish
  pearlfin: "M74 80 C74 46 110 36 146 38 C186 42 206 62 206 80 C206 98 186 118 146 122 C110 124 74 114 74 80Z",
  dreamscale: "M46 82 C70 54 120 50 160 54 C196 60 212 72 212 82 C212 92 196 104 160 110 C120 114 70 110 46 82Z",
};
const TAIL = {
  petalfin: "M64 84 C46 66 30 50 12 44 C24 66 28 74 34 84 C28 94 24 102 12 124 C30 118 46 102 64 84Z",           // forked
  crystalfish: "M60 80 L14 44 L28 80 L14 116Z",
  pearlfin: "M80 80 C52 60 32 28 8 40 C26 60 22 70 30 80 C22 90 26 100 8 120 C32 132 52 100 80 80Z",
  dreamscale: "M50 82 C32 70 20 48 6 52 C18 70 18 76 24 82 C18 88 18 94 6 112 C20 116 32 94 50 82Z",
};
// Babies are round little "fry" with a stub tail and no fins; the species shape appears from Growing on
const BABY_BODY = "M86 80 C86 56 116 46 146 50 C176 54 192 68 192 80 C192 92 176 106 146 110 C116 114 86 104 86 80Z";
const BABY_TAIL = "M90 80 C76 70 64 62 54 64 C60 74 60 86 54 96 C64 98 76 90 90 80Z";
// Rare creatures grow an extra long fin and trailing filaments
const RARE_EXTRA = ["M150 44 C170 6 214 4 228 20 C210 22 190 30 178 50Z", "M120 114 C108 140 96 156 80 160 C96 146 104 132 108 116Z"];

function ellipse(cx, cy, rx, ry, deg) {      // an ellipse as path data, so it can be used like the other shapes
  const a = (deg * Math.PI) / 180, pts = [];
  for (let i = 0; i < 24; i++) {
    const t = (i / 24) * Math.PI * 2, x = Math.cos(t) * rx, y = Math.sin(t) * ry;
    pts.push(`${(cx + x * Math.cos(a) - y * Math.sin(a)).toFixed(1)} ${(cy + x * Math.sin(a) + y * Math.cos(a)).toFixed(1)}`);
  }
  return `M${pts.join(" L")}Z`;
}
const FINS = {
  petal: [ellipse(124, 34, 9, 20, -28), ellipse(140, 28, 9, 22, 0), ellipse(156, 34, 9, 19, 28), ellipse(138, 116, 7, 16, 30), ellipse(152, 118, 7, 15, -10)],
  crystal: ["M104 48 L122 10 L136 44 L152 16 L168 52Z", "M132 104 L124 138 L154 110Z"],
  round: ["M112 48 A26 24 0 0 1 164 48Z", "M130 112 a12 12 0 1 0 24 0 a12 12 0 1 0 -24 0"],
  flowing: ["M100 48 C116 6 170 -2 192 28 C168 24 150 30 160 52Z", "M134 100 C124 122 116 142 146 130 C156 118 154 106 146 98Z"],
};

// How each pattern changes dot size (0–1) at a point of the fish
function patternAt(pattern, x, y) {
  switch (pattern) {
    case "pixels": return 0.55 + 0.45 * (((Math.floor(x / 13) + Math.floor(y / 13)) % 2) ? 1 : 0.6);
    case "stripes": return 0.25 + 0.75 * (0.5 + 0.5 * Math.sin((x + y * 0.45) * 0.21));
    case "scales": return 0.3 + 0.7 * Math.abs(Math.sin(x * 0.16 + (Math.floor(y / 10) % 2) * 1.6) * Math.sin(y * 0.31));
    case "triangles": return 0.45 + 0.55 * (((Math.floor(x / 18) + Math.floor(y / 16)) % 3) / 2);
    case "waves": return 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(x * 0.14 + Math.sin(y * 0.11) * 2.4));
    case "lines": return Math.floor(y / 6.5) % 2 ? 1 : 0.3;
    default: return 0.78 + 0.22 * Math.sin(x * 0.27) * Math.cos(y * 0.23);     // plain halftone texture
  }
}

function dot(ctx, shape, x, y, r) {
  ctx.beginPath();
  if (shape === "square") ctx.rect(x - r, y - r, r * 2, r * 2);
  else if (shape === "triangle") { ctx.moveTo(x, y - r * 1.2); ctx.lineTo(x + r * 1.1, y + r * 0.8); ctx.lineTo(x - r * 1.1, y + r * 0.8); ctx.closePath(); }
  else ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function shiftHue(hex, degrees) {        // for the pearlescent sheen: dots drift through hues along the body
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  let h = 0, sat = 0;
  if (max !== min) {
    const d = max - min;
    sat = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  return `hsl(${(h + degrees + 360) % 360}, ${Math.max(55, sat * 100)}%, ${Math.min(72, Math.max(45, l * 100))}%)`;
}

const drawCache = new Map();

// Returns an <img> (as markup) of the creature. `look` comes from lookOf().
export function drawCreature(speciesId, look, { title = "" } = {}) {
  // your mask designs are used whenever they're loaded; the older drawn fish are only a fallback
  const maskName = MASK_CREATURES.includes(speciesId) ? speciesId : MASK_OF[speciesId];
  const key = JSON.stringify([maskName, speciesId, look.colors, look.pattern, look.fins, look.sheen, look.decor, look.stage, masksReady()]);
  if (!drawCache.has(key)) {
    const masked = maskName && paintMasked(maskName, look, [...key].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7));
    drawCache.set(key, masked || paint(SPECIES[speciesId] ? speciesId : "petalfin", look));
  }
  return `<img class="creature-img" src="${drawCache.get(key)}" alt="${String(title).replace(/"/g, "")}" draggable="false">`;
}

function paint(speciesId, look) {
  const canvas = document.createElement("canvas");
  canvas.width = DRAW_W; canvas.height = DRAW_H;
  const ctx = canvas.getContext("2d");
  const grown = stageIndex(look.stage);
  const scale = PX * STAGE_SCALE[look.stage];
  const m = new DOMMatrix().translate(DRAW_W / 2, DRAW_H / 2).scale(scale).translate(-120, -80);
  const shape = (d) => { const p = new Path2D(); p.addPath(new Path2D(d), m); return p; };
  // Each stage looks clearly different:
  //   Baby — round fry, stub tail, no fins, one ink · Growing — species shape and fins, pattern, two inks
  //   Evolved — + colour fringe, decorations, bigger · Rare — + an extra long fin, glow, sparkles, pearlescent sheen
  const baby = grown === 0;
  const body = shape(baby ? BABY_BODY : BODY[speciesId]);
  const finPaths = baby ? [BABY_TAIL] : [TAIL[speciesId], ...FINS[look.fins], ...(look.stage === "Rare" ? RARE_EXTRA : [])];
  const fins = finPaths.map(shape);
  const inBody = (x, y) => ctx.isPointInPath(body, x, y);
  const inFin = (x, y) => fins.some((f) => ctx.isPointInPath(f, x, y));
  const inside = (x, y) => inBody(x, y) || inFin(x, y);
  const [main, light, accent] = look.colors;
  const dotShape = look.pattern === "pixels" || look.pattern === "lines" ? "square" : look.pattern === "triangles" ? "triangle" : "circle";
  const step = GRID[look.pattern] * scale;
  const maxR = step * (dotShape === "square" ? 0.46 : 0.56);
  const edge = step * 0.9;

  // Rare creatures glow softly
  if (look.stage === "Rare") {
    const glow = ctx.createRadialGradient(DRAW_W / 2, DRAW_H / 2, 10, DRAW_W / 2, DRAW_H / 2, DRAW_W * 0.48);
    glow.addColorStop(0, "rgba(190, 245, 255, 0.55)"); glow.addColorStop(1, "rgba(190, 245, 255, 0)");
    ctx.fillStyle = glow; ctx.fillRect(0, 0, DRAW_W, DRAW_H);
  }

  for (let row = 0, y = 0; y < DRAW_H; row++, y += step * 0.87) {          // rows of a hex grid, like a halftone screen
    for (let x = (row % 2) * step / 2; x < DRAW_W; x += step) {
      const fin = !inBody(x, y) && inFin(x, y);
      if (!fin && !inBody(x, y)) continue;
      const lx = (x - DRAW_W / 2) / scale + 120, ly = (y - DRAW_H / 2) / scale + 80;   // point in the 240 × 160 design box
      const shade = Math.min(1, Math.max(0.12, 1.05 - (ly - 36) / 95));              // dark back → light belly
      const atEdge = !inside(x + edge, y) || !inside(x - edge, y) || !inside(x, y + edge) || !inside(x, y - edge);
      const amount = grown === 0 ? shade * 0.85 : shade * patternAt(look.pattern, lx, ly);
      const r = maxR * Math.max(0.22, Math.min(1, amount));
      // the colour fringe at the edges (and on fins), offset like a misprint
      if ((atEdge || fin) && grown >= 2) {
        ctx.fillStyle = accent;
        dot(ctx, dotShape, x + FRINGE * scale, y + FRINGE * 0.6 * scale, r * 0.9);
      }
      ctx.fillStyle = fin ? (grown >= 1 ? accent : main)
        : look.sheen || look.stage === "Rare" ? shiftHue(light, lx * 1.6 - 120)
        : amount < (grown >= 1 ? 0.5 : 0.62) ? light : main;     // lighter belly dots use the light ink (babies too, so they read on dark water)
      dot(ctx, dotShape, x, y, fin ? r * 0.85 : r);
    }
  }

  // The eye stays crisp, so the fish always looks back at you
  const eye = new DOMPoint(baby ? 168 : 180, baby ? 74 : 72).matrixTransform(m);
  const eyeR = (baby ? 11 : 8.5) * scale;
  ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(eye.x, eye.y, eyeR, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#14182b"; ctx.beginPath(); ctx.arc(eye.x + eyeR * 0.18, eye.y + eyeR * 0.1, eyeR * 0.58, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(eye.x + eyeR * 0.42, eye.y - eyeR * 0.28, eyeR * 0.22, 0, Math.PI * 2); ctx.fill();

  // Decorations from Evolved on: a dot-flower crown, or sparkles
  if (grown >= 2 && look.decor === "flower") {
    const c = new DOMPoint(168, 36).matrixTransform(m);
    ctx.fillStyle = accent;
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; ctx.beginPath(); ctx.arc(c.x + Math.cos(a) * 7 * scale, c.y + Math.sin(a) * 7 * scale, 4 * scale, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = "#ffe27a"; ctx.beginPath(); ctx.arc(c.x, c.y, 4 * scale, 0, Math.PI * 2); ctx.fill();
  }
  if (grown >= 2 && (look.decor === "sparkle" || look.stage === "Rare")) {
    ctx.fillStyle = "#ffffff";
    for (const [sx, sy, sr] of [[216, 40, 6], [228, 64, 3.5], [200, 22, 3.5]]) {
      const c = new DOMPoint(sx, sy).matrixTransform(m), r = sr * scale;
      ctx.beginPath(); ctx.moveTo(c.x, c.y - r * 2);
      ctx.quadraticCurveTo(c.x, c.y, c.x + r * 2, c.y); ctx.quadraticCurveTo(c.x, c.y, c.x, c.y + r * 2);
      ctx.quadraticCurveTo(c.x, c.y, c.x - r * 2, c.y); ctx.quadraticCurveTo(c.x, c.y, c.x, c.y - r * 2); ctx.fill();
    }
  }
  return canvas.toDataURL("image/png");
}

// A dark outline for undiscovered or locked species
export function drawSilhouette(shape) {
  const path = shape === "jelly"
    ? `<path d="M70 90 C70 40 170 40 170 90 Z" /><path d="M85 90 C80 120 92 135 86 150 M105 90 C102 120 112 135 106 150 M135 90 C138 120 128 135 134 150 M155 90 C160 120 148 135 154 150" fill="none" stroke-width="6"/>`
    : shape === "ray" ? `<path d="M120 40 C150 60 210 70 230 90 C190 92 150 100 120 130 C90 100 50 92 10 90 C30 70 90 60 120 40Z"/>`
    : `<path d="${BODY[shape] || BODY.petalfin}"/><path d="${TAIL[shape] || TAIL.petalfin}"/>`;
  return `<svg viewBox="0 0 240 160" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g fill="#9bb6cc" stroke="#9bb6cc" opacity=".45">${path}</g></svg>`;
}
