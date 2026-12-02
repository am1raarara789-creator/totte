// Exhibition mode: every refresh starts the aquarium fresh, as if a new visitor had just arrived.
// It wipes what this browser remembered (collection, creatures, tank and hint progress), and then
// the normal first-visit code adds the starter resources back.
//
// main.js imports this file FIRST. JavaScript runs imported files in order, so the wipe happens
// before any other file reads the saved data.

// ── Value to tweak ──
const EXHIBITION_MODE = true;   // true = reset on every refresh (for the show); false = remember everything (normal use)

const KEY_PREFIX = "fetch-";    // every setting totte saves in localStorage starts with this
const DB_NAME = "fetch";        // the IndexedDB database that holds the collection (same name as in store.js)

if (EXHIBITION_MODE) {
  try {
    // Collect the keys first, then remove them (removing while looping would skip some)
    const keys = Object.keys(localStorage).filter((k) => k.startsWith(KEY_PREFIX));
    keys.forEach((k) => localStorage.removeItem(k));
  } catch { /* storage blocked: nothing was saved anyway */ }
  try {
    // Deleting the whole database is simpler than emptying it. The browser finishes this delete
    // before store.js can open the database again, so the collection always starts empty.
    indexedDB.deleteDatabase(DB_NAME);
  } catch { /* no IndexedDB: the collection lives in memory and starts empty anyway */ }
}
