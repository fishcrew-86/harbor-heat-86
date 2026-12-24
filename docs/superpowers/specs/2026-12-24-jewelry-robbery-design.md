# Robbing the Harbor Gem Exchange: Design

- **Status:** Approved
- **Issue:** #558 (part of #20, moved ahead of its "after MVP" list)
- **Reference:** Payday 2, Jewelry Store solo stealth: drill fixed to the office safe, then the cases are broken and emptied.

## Why
The Gem Exchange is fully built but can't be robbed, and today's heists are a timer you stand next to. This one should
give you several things to do at once, a reason to prepare, and a small change every visit.

## What the player does
1. **Prepare.** The Mask no longer counts as a tool, so the belt's three slots fit the Drill, Alarm Jammer and Wire Cutters.
   Going without any of them still works, with less time or less loot.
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

You need the Mask on for all of it. Unmasked, the showroom is a shop you can walk around and scout.

## The guards
- Two armed guards: one walks the showroom, one the staff corridor and upstairs offices. Their routes vary each visit.
- **They spot you** if they see you masked, or see or hear a case break. They start the alarm warning and open fire. If they
  lose you, they search for a while and go back to their rounds.
- **Quietly:** aim a gun at a guard from behind, within a few metres, and they surrender. Hold [E] for 2 s to tie them up. Walk
  off without tying them and they raise the alarm.
- **Loudly:** they can be shot. An unsuppressed shot alerts the other guard and carries outside. Killing one adds Heat only if
  someone sees it.
- With the wires cut they still fight, but no bell brings the police.
- **Getting shot is new:** nothing can hurt a player with a gun today. Hits lower your health, with a screen flash and a sound.
  At 0 you are arrested, with today's Busted outcome. Knockdown and revive (ADR-032) come later.

## The police inside
Two officers walk in about 25 s after the bell. They go after anyone masked they see: they arrest at low Heat and shoot at
Heat 3 and up. Otherwise they work through the store:
- **A running or jammed drill** is switched off and taken off the safe. You must fit it again; the safe keeps its progress.
- **An open safe** with loot inside is shut and locked, so it needs a full new drilling.
- **Loot bags** on the floor, inside or in the alley, are seized one at a time.

Each job takes a few seconds and stops if you drive them off, so you can fight for the loot. They leave when nothing is left.

## Closing up
- The store closes once it has been robbed, no player is inside, and police have seized every bag left behind.
- If no officer is left standing inside, 60 seconds with nobody there closes it anyway, and 3 minutes closes it whatever the police are doing, so it can never stay stuck open.
- Every way in locks, and the doors show a lit CLOSED sign. The roof hatch gets a locked cover. Nobody can be locked in.
- If no bell ever rang, no police come. Staff find the mess after the store has been empty for 60 s: any bags left there are
  gone and it closes.
- It reopens 10 minutes later, restocked, with new guards.

## The alarm
| When | What happens |
|---|---|
| First case broken, or a guard spots you | A 12 s warning: a beeping panel and an on-screen countdown. |
| Jammer on your belt or a friend's nearby | Adds 30 s by itself, once per robbery. |
| Wires cut | No warning and no alarm. Cutting them during the warning works too; after the bell rings it is too late. |
| Countdown ends | The bell rings and police search the area (a Search Zone, ADR-027). Heat is yours only if they see you. |

Gunshots and breaking glass can still be heard by people nearby, as they are today, even with the alarm cut.

## What changes each visit
Picked again at every restock: the alarm box's spot (never the same twice running), which two cases hold big trays, and when
the drill jams. The five spots: the alley wall by the meter cabinet, the staff corridor, the upstairs staff offices, the
security room and the manager's office. Only the live box is there, so finding it is part of the job.

The guards' routes change too.

## With friends
Everyone sees the same broken glass, taken jewelry, drill, alarm and box. Each piece can be taken once; whoever takes it
keeps it. Guards and officers are the same for everyone, and so are bags dropped in the store or the alley. Further away, a
dropped bag is only visible to whoever dropped it, like every loose item today. If the host leaves, the robbery carries on.

