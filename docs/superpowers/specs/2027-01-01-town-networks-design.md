# Town networks: terminal hacking with clues in the world

**Status:** proposed. Nothing gets built until Noah approves this document. Decisions marked **(Noah)** are his. Everything else is Claude's proposal.

## Why
Computers in town are props today. Noah wants every one of them on a real network, reached over the internet or by walking in, so that hacking makes the rest of the game better: read a sticky note, open the manager's email, and dial the safe instead of drilling it. **(Noah)**

**The feeling to aim for:** getting away with a lie. You are somebody else on their own machine, and the evidence has to agree.

**Who it is for:** a player who only wants to hack, a player preparing a heist, and a friend helping a crew live.

**The setting:** the internet, websites, Wi-Fi and hacking all exist in this world. **(Noah)** No dialing and no phone lines.

## Goals
- Every computer belongs to its building's network, and anything can be reached from home if you are good enough. Going there gives clues and shortcuts that skip steps. Each Big Score in a building keeps one thing that only somebody inside can get. **(Noah)**
- **Hacking never takes the loot.** Vaults are emptied and paintings are cut out in person. From a computer you can only make a Big Score easier to rob, for 30 minutes. **(Noah)**
- Hackers get a Big Score of their own, which can't be done on foot. **(Noah)**
- Two ways to play on one network: quiet snooping at any time, and live support during a heist. **(Noah)**
- **You hack from a tower at home,** which you buy. Hacking from a car may come later. **(Noah)**
- A job board website, with jobs from the police too. **(Noah)**
- If you are traced, the police come to where you connected from. **(Noah)**
- Every hacking feature of Grey Hack has a version here, unless it is ruled out below. **(Noah)**
- **A skilled hacker has several ways to make real money, each fun, different and satisfying in its own way. (Noah)**
- Progress comes from working things out. Clicking or typing at random gets nowhere.

## Not in this
Hacking other players, a full programming language, stocks, crypto, guilds, or a hacking skill level. No heist ever needs a hacker.

## This would be a failure if
Players click through mail without thinking, every building feels the same by the tenth visit, one of the two ways in is pointless, or a heist crew feels it must bring a hacker.

## One evening with it
1. On your computer at home you open the Gem Exchange's website. It names the staff. You `connect gem`, and the showroom computer's notice board says the appraiser "takes the first letters off a coffee mug".
2. Which mug? One email on the showroom computer would tell you, but you need the clerk's password to read it. Or you walk in during opening hours and look at the appraiser's desk.
3. You read the mug through the office window, drive home, and log in as the appraiser.
4. The manager's email holds half the safe code. The other half is taped inside the desk drawer, and nowhere else. That is the Gem Exchange's one thing you have to go in for.
5. Your log-on is in the log, at an hour when the appraiser had gone home. The manager was in that evening, but their own computer shows them at work on it, so blaming them would not hold. The security man was in, is allowed on that machine, and takes his break alone. You put his name on it.
6. That night your friend opens the safe without a sound, while you hold the cameras from home. Nobody knows until the manager next opens it, a good ten minutes later.

## How it plays

### The terminal
One text terminal, used on every computer, drawn on the real monitor with the room still in view (ADR-026). The world never pauses.

| Command | Does |
|---|---|
| `connect gem via video` | Connects to a building, through others you can already open |
| `wifi` | Lists the Wi-Fi networks near your hideout |
| `scan gem` | Lists the open services at a building or computer, such as mail, files or cameras, with their versions |
| `try coral 3.1` | Uses a known fault |
| `look` | Shows the computers you can reach from here, and who is on them. Also draws them on a map that fills in as you go |
| `watch 2` | Shows a camera's live picture |
| `go office` | Moves to a connected computer |
| `login moss` | Asks for the password |
| `mail`, `read 3` | Lists and opens mail |
| `write moss as tully` | Sends a request in somebody else's name |
| `log`, `name 4 tully`, `erase 4` | Shows the log. You can put another name on your own line; erasing one takes the keeper's level |
| `copy 3`, `send`, `run` | Takes proof or a file, puts one there, or starts a program |
| `bye` | Disconnects |

Tab finishes a word, the up arrow repeats, and every word on screen can be clicked instead of typed. Passwords are always typed. The frame changes colour while you are on somebody else's machine. Anything you read is noted in your **Notebook**, which never points out what matters. A note is only your word: **proof** is a copied file, or a paper taken from a desk.

### Networks
Each building's network is a **recursive tree of devices and subnets**, not a flat list of computers, built from constrained weighted tables per building archetype (`precinct`, `bank`, `gem_exchange`, `hospital`, `casino`, `freight`, `shop`, `home`, `offmap_partner`) and size tier (`SMALL`, `MED`, `BIG`).

- **Hierarchical subnet trees (`Device` tree):** Every building starts at an **Edge Router** (public IP, NAT port-forwarding table, optional Wi-Fi with BSSID/ESSID) leading to **1 to 3 nested subnets** separated by **Sub-Routers / Switches** and **Hardware Firewalls**:
  - **Outer / DMZ Subnet** (`192.168.1.x`): public website host, reception/showroom PC, guest Wi-Fi, and break-room IoT (`CAMERA`, `PRINTER`, `FRIDGE`, `MICROWAVE`, plus staff `SMARTPHONE`s while on shift).
  - **Office / Operations Subnet** (`10.0.1.x` or `172.16.1.x`): staff workstations, file/mail server, POS/records DBs (`employees.db`, `criminals.db`, `students.db`, `bank_account`).
  - **Restricted / Security Subnet** (`10.0.99.x`, Big Scores & Precinct): cameras, alarm controller, and safe/vault records—behind an internal sub-router and hardware firewall, never directly port-forwarded to the internet.
