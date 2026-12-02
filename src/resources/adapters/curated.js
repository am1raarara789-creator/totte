// Curated listings: real resources from sites that have no open API (SVG Repo, unDraw,
// Transparent Textures), collected ahead of time by the critters in Claude Code and checked link by link.
// They live in data/catalog/*.json and are always shown with a "Curated" badge and their date.
// Also: hand-curated colour palettes from data/palettes.json.
import { makeResource } from "../model.js";

let catalogue = null;
let palettes = null;

async function loadCatalogue() {
  if (catalogue) return catalogue;
  catalogue = [];
  try {
    const files = await (await fetch("data/catalog/index.json")).json(); // e.g. ["svgrepo.json", "undraw.json"]
    for (const file of files) {
      const listing = await (await fetch(`data/catalog/${file}`)).json();
      for (const item of listing.items || []) {
        catalogue.push(makeResource({ ...item, origin: "curated", fetched_on: listing.fetched_on }));
      }
    }
  } catch {
    // No curated listings yet (they're made in phase 7) — that's fine
  }
  return catalogue;
}

export const curated = {
  id: "curated",
  name: "Curated listings (SVG Repo, unDraw, Transparent Textures)",
  origin: "curated",
  categories: ["icons", "graphics", "textures"],

  async search({ category, query, page = 0 }) {
    const all = await loadCatalogue();
    const words = query.toLowerCase().split(/\s+/);
    const items = all.filter((r) => r.category === category &&
      words.some((w) => [r.title, ...r.mood_tags, ...r.style_tags].join(" ").toLowerCase().includes(w)));
    return { items: page === 0 ? items : [], next: null };
  },
};

export const palettesAdapter = {
  id: "palettes",
  name: "totte palettes (hand-curated)",
  origin: "curated",
  categories: ["palettes"],

  async search({ plan }) {
    palettes ??= (await (await fetch("data/palettes.json")).json()).palettes;
    const wanted = new Set(plan.queries.palettes);
    const scored = palettes
      .map((p) => ({ p, hits: p.tags.filter((t) => wanted.has(t)).length }))
      .sort((a, b) => b.hits - a.hits);
    return {
      items: scored.map(({ p, hits }) => makeResource({
        id: `palette:${p.name.toLowerCase().replace(/\s+/g, "-")}`,
        title: p.name,
        category: "palettes",
        source_name: "totte (hand-curated palette)",
        source_url: "data/palettes.json",   // the palette list that ships with the site
        origin: "curated",
        license_name: "Free to use (colours can't be owned)",
        commercial_ok: true, attribution_required: false, derivatives_ok: true,
        mood_tags: hits ? p.tags.filter((t) => wanted.has(t)) : [],
        color_tags: p.colors,
        extra: { colors: p.colors },
      })),
      next: null,
    };
  },
};
