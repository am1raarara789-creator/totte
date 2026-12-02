// Visual references from the Cleveland Museum of Art's Open Access collection: every image is CC0.
// API: https://openaccess-api.clevelandart.org — no key needed.
import { makeResource, licenseFacts } from "../model.js";
import { getJSON } from "../net.js";

// ── Values to tweak ──
const PAGE_SIZE = 10;

function toResource(a, query) {
  const creator = a.creators?.[0]?.description || null;
  return makeResource({
    id: `cleveland:${a.id}`,
    title: a.title,
    category: "photos",
    source_name: "Cleveland Museum of Art",
    source_url: a.url,                               // the artwork's page on clevelandart.org
    preview_url: a.images?.web?.url,
    download_url: a.images?.print?.url || a.images?.web?.url,
    download_type: "jpg",
    creator,
    ...licenseFacts({ cc: "cc0", url: "https://creativecommons.org/publicdomain/zero/1.0/" }),
    style_tags: [a.type, a.technique].filter(Boolean).map((t) => t.toLowerCase()).slice(0, 4),
    mood_tags: [query],
    extra: { date: a.creation_date || null },
  });
}

export default {
  id: "cleveland",
  name: "Cleveland Museum of Art (CC0)",
  origin: "live",
  categories: ["photos"],

  async search({ query, page = 0 }) {
    const params = new URLSearchParams({ q: query, cc0: "1", has_image: "1", limit: String(PAGE_SIZE),
      skip: String(page * PAGE_SIZE), fields: "id,title,url,creators,creation_date,images,type,technique" });
    const data = await getJSON(`https://openaccess-api.clevelandart.org/api/artworks/?${params}`);
    const items = (data.data || []).filter((a) => a.images?.web?.url && a.url).map((a) => toResource(a, query));
    return { items, next: (page + 1) * PAGE_SIZE < (data.info?.total || 0) && page < 3 ? page + 1 : null };
  },
};
