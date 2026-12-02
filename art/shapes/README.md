# art/shapes/ — your shape library
Mochi (the shape critter) only picks shapes listed in `tags.json`.

## Adding a shape
1. Save it here as **SVG** (best) or transparent **PNG**, with a short lowercase name, e.g. `wave.svg`.
2. Add a line to `tags.json`:
   ```json
   { "file": "wave.svg", "tags": ["soft", "seaside", "flowing"] }
   ```
3. Refresh the site.

## Making shapes recolourable (SVG only)
Set the fill to `currentColor`, e.g. `fill="currentColor"`. The site then paints each shape in a colour from the board's palette.
- In Illustrator: export as SVG, open the file in a text editor, and replace the hex colour (e.g. `#000000`) with `currentColor`.
- A fixed colour also works. The shape just won't change with the palette.

PNG shapes always keep their own colours.

`circle.svg`, `arch.svg` and `star.svg` are placeholders (`"placeholder": true`). Delete them once you have your own.
