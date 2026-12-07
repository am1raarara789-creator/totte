// My Aquarium: your resources float in glass bubbles, your creatures swim, bubbles rise.
// Everything moves with simple "water physics": a slow current, buoyancy, drag, and space between bubbles.
//   · move the cursor through the water → it leaves a wake that pushes things along
//   · grab a bubble and throw it → it glides and slows down in the water (a plain click opens its details)
//   · click empty water → a ripple ring and a burst of bubbles push everything away
//   · newly added resources plunge in from above with a splash
//   · creatures wander, turn smoothly, get curious about a still cursor and dart away from a fast one
import { app, onChange, el, toast, updateCreatures, markUsed } from "../app.js";
import { preview } from "../ui/preview.js";
import { lookOf, drawCreature, SPECIES, resourceCreature, hatches, whiteLook } from "../creatures.js";
import { MASK_CREATURES } from "../creature-masks.js";
import { saveResource, imageOf, mediaOf } from "../store.js";
import { extractColors } from "../colors.js";

// ── Values to tweak ──
const MAX_FLOATERS = 80;      // most pieces the tank shows at once (newest first); more than fit → they all shrink a little
const MIN_CROWD = 0.45;       // when the tank is crowded, pieces shrink down to at most this share of their size
const BUBBLES = 9;            // rising decorative bubbles (kept few, so your creatures stand out)
const CROWDING = 2.6;         // space each floating bubble gets (in bubble-areas); higher = fewer bubbles on small screens
const WATER_DRAG = 0.955;     // how quickly things slow down in the water (closer to 1 = glides longer)
const CURRENT = 0.018;        // strength of the slow, swirling water current
const HOME_PULL = 0.0009;     // how strongly each bubble drifts back towards its home spot
const BUOYANCY = 0.012;       // the gentle up-and-down bobbing
const SPACING = 0.9;          // little fish keep this many body-lengths apart
const WAKE_RADIUS = 150;      // how far the cursor's wake reaches (px)
const WAKE = 0.05;            // how much of the cursor's speed the water passes on
const SQUISH = 0.025;         // how much bubbles stretch when moving fast
const RIPPLE_SPEED = 7;       // how fast a click ripple spreads (px per frame)
const RIPPLE_PUSH = 2.2;      // how hard a ripple pushes
const PLUNGE_SPEED = 8;       // how fast an object enters the water from the surface (then it sinks slowly)
const HATCH_MS = 2600;        // length of the hatching animation: the upload dissolves into dots and becomes a fish
const LITTLE_SWIM = 0.035;    // how strongly the little resource-fish swim around on their own
const MIN_OBJECT = 0.5;       // smallest object size (share of the base size in styles.css)
const MAX_OBJECT = 1.6;       // largest object size
const DISTANT = 3;            // far-away creatures drifting in the haze (they're there even in an empty tank)
const SNOW = 18;              // tiny particles floating in the water
const SINK = 0.03;            // how fast objects sink through the water to the bottom (lighter = slower)
const UNLOCK_MS = 5200;       // the whole "new creature unlocked" moment: picture → dots → white creature → colour flows in → banner
const SWIM_SPEED = 0.9;       // creatures' cruising speed (px per frame)
const CURIOUS_RADIUS = 280;   // a still cursor this close makes creatures come and look
const SCARE_RADIUS = 200;     // a fast cursor this close makes creatures dart away
const SEEN_KEY = "fetch-tank-seen-v1";   // remembers which resources have already plunged in
const FEED_REACH = 0.42;      // how close (share of a fish's width) a dropped bubble must be to feed it
const SOUND_VOLUME = 0.9;     // how loud a video or sound plays when you press ▶ in the tank (0–1)
const FEED_NUDGE = 5;         // how hard a fed piece is pushed gently away from the creature (it stays in the tank)
const IDLE_MS = 60000;        // after this long with nobody touching anything, the tank goes into attract mode
const LABEL_MS = 3500;        // how long a name stays up after landing or a first tap
const HINT_KEY = "fetch-tank-hint-v1";   // remembers which hint steps you've already tried
const BOARD_KEY = "totte-tank-board-v1";  // remembers which board the tank shows ("" = everything)
const SWITCH_MS = 350;        // how long the old pieces take to fade out when you switch boards

const tank = document.getElementById("tank");
const floatLayer = document.getElementById("tank-floaters");
const swimLayer = document.getElementById("tank-creatures");
const emptyNote = document.getElementById("tank-empty");
const stats = document.getElementById("tank-stats");
const page = document.getElementById("page-aquarium");

let floaters = [];    // { id, el, x, y (centre), vx, vy, hx, hy, phase, tilt, held, plunging }
let swimmers = [];    // { id, el, art, x, y, vx, vy, heading, facing, w }
let ripples = [];     // { x, y, r }
const mouse = { x: -9999, y: -9999, vx: 0, vy: 0, still: 0 };   // still = frames since it last moved
const hash = (text) => [...String(text)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 11);
const size = () => ({ w: tank.clientWidth, h: tank.clientHeight });
const celebrate = new Set();   // creatures that just evolved: play their animation in the tank

// ── Which board the tank shows ──
// "Everything" (the default) shows the whole tank. A board shows only what's on that board: its pieces float in
// (even ones taken out of the tank, or starters), and only creatures hatched from a piece on it swim.
// Switching never deletes or resets a creature: the others just wait off-screen.
let showing = (() => { try { return localStorage.getItem(BOARD_KEY) || ""; } catch { return ""; } })();
const currentBoard = () => app.boards.find((b) => b.id === showing) || null;   // a deleted board → Everything
const boardIds = (board) => new Set(board.items.map((piece) => piece.id));

// What floats in the water right now
function floatingItems() {
  const board = currentBoard();
  const hasCreature = new Set(app.creatures.map((c) => c.born));
  // everything in the aquarium floats, except pieces that swim as their own creature
  // (a pattern / colour / texture without a creature, like a starter one, floats as a little fish)
  if (!board) return app.items.filter((i) => i.in_aquarium && !hasCreature.has(i.id));
  // a pattern / colour / texture with its own creature swims as that creature; anything else on the board floats
  return [...boardIds(board)].map((id) => app.byId.get(id)).filter((i) => i && !hasCreature.has(i.id));
}

