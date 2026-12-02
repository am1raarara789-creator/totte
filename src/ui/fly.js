// "Watch it go in": a copy of the resource, in a glass bubble, flies along an arc
// from where you added it to the "My Aquarium" tab, which lights up and pops a few bubbles.
import { el } from "../app.js";
import { preview } from "./preview.js";
import { hatches } from "../creatures.js";

// ── Values to tweak ──
const FLY_MS = 950;         // how long the flight takes
const ARC_HEIGHT = 0.35;    // how high the arc bulges (share of the distance)
const STEPS = 16;           // keyframes along the arc (more = smoother curve)

// from: the element the resource starts from (a picture or a button). Resolves when it has landed.
export function flyToAquarium(item, from) {
  const target = document.querySelector('.nav a[data-page="aquarium"]');
  if (!target || !from || matchMedia("(prefers-reduced-motion: reduce)").matches) return Promise.resolve();
  const a = from.getBoundingClientRect(), b = target.getBoundingClientRect();
  const x0 = a.left + a.width / 2, y0 = a.top + a.height / 2;
  const x1 = b.left + b.width / 2, y1 = b.top + b.height / 2;
  const lift = Math.hypot(x1 - x0, y1 - y0) * ARC_HEIGHT;

  // patterns and colours travel in a glass bubble (they'll hatch); objects fly as themselves, no bubble
  const orb = el("div", hatches(item) ? "fly-orb" : "fly-orb is-bare");
  orb.append(preview({ ...item, cutout: !hatches(item) }, { sample: "Aa" }));
  document.body.append(orb);

  // points along a curved path (a quadratic Bézier curve: start → a control point above the middle → end)
  const cx = (x0 + x1) / 2, cy = Math.min(y0, y1) - lift;
  const frames = [];
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS;
    const x = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t ** 2 * x1;
    const y = (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t ** 2 * y1;
    const scale = i === 0 ? 0.6 : 1.15 - t * 0.85;      // pops up, then shrinks into the tab
    frames.push({ transform: `translate(${x}px, ${y}px) scale(${scale}) rotate(${t * 40}deg)`, opacity: t > 0.92 ? 0.4 : 1 });
  }
  const flight = orb.animate(frames, { duration: FLY_MS, easing: "cubic-bezier(.45, 0, .25, 1)" });
  return flight.finished.then(() => {
    orb.remove();
    target.classList.remove("is-catching"); void target.offsetWidth; target.classList.add("is-catching");
    for (let i = 0; i < 7; i++) {        // a little burst of bubbles from the tab
      const p = el("span", "bubble burst fly-pop");
      const d = 5 + Math.random() * 9;
      p.style.cssText = `left:${x1}px;top:${y1}px;width:${d}px;height:${d}px;--dx:${(Math.random() - 0.5) * 70}px;--dy:${-20 - Math.random() * 50}px`;
      document.body.append(p);
      setTimeout(() => p.remove(), 1500);
    }
  }).catch(() => orb.remove());
}
