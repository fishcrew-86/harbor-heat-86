# Robbing the Harbor Gem Exchange: Design

- **Status:** Proposed
- **Issue:** #558 (part of #20, moved ahead of its "after MVP" list)
- **Reference:** Payday 2, Jewelry Store solo stealth: drill fixed to the office safe, then the cases are broken and emptied.

## Why
The Gem Exchange is fully built but can't be robbed, and today's heists are a timer you stand next to. This one should
give you several things to do at once, a reason to prepare, and a small change every visit.

## What the player does
1. **Prepare.** The belt holds three tools and the Mask is one. With the drill on it, there is room for the Alarm Jammer
   *or* the Wire Cutters. A friend can bring the other.
2. **Cut the alarm (optional).** One alarm box is on a wall in one of five spots. Hold [E] for 3 s with Wire Cutters and the
   alarm is dead for this visit.
3. **Start the drill.** Hold [E] for 1.5 s to fix it to the safe in the manager's office. It runs for 60 s by itself, with a
   small screen showing time left. It jams once or twice: it stops, smokes and beeps. Hold [E] for 3 s to restart it.
4. **Smash the cases.** Press [E] at a case, or shoot it. The glass breaks and stays broken.
5. **Take the jewelry.** Press [E] for the small pieces, which go in your pocket as Dirty Cash. Two of the six cases also hold
   a big tray: hold [E] for 1.5 s to pack it into a Jewelry Bag.
6. **Empty the safe.** Its door swings open, with one bag of diamonds inside.
7. **Get out.** Bags fill both hands. Load them in a vehicle and bring them to your Hideout, where they pay out like the
   bank's duffel.

You need the Mask on for all of it.

## The alarm
| When | What happens |
|---|---|
| First case broken | A 12 s warning: a beeping panel and an on-screen countdown. |
| Jammer on your belt or a friend's nearby | Adds 30 s by itself, once per robbery. |
| Wires cut | No warning and no alarm. Cutting them during the warning works too; after the bell rings it is too late. |
| Countdown ends | The bell rings and police search the area (a Search Zone, ADR-027). Heat is yours only if they see you. |

Gunshots and breaking glass can still be heard by people nearby, as they are today, even with the alarm cut.

## What changes each visit
Picked again at every restock: the alarm box's spot (never the same twice running), which two cases hold big trays, and when
the drill jams. The five spots: the alley wall by the meter cabinet, the staff corridor, the upstairs staff offices, the
security room and the manager's office. Only the live box is there, so finding it is part of the job.

The store restocks 10 minutes after the first crime there, once no player is inside.

## With friends
Everyone sees the same broken glass, taken jewelry, drill, alarm and box. Each piece can be taken once; whoever takes it
keeps it. If the host leaves, the robbery carries on. A bag dropped on the ground is only visible to the player who dropped
it, as with every loose item today.

## Builder's calls (not discussed; correct any of these)
- All the times above, and the pay: $900 of small pieces per case, $4,000 per tray bag, $9,000 for the safe, so $22,400 for
  everything (the bank pays $26,000). Placeholders until the balance pass.
- Wire Cutters cost $900 clean or $700 dirty on the laptop. Police treat them as an ordinary tool, not contraband.
- Tools are not used up. The drill returns to your belt when the safe opens.
- The strongroom's round door is open today, with gold in view. It gets a shut vault door until its own heist exists.
- Smashing by hand is a short arm swing. First-person hands for it wait for the first-person guns PR.
- Reloading the page mid-robbery: a friend's game keeps it going. Alone, the store restocks and any bag you held is handled as
  loot is today.

## Approaches
- **A. Its own heist module (chosen):** reusable cases, drill, safe and alarm parts, set up from data for this building.
- **B. Stretch today's heist timer:** less work, but one timer for one player, so the drill can't run while you smash cases.
- **C. A system for all six Big Scores:** most reusable, but slow to arrive and guesses at what the others need.

Delivered as one PR.

## How it fits together
- **`data/jewelryHeist.ts` (new):** cases, safe, alarm-box spots, times and pay. Positions are Site nodes in
  `jewelryExchange.ts` (rule 5).
- **`sim/storeHeist.ts` (new):** the robbery's state and rules, stepped at 60 Hz, with no rendering or network code. It uses
  `heistEngine.ts` for the alarm warning and the jammer. `simulation.ts` gets small hooks: [E], prompts, bullets and the tick.
- **Network:** players ask to do something and the host decides, then sends the whole state on every change and to anyone who
  joins. The crew server checks, stores and forwards the message.
- **`render/storeHeistFx.ts` (new):** glass, shards, jewelry, drill, safe door, alarm box and bell light, drawn from the state.
  The static cases and safe leave `jewelryInterior.ts`.
- **Models:** the drill, safe, alarm box and Jewelry Bag are made in Blender with Baku. The drill bit visibly turns.
- **Sounds:** real recordings where one exists: glass, drill running, jam, safe door, jewelry, wire snip, warning beep, bell.
- **Wire Cutters:** a sixth buyable tool: shop, belt icon, Tool Locker and saves. Old saves load without them.

## Not in this PR
The strongroom, guards, staff, customers and hostages, cameras, the cut vote (ADR-032), and the other Big Score buildings.

## Done when
- Scenarios cover: smash by hand and by bullet, each piece taken once, a bag carried to the Hideout, the drill running alone,
  jamming and restarting, the 12 s alarm, the jammer's 30 s, wires cut before and during the warning and too late, a new box
  spot after a restock, no restock with someone inside, two players sharing one robbery, a late joiner and the host leaving,
  and the crew server passing it all on.
- All four checks pass.
- A real key-press playtest covers the whole job from alley to Hideout.
- A blind reviewer accepts the case, drill, safe and alarm box by day and night, and the frame rate holds with every case broken.
- The PR has before/after pictures, a clip that plays on a phone, and the sounds.
