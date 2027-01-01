# The Cyber Bench: building better tools (#24)

**Status:** approved by Noah, 2026-12-31. All numbers are placeholders until the balance pass.

## Why

Every drill and every jammer is the same one from the laptop, and nothing you find makes your kit yours. The Cyber Bench is a workbench in your Hideout where you build parts and fit them into your tools. The feeling is pride in your own kit, and planning: you come home from a job knowing what you would bring next time.

## Goals

- A part changes how the next job goes, in a way you can hear or see.
- Exploring and robbing both turn up materials worth having.
- Crewmates bring different setups to the same job.

## Non-goals

- Keycard cloning. It stays its own hustle in #14.
- New gadgets (scanner, decoy, camera looper). A later addition to the same bench.
- Fixing and selling stolen electronics (#935).
- Parts for tools other than the drill and the jammer.
- A soldering minigame. Noah chose hands-on without a skill test.

## Anti-goals

- A heist that can't be done with stock tools.
- One part everybody ends up using.
- Having to visit dumpsters every day to keep up.

## How it works

- **Getting a bench:** sold on the Darkweb Storefront, placed like any Hideout item. It uses the finished model, `cyberBench.glb` (#426).
- **Fitting a part:** lay the tool on the bench, open it, drop the part in, close it. A few seconds, on the real object, no menu. The tool then looks different in your hands and on the door it is drilling.
- **One part per tool,** and any tier fits straight away.
- **Swapping is free.** Parts come out undamaged, at your own bench.
- **Building a part:** lay the materials on the bench and put it together by hand, the same few seconds and no skill test.
- **Loose parts and materials** live in the bench's drawer. They are ordinary goods, so a Raid leaves them.
- **Busted or raided:** a part goes with the tool it is fitted in. The drill and jammer are already contraband (ADR-015, ADR-025).

## The jammer every player has

Today it can only be used once the alarm has tripped, adds 30 seconds, and doesn't stop a call to the police. That changes for every jammer, fitted or not:

- **You set it down, and it works in a 60 m circle around it,** the size of the Heat 1 search circle. That covers the whole casino and the streets around it, so the crew can spread out.
- **While it is on, nobody in the circle can call the police,** and a tripped alarm there waits.
- **You can switch it on at any point in the job**. Otherwise it would always be too late to stop a call.
- **Pick it up again before you go.** Left behind, the police take it, with any part in it.
- Still one use per job, for 30 seconds.

## The four tiers

Tiers 1 to 3 climb one of two paths per tool, with more upside and less downside each time. Tier 3 adds something no lower tier has. Tier 4 stands apart: each part changes how the tool is used, and has a real catch, so Tier 3 stays a good choice.

### Vault drill

Stock today: outer door 50 s, heard from 14 m; bar door 75 s, heard from 9 m. It runs by itself, jams once, and half the time twice.

| Tier | Quiet path | Fast path |
|---|---|---|
| 1 | A bit quieter, noticeably slower | A bit faster, noticeably louder, takes a harder push |
| 2 | Much quieter, slightly slower | Much faster, slightly louder, takes a much harder push |
| 3 | Near silent at normal speed. **A jam makes no noise** | Very fast at normal noise. **Keeps its pushed speed when you let go** |

A jam screeches: on any other drill it brings the guards nearby to look (Noah, 2027-01-01).

- **Tier 4, Remote Rig:** watch, pause, unjam and push the drill from your phone, so you can stop it while a guard walks past and run its heat gauge from anywhere in the building. *Catch:* it drills slower, and the phone fills your hands, so no gun while you use it.
- **Tier 4, Wall Corer:** drills through a marked weak wall, so you make your own way in, past the vault's outer door. *Catch:* very loud, one wall per building, and guards can find the hole. Each building needs its wall placed. It replaces the Thermal Lance, which pushing the drill (#798) made pointless.

### Alarm jammer

| Tier | Long path | Repeat path |
|---|---|---|
| 1 | Holds longer, slow to start | Two short holds |
| 2 | Holds much longer, starts sooner | Two medium holds |
| 3 | Longest hold, starts at once. **A warning it sits out to the end is wiped: the alarm is quiet again** | Three medium holds. **Recharges once if you pick it up** |

- **Tier 4, Feedback Squeal:** set off a shriek through every guard radio in the circle. Guards hold their ears for a few seconds while you run past or tie them up. *Catch:* it's loud, they know someone is there, and that use doesn't hold the alarm or block calls.
- **Tier 4, Sleeper:** leave the jammer anywhere in range and it sleeps. The first alarm or police call in its circle wakes it, and that one is wiped. *Catch:* it works once, then the part burns out, and you can't switch it on yourself. It replaces the Dead Box: whoever reaches the alarm box can cut its wires (#888), which kills the alarm for good.

## Getting parts

Tier 1 parts are ready-made. Tiers 2 to 4 are built at the bench from three materials. Any tier can be built straight away; you don't need the one below.

| Tier | How you get it |
|---|---|
| 1 | Bought on the laptop, in limited stock, or found whole in dumpsters |
| 2 | Scrap Electronics |
| 3 | Scrap Electronics and Precision Parts |
| 4 | Precision Parts and a Rare Core |

| Material | Found | Comes back |
|---|---|---|
| **Scrap Electronics** | Dumpsters behind shops, likelier behind electronics shops | Once every game week (7 town days, 42 real minutes) |
| **Precision Parts** | With the main loot: a case in the casino's vault, the precinct's evidence cage and the Gem Exchange's safe | When the heist reopens, 10 real minutes today |
| **Rare Core** | Hidden in hard-to-reach places around the map | Once every game week |
| | The toughest heists, now and then | When the heist reopens |

- **Dumpsters** can't be searched today, so that is new. You look in by hand.
- **Finds are shared**: a friend may have got there first, and everyone's come back together.
- **Limited laptop stock** is new too, and also refills each game week. No countdown or streak.
- Nothing is gone for good: a lost part can always be built again.
- Places are Site nodes bound through Placements (rule 5).

## Co-op

- Whoever fits the drill or switches on the jammer, their part counts. Friends see the modified tool.
- The host decides what a part does, as it already does for the robbery. Whether that needs a new crew server release from Alex is checked when planning.

## Where parts work

The casino and the precinct's evidence cage, and the Gem Exchange, where a robbery has a running drill and alarm. The bank joins when it moves to the heist engine (#594). Until then a fitted tool works there as a stock one, and its card says so.

## Build order, one PR each

1. **Bench, Tiers 1 and 2, and the new jammer,** with dumpsters, Scrap Electronics and limited laptop stock.
2. **Tier 3** and Precision Parts in heists.
3. **Tier 4,** one PR per part, with Rare Cores and their hiding places.

## Approaches considered

- **Card forger:** copying keycards on the scope. Not picked; it stays in #14.
- **Hot electronics:** liked, but its own hustle (#935).
- **Gadget bench:** picked. Within it: trade-offs only (no climb), plain Mark I to III (the bench runs out), gadgets first (each a feature of its own). Noah combined them into four tiers.

## Research used

From `fun-is-not-a-feature-game-science.md`: planning freedom must show up in live control (2), so every part has an audible or visible effect; reasons to return that aren't chores (8), so stock and dumpsters have no streaks. From `heist-replayability-anti-repetition.md`: gear choices that change the route, and jams as a soft complication, so most parts keep at least one jam. Not used: pagers, and a shared budget before the job.

The bench earns no money itself. That is a deliberate exception to "every hustle pays its own way" (ADR-002): it is equipment, and no hustle needs it.

## Done when

- A scenario builds a part from materials, fits, swaps and removes parts, reloads, and loses a fitted part in a bust while loose ones stay.
- Scenarios show each part's effect on a seeded casino job, and that the job still works with stock tools.
- A scenario shows that a call to the police doesn't get through inside the jammer's circle, and does outside it.
- A scenario shows that materials come back after a game week, and in a heist when it reopens.
- A co-op scenario uses a guest's fitted drill.
- Blind review of the bench and the modified tools, with sound previews for the quiet and loud drills.

**Playtest signal:** before a second casino job, players change their setup because of what happened on the first. **What would challenge it:** everyone settles on one part and never swaps, or nobody can tell which part is fitted from the sound.

## Parts and pushing the drill (#798, decided 2027-01-01)

Pushing gives speed by hand, so the two drill lines split by play style:

- **Fast parts are for pushing.** They keep their speeds and take more heat before it can seize them: 35% stock, 50% Hot-Wound Motor, 65% Twin-Coil Motor and Air Turbine.
- **The Air Turbine's extra is that it keeps its heat.** Push it to a speed, let go, and it stays there. Left too hot, it seizes with nobody near it. This replaces "jams at most once", which made pushing flat out free.
- **Quiet parts are for leaving it alone.** They stay quiet when pushed: that is the reward for building one.
- A drill that seizes from being pushed is heard like any other jam, except in a Submarine Gearbox.
