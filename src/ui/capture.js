// Quick capture: add a resource from ANY page without leaving it.
//   · the "+ Add" button in the top bar opens it
//   · pasting an image (⌘V / Ctrl+V) anywhere outside a text field opens it with that image
//   · it also takes a web address (an image link becomes the image; any other page a reference)
// "Save" keeps it with a guessed name and category; "More options" continues in the full Fetch form.
import { app, el, toast } from "../app.js";
import { saveResource, CATEGORIES, CATEGORY_LABELS, fileKind, fileProblem, CATEGORY_FOR_KIND, ACCEPT_FILES } from "../store.js";
import { extractColors } from "../colors.js";
import { cutout } from "../cutout.js";
import { hatches } from "../creatures.js";
import { preview, firstFrame } from "./preview.js";
import { likelyCategory, nameFromFile, useFile } from "../views/fetch.js";

const dialog = document.getElementById("capture-dialog");
const IMAGE_LINK = /\.(jpe?g|png|gif|webp|avif|svg)(\?|#|$)/i;
let file = null;
let pictureUrl = null;
let kind = null;      // the chosen file is an "image", "font", "audio" or "video"
let poster = null;    // a video's first frame, used as its picture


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
        <input type="file" accept="${ACCEPT_FILES}" class="visually-hidden" id="cap-file">
        <img id="cap-preview" alt="" hidden>
        <span class="drop-text" id="cap-text"><strong>Choose or drop</strong>an image, font, sound or video</span>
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

async function take(f) {
  const problem = fileProblem(f);
  if (problem) { dialog.querySelector("#cap-error").textContent = problem; return; }
  file = f;
  kind = fileKind(f);
  poster = null;
  dialog.querySelector("#cap-url").value = "";
  dialog.querySelector(".drop-media")?.remove();
  if (kind === "image") show(URL.createObjectURL(f));
  else if (kind === "video") {
    poster = await firstFrame(URL.createObjectURL(f));   // its first frame stands in as its picture
    if (poster && file === f) show(URL.createObjectURL(poster));
  } else {
    // a font sample or a sound card in the drop box
    const sample = preview({ id: "capture", title: f.name || "", category: CATEGORY_FOR_KIND[kind], media: f, media_kind: kind }, { sample: "Aa Bb" });
    sample.classList.add("drop-media");
    dialog.querySelector("#cap-drop").append(sample);
    dialog.querySelector("#cap-preview").hidden = true;
    dialog.querySelector("#cap-text").hidden = true;
    dialog.querySelector("#cap-error").textContent = "";
    pictureUrl = null;
  }
  const title = dialog.querySelector("#cap-title");
  if (!title.value) title.value = nameFromFile(f.name || "Pasted image");
}

async function save(event) {
  event.preventDefault();
  const $ = (id) => dialog.querySelector(`#${id}`);
  const url = $("cap-url").value.trim();
  if (!file && !url) return void ($("cap-error").textContent = "Choose a file, or paste a web address.");
  if (url && !/^https?:\/\//.test(url)) return void ($("cap-error").textContent = "Web addresses start with https://");
  const media = file && kind !== "image";               // a font, sound or video file
  const isPicture = (!!file && !media) || (!file && IMAGE_LINK.test(url));
  const name = $("cap-title").value.trim() || (file ? nameFromFile(file.name || "Pasted image") : new URL(url).hostname.replace(/^www\./, ""));
  const category = $("cap-category").value || (media ? CATEGORY_FOR_KIND[kind] : isPicture ? await likelyCategory(file?.name || url, pictureUrl) : "references");
  const item = { title: name, category, origin: file ? "capture" : "link", in_aquarium: isPicture && $("cap-tank").checked,
    source_url: url || null, image_url: !file && isPicture ? url : null, image: file || null, tags: [] };
  if (media) Object.assign(item, { media: file, media_kind: kind, file_name: file.name || null, image: poster, in_aquarium: $("cap-tank").checked });
  if (isPicture || poster) item.colors = await extractColors(pictureUrl);
  // objects are kept without their plain background, as in the Fetch form
  if (file && !media && !hatches(item)) {
    const cut = await cutout(pictureUrl);
    if (cut !== pictureUrl) item.image = await (await fetch(cut)).blob();
  } else if (!file && isPicture && !hatches(item)) item.cutout = true;
  const saved = await saveResource(item);
  dialog.close();
  toast(`Saved “${saved.title}”${saved.in_aquarium ? " · it's in your aquarium" : ""}`, 4000, { label: "Open", run: () => app.openResource(saved.id) });
}

export function openCapture(withFile = null) {
  file = null;
  kind = null;
  poster = null;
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
