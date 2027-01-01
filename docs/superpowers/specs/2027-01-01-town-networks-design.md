# Town networks: terminal hacking with clues in the world

**Status:** proposed. Nothing gets built until Noah approves this document. Decisions marked **(Noah)** are his. Everything else is Claude's proposal.

## Why
Computers in town are props today. Noah wants every one of them on a real network, reached by phone or by walking in, so that hacking makes the rest of the game better: read a sticky note, open the manager's email, and dial the safe instead of drilling it. **(Noah)**

**The feeling to aim for:** getting away with a lie. You are somebody else on their own machine, and the evidence has to agree.

**Who it is for:** a player who only wants to hack, a player preparing a heist, and a friend helping a crew live.

## Goals
- Every computer belongs to its building's network, and anything can be reached from home if you are good enough. Going there gives clues and shortcuts that skip steps. Each Big Score keeps one thing that only somebody inside can get. **(Noah)**
- **Hacking never takes the loot.** Vaults are emptied and paintings are cut out in person. From a computer you can only make a Big Score easier to rob, for 30 minutes. **(Noah)**
- Hackers get a Big Score of their own, which can't be done on foot. **(Noah)**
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
4. The manager's email holds half the safe code. The other half is taped inside the desk drawer, and nowhere else. That is the Gem Exchange's one thing you have to go in for.
5. Your log-on is in the log, at an hour when the appraiser had gone home. The manager was in that evening, but their own computer shows them at work on it, so blaming them would not hold. The security man was in, is allowed on that machine, and takes his break alone. You put his name on it.
6. That night your friend opens the safe without a sound, while you hold the cameras from the booth. Nobody knows until the manager next opens it, a good ten minutes later.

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
| `write moss as tully` | Sends a request in somebody else's name |
| `log`, `name 4 tully`, `erase 4` | Shows the log and changes your own lines |
| `copy 3`, `run` | Takes proof or a file, or starts a program |
| `bye` | Hangs up |

Tab finishes a word, the up arrow repeats, and every word on screen can be clicked instead of typed. Passwords are always typed. Anything you read is noted in your **Notebook**, which never points out what matters. A note is only your word: **proof** is a copied file, or a paper taken from a desk.

### Networks
- Each building has 2 to 8 computers, joined in a shape that differs by building. Each computer has an owner.
- The outermost one answers the phone. Deeper ones are reached through the ones before them. Cameras, alarm and safe records are deepest.
- Every password comes from facts about its owner: usually a rule ("boat, then slip number") and a fact that may be out of date ("moved to slip 46").
- Every password and code has at least two routes: one that never leaves the phone, and a shorter one in the room. The one exception is each Big Score's inside-only thing.
- **The puzzles move on.** Each owner keeps their habit, such as the boat and slip number, so knowing people is what you get better at. The fact behind it changes: one owner per building about every 30 real minutes, and everyone's after a robbery there. Facts used by a job you have taken stay put for 30 minutes, unless the building is robbed. The mail and the desk change with it, and old pages stay true only for old passwords.

### In the building
Each way in can do something the other can't. **On foot** you can take papers, clip taps, flip breakers and start deep inside, but people can see you. **By phone** you can work in several buildings in one evening and nobody can grab you, but you have to come in through every machine, and calls can be traced.