## Builder's calls (not discussed; correct any of these)
- All the times above, and the pay: $900 of small pieces per case, $4,000 per tray bag, $9,000 for the safe, so $22,400 for
  everything (the bank pays $26,000). Placeholders until the balance pass.
- Wire Cutters cost $900 clean or $700 dirty on the laptop. Police treat them as an ordinary tool, not contraband.
- Tools are not used up. The drill returns to your belt when the safe opens or an officer takes it off.
- The Mask can't be put in the Tool Locker, and never blocks buying a tool. Old saves keep every tool they had.
- Guards have 100 health and hit for about 12. Placeholders until playtested.
- The strongroom's round door is open today, with gold in view. It gets a shut vault door until its own heist exists.
- Smashing by hand is a short arm swing. First-person hands for it wait for the first-person guns PR.
- Reloading the page: the robbery is saved, so what was taken stays taken, the store stays shut for as long as it had left, and your drill is still on the safe.
- A dropped connection: when both halves meet again they join up, and anything either half saw taken stays taken. If both took the same piece while apart, both keep that one payment.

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
- **`sim/storeCrew.ts` (new):** the two guards and two officers, using the existing `onFootAI.ts` routine and routes between Site
  nodes, so they use the doors and stairs. The host runs them and sends their positions.
- **Doors:** the store has open doorways today. It gets the shops' push-through doors, plus a lock and a CLOSED sign.
- **`render/storeHeistFx.ts` (new):** glass, shards, jewelry, drill, safe door, alarm box and bell light, drawn from the state.
  The static cases and safe leave `jewelryInterior.ts`.
- **Models:** the drill, safe, alarm box and Jewelry Bag are made in Blender with Baku. The drill bit visibly turns.
- **Sounds:** real recordings where one exists: glass, drill running, jam, safe door, jewelry, wire snip, warning beep, bell.
- **Wire Cutters:** a new buyable tool: shop, belt icon, Tool Locker and saves. Old saves load without them.

## Not in this PR
The strongroom, staff, customers and hostages, guard radio checks, cameras, police entering any other building, the cut vote (ADR-032), and the other Big Score buildings.

## Done when
- Scenarios cover: smash by hand and by bullet, each piece taken once, a bag carried to the Hideout, the drill running alone,
  jamming and restarting, the 12 s alarm, the jammer's 30 s, wires cut before and during the warning and too late, a new box
  spot after a restock, a guard spotting you, being held up and tied, or being shot; you being shot down; officers seizing bags,
  pulling the drill and shutting the safe; closing only when empty and cleared; locked doors that still let you out; reopening
  after 10 minutes; three tools plus the Mask on the belt; two players sharing one robbery, a late joiner and the host leaving,
  and the crew server passing it all on.
- All four checks pass.
- A real key-press playtest covers the whole job from alley to Hideout.
- A blind reviewer accepts the cases, drill, safe, alarm box, guards, officers and CLOSED sign by day and night, and the frame rate holds with every case broken.
- The PR has before/after pictures, a clip that plays on a phone, and the sounds.

## Overlapping work
Alex's draft #462 makes officers leave their cars and shoot in the street. This PR only adds officers who come into this store,
and uses the same outcome at 0 health. Whichever lands second reuses the other's damage code. #517 (Front Raids) can later reuse
officers walking in to seize things.

## Ideas from the research

From `docs/research/heist-replayability-anti-repetition.md`:

- **Fixed building, shifting nodes (Pillar 1):** the store never changes, but the alarm box, the two cases with big trays, the guards' starting points and the drill's jams do.
- **Finite resources (Pillar 2):** three belt slots for a drill, cutters and a jammer, and hands that hold one bag.
- **Seamless Plan B (Step 3):** a failed quiet robbery turns into a loud one. Nothing resets, and the drill keeps running.
- **Optional greed (Pillar 6):** you can leave after one case, or stay a minute or more for the safe.
- **Loot you carry (Step 4):** big trays and the safe's contents are bags you lug to a car.

Left out: hostages, a planning phase and a scripted escape, which belong to the strongroom heist.
