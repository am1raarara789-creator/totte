// Exhibition mode: every refresh starts the aquarium fresh, as if a new visitor had just arrived.
// It wipes what this browser remembered (collection, creatures, tank and hint progress), and then
// the normal first-visit code adds the starter resources back.
//
// main.js imports this file FIRST. JavaScript runs imported files in order, so the settings are wiped
// before any other file reads them. The collection itself is emptied by store.js the moment it opens
// the database (see FRESH_START there), so nothing can read the old collection first.

// ── Value to tweak ──
const EXHIBITION_MODE = true;   // true = reset on every refresh (for the show); false = remember everything (normal use)

const KEY_PREFIX = "fetch-";    // every setting totte saves in localStorage starts with this

export const FRESH_START = EXHIBITION_MODE;   // store.js reads this

if (EXHIBITION_MODE) {
  try {
    // Collect the keys first, then remove them (removing while looping would skip some)
    const keys = Object.keys(localStorage).filter((k) => k.startsWith(KEY_PREFIX));
    keys.forEach((k) => localStorage.removeItem(k));
  } catch { /* storage blocked: nothing was saved anyway */ }
}
