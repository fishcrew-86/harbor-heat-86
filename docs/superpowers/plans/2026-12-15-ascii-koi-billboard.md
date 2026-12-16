# ASCII Koi Billboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show the live ASCII Koi pond on the Royal Harbor Casino billboard.

**Architecture:** The upstream engine is vendored untouched. `koiPond.ts` wraps it with game-time stepping and timed events, and has no three.js dependency so scenarios can test it. `asciiBillboard.ts` gets a second animator that draws the pond between the existing ad bars.

**Tech Stack:** TypeScript, three.js `CanvasTexture`, vendored vanilla JS.

**Spec:** `docs/superpowers/specs/2026-12-15-ascii-koi-billboard-design.md`

## Global Constraints

- `pond.js` stays byte-for-byte upstream, from commit `ed90b6eea0922a10c6e9ad5550ba8b25e042bde3`.
- Palette: water `#0d1315`, ink `#ebe6dc`, accent `#e8784f`, koiLight `#ece6da`, koiDark `#3a3632`, dark `true`.
- Events every 20 s, alternating feed then paw. Drawing capped at 12 fps.
- No new npm dependencies or web fonts: the engine falls back to the system monospace font.
- The other six billboards draw exactly as before.
- Never commit captures. The PR stays a draft until Noah approves the result.

## Review Focus

1. Joining late or returning to a hidden tab (game time jumps by minutes): the pond moves on at most 0.25 s, with no freeze. Task 1.
2. Game time going backwards (session reset): the pond carries on from where it was. Task 1.
3. Paused game (time does not move): the pond holds still and fires no events. Task 1.
4. A time step that lands exactly on an event: it fires once, not twice. Task 1.
5. System fallback font: glyphs stay inside their cells and none show as empty boxes. Task 3 captures.

---

### Task 1: Vendored engine and `KoiPond` wrapper

**Files:**
- Create: `src/vendor/ascii-koi/pond.js`, `src/vendor/ascii-koi/LICENSE` (upstream copies)
- Create: `src/vendor/ascii-koi/README.md` (source URL, commit, "do not edit")
- Create: `src/game/render/koiPond.ts`
- Test: `src/game/harness/scenarios.ts`

**Interfaces:**
- Consumes: global `AsciiKoi.createPond(opts)`, set by importing `pond.js` for its side effect. Uses its `size(w, h)`, `reset()`, `seek(T)`, `feed(x, y)`, `paw(x, y)`, `fish` and `food`.
- Produces:
  - `KOI_EVENT_SEC = 20`, `KOI_MAX_STEP_SEC = 0.25`
  - `interface KoiEvent { at: number; kind: 'feed' | 'paw'; u: number; v: number }` (`u`, `v` are fractions of the pond)
  - `koiEventsBetween(from: number, to: number): KoiEvent[]`, covering `from < at <= to`
  - `class KoiPond { constructor(canvas: HTMLCanvasElement, width: number, height: number, dpr: number); readonly time: number; advanceTo(elapsedSec: number): KoiEvent[] }`

- [ ] **Step 1: Copy the engine and licence** with `gh api` at the pinned commit. Run `git hash-object` on each and compare with the upstream tree's blob SHA. Expected: they match. Add `src/vendor/ascii-koi/* -text` to `.gitattributes` so line endings stay put.

- [ ] **Step 2: Write the failing scenario** `casino koi billboard (#282): the pond keeps game time, never races to catch up, and alternates feeding and paw`. Pass a stub canvas whose `getContext` returns a `Proxy` with no-op methods. Assertions:

```ts
expect(koiEventsBetween(0, 20).map((e) => e.kind).join() === 'feed', 'first event is a feeding at 20 s');
expect(koiEventsBetween(20, 40).map((e) => e.kind).join() === 'paw', 'an event on the boundary fires once, then the paw');
expect(koiEventsBetween(0, 80).every((e) => e.u >= 0.2 && e.u <= 0.8 && e.v >= 0.25 && e.v <= 0.75), 'events land well inside the board');
const pond = new KoiPond(stubCanvas(), 840, 348, 1);
pond.advanceTo(5000); // first call only sets the baseline
expect(pond.time === 0, 'joining late does not fast-forward');
pond.advanceTo(5000.1);
expect(Math.abs(pond.time - 0.1) < 1e-6, 'follows game time');
pond.advanceTo(5600);
expect(Math.abs(pond.time - 0.35) < 1e-6, 'a long gap moves it on by at most 0.25 s');
pond.advanceTo(5600);
pond.advanceTo(10);
expect(Math.abs(pond.time - 0.35) < 1e-6, 'a pause or a clock reset holds it still');
const seen: string[] = [];
for (let s = 10; s <= 51; s += 0.1) seen.push(...pond.advanceTo(s).map((e) => e.kind));
expect(seen.join() === 'feed,paw', `expected feed,paw, got ${seen.join()}`);
```

