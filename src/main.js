// totte. — a personal visual resource library, presented as a living aquarium.
// This file starts everything and switches between the four sections (Aquarium, Fetch, Collection, Species).
// The section is chosen by the address: #aquarium, #fetch, #collection, #species (so Back/Forward work).
import "./exhibition.js";   // must stay first: wipes saved data on refresh during the exhibition
import { app, startApp, el, toast } from "./app.js";
import { saveResource } from "./store.js";
import { setupAquarium } from "./views/aquarium.js";
import { setupFetch, startEdit, onFetchShown } from "./views/fetch.js";
import { setupCollection } from "./views/collection.js";
import { setupSpecies } from "./views/species.js";
import { setupResourceDialog, openResource } from "./ui/resource-dialog.js";
import { setupCreatureDialog, openCreature } from "./ui/creature-dialog.js";
import { preview } from "./ui/preview.js";
import { setupLanding } from "./landing.js";
import { loadMasks } from "./creature-masks.js";

const PAGES = ["aquarium", "fetch", "collection", "species"];

let currentPage = null;
function showPage() {
  const page = PAGES.includes(location.hash.slice(1)) ? location.hash.slice(1) : "aquarium";
  // a sweep of light when you move to another page (see body.is-switching in styles.css)
  if (currentPage && page !== currentPage) {
    document.body.classList.remove("is-switching"); void document.body.offsetWidth; document.body.classList.add("is-switching");
    setTimeout(() => document.body.classList.remove("is-switching"), 850);
  }
  currentPage = page;
  PAGES.forEach((p) => { document.getElementById(`page-${p}`).hidden = p !== page; });
  document.querySelectorAll(".nav a").forEach((a) => {
    const on = a.dataset.page === page;
    a.classList.toggle("is-active", on);
    if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  document.querySelector(".topbar .cta").hidden = page === "fetch";   // no "Fetch something" button while on Fetch
  if (page === "fetch" && setupDone) onFetchShown();
  window.scrollTo({ top: 0 });
}
let setupDone = false;

// "Add from collection": choose resources to float in the aquarium
function setupPicker() {
  const dialog = document.getElementById("picker-dialog");
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
  document.getElementById("add-to-tank").addEventListener("click", () => {
    dialog.innerHTML = "";
    const close = el("button", "sheet-close", "×");
    close.setAttribute("aria-label", "Close");
    close.addEventListener("click", () => dialog.close());
    const body = el("div", "sheet-body");
    body.append(el("h2", "", "Add to your aquarium"));
    const outside = app.items.filter((i) => !i.in_aquarium);
    if (!outside.length) {
      const p = el("p", "sub", "Everything in your collection is already in the tank. ");
      const a = el("a", "", "Fetch something new");
      a.href = "#fetch";
      a.addEventListener("click", () => dialog.close());
      p.append(a);
      body.append(p);
    } else {
      body.append(el("p", "sub small", "Click a resource to let it float in the tank."));
      const grid = el("div", "picker-grid");
      outside.forEach((item) => {
        const b = el("button");
        b.type = "button";
        b.append(preview(item, { sample: "Aa" }), el("span", "", item.title));
        b.addEventListener("click", async () => { await saveResource({ ...item, in_aquarium: true }); b.remove(); toast(`“${item.title}” is floating in your aquarium 🫧`); });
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
  setupSpecies();
  setupDone = true;
  if (location.hash === "#fetch") onFetchShown();
}

start();
