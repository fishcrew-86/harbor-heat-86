# Cyber Bench, step 2: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Four Tier 3 parts, each with an extra no lower tier has, built from Scrap Electronics and the Precision Parts that lie with a heist's main loot.

**Architecture:** The extras are flags in `DrillRates` and `JammerRates`, read where the host already decides about jams and holds. The case of Precision Parts is one more thing to take in each robbery, asked for with acts the crew server already passes on.

**Tech Stack:** TypeScript, Three.js, Baku for models, earshot for sounds, the scenario harness.

**Spec:** `docs/superpowers/specs/2026-12-31-cyber-bench-design.md`

## Global constraints

- Tier 3 is better than Tier 2 and has one extra. Any tier can be built straight away.
- Stock tools can still do every heist.
- Nothing needs a new crew server: no new act names, and `taken` stays 5 long.
- `PART_IDS` is append-only.
- Precision Parts are ordinary goods in the bench's drawer: a Raid and a bust leave them.
- All numbers are placeholders until the balance pass.

## Numbers

| Part | Effect | Extra | From |
|---|---|---|---|
| `drill_quiet_3` Submarine Gearbox | time ×1, heard ×0.2 | a jam is silent | 6 scrap, 3 precision |
| `drill_fast_3` Air Turbine | time ×0.5, heard ×1 | keeps its heat, and so its speed, when it is let go of | 6 scrap, 3 precision |
| `jam_long_3` Switchboard Tap | 90 s, at once | wipes a warning that waited until the hold ran out | 6 scrap, 3 precision |
| `jam_repeat_3` Hand Dynamo | 3 holds of 25 s | full again once a job when picked up | 6 scrap, 3 precision |

A case holds 3 Precision Parts in the casino and the precinct, 2 in the Gem Exchange. A jam is heard 18 m off in the vaults and 12 m in the Gem Exchange.

## Review focus

1. **Two players take the case at once:** one gets it, also when two halves of a dropped connection meet again.
2. **A robbery saved before this update is loaded:** the case is there and nothing breaks.
3. **The jammer is picked up before its hold has run out with a warning waiting:** the warning goes on, it isn't wiped.
4. **The Hand Dynamo is picked up twice in one job:** it recharges once.
5. **Hands are full at the vault or the safe:** the case can still be taken, it goes to the drawer.

---

### Task 1: Parts and materials

**Files:** `data/benchParts.ts`, `modes/bench.ts`, `harness/cyberBenchScenarios.ts`

**Produces:** the four ids above; `PartInfo.precision?: number`; `DrillRates.quietJam?`, `DrillRates.safe?`, `DrillRates.keepsHeat?`; `JammerRates.wipes?`, `JammerRates.recharges?`; `BenchSave.precision: number`; `CASE_PARTS: Record<'casino' | 'lockup' | 'gem', number>`; `JAM_HEARD: { vault: 18; gem: 12 }`.

- [ ] Scenario: 6 scrap and 2 precision builds nothing; 6 and 3 builds `drill_quiet_3` and leaves 0 and 0; a save without `precision` loads as 0, one with -2 as 0. Fails, implement, passes, commit.

### Task 2: The four extras

**Files:** `sim/jammer.ts`, `sim/vaultHeist.ts`, `sim/storeHeist.ts`, `sim/robberyBase.ts`, `sim/vaultRobbery.ts`, `sim/storeRobbery.ts`, `harness/tier3Scenarios.ts`

**Produces:** `wipeWarning(alarm): boolean` (host only, called on the tick a hold ends); `JammedAlarm.charged?: number`, the holds already used when it was recharged.

- [ ] Scenarios, casino, precinct and Gem Exchange: a stock drill's jam alerts a guard in range and not one beyond it; `drill_quiet_3`'s alerts nobody; `drill_fast_3` keeps its heat when it is let go of, and `drill_fast_2` cools.
- [ ] Scenarios: `jam_long_3` with a tripped warning ends quiet, `jam_long_2` goes on counting, picking it up early goes on counting; `jam_repeat_3` holds three times, recharges once on pick-up, and not a second time. Implement, pass, commit.

### Task 3: The case of Precision Parts

**Files:** as Task 2, plus `harness/vaultHeistScenarios.ts` only if a count there changes.

**Produces:** `partsTaken?: boolean` in both robberies' state; act `{ do: 'take', i: def.loot.length }` in a vault and `{ do: 'safe', i: 1 }` in the Gem Exchange; grant kind `parts`; `VaultHeist.caseShelf: Spot`, the shelf no bag stands on.

- [ ] Scenarios: taken once, by whoever asks first, also with full hands; not before the bar door or safe is open; there again after the restock; `receive` keeps it taken; an old save has it. Co-op: a guest takes it and the host doesn't get it.
- [ ] Implement, pass, commit.

### Task 4: The bench, the models and the sounds

**Files:** `sim/cyberBench.ts` (`SPOTS`), `render/benchParts.ts`, `render/cyberBenchRig.ts`, `render/vaultHeistFx.ts`, `render/storeHeistFx.ts`, `audio/benchSounds.ts`, `audio/drillSound.ts`, `art/baku/benchParts.js`, `art/baku/cyberBench.js`, `art/sounds/bench.py`

The tray gets two rows: Tiers 1 and 2 behind, and each path's Tier 3 in a double place in front of its own two. Precision Parts get a bin on the left, like the scrap's on the right, and fly over too while a Tier 3 part is built.

- [ ] Scenario: the hand reaches every spot and builds `jam_long_3` at the bench.
- [ ] Models, sounds, in-game pictures, listening checks, commit.

### Task 5: Gates and review

- [ ] `npm run typecheck`, `npm run verify:spatial`, `npm run build:bundle`, the `(#24)`, vault heist, jewelry and freight scenarios. Blind review of the parts, the case and the sounds. Pictures and sound clips in the PR.
