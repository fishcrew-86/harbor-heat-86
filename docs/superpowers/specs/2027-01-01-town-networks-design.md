# Town networks: terminal hacking with clues in the world

**Status:** proposed. Nothing gets built until Noah approves this document. Decisions marked **(Noah)** are his. Everything else is Claude's proposal.

## Why
Computers in town are props today. Noah wants every one of them on a real network, reached by phone or by walking in, so that hacking makes the rest of the game better: read a sticky note, open the manager's email, and dial the safe instead of drilling it. **(Noah)**

**The feeling to aim for:** getting away with a lie. You are somebody else on their own machine, and the evidence has to agree.

**Who it is for:** a player who only wants to hack, a player preparing a heist, and a friend helping a crew live.

## Goals
- Every computer belongs to its building's network, and anything can be reached from home if you are good enough. Going there gives clues and shortcuts that skip steps. **(Noah)**
- Two ways to play on one network: quiet snooping at any time, and live support during a heist. **(Noah)**
- A job board on the laptop, with jobs from the police too. **(Noah)**
- If you are traced, the police come to where you dialed from. **(Noah)**
- Progress comes from working things out. Clicking or typing at random gets nowhere.

## Not in this
Hacking other players, player-written code, stocks, crypto, guilds, or a hacking skill level. No heist ever needs a hacker.

## This would be a failure if
Players click through mail without thinking, every building feels the same by the tenth visit, one of the two ways in is pointless, or a heist crew feels it must bring a hacker.

## One evening with it
1. At the laptop you `dial gem`. The showroom computer answers, and its notice board says the appraiser "takes the first letters off a coffee mug".
2. Which mug? One email on the showroom computer would tell you, but you need the clerk's password to read it. Or you walk in during opening hours and look at the appraiser's desk.
3. You read the mug through the office window, go to the phone booth outside, and log in as the appraiser.
4. The manager's email holds half the safe code. The other half is taped inside the desk drawer, or in an email on the security computer, two machines further in.
5. Your log-on is in the log, at an hour when the appraiser had gone home. You change the name to the manager, who was still in.
6. That night your friend opens the safe without a drill, while you hold the cameras from the booth.

## How it plays

### The terminal
One green text screen, used on every computer, drawn on the real monitor with the room still in view (ADR-026). The world never pauses.

| Command | Does |
|---|---|
| `dial gem via video` | Calls a building, through others you can already open |
| `look` | Shows the computers you can reach from here, and who is on them |
| `go office` | Moves to a connected computer |
| `login moss` | Asks for the password |
| `mail`, `read 3` | Lists and opens mail |
| `log`, `name 4 tully`, `erase 4` | Shows the log and changes your own lines |
| `copy`, `run` | Takes a file, or starts a program |
| `bye` | Hangs up |

Tab finishes a word, the up arrow repeats, and every word on screen can be clicked instead of typed. Passwords are always typed. Anything you read is kept as a page in your **Notebook**, which never points out what matters.

### Networks
- Each building has 2 to 8 computers, joined in a shape that differs by building. Each computer has an owner.
- The outermost one answers the phone. Deeper ones are reached through the ones before them. Cameras, alarm and safe records are deepest.
- Every password comes from facts about its owner: usually a rule ("boat, then slip number") and a fact that may be out of date ("moved to slip 46").
- Every password and code has at least two routes: one that never leaves the phone, and a shorter one in the room.

### In the building
Hacking uses what the player can see and do in the world:

