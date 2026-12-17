# Suspicion, Search Zones and slipping away (#355)

## What we want
Payday-style tension in an open city. Being quiet works: suppressed shots are silent, and a crime nobody finds costs nothing. Mistakes leave traces that heat up a place before they heat up a player. Once the police see you, the Heat is yours until you lose them.

Not wanted: instant failure when noticed, a stealth mode separate from normal play, or a new HUD panel.

## How it works today
- Every crime adds Heat to the player at once, whether or not anybody was there. Masked crimes add half and no Exposure.
- Police within 26 m flag a masked player, through walls and from behind.
- Heat only cools in the Outskirts. Civilians never react to anything.
- There are two police cruisers and no officers on foot. No glass can be broken.

## The rules
All numbers are placeholders until the balance pass.

**1. Noticing.** A civilian or officer notices something they can see (in front of them, in range, no wall between) or hear. Seeing fills a marker over their head; it drains if you leave their view first.

| What | Who notices | Range | Fills in |
|---|---|---|---|
| Masked person | anyone who sees them | 20 m civilians, 35 m police, less at night | 2 s |
| Body | anyone who sees it | same | 1 s |
| Glass breaking | anyone who hears it | 25 m | at once |
| Loud shot | anyone who hears it | 80 m | at once |
| Suppressed shot | nobody hears it | 0 m | never |
| Crime in plain view | anyone who sees it | as for a mask | at once |

**2. Reporting.** A civilian whose marker fills runs a short way and phones the police for 10 s. Knock them down before the call ends and nothing is reported. An officer reports at once.

**3. Search Zone.** A report puts a circle on the minimap, 60 m around what was found, with a level from 1 to 5. Police drive to it and look around. More finds inside raise the level and widen it; with nothing new it loses a level every 30 s and disappears. A zone on its own puts no Heat on anybody.

**4. Being seen.** An officer who sees you masked or committing a crime gives you Heat: the zone's level, at least 1. A caller who watched you do it does the same when the call ends. A caller who only found the aftermath heats the zone, not you.

**5. Slipping away.** While you have Heat, a zone follows the last place an officer saw you. Out of every officer's sight and outside that zone, you lose one Heat every 15 s. Getting into a different car unseen drops one more straight away. The Outskirts still cool Heat as they do now. Bridges still lock at Heat 3, and busts work as they do now.

**6. Civilian or criminal.** The mask decides which you are.
- **Mask off, a civilian:** you can't take out guns or illegal tools, or start a heist or robbery. You can still carry them hidden. Driving crimes, such as ramming or stealing a car, work either way.
- **Mask on, a criminal:** all of that opens up, and anyone who sees you gets suspicious.
- You can put it on anywhere, but only take it off at your own hideout. A bust also takes it off. It doesn't change how much Heat you get.

**7. Police stops.** Police can stop and search a civilian. They leave you alone if you walk or drive normally, and stop you when you:
- are inside a Search Zone (they may, not always);
- speed past them, ram something or drive a stolen car: they pull you over and search the car too;
- carry obvious loot in your hands, such as a gold duffel.

The search runs by itself: you stay put while a progress bar fills for about 5 s. At the end:
- **Clean:** they let you go.
- **Illicit Goods found:** a normal bust, and Exposure rises by how bad the goods were.
- **You leave before it ends:** you ran, so you get Heat.

The bar is there to be played with. Tools added later can slow, pause or end a search while it runs, so a search keeps its progress and state where a tool can change them. No such tool is part of this work.

**8. Exposure.** It rises only when police catch you with Illicit Goods, in a stop or in any other bust, masked or not. Crimes no longer raise it directly. It still falls as it does now.

**Friends online.** The host runs witnesses and Search Zones, so everyone shares the same zones. Heat stays personal.

## Calls made here, open to change
- Police stop a civilian only for the three reasons in rule 7, and only being caught with Illicit Goods raises Exposure.
- A civilian who watched you commit the crime gives *you* Heat, not just the area.
- The marker sits over the witness's head and the zone on the minimap, so the HUD panels stay as they are.

## Approaches
- **Circle around the find (chosen).** You can read it on the map and walk out of it.
- **Heat per district.** Simpler, but one broken window alerts several blocks.
- **Per building, as in Payday.** The most precise, but every interior needs its own rules.

From the heist research we use the three-step ladder (suspicion, a short window to act, full alert) and breaking line of sight to escape. We leave out radio pagers and a limit on takedowns: the city has no guards yet, so that belongs with the heists in #20.

## Building it
One issue and one PR each, in this order:
1. **Noticing:** sight and hearing for civilians and police, with scenarios. Players see no change.
2. **Search Zones:** masked people and loud shots, phone calls, markers, the minimap circle, police searching. Replaces Heat per gunshot.
3. **Being seen and slipping away:** personal Heat, and losing it.
4. **Civilian or criminal:** the mask rules.
5. **Police stops:** the search with its progress bar, and the new Exposure rule.
6. **Bodies:** needs civilian hits from #336.
7. **Breakable glass:** shop windows and doors that shatter.
8. **Heists:** alarms open a zone instead of adding Heat. Done with #20.

Part 2 will feel thin with two cruisers. More police, and officers on foot, belong to #47 and #4.

## How we'll know it works
Scenarios: walls block sight; a suppressed shot beside a civilian reports nothing; stopping a call stops the zone; an aftermath heats only the zone; Heat falls out of sight and not in view; a civilian can't draw a gun or start a heist; the mask only comes off at your hideout; a search lets a clean player go, busts one with Illicit Goods, and gives Heat to one who leaves. Markers, the minimap circle, the search bar and civilian reactions also need a blind review.
