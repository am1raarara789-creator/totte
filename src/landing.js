// The landing page: a full-screen ocean with the Totte logo, gently introduced bubbles, drifting particles
// and fish swimming at different depths. "start" dives into the aquarium app.
// It's skipped when the address already points into the app (e.g. …/#collection).

import { FRESH_START } from "./exhibition.js";   // exhibition mode: always open on this entrance

// ── Values to tweak ──
const PARTICLES = 46;           // tiny floating specks ("marine snow")
const FISH = [                   // [picture, how many]; pictures from your Figma file (assets/landing/)
  ["assets/landing/fish-halftone.png", 2],
  ["assets/landing/fish-lowpoly.png", 2],
];
const FIRST_FISH_MS = 1600;      // fish start arriving after the logo and bubbles
const FISH_GAP_MS = 2600;        // time between fish arriving
const DIVE_MS = 1100;            // length of the "dive into the aquarium" transition

const landing = document.getElementById("landing");
const fishLayer = document.getElementById("landing-fish");

function makeParticles() {
  const layer = document.getElementById("landing-particles");
  for (let i = 0; i < PARTICLES; i++) {
    const p = document.createElement("span");
    const size = 1 + Math.random() * 3;
    p.style.cssText = `left:${Math.random() * 100}%;top:${Math.random() * 100}%;width:${size}px;height:${size}px;` +
      `opacity:${0.25 + Math.random() * 0.55};animation-duration:${14 + Math.random() * 18}s;animation-delay:${-Math.random() * 30}s`;
    layer.append(p);
  }
}

// Each fish swims across at its own depth: far fish are smaller, slower, softer and paler
function swim(fish) {
  const w = window.innerWidth, h = window.innerHeight;
  const depth = Math.random();                       // 0 = near, 1 = far
  const size = (fish.dataset.kind === "halftone" ? 360 : 280) * (1 - depth * 0.55) * Math.min(1, w / 1440 + 0.25);
  const leftToRight = Math.random() < 0.5;
  const y = h * (0.08 + Math.random() * 0.72);
  const duration = (22 + depth * 18 + Math.random() * 8) * 1000;
  fish.style.width = `${size}px`;
  fish.style.top = `${y}px`;
  fish.style.filter = `blur(${(depth * 1.8).toFixed(1)}px) saturate(${1 - depth * 0.35})`;
  fish.style.opacity = String(1 - depth * 0.45);
  fish.style.zIndex = depth < 0.4 ? "4" : "2";        // near fish swim in front of the logo, far fish behind
  const from = leftToRight ? -size - 40 : w + 40, to = leftToRight ? w + 40 : -size - 40;
  // the pictures face right; mirror them when swimming left
  const flip = leftToRight ? 1 : -1;
  const wobble = (Math.random() - 0.5) * h * 0.12;
  const animation = fish.animate([
    { transform: `translate(${from}px, 0) scaleX(${flip})` },
    { transform: `translate(${(from + to) / 2}px, ${wobble}px) scaleX(${flip})`, offset: 0.5 },
    { transform: `translate(${to}px, 0) scaleX(${flip})` },
  ], { duration, easing: "linear" });
  animation.onfinish = () => setTimeout(() => !landing.hidden && swim(fish), 1500 + Math.random() * 5000);
}

function addFish() {
  let delay = FIRST_FISH_MS;
  for (const [src, count] of FISH) {
    for (let i = 0; i < count; i++) {
      const fish = document.createElement("img");
      fish.src = src;
      fish.alt = "";
      fish.className = "swim-fish";
      fish.dataset.kind = src.includes("halftone") ? "halftone" : "lowpoly";
      fishLayer.append(fish);
      setTimeout(() => swim(fish), delay);
      delay += FISH_GAP_MS;
    }
  }
}

// "start": dive into the aquarium
function dive() {
  landing.classList.add("is-diving");
  document.body.classList.remove("is-landing");
  if (!location.hash) location.hash = "aquarium";
  setTimeout(() => { landing.hidden = true; landing.classList.remove("is-diving"); }, DIVE_MS);
}

// Show the entrance; the particles and fish are made the first time, and fish start swimming again after a return
let built = false;
function showLanding() {
  landing.hidden = false;
  document.body.classList.add("is-landing");
  if (!built) { built = true; makeParticles(); addFish(); return; }
  fishLayer.querySelectorAll(".swim-fish").forEach((fish, i) => {
    if (!fish.getAnimations().length) setTimeout(() => swim(fish), 600 + i * FISH_GAP_MS);
  });
}

export function setupLanding() {
  document.getElementById("landing-start").addEventListener("click", dive);
  // The "totte." wordmark brings you back to the entrance
  document.querySelector(".wordmark").addEventListener("click", (e) => {
    e.preventDefault();
    history.replaceState(null, "", location.pathname);
    // Exhibition mode: the logo is the "next visitor" button. Reloading wipes the aquarium and opens the entrance
    // (a Home Screen app has no refresh button of its own)
    if (FRESH_START) { location.reload(); return; }
    showLanding();
  });
  // Exhibition mode: every refresh starts at the entrance, so drop the "#aquarium" part of the address
  if (FRESH_START && location.hash) history.replaceState(null, "", location.pathname);
  // Opening a link straight into the app (e.g. #collection) skips the entrance
  if (location.hash && location.hash !== "#home") {
    landing.hidden = true;
    document.body.classList.remove("is-landing");
    return;
  }
  showLanding();
}