// Which creatures swim right now
function swimmingCreatures() {
  const board = currentBoard();
  if (!board) return app.creatures;
  const ids = boardIds(board);
  return app.creatures.filter((c) => ids.has(c.born));
}

// Switch the tank to a board ("" = everything): fade out, swap, fade back in
export function showBoardInTank(id) {
  showing = id || "";
  try { localStorage.setItem(BOARD_KEY, showing); } catch { /* private mode: it just won't be remembered */ }
  // the board's pieces should glide in, not play "new arrival" animations
  const board = currentBoard();
  if (board && seen) { boardIds(board).forEach((i) => seen.add(i)); saveSeen(); }
  tank.classList.add("is-switching");
  setTimeout(() => { render(); requestAnimationFrame(() => tank.classList.remove("is-switching")); }, SWITCH_MS);
}

// The menu at the top of the side bar: Everything, then each board
function drawBoardMenu() {
  const menu = document.getElementById("tank-board");
  const wanted = [["", "Everything"], ...app.boards.map((b) => [b.id, b.name || "Untitled board"])];
  menu.innerHTML = "";
  wanted.forEach(([value, label]) => { const o = el("option", "", label); o.value = value; menu.append(o); });
  menu.value = currentBoard() ? showing : "";
}

// Which resources have already been seen in the tank (so only new ones plunge in)
function loadSeen() {
  try { const ids = JSON.parse(localStorage.getItem(SEEN_KEY)); return Array.isArray(ids) ? new Set(ids) : null; } catch { return null; }
}
let seen = loadSeen();
function saveSeen() { try { localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-400))); } catch { /* private mode: fine */ } }

// Far-away creatures: plain white silhouettes of your designs, small and hazy, slowly crossing the tank
const distant = [];
function makeDistance() {
  const layer = document.getElementById("tank-distance");
  for (let i = 0; i < DISTANT; i++) {
    const name = MASK_CREATURES[i % MASK_CREATURES.length];
    const d = el("div", "distant");
    d.innerHTML = drawCreature(name, whiteLook({ pattern: "dots", stage: "Evolved", colors: [] }), { title: "" });   // our own drawing
    layer.append(d);
    distant.push({ el: d, x: Math.random(), y: 0.12 + Math.random() * 0.55, w: 70 + Math.random() * 60, speed: 0.00004 + Math.random() * 0.00004, dir: Math.random() < 0.5 ? 1 : -1, phase: Math.random() * 6 });
  }
  const snow = document.getElementById("tank-snow");
  for (let i = 0; i < SNOW; i++) {
    const p = el("span");
    const size = 1 + Math.random() * 2.4;
    p.style.cssText = `left:${Math.random() * 100}%;top:${Math.random() * 90}%;width:${size}px;height:${size}px;opacity:${0.2 + Math.random() * 0.5};animation-duration:${10 + Math.random() * 14}s;animation-delay:${-Math.random() * 20}s`;
    snow.append(p);
  }
}

function stepDistance(time, w, h) {
  for (const d of distant) {
    d.x += d.speed * d.dir * 16;
    if (d.x > 1.15) d.x = -0.15; if (d.x < -0.15) d.x = 1.15;
    const y = d.y * h + Math.sin(time / 3000 + d.phase) * 10;
    d.el.style.width = `${d.w}px`;
    d.el.style.transform = `translate(${(d.x * w).toFixed(1)}px, ${y.toFixed(1)}px) scaleX(${d.dir})`;
  }
}

function makeBubbles() {
  const layer = tank.querySelector(".tank-bubbles");
  for (let i = 0; i < BUBBLES; i++) {
    const b = el("span", "bubble");
    const d = 6 + Math.random() * 18;
    b.style.cssText = `left:${Math.random() * 100}%;width:${d}px;height:${d}px;animation-duration:${8 + Math.random() * 10}s;animation-delay:${-Math.random() * 18}s;--drift:${(Math.random() - 0.5) * 80}px`;
    layer.append(b);
  }
}

// A home spot (centre point) for each resource: spread out in a loose grid, jittered by its id
let bubbleSize = 104;   // measured from the CSS (smaller on phones): the little fish's width
let fishH = 70;         // …and height
function homeFor(id, i, n) {
  const { w, h } = size();
  const cols = Math.ceil(Math.sqrt(n * (w / h)));
  const rows = Math.ceil(n / cols);
  const col = i % cols, row = Math.floor(i / cols);
  const jitterX = ((hash(id) % 100) / 100 - 0.5) * (w / cols) * 0.5;
  const jitterY = ((hash(id + "y") % 100) / 100 - 0.5) * (h / rows) * 0.4;
  return {
    x: bubbleSize / 2 + 10 + ((col + 0.5) / cols) * (w - bubbleSize - 20) + jitterX,
    y: 30 + bubbleSize / 2 + ((row + 0.5) / rows) * (h * 0.72 - 40) + jitterY,
  };
}

