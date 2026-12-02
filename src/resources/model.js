// The standard resource format. Every source (Google Fonts, Iconify, Openverse…) is turned into
// this same shape, so the board, the detail sheet and the Library never care where a find came from.
// Rule: never invent metadata. A field the source didn't give stays null.

// Design ELEMENTS first (like Canva's Elements tab), then type, colour and textures.
// Photos are only fetched when you ask for them in the Library.
export const CATEGORIES = ["stickers", "illustrations", "shapes", "icons", "typography", "palettes", "textures", "photos"];

// How many finds of each category go on a fresh board (used by the site and by scripts/snapshot.mjs)
export const BOARD_RECIPE = { stickers: 4, illustrations: 2, shapes: 3, icons: 2, typography: 2, palettes: 1, textures: 1 };

// Which critter fetches which category
export const CRITTER_FOR = {
  typography: "moji",
  palettes: "iro", textures: "iro",
  stickers: "pika", illustrations: "pika", photos: "pika",
  icons: "mochi", shapes: "mochi",
};

// Where a resource came from — shown as a badge on every card
export const ORIGINS = {
  live: "Live",              // searched just now, from the source's own API
  snapshot: "Saved snapshot", // a live search saved earlier, for offline use (see boards/)
  generated: "Made by totte", // drawn by totte's own shape maker
  yours: "Your library",     // from your own files (art/shapes/)
  curated: "Curated",        // a hand-made listing (palettes)
  demo: "Demo",              // a made-up sample, not a real resource
};

// ── Licences ──
// Creative Commons codes as Openverse sends them ("by-nc-sa") and SPDX ids as Iconify/Fontsource send them ("MIT").
const CC_NAMES = { by: "CC BY", "by-sa": "CC BY-SA", "by-nd": "CC BY-ND", "by-nc": "CC BY-NC",
  "by-nc-sa": "CC BY-NC-SA", "by-nc-nd": "CC BY-NC-ND", cc0: "CC0 (public domain)", pdm: "Public Domain Mark" };

const SPDX = {
  "MIT": { name: "MIT", url: "https://opensource.org/license/mit" },
  "Apache-2.0": { name: "Apache 2.0", url: "https://www.apache.org/licenses/LICENSE-2.0" },
  "ISC": { name: "ISC", url: "https://opensource.org/license/isc-license-txt" },
  "OFL-1.1": { name: "SIL Open Font License 1.1", url: "https://openfontlicense.org" },
  "CC0-1.0": { name: "CC0 (public domain)", url: "https://creativecommons.org/publicdomain/zero/1.0/" },
  "CC-BY-4.0": { name: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/" },
  "CC-BY-3.0": { name: "CC BY 3.0", url: "https://creativecommons.org/licenses/by/3.0/" },
  "CC-BY-SA-4.0": { name: "CC BY-SA 4.0", url: "https://creativecommons.org/licenses/by-sa/4.0/" },
  "GPL-3.0": { name: "GPL 3.0", url: "https://www.gnu.org/licenses/gpl-3.0.html" },
};

// Turn a licence code into plain facts: may I use it commercially? must I credit? may I edit it?
export function licenseFacts({ cc, ccVersion, spdx, title, url } = {}) {
  if (cc) {
    const code = cc.toLowerCase();
    return {
      license_name: `${CC_NAMES[code] || code.toUpperCase()}${ccVersion && !["cc0", "pdm"].includes(code) ? " " + ccVersion : ""}`,
      license_url: url || null,
      commercial_ok: !code.includes("nc"),
      derivatives_ok: !code.includes("nd"),
      attribution_required: !["cc0", "pdm"].includes(code),
    };
  }
  const known = spdx ? SPDX[spdx] : null;
  const name = known?.name || title || spdx || "See source";
  const isCC = /^CC-BY|CC BY/i.test(spdx || title || "");
  const isNC = /NC/i.test(spdx || title || "");
  const permissive = /^(MIT|Apache|ISC|OFL|CC0)/i.test(spdx || "");
  return {
    license_name: name,
    license_url: url || known?.url || null,
    commercial_ok: isNC ? false : (permissive || isCC) ? true : null, // null = check the source
    derivatives_ok: !/ND/i.test(spdx || title || ""),
    attribution_required: isCC ? true : permissive ? false : true,   // unknown licence: credit to be safe
  };
}

// Build one resource, filling the fields a source didn't give with null.
export function makeResource(fields) {
  const required = ["id", "title", "category", "source_name", "source_url"];
  for (const key of required) {
    if (!fields[key]) throw new Error(`Resource is missing ${key}: ${JSON.stringify(fields).slice(0, 120)}`);
  }
  return {
    id: fields.id,
    title: fields.title,
    category: fields.category,
    source_name: fields.source_name,
    source_url: fields.source_url,
    preview_url: fields.preview_url ?? null,
    download_url: fields.download_url ?? null,
    download_type: fields.download_type ?? null,   // "svg", "jpg", "page" (download happens on the source's site)…
    creator: fields.creator ?? null,
    creator_url: fields.creator_url ?? null,
    license_name: fields.license_name ?? null,
    license_url: fields.license_url ?? null,
    attribution_required: fields.attribution_required ?? true,
    commercial_ok: fields.commercial_ok ?? null,
    derivatives_ok: fields.derivatives_ok ?? null,
    attribution_text: fields.attribution_text ?? null, // a ready-made credit line, if the source gives one
    mood_tags: fields.mood_tags ?? [],
    style_tags: fields.style_tags ?? [],
    color_tags: fields.color_tags ?? [],
    origin: fields.origin ?? "live",
    fetched_on: fields.fetched_on ?? null,             // for curated listings: when the listing was made
    extra: fields.extra ?? {},                          // kind-specific data (font weights, palette colours…)
  };
}

// A credit line you can paste under your design.
export function creditLine(r) {
  if (r.attribution_text) return r.attribution_text;
  const by = r.creator ? ` by ${r.creator}` : "";
  const lic = r.license_name ? `, ${r.license_name}` : "";
  return `“${r.title}”${by} (${r.source_name}${lic}) — ${r.source_url}`;
}
