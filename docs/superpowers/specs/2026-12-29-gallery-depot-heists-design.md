# Art Gallery and Armored Depot Big Scores (#799, first pass)

**Status:** approved by Noah, 2026-12-29. Rules the whole crew shares are in ADR-037 (Big Score heists), ADR-038 (event nights and weather) and ADR-023 (building size); this file holds the detail.

## Why

#799 asks for every Big Score to read clearly, look detailed, and feel different on repeat runs. The first pass covers the two that no open PR is building: the Tideline Art Gallery, which has no heist, and the Harborline Armored Depot, which has a single drill-and-hold [E] ($18,000).

## Goals

- Each heist is its own game on shared parts: its own feeling, main action, second-player job, way of going wrong and story to tell afterwards.
- The Art Gallery becomes a much larger contemporary building, unlike anything else in town.
- Every Big Score has armed guards, cameras and a complete stealth route. These two get it first.
- Repeat runs differ inside a building the player already knows.

## Non-goals

- Changing the Bank (#597), Casino and Lockup (#836), Gem Exchange or Lab in this pass. The stealth bar applies to them, in later passes on #799.
- A planning phase, disguises, pagers.
- Enlarging any building except the Gallery.
- Weather that changes driving.
- Varied police roadblocks. #799 asks for them; they sit in police code with open PRs, so they become a follow-up.
- Economy balance. Payouts below are placeholders.

## Anti-goals

- Two reskins of the Casino: if the building name is hidden and the run still sounds the same when retold, it has failed.
- A job that needs a second player.
- A security door that leaves a player with no way forward or out.
- A second copy of the robbery, sync or save code.

## Constraints

- **Heists wait for #836.** They build on its `data/vaultHeist.ts`, `sim/vaultHeist.ts`, `sim/vaultRobbery.ts`, `sim/robberyBase.ts`, `render/vaultHeistFx.ts` and `server/vaultRank.ts`. Buildings, cameras, shutters and the cutting minigame do not wait. No stacked PRs.
- Solo must work. A second player only makes it faster.
- Positions are Site nodes (rule 5). ADR-020's zones and entries hold.
- New feature logic lives in standalone modules with small hooks into `simulation.ts`.
- 165 fps on the High preset with the larger Gallery.
- Rain, lightning and event crowds stay inside the 165 fps bar.
- All four gates, blind review and screenshots (rules 7 and 8).

## Approaches

| | Gain | Cost |
|---|---|---|
| **A. #836's system plus each building's own mechanics (chosen)** | Co-op, saves and police waves come free; jobs feel different | Heists wait for #836 |
| B. #836's system as it is | Fastest, safest | Four heists that play alike |
| C. Separate build from `main` on `sim/depotHeist.ts` | Starts today | Duplicates #836 and conflicts with it |

## Every Big Score: the stealth bar

- **Armed guards** on rounds that shoot. A guard can be avoided, lured, held up and tied. A tied guard found by another raises suspicion.
- **Cameras**, as #801 specifies: 2.5 s to notice a mask, a drill or a downed guard; loop one unmasked for 45 s; shoot it (noisy); or take out the operator in the security room to blind the lot.
- **A full quiet run**: in, loot, out, with no alarm. It pays the clean bonus.
- **Fail forward:** being seen starts #836's 12 s warning. Stealth progress carries into the loud job.
- **Security shutters** drop only when the alarm rings. Pry one with a crowbar (slow, no other gear needed) or drill it (fast, noisy, and your drill is then busy). They add obstacles on the direct route; a longer route always stays open, and a crowbar can be found on site.

### The vault, in every Big Score

| | Quiet | Once it goes loud |
|---|---|---|
| **Outer door** | Stands open in business hours; shut and drilled outside them | Slams shut on an alarm or a police call from nearby; drill it |
| **Inner bar door** | Always locked. Lift the key off its guard, if they are on duty that day, or drill it out of earshot | Drill it, or burn it with thermite in about 10 s |

- **Finding out:** a look around unmasked shows whether the key guard is on duty.
- **Thermite** rings the alarm, so using it also shuts the outer door. It is bought each time.
- **Caught inside:** the emergency release takes about 20 s. Police open the door themselves about 45 s after the slam, later if friends are holding them off, then throw in a flashbang and arrest whoever is left.
- **One door system:** the vault doors and the security shutters share it. A vault opens on the same rules everywhere, so what the crew does around it has to make each building different.

`securityCameras.ts` and the shutters are shared modules, so the other five can adopt them.

## Shared mechanics

Hold [E], masks, the alarm warning, police waves, bags that fill your hands, the van, a layout picked per visit, saves and co-op. Each building becomes a `VaultDef` (card spots or a guard's belt, alarm box spots, chained way in, guard rounds, shelves, officer entry points, public area, getaway yard). `VaultId` gains `gallery` and `depot`.

`heist_armored_depot` and `sim/depotHeist.ts` are removed once the new job replaces them.

## Identity

| | Art Gallery: the eye and the blade | Armored Depot: the load |
|---|---|---|
| **Feeling** | Held breath and craft | Greed, then a heavy escape |
| **Main take** | Paintings in the open halls | The loaded truck |
| **The choice** | Which are real, and clean or fast | How much to load before you go |
| **Live skill** | Steering a blade while guards walk | Driving something heavy under pursuit |
| **Second player** | Lookout; holds the canvas taut; takes it up through the skylight | Rides with the jammer; loads while the other holds the yard |
| **Goes wrong as** | A slashed canvas, a fake carried home | A burst door, duffels on the road |
| **Story after** | "You cut its face in half!" | "We lost a bag on the port road" |

## Art Gallery

**You should feel** that knowing what to take, and taking it without a mark, beats grabbing everything.

### The building

"The Overhang": a new, much larger gallery on today's lot, replacing the 34 × 16 m box with about three times its floor space. The land there is only about 20 m deep and 46 m wide (the canal is south, the tunnel drain east), so it grows upwards and out over the water.

The look is a modern art museum, after the Guggenheim: smooth curved bands of pale stone that widen as they rise, ribbons of glass between them, a timber ceiling under the overhang and one bronze on the quay. One material and few colours; the art is inside, not on the walls outside. Unmistakable from the parkway and the canal, day and night.

| Level | Size (about) | Holds |
|---|---|---|
| Ground | 42 × 16 m | Entrance and shop, sculpture court, loading to the van bay, vault |
| First | 44 × 22 m | White hall (bright), neon room (dark), restoration studio |
| Second | 24 × 34 m | The great hall over the water, director's office, security room |
| Roof | on the second | Sawtooth skylights and a hatch |

An atrium joins the floors, watched from balconies. Outside, a quay runs along the water under the overhang. The top floor reaches about 17 m over the canal and leaves at least 15 m clear beyond it; boats also fit underneath.

- **Levels:** three gallery floors and the roof (Tier 4), by grand stair, service stair and elevator.
- **Rooms that play differently:** the dark neon room hides you but hides the guards too; the white hall is bright and long-sighted; the atrium is watched from every balcony.
- **Skylights:** open one and drop to the top balcony. Canvases can be handed up through it.
- **Shutters:** they close off the atrium from the halls and the halls from the vault. The balconies, the stair tower and the quay are the long ways round.

### Cutting a canvas (minigame)

- The view closes on the frame. A blade travels its four sides; you steer it to stay on the edge and choose how hard to push. Faster means harder to hold.
- Straying cuts paint. The canvas ends **pristine** (100%), **scuffed** (70%) or **slashed** (35%), and you see the damage on it.
- Footsteps and voices stay audible and the edges of the room stay visible. Break off at any moment; the cut so far stays.
- A second player can hold the canvas taut, which steadies the blade.
- **Rip it out** instead: 1 s, always slashed, and loud.
- The blade whispers; a wrong stroke scrapes; a rip is unmistakable.

### The rest

- **Forgeries are the player's own eye against the painter's.** Some paintings are fakes, and which ones changes each visit. A forgery differs from the original in the picture itself: a missing boat, a wrong signature, a colour that is off. It pays almost nothing.
  - **The Art Guide** is a handbook bought on the laptop. It is an item: carry it, put it on the Quick Bar and hold it up to read, at home or in front of the painting. It takes a slot, fills part of the view, and the guards keep walking.
  - **It reads like a trade handbook,** after the authenticity handbooks in *Probably Stolen*: one page in a period print style, with a short section for each kind of fault and a genuine example beside a wrong one. Sections: **signature** (spelling, lettering, missing), **colours** (a colour card to compare), **picture** (something added, missing or changed) and **gallery stamp** (missing or broken).
  - **Each kind of fault has a few variations,** picked per visit, so learning one fake doesn't give away the next:
    - **Signature:** one letter wrong, the wrong lettering style, in the wrong corner, or missing.
    - **Colours:** one colour of the card shifted, two swapped, or the whole picture too warm or too cold.
    - **Picture:** something missing, something added, or a detail turned the other way.
    - **Gallery stamp:** missing, broken, or the wrong emblem.
  - **None too obvious, none invisible.** A fault can't be spotted from across the room, but is clear from normal viewing distance to a player comparing with the guide, in the Gallery's night lighting too. Colour faults also change how light or dark the colour is, so colour-blind players can see them. The guide shows an example of each kind of fault, not every variation.
  - **The player decides.** No prompt, glow, score or tool ever says real or fake, and the guide never says what is hanging tonight.
  - **The director's list** says how many fakes hang tonight, not which.
  - **Afterwards** you can check a stolen canvas against the guide, or find out from what it sells for.
- The vault holds boxed pieces as ordinary bags, for crews that want a loud job.
- **Ways to play it:** quiet (study frames unmasked, then mask up and cut between rounds), controlled (tie the guards), loud (rip, pry, run).
- **Ways out:** van bay, front street, and a boat at the quay.
- **Surprise, some nights:** a late collector lets themselves in. A car door and a voice announce it.

## Armored Depot

**You should feel** every extra bag twice: once as money, once on the road.

- One truck in the bay or yard is loaded tonight, shown at the dispatch counter.
- **Loading:** it holds some duffels already. Carry more in from the vault: more money, heavier driving, and the guards keep walking.
- **Leaving:** take the keys (spots vary), open the yard gate, drive.
- **The road:** it pings police about every 10 s until the rear doors are cracked or a jammer is used. Gunfire never opens them. Ping and door rules match #802.
- **The quiet exit:** with no alarm, pings start only when the depot misses the truck (about 60 s). Open the gate from the booth while its guard is on a round, or tie the guard. A friend who never masked up can drive and is waved through; a Mask only comes off at your own Hideout (ADR-027), so you can't unmask for it. This departs from #802, where taking a van means Heat 3 at once.
- **Goes wrong:** a hard crash can burst a rear door and drop a duffel you can pick up. A wrecked truck keeps the rest.
- **Cashing:** drill the doors at a quiet spot and take the duffels home.
- **Shutters:** they seal the dock and the vault corridor. A shut dock means drilling it before the truck can leave, or walking bags out the side.
- **Surprise, some nights:** the second truck comes back early with a fresh guard. A horn announces it.
- On foot the vault still works on its own. A truck left behind goes back when the building resets; a reload keeps it where it was.

## Tonight: events and weather

Every night that isn't ordinary helps in one way and hurts in another, and can be seen before committing. Ordinary is the normal case.

- **Events** belong to one building, roll with that visit's layout, and come up about one visit in three.
- **Weather** (clear, mostly; fog; storm) is town-wide and rolls with the town's day.
- **Learning of it:** the car radio and posters say so, and looking confirms it. The host rolls; co-op shares it.

| Weather | Helps | Hurts |
|---|---|---|
| Fog | Guards and cameras see less far, so do they miss you leaving | So do you miss the patrols |
| Storm | A thunderclap covers a pry, a rip or a shot if you time it | Lightning lights the dark rooms |

| Building | Event | Helps | Hurts |
|---|---|---|---|
| Gallery | Opening night | A crowd to blend into | Every painting has eyes on it |
| Depot | Payroll night | A much fuller truck | An extra guard |
| Casino | Fight night | The roar hides the drill, in rounds | A packed floor of witnesses |
| Bank | Parade day | Noise and crowds cover the getaway | Police are already on the street |
| Lockup | Retirement party | Officers upstairs and distracted | Every officer is in the building |
| Gem Exchange | Private viewing | The best stones are out of the safe | A buyer brought a bodyguard |
| Lab | Open day | Unmasked visitors get further in | Staff everywhere |

The Gallery and Depot events ship with their heists. The other five are ideas for later passes, to agree with whoever owns each. Weather is its own PR, and it changes sight, sound and looks only, not driving.

## The eight principles

| Principle | Gallery | Depot |
|---|---|---|
| 1. A feeling per activity | Craft wins over speed | Escape wins over stealth |
| 2. Planning apart from live control | Learn the guide and pick a route; then the blade | Choose the load; then drive it |
| 3. Co-op in one world | Lookout, taut canvas, skylight hand-up, all optional | Jammer, loader, rear guard, all doable in turn alone |
| 4. Varied failure, quick recovery | Damage is graded; a slashed canvas still pays | Spilled bags can be recovered; shutters can be pried |
| 5. Feedback scaled to the result | Whisper, scrape, rip | Ping, scrape and burst door differ |
| 6. Frustration first | Fakes can always be told from the picture itself; the blade answers input at once | No unexplained alarm; no dead end |
| 7. A story the players made | The ruined masterpiece; a fake brought home | The bag on the road |
| 8. Return freely | New forgeries and rounds; no streaks or timers | New truck, keys and load; no gate on other hustles |

## Playtest predictions

| We expect | If instead | It might also be | Then change |
|---|---|---|---|
| By the second run, players study a painting before cutting | They cut everything | They do not know the guide exists, or the difference is too small to see | Point to the guide, then make the difference clearer, then the price |
| Cuts get cleaner over three tries | They stay slashed | Input lag, or the line is unreadable | Fix the control before the difficulty |
| After one rip, they cut next time | They always rip | A guard was coming, so ripping was right | Compare with and without guards |
| A quiet run is found without being told | Every run goes loud | Cameras are unreadable | Show the cone and the fill sooner |
| A shutter reads as a new problem | They give up | They do not know what pries it | Put the crowbar in view and prompt at the door |
| Players load at least one extra bag | They drive off at once, or always fill it | They did not know the truck took more | Show the space, then tune weight |
| The passenger uses the jammer unprompted | They only watch | They did not know they had it | Prompt in their seat |

Start by asking what they think caused the outcome. Watch the least experienced player, repeat solo and with roles swapped, and record keep, change or drop.

## Research used (`docs/research/`)

- **Fun Is Not a Feature:** the eight principles and the playtest matrix, above.
- **Replayability blueprint:** fixed building with moving nodes, three security rings, several ways in, out and to play, announced surprises, drill-and-pry obstacles, seamless Plan B, greed curve.
- **Walkthrough compendium:** skylight entry, marked frames and UV checks, cutting canvases and passing them to the roof, camera operators, armored truck jobs.
- **Not here:** pager limit (#808), prep favours (#794), drill gauge (#798), spoiling or cleaning loot (#809), disguises, laser grids.

## Placeholder payouts

| | One light bag | Vault, everything | Main take |
|---|---|---|---|
| Gallery | $4,500 | $12,000 | up to $36,000 in pristine real paintings |
| Depot | $5,500 | $22,000 | up to $30,000 in a full truck |

The casino's full clear is $30,000. Money is Dirty Cash, paid at your Hideout, with the existing clean bonus.

## Testing

Nights: the same seed gives the same night, each effect applies only on its night, co-op agrees, thunder masks only during the clap. Scenarios per building: a complete quiet run, a loud run, every card and chained-entry variant, reload mid-job, two players. Cameras: detect, loop, shoot, operator. Shutters: drop only on alarm, pry, drill, a route always remains. Gallery: each cut grade from a fixed input, progress kept, the number of forgeries matches the list, and every forgery has a fault the guide describes. Depot: quiet exit delays pings, load changes value and handling, ping stops, crash spill, wrecked truck.

## Order

| PR | Issue | What | Waits for |
|---|---|---|---|
| 1 | #858 | The new Gallery building | nothing; a massing sample is approved first |
| 2 | #801 | Cameras as a shared module, on both buildings | nothing |
| 3 | #859 | Cutting minigame, tried on a test frame | nothing |
| 4 | #860 | Security shutters, on the security doors already on `main` | nothing; the heists ring the alarm |
| 5 | #861 | Gallery heist and opening night | #836, 1–4 |
| 6 | #862 | Depot heist, payroll night and detail pass | #836, 2, 4 |
| 7 | #863 | The truck | 6 |
| 8 | #864 | Fog and storm, town-wide | #845 (same atmosphere code) |

#799 stays open for the other five Big Scores.

## Decision log

**Noah decided**

| Decision | Instead of |
|---|---|
| Start with the Gallery and Depot, as full heists | A look-only pass; replayability only; all seven at once |
| Build on #836's robbery system, with mechanics of their own | #836 as it is; a separate build from `main` |
| Every heist is unique on shared mechanics, checked against all the research docs | One signature move as a side bonus |
| The Gallery becomes a much larger, artsy contemporary building with a skylight | Polishing the 34 × 16 m one |
| Its shape is "the Overhang", chosen from two massings on the real lot | "The Bridge", spanning the canal to both banks |
| A cutting minigame that can lower the loot's quality | A timed hold |
| Security doors shut when it goes loud, to pry or drill | Police waves as the only loud obstacle |
| Every location has armed guards, cameras and a full stealth option | Cameras left for later |
| Runs differ through events and weather | Mid-job twists or a changed target as the main source |
| Town-wide weather plus events per building | Venue events only; one town-wide roll |
| Every vault has an outer door that slams on an alarm and a barred inner door with a key, drill or thermite | A vault that shuts itself on a timer (#836); a long second drill everywhere |
| Thermite is fast, loud and used up | Thermite that scorches the loot; drill only |
| An emergency release inside the vault, so a player alone can get out | Trapped until police open it |
| Spotting forgeries is player skill: a handbook bought on the laptop, carried on the Quick Bar and read by hand | A lamp or a list that gives the answer; finding out only at the Hideout |
| Decisions are documented before building starts | |

**Claude proposed, in the design Noah approved; change freely**

- What differs in a forgery; the director's list giving only the number of fakes; the guide's four sections; the variations of each fault; canvas grades and values; the rip.
- Loading the truck, the 60 s delay, crash spills; the rule that a longer route always stays open past shutters.
- Which event belongs to which building; events on about one visit in three; each night helps and hurts.
- One announced surprise per building (a late collector, a truck back early), kept small beside the events.
- "Every location" means all seven Big Scores, with the Gallery and Depot first.
- Police roadblocks, pagers, disguises, prep favours and laser grids left out.
- A friend drilling the slammed door from outside; police opening it after about 45 s; drilling the outer door outside business hours.
- All numbers, including payouts.

**Corrected while documenting:** the truck's quiet exit first had the driver unmask at the gate, which ADR-027 rules out. The Gallery was first drawn at 68 × 40 m, which the lot can't hold.

**Unverified:** that a boat can moor at the quay, and the frame rate with the new building.

## Left to the builder

Exact spots and dimensions, loot and artwork, keys for the blade, grade thresholds, truck handling numbers.