function drawFloaters() {
  floatLayer.style.setProperty("--crowd", 1);                     // measure at full size first
  const probe = el("button", "floater fishy");                   // measure the bubble size the CSS gives on this screen
  floatLayer.append(probe);
  bubbleSize = probe.offsetWidth || 104;
  fishH = probe.offsetHeight || bubbleSize * 0.67;
  probe.remove();
  const { w, h } = size();
  const room = Math.max(4, Math.floor((w * h * 0.72) / (bubbleSize * bubbleSize * CROWDING)));
  // patterns, colours and textures are creatures (drawn by drawSwimmers); everything else floats as itself
  const inTank = floatingItems().slice(0, MAX_FLOATERS);
  // more pieces than comfortably fit: shrink them all a little, rather than leaving any out
  const crowd = Math.max(MIN_CROWD, Math.min(1, Math.sqrt(room / Math.max(1, inTank.length))));
  floatLayer.style.setProperty("--crowd", crowd.toFixed(3));
  bubbleSize *= crowd; fishH *= crowd;   // the spacing between pieces shrinks with them
  if (!seen) { seen = new Set(app.items.filter((i) => i.in_aquarium).map((i) => i.id)); saveSeen(); }   // first visit: nothing animates
  const old = new Map(floaters.map((f) => [f.id, f]));
  floatLayer.innerHTML = "";
  floaters = inTank.map((item, i) => {
    // Patterns, colours and textures live in the tank as a little creature made from them;
    // anything else (an object, a photo, a font…) floats in the water as itself, cut out from its background
    const isFish = hatches(item);
    const button = el("button", `floater ${isFish ? "fishy" : "objecty"}`);
    button.type = "button";
    button.setAttribute("aria-label", `${item.title} — open details`);
    let body;
    if (isFish) {
      const { species, look } = resourceCreature(item, app.byId);
      body = el("span", "fish");                 // turns to face the way it swims
      body.innerHTML = drawCreature(species, look, { title: item.title });   // a picture we drew ourselves
      const source = el("span", "hatch-source"); // the upload itself, only seen while it hatches
      source.append(preview(item, { sample: "Aa" }));
      button.append(source, body);
    } else {
      // every object gets its own size (from 45% to 120% of the base size), always the same for that object
      button.style.setProperty("--s", (MIN_OBJECT + ((hash(item.id + "size") % 1000) / 1000) * (MAX_OBJECT - MIN_OBJECT)).toFixed(2));
      body = el("span", "thing");                // tumbles slowly as it drifts
      // erase a plain background, if it has one; videos loop silently in the water
      body.append(preview({ ...item, cutout: true }, { sample: "Aa", motion: true }));
      keepVideo(item, body);
      button.append(body);
      if (item.media_kind === "video" || item.media_kind === "audio") { button.classList.add("has-media"); button.append(playButton(item, button)); }
    }
    button.append(el("span", "label", item.title));
    if (fedGlow.has(item.id)) button.classList.add("is-fed-piece");   // keep the glow when the tank redraws
    // keyboard (Enter/Space) still opens it; mouse and touch go through the grab-and-throw code below
    button.addEventListener("click", (e) => { if (e.detail === 0) app.openResource(item.id); });
    floatLayer.append(button);
    const home = homeFor(item.id, i, inTank.length);
    const prev = laidOut(old.get(item.id));
    const f = { id: item.id, kind: isFish ? "fish" : "object", el: button, body, hw: button.offsetWidth / 2, hh: button.offsetHeight / 2, rot: prev?.rot || (hash(item.id) % 30) - 15, hx: home.x, hy: home.y, phase: (hash(item.id) % 628) / 100, tilt: 0, held: null, plunging: false,
      x: prev?.x ?? home.x, y: prev?.y ?? home.y, vx: prev?.vx || 0, vy: prev?.vy || 0,
      heading: prev?.heading ?? (hash(item.id) % 628) / 100, facing: prev?.facing || 1 };
    if (!seen.has(item.id)) f.waiting = true;   // a new resource: hatch once the tank is on screen
    grab(f);
    return f;
  });
  const swimming = swimmingCreatures();
  const board = currentBoard();
  emptyNote.hidden = !!board || inTank.length > 0 || app.creatures.length > 0;   // the upload guide is for an empty tank, not an empty board
  document.getElementById("tank-board-empty").hidden = !board || board.items.length > 0;
  if (hintDone.size < 3) hint.hidden = !inTank.length || !swimming.length;   // the hint needs little fish and pets to make sense
  drawHud(inTank.length, swimming.length);
}

// The quiet overlay at the top of the tank: counts, and the resources most recently fed or used
const HUD_RECENT = 5;   // how many recent resources the overlay shows
function drawHud(inTankCount, creatureCount) {
  stats.textContent = "";
  drawBoardMenu();
  const hud = document.getElementById("hud-stats");
  hud.innerHTML = "";
  [[inTankCount, "in the tank"], [creatureCount, creatureCount === 1 ? "creature" : "creatures"], [app.items.length, "in collection"]]
    .forEach(([n, label]) => { const d = el("div"); d.append(el("b", "", n), el("span", "", label)); hud.append(d); });
  const recent = app.items.filter((i) => i.used_at).sort((a, b) => b.used_at - a.used_at).slice(0, HUD_RECENT);
  document.getElementById("hud-recent-card").hidden = !recent.length;
  const row = document.getElementById("hud-recent");
  row.innerHTML = "";
  recent.forEach((i) => {
    const p = preview(i, { sample: "Aa" });
    p.title = i.title;
    row.append(p);
  });
}

// A new resource HATCHES: the upload appears in the middle of the tank, breaks into letter tiles,
// and a fish forms out of them in its colours and pattern, then swims off to join the others
function arrive(f) {
  if (f.kind === "fish") hatch(f); else dropIn(f);
}

// An object DROPS in from above the water: fast fall, bubble trail, splash, then it slows and floats
function dropIn(f) {
  f.waiting = false;
  f.dropping = true;
  f.x = f.hx;
  f.y = -f.hh;          // starts just above the water, however big it is
  f.vx = (Math.random() - 0.5) * 2;
  f.vy = PLUNGE_SPEED;
  f.el.classList.add("is-plunging");
  seen.add(f.id);
  saveSeen();
}

function hatch(f) {
  const { w, h } = size();
  f.waiting = false;
  f.plunging = true;                 // (keeps it still while hatching)
  f.x = w / 2; f.y = h * 0.42;
  f.vx = f.vy = 0;
  f.el.classList.add("is-hatching");
  seen.add(f.id);
  saveSeen();
  setTimeout(() => sparkBurst(f), HATCH_MS * 0.42);           // dots burst out as the picture dissolves
  setTimeout(() => {
    f.el.classList.remove("is-hatching");
    f.plunging = false;
    f.vx = (Math.random() - 0.5) * 6; f.vy = -2;              // a little push to swim away
    showLabel(f.el);
  }, HATCH_MS);
}

