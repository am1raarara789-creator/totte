# data/

## fonts.json — your font list
Moji (the font critter) only picks fonts from this list.

Each entry is one Google Font:

```json
{ "name": "Space Mono", "tags": ["monospace", "riso", "90s"] }
```

- **name**: exactly as written on fonts.google.com (capitals and spaces matter)
- **tags**: mood words. Moji matches these against the vibe you type, so use words you'd actually type (e.g. `swiss`, `riso`, `soft`, `loud`, `zine`)
- **placeholder**: `true` marks the starter fonts. Delete those entries when you add your own.

Commas go *between* entries, but not after the last one. If the site stops loading fonts, check for a missing or extra comma.
