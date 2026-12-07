// Fetch: add a resource — upload / drop / paste an image or give an image URL, name it, pick a category,
// add tags, the original source and notes. The same form is reused for EDITING an existing resource.
// Below/next to it: "Discover free resources", which searches real libraries live (src/resources/)
// and adds a find to your collection with its original link and licence.
import { app, toast, el, reload } from "../app.js";
import { flyToAquarium } from "../ui/fly.js";
import { saveResource, CATEGORIES, CATEGORY_LABELS, fromSearchResult, imageOf, fileKind, fileProblem, CATEGORY_FOR_KIND, ACCEPT_FILES } from "../store.js";
import { extractColors } from "../colors.js";
import { preview, firstFrame } from "../ui/preview.js";
import { searchMood } from "../resources/search.js";
import { cutout } from "../cutout.js";
import { hatches } from "../creatures.js";

// ── Values to tweak ──
const QUICK_MOODS = ["nostalgic japanese summer festival", "two-colour riso", "cozy autumn botanical", "swiss editorial grid", "pastel dreamy"];
const DISCOVER_KINDS = ["stickers", "illustrations", "typography", "palettes", "textures", "shapes", "icons"];  // order of results
const DISCOVER_LIMIT = 60;

const form = document.getElementById("fetch-form");
const $ = (id) => document.getElementById(id);
const drop = $("drop"), fileInput = $("file-input"), dropPreview = $("drop-preview"), dropText = $("drop-text");
let file = null;          // the uploaded file (a Blob), if any
let kind = null;          // what that file is: "image", "font", "audio" or "video"
let poster = null;        // a video's first frame (a picture), shown wherever the video can't play
let editing = null;       // the resource being edited, if any
let categoryTouched = false;   // once you pick a category yourself, we stop guessing

// ── Guessing the category, so you don't have to ──
// 1. words in the file name; 2. otherwise the picture itself: see-through background → a graphic, big photo → photography
const CATEGORY_WORDS = [
  ["typography", /font|typeface|letter|alphabet|typo/],
  ["colors", /palette|swatch|colou?rs?\b/],
  ["patterns", /pattern|seamless|repeat/],
  ["textures", /texture|paper|grain|noise|fabric|concrete|wood|grunge/],
  ["shapes", /shape|icon|circle|star|arrow|blob|geometric/],
  ["illustrations", /illustration|drawing|sketch|doodle|painting|watercolou?r/],
  ["photography", /photo|^img[_ -]|^dsc|^pxl|camera/],
  ["graphics", /sticker|clip ?art|graphic|element|ornament/],
];

export function pictureKind(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = c.height = 24;
        const ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0, 24, 24);
        const alpha = ctx.getImageData(0, 0, 24, 24).data.filter((_, i) => i % 4 === 3);
        if (alpha.some((a) => a < 200)) return resolve("graphics");      // has a see-through background: a sticker or element
      } catch { /* a picture from another site we may not read: fall through */ }
      resolve(img.naturalWidth >= 900 && img.naturalHeight >= 600 ? "photography" : "graphics");
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

// The category a file most likely belongs to (used by quick capture too)
export async function likelyCategory(name, url) {
  const byName = CATEGORY_WORDS.find(([, re]) => re.test(name.toLowerCase()));
  return byName ? byName[0] : (await pictureKind(url)) || "graphics";
}

async function guessCategory(name, url) {
  if (categoryTouched || editing) return;
  const words = name.toLowerCase();
  const byName = CATEGORY_WORDS.find(([, re]) => re.test(words));
  const guess = byName ? byName[0] : await pictureKind(url);
  if (!guess || categoryTouched) return;
  $("res-category").value = guess;
  $("category-guess").textContent = "· guessed";
  toggleFontField();
}

// A friendlier name from a file name: "sakura_sticker-2.png" → "Sakura sticker 2", "IMG_2041.jpg" → "Photo 2041"
export function nameFromFile(fileName) {
  let name = fileName.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").replace(/\s*\(\d+\)$/, "").replace(/\s+/g, " ").trim();
  name = name.replace(/^(img|dsc|pxl|dscn|image)\s*/i, "Photo ");
  return name ? name[0].toUpperCase() + name.slice(1) : "Untitled";
}

