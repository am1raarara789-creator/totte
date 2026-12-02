// Read the main colours of a picture, so a resource can colour a creature.
// The picture is shrunk to a few pixels, similar colours are grouped, and the most common groups win.

// ── Values to tweak ──
const SAMPLE_SIZE = 40;        // the picture is shrunk to this many pixels across before counting
const HOW_MANY = 5;            // colours returned
const MIN_DIFFERENCE = 48;     // two picked colours must differ at least this much (0–255 per channel)

const toHex = (r, g, b) => "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

export function extractColors(url) {
  return new Promise((resolve) => {
    if (!url) { resolve([]); return; }
    const img = new Image();
    img.crossOrigin = "anonymous";                 // other sites must allow us to read their pixels
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        const scale = SAMPLE_SIZE / Math.max(img.naturalWidth, img.naturalHeight);
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const g = canvas.getContext("2d", { willReadFrequently: true });
        g.drawImage(img, 0, 0, canvas.width, canvas.height);
        const data = g.getImageData(0, 0, canvas.width, canvas.height).data;
        const groups = new Map();
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 128) continue;                                   // skip see-through pixels
          const light = (data[i] + data[i + 1] + data[i + 2]) / 3;
          if (light > 238 || light < 14) continue;                           // skip near-white backgrounds and pure black
          const key = [data[i], data[i + 1], data[i + 2]].map((v) => v >> 5).join(",");  // group into 8 levels per channel
          const group = groups.get(key) || { n: 0, r: 0, g: 0, b: 0 };
          group.n++; group.r += data[i]; group.g += data[i + 1]; group.b += data[i + 2];
          groups.set(key, group);
        }
        const ranked = [...groups.values()].sort((a, b) => b.n - a.n).map((c) => [c.r / c.n, c.g / c.n, c.b / c.n]);
        const picked = [];
        for (const c of ranked) {
          if (picked.every((p) => Math.max(...p.map((v, i) => Math.abs(v - c[i]))) >= MIN_DIFFERENCE)) picked.push(c);
          if (picked.length === HOW_MANY) break;
        }
        resolve(picked.map((c) => toHex(...c)));
      } catch {
        resolve([]);                                                          // the other site didn't allow reading pixels
      }
    };
    img.onerror = () => resolve([]);
    img.src = url;
  });
}

// Is a colour warm (reds, oranges, pinks) or cool (blues, greens, purples)? Used by the creature rules.
export function warmth(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return (r - b) / 255;     // positive = warm, negative = cool
}
