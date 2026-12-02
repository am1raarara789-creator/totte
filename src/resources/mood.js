// The local mood engine: turns "nostalgic Japanese summer festival" into DIFFERENT search words
// for each category (fonts, icons, graphics, photos, textures, palettes), using data/moods.json.
// No AI and no network: it's a word list you can edit.

// ── Values to tweak ──
const QUERIES_PER_CATEGORY = 3;   // how many search phrases each category sends to its sources
const STOPWORDS = new Set(["the", "and", "for", "with", "a", "an", "of", "in", "on", "my", "very", "some", "vibe", "style", "mood", "feel", "like"]);

let lexicon = null;

export async function loadMoods() {
  if (!lexicon) lexicon = await (await fetch("data/moods.json")).json();
  return lexicon;
}

// Lower-case words, keeping hyphenated words ("two-colour") and also trying pairs ("two colour").
function wordsOf(text) {
  const words = text.toLowerCase().split(/[^a-z0-9À-ɏ\-]+/).filter((w) => w && !STOPWORDS.has(w));
  const pairs = words.slice(1).map((w, i) => `${words[i]}-${w}`);
  return { words, pairs };
}

// Which mood entry (if any) does this word belong to?
function findMood(word) {
  for (const [key, entry] of Object.entries(lexicon.moods)) {
    if (key === word || entry.aliases.includes(word)) return key;
  }
  return null;
}

const unique = (list) => [...new Set(list.filter(Boolean))];

// The main function: a mood text in, a search plan out.
export function interpret(text) {
  const { words, pairs } = wordsOf(text);
  const matched = [];
  const used = new Set();
  for (const token of [...pairs, ...words]) {
    const key = findMood(token);
    if (key) {
      matched.push(key);
      token.split("-").forEach((part) => used.add(part));
      used.add(token);
    }
  }
  // In English the main subject usually comes last ("nostalgic summer FESTIVAL"), so the last
  // mood words lead. Search words are then taken in turns from each mood (round-robin), so one
  // mood can't fill all the searches by itself.
  const order = unique(matched).sort((a, b) => text.toLowerCase().lastIndexOf(b) - text.toLowerCase().lastIndexOf(a));
  const moods = order.map((key) => lexicon.moods[key]);
  const entries = moods.length ? moods : [lexicon.fallback];
  // Words that aren't moods are probably subjects ("lantern", "cat") — search for them directly
  const extra = words.filter((w) => !used.has(w) && w.length > 2);
  const pick = (field) => unique(entries.flatMap((e) => e[field] || []));
  const takeTurns = (field) => {
    const lists = entries.map((e) => e[field] || []);
    const out = [];
    for (let i = 0; lists.some((l) => i < l.length); i++) lists.forEach((l) => l[i] && out.push(l[i]));
    return out;
  };
  const take = (list) => unique(list).slice(0, QUERIES_PER_CATEGORY);

  return {
    text,
    words,
    moods: order,
    extra,
    queries: {
      typography: { categories: pick("fontCategories"), families: unique(takeTurns("fontFamilies")) },
      icons: take([...extra, ...takeTurns("icons")]),
      // stickers (cut-out objects) and illustrations both use the moods' "graphics" words;
      // illustrations start one word later, so the two categories don't search the same thing first
      stickers: take([...extra, ...takeTurns("graphics")]),
      illustrations: take([...extra, ...takeTurns("graphics").slice(1), ...takeTurns("graphics").slice(0, 1)]),
      shapes: unique([...pick("styles"), ...order]),          // shape styles: rounded, geometric, raw…
      photos: take([extra.length ? extra.join(" ") : null, ...takeTurns("photos")]),
      textures: take(takeTurns("textures")),
      palettes: pick("palettes"),
    },
    styles: pick("styles"),
    colors: pick("colors"),
  };
}

// Every word that counts as "on-mood" when ranking results.
export function moodWords(plan) {
  const q = plan.queries;
  return unique([
    ...plan.words, ...plan.moods, ...plan.styles, ...plan.colors,
    ...[...q.icons, ...q.stickers, ...q.illustrations, ...q.photos, ...q.textures, ...q.palettes].flatMap((s) => s.split(/\s+/)),
  ].map((w) => w.toLowerCase()));
}
