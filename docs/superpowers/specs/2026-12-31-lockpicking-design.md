# Lockpicking: make #901 part of the street (#885)

**Status:** proposed. Noah picked approach B on 2026-12-30; the numbers and details below are Claude's proposals.

## Why
#901 has a good lock but no tension: nobody reacts to you picking it. The feeling to aim for is **nerves**: working by touch while you watch the street. Research: `the_architecture_of_the_click…` (Noah's lockpicking article) and principles 1, 3, 4 and 5 of `fun-is-not-a-feature-game-science.md`.

## Approaches
- **A. Tune #901 only** (speed, slips, memory). Quickest, but the street still ignores you.
- **B. Tune it and connect it to the street.** Picked.
- **C. B plus raking** (scrub the mouse: fast, noisy, ordinary locks only). A possible later PR.

## What stays from #901
The pins and how they feel, one lock for cars and tills, real time, hold right click to look round, `[G]` as the loud way, the friend's pose, the sounds and the model.

## What changes
1. **People notice.** A new gradual sight in `perception.ts`, beside `mask`: about 3 s in view fills it, then a civilian phones it in and a police officer acts at once. It drains when they can't see you or you stop. It works with or without a mask, and never adds to the mask's own rate. A dead clerk's till counts too.
2. **Quicker.** Starting values: `LIFT_PX` 200, `SET_SEC` 0.18, `TURN_SEC` 0.35. Simulated with 3 / 4 / 5 pins: about 4-6 / 6-8 / 8-11 s. Pin counts and level widths stay the same. Tune by hand afterwards.
3. **A slip escalates.**
   - First slip: a scrape. People within 8 m turn to look, which is not a report by itself. The last pin you set drops.
   - Second slip on a car: its alarm, as now. The lock closes.
   - Second slip at a till: every pin drops with a clatter heard within 25 m, and you can carry on.
   - The count stays with that lock until it opens or the second slip happens, so stepping away doesn't wipe it.
4. **The lock remembers.** The same lock keeps its pin order and heights for the session. Set pins drop when you let go.
5. **Framing.** Lean in to the lock over 0.25 s, and back out on opening, stopping or alarm. The cutaway sits in the car's front door, below the window, or in the shop's cash register, with its plug pointing inward: lock on the right, street or shop on the left. The camera stands about 50° round from the lock's axis: from nearer the axis the front plate hides the first pin.
   - Holding right click still turns your head from there.
   - The lock, glove and prompt must not overlap the minimap.
   - It must work on both sides of every lockable car and at every till, with no wall or body in the lens.
6. **Lookouts.** No new controls. Being noticed is what gives a friend something to watch for.

## Co-op
Witnesses run only on the host. Today the host checks only its own player for masks, so a guest picking a lock would go unseen. The host must also check friends whose `pickingLock` is set, and the report must reach that guest. If that needs new server messages, say so on the PR before building it.

## Not in this
Ring or sweet-spot puzzles, breakable picks, skill levels, raking, vault or safe locks, payout changes.

## This would be a failure if
Players stare at the lock until it opens, a slip feels random, or ordinary cars become a chore.

## Done when
- Scenarios cover: seen for 3 s is reported; hidden or stopped early is not; first and second slip on a car and a till; the same pins after walking away; a guest is noticed.
- The scripted hand opens a 3-pin lock in under 6 s.
- Blind review passes for framing (day, night, till) and for "is the street still in view".
- Noah has picked a car and a till by hand and listened to the sounds.

## Left to the builder
Exact camera numbers, the scrape and clatter sounds, how a person turns to look, and where the slip count lives.
