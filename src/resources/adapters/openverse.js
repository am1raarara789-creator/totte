// Elements and images from Openverse: a search engine for openly licensed images
// (rawpixel, Wikimedia Commons, Flickr, museums…). API: https://api.openverse.org/v1/images/ —
// anonymous use is allowed but rate-limited, so we ask for few pages. Every result links to its ORIGINAL page.
//   stickers      → rawpixel's public-domain "png sticker" cut-outs (served on a flat grey background,
//                   which the site cuts away — see src/cutout.js)
//   illustrations → rawpixel's public-domain illustrations (vintage drawings, clip art), cut out like stickers
//   textures      → photos of textures ("washi paper texture")
//   photos        → photographs (only fetched when you ask for photos in the Library)
import { makeResource, licenseFacts } from "../model.js";
import { getJSON } from "../net.js";

// ── Values to tweak ──
const PAGE_SIZE = 16;
const MAX_PAGES = 3;
const PROVIDER_NAMES = { flickr: "Flickr", wikimedia: "Wikimedia Commons", smithsonian: "Smithsonian", met: "The Met",
  rawpixel: "rawpixel", stocksnap: "StockSnap", nappy: "nappy", clevelandmuseum: "Cleveland Museum of Art" };

// How each category asks Openverse
function requestFor(category, query) {
  switch (category) {
    case "stickers": return { q: `${query} png sticker`, source: "rawpixel" };
    case "illustrations": return { q: `${query} illustration`, source: "rawpixel" };
    case "textures": return { q: /texture|pattern/.test(query) ? query : `${query} texture`, category: "photograph" };
    default: return { q: query, category: "photograph" };
  }
}

function toResource(r, category, query) {
  const provider = PROVIDER_NAMES[r.source] || PROVIDER_NAMES[r.provider] || r.source || r.provider || "Openverse";
  const isSvg = (r.filetype || r.url || "").toLowerCase().endsWith("svg");
  return makeResource({
    id: `openverse:${r.id}`,
    title: (r.title || "Untitled").replace(/^File:/, "").replace(/\.(svg|png|jpe?g)$/i, ""),
    category,
    source_name: `${provider} via Openverse`,
    source_url: r.foreign_landing_url,          // the original page on rawpixel, Wikimedia, Flickr…
    // Stickers: rawpixel's 400 px PNG; everything else: Openverse's 600 px preview (both allow cut-outs)
    preview_url: category === "stickers" && r.url.includes("image_png_1300") ? r.url.replace("image_png_1300", "image_png_400") : r.thumbnail || r.url,
    download_url: r.url,                        // the file itself, as published by the creator
    download_type: isSvg ? "svg" : (r.filetype || "image"),
    creator: r.creator || null,
    creator_url: r.creator_url || null,
    ...licenseFacts({ cc: r.license, ccVersion: r.license_version, url: r.license_url }),
    attribution_text: r.attribution || null,    // Openverse writes the credit line for us
    style_tags: (r.tags || []).map((t) => t.name).filter((t) => t && t.length < 24).slice(0, 10),
    mood_tags: [query],
    // rawpixel stickers and illustrations sit on a flat background → the site cuts them out (src/cutout.js)
    extra: { width: r.width, height: r.height, provider, cutout: ["stickers", "illustrations"].includes(category) && r.source === "rawpixel" },
  });
}

export default {
  id: "openverse",
  name: "Openverse (rawpixel, Wikimedia, Flickr…)",
  origin: "live",
  categories: ["stickers", "illustrations", "textures", "photos"],

  async search({ category, query, page = 0 }) {
    const params = new URLSearchParams({ ...requestFor(category, query), page_size: String(PAGE_SIZE), page: String(page + 1) });
    const data = await getJSON(`https://api.openverse.org/v1/images/?${params}`);
    const items = (data.results || []).filter((r) => r.foreign_landing_url && r.url).map((r) => toResource(r, category, query));
    return { items, next: page + 1 < Math.min(data.page_count || 0, MAX_PAGES) ? page + 1 : null };
  },
};
