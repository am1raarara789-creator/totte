// Textures from Poly Haven: free CC0 photo-scanned materials (fabric, paper, wood, plaster…).
// API: https://api.polyhaven.com — no key needed. It has no text search, so we load the texture
// list once and match its tags against the mood's texture words.
import { makeResource, licenseFacts } from "../model.js";
import { getJSON } from "../net.js";

// ── Values to tweak ──
const PAGE_SIZE = 8;

let textures = null;

function toResource(id, t, query) {
  const page = `https://polyhaven.com/a/${id}`;
  return makeResource({
    id: `polyhaven:${id}`,
    title: t.name,
    category: "textures",
    source_name: "Poly Haven",
    source_url: page,
    preview_url: `https://cdn.polyhaven.com/asset_img/thumbs/${id}.png?width=512&height=512`,
    download_url: page,               // files are 20–70 MB, so you choose the size on Poly Haven's page
    download_type: "page",
    creator: Object.keys(t.authors || {}).join(", ") || null,
    ...licenseFacts({ cc: "cc0", url: "https://polyhaven.com/license" }),
    style_tags: [...(t.categories || []), ...(t.tags || [])].map((s) => s.trim().toLowerCase()).slice(0, 10),
    mood_tags: [query],
    // The thumbnail is a 3D sphere; the flat colour map reads better as a texture. Not every texture
    // uses this file name, so the board falls back to the thumbnail when it's missing.
    extra: { flat_preview: `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/${id}/${id}_diff_1k.jpg` },
  });
}

export default {
  id: "polyhaven",
  name: "Poly Haven (CC0 textures)",
  origin: "live",
  categories: ["textures"],

  async search({ query, page = 0 }) {
    textures ??= await getJSON("https://api.polyhaven.com/assets?t=textures");
    const words = query.toLowerCase().split(/\s+/);
    const matches = Object.entries(textures).filter(([id, t]) => {
      const text = [id, t.name, ...(t.tags || []), ...(t.categories || [])].join(" ").toLowerCase();
      return words.some((w) => w.length > 2 && text.includes(w));
    });
    const slice = matches.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    return {
      items: slice.map(([id, t]) => toResource(id, t, query)),
      next: (page + 1) * PAGE_SIZE < matches.length ? page + 1 : null,
    };
  },
};