| You do this | It gives you |
|---|---|
| Look at a desk: sticky notes, photos, mugs, calendars, bills | The facts behind a password. Some are old or belong to someone else |
| Take a paper from it | Proof for a job with no copying and no trace, but its owner misses it at their next shift |
| Look through a window, or stand behind someone typing | The same, without going in |
| Sit at a computer | You start there and skip every machine before it. No call means no trace |
| Clip a **line tap** on a computer | That machine answers your calls directly for about 30 real minutes, or until the systems person of a wary building finds it. One per building |
| Take the backup tape | Read one computer's mail at home, as it was last night |
| Flip the breaker (#798) | Everyone is logged off for about 20 seconds, and the staff go to look |
| Follow or call a member of staff | Learn when their desk is empty |

Rooms follow the existing zones (ADR-027). Staff walk unmasked visitors out of private rooms, guards react to what they see, and sitting at a screen does not hide you.

### People and time
- **A town day is 6 real minutes, so it is played in six blocks of one minute:** morning, midday, afternoon, evening, late, night. In each block a person is in, on a break, or out. Logs, rosters and mail all speak in blocks, so an alibi is something you can work out on paper.
- Breaks last one whole block and fall in the same one every day. Mail mentions them, and that helps a heist as much as a hack. Staff sit at their desk in both the world and the network, or in neither.
- Anything meant to last is counted in real minutes of play in town, never in town days.
- Logging in as someone who is already at their desk gets you noticed.
- **You can lie to them.** `write` sends one of a few requests in a colleague's name: come to another room, read me that number again, log in and check something. It works only if the sender would really ask that person for it, is in the building, and is not in the same room. Mail tells you who asks whom for what. You can write it ahead and choose the block it goes out in. The reply lands in the mailbox of the person you pretended to be and stays unread for one more block, so you have time to fetch it before they see it. Each request works once on a person until their facts change. A lie that doesn't fit makes them wary, and they mention it to the systems person.

### Getting caught
1. **Reading is free, except on the deepest machines.** There is no time limit on a call. But the security and safe records are watched, so opening mail there by phone starts a trace. And jobs pay for proof, which has to be taken.
2. **Taking or changing something by phone starts a live trace:** copying, turning off a camera, or too many wrong passwords. Fixing the log never does. A copy takes 20 to 40 seconds on the line, and hanging up loses it. The trace crawls back along your route. Each stop adds time, and a sharper systems person is faster. Hanging up **pauses** it. For the next 30 real minutes, any call into that building, yours or a friend's, starts where it stopped. So each building gives the crew a budget, and a longer route buys more of it.
3. **The log is the slow danger,** by phone and on foot. The systems person reads the logs on each shift. A line is believable if that person
   - was in the building in that block,
   - is allowed on that computer, and
   - has no alibi: no log-on of their own elsewhere, and nobody who took a break with them.

   A line counts for the block you logged on in, however long you stay. Sometimes nobody fits, and then the good move was to wait for another block. This goes for the computer's owner too.
   **Whoever you blame pays for it.** They are questioned, you see it in the mail, and for the next 30 minutes they take their breaks with somebody. So the same name does not work twice, and a good liar runs out of people.
4. **An unbelievable line** gets the password changed and makes the building wary. If it came by phone, they follow the call back, one stop every 20 seconds. If it came from inside, they ask who was seen. A witness who saw you at that desk opens a Search Zone, and guards there know you for 20 minutes.
5. **Ending a trail:** a believable line at a stop ends it there, but each stop can do that only once until it stops being wary. Erasing a line only buys one shift, because the gap shows and they start to ask around.
6. **If they reach the end,** police drive to where you dialed from. At the hideout this becomes a raid with the usual tip-off, so there is time to hide things. At a phone booth it opens a Search Zone. If you have left, anyone who saw you there describes you, and the booths in that district are watched for 20 minutes. The first time, a contact phones to warn you and explains the log.

### Setting up a Big Score
Before a robbery, a hacker can change things on the building's network. Each change lasts **30 minutes of play in town** and then the building puts it right. **(Noah)**

| Change | What the crew notices |
|---|---|
| Loop one camera | It sees nothing until the time is up |
| Rewrite the guard rota | One guard's round is shorter, or the guard with the bar door's key is on duty |
| Put a name on the visitor list | Staff don't walk that player out of the private rooms |
| Send the alarm call the long way round | Police hear about it later |
| Report a shutter as broken | It stays up when the alarm rings |
| Find the safe code | The safe opens without the drill. The code is changed after 30 minutes too |

- **None of them opens a vault or moves any loot.** The doors and the alarm still work as in ADR-037.
- Each change starts a trace like any other, so a crew rarely gets all of them. They can't be topped up: once one wears off, it has to be done again.
- The whole crew sees what is set up and how long is left. A player alone can do the setup first and then the robbery.

### Live support
During a heist the network is played live, as a chase across the building's own map of machines. The operator replaces the live trace while it lasts.

- **The operator** is the building's systems person, or an alarm company when nobody is on duty. Once something odd happens they come in at the front computer, far from the cameras, and step to a neighbouring machine every 10 seconds, towards the last one where you did something. You always see where they are. If they reach your machine, they throw you out and that machine is closed to you for 30 seconds.
- **You** sit on one machine and hold what it controls: loop a camera, keep a shutter up, delay the alarm call, watch the guards, ring a desk phone to pull a guard away. It lasts while you stay and for 5 seconds after. Moving takes a second between machines you have a password for, and longer where you have to work one out.
- **They learn.** Luring them to the same machine twice doesn't work, and each time they throw you out they get a little faster.
- **You push back** with what you prepared: a password lets you lock one door behind you, a line tap gives you a second place to come in, and a false line sends the operator the wrong way. Each is used up.
- **The choice:** the crew needs the camera and the shutter, they are three machines apart, and the operator is between them.
- **When it goes badly** the crew loses your help for a while. It never raises the alarm by itself.
- **Solo players get it too.** Some Switchboard jobs are live: visit three machines in the right order and stay long enough at each to move money or wipe a tape. On a heist alone, you use what you set up beforehand.

This is the Break-In prototype, on the building's real network. The chase is tested in that prototype before step 1, on a ring of machines and on a straight line. On a ring you may dodge forever, and on a line you may be trapped. If so, the operator will lock one connection at a time, where you can see it.

### The hackers' own Big Score
An eighth Big Score that happens on the network. Nobody can rob it on foot, because there is nothing there to carry. **(Noah)** Walking in somewhere can still give you a clue, but is never needed. Like the others it has one feeling, one main action and one way of going wrong, it works alone, and a friend gets a useful job.

**The Wire (proposed).** Harbor Credit Tower sends the day's money out over Metro Telephone. You make one payment go to you instead. *Feeling:* nerve.
1. **Choose the payment.** Each of tonight's real payments has its own size, two officers who must sign it, a usual hour, and a number the bank rings back to check. A big one may need an officer who is on a break. A small one may need somebody you blamed yesterday. This choice is what makes each run different.
2. **Make it hold up:** the code word of the day, both sign-offs, and an answer when the bank rings. Mail, habits, lies and logs are the tools. Alone, a line tap or a waiting program is the second officer.
3. **Run with the money.** The bank always notices in the end and follows it from account to account, where you can see it. At each stop you cash out part or move it on, which buys distance and costs a fee. Every weak lie gives the bank a head start. *Goes wrong:* it freezes what it reaches. Losing part of the take is normal.
4. **Collect it.** What you cashed out waits as Dirty Cash at one to three places around town, for a limited time. The theft is only on the network; the cash still has to be picked up. A friend can follow another branch of the money or fetch the bags. A player alone has time for most of it.

- **Pay:** about one player's share of a good Big Score, so staying home never beats robbing. It has a cooldown like the other Big Scores.
- It is only built if the lying and the chase turn out to be fun.

Two blind reviewers saw short versions of three ideas, with "none" allowed. Both ranked The Wire best, 6/10 and worth building only if changed: as written it was a checklist. The steps above are their changes and have not been reviewed again. They were 50 to 55% sure it becomes a great heist to repeat. The other two were **The Long Count** (hold back results and bet on them; too small for a Big Score, maybe a side job) and **The Night Exchange** (take over the phone company; the same chase on a bigger map, with no prize).

### The Switchboard
An app on the laptop with a few jobs at a time. Crooked jobs pay Dirty Cash and police jobs pay Clean Cash. The culprit is always a townsperson.

**Naming someone takes a name and two pieces of proof that fit together.** The client reads them. A wrong name or weak proof loses the job, and that client stops calling for an hour of play.

Every job writes its own records, suspects and false leads into the network, so a building you know well still has something new in it. Harmless oddities turn up all the time, job or no job, so new does not mean important. Each mystery type has its own kind of thinking and at least two routes to the answer:
- **The till:** who was there every time?
- **The call:** follow a break-in back through two buildings, one of which has a slow clock.
- **The bill:** which supplier is really an employee?

We start with these three, at about 25 written clue pieces each. Two more come before the other Big Scores: **the leak** (who wrote this unsigned letter?) and **the swap** (which record was changed, and what did it say before?).

Some answers leave a choice: tell the client, warn the culprit, or ask them for money. Warned people remember, and may tip you off later.

### What it pays
- **Pay follows risk.** From the phone, a hacker earns a little less per real minute than a Quick Stop robber. Going in, or taking a job across more buildings, pays more. Exact numbers come with the balance pass.
- **Time targets:** 3 to 5 real minutes for a code or a simple job, 8 to 12 for a mystery across two buildings.
- **A code beats the drill by being quiet, not quick.** It pays 20% extra on top of any bonus for a clean job. Nobody hears it, and the safe is closed again behind you, so the store stays open and no alarm or Heat follows until somebody looks inside, 10 to 15 real minutes later.

### What keeps it interesting
- **You get better at people.** The facts change and the habits stay, so an experienced player reads one email and knows where to look. Every few hours of play somebody in a building leaves, and a stranger with a new habit takes the desk.
- **Buildings differ.** Each Big Score is written by hand and has one habit of its own: the Gem Exchange splits its codes, the precinct checks every log twice, the casino calls you back at the number you dialed from.
- **Locks differ too,** in ordinary buildings as well, and later ones combine. Besides passwords: machines that only answer calls from another building, ones that only open during the owner's shift, and ones that need two people logged on at once. Alone, a line tap or a waiting program is the second person.
- **Programs** are the gear: disks found in offices or bought. One warns you when the owner comes back, one makes a stop on your route take longer, one waits on a machine and copies what its owner opens next. Two can run at once. None of them guesses a password.
- **Places remember.** After a break-in, staff change habits: notes come off the desk, a second person checks the log, line taps are looked for. It fades over about an hour of play.
- **Later jobs** cross more buildings and mix mystery types.
- **Something to build up:** a second phone line, more program slots, and your own relay, a rented back room that is a stop nobody else watches. A map on the hideout wall fills in with every network you have opened.

## Approaches
- **A. Big Scores by hand, the rest generated from written parts.** Picked, with the changes below.
- **B. Everything by hand.** Best quality, slowest, and nothing new on a second visit.
- **C. Everything generated.** Fastest, but repeats soonest in a small town that players visit again and again.

Changes agreed after studying an existing game in this genre: build the town from one number, trace on changes instead of time, two speeds of danger, clues split between computer and room, and mail that gives away routines.

## How it is built
- **`townNet.ts`**, a standalone module: `build(seed, changes)` returns the same networks, staff, passwords and clues in every game. Each random choice has its own label, so one change never reshuffles the rest.
- **The crew server stores only the changes:** new passwords, staff changes, log lines, line taps, how far a trace got and how wary a building is. In the prototype that is about 2 KB, next to a 43 KB town. An older server must not break the game: changes then last for the session.
- **Each player's game owns** its call and notebook, and runs its own trace. The host's game runs staff, as it does now.
- Computers, desks and notes are placed by Site ID. Names and roles come from one list that the world and the network both use.
- A checker in `test:scenarios` proves for many seeds that every password, code and job can be solved by phone alone, and on foot alone, apart from each Big Score's inside-only thing and the hackers' own Big Score.

## Order of work, one PR each
1. **The network and its checker.** No screen yet.
2. **The Gem Exchange on foot:** terminal, desks, notebook, logs, and a dial on the safe (drilling, 60 s, stays).
3. **The phone:** laptop and booths, routes, both dangers, police, and lying by mail.
4. **The Switchboard** with the three mysteries, and proof.
5. **Setting up and live support** at the Gem Exchange.
6. **The hackers' own Big Score.**
7. **The rest of town,** then the other Big Scores. Harbor Credit waits for #594.

Before step 1: an ADR for the above, changes to ADR-026 (two more laptop apps) and ADR-037 (codes, setups and an eighth Big Score), and glossary terms.

## What the prototypes showed
- Random play wiped the target record on 63% of nights in the first version and 0% once passwords had to be worked out. In the town prototype it never opened the safe.
- Every password, code and job in 120 test towns can be solved both ways.
- Bots opened the safe in 2.3 minutes on foot and 3.3 by phone. Travel there took 14 seconds, so this must be measured again in the real town.
- Not yet tried: time blocks, changing facts, traces that resume, proof, lying by mail, and live support on a real building's network.
- Not yet shown: that people enjoy it. Bots cannot tell us.

## Blind review of this plan
Five reviews in three rounds, each by a fresh reviewer who knew nothing about us. They got the plan, a neutral description of Grey Hack's gameplay, and a short description of our game.

| Round | Would rather play this than Grey Hack's gameplay, in this town | The physical world is |
|---|---|---|
| 1 | Yes, 60% sure | helpful, not essential |
| 2 | Yes, 68% | close to essential for the fun |
| 3 | Yes, 70% and 66% | helpful |

- **Better than Grey Hack in their scores:** people and deception, the physical world, co-op, ease of learning.
- **Still behind it:** mastery over time, feeling like a hacker, tension, and variety on the 40th session. Ruling out player-written code costs the most, and programs fill only part of that hole.
- The problems found in each round are fixed above. The fixes after round 3 and the setups have not been reviewed. The hackers' own Big Score had a separate review, described in its section.

## Open question for Noah
Is The Wire the hackers' own Big Score?

## Done when
- Random play opens a safe or proves a culprit in under 5% of runs.
- Neither erasing every line nor blaming the same person or role every time keeps a player safe on more than half of nights.
- At Big Scores the best plan the bots find uses both the phone and the room.
- On foot is quicker than by phone for most targets, travel included, and neither is under half or over twice the other.
- The checker finds no unsolvable town in 500 seeds, including after facts have changed, and the same seed gives two players the same town.
- A setup wears off after 30 minutes for everyone, and no hack ever hands over Big Score loot.
- Noah and a friend have each played a phone run, a walk-in and a live heist, and want to play again.
- Each visible step passes its own blind review.

## Left to the builder
Exact timings, the wording of mail and notes, network shapes, and which programs come first.
