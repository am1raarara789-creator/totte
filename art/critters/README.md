# art/critters/ — your flower critters
Until these files exist, the dock shows placeholder critters drawn in code.

## Files
One transparent PNG per pose, named `<critter>-<pose>.png`:

| Critter | Job | Files |
|---|---|---|
| Moji | fonts | `moji-idle.png`, `moji-run.png`, `moji-carry.png` |
| Iro | colours | `iro-idle.png`, `iro-run.png`, `iro-carry.png` |
| Pika | images | `pika-idle.png`, `pika-run.png`, `pika-carry.png` |
| Mochi | shapes | `mochi-idle.png`, `mochi-run.png`, `mochi-carry.png` |

Nice to have: `-sulk.png` (a find got thrown away) and `-cheer.png` (a find was kept).

## Drawing rules
- **Canvas:** 512 × 512 px, transparent background, the same size for every pose
- **Baseline:** feet (or stem) touching the same line in every pose, about 40 px from the bottom
- **Facing:** right, for `run` and `carry` (the site flips them when they run left)
- **Carry pose:** leave the space in front of the critter empty. The site places the real find (a font card, chip, photo or shape) there.
