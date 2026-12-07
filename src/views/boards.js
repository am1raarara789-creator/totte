// Boards: moodboards made from your collection.
//   #boards      → every board, as a small mosaic
//   #boards/<id> → one board: drag pieces to arrange them, drag the corner to resize, × to take one off
// Positions are saved as shares of the canvas (0–1), so a board looks the same on a laptop and on the iPad.
import { app, onChange, el, toast, markUsed, reload } from "../app.js";
import { saveRecord, deleteRecord } from "../store.js";
import { preview } from "../ui/preview.js";
import { ask } from "../ui/ask.js";

// ── Values to tweak ──
const NEW_WIDTH = 0.16;      // width of a newly added piece (share of the canvas width)
const MIN_WIDTH = 0.06;      // smallest a piece can be resized to
const MAX_WIDTH = 0.6;       // largest
const TIDY_COLUMNS = 5;      // "Tidy up" lays pieces out in this many columns

const $ = (id) => document.getElementById(id);
const canvas = $("board-canvas");
let openId = null;           // the board being shown, if any
const ratios = new Map();    // resource id → picture width / height

const boardById = (id) => app.boards.find((b) => b.id === id);
const save = (board) => saveRecord("boards", board);

// ── The list of boards ──
function drawIndex() {
  const list = $("board-list");
  list.innerHTML = "";
  if (!app.boards.length) {
    const empty = el("div", "empty");
    empty.style.gridColumn = "1 / -1";
    empty.append(el("h3", "", "No boards yet"), el("p", "", "A board is a moodboard: pick resources from your collection and arrange them freely. Make one for a project, a feeling, or a colour."));
    const b = el("button", "button primary", "New board");
    b.type = "button";
    b.addEventListener("click", newBoard);
    empty.append(b);
    list.append(empty);
    return;
  }
  app.boards.forEach((board) => {
    const card = el("button", "board-card");
    card.type = "button";
    const mosaic = el("div", "mosaic");
    board.items.slice(0, 6).forEach((x) => { const item = app.byId.get(x.id); if (item) mosaic.append(preview(item, { sample: "Aa" })); });
    const info = el("div", "info");
    info.append(el("h3", "", board.name), el("span", "meta", `${board.items.length} piece${board.items.length === 1 ? "" : "s"} · edited ${new Date(board.updated).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`));
    card.append(mosaic, info);
    card.addEventListener("click", () => { location.hash = `boards/${board.id}`; });
    list.append(card);
  });
}

async function newBoard() {
  const name = await ask({ title: "New board", label: "Name", placeholder: "e.g. Summer festival poster" });
  if (!name) return;
  const board = await saveRecord("boards", { name, items: [] });
  await reload();
  location.hash = `boards/${board.id}`;
}

// ── One board ──
function drawBoard() {
  const board = boardById(openId);
  if (!board) { location.hash = "boards"; return; }
  if (document.activeElement !== $("board-name")) $("board-name").value = board.name;
  canvas.innerHTML = "";
  if (!board.items.length) {
    const hint = el("div", "empty");
    hint.style.cssText = "position:absolute;inset:24px;border:0";
    hint.append(el("h3", "", "An empty board"), el("p", "", "Add resources from your collection, then drag them into place."));
    const b = el("button", "button primary", "Add resources");
    b.type = "button";
    b.addEventListener("click", pickResources);
    hint.append(b);
    canvas.append(hint);
  }
  board.items.forEach((piece, index) => {
    const item = app.byId.get(piece.id);
    if (!item) return;
    const node = el("div", "board-item");
    node.tabIndex = 0;
    node.setAttribute("aria-label", `${item.title}: drag to move, Enter to open`);
    node.style.left = `${piece.x * 100}%`;
    node.style.top = `${piece.y * 100}%`;
    node.style.width = `${piece.w * 100}%`;
    node.style.zIndex = index + 1;
    const frame = el("div", "frame");
    const pic = preview(item, { sample: item.title.length < 12 ? item.title : "Aa" });
    pic.style.setProperty("--ratio", ratios.get(item.id) || 1);
    const img = pic.querySelector("img");
    if (img) img.addEventListener("load", () => { const r = img.naturalWidth / img.naturalHeight; if (r) { ratios.set(item.id, r); pic.style.setProperty("--ratio", r); } });
    frame.append(pic);
    const remove = el("button", "remove", "×");
    remove.type = "button";
    remove.setAttribute("aria-label", `Take ${item.title} off the board`);
    remove.addEventListener("pointerdown", (e) => e.stopPropagation());
    remove.addEventListener("click", () => save({ ...board, items: board.items.filter((x) => x !== piece) }));
    const resize = el("span", "resize");
    node.append(frame, remove, resize);
    node.addEventListener("keydown", (e) => { if (e.key === "Enter") app.openResource(item.id); });
    dragPiece(node, resize, board, piece, item);
    canvas.append(node);
  });
}

