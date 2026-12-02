// The Collection as a floating archive: your resources float as individual pictures on a large canvas.
// Views: Float (scattered, drifting) · Ring (orbits around a centre) · Tilt (angled in 3D depth) · Gallery (grid, in collection.js)
// Drag the canvas to explore (it glides on with inertia), zoom with the wheel or the +/− buttons,
// hover to bring a resource forward with its name, click to open its details.
import { app, el } from "../app.js";
import { CATEGORY_LABELS } from "../store.js";
import { preview } from "../ui/preview.js";

// ── Values to tweak ──
const BASE = 150;            // base size of a resource picture (px, at zoom 1)
const SIZE_MIN = 0.65;       // each resource gets its own size between these (× BASE)
const SIZE_MAX = 1.45;
const SPREAD = 118;          // Float: how far apart resources are scattered
const RING_GAP = 240;        // Ring: distance between rings
const RING_SPEED = 0.00005;  // Ring: how fast the rings turn
const DRIFT = 10;            // how far each resource floats on its own (px)
const INERTIA = 0.93;        // how long the canvas keeps gliding after you let go (closer to 1 = longer)
const EASE = 0.08;           // how quickly resources glide to new places when you switch views
const ZOOM_MIN = 0.35, ZOOM_MAX = 2.4;

const stage = document.getElementById("archive");
const world = document.getElementById("archive-world");
const hash = (t) => [...String(t)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 17);

let mode = "float";
let nodes = [];                                   // { id, el, size, rot, phase, x, y, z, tx, ty, tz }
const view = { x: 0, y: 0, vx: 0, vy: 0, zoom: 1 };
let dragging = null;
let running = false;

// Where each resource belongs in each view (world coordinates, centre = 0,0)
function targetFor(n, i, count, time) {
  if (mode === "ring") {
    // fill rings from the inside out; each ring holds as many as fit around it
    let ring = 0, start = 0, cap = 1;
    while (i >= start + cap) { start += cap; ring++; cap = Math.max(1, Math.floor((2 * Math.PI * ring * RING_GAP * 0.85) / (BASE * 1.7))); }
    if (ring === 0) return { x: 0, y: 0, z: 0 };
    const angle = ((i - start) / cap) * Math.PI * 2 + time * RING_SPEED * (ring % 2 ? 1 : -1) * (4 / ring);
    return { x: Math.cos(angle) * ring * RING_GAP, y: Math.sin(angle) * ring * RING_GAP * 0.7, z: 0 };
  }
  // Float and Tilt: a loose sunflower spiral, jittered so it never looks like a grid
  const r = SPREAD * Math.sqrt(i + 0.6), a = i * 2.39996 + (hash(n.id) % 100) / 160;
  const jx = ((hash(n.id + "x") % 100) / 100 - 0.5) * SPREAD * 0.6, jy = ((hash(n.id + "y") % 100) / 100 - 0.5) * SPREAD * 0.6;
  const z = mode === "tilt" ? ((hash(n.id + "z") % 100) / 100 - 0.5) * 520 : 0;
  return { x: Math.cos(a) * r * 1.35 + jx, y: Math.sin(a) * r + jy, z };
}

function makeNode(item) {
  const size = BASE * (SIZE_MIN + ((hash(item.id) % 1000) / 1000) * (SIZE_MAX - SIZE_MIN));
  const b = el("button", "arch-item");
  b.type = "button";
  b.style.width = b.style.height = `${size}px`;
  b.setAttribute("aria-label", `${item.title}, ${CATEGORY_LABELS[item.category]}. Open details`);
  const inner = el("span", "arch-inner");
  inner.append(preview(item, { sample: "Aa" }));
  const label = el("span", "arch-label");
  label.append(el("strong", "", item.title), el("span", "", CATEGORY_LABELS[item.category]));
  b.append(inner, label);
  // a click opens the details; a drag that starts on a picture moves the canvas instead
  b.addEventListener("click", (e) => { if (!stage.dataset.dragged) app.openResource(item.id); e.stopPropagation(); });
  return { id: item.id, el: b, size, rot: ((hash(item.id + "r") % 100) / 100 - 0.5) * 16, phase: (hash(item.id) % 628) / 100, x: 0, y: 0, z: 0 };
}

// Show these resources (already filtered and sorted)
export function showArchive(items) {
  const old = new Map(nodes.map((n) => [n.id, n]));
  world.innerHTML = "";
  nodes = items.map((item, i) => {
    const n = old.get(item.id) || makeNode(item);
    if (!old.has(item.id)) { const t = targetFor(n, i, items.length, performance.now()); n.x = t.x * 0.2; n.y = t.y * 0.2; n.z = 0; }   // new ones bloom out from the centre
    world.append(n.el);
    return n;
  });
  stage.classList.toggle("is-empty", !items.length);
  if (!running) { running = true; requestAnimationFrame(step); }
}

