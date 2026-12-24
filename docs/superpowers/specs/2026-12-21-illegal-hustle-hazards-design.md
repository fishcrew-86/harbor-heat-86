# Illegal Side-Hustle Hazards — Design Spec

**Date:** 2026-12-21
**Status:** Proposed (until the crew agrees)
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

### Hazard A — Radar Ceiling (`> 65 m` AGL; `110 m` with Forged Manifest)
- **Rule:** While carrying `smuggle_crate` cargo in an airborne plane, climbing above **65 m above ground/water** enters Harbor Air Control radar coverage.
- **Feedback:** HUD warning (`RADAR LOCK` + pulsing amber indicator) and audio ping with a **4.0 s grace window** to dive back under the beam.
- **Consequence:** Staying above the ceiling past 4.0 s **tags the player's tail number**, adds **+1 Heat** (capped per sweep with a 15 s cooldown), and flags `airstripHot = true` on the active run so police cruisers stage and wait at the County Airstrip on return.
- **No mandatory manifests for legal cargo:** Legal cargo flights require **zero** manifests or ATC clearance (avoiding unnecessary paperwork friction). Instead, players can purchase a late-game **Forged Manifest** hangar upgrade that raises the smuggling radar ceiling from **65 m → 110 m** AGL.
- **Gameplay payoff:** Forces low-altitude wave-skimming over the harbor and bridges early on — directly pairing with **Cargo Weight (`#441`)** where a heavily loaded plane climbs and banks slower — and gives smugglers a meaningful late-game altitude unlock.

### Hazard B — Upfront Collateral (`$3,500`, No Free Restocks)
- **Rule:** Accepting a 2-crate smuggling run at a hangar office requires **`$3,500`** up front (Dirty Cash preferred, Clean Cash accepted if Dirty is short). A pilot who can't cover it can't take the run:
  - **`$2,000` crate deposit:** the cost of the run, not returned.
  - **`$1,500` damage deposit:** returned when the plane lands safely back at the County Airstrip, or when the run ends without a crash. A crash uses it up.
- **Sea/Crash loss:** Crates dropped into the sea or destroyed in a plane crash are **not** replaced for free.
  - **Anti-soft-lock:** The hangar office offers a paid **Re-buy Crate (`$1,000`)** or **Abandon Run (forfeit deposit)** so players can never get permanently stuck.
- **Reloading isn't a loss:** Reloading or reconnecting within two real hours resumes the session, so the run carries on with its crates, deposit, escrow, radar tag and `airstripHot`. All of these are saved. Nothing has to be bought again. After two hours or more away, the run is cancelled and the crate deposit is lost, the same as abandoning it. The damage deposit comes back.
- **Balance:** On a successful 2-crate daylight run (`$12,000` Dirty), net profit is `$10,000` Dirty (before laundering cut). Curfew runs keep the bonus payout — rewarded for facing tighter patrols.

### Hazard C — Return-to-Base Payout Split & Crash Recovery Fine
- **Rule:** Split payout per delivered crate into:
  - **60% immediate** (`$3,600` Dirty base) on landing/dropping at the island pad.
  - **40% completion bonus** (`$2,400` Dirty base) held in escrow until the pilot **touches down safely back at the County Airstrip** (or survives escaping any airstrip Heat).
- **Crash penalty:** If the plane crashes to `0 HP` during an active run, the **Coast Guard / tow recovery fine (`$1,500`)** takes the damage deposit, and the escrow is forfeited, rather than a free fast-travel recovery. The fine is always covered, so it never becomes debt.

### Hazard D — Offshore Coast Guard Patrol Boats & Spotlights
- **Rule:** Visible **Coast Guard patrol boats** with sweeping searchlights circle deterministic arcs offshore near the active island drop pads (`speed` and `coneRadius` read from `TownClock` / `elapsedSec` — no `Math.random()`). No rival interceptor planes are needed at MVP; surface boats + radar tail-tagging keep the threat readable from the air and tied directly to the airstrip return.
  - **Daytime:** Wide patrol arc (generous ~25 s safe drop window per loop).
  - **Night Curfew (higher `deliveryPay` bonus):** Tighter, faster sweep (~12 s safe window) with high-contrast sweeping spotlight beams over the water.
- **Consequence:** Dropping or carrying a crate into a boat's active spotlight cone raises **+1 Heat**, logs an Exposure tick, tags the tail number, and sets `airstripHot = true` so police wait at the airstrip on return.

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
  - Constants: `SMUGGLE_DEPOSIT = 2000`, `DAMAGE_DEPOSIT = 1500`, `RADAR_CEILING_M = 65`, `FORGED_MANIFEST_CEILING_M = 110`, `RADAR_GRACE_SEC = 4`, `DROP_ESCROW_SHARE = 0.4`, `CRASH_RECOVERY_FINE = 1500`.
  - Pure deterministic helpers:
    - `sampleCoastGuardCone(dropSiteId, elapsedSec, inCurfew)`
    - `isInsideSweepCone(pos, cone)`
    - `stepRadarCeiling(state, altAglM, carryingCargo, hasForgedManifest, dt)`
    - `splitSmugglePayout(basePay)` -> `{ immediate, escrow }`
- **Tests:** `src/game/harness/smuggleHazardsScenarios.ts` (auto-discovered once `#446` lands).
- **Thin wiring in Queue 1:**
  - `src/game/sim/simulation.ts`: deposit check on `tryTakeSmuggleRun`, radar tick in flight loop, escrow release on County Airstrip touchdown, Coast Guard cone check in `tickAirDrops` / `tickSmuggleRun`.
  - `src/game/render/hud.ts`: compact `RADAR` warning chip when `radarGraceLeft < 4`, escrow badge on the smuggling objective card.
  - `src/game/render/sceneBuilder.ts` (optional follow-up): simple animated searchlight cone over the water at the active island drop.

---

## 5. Acceptance Criteria

1. Taking a smuggling run deducts `$3,500` (or refuses with clear message when short): a `$2,000` crate deposit, and a `$1,500` damage deposit that comes back unless the plane crashes.
2. Legal cargo flights require zero manifests or ATC clearance.
3. Flying above `65 m` AGL (`110 m` with the late-game **Forged Manifest** hangar upgrade) with cargo shows a 4 s radar warning; failing to descend tags the tail number, adds Heat, and stages police cruisers at the County Airstrip on return.
4. Reloading mid-run within two real hours resumes it with the same crates, deposit, escrow and radar tag; after two hours or more, the run is cancelled and the crate deposit lost.
5. Dropping a crate in the sea does **not** restock it for free; re-buy or abandon works cleanly with zero soft-locks.
6. Delivering pays 60% immediately and releases the remaining 40% upon safe landing at the County Airstrip; crashing costs the `$1,500` damage deposit and the escrow, and never adds debt.
7. Offshore Coast Guard patrol boats sweep visible spotlight cones around drop islands, and Night Curfew tightens the sweep for genuine risk-reward.
8. All 4 CI gates (`typecheck`, `verify:spatial`, `build`, `test:scenarios`) pass.
