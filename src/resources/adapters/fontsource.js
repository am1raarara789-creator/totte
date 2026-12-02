// Typography from Fontsource: the open catalogue of Google Fonts (and a few other open fonts).
// API: https://api.fontsource.org/v1/fonts — no key needed. It has no mood search, so we
// pick fonts by category (serif, display…) and by the families the mood engine suggests,
// and we boost fonts from your own list (data/fonts.json).
import { makeResource, licenseFacts } from "../model.js";
import { getJSON } from "../net.js";

// ── Values to tweak ──
const PAGE_SIZE = 12;          // fonts per page (more pages load when you fling fonts away)

let catalogue = null;          // all ~2,100 fonts, loaded once
let yourFonts = null;          // data/fonts.json

async function load() {
  catalogue ??= await getJSON("https://api.fontsource.org/v1/fonts");
  yourFonts ??= await fetch("data/fonts.json").then((r) => r.json()).catch(() => []);
}

function toResource(font, why) {
  const isGoogle = font.type === "google";
  const page = isGoogle
    ? `https://fonts.google.com/specimen/${font.family.replace(/ /g, "+")}`
    : `https://fontsource.org/fonts/${font.id}`;
  return makeResource({
    id: `fontsource:${font.id}`,
    title: font.family,
    category: "typography",
    source_name: isGoogle ? "Google Fonts" : "Fontsource",
    source_url: page,
    preview_url: null,                 // fonts are previewed by typing with them, not with a picture
    download_url: page,                // the official page has the download button
    download_type: "page",
    ...licenseFacts({ spdx: font.license }),
    style_tags: [font.category, font.variable ? "variable" : null, font.styles?.includes("italic") ? "italic" : null].filter(Boolean),
    mood_tags: why ? [why] : [],
    extra: { family: font.family, weights: font.weights, styles: font.styles, fontCategory: font.category, google: isGoogle },
  });
}

export default {
  id: "fontsource",
  name: "Google Fonts (via Fontsource)",
  origin: "live",
  categories: ["typography"],

  async search({ plan, page = 0 }) {
    await load();
    const { categories, families } = plan.queries.typography;
    const byName = new Map(catalogue.map((f) => [f.family.toLowerCase(), f]));
    const words = new Set(plan.words.concat(plan.moods));

    // 1. Families the mood engine suggests — only if Fontsource confirms they exist
    const suggested = families.map((name) => byName.get(name.toLowerCase())).filter(Boolean)
      .map((f) => ({ font: f, why: `suggested for “${plan.moods.join(", ") || plan.text}”` }));
    // 2. Your own fonts whose tags fit the mood
    const yours = yourFonts.filter((f) => f.tags?.some((t) => words.has(t)))
      .map((f) => byName.get(f.name.toLowerCase())).filter(Boolean)
      .map((f) => ({ font: f, why: "from your font list" }));
    // 3. Other fonts in the right categories; fonts with more weights and italics first (more useful in design)
    const rest = catalogue
      .filter((f) => categories.includes(f.category))
      .sort((a, b) => (b.weights.length + (b.styles.includes("italic") ? 3 : 0)) - (a.weights.length + (a.styles.includes("italic") ? 3 : 0)))
      .map((f) => ({ font: f, why: `${f.category} font` }));

    const seen = new Set();
    const ordered = [...suggested, ...yours, ...rest].filter(({ font }) => !seen.has(font.id) && seen.add(font.id));
    const slice = ordered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    return {
      items: slice.map(({ font, why }) => toResource(font, why)),
      next: (page + 1) * PAGE_SIZE < ordered.length ? page + 1 : null,
    };
  },
};