export function setArchiveMode(next) {
  mode = next;
  stage.dataset.mode = mode;
}

// ── Animation: glide to each view's places, drift, and apply the camera (pan + zoom) ──
function step(time) {
  if (!stage.offsetParent) { running = false; return; }        // the Collection page is hidden: pause
  if (!dragging) {
    view.x += view.vx; view.y += view.vy;
    view.vx *= INERTIA; view.vy *= INERTIA;
  }
  const count = nodes.length;
  nodes.forEach((n, i) => {
    const t = targetFor(n, i, count, time);
    n.x += (t.x - n.x) * EASE; n.y += (t.y - n.y) * EASE; n.z += (t.z - n.z) * EASE;
    const dx = Math.sin(time / 2600 + n.phase) * DRIFT, dy = Math.cos(time / 3100 + n.phase * 1.3) * DRIFT;
    const tilt = mode === "tilt" ? ` rotateY(${(n.x / 18).toFixed(1)}deg) rotateX(${(-n.y / 30).toFixed(1)}deg)` : "";
    const rot = mode === "ring" ? 0 : n.rot + Math.sin(time / 4000 + n.phase) * 2;
    n.el.style.transform = `translate3d(${(n.x + dx - n.size / 2).toFixed(1)}px, ${(n.y + dy - n.size / 2).toFixed(1)}px, ${n.z.toFixed(0)}px)${tilt} rotate(${rot.toFixed(1)}deg)`;
    n.el.style.zIndex = String(Math.round(500 + n.z));
  });
  world.style.transform = `translate(${view.x.toFixed(1)}px, ${view.y.toFixed(1)}px) scale(${view.zoom.toFixed(3)})`;
  requestAnimationFrame(step);
}

export function resumeArchive() {
  if (!running && stage.offsetParent) { running = true; requestAnimationFrame(step); }
}

// Zoom around a point on screen (so what's under the cursor stays under the cursor)
function zoomBy(factor, cx, cy) {
  const r = stage.getBoundingClientRect();
  const px = (cx ?? r.left + r.width / 2) - r.left - r.width / 2, py = (cy ?? r.top + r.height / 2) - r.top - r.height / 2;
  const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, view.zoom * factor));
  const k = next / view.zoom;
  view.x = px - (px - view.x) * k; view.y = py - (py - view.y) * k;
  view.zoom = next;
}

export function resetArchiveView() { view.x = view.y = view.vx = view.vy = 0; view.zoom = window.innerWidth < 640 ? 0.6 : 0.85; }

export function setupArchive() {
  resetArchiveView();
  // drag the canvas (with inertia when you let go)
  stage.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target.closest(".archive-zoom")) return;
    dragging = { x: e.clientX, y: e.clientY, moved: 0 };
    delete stage.dataset.dragged;
    view.vx = view.vy = 0;
  });
  window.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dx = e.clientX - dragging.x, dy = e.clientY - dragging.y;
    dragging.x = e.clientX; dragging.y = e.clientY;
    dragging.moved += Math.abs(dx) + Math.abs(dy);
    if (dragging.moved > 6) { stage.dataset.dragged = "1"; stage.classList.add("is-dragging"); }
    view.x += dx; view.y += dy;
    view.vx = view.vx * 0.4 + dx * 0.6; view.vy = view.vy * 0.4 + dy * 0.6;
  });
  window.addEventListener("pointerup", () => {
    if (!dragging) return;
    dragging = null;
    stage.classList.remove("is-dragging");
    setTimeout(() => delete stage.dataset.dragged, 0);   // let the click that follows a drag be ignored first
  });
  // zoom: mouse wheel / trackpad pinch, and the buttons
  stage.addEventListener("wheel", (e) => {
    e.preventDefault();
    zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX, e.clientY);
  }, { passive: false });
  document.getElementById("archive-zoom-in").addEventListener("click", () => zoomBy(1.25));
  document.getElementById("archive-zoom-out").addEventListener("click", () => zoomBy(0.8));
  document.getElementById("archive-reset").addEventListener("click", resetArchiveView);
  // two-finger pinch on touch screens
  const touches = new Map();
  let pinch = null;
  stage.addEventListener("pointerdown", (e) => { if (e.pointerType === "touch") touches.set(e.pointerId, e); });
  stage.addEventListener("pointermove", (e) => {
    if (!touches.has(e.pointerId)) return;
    touches.set(e.pointerId, e);
    if (touches.size === 2) {
      const [a, b] = [...touches.values()];
      const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      if (pinch) zoomBy(d / pinch, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
      pinch = d;
    }
  });
  const lift = (e) => { touches.delete(e.pointerId); if (touches.size < 2) pinch = null; };
  stage.addEventListener("pointerup", lift);
  stage.addEventListener("pointercancel", lift);
}
