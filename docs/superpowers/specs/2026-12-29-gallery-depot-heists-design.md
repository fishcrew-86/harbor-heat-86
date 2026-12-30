# Art Gallery and Armored Depot Big Scores (#799, first pass)

## Why

#799 asks for every Big Score to read clearly, look detailed, and feel different on repeat runs. The first pass covers the two that no open PR is building: the Tideline Art Gallery, which has no heist, and the Harborline Armored Depot, which has a single drill-and-hold [E] ($18,000).

## Goals

- Both buildings are full heists: quiet and loud ways through, guards, an alarm, carried loot, co-op.
- Each has one move no other Big Score has.
- Repeat runs differ inside a building the player already knows.
- A detail, lighting and sightline pass on both, day and night.

## Non-goals

- The Bank (#597), Casino and Lockup (#836), Gem Exchange and Lab. They stay on #799 for later passes.
- Cameras that see you (#801), planning phase, disguises, pagers.
- Larger footprints (#242, ADR-023).
- Varied police roadblocks. #799 asks for them; they sit in police code with open PRs, so they become a follow-up.
- Economy balance. Payouts below are placeholders.

## Anti-goals

- Two reskins of the Casino.
- A signature move that is mandatory. Each job can be completed and paid without it.
- A second copy of the robbery, sync or save code.

## Constraints

- **#836 merges first.** This builds on its `data/vaultHeist.ts`, `sim/vaultHeist.ts`, `sim/vaultRobbery.ts`, `sim/robberyBase.ts`, `render/vaultHeistFx.ts` and `server/vaultRank.ts`. No stacked PRs.
- Solo must work. A second player only makes it faster.
- Positions are Site nodes (rule 5). The buildings keep ADR-020's zones and entries.
- New feature logic lives in standalone modules with small hooks into `simulation.ts`.
- All four gates, blind review and screenshots (rules 7 and 8).

## Approaches

| | Gain | Cost |
|---|---|---|
| **A. #836's system plus one signature move each (chosen)** | Co-op, saves and police waves come free; jobs feel different | Waits for #836; two new mechanics |
| B. #836's system as it is | Fastest, safest | Four heists that play alike |
| C. Separate build from `main` on `sim/depotHeist.ts` | Starts today | Duplicates #836 and conflicts with it |

## Shared shape

Each building becomes a third and fourth `VaultDef`: card spots (or a guard's belt), alarm box spots, the chained way in, guard rounds, loot, shelves, officer entry points, public area and getaway yard. Everything a `VaultPlan` already varies per visit applies. `VaultId` gains `gallery` and `depot`; code that assumes two ids is widened.

`heist_armored_depot` and `sim/depotHeist.ts` are removed once the new job replaces them, with their scenarios rewritten.

## Art Gallery: cut the canvas

- The strongroom holds sculpture and boxed pieces as ordinary loot. The paintings hang in frames, in the public hall and on the balcony.
- Which paintings are the valuable ones changes each visit. The curator's office holds the list, so reading it first is worth the detour.
- At a frame, hold [E] to **cut cleanly** (about 8 s, full value). Press the offered second key to **rip it out** (about 1 s, 60% value, a noise guards hear).
- A rolled canvas fills your hands like a bag, and each one is a trip to the van.
- Cutting a hall painting is a crime in plain view. Guard rounds decide when it is safe.
- The frame stays visibly empty until the building resets.

## Armored Depot: take the truck

- The vault works like the other vault jobs.
- One of the trucks in the bay or yard is loaded tonight. Which one changes each visit, and the dispatch counter shows it.
- With the truck keys (spots vary) and the yard gate open, you can drive it away. It is heavy and slow.
- Once moving, it pings police about every 10 s until the rear doors are cracked or a jammer is used. Gunfire never opens them. These match #802's rules so the two can share code.
- Cracking the doors with the drill at a quiet spot spills heavy duffels.
- A wrecked truck keeps its duffels; you can still crack it where it sits.
- One truck per visit. The others stay scenery.
- A truck left behind goes back to the depot when the building resets. A reload keeps it where it was, with its ping state.

## Research used (`docs/research/`)

- **Used:** fixed building with moving nodes, seamless Plan B, a greed curve (paintings and truck are optional extra take), loot with bulk and fragility (canvases), a getaway that is its own stage (truck).
- **Rejected for now:** pre-planning favors (#794), pager limit (#808), cameras (#801).
- **Fun test:** after one rip, does the player choose the clean cut next time without being told? With the truck, does the passenger or second player find something to do (jammer, watching for police)?

## Placeholder payouts

| | One light bag | Vault or strongroom, everything | Signature move, extra |
|---|---|---|---|
| Gallery | $4,500 | $20,000 | up to $14,000 in paintings |
| Depot | $5,500 | $27,000 | up to $18,000 in the truck |

The casino's full clear is $30,000. Money is Dirty Cash, paid at your Hideout, with the existing clean bonus.

## Detail pass

Both buildings: each room identifiable at a glance, lighting contrast between public, staff and secure zones, cover that reads as cover, clear sight down the carry-out route, and the new interactive things (frames, keys, loaded truck) visible without a marker. Files are `render/galleryInterior.ts` and `render/depotInterior.ts`, which #836 does not edit.

## Testing

Scenarios for each building: quiet run, loud run, every chained-entry and card variant, reload mid-job, two players. Gallery: clean cut against rip, value and noise. Depot: drive-off, ping stops on crack and on jammer, gunfire does not open doors, wrecked truck.

## Order

1. **PR 1, art and spots (now):** detail pass on both buildings and the new Site nodes. No gameplay.
2. **PR 2, Gallery heist** with the canvas cut (after #836).
3. **PR 3, Depot heist** (after #836).
4. **PR 4, the truck.** It is the largest and riskiest, so the Depot is playable without it.

None of these PRs closes #799.

## Left to the builder

Exact card, alarm, shelf and round spots; loot names; which key rips a canvas; truck handling numbers; how the frames and keys are drawn.
