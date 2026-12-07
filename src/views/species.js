// Species: every creature you've hatched (with its stage, rarity, personality, looks and the resources
// that shaped it), species you haven't hatched yet (with how to unlock them), and undiscovered silhouettes.
import { app, onChange, el } from "../app.js";
import { preview } from "../ui/preview.js";
import { SPECIES, UNDISCOVERED, lookOf, drawCreature, drawSilhouette, describe, stageIndex, isMaskSpecies, whiteLook } from "../creatures.js";

const grid = document.getElementById("species-grid");

function creatureCard(creature) {
  const sp = SPECIES[creature.species];
  const look = lookOf(creature, app.byId);
  const card = el("button", "species-card");
  card.type = "button";
  card.setAttribute("aria-label", `${creature.name} the ${sp.name} — open profile`);
  const art = el("div", "species-art");
  art.innerHTML = drawCreature(creature.species, look, { title: creature.name });   // our own SVG
  const badges = el("div", "badges");
  badges.append(el("span", `badge${sp.rarity === "Rare" || look.stage === "Rare" ? " rare" : ""}`, look.stage === "Rare" ? "Rare evolution" : sp.rarity),
    el("span", "badge stage", `${look.stage} · ${stageIndex(look.stage) + 1}/4`));
  // the resources that shaped it, as tiny previews
  const influences = el("div", "influences");
  look.applied.slice(-8).forEach((item) => influences.append(preview(item, { sample: "Aa" })));
  const born = app.byId.get(creature.born)?.created;
  card.append(art, el("span", "species-name", creature.name),
    el("span", "meta", `${look.stage === "Rare" ? sp.rareName : sp.name}${born ? ` · hatched ${new Date(born).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : ""}`), badges,
    el("span", "meta", describe(look).slice(0, 3).join(" · ")),
    el("span", "meta", `Influenced by ${look.applied.length} resource${look.applied.length === 1 ? "" : "s"}`), influences);
  card.addEventListener("click", () => app.openCreature(creature.id));
  return card;
}

function lockedCard(name, hint, shape, progress = null) {
  const card = el("div", "species-card locked");
  const art = el("div", "species-art");
  art.innerHTML = drawSilhouette(shape);   // our own SVG
  card.append(art, el("span", "species-name", name), el("span", "badges"), el("span", "meta", hint));
  card.querySelector(".badges").append(el("span", "badge", "Locked"));
  // how close you are to hatching it, e.g. "4 / 15 resources"
  if (progress) {
    const [have, need, unit] = progress;
    const box = el("div", "unlock-progress");
    const bar = el("div", "bar"), fill = el("span");
    fill.style.width = `${Math.min(100, (have / need) * 100)}%`;
    bar.append(fill);
    box.append(bar, el("span", "count", `${Math.min(have, need)} / ${need} ${unit}`));
    card.append(box);
  }
  return card;
}

function render() {
  grid.innerHTML = "";
  const found = new Set(app.creatures.map((c) => c.species));
  document.getElementById("species-count").textContent = app.creatures.length
    ? `${app.creatures.length} creature${app.creatures.length === 1 ? "" : "s"} · ${found.size} of ${Object.keys(SPECIES).filter(isMaskSpecies).length} species found. Each one is shaped by what you feed it.`
    : "No creatures yet. Patterns, colours and textures you put in the aquarium hatch them.";
  const heading = (text) => { const h = el("h2", "species-section label", text); h.style.gridColumn = "1 / -1"; grid.append(h); };
  if (app.creatures.length) heading("Your creatures");
  app.creatures.forEach((c) => grid.append(creatureCard(c)));
  heading("Still to discover");
  // creature designs you haven't unlocked yet: a dark silhouette and what unlocks them
  Object.entries(SPECIES).filter(([id]) => isMaskSpecies(id) && !app.creatures.some((c) => c.species === id))
    .forEach(([id, sp]) => {
      const card = lockedCard(sp.name, `To unlock: ${sp.unlockHint}`, id);
      card.querySelector(".species-art").innerHTML = drawCreature(id, whiteLook({ pattern: "dots", stage: "Evolved", colors: [] }), { title: sp.name });
      card.querySelector(".species-art").classList.add("is-silhouette");
      grid.append(card);
    });
  UNDISCOVERED.forEach((u) => grid.append(lockedCard("???", u.hint, u.shape)));
}

export function setupSpecies() {
  onChange(render);
  render();
}
