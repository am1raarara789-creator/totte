// One way to show any resource, used on every page: a picture (cut out if it's a rawpixel sticker),
// a font sample for typography (in the uploaded font itself, if you added a font file), swatches for colours,
// a sound card for audio, and a video's first frame (or the video itself, silently looping, with { motion: true }).
import { imageOf, mediaOf } from "../store.js";
import { cutout } from "../cutout.js";
import { el, safeUrl } from "../app.js";

const loadedFonts = new Set();

// ── Values to tweak ──
const WAVE_BARS = 28;          // how many bars the sound card's little waveform has
const FRAME_AT = 0.1;          // which moment of a video (seconds in) becomes its picture

// An uploaded font file → a font the page can use, under its own name (registered once per resource)
const fileFonts = new Map();
function fileFont(item) {
  const family = `totte-file-${String(item.id).replace(/[^a-z0-9-]/gi, "")}`;
  if (!fileFonts.has(family) || fileFonts.get(family).blob !== item.media) {
    const face = new FontFace(family, `url(${mediaOf(item) || URL.createObjectURL(item.media)})`);
    fileFonts.set(family, { blob: item.media, ready: face.load().then((f) => { document.fonts.add(f); return true; }).catch(() => false) });
  }
  return { family, ready: fileFonts.get(family).ready };
}

// A video's first frame, as a picture file (a Blob), or null if the browser can't play this video
export function firstFrame(url) {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    const done = (blob) => { v.removeAttribute("src"); v.load(); resolve(blob); };
    v.addEventListener("loadeddata", () => { v.currentTime = Math.min(FRAME_AT, (v.duration || 1) / 2); }, { once: true });
    v.addEventListener("seeked", () => {
      const c = document.createElement("canvas");
      c.width = v.videoWidth; c.height = v.videoHeight;
      if (!c.width) return done(null);
      c.getContext("2d").drawImage(v, 0, 0);
      c.toBlob((b) => done(b), "image/jpeg", 0.85);
    }, { once: true });
    v.addEventListener("error", () => done(null), { once: true });
    setTimeout(() => done(null), 8000);   // a video that never loads: carry on without a picture
    v.src = url;
  });
}

// The sound card: a little waveform (always the same for the same sound) and the file's name
function soundCard(item) {
  const card = el("div", "sound-card");
  const wave = el("div", "wave");
  let h = [...String(item.id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  for (let i = 0; i < WAVE_BARS; i++) {
    h = (h * 1103515245 + 12345) >>> 0;
    const bar = el("span");
    bar.style.height = `${18 + (h % 82)}%`;
    wave.append(bar);
  }
  card.append(el("span", "note", "♪"), wave, el("span", "ttl", item.title));
  return card;
}

// Load a Google Font so its name can be shown in its own letters
export function loadFont(family) {
  if (!family || loadedFonts.has(family)) return;
  loadedFonts.add(family);
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, "+")}&display=swap`;
  document.head.append(link);
}

// motion: true = a video plays (silent, looping); "ready" = the video is there, paused, for the page to start; false = its picture only
export function preview(item, { sample = "Aa Bb Cc", motion = false } = {}) {
  const box = el("div", `preview preview-${item.category}`);
  const picture = safeUrl(imageOf(item));
  if (item.media_kind === "font" && item.media instanceof Blob) {
    // an uploaded font file: the sample is drawn in that font
    const { family, ready } = fileFont(item);
    const text = el("span", "font-sample", sample);
    text.style.fontFamily = `"${family}", system-ui, sans-serif`;
    ready.then((ok) => { if (!ok) box.classList.add("is-broken-font"); });
    box.append(text);
  } else if (item.media_kind === "audio" && item.media instanceof Blob) {
    box.append(soundCard(item));
  } else if (item.media_kind === "video" && item.media instanceof Blob && (motion || !picture)) {
    // the video itself, silent and looping (its first frame shows until it starts)
    const v = el("video");
    v.muted = true; v.loop = true; v.playsInline = true; v.autoplay = motion === true;
    v.setAttribute("muted", ""); v.setAttribute("playsinline", "");   // iPad needs these as attributes to play inline
    if (picture) v.poster = picture;
    v.src = mediaOf(item);
    box.classList.add("has-video");
    box.append(v);
  } else if (item.category === "typography" && item.font_family) {
    loadFont(item.font_family);
    const text = el("span", "font-sample", sample);
    text.style.fontFamily = `"${item.font_family}", system-ui, sans-serif`;
    box.append(text);
  } else if (!picture && item.colors?.length) {
    const swatches = el("div", "swatches");
    item.colors.forEach((hex) => { const s = el("span"); s.style.background = hex; swatches.append(s); });
    box.append(swatches);
  } else if (picture) {
    const img = el("img");
    img.alt = "";
    img.draggable = false;
    img.loading = "lazy";
    if (item.cutout) { img.classList.add("is-cutting"); cutout(picture).then((url) => { img.src = url; img.classList.remove("is-cutting"); }); }
    else img.src = picture;
    img.addEventListener("error", () => box.classList.add("is-broken"));
    box.append(img);
  } else if (item.category === "references" || item.source_url || item.page_url) {
    // a saved web page: its site and name, like a bookmark card
    const card = el("div", "ref-card");
    let site = "";
    try { site = new URL(item.page_url || item.source_url).hostname.replace(/^www\./, ""); } catch { /* no address */ }
    card.append(el("span", "site", site || "Web page"), el("span", "ttl", item.title));
    box.append(card);
  } else {
    box.append(el("span", "font-sample", item.title.slice(0, 2)));
  }
  return box;
}