function sparkBurst(f) {
  for (let i = 0; i < 22; i++) {
    const dot = el("span", "hatch-dot", "abcdefghijklmnopqrstuvwxyz"[Math.floor(Math.random() * 26)]);
    const a = Math.random() * Math.PI * 2, reach = 40 + Math.random() * 110;
    dot.style.cssText = `left:${f.x}px;top:${f.y}px;--dx:${Math.cos(a) * reach}px;--dy:${Math.sin(a) * reach}px;animation-delay:${Math.random() * 0.15}s`;
    tank.append(dot);
    setTimeout(() => dot.remove(), 1400);
  }
  splash(f.x, f.y, false);
}

// Grab and throw: pointer down holds the bubble, moving drags it, letting go throws it with the hand's speed.
// If the pointer barely moved, it was a click → open the details.
function grab(f) {
  f.el.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    try { f.el.setPointerCapture(e.pointerId); } catch { /* the pointer already ended */ }
    const p = local(e);
    f.held = { dx: f.x - p.x, dy: f.y - p.y, moved: 0, lastX: p.x, lastY: p.y, touch: e.pointerType === "touch" };
    f.el.classList.add("is-held");
  });
  f.el.addEventListener("pointermove", (e) => {
    if (!f.held) return;
    const p = local(e);
    const vx = p.x - f.held.lastX, vy = p.y - f.held.lastY;
    f.held.moved += Math.hypot(vx, vy);
    f.vx = f.vx * 0.5 + vx * 0.5;   // smooth the hand's speed so a throw feels natural
    f.vy = f.vy * 0.5 + vy * 0.5;
    f.x = p.x + f.held.dx;
    f.y = p.y + f.held.dy;
    f.held.lastX = p.x; f.held.lastY = p.y;
    if (f.held.moved > 6) markHint("drag");
    // light up the fish the bubble is over, so you know where to let go
    const fish = fishUnder(f);
    swimmers.forEach((s) => s.el.classList.toggle("is-hungry", s === fish));
  });
  const release = () => {
    if (!f.held) return;
    const wasClick = f.held.moved < 6, touch = f.held.touch;
    f.held = null;
    f.el.classList.remove("is-held");
    swimmers.forEach((s) => s.el.classList.remove("is-hungry"));
    if (wasClick) {
      f.vx = f.vy = 0;
      // on a touch screen, the first tap shows the name and the second opens it
      if (touch && !f.el.classList.contains("show-label")) return showLabel(f.el);
      return app.openResource(f.id);
    }
    const fish = fishUnder(f);
    if (fish) feed(f, fish);
  };
  f.el.addEventListener("pointerup", release);
  f.el.addEventListener("pointercancel", release);
}

// The fish (if any) a bubble is over
function fishUnder(f) {
  let best = null, bestDist = Infinity;
  for (const s of swimmers) {
    const d = Math.hypot(f.x - (s.x + s.w / 2), f.y - (s.y + s.w * 0.33));
    if (d < s.w * FEED_REACH && d < bestDist) { best = s; bestDist = d; }
  }
  return best;
}

// Feed a resource to a creature by dropping it on it: the piece glows and drifts gently off (it stays in the tank),
// the fish glows, and the creature changes (and maybe evolves)
const fedGlow = new Set();   // pieces glowing because they were just fed
async function feed(f, s) {
  const creature = app.creatures.find((c) => c.id === s.id);
  let item = app.byId.get(f.id);
  if (!creature || !item) return;
  if (creature.applied.includes(item.id)) { showLabel(s.el); return toast(`${creature.name} has already absorbed “${item.title}”`); }
  // a soft push away from the fish's mouth, so the piece stays visible beside it
  const dx = f.x - (s.x + s.w / 2), dy = f.y - (s.y + s.w * 0.33), d = Math.hypot(dx, dy) || 1;
  f.vx = (dx / d) * FEED_NUDGE; f.vy = (dy / d) * FEED_NUDGE - 1;
  f.el.classList.add("is-fed-piece");
  fedGlow.add(f.id);
  setTimeout(() => { fedGlow.delete(f.id); floaters.find((x) => x.id === f.id)?.el.classList.remove("is-fed-piece"); }, 1200);
  markHint("feed");
  if (!item.colors?.length && imageOf(item)) {    // make sure we know its colours first
    const colors = await extractColors(imageOf(item));
    if (colors.length) item = await saveResource({ ...item, colors });
  }
  const before = lookOf(creature, app.byId).stage;
  markUsed(item);
  updateCreatures(() => creature.applied.push(item.id));
  const after = lookOf(creature, app.byId).stage;
  toast(after !== before ? `${creature.name} evolved: ${before} → ${after}! ✨` : `${creature.name} absorbed “${item.title}”`);
  const fish = swimmers.find((x) => x.id === creature.id);
  if (fish) { fish.el.classList.add("is-fed"); setTimeout(() => fish.el.classList.remove("is-fed"), 1200); }
}

// ── Playing videos and sounds in the tank ──
// Videos loop silently on their own; the ▶ button on a video or sound plays it WITH sound, right in the water.
// Only one plays with sound at a time, and it stops when you leave the Aquarium page.
const liveVideos = new Map();   // id → its <video>, kept across redraws so playback never jumps back to the start
const sounds = new Map();       // id → its <audio> (sounds have no picture to play in)
let playing = null;             // id of the piece playing with sound

// Reuse the video already playing for this piece, instead of the fresh copy a redraw makes
function keepVideo(item, body) {
  const fresh = body.querySelector("video");
  if (!fresh) return;
  const kept = liveVideos.get(item.id);
  if (kept && kept.src === fresh.src) { fresh.replaceWith(kept); kept.play().catch(() => {}); }
  else liveVideos.set(item.id, fresh);
}

function mediaFor(id) {
  const item = app.byId.get(id);
  if (!item) return null;
  if (item.media_kind === "video") return liveVideos.get(id) || null;
  if (!sounds.has(id)) {
    const a = new Audio(mediaOf(item));
    a.addEventListener("ended", () => stopSound());   // a sound plays once, then the button resets
    sounds.set(id, a);
  }
  return sounds.get(id);
}