// ── The file: upload, drop, paste or URL (a picture, a font, a sound or a video) ──
export async function useFile(f) {
  const problem = fileProblem(f);
  if (problem) { $("form-error").textContent = problem; return; }
  clearImage();
  file = f;
  kind = fileKind(f);
  $("image-url").value = "";
  if (!$("res-title").value) $("res-title").value = nameFromFile(f.name || "");
  const url = URL.createObjectURL(f);
  if (kind === "image") { showImage(url); guessCategory(f.name || "", url); return; }
  // a font, sound or video: its category is clear from the file
  if (!categoryTouched && !editing) {
    $("res-category").value = CATEGORY_FOR_KIND[kind];
    $("category-guess").textContent = "· from the file";
    toggleFontField();
  }
  $("form-error").textContent = "";
  dropText.hidden = true;
  if (kind === "video") {
    poster = await firstFrame(url);                  // its first frame stands in for it as a picture
    if (poster && file === f) showImage(URL.createObjectURL(poster));
    return;
  }
  // a font sample or a sound card, drawn the same way as everywhere else on the site
  const sample = preview({ id: "upload", title: $("res-title").value, category: CATEGORY_FOR_KIND[kind], media: f, media_kind: kind }, { sample: "Aa Bb Cc" });
  sample.classList.add("drop-media");
  drop.append(sample);
}

async function showImage(url) {
  dropPreview.src = url;
  dropPreview.hidden = false;
  dropText.hidden = true;
  $("form-error").textContent = "";
  const colors = await extractColors(url);          // read its main colours (works for uploads and most image sites)
  if (colors.length && !$("res-colors").value) $("res-colors").value = colors.join(" ");
}

function clearImage() {
  file = null;
  kind = null;
  poster = null;
  drop.querySelector(".drop-media")?.remove();
  dropPreview.hidden = true;
  dropPreview.removeAttribute("src");
  dropText.hidden = false;
}

