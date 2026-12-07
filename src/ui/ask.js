// A small question pop-up, used instead of the browser's own prompt() box (which looks out of place
// and is blocked inside the Home Screen app). Returns a Promise: the answer, or null if cancelled.
//   ask({ title: "New group", label: "Name" })                          → typed text
//   ask({ title: "Move to", choices: [["id", "Label"], …] })            → the chosen id
//   ask({ title: "Delete 3 resources?", confirm: "Delete", danger: true }) → true
import { el } from "../app.js";

const dialog = document.getElementById("ask-dialog");

export function ask({ title, text = "", label = "", value = "", placeholder = "", choices = null, confirm = "OK", danger = false }) {
  return new Promise((resolve) => {
    dialog.innerHTML = "";
    const form = el("form", "sheet-body");
    form.method = "dialog";
    form.append(el("h2", "", title));
    if (text) form.append(el("p", "meta", text));
    let input = null;
    if (choices) {
      input = el("select", "input");
      choices.forEach(([id, name]) => input.append(new Option(name, id)));
      if (value) input.value = value;
    } else if (label) {
      input = el("input", "input");
      input.value = value;
      input.placeholder = placeholder;
    }
    if (input) {
      const field = el("div", "field");
      field.style.marginTop = "16px";
      const l = el("label", "", label || "Choose");
      field.append(l, input);
      form.append(field);
    }
    const actions = el("div", "form-actions");
    actions.style.marginTop = "16px";
    const cancel = el("button", "button quiet", "Cancel");
    cancel.type = "button";
    const ok = el("button", `button ${danger ? "danger" : "primary"}`, confirm);
    ok.type = "submit";
    actions.append(cancel, ok);
    form.append(actions);
    dialog.append(form);

    let answer = null;
    cancel.addEventListener("click", () => dialog.close());
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      answer = input ? input.value.trim() || null : true;
      dialog.close();
    });
    dialog.addEventListener("close", () => resolve(answer), { once: true });
    dialog.showModal();
    (input || ok).focus();
  });
}
