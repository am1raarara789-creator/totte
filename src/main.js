// totte. — a personal visual resource library, presented as a living aquarium.
// This file starts everything and switches between the sections. The address picks the section,
// so Back/Forward work:  #aquarium · #collection · #boards (#boards/<id>) · #species · #fetch (#fetch/link, #fetch/discover)
import "./exhibition.js";   // must stay first: wipes saved data on refresh when exhibition mode is on
import { app, startApp, el, toast } from "./app.js";
import { saveResource } from "./store.js";
import { setupAquarium } from "./views/aquarium.js";
import { setupFetch, startEdit, onFetchShown } from "./views/fetch.js";
import { setupCollection } from "./views/collection.js";
import { setupBoards, showBoards } from "./views/boards.js";
import { setupSpecies } from "./views/species.js";
import { setupResourceDialog, openResource } from "./ui/resource-dialog.js";
import { setupCreatureDialog, openCreature } from "./ui/creature-dialog.js";
import { setupCapture } from "./ui/capture.js";
import { setupSearch } from "./ui/search.js";
import { setupBridge } from "./bridge.js";
import { preview } from "./ui/preview.js";
import { setupLanding } from "./landing.js";
import { loadMasks } from "./creature-masks.js";

const PAGES = ["aquarium", "collection", "boards", "species", "fetch"];

// "#boards/abc" → { page: "boards", sub: "abc" }
function route() {
  const [page, sub = null] = location.hash.slice(1).split("/");
  return PAGES.includes(page) ? { page, sub } : { page: "aquarium", sub: null };
}

let currentPage = null;
function showPage() {
  const { page, sub } = route();
  const changedPage = page !== currentPage;
  currentPage = page;
  PAGES.forEach((p) => { document.getElementById(`page-${p}`).hidden = p !== page; });
  document.body.classList.toggle("on-aquarium", page === "aquarium");   // the top bar turns dark over the water
  document.querySelectorAll(".topbar [data-page]").forEach((a) => {
    const on = a.dataset.page === page;
    a.classList.toggle("is-active", on);
    if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  if (setupDone) {
    if (page === "fetch") onFetchShown(sub || "upload");
    if (page === "boards") showBoards(sub);
  }
  if (changedPage) {
    window.scrollTo({ top: 0 });
    document.querySelectorAll("dialog[open]").forEach((d) => d.close());   // moving to another page closes pop-ups
  }
}
let setupDone = false;

// "Add from collection": choose resources to float in the aquarium
function setupPicker() {
  const dialog = document.getElementById("picker-dialog");
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
  document.getElementById("add-to-tank").addEventListener("click", () => {
    dialog.innerHTML = "";
    const close = el("button", "icon-button sheet-close", "×");
    close.type = "button";
    close.setAttribute("aria-label", "Close");
    close.addEventListener("click", () => dialog.close());
    const body = el("div", "sheet-body");
    body.append(el("h2", "", "Add to your aquarium"));
    const outside = app.items.filter((i) => !i.in_aquarium);
    if (!outside.length) {
      const p = el("p", "meta", "Everything in your collection is already in the tank. ");
      const a = el("a", "", "Fetch something new");
      a.href = "#fetch";
      a.addEventListener("click", () => dialog.close());
      p.append(a);
      body.append(p);
    } else {
      body.append(el("p", "meta", "Click a resource to let it float in the tank."));
      const grid = el("div", "picker-grid");
      outside.forEach((item) => {
        const b = el("button");
        b.type = "button";
        b.append(preview(item, { sample: "Aa" }), el("span", "", item.title));
        b.addEventListener("click", async () => { await saveResource({ ...item, in_aquarium: true }); b.remove(); toast(`“${item.title}” is floating in your aquarium`); });
        grid.append(b);
      });
      body.append(grid);
    }
    dialog.append(close, body);
    dialog.showModal();
  });
}

async function start() {
  setupLanding();            // the full-screen ocean entrance (skipped when the address points into the app)
  app.openResource = openResource;
  app.openCreature = (id, previewId) => { document.getElementById("resource-dialog").close(); openCreature(id, previewId); };
  setupResourceDialog({ onEdit: startEdit });
  setupCreatureDialog();
  setupPicker();
  window.addEventListener("hashchange", showPage);
  showPage();
  await Promise.all([startApp(), loadMasks()]);   // your collection + the creature mask pictures
  setupAquarium();
  setupFetch();
  setupCollection();
  setupBoards();
  setupSpecies();
  setupCapture();
  setupSearch();
  setupBridge();     // receives what you save with the totte browser extension
  setupDone = true;
  showPage();
}

start();
