// Shapes, lines and frames — like Canva's "Shapes" and "Lines". Two kinds:
//   1. made by totte's own shape maker: blobs, flowers, sparkles, stars, bursts, arches, circles,
//      squiggles, waves, zigzags, dotted lines and frames, chosen by the mood's style and
//      coloured with the mood's palette. Free to use: totte drew them.
//   2. your own shapes from art/shapes/ (listed in art/shapes/tags.json).
import { makeResource } from "../model.js";

// ── Values to tweak ──
const VARIANTS_PER_PAGE = 1;      // how many versions of each shape kind per page (more come when you fling)
const MAX_PAGES = 4;
const STROKE = 9;                 // line thickness for lines and frames (in a 200 × 200 drawing)

// Which shape kinds suit which style words (from data/moods.json "styles")
const KINDS_FOR_STYLE = {
  rounded: ["blob", "flower", "wave", "scallop", "circle"], soft: ["blob", "wave", "scallop", "sparkle"],
  organic: ["blob", "flower", "squiggle"], playful: ["sparkle", "flower", "squiggle", "star", "blob"],
  "hand-drawn": ["squiggle", "blob", "wave"], calm: ["circle", "arch", "wave"], minimal: ["circle", "arch", "dots", "frame"],
  geometric: ["circle", "half", "arch", "frame", "star"], flat: ["circle", "half", "arch", "star"],
  raw: ["burst", "zigzag", "arrow"], bold: ["burst", "arrow", "star"], filled: ["burst", "star", "half"],
  sharp: ["burst", "zigzag", "star"], vintage: ["scallop", "frame", "sparkle", "flower"], ornate: ["scallop", "frame", "flower"],
  colorful: ["blob", "sparkle", "star"], duotone: ["half", "circle", "burst"], technical: ["dots", "frame", "zigzag"],
  outline: ["frame", "wave", "dots"],
};
const ALL_KINDS = ["blob", "flower", "sparkle", "star", "burst", "arch", "half", "circle", "squiggle", "wave", "zigzag", "dots", "frame", "scallop", "arrow"];
const NAMES = { blob: "Soft blob", flower: "Flower", sparkle: "Sparkle", star: "Star", burst: "Burst", arch: "Arch",
  half: "Half circle", circle: "Circle", squiggle: "Squiggle line", wave: "Wavy line", zigzag: "Zigzag line",
  dots: "Dotted line", frame: "Rounded frame", scallop: "Scalloped frame", arrow: "Block arrow" };

// A seeded random number generator: the same seed always draws the same shape
function randomFrom(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const hashText = (text) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

// ── The drawings (each returns the inside of a 200 × 200 SVG) ──
const pt = (x, y) => `${x.toFixed(1)} ${y.toFixed(1)}`;
const DRAW = {
  blob(rand, c) {            // a smooth closed curve through wobbly points around a circle
    const n = 7, pts = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, r = 62 + rand() * 30; pts.push([100 + Math.cos(a) * r, 100 + Math.sin(a) * r]); }
    let d = `M${pt(...pts[0])}`;
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      d += ` C${pt(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)} ${pt(p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)} ${pt(...p2)}`;
    }
    return `<path d="${d}Z" fill="${c[0]}"/>`;
  },
  flower(rand, c) {
    const k = 5 + Math.floor(rand() * 4);
    let s = "";
    for (let i = 0; i < k; i++) s += `<ellipse cx="100" cy="52" rx="${24 + rand() * 6}" ry="44" fill="${c[0]}" transform="rotate(${(360 / k) * i} 100 100)"/>`;
    return `${s}<circle cx="100" cy="100" r="22" fill="${c[1]}"/>`;
  },
  sparkle(rand, c) { const w = 14 + rand() * 12; return `<path d="M100 8 C${100 + w} ${100 - w} ${100 + w} ${100 - w} 192 100 C${100 + w} ${100 + w} ${100 + w} ${100 + w} 100 192 C${100 - w} ${100 + w} ${100 - w} ${100 + w} 8 100 C${100 - w} ${100 - w} ${100 - w} ${100 - w} 100 8Z" fill="${c[0]}"/>`; },
  star(rand, c) { return `<polygon points="${starPoints(5, 92, 38 + rand() * 10)}" fill="${c[0]}"/>`; },
  burst(rand, c) { return `<polygon points="${starPoints(12 + Math.floor(rand() * 8), 94, 70)}" fill="${c[0]}"/>`; },
  arch(_r, c) { return `<path d="M30 190 V100 A70 70 0 0 1 170 100 V190Z" fill="${c[0]}"/>`; },
  half(_r, c) { return `<path d="M10 140 A90 90 0 0 1 190 140Z" fill="${c[0]}"/>`; },
  circle(rand, c) { return rand() > 0.5 ? `<circle cx="100" cy="100" r="88" fill="${c[0]}"/>` : `<circle cx="100" cy="100" r="80" fill="none" stroke="${c[0]}" stroke-width="${STROKE * 2}"/>`; },
  squiggle(rand, c) {
    let d = "M10 100", x = 10;
    while (x < 180) { const dx = 22 + rand() * 12; d += ` Q${x + dx / 2} ${100 + (rand() - 0.5) * 120} ${x + dx} ${100 + (rand() - 0.5) * 30}`; x += dx; }
    return `<path d="${d}" fill="none" stroke="${c[0]}" stroke-width="${STROKE}" stroke-linecap="round"/>`;
  },
  wave(rand, c) { const amp = 18 + rand() * 18; let d = "M8 100"; for (let x = 8; x < 192; x += 46) d += ` q11.5 ${-amp} 23 0 t23 0`; return `<path d="${d}" fill="none" stroke="${c[0]}" stroke-width="${STROKE}" stroke-linecap="round"/>`; },
  zigzag(rand, c) { const h = 24 + rand() * 20; let d = "M8 100"; for (let x = 8, up = true; x < 188; x += 20, up = !up) d += ` L${x + 20} ${up ? 100 - h : 100 + h}`; return `<path d="${d}" fill="none" stroke="${c[0]}" stroke-width="${STROKE}" stroke-linejoin="round" stroke-linecap="round"/>`; },
  dots(rand, c) { const r = 6 + rand() * 6; let s = ""; for (let x = 16; x <= 184; x += r * 3.2) s += `<circle cx="${x.toFixed(1)}" cy="100" r="${r.toFixed(1)}" fill="${c[0]}"/>`; return s; },
  frame(rand, c) { const r = 14 + rand() * 30; return `<rect x="14" y="24" width="172" height="152" rx="${r.toFixed(0)}" fill="none" stroke="${c[0]}" stroke-width="${STROKE}"/>`; },
  scallop(rand, c) {
    const n = 14 + Math.floor(rand() * 6); let d = "";
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, x = 100 + Math.cos(a) * 80, y = 100 + Math.sin(a) * 80; d += i ? ` A${(Math.PI * 80 / n).toFixed(1)} ${(Math.PI * 80 / n).toFixed(1)} 0 0 1 ${pt(x, y)}` : `M${pt(x, y)}`; }
    return `<path d="${d}Z" fill="${c[1]}" stroke="${c[0]}" stroke-width="${STROKE * 0.8}"/>`;
  },
  arrow(_r, c) { return `<path d="M10 70 H120 V30 L190 100 L120 170 V130 H10Z" fill="${c[0]}"/>`; },
};

