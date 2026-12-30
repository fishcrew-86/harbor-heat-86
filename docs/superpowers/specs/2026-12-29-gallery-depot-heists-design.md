# Art Gallery and Armored Depot Big Scores (#799, first pass)

## Why

#799 asks for every Big Score to read clearly, look detailed, and feel different on repeat runs. The first pass covers the two that no open PR is building: the Tideline Art Gallery, which has no heist, and the Harborline Armored Depot, which has a single drill-and-hold [E] ($18,000).

## Goals

- Each heist is its own game on shared parts: its own feeling, main action, second-player job, way of going wrong and story to tell afterwards.
- Both are full heists: quiet and loud ways through, guards, an alarm, carried loot, co-op.
- Repeat runs differ inside a building the player already knows.
- A detail, lighting and sightline pass on both, day and night.

## Non-goals

- Building the Bank (#597), Casino and Lockup (#836), Gem Exchange or Lab in this pass. They stay on #799.
- Cameras that see you (#801), planning phase, disguises, pagers.
- Larger footprints (#242, ADR-023).
- Varied police roadblocks. #799 asks for them; they sit in police code with open PRs, so they become a follow-up.
- Economy balance. Payouts below are placeholders.

## Anti-goals

- Two reskins of the Casino: if the building name is hidden and the run still sounds the same when retold, it has failed.
- A job that needs a second player.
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

## Shared mechanics

Every job uses the same parts, so a player who knows one can read the next: hold [E], masks, the 12 s alarm warning that can still be cut or jammed, guards on rounds, police waves, bags that fill your hands, the van, the clean bonus, a layout picked per visit, saves and co-op.

Each building becomes a `VaultDef` for those parts (card spots or a guard's belt, alarm box spots, the chained way in, guard rounds, shelves, officer entry points, public area, getaway yard). `VaultId` gains `gallery` and `depot`. What is unique lives in a module per building.

`heist_armored_depot` and `sim/depotHeist.ts` are removed once the new job replaces them, with their scenarios rewritten.

## Identity

| | Art Gallery: the eye and the blade | Armored Depot: the load |
|---|---|---|
| **Feeling** | Held breath and craft | Greed, then a heavy escape |
| **Main take** | Paintings in the open hall | The loaded truck |
| **The choice** | Which are real, and clean or fast | How much to load before you go |
| **Live skill** | Timing a cut between guard rounds | Driving something heavy under pursuit |
| **Second player** | Reads the guards from the balcony; takes canvases up to the roof | Rides with the jammer; loads while the other holds the yard |
| **Goes wrong as** | A torn canvas, a fake carried home | A burst door, duffels on the road |
| **Story after** | "You stole the fake!" | "We lost a bag on the port road" |

## Art Gallery

**You should feel** that knowing what to take, and taking it without a mark, beats grabbing everything.

- Paintings hang in the double-height hall and on the balcony. Some are forgeries, and which ones changes each visit.
- **Telling them apart:** the curator's office holds the list, and each frame shows a small tell up close (from Payday's marked frames and UV check). The list is certain; the tell is learnable. A forgery pays almost nothing, and you find out at the Hideout.
- **Cutting:** hold [E] to cut cleanly (about 8 s, full value). Progress stays on the canvas if you break off to hide, so a guard walking in is a pause and not a restart. A second key rips it out (1 s, 60% value, a noise guards hear).
- **Getting them out:** by the front, side or harbor door, or up through the roof hatch. A second player on the roof can take a canvas handed up, which saves the walk. Alone, you carry it.
- **Cue:** the blade is quiet and its pitch rises with progress; a rip is loud and unmistakable.
- The strongroom holds boxed pieces as ordinary bags, for crews that want a loud job.
- The frames stay visibly empty until the building resets.

## Armored Depot

**You should feel** every extra bag twice: once as money, once on the road.

- One truck in the bay or yard is loaded tonight, shown at the dispatch counter.
- **Loading:** the truck holds some duffels already. You can carry more from the vault into it. Each makes it pay more and drive heavier, and the guards keep walking while you do it.
- **Leaving:** take the keys (spots vary), open the yard gate, drive. You choose when.
- **The road:** once moving it pings police about every 10 s until the rear doors are cracked or a jammer is used. Each ping is heard in the cab. Gunfire never opens the doors. These match #802's rules so the two can share code.
- **Goes wrong:** a hard crash can burst a rear door and drop a duffel you can stop and pick up. A wrecked truck keeps the rest, and you can crack it where it sits.
- **Cashing:** crack the doors with the drill at a quiet spot and take the duffels home.
- A truck left behind goes back when the building resets. A reload keeps it where it was, with its ping state.
- On foot the vault still works on its own: carry bags to your van, as at the Casino.

## The eight principles

| Principle | Gallery | Depot |
|---|---|---|
| 1. A feeling per activity | Craft wins over speed | Escape wins over stealth |
| 2. Planning apart from live control | Read the list, then pick a route; the cut is a timed hold you can break off | Choose the load, then drive it; weight must be readable in the steering |
| 3. Co-op in one world | Lookout and roof hand-up, both optional | Jammer, loader or rear guard, all doable in turn alone |
| 4. Varied failure, quick recovery | Partial cuts keep; a rip still pays | Spilled bags can be recovered; a wreck is not the end |
| 5. Feedback scaled to the result | Quiet blade, loud rip | Ping, scrape and burst door sound different |
| 6. Frustration first | A fake must be avoidable by looking: never a coin flip | No unexplained alarm; the ping announces itself before police react |
| 7. A story the players made | The empty frame; a fake brought home | The bag on the road |
| 8. Return freely | New forgeries and rounds; no streaks or timers | New truck, keys and load choice; no gate on other hustles |

## Playtest predictions

Each is a guess to check, with what would change our mind.

| We expect | If instead | Then |
|---|---|---|
| By the second run, players check a frame before cutting | They cut everything | Fakes cost too little, or the tell is unreadable |
| After one rip, they choose clean next time | They always rip | 8 s is too long or 60% too generous |
| Players load at least one extra bag | They drive off at once, or always fill it | Weight does not matter enough, or too much |
| The passenger uses the jammer unprompted | They only watch | Give them a second live job |
| Nobody asks what to do first | They wander | Add one crew text naming the first clue |

Afterwards, ask what they think caused the outcome before explaining it, and repeat solo and with roles swapped.

## Later passes (ideas only, not agreed)

The same test for the other five, one line each: Bank, patience (dye packs on rushed cash); Casino, blend in (a crowded floor); Lockup, nerve among police; Gem Exchange, speed (smash and run, as today); Lab, hazard (handle it wrong and the room turns on you). #597 and #836 belong to others, so this changes nothing in them.

## Research used (`docs/research/`)

- **Fun Is Not a Feature:** all eight principles, above, and its playtest matrix for the predictions.
- **Replayability blueprint:** fixed building with moving nodes, seamless Plan B, greed curve, loot with bulk and fragility, a getaway as its own stage.
- **Walkthrough compendium:** Payday's Art Gallery and museum job (marked frames, UV check, cutting canvases, passing them to the roof); armored truck jobs.
- **Rejected for now:** pre-planning favors (#794), pager limit (#808), cameras (#801), laser grids.

## Placeholder payouts

| | One light bag | Vault or strongroom, everything | Main take |
|---|---|---|---|
| Gallery | $4,500 | $12,000 | up to $24,000 in real paintings |
| Depot | $5,500 | $22,000 | up to $30,000 in the truck, loaded full |

The casino's full clear is $30,000. Money is Dirty Cash, paid at your Hideout, with the existing clean bonus.

## Detail pass

Both buildings: each room identifiable at a glance, lighting contrast between public, staff and secure zones, cover that reads as cover, clear sight down the carry-out route, and the new interactive things (frames, keys, loaded truck) visible without a marker. Files are `render/galleryInterior.ts` and `render/depotInterior.ts`, which #836 does not edit.

## Testing

Scenarios for each building: quiet run, loud run, every chained-entry and card variant, reload mid-job, two players. Gallery: clean cut against rip, progress kept, forgeries vary by seed and always match the list. Depot: load changes value and handling, drive-off, ping stops on crack and on jammer, gunfire does not open doors, crash spill, wrecked truck.

## Order

1. **PR 1, art and spots (now):** detail pass on both buildings and the new Site nodes. No gameplay.
2. **PR 2, Gallery heist** with the canvas cut (after #836).
3. **PR 3, Depot heist** (after #836).
4. **PR 4, the truck.** It is the largest and riskiest, so the Depot works without it; until then the Depot lacks its identity.

None of these PRs closes #799.

## Left to the builder

Exact card, alarm, shelf and round spots; loot names; which key rips a canvas; what the tell on a frame looks like; truck handling numbers; how the frames and keys are drawn.