function startSound(id) {
  if (playing && playing !== id) stopSound();
  const m = mediaFor(id);
  if (!m) return;
  playing = id;
  m.volume = SOUND_VOLUME;
  if (m.tagName === "VIDEO") { m.muted = false; m.loop = false; m.currentTime = 0; }
  m.play().catch(() => { toast("This file can't play in this browser."); stopSound(); });
  if (m.tagName === "VIDEO") m.onended = () => stopSound();
  markPlaying();
}

function stopSound() {
  const m = playing && mediaFor(playing);
  if (m?.tagName === "VIDEO") { m.muted = true; m.loop = true; m.onended = null; m.play().catch(() => {}); }   // back to the silent loop
  else if (m) { m.pause(); m.currentTime = 0; }
  playing = null;
  markPlaying();
}

// Show which piece is playing (its button turns to ❚❚, a sound card's waveform dances)
function markPlaying() {
  floaters.forEach((f) => {
    const on = f.id === playing;
    f.el.classList.toggle("is-playing", on);
    const b = f.el.querySelector(".play-toggle");
    if (b) { b.textContent = on ? "❚❚" : "▶"; b.setAttribute("aria-label", on ? "Stop" : "Play with sound"); }
  });
}

// The small glass ▶ on a video or sound piece. It's a span, not a button, because the piece itself is a button.
function playButton(item, piece) {
  const b = el("span", "play-toggle", item.id === playing ? "❚❚" : "▶");
  b.setAttribute("role", "button");
  b.setAttribute("aria-label", item.id === playing ? "Stop" : "Play with sound");
  if (item.id === playing) piece.classList.add("is-playing");
  // stop the tank from treating a press on ▶ as grabbing the piece or opening it
  b.addEventListener("pointerdown", (e) => e.stopPropagation());
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    e.preventDefault();
    if (playing === item.id) stopSound(); else startSound(item.id);
  });
  return b;
}

// Show a bubble's or creature's name for a moment
function showLabel(node) {
  node.classList.add("show-label");
  clearTimeout(node.labelTimer);
  node.labelTimer = setTimeout(() => node.classList.remove("show-label"), LABEL_MS);
}

// ── The hint strip: each step ticks off once tried; it fades away when all are done ──
const hint = document.getElementById("tank-hint");
let hintDone = new Set();
try { hintDone = new Set(JSON.parse(localStorage.getItem(HINT_KEY)) || []); } catch { /* fine */ }
function drawHint() {
  hint.querySelectorAll("span").forEach((sp) => sp.classList.toggle("done", hintDone.has(sp.dataset.step)));
  hint.hidden = hintDone.size >= 3;
}
function markHint(step) {
  if (hintDone.has(step)) return;
  hintDone.add(step);
  try { localStorage.setItem(HINT_KEY, JSON.stringify([...hintDone])); } catch { /* fine */ }
  if (hintDone.size >= 3) { drawHint(); hint.hidden = false; hint.classList.add("is-leaving"); setTimeout(() => { hint.hidden = true; }, 1200); }
  else drawHint();
}

// ── Attract mode: after a minute of nobody touching it, the fish gather and "touch the water" appears ──
let lastTouch = performance.now();
let idle = false;
function wake() {
  lastTouch = performance.now();
  if (idle) { idle = false; tank.classList.remove("is-idle"); }
}

// ── Full-screen tank (the browser's real full screen, or a fixed overlay where that isn't allowed) ──
function toggleFullscreen() {
  if (document.fullscreenElement) return document.exitFullscreen();
  if (tank.classList.contains("is-fullscreen")) { tank.classList.remove("is-fullscreen"); return render(); }
  const overlay = () => { if (!document.fullscreenElement) { tank.classList.add("is-fullscreen"); render(); } };
  if (tank.requestFullscreen) {
    tank.requestFullscreen().catch(overlay);
    setTimeout(overlay, 500);   // some embedded browsers neither allow nor refuse: fall back to the overlay
  } else overlay();
}