- **Constrained weighted generation (RDS-style tables):** Each archetype defines `always`, `unique`, `min/max`, and weighted entries for sub-routers, switches, device types, and **Public vs. Private service pools**. A Police Precinct structurally generates differently from a Bank, a Gem Exchange, or a residential Wi-Fi LAN on every seed.
- **Harbor City Town Directory **(Noah)**:** Every real, non-player-ownable building in Harbor City has its main public IP address and domain listed in a searchable **Town Directory** (accessible from your browser/terminal). Players can look up any real building's IP to pivot from the terminal into the 3D world (walk in, scout desks, plant a shell stick, follow staff) or walk past a building in 3D and immediately look up its network from home.
- **Lazy off-map partner networks **(Noah)**:** Beyond Harbor City's real buildings, `townNet.ts` lazily synthesizes external partner networks (suppliers, shell companies, off-site backup hosts, ISPs, out-of-town clients, darkweb relays) deterministically from `(townSeed, publicIP)` with bijective IP-to-domain naming. They have no physical building in town, store zero extra state on the crew server until modified, and act as online hops and leads that connect back into Harbor City's real buildings—keeping the 40th session fresh.
- **Every business has a website,** open in your browser: who works there, opening hours, who runs the site. It is the free first look at a target.
- **A neighbour's Wi-Fi is your first win.** From home you can see a few networks close by. Crack one and a trace has to get past the neighbour before it reaches you. It is one extra stop, until they change the password.
- **Dynamic `look` topology map:** As you `scan` and `go` across gateways, `look` reveals routers, switches, firewalls, port forwards, and connected hosts—making lateral movement and pivoting legible.
- **Passwords & moving epochs:** Every password comes from facts about its owner (a habit plus a fact that may be out of date), with an online route and a shorter in-room route (except each Big Score's inside-only thing). Each building also runs on a keyed **epoch**: after a robbery or on a ~2 real-hour cadence, its technical layout (sub-routers, firewall rules, port forwards, library versions) rotates cleanly while its written NPCs, rooms, and story chapters remain intact. Facts used by an active job stay put for 30 minutes unless the building is robbed.

### What can be hacked
Any building in town except the **Fronts** players can own, whether or not somebody owns them yet. **(Noah)** Today those are Apex Pawn, the laundromat and the respray shop, so none of them has a network to break into.

### What every network holds
**(Noah)** This is the most important part: each network has something to find, uncover, steal or otherwise use.

Grey Hack builds its mysteries from 208 clue steps of four kinds (look around, get a log-on, work something out, recover something), two or more in a row, across up to ten networks. But more than half of its network groups have no mystery, and an ordinary computer there holds accounts, mail and a bank log-on. Ours promises more:
- **Every building has all four:** a case to **uncover**, files to **steal**, controls to **use**, and a **lead** into another building. No computer and no account is empty.
- **The truth comes first.** The game decides who did it, when, and where everybody was. Every log, list and mail is written from that, so they agree, and a lie can be caught.
- **A case needs two buildings.** This building's records point at two people. The alibi or the sale is in another building's records. Neither is enough alone. The cases link all the buildings in one loop.
- **Six kinds of reasoning:** match numbers in a log, correct a wrong clock, find the row that differs, see what was changed, follow an item from hand to hand, and recognize somebody's spelling.
- **Innocent people lie too,** and have secrets of their own. A private note never says who is guilty.
- **One wrong name ends the case.** They are warned, and a different case starts there later.
- **Files are worth reading** and not only selling. Each has something in it that you can act on.

### The people in them
**(Noah)** Written characters who are real NPCs, in real buildings. Every computer stands in a room that exists. The rules under this are proposals.
- **Use the names the game already has first:** Sal at Bayline Freight, the fleet drivers, the street buyers and the cab regulars. The person you drive home at night is the person whose mail you read.
- **Their lives move in chapters.** What they want, what they hide and their running jokes go on between visits. Nothing is printed twice.
- **What you do with a case comes back.** Expose somebody or keep quiet, and their papers change next time. It should reach at least two other people too.
- **Money is the problem for two people per building at most.** The others want something else: a brother, a watch, a name on a patent.
- **Cases are written, not filled in.** The answer should come from two personal papers that can't both be true. Tables of numbers are only support.
- **People notice being hacked.** They change their habit, and somebody may set a trap.

### Faults: scan, find, use, climb, spread
Passwords and lies are one way in. **Versioned library faults** are the other, and they are what make you feel like a hacker rather than only an impostor.

1. **Scan.** Every service (`ssh`, `ftp`, `http`, `smtp`, `cam`, `db`, `smartappliance`, `router`, etc.) runs a versioned library (such as `libhttp 3.1` or `routeros 2.4`). `scan` shows open/closed ports, port forwards, and library versions from anywhere; in the room, versions also appear on equipment stickers and service manuals.
2. **Find.** Each library version deterministically generates **1 to 4 faults** across simulated memory zones (normal zones plus deeper hidden zones with higher-privilege outcomes), identical on every machine in town running that version. You learn them from manuals, sysadmin mail, Switchboard bulletins, zero-day rumors, or by testing (10 seconds per test; a failed test tells you *which* precondition failed, and a 3rd failed test of the same version within 30 minutes starts a trace).
3. **Use.** Every fault is a deterministic **`(Preconditions[], Outcome, Privilege)`** tuple tied directly to network topology and machine state:

| Preconditions (`Required`, 0 to 3 per fault) | Outcomes (`HackResult`) |
|---|---|
| `LOCAL_NETWORK` — must attack from inside the same subnet (rewards pivoting or a USB shell stick) | `SHELL` — interactive terminal access (Guest, Owner, or Keeper) |
| `PORT_FORWARD` — at least N port forwards configured on the router | `COMPUTER` — read/write filesystem & config access without a shell |
| `CONN_GATEWAY` — at least N devices using this router as gateway | `SINGLE_FOLDER` — read-only access to one folder |
| `LIBRARY_DEP` — another library at version `>= X` installed on the target | `CHANGE_PASS` — force-reset a user's password (they notice next shift) |
| `ANY_ACTIVE_USER` / `OWNER_ACTIVE` / `KEEPER_ACTIVE` / `GUEST_ACTIVE` | `FIREWALL_DISABLE` — drop the router's hardware firewall blocking an inner subnet |
| `MIN_ACCOUNTS` — at least N registered user accounts on the machine | `OVERRIDE_SETTINGS` — alter router/service settings or port forwards |
| `PATH_EXIST` — a specific path or backup (e.g., `/boot`, night backup) exists | `DEVICE_CONTROL` — directly loop a camera, pop a smart appliance, or trigger a non-vault control |

4. **Climb.** Three privilege levels: **Guest** (notice board, shared files, LAN scan), **Owner** (their own mail, files, saved creds), and **Keeper** (log edits/erasure, accounts, firewall rules, service versions). Partial outcomes (`SINGLE_FOLDER`, `FIREWALL_DISABLE`, `CHANGE_PASS`) turn a single break-in into a multi-step pivot chain instead of a binary pass/fail roll.
5. **Spread.** Pivoting onto an outer PC or planting a USB shell stick unlocks `LOCAL_NETWORK` faults and lets you scan internal sub-routers, firewalls, IoT devices, and Restricted subnets that never face the internet.

- **Solvability invariants (never a dead-end RNG roll):** Every edge router library version is guaranteed at least one valid entry fault (`ForceRouterVulns`), and starter/easy buildings guarantee an external port forward (`EnsureEasyNetworkHasPortForward`). Every building remains solvable via passwords/on-foot even if every fault is patched.
- **Big Score rule stays intact:** Faults can drop firewalls, pivot into Restricted subnets, and assist setups/live support, but **hacking never takes Big Score loot**—vaults and paintings are always taken in person, and each Big Score still keeps its one inside-only physical element.
- **A fault leaves an unnamed log line.** Nobody believes that line until you put a believable name on it.
- **Living patch economy:** Knowing a fault helps across every building running that version. Bulletins circulate roughly every 2 real hours of play: new faults appear, careful buildings auto-patch sooner, and careless ones lag behind. Bigger buildings have sharper sysadmins who patch faster, trace faster, and check logs twice. **(Noah)**
- **Getting caught burns it. (Noah)** The building that caught you patches first; repeated detections spread the patch town-wide for the whole crew.
- **Nothing fails by luck.** A fault works deterministically if its preconditions hold and the library is unpatched, and explicitly states which precondition failed if not.
- **Old versions come back.** A machine restarted after trouble loads last night's backup drive; swapping in an older backup drive in person restores older library versions and their faults.
- **Zero-days & reporting:** Every program has an undiscovered zero-day fault. Report a fault to its maker for Clean Cash (fixing it town-wide), sell it on the darkweb (letting the rival use it), or keep it private.

### Tools you build up
- **Routines.** Save up to eight commands you have already typed, with blanks to fill in, and run them as one. It is as quick as a fast typist, leaves the same log lines and stops at the first surprise. It takes a little memory and can be handed to a friend on a USB stick. This is our answer to writing your own programs.
- **Password list.** The keeper can copy a building's scrambled passwords. Your computer at home cracks them while you do something else, faster with a better processor or GPU. Lazy ones fall out. For careful ones you get only the shape ("four letters, two numbers"), which tells you which clue to look for.
- **Back door.** The program version of a shell stick: the computer connects out to *you*, so its firewall doesn't matter. One stick or back door per building, until the systems person looks for it.
- **Your own account.** A keeper can add a made-up employee. It works until somebody counts the staff list.

### Programs
**(Noah)** for the rules in this section. Programs give you **new abilities**. They don't level up and have no built-in weakness, because memory and patches are what limit them.

- **Memory (RAM) decides how much you can run at once.** Every task takes some, and bigger programs take more. If it doesn't fit, it won't start until you close something. Open windows cost nothing.
- **The processor and GPU make tasks faster,** such as cracking passwords. They draw power from the hideout like the printers do.
- **Long tasks keep running while you are out in town,** and your phone tells you when one is done. They pause when you log off or the power fails.
- **Programs run on exploits.** Payload programs hold a slotted Library Fault (e.g., `libhttp 3.1`). When the fault inside is patched at a building, the program works in fewer places until you swap in a fresh exploit—an **instant swap from your Notebook** once you know the fault (zero recompile busywork). The program itself is yours for good and a raid can't take it.
- **Shared runtime model (`programs.ts` → `intrinsics.ts`):** Every program has a RAM cost, an execution mode (**Tower-side** running on your home rig, or **Payload-side** deployed onto a target host via its exploit slot or login), and a real process/log footprint handled centrally in `intrinsics.ts`.
- **Getting them:** a **Hacker** branch on the research tree (#950), with its rules: pay to open it, or find it, steal it or get a copy from a friend. Three (`Mimic`, `Worm`, `Swarm`) are never sold—you steal those from hard Restricted servers or from the rival's home computer.

| Program | RAM | Mode & Exploit Slot | What it lets you do (`intrinsics.ts` + 3D World) | Get it | Step |
|---|---|---|---|---|---|
| **Keylogger** | 1 GB | Payload (`GUEST`+ or fault) | Quiet background process on an NPC's PC; captures plaintext creds next time their schedule puts them at the desk and pings your phone. Detectable by sharp Keepers. | Buy | 3 |
| **Mirror** | 2 GB | Tower + Payload (`OWNER` or `COMPUTER` fault) | Streams a live low-res view of the target PC's screen while the NPC works (watch typed passwords, read mail without a read flag, see when they leave). | Buy | 3 |
| **Trojan** | 2 GB | Payload wrapper (social engineering) | Bundles another payload (`Keylogger`, `Sleeper`, `rshell`) inside a `write` email attachment. When opened, runs with the victim's `OWNER` privilege—bypassing edge firewalls & `LOCAL_NETWORK` locks. | Buy | 3 |
| **Decoy** | 3 GB | Tower (1+ bounce host) | Hooks your route to point an active `AdminMonitor` or `PassiveTrace` at another opened building or the rival's home IP; burns that bounce stop once investigated. | Buy | 5 |
| **Puppet** | 4 GB | Payload (`DEVICE_CONTROL` fault or `OWNER` on ops/security subnet) | 3D-world actuator: unlock maglocks, hold shutters, kill/flash lights, trigger fire sprinklers (clearing rooms), or play PA distractions. Draws the live Operator immediately during a heist. | Buy | 5 |
| **Sleeper** | 3 GB | Payload (`OWNER` or fault) | Conditional one-shot trigger (`IF <event> THEN <action>`) so solo players can be in two places at once (e.g., *"when guard logs off → fire Puppet on shutter"* or *"at Night → sign Wire transfer"*). | Buy | 5 |
| **Hot Mic** | 2 GB | Tower + Payload (`GUEST`+ on office PC or staff `SMARTPHONE`) | Taps room audio/subtitles of nearby 3D NPCs and records voice samples needed for **Mimic**. | Buy | 6 |
| **X-Ray** | 3 GB | Tower (runs over `scan`) | Deep-topology mapper revealing a building's entire 1–3 tier subnet tree—hidden sub-routers, hardware firewall rules, Restricted subnet IPs, and IoT devices—before you pivot. | Buy | 6 |
| **Badge Printer** | 2 GB | Tower + 3D Hideout (needs copied badge record) | Writes a working physical keycard at your Hideout Bay (reusing `#14`/`#513`) so you or a friend can walk through 3D keycard doors on foot. | Buy | 6 |
| **Time Slip** | 3 GB | Payload (`KEEPER` or `OVERRIDE_SETTINGS` fault) | Shifts a host's system clock by 1–2 town blocks so log lines stamp under a different shift (essential for impossible alibis and *Build an Alibi*). | Buy | 6 |
| **Burn** | 2 GB | Payload (`KEEPER` or active session) | Panic button: instantly scrubs every file, process, shell stick link, and log line you touched on that host and disconnects. Building goes wary, but the trail stops dead. | Buy | 6 |
| **Mimic** | 6 GB | Tower (needs **Hot Mic** voice sample) | Synthesizes a live phone call to any 3D NPC in a colleague's voice (calling a guard away from a vault or passing the bank's callback check during **The Wire**). | Steal | 8 |
| **Worm** | 8 GB | Autonomous Payload (slotted `LOCAL_NETWORK` or `SHELL` fault) | Self-propagates across internal subnets every 60 s, scanning and exploiting neighbors automatically. Loud (triggers active trace fast), built for blitzing large multi-subnet targets. | Steal | 8 |
| **Swarm** | 8 GB | Tower + Botnet (held hosts / rented servers) | Coordinates all held machines to **(a) DDoS Flood** a building off the internet for 1 block (forcing a backup-drive reboot), or **(b) Multi-Hop Veil** traces during **The Wire**. | Steal | 9 |

Sizes are a first guess. A first tower has 4 GB, and a full one has 32.

**The power is in the combinations.** Hot Mic records the manager, Mimic calls the guard away in their voice, and a Sleeper opens the shutter the moment the guard logs off.

On a Big Score, programs work before the robbery, as one of the two setups, and live during it. None of them takes loot, reaching the Restricted subnet still requires pivoting past the internal sub-router and hardware firewall, and each Big Score's inside-only element stays physical.

### The first ten minutes
We watched a two hour first session of Grey Hack. The player solved the fun part, matching a scan to an exploit, but never got into a single computer: an hour went on finding one basic tool, and a mistyped address gave no hint. So:
- **The first tower comes with a kit:** a scanner, a password cracker, one exploit and an easy job it fits. **(Noah)**
- **The first break-in takes about ten minutes.** Wi-Fi, scan, exploit, file, out.
- **Basic tools are never hidden.** Only exploits and special programs have to be found.
- **A scan says what to do next:** "Coral 3.1: you have nothing for this." Click it to see what the shops have for that version.
- **Nobody copies addresses by hand.** Places you find are saved by name.
- **Every failure says why:** wrong place, patched, nobody logged on, not enough memory. A person who doesn't fall for a lie says what gave it away.

### In the building
**The shell stick keeps your home address out of it. (Noah)** It looks like a USB stick, types its own commands in two seconds, and opens a reverse shell. Anything you do through it traces back to the stick, not to you. The danger moves to the moment you planted it: when they find it, they ask who was seen at that desk and check the camera for that block. So plant it unseen, loop the camera, or go back for it. A crew can have two live at once, and a finished trace burns the stick.

Each way in can do something the other can't. **On foot** you can take papers, clip taps, flip breakers and start deep inside, but people can see you. **Online** you can work in several buildings in one evening and nobody can grab you, but you have to come in through every machine, and a connection can be traced. A stick buys you out of that for half an hour, at the price of one visit.

| You do this | It gives you |
|---|---|
| Look at a desk: sticky notes, photos, mugs, calendars, bills | The facts behind a password. Some are old or belong to someone else |
| Take a paper from it | Proof for a job with no copying and no trace, but its owner misses it at their next shift and the building turns wary |
| Look through a window, or stand behind someone typing | The same, without going in |
| Sit at a computer | You start there and skip every machine before it. There is no connection to follow, but taking or changing something still brings somebody to that desk |
| Plug in a **shell stick** | The computer connects out to you, past its firewall, for about 30 real minutes or until somebody finds it. One per building |
| Take the backup drive | Read one computer's mail at home, as it was last night |
| Flip the breaker (#798) | Everyone is logged off for about 20 seconds, and the staff go to look |
| Follow or call a member of staff | Learn when their desk is empty |

Rooms follow the existing zones (ADR-027). Staff walk unmasked visitors out of private rooms, guards react to what they see, and sitting at a screen does not hide you.

### People and time
- **A town day is 6 real minutes, so it is played in six blocks of one minute:** morning, midday, afternoon, evening, late, night. In each block a person is in, on a break, or out. Logs, rosters and mail all speak in blocks, so an alibi is something you can work out on paper.
- Breaks last one whole block and fall in the same one every day. Mail mentions them, and that helps a heist as much as a hack. Staff sit at their desk in both the world and the network, or in neither.
- Anything meant to last is counted in real minutes of play in town, never in town days. The one exception is anything on a shop's books, such as orders, which follows the town week (42 real minutes).
- Logging in as someone who is already at their desk gets you noticed.
- **You can lie to them.** `write` sends one of a few requests in a colleague's name: come to another room, read me that number again, log in and check something, open this attachment, put the old version back, restart it because the site is down, let this visitor see the cameras. It works only if the sender would really ask that person for it, is in the building, and is not in the same room. Mail tells you who asks whom for what. You can write it ahead and choose the block it goes out in. The reply lands in the mailbox of the person you pretended to be and stays unread for one more block, so you have time to fetch it before they see it. Each request works once on a person until their facts change. A lie that doesn't fit makes them wary, and they mention it to the systems person.

### Getting caught
1. **Reading is free, except on the deepest machines.** There is no time limit on a connection. But the security and safe records are watched, so opening mail there online starts a trace. And jobs pay for proof, which has to be taken.
2. **Taking or changing something online starts a live trace:** copying, turning off a camera, or too many wrong passwords. Fixing the log never does. A copy takes 20 to 40 seconds, and disconnecting loses it. The trace crawls back along your route. Each stop adds time, and a sharper systems person is faster: 45 seconds a stop to start with, 30 for a sharp one. So a direct connection is long enough for one copy. Disconnecting **pauses** it. For the next 30 real minutes, any connection to that building, yours or a friend's, starts where it stopped. So each building gives the crew a budget, and a longer route buys more of it.
   **From inside,** the same clock runs, and at the end a guard walks to that desk.
3. **The log is the slow danger,** online and on foot. The systems person reads the logs on each shift. A line is believable if that person
   - was in the building in that block,
   - is allowed on that computer, and
   - has no alibi: no log-on of their own elsewhere, and nobody who took a break with them.

   A line covers every block you stay on, and the name on it must fit all of them. An owner who comes back to their desk sees you there. So one quiet minute buys one minute. Sometimes nobody fits, and then the good move was to wait for another block. This goes for the computer's owner too.
   **Whoever you blame pays for it.** They are questioned, you see it in the mail, and for the next 30 minutes they take their breaks with somebody. So the same name does not work twice, and a good liar runs out of people.
4. **An unbelievable line** gets the password changed and makes the building wary. If it came over the internet, they follow the connection back, one stop every 20 seconds. If it came from inside, they ask who was seen. A witness who saw you at that desk opens a Search Zone, and guards there know you for 20 minutes.
5. **Ending a trail:** a believable line at a stop ends it there, but each stop can do that only once until it stops being wary. Erasing a line only buys one shift, because the gap shows and they start to ask around.
6. **If they reach the end,** the job you were on fails, every password you used along the way is changed, and police come to where you connected from. At the hideout this is a raid with the usual tip-off. They take your hardware, your Dirty Cash and any stolen money still sitting in throwaway accounts. **(Noah)** When the tip-off comes you can pull out parts by hand, such as the GPU and memory, and carry or hide them. There is not enough time for all of it, and running tasks are lost. If you were at a computer inside the building, it opens a Search Zone there. The first time, a contact phones to warn you and explains the log.

### Setting up a Big Score
Before a robbery, a hacker can change things on the building's network. Each change lasts **30 minutes of play in town** and then the building puts it right. **(Noah)**

| Change | What the crew notices |
|---|---|
| Loop one camera | It sees nothing until the time is up |
| Rewrite the guard rota | One guard's round is shorter, or the guard with the bar door's key is on duty |
| Put a name on the visitor list | Staff don't walk that player out of the private rooms |
| Slow down the alarm message | Police hear about it later |
| Report a shutter as broken | It stays up when the alarm rings |
| Hold a bridge | One exit bridge closes a minute later than the others |
| Find the safe code | The safe opens without the drill. The code is changed after 30 minutes too |

- **None of them opens a vault or moves any loot.** The doors and the alarm still work as in ADR-037.
- **Two at a time,** so the crew has to choose, and a friend at the terminal still has plenty to do live. A looped camera and a broken shutter can't both be set up. Each change starts a trace like any other. They can't be topped up: once one wears off, it has to be done again.
- The whole crew sees what is set up and how long is left. A player alone can do the setup first and then the robbery.

### Live support
During a heist the network is played live, as a chase across the building's own map of machines. The operator replaces the live trace while it lasts.

- **The operator** is the building's systems person, or an alarm company when nobody is on duty. Once something odd happens they come in at the front computer, far from the cameras, and step to a neighbouring machine every 10 seconds, towards the last one where you did something. Holding a camera or a shutter counts, every second you hold it. You always see where they are. If they reach your machine, they throw you out and that machine is closed to you for 30 seconds.
- **You** sit on one machine and hold what it controls: loop a camera, keep a shutter up, delay the alarm call, watch the guards, ring a desk phone to pull a guard away. It lasts while you stay and for 5 seconds after. Moving takes a second between machines you have a password for, and longer where you have to work one out.
- **They learn.** A machine you have let go of lures them only once, but one you are holding always draws them, and each time they throw you out they get a little faster.
- **You push back** with what you prepared: a password lets you lock one door behind you, a shell stick gives you a second place to come in, and a false line sends the operator the wrong way. Each is used up.
- **The choice:** the crew needs the camera and the shutter, they are three machines apart, and the operator is between them.
- **When it goes badly** the crew loses your help for a while. It never raises the alarm by itself.
- **Solo players get it too.** Some Switchboard jobs are live: visit three machines in the right order and stay long enough at each to move money or wipe a recording. On a heist alone, you use what you set up beforehand.

This is the Break-In prototype, on the building's real network. The chase is tested in that prototype before step 1, on a ring of machines, on a straight line and in a building with only three. On a ring you may dodge forever, and on a line you may be trapped. If so, the operator will lock one connection at a time, where you can see it.

### The hackers' own Big Score
An eighth Big Score that happens on the network. Nobody can rob it on foot, because there is nothing there to carry. **(Noah)** Walking in somewhere can still give you a clue, but is never needed. Like the others it has one feeling, one main action and one way of going wrong, it works alone, and a friend gets a useful job.

**The Wire (Noah).** Harbor Credit Tower sends the day's money out over its own network. You make one payment go to you instead. *Feeling:* nerve.
1. **Choose the payment.** Each of tonight's real payments has its own size, two officers who must sign it, a usual hour, and a person the bank rings to check. A big one may need an officer who is on a break. A small one may need somebody you blamed yesterday. This choice is what makes each run different.
2. **Make it hold up:** the code word of the day, both sign-offs, and an answer when the bank rings. Mail, habits, lies and logs are the tools. Alone, a shell stick or a waiting program is the second officer.
3. **Run with the money.** The bank always notices in the end and follows it from account to account, where you can see it. At each stop you cash out part or move it on, which buys distance and costs a fee. Every weak lie gives the bank a head start. *Goes wrong:* it freezes what it reaches. Losing part of the take is normal.
4. **Collect it.** What you cashed out waits as Dirty Cash at one to three places around town, for a limited time. The theft is only on the network; the cash still has to be picked up. A friend can follow another branch of the money or fetch the bags. A player alone has time for most of it.

- **Pay:** about one player's share of a good Big Score, so it stands next to the other Big Scores and doesn't beat them. It has a cooldown like the other Big Scores.
- It is only built if the lying and the chase turn out to be fun.

Two blind reviewers saw short versions of three ideas, with "none" allowed. Both ranked The Wire best, 6/10 and worth building only if changed: as written it was a checklist. The steps above are their changes and have not been reviewed again. They were 50 to 55% sure it becomes a great heist to repeat. The other two were **The Long Count** (hold back results and bet on them; too small for a Big Score, maybe a side job) and **The Night Exchange** (take over the phone company; the same chase on a bigger map, with no prize).

### The Switchboard
A job board website with a few jobs at a time. Crooked jobs pay Dirty Cash. Police jobs and honest clients pay Clean Cash. The culprit is always a townsperson.

**Naming someone takes a name and two pieces of proof that fit together.** The client reads them. A wrong name or weak proof loses the job, and that client stops calling for an hour of play.

Every job writes its own records, suspects and false leads into the network through a **Truth-First Chain Injector** (modeled on Grey Hack's `MissionGen` / `ConfigureChainMission`):
- **Multi-hop chain generation:** A job starts from a deterministic seed (`derive(townSeed, "mission", missionId)`) and generates a truth graph across **2 to 4 networks** (real Harbor City buildings plus optional off-map partner networks), split into ordered target stages.
- **Role & artifact injection:** The injector tags real staff slots with mission roles (`guilty`, `victim`, `blackmailed`, `forcedPass`) without erasing their written character, plants `CompanionFileSpec` evidence files (receipts, encrypted logs, memos with explicit permissions) onto target hosts, and resolves runtime tags (`localIP`, `publicIP`, `email`, `filename`) so emails and router logs across buildings agree 100%.
- **8 Procedural Contract Archetypes:** Crooked (`SABOTAGE`, `FRAUD`, `RANSOM`, `CORPORATE_ESPIONAGE`) and Police (`EXTORTION`, `IDENTITY_THEFT`, `EVIDENCE_FABRICATION`, `ACCESS_SALES`), layered alongside the written mysteries below so the 40th session stays varied.
- **Passive world signals (no job required):** Every building designates a `CredentialTrafficNpc` (whose periodic LAN traffic leaks creds to a keylogger/sniffer) and occasionally seeds a `ZeroDayRumor` in staff mail pointing to an unpatched library version elsewhere in town.

Harmless oddities turn up all the time, job or no job, so new does not mean important. Each mystery type has its own kind of thinking and at least two routes to the answer:
- **The till:** who was there every time?
- **The break-in:** follow a break-in back through two buildings, one of which has a slow clock.
- **The bill:** which supplier is really an employee?

We start with these three, at about 25 written clue pieces each. Two more come before the hackers' Big Score: **the leak** (who wrote this unsigned letter?) and **the swap** (which record was changed, and what did it say before?).

Some answers leave a choice: tell the client, warn the culprit, or ask them for money. Warned people remember, and may tip you off later.

- **Three more mysteries come last:** **the double** (who is using somebody else's name?), **the inside man** (who sells the passwords?) and **the saboteur** (who broke it, and for whom?). Clues also use locked files, file dates and who may open what.
- **Some jobs are never posted.** Now and then an oddity you stumble on is real, and following it opens a bigger case with no client.
- **Two reputations:** the crooked clients and the police each remember your work and offer better jobs. You can work for both.
- **The notice board** carries bulletins, rumours of new faults, and programs for sale.

### Every job
Each job is one or two of **five actions** with its own target and twist: **find** (who or what), **take** (a file or an item), **change** (a record), **plant** (a stick or false proof) and **watch** (a camera or a person). We build the actions once and write jobs on top. **(Noah)** picked the first three and asked for the full list.

**First three, next to the mysteries**
- **Dirty cop** (police; find). Somebody in the precinct sells tips. Compare who looked up which file with which raids went wrong, and bring two proofs.
- **Build an alibi** (crook; change, plant). Put a client in another building at the time of a crime: a log line, the visitor list and, from step 5, a camera clip that all agree. It is judged by the same rules as your own lies.
- **Break-in test** (a business; take, find). They pay you to get in and report how. The guards have not been told. Whatever you report gets fixed, for you too. They pay for each hole. Leave one out and you keep a way in, but if it is used later they know who was asked. One test per building every two real hours.

**Police jobs** come with a legal log-on for one building. Everything you do there is on the record: break in any other way, or touch a log, and the case is thrown out. Any lines of your own in that log are there for them to see.

| Job | Client | Actions | What is different | Step |
|---|---|---|---|---|
| The till, the break-in, the bill | Any | find | The first three mysteries | 4 |
| The leak, the swap | Any | find | Style of writing; before and after | 6 |
| The double, the inside man, the saboteur | Any | find | Locked files, file dates, who may open what | 8 |
| Stakeout | Police | watch | Cameras and number plates, live. Tell the police where to stand | 8 |
| Missing person | Police | find | Phone, mail and last purchases, then go and find them | 8 |
| Stolen goods | Police | find, watch | Follow a parcel from a fake shop to a real door | 8 |
| Clean a record | Crook | change | Remove one charge and leave no gap in the numbering | 6 |
| Find the informant | Crook | find | Dirty cop from the other side. The ending is the point: give the name, lie, or warn them | 8 |
| Free an impounded car | Crook | change | Fix the paperwork, then drive it out yourself | 8 |
| Guard rota for sale | Crook | take | A fetch job with a clock: worth more the fresher it is | 6 |
| Plant evidence | Crook | plant | The person is innocent. You can refuse, or tell them | 8 |
| Rescue | Small shop | find, take | Their files are locked. Find who did it and get the key | 9 |
| Private eye | Insurer or townsperson | watch, find | Follow somebody and prove the lie: the "injured" man who is fine, the partner who cheats | 8 |
| Reporter | Newspaper | take | A fetch job with a result: it becomes town news, and the company changes its habits | 8 |
| Change my grades | Student | change | A small, funny first job | 4 |
| Locked out | A townsperson | find | They forgot their own password | 4 |
| Fetch, wipe or break | Any | take, change | Fills the gaps | 3, 4 |

### The rival
**(Noah)** One computer-controlled hacker works the same town, under a name of their own. They are a real townsperson with a home, a car and habits.
- **You meet them in the logs.** They always use the same fault, the same hours and the same way in. They take jobs off the board and leave shell sticks you can find.
- **Sometimes they frame you:** your address turns up in a log you never touched. Find their real line before the next shift, or the building goes after you.
- **You hunt them over many sessions.** Each habit you prove narrows it down: the fault, the hours, the way in, the car, the door.
- **When you find the home** you choose: give them to the police for Clean Cash, break in and take their hardware and programs, or make peace. A friendly rival warns you about traces and swaps faults with you.
- **They move up with you.** Once one is dealt with, a new one with other habits arrives a few hours of play later.
- **Fair play:** they act only while somebody is in town. They never touch your money, your hideout or a heist under way. They take a job only if nobody has accepted it, and there is never more than one frame at a time.

There is one rival for the whole town, so friends can share what they find. They only frame players who have hacked in the last hour, so nobody else ever has to deal with them. Making peace ends the police reward for good.

### Hacks that pay off in the street
**(Noah)** for the ideas. The rules under them are proposals.

**Blackmail an insider.** Investigate somebody at a bank or another building until you find a secret: debts, a hand in the till, a false name, a second job with a rival.
1. Two pieces of proof make it usable, from their mail, phone, desk or by following them.
2. Ask for **one favor:** leave a door unlocked, leave a keycard out, call in sick, or look away from a screen. It happens in the world, at their next shift, and lasts 30 minutes. It counts as one of the two setups for a Big Score.
3. People differ, and their mail shows how. Some fold, some ask for money, some go to the police, and then the door is a trap. Look before you walk in.
4. A secret works once. Push again and they quit or confess. Paying off their debt instead makes them a friend, good for one favor every two real hours.

**Loot on computers and desks.** Each place holds its own kind, so you know where to look:

| Place | Holds |
|---|---|
| Desk | Papers, keycards, USB sticks, notes |
| Office computer | Mail, saved log-ons, secrets |
| Server | Faults, programs, customer lists to sell |
| The systems person's desk | The best hardware for your own computer |

Hardware has to be carried out, and the machine it came from stops working, so somebody notices.

**Change a shop's prices.** Get into a hardware website's back end, change the price, and order the part to a dead drop.
- A small discount goes unnoticed. A free part shows up when the shop does its books, unless you fix the stock count too, and that only hides discounts up to half price. So a free part is always a race to the dead drop.
- If they catch it before you collect, the parcel is cancelled or the police are watching the drop.
- One changed order per shop each town week, for the whole crew.

**Empty somebody's bank account. (Noah)** Break into one citizen's account, move the money, and clean up behind you.
1. **Find the log-on.** The bank's website asks for a password and a security question. The answers are in that person's life: saved log-ons on their computer, their mail, their phone, photos at home.
2. **Move the money** to a throwaway account, bought on the darkweb or opened in a name you found. You choose how much, but the cover story has to be big enough for it: nobody believes a 5,000 dollar water bill.
3. **Clean up three tracks** before the bank checks its books, at the end of the next block:
   - your log-on in the bank's log,
   - the transfer record, which has to point at something believable, like a bill they really pay,
   - the notice in their mailbox.
4. **Cash it out** at a cash machine as Dirty Cash. The money can't be withdrawn until the bank has checked its books, so skipping the clean-up means losing it. The machine has a camera.

- **Miss a track and it leads somewhere:** the log to where you connected from, the transfer to the throwaway account, which is **frozen** with everything in it, and the notice to a victim who calls the police. If they reach you, your own account is frozen for a while too.
- **Who you pick matters.** Most people have little. The rich ones have a second code sent to their phone, or somebody who watches their money. Mail and houses tell you who is who.
- **New people keep coming.** Each person can be robbed once and then gets careful for good, but staff leave, strangers move in, and now and then somebody comes into money. The game always keeps a few good marks in town, with at least one rich one. After two victims in an hour the bank looks harder at every transfer.
- People remember. A victim's mail shows what it did to them, and a few come to the Switchboard to hire somebody to find the thief.

### Mischief
Bigger tricks, added once the core is fun. None works as a remote robbery of a Big Score building.
- **Flood a building's network.** With Swarm, or with three friends at once, it drops off the internet for a block. The alarm is on a separate connection. Afterwards they restart from last night's backup drive.
- **Lock a crooked business's files** and ask for money. They pay, or they restore the backup drive, unless somebody took it. Police hear about it either way.
- **Other machines:** the printer repeats its last page, the time clock decides who was "in", the heating drives people out of a room, and the break room fridge keeps a shopping list with names on it.
- **Phones.** A staff member's phone is on the Wi-Fi only while they are in the building. It holds their messages and where they will be next.
- **The town's own computers:** look up a number plate to find its owner and where the car was last seen, change a police record for a job, or put your own words on a billboard.

### Four ways to earn a living
Each one tests a different skill and ends in a moment worth telling a friend about. A player can live off any one of them.

| Way | The fun | How skill earns more | The payoff you see |
|---|---|---|---|
| **The ghost:** citizens' accounts | Getting away with it | A stronger cover story carries a bigger transfer | Notes pouring out of the cash machine while the victim's phone stays silent |
| **The finder:** new faults | Working out what nobody knows | The price rises with every test you didn't need | Your name on the bulletin, or the whole town open to you alone |
| **The overwatch:** running a hired crew | Keeping calm with everything moving | Every room the crew clears unseen adds to the haul, and you take a share | Their van pulls up and they hand you your cut in a bag |
| **The investigator:** mysteries | It all suddenly fits | Cases with fewer clues pay more, and so does being right the first time | The arrest, or the envelope that stops it |

**The ghost** is described under citizens' accounts above.

**The finder.** Every program has one fault nobody has found. Buy or steal a copy and experiment on your own test computer at the hideout. Each test changes one thing, such as who is logged on, what is running or what you send it, and the program answers a little differently. **A copy allows only eight tests,** so good questions matter and trying everything fails. Then choose once: sell it to the maker for Clean Cash and see it fixed, sell it on the darkweb for more and watch the rival use it, or keep it. A fault can be sold once in the whole town, and the rival is looking too.

**The overwatch.** A crew of computer-controlled robbers hires you to be their eyes. You get them through a real building in town with live support: loop this camera, hold that door, warn them about a guard, tell them when to run. You see them only through the cameras. Push them for one more room and you may lose somebody. You are paid only if they get away, and a building that was hit is off the list for an hour. Friends can take the crew's place for the same job.

**The investigator.** The same kind of case with the same twist doesn't come back until the others have been used. Experienced investigators get cases that mix two kinds.

**Whatever you learn can be sold, used or given away.** A guard rota, a door code or somebody's secret has a few buyers who each say what they need. The price depends on how well it fits and how fresh it is. The crew can sell each thing once, and later you see the buyer use it in town. This is an extra ending for everything above, not a living of its own.

**The Wire** is the top of all this. It uses the ghost's cover story, the overwatch's nerve and the investigator's eye.

### What it pays
- **Skill pays.** A beginner earns a little less per real minute than somebody robbing Quick Stops. A skilled hacker earns as much as a skilled robber, and about three times what a beginner does.
- **You raise the stakes yourself.** There is no hacking level. You take a richer mark, a harder building, a share instead of a fee. Better clients come from work done cleanly.
- **Clean work pays extra:** nothing traced, nobody wrongly blamed, no alarm.
- **Nothing pays while you wait.** All of it comes from playing. Exact numbers come with the balance pass.
- **Time targets:** 3 to 5 real minutes for a code or a simple job, 8 to 12 for a mystery across two buildings.
- **A code beats the drill by being quiet, not quick.** It pays 20% extra on top of any bonus for a clean job. Nobody hears it, and the safe is closed again behind you, so the store stays open and no alarm or Heat follows until somebody looks inside, 10 to 15 real minutes later. Some safes also hold papers or film that the drill burns.

### What keeps it interesting
- **You get better at people.** The facts change and the habits stay, so an experienced player reads one email and knows where to look. Every few hours of play somebody in a building leaves, and a stranger with a new habit takes the desk.
- **Buildings differ.** Each Big Score is written by hand and has one habit of its own: the Gem Exchange splits its codes, the precinct checks every log twice, the casino sends a one-time code to the owner's phone.
- **Locks differ too,** in ordinary buildings as well, and later ones combine. Besides passwords: machines that only accept connections from another building, ones that only open during the owner's shift, and ones that need two people logged on at once. Alone, a shell stick or a waiting program is the second person.
- **Places remember.** After a break-in, staff change habits: notes come off the desk, a second person checks the log, shell sticks are looked for. It fades over about an hour of play.
- **Later jobs** cross more buildings and mix mystery types.
- **Something to build up:** more memory, a better processor and GPU, faster internet for shorter copies, a bigger drive, and your own rented server, a stop on your route that nobody else watches. A map on the hideout wall fills in with every network you have opened.

## Grey Hack's hacking features, and ours
Checked against its [roadmap](https://steamcommunity.com/app/605230/discussions/1/2561864094342538308/), its November 2026 update and its own list of programs. Ideas only: no text, art or code is taken. The number is the step that builds it.

| Grey Hack | Here | Step |
|---|---|---|
| Port and router scans, network map | `scan`, the map in `look` | 3 |
| Weaknesses by version, with conditions | Faults | 3 |
| Guest, user and root, file permissions | Guest, owner, keeper | 2 |
| Logs, hops through other machines, rented servers | The log, `via`, your own server | 2, 3 |
| Admin traces, live and slow | Both dangers | 3 |
| Conning staff by mail | `write` | 3 |
| Hacked cameras | `watch`, loops | 5 |
| Contracts, police jobs, procedural cases, hidden missions, karma, reputation | The Switchboard | 4, 8 |
| Player scripts | Routines | 6 |
| Cracking password files | Password list | 6 |
| Sniffer, reverse shell, new user accounts | Keylogger, shell stick, back door, your own account | 3, 6 |
| Zero-days, patches, reporting a weakness, rolling a version back | Patches, bulletins, reports, old backups | 3, 6 |
| Hardware and memory limits | The tower: memory, processor, GPU, drive, internet speed | 3 |
| Cracking Wi-Fi | A neighbour's Wi-Fi | 3 |
| Websites, looking up who runs them | Business websites | 3 |
| Denial of service, ransomware | Flooding, locked files | 9 |
| Hackable fridges, printers, phones | Staff phones, other machines | 8, 9 |
| Traffic cameras, finding a car | Number plates, holding a bridge. The town has no traffic lights, and we leave out killing staff in crashes | 5, 9 |
| Hacked bank accounts, transfers, cleaning the bank's log | Citizens' accounts, The Wire | 6, 7 |
| News about attacks | The notice board and billboards | 9 |

**Left out on purpose:** attacks on players, websites, games and challenges made by players **(Noah)**, a programming language, guilds, buying companies, stocks, coins and mods.

## Approaches
- **A. Big Scores by hand, the rest generated from written parts.** Picked, with the changes below.
- **B. Everything by hand.** Best quality, slowest, and nothing new on a second visit.
- **C. Everything generated.** Fastest, but repeats soonest in a small town that players visit again and again.

Changes agreed after studying an existing game in this genre: build the town from one number, trace on changes instead of time, two speeds of danger, clues split between computer and room, and mail that gives away routines.

## How it is built (Option C — Phased Intrinsic-API Architecture)
All core networking, OS, fault, program, trace, and chain logic lives in a standalone, headless-testable module tree under **`src/game/networld/`** so `simulation.ts` only gets thin bridge hooks (Hard Rule 6):

- **`worldSeed.ts`** — Keyed HMAC/hash PRNG (`derive(townSeed, siteId, epoch, label)`) + bijective 32-bit IP↔domain permutation for lazy off-map partners, so changing one building or rotating one epoch never reshuffles the rest of town.
- **`townNet.ts`** — Auto-discovers every real, non-player-ownable building Site ID from `HARBOR_CITY` into the searchable **Harbor City Town Directory** (`siteId → { displayName, archetype, publicIp, domain, district }`), applying hand-authored overrides for Big Scores & key buildings and excluding player Fronts. Generates recursive 1–3 tier `SubnetNode` trees (`router | switch | computer | server | camera | printer | appliance | phone`) via RDS-style archetype tables, plus lazy off-map partner networks from `(townSeed, publicIP)`.
- **`osSim.ts`** — POSIX-lite virtual `FileSystem` (`/bin`, `/lib`, `/etc/passwd`, `/var/system.log`, `/home/<user>`, `/Public/htdocs`), users/groups/permissions (`guest | owner | keeper`), running processes, and Tower RAM/CPU/GPU budgets.
- **`faults.ts`** — Versioned `Library` generator (`Required[] × HackResult`), `ForceRouterVulns` + `EnsureEasyNetworkHasPortForward` solvability invariants, auto-patching, and zero-day registry.
- **`intrinsics.ts` (The Option C Seam)** — Single authoritative capability API (`scanRouter`, `netUse`, `overflow`, `connectService`, `decipher`, `readFile`, `writeFile`, `editLog`, `dropFirewall`, `plantRshell`, `sendSpoofMail`, `controlDevice`) enforcing all permissions, RAM limits, logs, and trace triggers in one place. Built-in CLI commands, clickable terminal UI, Routines, the 14 Programs, the AI Rival, *and* the optional Step 10 scripting VM all call `intrinsics.ts`.
- **`programs.ts`**, **`traceEngine.ts`**, **`missionChains.ts`**, **`cliAndRoutines.ts`**, **`netWorldBridge.ts`** — Shared Program runtime (Exploit Slot + RAM + Trace/Log), dual-speed trace engine (`AdminMonitor` + `PassiveTrace` + live Operator), truth-first `MissionChain` injector (`PreGenNpc` + `CompanionFileSpec` + runtime tags), CLI/Routines frontend, and bidirectional 3D ↔ Net event bridge by Site ID.
- **Co-op sync (`roomSync.ts` / crew server):** Every client builds the base world deterministically from `townSeed` (0 bytes on the wire). Only mutations (`NetWorldDelta`: building epochs, patches, passwords, log lines, shell sticks, dropped firewalls, trace state, rival actions — ~2–10 KB) sync via `{ type: 'net_act' }` / `{ type: 'net_delta' }`, matching the existing `store_act`/`store` pattern. Multiple friends can connect to the same host simultaneously (`AddConnectedPlayer`).
- **Hacks in the street reuse what exists:** laptop orders and their parcels, keycard doors, the town week, and the bank account freeze. Cash machines are only signs today and need to work. A favor is one timed change to one door, item or person, stored and ended the same way as a Big Score setup.
- **The rival** is run by the host's game through `intrinsics.ts` with the same rules and limits as a player.
- **The tower** holds its parts, its programs, and a list of running tasks. Tasks store when they started and how much work is left, so they survive a reload and pause while offline or without hideout power.
- **Automated solvability checker in `test:scenarios` (500 seeds):**
  1. Proves determinism and keyed epoch isolation (rotating one building's epoch never alters any other building).
  2. Proves Town Directory completeness (every real non-Front `HARBOR_CITY` building indexed, zero player Fronts included).
  3. Proves every password, code, and job can be solved online alone and on foot alone (apart from each Big Score's inside-only thing and The Wire), **both with all faults patched and with faults active**.
  4. Proves **subnet isolation**: no security/vault/safe computer is directly port-forwarded on an edge router.
  5. Proves **entry invariants**: every edge router library has ≥1 valid entry fault (`ForceRouterVulns`), and every starter/easy building has ≥1 external port forward (`EnsureEasyNetworkHasPortForward`).
  6. Proves **chain integrity**: every injected Switchboard chain resolves 100% of its runtime IP/email/file tags to real nodes, and every target has a believable window opening within 2 real minutes.

## Alignment with Fun Is Not a Feature
Checked against `docs/research/fun-is-not-a-feature-game-science.md` to close the four blind-review gaps against Grey Hack (mastery over time, feeling like a hacker, tension, 40th-session variety):
1. **Choose a feeling:** Pairs *"getting away with a lie"* with *"mapping and cracking a living system"* via real subnet/firewall topologies.
2. **Planning vs. live control:** Planning chooses route, pivot, and walk-in vs. remote; live control gives a clear `look` subnet map and explicit fault precondition failure reasons—never opaque guessing.
3. **Co-op in the same world:** An on-foot teammate can plant a shell stick past a `LOCAL_NETWORK` firewall or swap a backup drive to downgrade a library while the terminal hacker pivots into the inner subnet; solo players can do both in sequence.
4. **Varied failures, fast recovery:** Non-shell outcomes (`SINGLE_FOLDER`, `FIREWALL_DISABLE`, `CHANGE_PASS`) turn partial wins into footholds instead of dead-ends.
5. **Scale feedback to result:** Distinct terminal/map escalation for subnet discovery, firewall drop, Keeper climb, and live trace/operator chase.
6. **Eliminate active frustration:** Enforced `ForceRouterVulns`, `EnsureEasyNetworkHasPortForward`, and 500-seed `test:scenarios` solvability checks prevent dead-end RNG.
7. **Remember player stories:** Cross-network `Persona` links (workplace PC ↔ home Wi-Fi ↔ bank ↔ email ↔ phone) plus passive credential leaks and zero-day rumors create retellable emergent leads.
8. **Return freely (no FOMO):** Per-building epoch rotation and lazy off-map partner networks keep the 40th session fresh with zero decay penalties or forced chores.

## Order of work, one PR each
1. **The network core and its 500-seed checker (`src/game/networld/`).** Standalone deterministic engine (`worldSeed`, `townNet`, `osSim`, `faults`, `programs`, `traceEngine`, `missionChains`, `intrinsics`, `cliAndRoutines`) + Town Directory auto-discovery from `HARBOR_CITY` + 500-seed `test:scenarios` checker. No UI yet.
2. **The Gem Exchange on foot + Terminal UI & SFX:** ADR-026 terminal screen, Town Directory search, `look` subnet topology map, desks, notebook, logs, the three levels, terminal/hack audio feedback, and a dial on the safe (drilling, 60 s, stays).
3. **Online:** the tower and its starter kit, websites, a neighbour's Wi-Fi, scanning, exploits and patches, routes, both dangers, police, and lying by mail. Shell sticks. Keylogger, Mirror and Trojan. Two small ordinary buildings join in, with one simple job: fetch a file.
4. **The Switchboard** with the three mysteries, truth-first chain injector, proof, the first three jobs, and the rival's traces in the logs. Dirty cop needs the precinct's records computers, so those join here.
5. **Setting up and live support** at the Gem Exchange, with cameras you can watch, one insider to blackmail, and the overwatch. Decoy, Puppet and Sleeper.
6. **Tools:** the next five programs, routines, password lists, back doors, accounts, bulletins, loot, changed prices, citizens' accounts, the finder and selling what you learn. The bank's website and its records computer join here; the tower itself still waits for #594. Also the leak and the swap, and the rest of the rival: framing, the hunt and the home.
7. **The hackers' own Big Score (`The Wire`).**
8. **The rest of town,** staff phones, Mimic and Worm, the other mysteries and jobs, then the other Big Scores. Harbor Credit waits for #594.
9. **Mischief,** one trick at a time, each kept only if it is fun (`Swarm`, flooding, locked files, billboards, plates).
10. **Optional Player Scripting VM (Option C Phase 2):** Sandboxed MiniScript/JS-subset interpreter (`scriptVm.ts`) with instruction-count quotas + CodeEditor tab binding directly to `intrinsics.ts`, letting coder players compile custom scanners/pivots onto 3D USB sticks while non-coders keep using CLI + Routines.

After step 3 we stop and play. If that isn't fun, the later steps do not rescue it.

Changed prices scored lowest of what is left, so it is tried in a prototype before it is built. So are citizens' accounts, which no reviewer has seen.

Before step 1: an ADR for the above, a line in ADR-012 that this world has the internet, changes to ADR-026 (the tower is a new item with its own screen) and ADR-037 (codes, setups and an eighth Big Score), and glossary terms.

## What the prototypes showed
- Random play wiped the target record on 63% of nights in the first version and 0% once passwords had to be worked out. In the town prototype it never opened the safe.
- Every password, code and job in 120 test towns can be solved both ways.
- Bots opened the safe in 2.3 minutes on foot and 3.3 remotely. Travel there took 14 seconds, so this must be measured again in the real town.
- **Building networks** (the fourth prototype) has all 18 buildings, 108 people and 54 cases. In 100 test towns every account could be opened and every case had exactly one answer. A browser player that used only papers it had read solved all 18.
- **Three blind readers, one per version, were harsh.** Out of 10, first version to last: something worth finding 6, 6, 7; mysteries 3, 4, 5; written by people who know each other 3, 4, 4; buildings feel different 3, 3, 4; fresh the second time 3, 2, 3; would open an eleventh 3, 3, 3. They read a list of papers and did not play.
- **What raised the scores was writing for one building,** such as its own records, jokes and controls. What held them down was anything shared: password habits, secrets and alibis that could belong to anybody.
- **Three buildings with written characters** (the fifth prototype): Apex Pawn, Metro Police Precinct HQ and SynChem, 18 people, three chapters each. Fifteen names were in the game already. A browser player finished all nine cases.
- **Two blind readers gave the same scores:** written by people who know each other 8 (4 with random people), worth finding 7, buildings feel different 5, fresh on a later visit 5 (3 before chapters), mysteries 4, would open an eleventh 5 (3 with random people). Both said the writing is well ahead of the puzzles: finding the odd row in a table ignores the drama around it.
- **Two blind players then played it,** about 45 commands each, in a text version. Fun 6 and 6. Feeling like a hacker 3 and 3, a detective 7 and 6, somebody filling in a form 6 and 7. They liked the people and the choice after a case. They disliked typing a word and a number over and over, files and controls they could not use, and never being at risk. Both asked for actions that change the town.
- **What that means:** the prototype tested reading and passwords without the hacking. Grey Hack's challenge is a working system: what runs here, what opens it, how far that gets you, and how you leave. Passwords from notes should be one way in among several, and cases one reason to go in.
- Not yet tried: faults, routines, time blocks, changing facts, traces that resume, proof, lying by mail, and live support on a real building's network.
- Not yet shown: that people enjoy it. Bots cannot tell us.

## Blind review of this plan
Seven reviews in the first four rounds, each by a fresh reviewer who knew nothing about us. They got the plan, a neutral description of Grey Hack's gameplay, and a short description of our game.

| Round | Would rather play this than Grey Hack's gameplay, in this town | The physical world is |
|---|---|---|
| 1 | Yes, 60% sure | helpful, not essential |
| 2 | Yes, 68% | close to essential for the fun |
| 3 | Yes, 70% and 66% | helpful |
| 4, with faults and the rest of Grey Hack's features | Yes, 66% and 68% | helpful, essential at Big Scores |

- **Better than Grey Hack in their scores:** people and deception, the physical world, co-op, ease of learning.
- **Still behind it:** mastery over time, feeling like a hacker, tension, and variety on the 40th session. Faults raised "feeling like a hacker" to 7 against 9. Routines replace the speed of player-written code, not the inventing.
- **Round 4 found the plan too big.** Both would cut locked files, cordless phones (now gone), billboards, made-up accounts and the last three mysteries. They stay because Noah asked for every feature, but all except accounts and mysteries are in the last step and nothing else depends on them.
- The problems found in each round are fixed above. An eighth reviewer then checked ten fixes from round 4: six fixed, four partly. The four have since been changed as that reviewer asked, and not checked again. That was the fifth and last round. Afterwards the 1986 phone system was replaced by the internet, and Wi-Fi took the place of phone booths, and blackmail, changed prices, skimming tips, shell sticks, the job list and the rival were added. A ninth reviewer scored only those parts: blackmail and build an alibi 9 out of 10; Wi-Fi, shell sticks, the rival and the break-in test 8; dirty cop 7; changed prices and the rest of the jobs 5; skimming 4. The seven loopholes and the wrong build order they found are fixed above and not checked again. Skimming has since been replaced by breaking into citizens' accounts, which has not been reviewed.
- **Ways to earn** had a tenth reviewer: The Wire 9 out of 10 for fun, the ghost, overwatch and investigator 8, the finder 6, and a fifth way, selling secrets, 4. They were 78% sure the goal was only partly met, because the rules did not yet make skill pay. Selling secrets is now an ending instead of a living, and each way has a rule that pays for skill. Those changes have not been checked again.
- **Programs, memory, patches and the home tower** came after all of these reviews and have not been reviewed. Hacking from a car, which scored 8, was put off until later. The hackers' own Big Score had a separate review, described in its section.

## Settled
- The Wire is the hackers' own Big Score. **(Noah)**
- Mr. Pruitt, Denise and the others keep their jobs as proposed, once Alex agrees too. **(Noah)**
- The people are written characters, and everybody and every building is a real NPC or place in Harbor City. **(Noah)** They need a body in the town, a shift, and the same name everywhere.
- Every real, non-player-ownable building has its main public IP searchable in the **Harbor City Town Directory**, linking terminal recon directly to the 3D world; off-map partner networks are lazily generated from `townSeed` for online depth. **(Noah)**
- Networks use hierarchical 1–3 tier subnet trees (Edge Router → DMZ → Office → Restricted), hardware firewalls, topology-aware `Required` × `HackResult` faults, keyed epoch seeding, and truth-first chain injection. **(Noah)**

## Done when
- Every building has a case, files, controls and a lead, checked by a test. A blind reader scores "would you open an eleventh" 7 or more.
- Random play opens a safe or proves a culprit in under 5% of runs.
- Neither erasing every line nor blaming the same person or role every time keeps a player safe on more than half of nights.
- At Big Scores the best plan the bots find uses both the network and the room.
- On foot is quicker than online for most targets, travel included, and neither is under half or over twice the other.
- The checker finds no unsolvable town in 500 seeds, including after facts have changed, and the same seed gives two players the same town.
- A setup wears off after 30 minutes for everyone, and no hack ever hands over Big Score loot.
- Noah and a friend have each played an online run, a walk-in and a live heist, and want to play again.
- A skilled player earns about three times what a beginner does, and none of the four ways earns more than a third above the others.
- Somebody new gets into their first computer within about ten minutes, without help.
- Each visible step passes its own blind review.

## Left to the builder
Exact timings, the wording of mail and notes, network shapes, and which programs come first.
