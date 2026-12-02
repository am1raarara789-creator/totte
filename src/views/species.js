// Species: every creature you've hatched (with its stage, rarity, personality, looks and the resources
// that shaped it), species you haven't hatched yet (with how to unlock them), and undiscovered silhouettes.
import { app, onChange, el } from "../app.js";
import { SPECIES, UNDISCOVERED, lookOf, drawCreature, drawSilhouette, describe, stageIndex, isMaskSpecies, whiteLook } from "../creatures.js";

const grid = document.getElementById("species-grid");

function creatureCard(creature) {
  const sp = SPECIES[creature.species];
  const look = lookOf(creature, app.byId);
  const card = el("button", "card species-card");
  card.type = "button";
  card.setAttribute("aria-label", `${creature.name} the ${sp.name} — open profile`);
  const art = el("div", "species-art");
  art.innerHTML = drawCreature(creature.species, look, { title: creature.name });   // our own SVG
  const badges = el("div", "badges");
  badges.append(el("span", `badge${sp.rarity === "Rare" || look.stage === "Rare" ? " rare" : ""}`, look.stage === "Rare" ? "Rare evolution" : sp.rarity),
    el("span", "badge stage", `${look.stage} · ${stageIndex(look.stage) + 1}/4`));
  card.append(art, el("span", "species-name", creature.name), el("span", "sub small", look.stage === "Rare" ? sp.rareName : sp.name), badges,
    el("span", "sub small", describe(look).slice(0, 3).join(" · ")),
    el("span", "sub small", `Shaped by ${look.applied.length} resource${look.applied.length === 1 ? "" : "s"}`));
  card.addEventListener("click", () => app.openCreature(creature.id));
  return card;
}

function lockedCard(name, hint, shape, progress = null) {
  const card = el("div", "card species-card locked");
  const art = el("div", "species-art");
  art.innerHTML = drawSilhouette(shape);   // our own SVG
  card.append(art, el("span", "species-name", name), el("span", "badges"), el("span", "sub small", hint));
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
  app.creatures.forEach((c) => grid.append(creatureCard(c)));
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
