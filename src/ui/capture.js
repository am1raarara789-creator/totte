// Quick capture: add a resource from ANY page without leaving it.
//   · the "+ Add" button in the top bar opens it
//   · pasting an image (⌘V / Ctrl+V) anywhere outside a text field opens it with that image
//   · it also takes a web address (an image link becomes the image; any other page a reference)
// "Save" keeps it with a guessed name and category; "More options" continues in the full Fetch form.
import { app, el, toast } from "../app.js";
import { saveResource, CATEGORIES, CATEGORY_LABELS } from "../store.js";
import { extractColors } from "../colors.js";
import { cutout } from "../cutout.js";
import { hatches } from "../creatures.js";
import { likelyCategory, nameFromFile, useFile } from "../views/fetch.js";

const dialog = document.getElementById("capture-dialog");
const IMAGE_LINK = /\.(jpe?g|png|gif|webp|avif|svg)(\?|#|$)/i;
let file = null;
let pictureUrl = null;

const looksLikeImage = (f) => f && (f.type.startsWith("image/") || /\.(jpe?g|png|gif|webp|heic|heif|avif|bmp)$/i.test(f.name || ""));

function build() {
  dialog.innerHTML = "";
  const close = el("button", "icon-button sheet-close", "×");
  close.type = "button";
  close.setAttribute("aria-label", "Close");
  close.addEventListener("click", () => dialog.close());

  const form = el("form", "sheet-body");
  form.autocomplete = "off";
  form.innerHTML = `
    <h2 style="margin-bottom:16px">Add to your collection</h2>
    <div class="capture-grid">
      <label class="drop" id="cap-drop" tabindex="0">
        <input type="file" accept="image/*" class="visually-hidden" id="cap-file">
        <img id="cap-preview" alt="" hidden>
        <span class="drop-text" id="cap-text"><strong>Choose or drop</strong>or paste an image</span>
      </label>
      <div>
        <div class="field"><label for="cap-url">…or a web address</label><input id="cap-url" type="url" placeholder="https://…"></div>
        <div class="field"><label for="cap-title">Name</label><input id="cap-title" placeholder="Guessed for you"></div>
        <div class="field"><label for="cap-category">Category</label><select id="cap-category"></select></div>
        <label class="check"><input type="checkbox" id="cap-tank" checked> Put it in my aquarium</label>
      </div>
    </div>
    <p class="form-error" id="cap-error" role="alert"></p>
    <div class="form-actions">
      <button class="button quiet" type="button" id="cap-more">More options</button>
      <button class="button primary" type="submit">Save</button>
    </div>`;   // fixed markup only; everything you type is set with .value, never as HTML
  dialog.append(close, form);
  const $ = (id) => form.querySelector(`#${id}`);
  const select = $("cap-category");
  select.append(new Option("Guess for me", ""));
  CATEGORIES.forEach((c) => select.append(new Option(CATEGORY_LABELS[c], c)));

  $("cap-file").addEventListener("change", () => { take($("cap-file").files[0]); $("cap-file").value = ""; });
  const drop = $("cap-drop");
  drop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("cap-file").click(); } });
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("is-over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("is-over"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); e.stopPropagation(); drop.classList.remove("is-over"); take(e.dataTransfer.files[0]); });
  $("cap-url").addEventListener("change", () => {
    const url = $("cap-url").value.trim();
    if (IMAGE_LINK.test(url)) { file = null; show(url); }
  });
  $("cap-more").addEventListener("click", () => {
    const f = file;
    dialog.close();
    location.hash = "fetch";
    if (f) setTimeout(() => useFile(f), 50);   // continue in the full form with the same picture
  });
  form.addEventListener("submit", save);
}

function show(url) {
  pictureUrl = url;
  const img = dialog.querySelector("#cap-preview");
  img.src = url;
  img.hidden = false;
  dialog.querySelector("#cap-text").hidden = true;
  dialog.querySelector("#cap-error").textContent = "";
}

function take(f) {
  if (!looksLikeImage(f)) { dialog.querySelector("#cap-error").textContent = "That isn't an image file."; return; }
  file = f;
  dialog.querySelector("#cap-url").value = "";
  show(URL.createObjectURL(f));
  const title = dialog.querySelector("#cap-title");
  if (!title.value) title.value = nameFromFile(f.name || "Pasted image");
}

async function save(event) {
  event.preventDefault();
  const $ = (id) => dialog.querySelector(`#${id}`);
  const url = $("cap-url").value.trim();
  if (!file && !url) return void ($("cap-error").textContent = "Choose an image, or paste a web address.");
  if (url && !/^https?:\/\//.test(url)) return void ($("cap-error").textContent = "Web addresses start with https://");
  const isPicture = !!file || IMAGE_LINK.test(url);
  const name = $("cap-title").value.trim() || (file ? nameFromFile(file.name || "Pasted image") : new URL(url).hostname.replace(/^www\./, ""));
  const category = $("cap-category").value || (isPicture ? await likelyCategory(file?.name || url, pictureUrl) : "references");
  const item = { title: name, category, origin: file ? "capture" : "link", in_aquarium: isPicture && $("cap-tank").checked,
    source_url: url || null, image_url: !file && isPicture ? url : null, image: file || null, tags: [] };
  if (isPicture) item.colors = await extractColors(pictureUrl);
  // objects are kept without their plain background, as in the Fetch form
  if (file && !hatches(item)) {
    const cut = await cutout(pictureUrl);
    if (cut !== pictureUrl) item.image = await (await fetch(cut)).blob();
  } else if (!file && isPicture && !hatches(item)) item.cutout = true;
  const saved = await saveResource(item);
  dialog.close();
  toast(`Saved “${saved.title}”${saved.in_aquarium ? " · it's in your aquarium" : ""}`, 4000, { label: "Open", run: () => app.openResource(saved.id) });
}

export function openCapture(withFile = null) {
  file = null;
  pictureUrl = null;
  build();
  dialog.showModal();
  if (withFile) take(withFile);
}

export function setupCapture() {
  document.getElementById("capture-open").addEventListener("click", () => openCapture());
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
  // Paste an image anywhere (except into a text field, and except on Fetch, which has its own paste)
  document.addEventListener("paste", (e) => {
    if (e.target.closest?.("input, textarea, [contenteditable]")) return;
    if (!document.getElementById("page-fetch").hidden) return;
    const pasted = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith("image/"));
    if (!pasted) return;
    e.preventDefault();
    if (dialog.open) take(pasted.getAsFile()); else openCapture(pasted.getAsFile());
  });
}