// Drag to move; drag the corner to resize; a click without moving opens the resource
function dragPiece(node, handle, board, piece, item) {
  node.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    node.setPointerCapture(e.pointerId);
    const box = canvas.getBoundingClientRect();
    const resizing = e.target === handle;
    const start = { x: e.clientX, y: e.clientY, px: piece.x, py: piece.y, pw: piece.w };
    let moved = false;
    node.classList.add("is-dragging");
    node.style.zIndex = 999;
    const move = (ev) => {
      const dx = (ev.clientX - start.x) / box.width, dy = (ev.clientY - start.y) / box.height;
      if (Math.abs(ev.clientX - start.x) + Math.abs(ev.clientY - start.y) > 4) moved = true;
      if (resizing) {
        piece.w = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, start.pw + dx));
        node.style.width = `${piece.w * 100}%`;
      } else {
        piece.x = Math.min(0.98, Math.max(-0.05, start.px + dx));
        piece.y = Math.min(0.95, Math.max(-0.05, start.py + dy));
        node.style.left = `${piece.x * 100}%`;
        node.style.top = `${piece.y * 100}%`;
      }
    };
    const up = () => {
      node.removeEventListener("pointermove", move);
      node.removeEventListener("pointerup", up);
      node.removeEventListener("pointercancel", up);
      node.classList.remove("is-dragging");
      if (!moved) { app.openResource(item.id); drawBoard(); return; }
      // the piece you moved goes on top
      save({ ...board, items: [...board.items.filter((x) => x !== piece), piece] });
    };
    node.addEventListener("pointermove", move);
    node.addEventListener("pointerup", up);
    node.addEventListener("pointercancel", up);
  });
}

// Choose several resources from the collection to add
function pickResources() {
  const board = boardById(openId);
  const dialog = $("picker-dialog");
  dialog.innerHTML = "";
  const head = el("div", "sheet-head");
  head.append(el("h2", "", `Add to “${board.name}”`));
  const done = el("button", "button primary small", "Add");
  done.type = "button";
  done.style.marginLeft = "auto";
  head.append(done);
  const have = new Set(board.items.map((x) => x.id));
  const grid = el("div", "picker-grid");
  const picked = new Set();
  const choices = app.items.filter((i) => !have.has(i.id));
  if (!choices.length) grid.append(el("p", "meta", "Everything in your collection is already on this board."));
  choices.forEach((item) => {
    const b = el("button");
    b.type = "button";
    b.append(preview(item, { sample: "Aa" }), el("span", "", item.title));
    b.addEventListener("click", () => {
      picked.has(item.id) ? picked.delete(item.id) : picked.add(item.id);
      b.classList.toggle("is-picked", picked.has(item.id));
      done.textContent = picked.size ? `Add ${picked.size}` : "Add";
    });
    grid.append(b);
  });
  done.addEventListener("click", async () => {
    dialog.close();
    if (!picked.size) return;
    const k = board.items.length;
    const extra = [...picked].map((id, n) => ({ id, x: 0.04 + ((k + n) % TIDY_COLUMNS) * 0.19, y: 0.05 + (Math.floor((k + n) / TIDY_COLUMNS) % 3) * 0.3, w: NEW_WIDTH }));
    [...picked].forEach((id) => { const item = app.byId.get(id); if (item) markUsed(item); });
    await save({ ...board, items: [...board.items, ...extra] });
    toast(`Added ${picked.size} to “${board.name}”`);
  });
  dialog.append(head, grid);
  dialog.showModal();
}

// Lay every piece out in neat columns
function tidy() {
  const board = boardById(openId);
  const items = board.items.map((piece, n) => ({ ...piece, x: 0.03 + (n % TIDY_COLUMNS) * 0.195, y: 0.04 + Math.floor(n / TIDY_COLUMNS) * 0.31, w: 0.17 }));
  save({ ...board, items });
}

// ── Showing the right thing for the address ──
export function showBoards(id) {
  openId = id && boardById(id) ? id : null;
  if (id && !openId && app.boards.length) toast("That board doesn't exist any more.");
  $("boards-index").hidden = !!openId;
  $("board-view").hidden = !openId;
  if (openId) drawBoard(); else drawIndex();
}

export function setupBoards() {
  $("board-new").addEventListener("click", newBoard);
  $("board-back").addEventListener("click", () => { location.hash = "boards"; });
  $("board-add").addEventListener("click", pickResources);
  // jump to the tank showing only this board (aquarium.js listens for "tank-board")
  $("board-tank").addEventListener("click", () => {
    window.dispatchEvent(new CustomEvent("tank-board", { detail: { id: openId } }));
    location.hash = "aquarium";
  });
  $("board-arrange").addEventListener("click", tidy);
  $("board-name").addEventListener("change", () => {
    const board = boardById(openId);
    const name = $("board-name").value.trim();
    if (board && name) save({ ...board, name });
  });
  $("board-delete").addEventListener("click", async () => {
    const board = boardById(openId);
    const yes = await ask({ title: `Delete “${board.name}”?`, text: "The board goes; the resources on it stay in your collection.", confirm: "Delete board", danger: true });
    if (!yes) return;
    await deleteRecord("boards", board.id);
    location.hash = "boards";
    toast(`Deleted “${board.name}”`);
  });
  $("picker-dialog").addEventListener("click", (e) => { if (e.target === $("picker-dialog")) $("picker-dialog").close(); });
  onChange(() => { if (!$("page-boards").hidden) showBoards(openId); });
}
