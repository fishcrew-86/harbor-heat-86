# Art Gallery "The Overhang" Implementation Plan (#858)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the 34 × 16 m Tideline Art Gallery with three stacked, twisted volumes leaning over the canal, fully walkable, with every place the later heist needs.

**Architecture:** Three `BuildingDef`s stacked by `baseY`, the way `creditTower.ts` stacks its executive floor. Walls, floors and stairs you can touch are axis-aligned, because collision is; the twist is a drawn skin around the straight rooms, so windows become deep slanted openings. Data, exterior and interior live in separate files.

**Tech Stack:** TypeScript, Three.js, headless scenarios (`tsx`), Playwright captures.

**Spec:** `docs/superpowers/specs/2026-12-29-gallery-depot-heists-design.md` (in PR #866), ADR-020, ADR-023, ADR-037

## Global Constraints

- Lot: x −286 to −240, z 56 to 72 on land. Canal is z 72 to 104. The tunnel drain starts at x −234.
- Nothing solid south of z 89 (15 m of clear channel), and nothing lower than y 5.0 between z 82 and 104.
- Levels: ground y 0, first 5.6, second 11.2, roof 16.6.
- Volumes, centre and size: ground (−264, 64) 42 × 16; first (−261, 68) 44 × 22, skin yaw 0.07; second (−266, 72) 24 × 34, skin yaw −0.14.
- Colours from the approved massing: white `0xf2efe8`, warm `0xd9d4c8`, red stair tower `0xd8362a`, cobalt `0x1f4fc4`, yellow `0xf2b51d`; neon pink `0xff3fa4`, cyan `0x26e0ff`, yellow `0xffe14a`.
- ADR-020: public, staff and secure zones; front, side, back and roof entries; cover in public and staff rooms; a carry-out route wide enough for a heavy bag.
- Site ID stays `bldg_art_gallery`; every node name it has today keeps working, and so do the four `gallery_*` placements.
- 165 fps on High on Noah's PC. `npm run verify:spatial` at 0 errors.
- No heist gameplay in this PR.

## Review Focus

- A boat drives the canal under the overhang: it must not hit anything or ground. (Task 1)
- Someone falls or jumps from the overhang or its roof: they land in water or on the quay, never inside a wall. (Task 3)
- A player crosses from one volume to the next on stairs: they still count as inside, and the interior does not blink out. (Task 2)
- The gap between a straight room wall and the twisted skin: nobody can get into it or see daylight through it. (Task 4)
- A save made inside the old gallery: the player reloads somewhere they can stand. (Task 3)

## Files

| File | Responsibility |
|---|---|
| `src/game/data/artGallery.ts` | Rewrite: shells, walls, decks, stairs, elevator, nodes, placements |
| `src/game/data/roomSolids.ts` | Replace the `bldg_art_gallery` furniture list |
| `src/game/render/galleryShell.ts` | New: twisted skins, sawtooth roof, stair tower, quay neon |
| `src/game/render/galleryInterior.ts` | Rewrite: room dressing per level |
| `src/game/render/sceneBuilder.ts` | Two more `dressing` cases |
| `src/game/data/types.ts` | `dressing` gains `'art_gallery_first'` and `'art_gallery_second'` |
| `src/game/harness/galleryScenarios.ts` | New: everything below; the old gallery scenario moves here from `scenarios.ts` |

---

### Task 1: Shells, floors and a clear canal

**Files:** Modify `artGallery.ts`, `types.ts`; create `galleryScenarios.ts`; register it in `scenarios.ts`.

**Interfaces — Produces:**
- `GALLERY_ID = 'bldg_art_gallery'`, `GALLERY_FIRST_ID = 'bldg_art_gallery_first'`, `GALLERY_SECOND_ID = 'bldg_art_gallery_second'`
- `GALLERY_Y = { ground: 0, first: 5.6, second: 11.2, roof: 16.6 } as const`
- `GALLERY_VOLUMES: Record<'ground' | 'first' | 'second', { x: number; z: number; w: number; d: number; yaw: number }>` with the sizes above
- `addArtGallery(city: CityConfig): CityConfig` (unchanged signature)

- [ ] **Step 1: Failing scenario** `gallery (#858): three floors stand on the lot and boats pass under the overhang`. Assert the three building IDs exist at `baseY` 0, 5.6 and 11.2; no collider from `buildSolidColliders(city)` with an ID starting `gal_` or `bldg_art_gallery` has `maxZ > 89`, or overlaps z 82–104 with `minY < 5`; and a boat driven from x −200 to −330 at z 93 arrives with its hull undamaged.
- [ ] **Step 2:** Run `npm run test:scenarios -- "gallery (#858)"`. Expected: FAIL, missing `bldg_art_gallery_first`.
- [ ] **Step 3:** Write the three shells, floor decks (stopping at the walls' inner faces, as #161 requires), two quay posts at (−275, 80) and (−257, 80), and the quay deck z 72.5–81.5 at y 0.
- [ ] **Step 4:** Run the scenario (PASS) and `npm run verify:spatial` (0 errors).
- [ ] **Step 5:** Commit.

### Task 2: Rooms, stairs and elevator

**Files:** Modify `artGallery.ts`, `roomSolids.ts`; test `galleryScenarios.ts`.

**Interfaces — Consumes:** Task 1's IDs and `GALLERY_Y`. **Produces:** `GALLERY_ELEVATOR: ElevatorDef`; walkable rooms below.

| Level | Public | Staff and secure |
|---|---|---|
| Ground | Entrance and shop (north door), sculpture court, atrium with grand stair | Loading room and van-bay door (east), vault |
| First | White hall, neon room, atrium balcony | Restoration studio |
| Second | Great hall over the water, balcony | Director's office, security room |

- [ ] **Step 1: Failing scenario** `gallery (#858): every room can be walked to, by the grand stair, the service stair and the elevator`. Walk each route with `stepAgentOnFoot`, asserting y within 0.15 of the level and `insideBuildingId` starting with `bldg_art_gallery` on every tick, stairs included.
- [ ] **Step 2:** Run it. Expected: FAIL, stalled on the ground floor.
- [ ] **Step 3:** Author partitions, a grand stair through the atrium, a service stair in the red tower (centre −284, 66), the elevator, railings, and the furniture list.
- [ ] **Step 4:** Scenario and `verify:spatial` pass. Commit.

### Task 3: Ways in, ways out and the heist's places

**Files:** Modify `artGallery.ts`; test `galleryScenarios.ts`; remove the old gallery scenario from `scenarios.ts`.

**Interfaces — Produces:** nodes the later PRs read:
- Kept: `front_entry`, `side_entry`, `back_entry`, `roof_entry`, `getaway`, `breach`, `vault`, `counter`, `security_office`, `curator_office`, `mezzanine`, `keycard_hall`, `keycard_offices`, `guard_*`, `camera_*`
- New: `skylight`, `quay_mooring`, `painting_0` to `painting_9`, `shutter_0` to `shutter_3`

- [ ] **Step 1: Failing scenarios:**
  - `gallery (#858): front, quay, van-bay and roof ways in all reach the vault`
  - `gallery (#858): a heavy bag gets from the vault to the van bay in the player's hands`
  - `gallery (#858): with all four shutters shut, every room still reaches a way out` (add a box at each `shutter_*` node to the colliders)
  - `gallery (#858): a boat can stop at the quay and its driver can step ashore`
  - `gallery (#858): falling off the overhang ends in the water or on the quay`
  - `gallery (#858): a save made inside the old gallery loads onto a floor` (old vault spot −261, 0, 68.5)
- [ ] **Step 2:** Run them. Expected: FAIL on missing nodes.
- [ ] **Step 3:** Add nodes with road approaches, the skylight drop onto the second-floor balcony, and the mooring. If no boat can moor, stop and tell Noah: the spec lists it as unverified.
- [ ] **Step 4:** All pass, with `verify:spatial`. Commit.

### Task 4: The outside

**Files:** Create `galleryShell.ts`; modify `sceneBuilder.ts`; test `galleryScenarios.ts`.

**Interfaces — Consumes:** `GALLERY_VOLUMES`. **Produces:** `dressGalleryShell(group: THREE.Group): void`

- [ ] **Step 1: Failing scenario** `gallery (#858): the twisted skins hide the straight walls and leave no gap`. Build the group headlessly; cast rays at each volume from outside at 1 m spacing and assert each hits the skin or a window reveal before any straight wall.
- [ ] **Step 2:** Run it. Expected: FAIL, no skin.
- [ ] **Step 3:** Build skins, slanted window reveals, glazed sawtooth skylights, red tower, cobalt cube, yellow fin, quay neon and the gallery's sign. Neon and windows use `glowsAtNight`; still parts are merged with `mergeStatic`.
- [ ] **Step 4:** Scenario passes. Capture parkway, canal, quay-level and elevated views, day and night, and **show Noah before Task 5**. Commit.

### Task 5: The inside

**Files:** Rewrite `galleryInterior.ts`; modify `sceneBuilder.ts`.

**Interfaces — Produces:** `dressArtGallery(group)`, `dressArtGalleryFirst(group)`, `dressArtGallerySecond(group)`

- [ ] **Step 1:** Dress each level. All artwork is original. White hall bright and long-sighted; neon room dark, lit by its pieces; ten framed paintings at the `painting_*` nodes, each its own mesh so a later PR can remove it.
- [ ] **Step 2:** Capture each room, day and night. Check that it reads as itself without a label, and that cover reads as cover.
- [ ] **Step 3:** Run all `gallery` scenarios. Commit.

### Task 6: Frame rate, review and PR

- [ ] **Step 1:** Compare frame time on `main` and the branch, on the GPU at High, from the parkway, the quay and the great hall. Expected: at or above 165 fps in all three. If not, merge or cull before going on.
- [ ] **Step 2:** Run the four gates.
- [ ] **Step 3:** Blind A/B review, old against new, day and night (rule 7: at least 90%, at most 5 rounds).
- [ ] **Step 4:** Open the PR with `Closes #858`, before and after captures and the review table. Mark it ready once Noah approves.
