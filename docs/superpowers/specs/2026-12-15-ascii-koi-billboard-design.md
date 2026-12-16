# ASCII Koi pond on the Royal Harbor Casino billboard (#282)

- **Status:** Approved 2026-12-15
- **Intent:** put the real [`pursurer/ascii-koi`](https://github.com/pursurer/ascii-koi) pond on a Harbor City billboard. The casino board already advertises "Golden Koi", so it gets the upgrade.

## Design
- Same building (`bldg_north_east`), 18x9 m size, gold neon frame, headline and subline. Only the picture between the two ad bars changes.
- `pond.js` is copied in unmodified, with its MIT licence beside it.
- "Black" water: water `#0d1315`, ink `#ebe6dc`, accent `#e8784f`, light koi `#ece6da`, dark koi `#3a3632`.
- Character size is chosen from in-game captures so the koi read from the street.
- Every 20 seconds an event runs, alternating a feeding frenzy and the cat paw, starting with the feeding.
- Drawing is capped at 12 fps. It may rise towards 24 only if the measured cost is small.

## Non-goals
- The other six billboards, including Harbor Night Market.
- Syncing the pond between players: each player's koi may be in different spots.
- Clicking or otherwise interacting with the billboard.

## Must not happen
- A freeze when the pond is far behind game time (late join, returning to a hidden tab).
- A change to any other billboard.

## Approaches considered
1. **Run the real `pond.js` in the existing billboard (picked).** Exact look, small glue code; costs more per frame than the current boards.
2. Port it to TypeScript. Matches our code, but redoes about 1,000 lines for the same picture.
3. Play a pre-recorded video. Cheap to run, but a large file and a visible loop.

## Acceptance
The four gates pass; before/after shots (day and night) and a motion recording are on the PR; a blind reviewer prefers the new board at 90% or higher with no regression caused by the change; Noah has seen and approved it before the PR leaves draft.