| You do this | It gives you |
|---|---|
| Look at a desk: sticky notes, photos, mugs, calendars, bills | The facts behind a password. Some are old or belong to someone else |
| Look through a window, or stand behind someone typing | The same, without going in |
| Sit at a computer | You start there and skip every machine before it. No call means no trace |
| Clip a **line tap** on a computer | That machine answers your calls directly until the systems person finds it |
| Take the backup tape | Read one computer's mail at home, as it was last night |
| Flip the breaker (#798) | Everyone is logged off for about 20 seconds, and the staff go to look |
| Follow or call a member of staff | Learn when their desk is empty |

Rooms follow the existing zones (ADR-027). Staff walk unmasked visitors out of private rooms, guards react to what they see, and sitting at a screen does not hide you.

### People and time
- Staff have shifts, breaks and a desk. Mail mentions their real routines, and those help a heist as much as a hack.
- A town day lasts 6 real minutes, so routines are set in real seconds: a break is at least 25, a night shift about 100. Staff sit at their desk in both the world and the network, or in neither.
- Logging in as someone who is already at their desk gets you noticed.

### Getting caught
1. **Reading is free.** There is no time limit on a call.
2. **Changing something starts a live trace:** copying a file, turning off a camera, or too many wrong passwords. It crawls back along your route. Each stop adds time, and a sharper systems person is faster. Hang up before it reaches you.
3. **The log is the slow danger.** The systems person reads the logs on each shift. A line is believable if that person was in the building then and is allowed on that computer. An unbelievable one gets the password changed, and they follow the call back stop by stop. Fixing your line at any stop ends the trail there. Erasing a line also ends it, but the gap shows, and the password changes.
4. **If they reach the end,** police drive to where you dialed from. At the hideout this becomes a raid with the usual tip-off, so there is time to hide things. At a phone booth it opens a Search Zone. The first time, a contact phones to warn you and explains the log.

### Live support
During a heist, the same network is played as a chase: the building's operator hunts you from machine to machine while you hold something for your friends. This is the Break-In prototype, on the building's real network.
- **You can** loop a camera, hold a shutter, delay the alarm call, see guards, or ring a desk phone to pull a guard away. Each lasts only while you hold that machine, so you choose which one your friends need most.
- **Preparation carries over.** Passwords you already have open those machines at once, and a line tap gives a second way in.
- **Solo:** set one thing in advance from a computer inside, such as one camera loop on a timer.

### The Switchboard
An app on the laptop with a few jobs at a time. Crooked jobs pay Dirty Cash and police jobs pay Clean Cash. The culprit is always a townsperson. A wrong name loses the job.

Each mystery type has its own kind of thinking, at least two routes to the answer, and false leads:
- **The till:** who was there every time?
- **The call:** follow a break-in back through two buildings, one of which has a slow clock.
- **The bill:** which supplier is really an employee?

Some answers leave a choice: tell the client, warn the culprit, or ask them for money. Warned people remember, and may tip you off later.

### What keeps it interesting
- **Buildings differ.** Each Big Score is written by hand and has one habit of its own: the Gem Exchange splits its codes, the precinct checks every log twice, the casino calls you back.
- **Programs** are the gear: disks found in offices or bought. Examples: one warns you when the owner comes back, one slows a trace, one copies mail to read later. Two can run at once. None of them guesses a password.
- **Places remember.** After a break-in, staff change habits: notes come off the desk, a second person checks the log, a line tap is looked for. It fades over a few days.
- **Later jobs** cross more buildings and mix mystery types.

## Approaches
- **A. Big Scores by hand, the rest generated from written parts.** Picked, with the changes below.
- **B. Everything by hand.** Best quality, slowest, and nothing new on a second visit.
- **C. Everything generated.** Fastest, but repeats soonest in a small town that players visit again and again.

Changes agreed after studying an existing game in this genre: build the town from one number, trace on changes instead of time, two speeds of danger, clues split between computer and room, and mail that gives away routines.

## How it is built
- **`townNet.ts`**, a standalone module: `build(seed, changes)` returns the same networks, staff, passwords and clues in every game. Each random choice has its own label, so one change never reshuffles the rest.
- **The crew server stores only the changes:** new passwords, log lines, line taps and how wary a building is. In the prototype that is about 2 KB, next to a 43 KB town. An older server must not break the game: changes then last for the session.
- **Each player's game owns** its call, trace and notebook. The host's game runs staff, as it does now.
- Computers, desks and notes are placed by Site ID. Names and roles come from one list that the world and the network both use.
- A checker in `test:scenarios` proves for many seeds that every password, code and job can be solved by phone alone, and on foot alone.

## Order of work, one PR each
1. **The network and its checker.** No screen yet.
2. **The Gem Exchange on foot:** terminal, desks, notebook, and a dial on the safe (drilling, 60 s, stays).
3. **The phone:** laptop and booths, routes, both dangers, police.
4. **The Switchboard** with the three mysteries.
5. **Live support** at the Gem Exchange.
6. **The rest of town,** then the other Big Scores. Harbor Credit waits for #594.

Before step 1: an ADR for the above, changes to ADR-026 (two more laptop apps) and ADR-037 (codes as another way through), and glossary terms.

## What the prototypes showed
- Random play wiped the target record on 63% of nights in the first version and 0% once passwords had to be worked out. In the town prototype it never opened the safe.
- Every password, code and job in 120 test towns can be solved both ways.
- Bots opened the safe in 2.3 minutes on foot and 3.3 by phone. Travel there took 14 seconds, so this must be measured again in the real town.
- Not yet shown: that people enjoy it. Bots cannot tell us.

## Done when
- Random play opens a safe or names a culprit in under 5% of runs.
- On foot is quicker than by phone for most targets, travel included, and neither is under half or over twice the other.
- The checker finds no unsolvable town in 500 seeds, and the same seed gives two players the same town.
- Noah and a friend have each played a phone run, a walk-in and a live heist, and want to play again.
- Each visible step passes its own blind review.

## Left to the builder
Exact timings, the wording of mail and notes, network shapes, and which programs come first.
