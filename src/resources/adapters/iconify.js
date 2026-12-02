// Icons and emoji-style stickers from Iconify: 200+ open icon sets in one search.
// API: https://api.iconify.design/search — no key needed. Every set reports its own licence and author.
// "icons" searches the single-colour sets; "stickers" searches only full-colour emoji/sticker sets.
import { makeResource, licenseFacts } from "../model.js";
import { getJSON } from "../net.js";

// ── Values to tweak ──
const PAGE_SIZE = 24;          // icons per request
const COLOURFUL_SETS = [       // colourful sticker-like sets used for the "stickers" category
  "fluent-emoji-flat", "noto", "twemoji", "openmoji", "streamline-plump-color", "flat-color-icons", "streamline-emojis",
];

// Read a style from the icon's name: "flower-outline" → outline, "flower-bold" → filled…
function styleFromName(name) {
  const styles = [];
  if (/(outline|line|linear|stroke|thin|light)/.test(name)) styles.push("outline");
  if (/(fill|filled|solid|bold|bulk)/.test(name)) styles.push("filled");
  if (/duotone|twotone|duocolor/.test(name)) styles.push("duotone");
  if (/round/.test(name)) styles.push("rounded");
  if (/sharp/.test(name)) styles.push("sharp");
  return styles;
}

function toResource(fullName, collections, category, query) {
  const [prefix, name] = fullName.split(":");
  const set = collections[prefix] || {};
  const svg = `https://api.iconify.design/${prefix}/${name}.svg`;
  return makeResource({
    id: `iconify:${fullName}`,
    title: name.replace(/-/g, " "),
    category,
    source_name: `Iconify · ${set.name || prefix}`,
    source_url: `https://icon-sets.iconify.design/${prefix}/${name}/`,
    preview_url: svg,
    download_url: `${svg}?download=1`,
    download_type: "svg",
    creator: set.author?.name || null,
    creator_url: set.author?.url || null,
    ...licenseFacts({ spdx: set.license?.spdx, title: set.license?.title, url: set.license?.url }),
    style_tags: [...styleFromName(name), set.palette ? "colourful" : "monochrome", ...(set.tags || []).map((t) => t.toLowerCase())],
    mood_tags: [query],
    extra: { prefix, name, set: set.name || prefix, colourful: !!set.palette },
  });
}

export default {
  id: "iconify",
  name: "Iconify (open icon sets)",
  origin: "live",
  categories: ["icons", "stickers"],

  async search({ category, query, page = 0 }) {
    const params = new URLSearchParams({ query, limit: String(PAGE_SIZE * (page + 1)), start: "0" });
    if (category === "stickers") params.set("prefixes", COLOURFUL_SETS.join(","));
    // Iconify pages by "limit"; we ask for everything up to this page and keep only the new slice
    const data = await getJSON(`https://api.iconify.design/search?${params}`);
    const names = (data.icons || []).slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    const items = names
      .filter((n) => category === "stickers" || !data.collections?.[n.split(":")[0]]?.palette) // icons: single-colour sets only
      .map((n) => toResource(n, data.collections || {}, category, query));
    return { items, next: (data.icons || []).length >= PAGE_SIZE * (page + 1) && page < 4 ? page + 1 : null };
  },
};
