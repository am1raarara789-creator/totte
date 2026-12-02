// One way to show any resource, used on every page: a picture (cut out if it's a rawpixel sticker),
// a font sample for typography, or swatches for colours.
import { imageOf } from "../store.js";
import { cutout } from "../cutout.js";
import { el, safeUrl } from "../app.js";

const loadedFonts = new Set();

// Load a Google Font so its name can be shown in its own letters
export function loadFont(family) {
  if (!family || loadedFonts.has(family)) return;
  loadedFonts.add(family);
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, "+")}&display=swap`;
  document.head.append(link);
}

export function preview(item, { sample = "Aa Bb Cc" } = {}) {
  const box = el("div", `preview preview-${item.category}`);
  const picture = safeUrl(imageOf(item));
  if (item.category === "typography" && item.font_family) {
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
  } else {
    box.append(el("span", "font-sample", item.title.slice(0, 2)));
  }
  return box;
}
