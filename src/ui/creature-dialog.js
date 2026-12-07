// A creature's profile: its look, species, rarity, stage, personality and the resources that shaped it.
// "Feed a resource": pick something from your collection to PREVIEW the change, then Apply it.
import { app, el, toast, updateCreatures, markUsed, reload } from "../app.js";
import { ask } from "./ask.js";
import { saveResource, imageOf, CATEGORY_LABELS } from "../store.js";
import { extractColors } from "../colors.js";
import { SPECIES, lookOf, drawCreature, describe, stageIndex, STAGES, nextStep } from "../creatures.js";
import { preview } from "./preview.js";

const dialog = document.getElementById("creature-dialog");

// Make sure a resource knows its colours before it's applied (read them from its picture if needed)
async function withColors(item) {
  if (item.colors?.length || !imageOf(item)) return item;
  const colors = await extractColors(imageOf(item));
  return colors.length ? saveResource({ ...item, colors }) : item;
}

export function openCreature(id, previewId = null) {
  const creature = app.creatures.find((c) => c.id === id);
  if (!creature) return;
  const sp = SPECIES[creature.species];
  let picked = previewId ? app.byId.get(previewId) : null;

  dialog.innerHTML = "";
  const close = el("button", "icon-button sheet-close", "×");
  close.type = "button";
  close.setAttribute("aria-label", "Close");
  close.addEventListener("click", () => dialog.close());
  const layout = el("div", "profile");
  const art = el("div", "profile-art");
  const info = el("div", "profile-info");
  layout.append(art, info);
  // ── Remove the creature (its picture stays in your collection and tank) ──
  const footer = el("div", "profile-footer");
  const remove = el("button", "button danger", "Remove creature");
  remove.type = "button";
  remove.addEventListener("click", async () => {
    const yes = await ask({ title: `Remove ${creature.name}?`, danger: true, confirm: "Remove creature",
      text: "It leaves the tank and the Species page. The picture it hatched from stays in your collection and tank, and won't hatch it again unless you choose “Hatch creature again” on that picture." });
    if (!yes) return;
    const born = app.byId.get(creature.born);
    if (born) await saveResource({ ...born, no_creature: true });   // the next refresh lets the creature go
    else updateCreatures((all) => all.splice(all.indexOf(creature), 1));
    await reload();
    dialog.close();
    toast(`${creature.name} was removed`);
  });
  footer.append(remove);
  dialog.append(close, layout, footer);

  async function draw() {
    if (picked) picked = await withColors(picked);
    const look = lookOf(creature, app.byId, picked);
    const now = lookOf(creature, app.byId);
    art.innerHTML = drawCreature(creature.species, look, { title: creature.name });   // our own SVG
    if (picked) art.append(el("span", "preview-tag", `Preview: + ${picked.title}`));

    info.innerHTML = "";
    const name = el("input", "name-input");
    name.value = creature.name;
    name.setAttribute("aria-label", "Creature name");
    name.addEventListener("change", () => updateCreatures(() => { creature.name = name.value.trim() || sp.name; }));
    const born = app.byId.get(creature.born)?.created;
    info.append(name, el("p", "meta", `${look.stage === "Rare" ? sp.rareName : sp.name} · species ${sp.name}${born ? ` · hatched ${new Date(born).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}` : ""}`));

    const badges = el("div", "badges");
    badges.append(el("span", `badge${sp.rarity === "Rare" || look.stage === "Rare" ? " rare" : ""}`, look.stage === "Rare" ? "Rare evolution" : sp.rarity),
      el("span", "badge stage", `Stage ${stageIndex(look.stage) + 1}/4 · ${look.stage}`));
    if (picked && look.stage !== now.stage) badges.append(el("span", "badge rare", `${now.stage} → ${look.stage}!`));
    info.append(badges, el("p", "meta", sp.personality));

    info.append(el("p", "section-label", "Looks"));
    const traits = el("ul", "traits");
    describe(look).forEach((t) => traits.append(el("li", "", t)));
    info.append(traits);

    // ── Evolution path: all four stages, the current one lit, the next step in words ──
    info.append(el("p", "section-label", "Evolution"));
    const path = el("div", "evo-path");
    STAGES.forEach((stage, i) => {
      const reached = i <= stageIndex(now.stage);
      const step = el("div", `evo-step${stage === now.stage ? " is-current" : ""}${reached ? "" : " is-future"}`);
      const pic = el("div", "evo-pic");
      pic.innerHTML = drawCreature(creature.species, { ...now, stage }, { title: stage });   // our own drawing
      step.append(pic, el("span", "evo-name", stage === "Rare" ? sp.rareName : stage));
      path.append(step);
      if (i < STAGES.length - 1) path.append(el("span", "evo-arrow", "›"));
    });
    info.append(path, el("p", "meta evo-next", nextStep(creature, now)));

    info.append(el("p", "section-label", `Influenced by (${now.applied.length})`));
    const used = el("div", "used");
    if (!now.applied.length) used.append(el("span", "meta", "Nothing yet. Feed it something from your collection."));
    now.applied.forEach((item) => {
      const b = el("button");
      b.type = "button";
      b.title = item.title;
      b.setAttribute("aria-label", `${item.title} — open details`);
      b.append(preview(item, { sample: "Aa" }));
      b.addEventListener("click", () => { dialog.close(); app.openResource(item.id); });
      used.append(b);
    });
    info.append(used);

    // ── Feed a resource: preview, then apply ──
    const candidates = app.items.filter((i) => !creature.applied.includes(i.id));
    info.append(el("p", "section-label", "Feed a resource"));
    if (!candidates.length) { info.append(el("p", "meta", "Fetch more resources to feed it.")); return; }
    const strip = el("div", "apply-strip");
    candidates.slice(0, 40).forEach((item) => {
      const b = el("button", picked?.id === item.id ? "is-picked" : "");
      b.type = "button";
      b.title = `${item.title} (${CATEGORY_LABELS[item.category]})`;
      b.append(preview(item, { sample: "Aa" }), el("span", "t", item.title));
      b.addEventListener("click", () => { picked = picked?.id === item.id ? null : item; draw(); });
      strip.append(b);
    });
    info.append(strip);
    const actions = el("div", "feed-row");
    const apply = el("button", "button primary", picked ? `Apply “${picked.title}”` : "Pick a resource to preview");
    apply.type = "button";
    apply.disabled = !picked;
    apply.addEventListener("click", async () => {
      const before = now.stage;
      markUsed(picked);
      updateCreatures(() => creature.applied.push(picked.id));
      const after = lookOf(creature, app.byId).stage;
      toast(after !== before ? `${creature.name} evolved: ${before} → ${after}` : `${creature.name} absorbed “${picked.title}”`);
      picked = null;
      await draw();
      if (after !== before) evolveAnimation(art, after === "Rare" ? sp.rareName : after);
      else { art.classList.remove("is-absorbing"); void art.offsetWidth; art.classList.add("is-absorbing"); } // replay the glow
    });
    actions.append(apply);
    if (creature.applied.length > (creature.born ? 1 : 0)) {   // never undo the resource it was born from
      const undo = el("button", "button", "Undo last");
      undo.type = "button";
      undo.addEventListener("click", () => { updateCreatures(() => creature.applied.pop()); draw(); });
      actions.append(undo);
    }
    info.append(actions);
  }

  draw();
  if (!dialog.open) dialog.showModal();
}

// The evolution moment: a flash of light, the creature pops bigger, sparkles burst out and a label appears
const SPARKS = 18;
export function evolveAnimation(art, label) {
  art.scrollIntoView({ block: "nearest", behavior: "smooth" });   // make sure you can see it happen
  art.classList.remove("is-evolving"); void art.offsetWidth; art.classList.add("is-evolving");
  for (let i = 0; i < SPARKS; i++) {
    const s = el("span", "evo-spark");
    const angle = (i / SPARKS) * Math.PI * 2, reach = 90 + Math.random() * 90;
    s.style.setProperty("--dx", `${Math.cos(angle) * reach}px`);
    s.style.setProperty("--dy", `${Math.sin(angle) * reach}px`);
    s.style.animationDelay = `${0.25 + Math.random() * 0.15}s`;
    art.append(s);
  }
  art.append(el("span", "evo-label", `Evolved · ${label}!`));
  setTimeout(() => { art.classList.remove("is-evolving"); art.querySelectorAll(".evo-spark, .evo-label").forEach((n) => n.remove()); }, 2400);
}

export function setupCreatureDialog() {
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
}
