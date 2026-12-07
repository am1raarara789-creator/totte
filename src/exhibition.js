// Exhibition mode: every refresh starts the aquarium fresh, as if a new visitor had just arrived.
// It wipes what this browser remembered (collection, creatures, tank and hint progress), and then
// the normal first-visit code adds the starter resources back.
//
// main.js imports this file FIRST. JavaScript runs imported files in order, so the settings are wiped
// before any other file reads them. The collection itself is emptied by store.js the moment it opens
// the database (see FRESH_START there), so nothing can read the old collection first.

// Exhibition mode is opt-in, per device:
//   …/totte/?exhibition      → turns it on for this device (remembered, so a Home Screen app keeps it)
//   …/totte/?exhibition=off  → turns it off again
// Without either, totte keeps your library like a normal app.
const SWITCH_KEY = "totte-exhibition";   // not "fetch-…", so the wipe below never erases the switch itself
const KEY_PREFIX = "fetch-";    // every setting totte saves in localStorage starts with this

function exhibitionMode() {
  const asked = new URLSearchParams(location.search).get("exhibition");   // null when the link has no ?exhibition
  try {
    if (asked !== null) localStorage.setItem(SWITCH_KEY, asked === "off" ? "off" : "on");
    return localStorage.getItem(SWITCH_KEY) === "on";
  } catch { return asked !== null && asked !== "off"; }   // storage blocked: follow the link only
}
const EXHIBITION_MODE = exhibitionMode();

export const FRESH_START = EXHIBITION_MODE;   // store.js reads this

if (EXHIBITION_MODE) {
  try {
    // Collect the keys first, then remove them (removing while looping would skip some)
    const keys = Object.keys(localStorage).filter((k) => k.startsWith(KEY_PREFIX));
    keys.forEach((k) => localStorage.removeItem(k));
  } catch { /* storage blocked: nothing was saved anyway */ }
}
