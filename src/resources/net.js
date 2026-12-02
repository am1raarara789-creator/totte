// Small helper for asking sources for data: a time limit, a clear error, and a short memory
// (sessionStorage) so the same question isn't sent twice — some sources limit how often we may ask.

// ── Values to tweak ──
const TIMEOUT_MS = 12000;     // give up on a source after this long
const CACHE = true;           // remember answers for this browser tab

export async function getJSON(url) {
  const key = `fetch-cache:${url}`;
  if (CACHE) {
    try {
      const hit = sessionStorage.getItem(key);
      if (hit) return JSON.parse(hit);
    } catch { /* storage unavailable: just ask again */ }
  }
  // AbortController lets us cancel the request when it takes too long
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (response.status === 429) throw new Error("rate-limited");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (CACHE) {
      try { sessionStorage.setItem(key, JSON.stringify(data)); } catch { /* too big to remember: fine */ }
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}