function starPoints(points, outer, inner) {
  const out = [];
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? inner : outer;
    out.push(`${(100 + Math.cos(a) * r).toFixed(1)},${(100 + Math.sin(a) * r).toFixed(1)}`);
  }
  return out.join(" ");
}

// ── Colours: the same palette the board shows for this mood ──
let palettes = null;
async function moodColours(plan) {
  palettes ??= (await (await fetch("data/palettes.json")).json()).palettes;
  const wanted = new Set(plan.queries.palettes);
  const best = [...palettes].sort((a, b) => b.tags.filter((t) => wanted.has(t)).length - a.tags.filter((t) => wanted.has(t)).length)[0];
  const dark = best.colors.filter((hex) => { const n = parseInt(hex.slice(1), 16); return (0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255)) / 255 < 0.8; });
  return dark.length ? dark : ["#e8679b", "#c9a6ee"];
}

const svgDataUrl = (inner) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">${inner}</svg>`)}`;

// ── Your own shapes ──
let yours = null;
async function yourShapes() {
  if (yours) return yours;
  try {
    const list = await (await fetch("art/shapes/tags.json")).json();
    yours = list.filter((s) => !s.placeholder).map((s) => makeResource({
      id: `yours:${s.file}`, title: s.file.replace(/\.(svg|png)$/i, "").replace(/[-_]/g, " "), category: "shapes",
      source_name: "Your shape library", source_url: `art/shapes/${s.file}`, origin: "yours",
      preview_url: `art/shapes/${s.file}`, download_url: `art/shapes/${s.file}`, download_type: s.file.split(".").pop(),
      license_name: "Yours", commercial_ok: true, attribution_required: false, derivatives_ok: true,
      style_tags: s.tags || [], mood_tags: s.tags || [],
    }));
  } catch { yours = []; }
  return yours;
}

export default {
  id: "shapes",
  name: "totte shape maker + your shapes",
  origin: "generated",
  categories: ["shapes"],

  async search({ plan, page = 0 }) {
    const styles = plan.queries.shapes;
    // Rank shape kinds by how many of the mood's styles ask for them
    const votes = new Map(ALL_KINDS.map((k) => [k, 0]));
    styles.forEach((s) => (KINDS_FOR_STYLE[s] || []).forEach((k, i) => votes.set(k, votes.get(k) + 3 - Math.min(i, 2))));
    const kinds = [...ALL_KINDS].sort((a, b) => votes.get(b) - votes.get(a));
    const colours = await moodColours(plan);
    const base = hashText(plan.text) + page * 101;

    const made = [];
    kinds.forEach((kind, k) => {
      for (let v = 0; v < VARIANTS_PER_PAGE; v++) {
        const seed = base + k * 17 + v * 7;
        const rand = randomFrom(seed);
        const c = [colours[(k + v) % colours.length], colours[(k + v + 1) % colours.length]];
        const url = svgDataUrl(DRAW[kind](rand, c));
        made.push(makeResource({
          id: `fetch-shape:${kind}:${seed}`, title: NAMES[kind], category: "shapes",
          source_name: "totte shape maker", source_url: url, origin: "generated",
          preview_url: url, download_url: url, download_type: "svg",
          license_name: "Free to use (made by totte)", commercial_ok: true, attribution_required: false, derivatives_ok: true,
          style_tags: Object.keys(KINDS_FOR_STYLE).filter((s) => KINDS_FOR_STYLE[s].includes(kind)).slice(0, 5),
          mood_tags: votes.get(kind) ? styles.filter((s) => (KINDS_FOR_STYLE[s] || []).includes(kind)) : [],
          extra: { kind, colours: c, generated: true },
        }));
      }
    });
    const mine = page === 0 ? await yourShapes() : [];
    return { items: [...mine, ...made], next: page + 1 < MAX_PAGES ? page + 1 : null };
  },
};