function local(e) {
  const r = tank.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

function drawSwimmers() {
  const old = new Map(swimmers.map((s) => [s.id, s]));
  swimLayer.innerHTML = "";
  const { w, h } = size();
  const list = swimmingCreatures();
  swimmers = list.map((creature, i) => {
    const look = lookOf(creature, app.byId);
    const button = el("button", "swimmer");
    button.type = "button";
    // every creature has its own depth: near ones are bigger, sharper and quicker; far ones smaller, hazier and slower
    const depth = (hash(creature.id + "depth") % 100) / 100;
    button.style.width = `${Math.round(230 * (1.2 - depth * 0.55))}px`;
    button.style.setProperty("--blur", `${(depth * 1.1).toFixed(2)}px`);
    button.style.setProperty("--dim", (1 - depth * 0.18).toFixed(2));
    button.style.setProperty("--flex", `${(1.4 + (hash(creature.id) % 100) / 80).toFixed(2)}s`);
    button.style.zIndex = String(Math.round(10 - depth * 8));
    button.dataset.species = creature.species;
    button.setAttribute("aria-label", `${creature.name} the ${SPECIES[creature.species].name} (${look.stage}) — open profile`);
    const art = el("div", "art");        // turns to face the way it swims
    const fx = el("div", "fx");          // plays the evolution spin
    // two copies of the creature: in its colours, and plain white (only seen while its colour flows in)
    const colour = el("div", "layer colour"), white = el("div", "layer white");
    colour.innerHTML = drawCreature(creature.species, look, { title: creature.name });   // pictures we drew ourselves
    white.innerHTML = drawCreature(creature.species, whiteLook(look), { title: "" });
    fx.append(colour, white);
    art.append(fx);
    const born = app.byId.get(creature.born);
    const source = el("span", "hatch-source");   // the pattern/colour it came from, seen at the start of the unlock
    if (born) source.append(preview(born, { sample: "Aa" }));
    button.append(source, art, el("span", "name", `${creature.name} · ${look.stage}`));
    let touched = false;
    button.addEventListener("pointerdown", (e) => { touched = e.pointerType === "touch"; });
    button.addEventListener("click", () => {
      // touch: first tap shows its name, second opens the profile
      if (touched && !button.classList.contains("show-label")) return showLabel(button);
      app.openCreature(creature.id);
    });
    swimLayer.append(button);
    const prev = laidOut(old.get(creature.id));
    const swimW = button.offsetWidth || 200;
    const start = prev || { x: Math.max(0, (w * (i + 0.5)) / list.length - swimW / 2), y: h * (0.18 + 0.5 * ((i * 0.37) % 1)), vx: 0, vy: 0, heading: Math.random() * 6.28, facing: 1 };
    const sw = { id: creature.id, el: button, art, w: swimW, speed: 1.3 - depth * 0.7, x: start.x, y: start.y, vx: start.vx, vy: start.vy, heading: start.heading, facing: start.facing,
      locked: !!prev?.locked, waiting: creature.born && seen && !seen.has(creature.born) };
    if (prev?.locked) button.classList.add(...prev.el.classList);   // keep an unlock that's playing
    return sw;
  });
}

// ── The unlock moment: a new creature made from a pattern / colour / texture ──
// 1. the resource appears and dissolves into dots · 2. a plain white creature forms from the dots
// 3. the colour and pattern flow into it from the middle outwards · 4. "New creature unlocked!" · 5. it swims off
function unlock(s) {
  const { w, h } = size();
  const creature = app.creatures.find((c) => c.id === s.id);
  const born = creature && app.byId.get(creature.born);
  s.waiting = false;
  s.locked = true;
  s.x = w / 2 - s.w / 2; s.y = h * 0.3; s.vx = s.vy = 0; s.facing = 1;
  s.el.classList.add("is-unlocking");
  if (creature?.born) { seen.add(creature.born); saveSeen(); }
  // the tank may redraw during the animation, so each step finds the creature's current element by its id
  const cur = () => swimmers.find((x) => x.id === s.id) || s;
  const at = (share, fn) => setTimeout(fn, UNLOCK_MS * share);
  const middle = () => ({ x: cur().x + cur().w / 2, y: cur().y + cur().w * 0.33 });
  at(0.2, () => sparkBurst(middle()));
  at(0.42, () => { cur().el.classList.add("is-infusing"); sparkBurst(middle()); });
  at(0.62, () => banner(creature, born));
  at(1, () => {
    const c = cur();
    c.el.classList.remove("is-unlocking", "is-infusing");
    c.locked = false;
    c.vx = 2; c.vy = -0.5;
  });
}

function banner(creature, born) {
  if (!creature) return;
  const b = el("div", "unlock-banner");
  b.append(el("span", "kicker", "New creature unlocked!"), el("strong", "", SPECIES[creature.species].name),
    el("span", "from", born ? `infused with “${born.title}”` : ""));
  tank.append(b);
  setTimeout(() => b.remove(), 2600);
}

// While another page is shown the tank has no size, so positions worked out then are meaningless:
// only carry a bubble's or creature's position over if it was placed in a visible tank
let tankWasVisible = false;
const laidOut = (prev) => (prev && tankWasVisible ? prev : null);

function render() {
  drawFloaters();
  drawSwimmers();
  tankWasVisible = tank.clientWidth > 0;
}

// ── Click on empty water: a ripple ring and a burst of little bubbles ──
function splash(x, y, big = true) {
  ripples.push({ x, y, r: 0 });
  const ring = el("span", "ripple");
  ring.style.left = `${x}px`; ring.style.top = `${y}px`;
  if (!big) ring.classList.add("small");
  tank.append(ring);
  setTimeout(() => ring.remove(), 1200);
  const count = big ? 10 : 6;
  for (let i = 0; i < count; i++) {
    const b = el("span", "bubble burst");
    const d = 5 + Math.random() * 12;
    b.style.cssText = `left:${x}px;top:${y}px;width:${d}px;height:${d}px;--dx:${(Math.random() - 0.5) * 120}px;--dy:${-60 - Math.random() * 140}px;animation-delay:${Math.random() * 0.15}s`;
    tank.append(b);
    setTimeout(() => b.remove(), 1600);
  }
}

// A trail of tiny bubbles behind a plunging resource
function trail(f) {
  const b = el("span", "bubble burst trail");
  const d = 4 + Math.random() * 7;
  b.style.cssText = `left:${f.x + (Math.random() - 0.5) * bubbleSize * 0.5}px;top:${f.y - bubbleSize * 0.4}px;width:${d}px;height:${d}px;--dx:${(Math.random() - 0.5) * 30}px;--dy:${-30 - Math.random() * 50}px`;
  tank.append(b);
  setTimeout(() => b.remove(), 1600);
}

// The evolution moment in the tank: the creature spins and sparkles
function celebrateIn(s) {
  s.el.classList.remove("is-evolving"); void s.el.offsetWidth; s.el.classList.add("is-evolving");
  for (let i = 0; i < 14; i++) {
    const spark = el("span", "evo-spark");
    const a = (i / 14) * Math.PI * 2, reach = 70 + Math.random() * 60;
    spark.style.setProperty("--dx", `${Math.cos(a) * reach}px`);
    spark.style.setProperty("--dy", `${Math.sin(a) * reach}px`);
    spark.style.animationDelay = `${Math.random() * 0.2}s`;
    s.el.append(spark);
  }
  setTimeout(() => { s.el.classList.remove("is-evolving"); s.el.querySelectorAll(".evo-spark").forEach((n) => n.remove()); }, 2000);
}

// ── Animation: one step of the water physics, every frame ──
function stepFloaters(time, w, h) {
  const r = bubbleSize / 2;
  // keep bubbles apart: each overlapping pair pushes away from each other
  for (let i = 0; i < floaters.length; i++) {
    for (let j = i + 1; j < floaters.length; j++) {
      const a = floaters[i], b = floaters[j];
      const dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy) || 0.01, min = bubbleSize * SPACING;
      if (dist < min) {
        const push = ((min - dist) / min) * 0.6;
        a.vx -= (dx / dist) * push; a.vy -= (dy / dist) * push;
        b.vx += (dx / dist) * push; b.vy += (dy / dist) * push;
      }
    }
  }
  for (const f of floaters) {
    if (f.waiting) { if (w > 0) arrive(f); else continue; }
    if (!f.held) {
      if (f.plunging) {
        f.vx = f.vy = 0;          // hatching: stays in the middle until the fish has formed
      } else if (f.dropping) {
        // falling in: heavy water drag slows it; once slow, it floats with the others
        // entering the water: it keeps falling until it's fully under the surface, then sinks slowly (below)
        f.vy = Math.max(f.vy * 0.97, 2.5);
        if (Math.random() < 0.5) trail(f);
        if (f.y > 0 && !f.splashed) { f.splashed = true; splash(f.x, 6, false); }
        if (f.y > f.hh + 10) { f.dropping = false; f.splashed = false; f.el.classList.remove("is-plunging"); showLabel(f.el); }
      } else {
        // little fish swim around on their own (a slowly wandering heading); objects just drift
        if (f.kind === "fish") {
          f.heading += (Math.random() - 0.5) * 0.12;
          f.vx += Math.cos(f.heading) * LITTLE_SWIM;
          f.vy += Math.sin(f.heading) * LITTLE_SWIM * 0.5;
        }
        if (f.kind === "object") {
          // objects sink slowly to the sea floor, drifting a little sideways with the current as they go
          if (!f.resting) {
            f.vy += SINK;
            f.vx += Math.sin(f.y * 0.01 + f.phase) * CURRENT * 0.8;
          }
          f.vx += (f.hx - f.x) * HOME_PULL * 0.6;                       // spread out along the floor
        } else {
          // the slow swirling current (a "flow field": the push depends on where you are and the time)
          f.vx += Math.sin(f.y * 0.006 + time * 0.00035 + f.phase) * CURRENT;
          f.vy += Math.cos(f.x * 0.005 + time * 0.0003) * CURRENT * 0.6;
          f.vy += Math.sin(time / 1500 + f.phase) * BUOYANCY;          // bobbing
          f.vx += (f.hx - f.x) * HOME_PULL; f.vy += (f.hy - f.y) * HOME_PULL;   // drift home
        }
        // the cursor's wake: nearby water moves with the cursor
        const dx = f.x - mouse.x, dy = f.y - mouse.y, dist = Math.hypot(dx, dy);
        if (dist < WAKE_RADIUS) {
          const falloff = 1 - dist / WAKE_RADIUS;
          f.vx += mouse.vx * WAKE * falloff + (dx / (dist || 1)) * 0.25 * falloff;
          f.vy += mouse.vy * WAKE * falloff + (dy / (dist || 1)) * 0.25 * falloff;
        }
        // ripples push outwards as their ring passes
        for (const rp of ripples) {
          const rx = f.x - rp.x, ry = f.y - rp.y, d = Math.hypot(rx, ry) || 1;
          if (Math.abs(d - rp.r) < 40) { const k = RIPPLE_PUSH * (1 - rp.r / 500); f.vx += (rx / d) * k; f.vy += (ry / d) * k; }
        }
        f.vx *= WATER_DRAG; f.vy *= WATER_DRAG;
        // soft walls: bounce gently off the glass
        if (f.x < r) f.vx += (r - f.x) * 0.02;
        if (f.x > w - r) f.vx -= (f.x - (w - r)) * 0.02;
        if (f.y < r) f.vy += (r - f.y) * 0.02;
        if (f.kind !== "object" && f.y > h - r - 20) f.vy -= (f.y - (h - r - 20)) * 0.02;
      }
      f.x += f.vx; f.y += f.vy;
      // objects land on the sand: a small bounce, then they lie still (until you pick them up or the water pushes them)
      if (f.kind === "object" && !f.dropping) {
        const floor = h - f.hh - 10 - (hash(f.id + "floor") % 26);   // a little deeper or shallower each, so they don't line up
        if (f.y >= floor) {
          f.y = floor;
          f.vy = f.vy > 0.8 ? -f.vy * 0.25 : 0;
          f.vx *= 0.88;                                                 // sand friction
          f.resting = Math.abs(f.vy) < 0.01;
        } else if (f.y < floor - 4) f.resting = false;
      }
    }
    // look: tilt with sideways motion, squish along the direction it moves
    // look: face the way it swims (turning smoothly), tilt nose up/down, stretch a little when thrown fast
    const speed = Math.min(Math.hypot(f.vx, f.vy), 20);
    if (Math.abs(f.vx) > 0.05) f.facing += ((f.vx >= 0 ? 1 : -1) - f.facing) * 0.1;
    const flip = Math.sign(f.facing || 1) * Math.max(0.12, Math.abs(f.facing));
    f.tilt += (Math.max(-20, Math.min(20, Math.atan2(f.vy, Math.abs(f.vx) + 0.4) * 57.3)) - f.tilt) * 0.1;
    const k = Math.min(speed * SQUISH, 0.2);
    f.el.style.transform = `translate(${(f.x - f.hw).toFixed(1)}px, ${(f.y - f.hh).toFixed(1)}px)`;
    if (f.kind === "object") {
      // objects tumble slowly with the water and when thrown, and squish a little when fast
      f.rot += f.vx * 0.5;
      if (f.resting) {
        f.rot = ((f.rot + 180) % 360 + 360) % 360 - 180;                 // keep the angle between -180° and 180°
        f.rot += (((hash(f.id) % 24) - 12) - f.rot) * 0.05;
      }   // settles at its own slight angle on the sand
      const wobble = f.resting ? 0 : Math.sin(time / 2400 + f.phase) * 6;
      f.body.style.transform = `rotate(${(f.rot + wobble).toFixed(1)}deg) scale(${(1 + k * 0.5).toFixed(3)}, ${(1 - k * 0.4).toFixed(3)})`;
      continue;
    }
    f.body.style.transform = `scaleX(${flip.toFixed(3)}) rotate(${(f.tilt * Math.sign(flip)).toFixed(1)}deg) scale(${(1 + k).toFixed(3)}, ${(1 - k * 0.6).toFixed(3)})`;
  }
}