function setupImageInput() {
  // The upload box is a <label> around the file input, so a tap already opens the picker by itself.
  // (It used to ALSO call fileInput.click(): on iPad Safari that opened the picker twice and the chosen photo got lost.)
  drop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInput.click(); } });
  fileInput.addEventListener("change", () => {
    useFile(fileInput.files[0]);
    fileInput.value = "";   // so choosing the same photo again still counts as a change
  });
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("is-over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("is-over"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("is-over"); useFile(e.dataTransfer.files[0]); });
  // Paste an image anywhere on the Fetch page
  document.addEventListener("paste", (e) => {
    if (document.getElementById("page-fetch").hidden || document.querySelector("dialog[open]")) return;
    const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith("image/"));
    if (item) { e.preventDefault(); useFile(item.getAsFile()); }
  });
  $("image-url").addEventListener("change", () => {
    const url = $("image-url").value.trim();
    if (/^https?:\/\//.test(url)) { file = null; showImage(url); guessCategory(url.split("/").pop() || "", url); }
  });

  // Drop an image ANYWHERE on the site: it opens Fetch with the image filled in
  let dragDepth = 0;
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
  const stopHover = () => { dragDepth = 0; document.body.classList.remove("is-dropping"); };
  window.addEventListener("dragenter", (e) => { if (hasFiles(e)) { dragDepth++; document.body.classList.add("is-dropping"); } });
  window.addEventListener("dragleave", (e) => { if (hasFiles(e) && --dragDepth <= 0) stopHover(); });
  window.addEventListener("dragover", (e) => { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener("drop", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    stopHover();
    if (e.target.closest?.("#drop")) return;          // the drop zone on the Fetch page handles its own drops
    const f = [...e.dataTransfer.files].find((x) => fileKind(x));
    if (!f) return toast("Only images, fonts, sound and video can be dropped in.");
    if (editing) resetForm();
    location.hash = "fetch";
    useFile(f);
  });
}

// ── Saving ──
const parseColors = (text) => (text.match(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi) || []).map((c) => c.length === 4 ? "#" + [...c.slice(1)].map((x) => x + x).join("") : c.toLowerCase());

async function submit(event) {
  event.preventDefault();
  const title = $("res-title").value.trim();
  const imageUrl = $("image-url").value.trim();
  const category = $("res-category").value;
  const font = $("res-font").value.trim();
  const colors = parseColors($("res-colors").value);
  const source = $("res-source").value.trim();
  const hasImage = file || imageUrl || (editing && (editing.image || editing.image_url));
  if (!title) return void ($("form-error").textContent = "Give it a name.");
  if (!hasImage && !font && !colors.length && !(editing && editing.media)) { $("more-details").open = true; return void ($("form-error").textContent = "Add a file, a font family, or some colours."); }
  if (source && !/^https?:\/\//.test(source)) return void ($("form-error").textContent = "The source should start with https://");

  const item = {
    ...(editing || { origin: "upload" }),
    title, category, colors,
    tags: $("res-tags").value.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean),
    source_url: source || null,
    notes: $("res-notes").value.trim(),
    font_family: font || null,
    in_aquarium: $("res-tank").checked,
  };
  if (file && kind !== "image") {
    // a font, sound or video: the file itself is kept as it is, with its original name for downloading
    Object.assign(item, { media: file, media_kind: kind, file_name: file.name || null, image: poster, image_url: null, cutout: false });
  } else if (file) { Object.assign(item, { image: file, image_url: null, cutout: false, media: null, media_kind: null, file_name: null }); }
  else if (imageUrl) { Object.assign(item, { image: null, image_url: imageUrl, cutout: false, media: null, media_kind: null, file_name: null }); }
  // Objects (anything that isn't a pattern, colour or texture) are kept on their own, without a background:
  // a plain background is erased right here and the cut-out is what gets saved
  if (!hatches(item) && !item.media_kind) {
    if (file) {
      const original = URL.createObjectURL(file);
      const cut = await cutout(original);
      if (cut !== original) item.image = await (await fetch(cut)).blob();
    } else if (imageUrl) item.cutout = true;   // a picture from another site: cut out when shown (if that site allows)
  }
  const wasEditing = !!editing;
  // where the flight starts: the picture you dropped in, or else the Save button
  const dropPic = $("drop-preview");
  const flyFrom = dropPic && !dropPic.hidden ? dropPic : $("form-submit");
  const saved = await saveResource(item);
  toast(wasEditing ? `Updated “${saved.title}”` : `Saved “${saved.title}” to your collection${saved.in_aquarium ? " and aquarium" : ""}`);
  if (!wasEditing && saved.in_aquarium) {
    await flyToAquarium(saved, flyFrom);   // watch it fly into the aquarium…
    resetForm();
    location.hash = "aquarium";            // …then watch it hatch into a little fish
    return;
  }
  resetForm();
  if (wasEditing) { await reload(); location.hash = "collection"; app.openResource(saved.id); } // reload first, so the pop-up shows the new version
}

function resetForm() {
  form.reset();
  clearImage();
  editing = null;
  categoryTouched = false;
  $("category-guess").textContent = "";
  $("more-details").open = false;
  $("res-tank").checked = true;
  toggleFontField();
  $("form-submit").textContent = "Save to collection";
  $("form-cancel").hidden = true;
  form.querySelector("h2").textContent = "Add a resource";
  $("form-error").textContent = "";
}

// Open the form with an existing resource, to edit it
export function startEdit(item) {
  resetForm();
  editing = item;
  form.querySelector("h2").textContent = "Edit resource";
  $("form-submit").textContent = "Save changes";
  $("form-cancel").hidden = false;
  $("res-title").value = item.title;
  $("res-category").value = item.category;
  $("res-font").value = item.font_family || "";
  $("res-colors").value = (item.colors || []).join(" ");
  $("res-tags").value = (item.tags || []).join(", ");
  $("res-source").value = item.source_url || "";
  $("res-notes").value = item.notes || "";
  $("res-tank").checked = !!item.in_aquarium;
  $("more-details").open = true;   // editing: show everything
  toggleFontField();
  const picture = imageOf(item);
  if (picture) { dropPreview.src = picture; dropPreview.hidden = false; dropText.hidden = true; }
  else if (item.media_kind) {   // a font or sound: show its sample / sound card in the box
    const sample = preview(item, { sample: "Aa Bb Cc" });
    sample.classList.add("drop-media");
    drop.append(sample);
    dropText.hidden = true;
  }
  location.hash = "fetch";
  $("res-title").focus();
}

// ── Discover free resources (live search of real libraries) ──
async function discover(mood) {
  const status = $("discover-status"), grid = $("discover-grid");
  status.textContent = "The critters are searching rawpixel, Iconify, Google Fonts, Poly Haven…";
  grid.innerHTML = "";
  let pools;
  try { ({ pools } = await searchMood(mood)); } catch { pools = null; }
  const found = pools ? DISCOVER_KINDS.flatMap((k) => (pools[k] || []).slice(0, k === "stickers" ? 18 : 8)).slice(0, DISCOVER_LIMIT) : [];
  if (!found.length) { status.textContent = "Couldn't reach the libraries right now. Try again, or upload your own resource."; return; }
  status.textContent = `${found.length} free resources for “${mood}” — each links to its original.`;
  for (const r of found) {
    const item = fromSearchResult(r);
    const card = el("article", "found");
    const info = el("div", "found-info");
    info.append(el("span", "title", r.title), el("span", "meta", `${r.source_name.replace(/ via .*/, "")} · ${r.license_name || "see source"}`));
    const add = el("button", "button small", "+ Add");
    add.type = "button";
    add.addEventListener("click", async () => {
      add.disabled = true;
      add.textContent = "Adding…";
      if (!item.colors.length && item.image_url) item.colors = await extractColors(item.image_url);
      const saved = await saveResource({ ...item, tags: [...new Set([...item.tags, ...mood.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2)])].slice(0, 8) });
      add.textContent = "Added ✓";
      toast(`Added “${r.title}” to your collection${saved.in_aquarium ? " — it's in your aquarium" : ""}`);
      if (saved.in_aquarium) flyToAquarium(saved, card.querySelector(".preview") || add);
    });
    info.append(add);
    card.append(preview(item, { sample: "Aa" }), info);
    grid.append(card);
  }
}

