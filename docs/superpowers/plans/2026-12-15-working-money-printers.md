# Working Money Printers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Small, Medium and Huge money printers you can buy, place, watch, collect from, pick up and lose, replacing the racks (#287).

**Architecture:** One `PrinterState` object holds a printer's cash and today's count. The saved record (placed, stowed, hidden or
loose) and the world item share that same object, so they can't disagree. Rules live in a new pure module, `modes/printers.ts`.
`simulation.ts` handles input and item moves, and the renderer reads the state.

**Tech Stack:** TypeScript, Three.js, the headless scenario harness (`npm run test:scenarios`).

**Spec:** `docs/superpowers/specs/2026-12-15-placeable-printers-design.md` (PR 1 section)

## Global Constraints

- Small: $1,500 Dirty, 1 power, $1,000 Daily Max, floor or bench. Medium: $10,000, 2, $2,500, floor. Huge: $36,000, 4, $6,000, floor.
- A printer fills its Daily Max in 360 s of play, wherever the player is and whether or not the day clock runs.
- Power Limit 4 / 8 / 14 by tier, given in placed order. One that doesn't fit stays off.
- Tap `[E]` collects on release. Holding 0.6 s picks up. Never both.
- Printers are illicit and bulk. Raids take placed and stowed ones, not hidden ones.
- Interim shop: `[U]` menu, only inside your own hideout. The Power Cooler isn't sold in this PR.
- Four gates pass, plus AGENTS.md rules 7 and 8.

## Review Focus

- Tapping `[E]` near a printer without looking at it: must not pick it up. (Task 2)
- Walking or turning away while holding `[E]`: cancels, with no pickup or collect. (Task 2)
- Holding `[E]` with full hands: the printer stays put with its cash. (Task 2)
- Dropping a printer with `[G]` in the hideout instead of placing it: keeps its cash. (Task 3)
- Moving to a new hideout: printers come along packed in the Placeable Inventory with their cash inside, ready to place again. (Task 3)

## Files

- Create `src/game/modes/printers.ts`: printer rules and the old-rack refund.
- Create `src/game/render/printerMeshes.ts`: the three models, bill pile and status light.
- Modify `data/types.ts`, `data/itemConfig.ts`, `data/economyConfig.ts`, `data/hideoutCatalog.ts`: new kinds and state; racks removed.
- Modify `modes/economy.ts`: call the printer tick and day reset; remove racks.
- Modify `sim/simulation.ts`, `sim/itemSystem.ts`, `index.ts`: buying, aiming, hold input, saving, raids.
- Modify `render/hud.ts`, `render/entityMeshes.ts`, `render/placementPreviewMesh.ts`, `render/sceneBuilder.ts`.
- Modify `harness/agentHarness.ts`, `harness/commands.ts`, `harness/scenarios.ts`, `docs/AGENT_PLAYTEST.md`, `README.md`.

---

### Task 1: Printer rules, buying and printing; racks removed

**Interfaces (produces):**
- `types.ts`: `PrinterKind = 'printer_small' | 'printer_medium' | 'printer_huge'` (added to `ItemKind`);
  `PrinterStatus = 'printing' | 'full' | 'daily_max' | 'no_power'`;
  `PrinterState { stored: number; printedToday: number; status: PrinterStatus }`.
  Optional `printer?: PrinterState` on `ItemEntity`, `PlacedHideoutItem`, `PlaceableInventoryItem` and `hiddenItems` entries.
  `CareerEconomyState.loosePrinters: { kind; value; printer }[]`.
- `itemConfig.ts`: `PRINTER_CATALOG: Record<PrinterKind, { label; costDirty; power; dailyMax; floorOnly }>`.
- `printers.ts`: `isPrinter(kind): kind is PrinterKind`, `newPrinterState(): PrinterState`,
  `tickPrinters(state, dt, pushEvent): void`, `resetPrinterDay(state): void`,
  `refundLegacyRacks(state): number`.
- `simulation.ts`: `hideoutBuyPrinter(kind: PrinterKind): void`. Harness: `menu('buy_printer:<kind>')`.

- [ ] Write scenarios (fail first): `printers: buy, place, print to the Daily Max, and again after day rollover`;
  `printers: keep printing in the Outskirts`; `printers: over the Power Limit stays off until power frees up`;
  `printers: old racks are refunded once`. Key assertions: Small after 360 s has `stored` 1000 and `printedToday` 1000; two
  Mediums and a Small on tier 1 leave the Small at `no_power`; a save with one of each rack, printer `outputReady` 2 and bench
  `outputReady` 1 adds 4500 + 5200 + 3200 + 2×1500 + 9500 = 25,400 to the stash, and 0 the second time.
- [ ] Implement, deleting `RACK_CATALOG`, `buyHideoutRack`, `updateRacks`, `brownoutTimer` and `maxRacks`, and both `racks:` scenarios.
- [ ] `npm run typecheck` and `npm run test:scenarios -- --serial printers` pass. Commit.

### Task 2: Look, collect and pick up

**Interfaces:**
- `PlayerInput.interactHeld: boolean` (E is down).
- `SimSnapshot.printerCard: { name; status; printedToday; dailyMax; stored; holdProgress } | null`.
- `tryPickupNearestItem(agent, items, maxRange?, skip?: (item) => boolean)`; placed printers are skipped.

- [ ] Write scenario (fail first): `printers: tap collects, hold picks up, never both`. Tap moves exactly `floor(stored)` to
  `dirtyCash` and leaves the printer placed. Holding 0.7 s puts it in hand with `stored` unchanged and `dirtyCash` unchanged.
  Also covers the first three Review Focus lines.
- [ ] Implement in `simulation.ts` before any other hideout `[E]` action, after doors.
- [ ] Scenario passes. Commit.

### Task 3: Never lose a printer, except to the police

- [ ] Write scenarios (fail first): `printers: placed, stowed, carried and hidden survive a reload with their cash` (real save
  round trip through a fake `localStorage`, total printers and cash unchanged); `printers: a raid takes placed and stowed, not
  hidden`; `printers: dropping one or moving hideout keeps its cash`.
- [ ] Implement: `loosePrinters` is derived from world items at the end of each tick and after each hideout action, and goes to the
  Placeable Inventory on load. Printing progress saves every 5 s. A held printer hides only at the safe.
- [ ] Scenarios pass. Commit.

### Task 4: Models, card and shop

- [ ] `createPrinterModel(kind): { root: THREE.Group; sync(printer: PrinterState | undefined): void }`: 1980s desktop, floor copier
  and print-shop press, in the spec's sizes. Bills scale with `stored / dailyMax`. Light: green printing, amber full or Daily
  Max, red no power, unlit when not placed.
- [ ] HUD card, `[U]` menu section `MONEY PRINTERS`, and the box ghost in each printer's size.
- [ ] Check it in real captures with `npm run look`, day and night. Commit.

### Task 5: Verify

- [ ] Four gates pass.
- [ ] Before and after captures, and a blind review (rule 7). Fill in the PR and push. Leave it a draft for Noah.