function stepSwimmers(w, h) {
  const mouseSpeed = Math.hypot(mouse.vx, mouse.vy);
  for (const s of swimmers) {
    if (celebrate.has(s.id)) { celebrate.delete(s.id); celebrateIn(s); }
    if (s.waiting && w > 0) unlock(s);
    if (s.locked) {   // unlocking: hold still in the middle of the tank
      s.el.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px)`;
      s.art.style.transform = "none";
      continue;
    }
    const cx = s.x + s.w / 2, cy = s.y + s.w * 0.33;
    // wander: the heading drifts a little each frame, like a fish idly exploring
    s.heading += (Math.random() - 0.5) * 0.09;
    // turn back towards the middle near the glass
    const margin = 40;
    if (s.x < margin) s.heading = lerpAngle(s.heading, 0, 0.05);
    if (s.x > w - s.w - margin) s.heading = lerpAngle(s.heading, Math.PI, 0.05);
    if (s.y < 10) s.heading = lerpAngle(s.heading, Math.PI / 2, 0.05);
    if (s.y > h * 0.65) s.heading = lerpAngle(s.heading, -Math.PI / 2, 0.05);
    let speed = SWIM_SPEED * (s.speed || 1);
    const dx = mouse.x - cx, dy = mouse.y - cy, dist = Math.hypot(dx, dy);
    const held = floaters.find((f) => f.held && f.held.moved > 6);
    if (held) {                                              // someone is carrying food: come closer, slowly
      const hd = Math.hypot(held.x - cx, held.y - cy);
      if (hd < 320) { s.heading = lerpAngle(s.heading, Math.atan2(held.y - cy, held.x - cx), 0.05); speed = hd < 90 ? SWIM_SPEED * 0.2 : SWIM_SPEED; }
    } else if (idle) {                                       // attract mode: gather around the middle
      const mx = w / 2 - cx, my = h * 0.42 - cy;
      if (Math.hypot(mx, my) > 120) s.heading = lerpAngle(s.heading, Math.atan2(my, mx), 0.03);
    } else if (dist < SCARE_RADIUS && mouseSpeed > 9) {            // a fast cursor: dart away
      s.heading = lerpAngle(s.heading, Math.atan2(-dy, -dx), 0.3);
      speed = SWIM_SPEED * 4;
    } else if (dist < CURIOUS_RADIUS && mouse.still > 30 && dist > 110) {   // a still cursor: come and look
      s.heading = lerpAngle(s.heading, Math.atan2(dy, dx), 0.04);
    } else if (dist <= 110 && mouse.still > 30) speed = SWIM_SPEED * 0.25;  // hover in front of it
    // steer the velocity smoothly towards the heading (water makes turns gradual)
    const tx = Math.cos(s.heading) * speed, ty = Math.sin(s.heading) * speed * 0.55;
    s.vx += (tx - s.vx) * 0.04; s.vy += (ty - s.vy) * 0.04;
    s.x += s.vx; s.y += s.vy;
    // turn around smoothly (squash through the middle) and tilt nose up/down
    s.facing += ((s.vx >= 0 ? 1 : -1) - s.facing) * 0.08;
    const flip = Math.sign(s.facing || 1) * Math.max(0.12, Math.abs(s.facing));
    const tilt = Math.max(-18, Math.min(18, Math.atan2(s.vy, Math.abs(s.vx) + 0.3) * 57.3));
    s.el.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px)`;
    s.art.style.transform = `scaleX(${flip.toFixed(3)}) rotate(${(tilt * Math.sign(flip)).toFixed(1)}deg)`;
  }
}

