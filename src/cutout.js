// Cut-out maker: turns a sticker on a flat background (rawpixel serves its free CC0 "png stickers"
// on light grey) into a transparent cut-out, right here in the browser. No AI model:
// it starts at the picture's edges and erases every connected pixel close to the background colour
// (a "flood fill"), then softens the edge so it doesn't look jagged.
// Only used on public-domain (CC0) images, where editing is allowed.

// ── Values to tweak ──
const TOLERANCE = 24;    // how different from the background a pixel may be and still be erased (0–255)
const SOFT_EDGE = 18;    // pixels just past the tolerance become partly see-through, for a smooth edge
const MAX_SIZE = 520;    // cut-outs are made at most this many pixels wide/tall (faster, plenty for the board)
const CORNER_MATCH = 20; // the 4 corners must be this close in colour, or the picture isn't on a flat background

const cache = new Map();  // picture URL → Promise of the cut-out's URL

const distance = (d, i, bg) => Math.max(Math.abs(d[i] - bg[0]), Math.abs(d[i + 1] - bg[1]), Math.abs(d[i + 2] - bg[2]));

function cut(img) {
  const scale = Math.min(1, MAX_SIZE / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h);
  const image = g.getImageData(0, 0, w, h); // fails ("tainted canvas") if the other site doesn't allow it
  const d = image.data;

  // The background colour: the four corners, which must agree (a flat background)
  const corners = [0, (w - 1) * 4, (h - 1) * w * 4, ((h - 1) * w + w - 1) * 4];
  const bg = [0, 1, 2].map((c) => corners.reduce((sum, i) => sum + d[i + c], 0) / 4);
  if (corners.some((i) => distance(d, i, bg) > CORNER_MATCH)) return null; // not a flat background: leave it

  // Flood fill from every edge pixel that looks like background
  const erased = new Uint8Array(w * h);
  const stack = [];
  const push = (x, y) => {
    const p = y * w + x;
    if (!erased[p] && distance(d, p * 4, bg) <= TOLERANCE) { erased[p] = 1; stack.push(p); }
  };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
  while (stack.length) {
    const p = stack.pop(), x = p % w, y = (p / w) | 0;
    if (x > 0) push(x - 1, y);
    if (x < w - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < h - 1) push(x, y + 1);
  }

  // Erase, and soften pixels that touch the erased area
  for (let p = 0; p < w * h; p++) {
    if (erased[p]) { d[p * 4 + 3] = 0; continue; }
    const x = p % w, y = (p / w) | 0;
    const touches = (x > 0 && erased[p - 1]) || (x < w - 1 && erased[p + 1]) || (y > 0 && erased[p - w]) || (y < h - 1 && erased[p + w]);
    if (touches) {
      const dist = distance(d, p * 4, bg);
      if (dist < TOLERANCE + SOFT_EDGE) d[p * 4 + 3] = Math.round(255 * Math.max(0, dist - TOLERANCE) / SOFT_EDGE);
    }
  }
  g.putImageData(image, 0, 0);
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob ? URL.createObjectURL(blob) : null), "image/png"));
}

// Returns a Promise of a transparent PNG's URL (a "blob:" address), or the original URL if it can't be cut.
export function cutout(url) {
  if (!cache.has(url)) {
    cache.set(url, new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous"; // ask the other site for permission to read the pixels
      img.onload = async () => {
        try { resolve((await cut(img)) || url); } catch { resolve(url); }
      };
      img.onerror = () => resolve(url);
      img.src = url;
    }));
  }
  return cache.get(url);
}