- [ ] **Step 3: Run it.** `npm run test:scenarios -- "casino koi"`. Expected: fails because `koiPond` does not exist.

- [ ] **Step 4: Implement `koiPond.ts`.** Each `advanceTo` adds `clamp(elapsedSec - last, 0, KOI_MAX_STEP_SEC)` to `time`, runs the events in that span at `u * width`, `v * height`, then calls `seek(time)`. A step of 0 skips the seek. Event positions come from a fixed hash of the event number, not `Math.random`.

- [ ] **Step 5: Run** the scenario again, then `npm run typecheck`. Expected: PASS and 0 errors.

- [ ] **Step 6: Commit** `Add the ASCII Koi engine and a game-time wrapper (#282)`.

### Task 2: Pond on the casino billboard

**Files:**
- Modify: `src/game/render/asciiBillboard.ts`

**Interfaces:**
- Consumes: `KoiPond` from Task 1.
- Produces: theme `'koi_pond'` in `AsciiAnimalTheme`; `interface BillboardAnimator { readonly texture: THREE.CanvasTexture; update(elapsedSec: number): void }`, implemented by `AsciiBillboardAnimator` and the new `KoiPondAnimator`.

- [ ] **Step 1: Capture "before"** by day and night, from a straight-on street pose and an angled pose: `npm run look -- scene --gpu --hide-hud --hour 13 --view pose:<street> --view pose:<angled> --out agent-captures/koi-before`, then again with `--hour 23`. The board's centre is at x 58, y 16.5, z -146.35, facing +z. Note the poses in the PR draft for reuse.

- [ ] **Step 2: Extract the ad bars** (step 6 of `renderFrame`) into `drawAdBars(g: CanvasRenderingContext2D, w: number, h: number, scale: number, spec: AsciiBillboardSpec, pal: ThemePalette): void`. `scale` multiplies bar heights and font sizes. Existing boards pass 1.

- [ ] **Step 3: Add `KoiPondAnimator`.** The board canvas is 1160x600 (twice the old one) and `drawAdBars` uses scale 2. The pond draws to its own 1160x480 canvas, 840x348 logical units, and is copied in below the headline bar. It keeps the 12 fps cap and the existing scanlines. The `koi_pond` palette is the `koi` palette with `bg: '#0d1315'`.

- [ ] **Step 4: Switch the `bldg_north_east` spec** to `theme: 'koi_pond'` and pick the animator by theme in `buildAsciiBillboards`. Leave the Night Market on `'koi'`.

- [ ] **Step 5: Run** `npm run typecheck`, `npm run build` and the "casino koi" scenario. Expected: all pass.

- [ ] **Step 6: Commit** `Run the ASCII Koi pond on the casino billboard (#282)`.

### Task 3: Tune, measure and prove it

**Files:**
- Modify: `src/game/render/asciiBillboard.ts` (logical pond width and frame cap only)

- [ ] **Step 1: Capture "after"** with Task 2's poses and hours. Try logical widths 580, 840 and 1000 and keep the one whose koi read best from the street pose. Check that glyphs stay in their cells and none are empty boxes.

- [ ] **Step 2: Measure** the average and worst `KoiPondAnimator.update` time over 60 s in the real browser on the GPU, with temporary timing code. Raise the cap to 24 fps only if the average drawn frame takes 2 ms or less. If it is over 4 ms at 12 fps, reduce the logical width. Remove the timing code and put the numbers in the PR.

- [ ] **Step 3: Record motion** of the old and new board from the street pose, at least 45 s of game time so a feeding and a paw both appear.

- [ ] **Step 4: Run all four gates:** `npm run typecheck`, `npm run verify:spatial`, `npm run build`, `npm run test:scenarios`. Expected: all pass.

- [ ] **Step 5: Blind review** (AGENTS.md rule 7): a fresh reviewer gets only the captures, labelled X/Y at random. Ask which board looks more like a living koi pond, and whether nearby views are the same or worse. Pass is 90% or higher with no regression; stop after 5 rounds.

- [ ] **Step 6: Commit and push, then fill in the PR:** template, before/after shots, recording, timings and the review table. Leave it a draft and show Noah the result.