const lerpAngle = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

function step(time) {
  if (!page.hidden) {
    const { w, h } = size();
    if (!idle && performance.now() - lastTouch > IDLE_MS) { idle = true; tank.classList.add("is-idle"); }
    stepFloaters(time, w, h);
    stepDistance(time, w, h);
    stepSwimmers(w, h);
    ripples.forEach((rp) => { rp.r += RIPPLE_SPEED; });
    ripples = ripples.filter((rp) => rp.r < 500);
    mouse.vx *= 0.85; mouse.vy *= 0.85; mouse.still++;   // the wake fades when the cursor stops
  }
  requestAnimationFrame(step);
}

export function setupAquarium() {
  makeBubbles();
  makeDistance();
  tank.style.setProperty("--tank-h", `${tank.clientHeight}px`);
  tank.addEventListener("pointermove", (e) => {
    const p = local(e);
    if (mouse.x > -9000) { mouse.vx = mouse.vx * 0.5 + (p.x - mouse.x) * 0.5; mouse.vy = mouse.vy * 0.5 + (p.y - mouse.y) * 0.5; }
    mouse.x = p.x; mouse.y = p.y; mouse.still = 0;
  });
  tank.addEventListener("pointerleave", () => { mouse.x = mouse.y = -9999; mouse.vx = mouse.vy = 0; });
  // click on the water itself (not a bubble or creature) → ripple
  tank.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".floater, .swimmer, a, button")) return;
    const p = local(e);
    splash(p.x, p.y);
    markHint("tap");
  });
  ["pointermove", "pointerdown", "keydown", "wheel"].forEach((type) => window.addEventListener(type, wake, { passive: true }));
  document.getElementById("tank-full").addEventListener("click", toggleFullscreen);
  document.getElementById("tank-board").addEventListener("change", (e) => showBoardInTank(e.target.value));
  window.addEventListener("tank-board", (e) => showBoardInTank(e.detail.id));   // "Show in aquarium" on a board
  document.addEventListener("fullscreenchange", () => requestAnimationFrame(render));
  window.addEventListener("keydown", (e) => { if (e.key === "Escape" && tank.classList.contains("is-fullscreen")) toggleFullscreen(); });
  drawHint();
  tank.addEventListener("scroll", () => { tank.scrollLeft = tank.scrollTop = 0; });   // older browsers without "clip"
  window.addEventListener("creature-evolved", (e) => celebrate.add(e.detail.id));
  window.addEventListener("resize", () => { tank.style.setProperty("--tank-h", `${tank.clientHeight}px`); render(); });
  // the tank has no size while another page is shown, so lay it out again when it comes back
  window.addEventListener("hashchange", () => {
    if (location.hash === "#aquarium") requestAnimationFrame(render);
    else if (playing) stopSound();   // leaving the tank: no sound keeps playing in the background
  });
  onChange(render);
  render();
  requestAnimationFrame(step);
}

export const refreshAquarium = render;
