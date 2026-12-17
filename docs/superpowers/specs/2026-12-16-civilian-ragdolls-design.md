# Civilian Physics and Ragdolls

- **Status:** Design, waiting for Noah's approval before the plan
- **Date:** 2026-12-16
- **Builds on:** pedestrians (#251, #64), street-prop physics (#115), aiming and shooting, ambient traffic (#165)

Each decision is marked **(Noah)** where Noah made it, and **(proposed)** where it is the designer's call and open to correction.

## Intent

Noah asked for civilian physics and ragdolls for when civilians are hit by objects, shoved, shot or run over. Today bullets pass through all 50 of them and cars drive through anyone who doesn't dodge in time, so the liveliest part of the city ignores the player.

## Goals

1. A civilian reacts physically to four things: a shove, flying street debris, a bullet and a vehicle.
2. The reaction matches the hit: its direction, its strength and the body part struck.
3. Civilians have health. One hit does not kill, unless it is a headshot or a car at high enough speed. **(Noah)**
4. Survivors get up and carry on. The dead are replaced without pop-in.
5. Everything is decided in the host's simulation, so scenarios can test it and #25 can sync it later.

## Non-goals (later issues)

- Crowd reactions: fleeing gunfire, panic, calling the police, witnesses.
- Ragdolls for players, police, gangs or drivers. The ragdoll module must not assume a civilian, so #47 can reuse it.
- Throwing items, melee weapons, looting, or carrying bodies.
- Sending ragdolls between players. That lands with #25; this work only keeps the state host-owned and compact.
- Ambulances and passers-by who help.

## Anti-goals (failing even if it technically works)

- Bodies that jitter, stretch, explode, sink into the ground or pass through walls.
- A living civilian stuck lying down, stuck in a road, or walking in the road after getting up, beyond the shortest way back to a sidewalk.
- Someone vanishing or appearing in plain sight.
- A visible pop when a walking civilian turns into a ragdoll, or a ragdoll into someone getting up.
- A frame-rate cost players notice.
- Gore. Reuse the gun's existing small red hit burst; no pools, wounds or dismemberment. **(proposed)**

## Approaches considered

1. **Full ragdoll in the simulation. Picked (Noah).** About 15 jointed body points run by the host. Bodies drape over kerbs, can be hit again and can be tested headlessly, and every player can see the same pose. The cost is writing and tuning our own joints.
2. **One simple body in the sim, floppy limbs on screen only.** Cheaper to sync, but limbs can clip through walls and each player sees a different pose.
3. **Rapier physics library.** Proven joints, but a bigger download and a second physics system beside the one cars and props use.

## Hit rules

Noah asked for civilians tougher than the first proposal: cars kill only above about 40 mph, and it takes 4 or 5 body shots. Civilians have **150 health**, and the pistol keeps its 38 damage, so the **fourth body or limb shot kills**. All values are starting numbers in one config table, to be tuned after playing.

| Hit | Physical result | Damage |
|---|---|---|
| Shove | Standing shove: stumble. Sprinting shove: falls over | 0 |
| Vehicle under 3 m/s (~7 mph) | Stumble, pushed aside | 0 |
| Vehicle at 3–18 m/s (~7–40 mph) | Ragdoll, thrown with the car's motion | Rises with speed from 10 to 140, so one hit never kills from full health |
| Vehicle over 18 m/s (~40 mph) | Ragdoll, thrown hard | Kills |
| Flying debris over 3 m/s | Ragdoll, or a stumble for light, slow pieces | Rises with mass and speed, at most 40 |
| Body or limb shot | Ragdoll, pushed at the point hit | 38 |
| Headshot | Ragdoll, dead | Kills |

- Vehicle speed means **closing speed into the person**, not the speedometer. Reversing counts, and brushing past a car's side is a light hit.
- One pass of a car is one hit. The same vehicle cannot damage the same person again for 1 s, though it still pushes the body. **(proposed)**
- Someone already down can be hit again, and can die on the ground. Shots test the ragdoll's actual body, not a standing cylinder.
- The vehicle loses the momentum it hands over, as it does with props. A person is about 75 kg, so it is a bump and not a wall.
- Damage does not heal while a civilian is in the world. **(proposed)**

## Shove control (proposed)

- **[F]** on foot, which is unused today. Reach is about 1.2 m in front of the player, with a 0.8 s cooldown.
- It works while carrying a small item or holding the gun. It does nothing while driving or carrying a bulk item.
- Sprinting into people does not shove them by itself.
- The player gets a short arm-push animation, and [F] joins the existing controls help.

## What a civilian goes through

`walking → stumbling → walking`, or `walking → ragdoll → down → getting up → walking (hurt)`, or `ragdoll → dead → gone`.

- **Stumble:** about 0.6 s of stagger along the push, then back to the same trip. It never pushes them through a wall or into water.
- **Ragdoll:** starts from the exact pose and speed they had, then the hit is applied at the point struck.
- **Down:** once the body settles they lie still for 1–3 s, longer for worse hits.
- **Getting up:** about 2 s, blended from the lying pose, from front or back, by way of sitting up or hands and knees. If a car or wall blocks the space, they wait.
- **Back on their way:** if they landed off the sidewalk they walk the shortest clear way to the nearest one, then plan a new trip. This is the one exception to "no jaywalking". If no sidewalk is reachable, they are treated like a dead civilian for replacement: removed and replaced out of sight.
- **Hurt:** below half health they limp at about 60% pace.
- **Water:** a body that lands in the canal floats briefly, sinks, and counts as dead. **(proposed)**

### Bodies and replacements (proposed)

- A body stays for at least 60 s, then goes as soon as no player can see it. After 3 minutes it fades out regardless, so it can't block a lane forever.
- At most 8 bodies exist at once. Past that, the oldest one out of sight goes first.
- The replacement is a new civilian with full health and a new id, starting on a connected sidewalk out of every player's sight. The population returns to 50.
- "Out of sight" is judged by the host from player positions: over 150 m away, or behind buildings. Camera direction is not used, because players can turn around instantly.

## Consequences (proposed)

- **Killing a civilian** is a crime: +1 Heat through the existing crime path, so a mask halves it as usual (which rounds to none) and unmasked kills add Exposure. It is credited only when a player caused it.
- **Shots** keep the existing +2 gunfire Heat. Shoves and non-fatal hits add none.
- The kill appears in the event log, and the crosshair's hit and kill markers work on civilians.
- No money, item drops or objectives are attached, so nobody gains by killing civilians.

## How the simulation works

- **Ragdoll module** (new, in `sim/`): about 15 points (head, neck, chest, hips, shoulders, elbows, hands, knees, feet) held by fixed-length links and joint limits, so knees and elbows bend one way and the neck and spine stay in range. It runs at the fixed 60 Hz step with substeps, is deterministic, and takes all randomness from a seed.
- **Contacts:** ground, kerbs, ramps, decks and water through the existing support-surface query; walls and rigid props through existing solid boxes; vehicles through their oriented footprint. Bodies do not collide with each other.
- **Sleep:** a settled body stops simulating and wakes when something hits it. At most 8 are awake; past that, the oldest settles early.
- **Population:** `PedestrianPopulation` owns health and the states above, and accepts hits through one entry point with the source, point, direction and strength. Cars, shots, debris and shoves all call it. Walking and planning ignore anyone not walking.
- **Far civilians** (over 150 m from every player) cannot be ragdolled, because only players cause hits in this work.
- **Shots:** the shared ray cast learns about civilians, so walls, cars and people block bullets in the right order. The head is a separate zone on both standing and fallen bodies.
- **Debris:** moving prop bodies are tested against nearby civilians, and lose the momentum they pass on. The player who knocked the prop loose gets the credit.
- **Ambient traffic** treats anyone down as an obstacle and stops for them, as it does for people now. Traffic cars do not run people over.
- **Other civilians** path around a body like any other obstacle.
- **Dodging stays.** Civilians still sidestep slow or distant cars; a player has to be quick or deliberate to hit one.

## How it looks and sounds

- Civilians keep the current instanced box model. While limp, its boxes follow the ragdoll's points, so one draw batch still covers everyone and outfits don't change.
- The contact shadow follows the body, and interpolation between steps stays smooth.
- **Sounds:** a body thud scaled by impact, a shove scuff and a short grunt, through the existing sound bank. No screams in this work.

## Multiplayer

The host owns every hit, as it owns the pedestrians today. The state per civilian is health, state and, only while a ragdoll is awake, its points. When #25 sends pedestrians to friends, a friend's shove, shot or car hit will be a request to the host. Until then, only the host's game has live civilians, so only the host can hit them.

## Delivery

Three issues, one PR each, in this order:

1. **Ragdoll and vehicles:** the ragdoll module, health, states, getting up, bodies and replacements, rendering, thud sound, kill Heat.
2. **Guns:** bullets hit civilians, headshots, hits on fallen bodies, hit markers.
3. **Shove and debris:** the [F] shove, stumble animation, flying props.

The first will likely exceed the ~400-line guide. If so, split it into the simulation and then the visuals.

Alex owns the neighbouring work: #297 (vehicle contact with traffic), #303 and #305 touch `traffic.ts` and `simulation.ts`. Tell Alex before starting, and keep changes to `traffic.ts` minimal.

## Checks

Headless scenarios:

- a 10 m/s car hit: ragdoll, hurt, gets up, returns to a sidewalk and starts a new trip;
- a 20 m/s car hit kills, adds Heat once, and the population returns to 50;
- one headshot kills; body shots kill on the fourth and not the third; a wall in front stops the bullet;
- a shove never damages, and debris never kills in one hit;
- a body thrown at a wall, kerb, ramp and the canal edge stays on the right side, keeps its limb lengths and settles;
- the same inputs give the same result twice;
- no replacement appears within a player's sight;
- traffic stops for someone lying in the lane.

Performance: measure 50 civilians with 8 awake ragdolls against `main`. The target is under 1 ms of added simulation time per step on Noah's PC.

Blind review (rule 7) from recordings, before and after, at chase, side and low angles, by day and night: does the fall read as a real body, does the hit direction read correctly, and is there no popping or jitter? Screenshots and sound previews go in each PR (rule 8).

## Left to the builder

Solver details, joint limits and masses, animation timing, sound design, exact file layout, and tuning within the rules above.
