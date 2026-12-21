# Illegal Side-Hustle Hazards — Design Spec

**Date:** 2026-12-21
**Status:** Proposed
**Scope:** Bush-Plane Smuggling (`#6`, `#256`, `#257`) + generalization to Street Orders (`#3`) and other illegal loops

---

## 1. Design North Star

Right now, illegal side hustles pay Dirty Cash with very little real risk during execution — for example, bush-plane smuggling costs `$0` to accept, flies at any altitude unchallenged, pays `$6,000+` per crate automatically when dropped near the pad, and even restocks lost ocean crates for free.

Every illegal loop must earn its payout through **three tension pillars**, while honoring **Play Your Way** (zero soft-locks, zero forced cross-loop dependencies, no unfair insta-kills):

1. **Skin in the game:** Upfront collateral or entry cost so losing cargo actually hurts.
2. **Active execution pressure:** Real hazards you have to fly/drive/sneak around while doing the job.
3. **Extraction stakes:** Completing the drop isn't an instant safe teleport — getting home (or avoiding the sweep) matters.

---

## 2. Bush-Plane Smuggling Hazards (Priority 1)

All four hazards build purely on systems already in `main` (`heat`, `exposure`, `perception.ts`, `deliveryPay`, `cargoWeight.ts` in `#441`, `planePhysics.ts`).

### Hazard A — Radar Ceiling (`> 65 m` AGL)
- **Rule:** While carrying `smuggle_crate` cargo in an airborne plane, climbing above **65 m above ground/water** enters Harbor Air Control radar coverage.
- **Feedback:** HUD warning (`RADAR LOCK` + pulsing amber indicator) and audio ping with a **4.0 s grace window** to dive back under the beam.
- **Consequence:** Staying above 65 m past 4.0 s adds **+1 Heat** (capped per sweep with a 15 s cooldown) and flags `airstripHot = true` on the active run so a police cruiser waits near the County Airstrip apron on return.
- **Gameplay payoff:** Forces low-altitude wave-skimming over the harbor and bridges — directly pairing with **Cargo Weight (`#441`)** where a heavily loaded plane climbs and banks slower.

### Hazard B — Upfront Collateral (`$2,000` Buy-In, No Free Restocks)
- **Rule:** Accepting a 2-crate smuggling run at a hangar office requires a **`$2,000` deposit** (Dirty Cash preferred, Clean Cash accepted if Dirty is short).
- **Sea/Crash loss:** Crates dropped into the sea or destroyed in a plane crash are **not** replaced for free.
  - **Anti-soft-lock:** The hangar office offers a paid **Re-buy Crate (`$1,000`)** or **Abandon Run (forfeit deposit)** so players can never get permanently stuck.
- **Balance:** On a successful 2-crate daylight run (`$12,000` Dirty), net profit is `$10,000` Dirty (before laundering cut). Curfew runs keep the bonus payout — rewarded for facing tighter patrols.

### Hazard C — Return-to-Base Payout Split & Crash Recovery Fine
- **Rule:** Split payout per delivered crate into:
  - **60% immediate** (`$3,600` Dirty base) on landing/dropping at the island pad.
  - **40% completion bonus** (`$2,400` Dirty base) held in escrow until the pilot **touches down safely back at the County Airstrip** (or survives escaping any airstrip Heat).
- **Crash penalty:** If the plane crashes to `0 HP` during an active run, the player eats a **Coast Guard / tow recovery fine (`$1,500`)** plus escrow forfeiture rather than a free fast-travel recovery.

### Hazard D — Offshore Coast Guard Patrol Sweep
- **Rule:** One patrolling cutter/searchlight sweeps a deterministic arc around the active island drop pad (`speed` and `coneRadius` read from `TownClock` / `elapsedSec` — no `Math.random()`).
  - **Daytime:** Wide patrol arc (generous ~25 s safe drop window per loop).
  - **Night Curfew (higher `deliveryPay` bonus):** Tighter, faster sweep (~12 s safe window).
- **Consequence:** Dropping or carrying a crate into the active sweep cone raises **+1 Heat**, logs an Exposure tick, and sets `airstripHot = true`.

---

## 3. Generalization to Other Illegal Hustles

| Loop | Skin in the Game | Active Pressure | Extraction Stakes |
|---|---|---|---|
| **Street Orders (`streetOrders.ts`, `#3`)** | Buyer patience timer; failed orders drop neighborhood trust | Curfew patrol sweeps near alley dead-drops (`DEAD_DROPS`) | Exposure-scaled sting/ambush chance when delivering in high Heat |
| **Big Scores (`heistEngine.ts`, `#20`)** | Utility tool cost / prep time | `onFootAI.ts` guards, cameras, Search Zones | Escaping lockdown bridges with heavy bags (`cargoWeight.ts`) |
| **Front Laundering (`#21`)** | Already has daily cap & raid chance | Raid risk scales with Heat 1–2; refused at Heat 3+ | Hold front or lose unlaundered drop |

---

## 4. Module & Integration Plan

Keep all hazard state and pure rules inside **one standalone module** to stay conflict-free:

- **New file:** `src/game/sim/smuggleHazards.ts`
  - Constants: `SMUGGLE_DEPOSIT`, `RADAR_CEILING_M = 65`, `RADAR_GRACE_SEC = 4`, `DROP_ESCROW_SHARE = 0.4`, `CRASH_RECOVERY_FINE = 1500`.
  - Pure deterministic helpers:
    - `sampleCoastGuardCone(dropSiteId, elapsedSec, inCurfew)`
    - `isInsideSweepCone(pos, cone)`
    - `stepRadarCeiling(state, altAglM, carryingCargo, dt)`
    - `splitSmugglePayout(basePay)` -> `{ immediate, escrow }`
- **Tests:** `src/game/harness/smuggleHazardsScenarios.ts` (auto-discovered once `#446` lands).
- **Thin wiring in Queue 1:**
  - `src/game/sim/simulation.ts`: deposit check on `tryTakeSmuggleRun`, radar tick in flight loop, escrow release on County Airstrip touchdown, Coast Guard cone check in `tickAirDrops` / `tickSmuggleRun`.
  - `src/game/render/hud.ts`: compact `RADAR` warning chip when `radarGraceLeft < 4`, escrow badge on the smuggling objective card.
  - `src/game/render/sceneBuilder.ts` (optional follow-up): simple animated searchlight cone over the water at the active island drop.

---

## 5. Acceptance Criteria

1. Taking a smuggling run deducts `$2,000` (or refuses with clear message when short).
2. Flying above `65 m` AGL with cargo shows a 4 s radar warning and adds Heat only if the pilot fails to descend.
3. Dropping a crate in the sea does **not** restock it for free; re-buy or abandon works cleanly with zero soft-locks.
4. Delivering pays 60% immediately and releases the remaining 40% upon safe landing at the County Airstrip.
5. Night Curfew tightens the Coast Guard sweep cone, creating genuine risk-reward for the curfew bonus.
6. All 4 CI gates (`typecheck`, `verify:spatial`, `build`, `test:scenarios`) pass.