// The font field only matters for typography
function toggleFontField() {
  // the font family box is only for Google Fonts names: not needed when you've uploaded the font file itself
  const hasFontFile = kind === "font" || (editing?.media_kind === "font" && !file);
  $("res-font").closest(".field").hidden = $("res-category").value !== "typography" || hasFontFile;
}

// ── Tabs: Upload / Save a link / Discover (the address says which: #fetch, #fetch/link, #fetch/discover) ──
let discoveredOnce = false;
export function onFetchShown(tab = "upload") {
  if (!["upload", "link", "discover"].includes(tab)) tab = "upload";
  document.querySelectorAll("#page-fetch [data-panel]").forEach((p) => { p.hidden = p.dataset.panel !== tab; });
  $("fetch-tabs").querySelectorAll("button").forEach((b) => {
    b.classList.toggle("is-active", b.dataset.tab === tab);
    b.setAttribute("aria-selected", b.dataset.tab === tab);
  });
  // the first time Discover opens, show some free resources straight away
  if (tab === "discover" && !discoveredOnce) {
    discoveredOnce = true;
    $("discover-input").value = QUICK_MOODS[0];
    discover(QUICK_MOODS[0]);
  }
}

// ── Save a link ──
// A link to a picture becomes that picture. Any other page is kept as a "reference": its address, your name, tags
// and notes. (A website can't read another website's content from the browser, so we don't pretend to.)
const IMAGE_LINK = /\.(jpe?g|png|gif|webp|avif|svg)(\?|#|$)/i;
function nameFromUrl(url) {
  try {
    const u = new URL(url);
    const last = decodeURIComponent(u.pathname.split("/").filter(Boolean).pop() || "").replace(/\.[a-z0-9]+$/i, "").replace(/[-_+]+/g, " ").trim();
    const site = u.hostname.replace(/^www\./, "");
    return last && last.length < 60 && !/^\d+$/.test(last) ? `${last[0].toUpperCase()}${last.slice(1)}` : site;
  } catch { return "Saved link"; }
}
async function saveLink(event) {
  event.preventDefault();
  const url = $("link-url").value.trim();
  const error = $("link-error");
  if (!/^https?:\/\//.test(url)) return void (error.textContent = "Paste a full web address, starting with https://");
  error.textContent = "";
  const isImage = IMAGE_LINK.test(url);
  let category = $("link-category").value;
  if (isImage && category === "references") category = (await pictureKind(url)) || "graphics";
  const item = {
    title: $("link-title").value.trim() || nameFromUrl(url),
    category,
    tags: $("link-tags").value.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean),
    notes: $("link-notes").value.trim(),
    origin: "link",
    in_aquarium: isImage,
    image_url: isImage ? url : null,
    source_url: url,
    colors: isImage ? await extractColors(url) : [],
  };
  const saved = await saveResource(item);
  $("link-form").reset();
  $("link-category").value = "references";
  toast(isImage ? `Saved the image “${saved.title}”` : `Saved “${saved.title}” as a reference`, 4000, { label: "Open", run: () => app.openResource(saved.id) });
}

export function setupFetch() {
  fileInput.accept = ACCEPT_FILES;   // pictures, fonts, sound and video
  const select = $("res-category");
  CATEGORIES.filter((c) => c !== "references").forEach((c) => select.append(new Option(CATEGORY_LABELS[c], c)));
  select.value = "graphics";
  select.addEventListener("change", () => {
    categoryTouched = true;
    $("category-guess").textContent = "";
    if (select.value === "colors") $("more-details").open = true;   // a palette needs its colours typed in
    toggleFontField();
  });
  toggleFontField();
  setupImageInput();
  form.addEventListener("submit", submit);
  const linkCategory = $("link-category");
  CATEGORIES.forEach((c) => linkCategory.append(new Option(CATEGORY_LABELS[c], c)));
  linkCategory.value = "references";
  $("link-form").addEventListener("submit", saveLink);
  $("fetch-tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b) location.hash = b.dataset.tab === "upload" ? "fetch" : `fetch/${b.dataset.tab}`;
  });
  $("form-cancel").addEventListener("click", () => { resetForm(); location.hash = "collection"; });

  const chips = $("discover-chips");
  QUICK_MOODS.forEach((mood) => {
    const chip = el("button", "chip", mood);
    chip.type = "button";
    chip.addEventListener("click", () => { $("discover-input").value = mood; discover(mood); });
    chips.append(chip);
  });
  $("discover-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const mood = $("discover-input").value.trim();
    if (mood) discover(mood);
  });
}
