# Architecture & Design Decisions (`harbor-heat-86`)

This document records every locked design decision made for **Harbor Heat '86** (originally *Chrome Harbor Co-op*; see ADR-012) so human collaborators and AI coding agents never contradict the game's core vision or waste effort on cut features.

---

## ADR-001: Small-Community Scope (<8 Friends) & Full Cut of Sub Rosa / MMO Bloat
- **Status:** Locked
- **Decision:** Remove **all** Sub Rosa corporate espionage lore/modes and **all** Rob Run MMO mechanics. Unify the game into **one open Sandbox mode** tailored for a tight-knit community of **under 8 people total**, with **2–3 players online at the same time**.
- **Rationale:** Corporate 3-way deal rounds, MMO faction grind, and separate lobby modes feel empty and awkward with 2–3 friends. A persistent, cozy-yet-gritty town sandbox with rich individual side hustles + spontaneous co-op heists and smuggling runs shines at 2–3 concurrent players.

---

## ADR-002: Internal Development Motto — *"Play Your Way"*
- **Status:** Locked
- **Decision:** Every side hustle, logistics job, and criminal loop must be **self-contained, deeply immersive, and independently profitable throughout on its own**.
- **Design Rule:** Never lock a player's progression in Hustle A behind grinding Hustle B. Optional cross-hustle synergy, Motor Town-style supply-chain catalysts, district multipliers, return loads, and player-to-player trading (e.g., Freight deliveries optionally boosting district payouts, buying high-purity water from a friend, or paying a friend to fly your crates past a lockdown) are encouraged as optional social and economic bonuses, never as a hard blocker or mandatory dependency.
- **Rationale:** Keeping every loop independently profitable throughout prevents forced chores and FOMO for solo or single-hustle players, while optional supply catalysts and crew bonuses still let each player's chosen hustle visibly lift the shared town for 2–8 friends.

---

## ADR-003: Harbor City Map Layout
- **Status:** Locked (the art style is ADR-012)
- **Decision:**
  - **Dense city, far outskirts:** Downtown and the west shore are one dense city, and heists can sit close to each other in it. Everything outside the city (the container port, the Outskirts, the airfield, the islands and open country) is a longer way out, so getting home from a heist is a real drive (sizes in ADR-016).
  - **South (Outskirts Settlement):** a low, thinly built edge of town with a small shared **apartment complex of 8 starter flats**, Chop Shop, E-Waste/Scrap Recycling Yard, Neon Freight Depot, and **Harbor Smuggler Airstrip/Pier**.
  - **Center (Harbor Canal & Crossings):** 3 City Exit Bridges with skyline Green/Red Lockdown Gantries + 1 Secret Canal Stunt Crossing.
  - **North (City Core):** **Neon Pier**, **Chrome Alley / Laundromat Row**, **Harbor Credit Bank**, **Scrapyard & Auto District**, and the **Multi-Level Parking Garage → Yellow Scaffolding Bridge → Rooftop Sky-Ramp**.
  - **Offshore:** 2–3 smuggler islands/barges and rooftop drop zones reachable by smuggler aircraft.

---

## ADR-004: Separate Rival/Allied Crews (Up to 8 Personal Hideouts)
- **Status:** Locked
- **Decision:** Each friend in the <8-person community owns their own **personal Hideout, Clean & Dirty Cash wallet, vehicle/aircraft fleet, and Front Businesses** in the same shared town.
- **Co-op Dynamics:** Whoever is online (2–3 friends) can freely ally for bank heists, multi-crew flights, or freight convoys, trade specialty goods, or playfully compete for town customers and storefront traffic.

---

## ADR-005: Automated Spatial Validation
- **Status:** Locked (navigation is ADR-011)
- **Decision:** Every map/ramp/bridge/airstrip change must pass `npm run verify:spatial` with **0 errors**. Secret vertical routes follow `start -> connector -> payoff`, and stunt ramps stay parameterized (length, height and curve). Add route or ramp config only together with the feature or check that reads it.

---

## ADR-006: Full Action Heist Combat & Police Escapes
- **Status:** Locked
- **Decision:** Retain full action heist combat — armed shootouts with police & rival street gangs alongside high-speed vehicle escapes, bridge lockdowns, canal stunt jumps, and hideout raids.

---

## ADR-007: *Schedule I* Mechanics Integration
- **Status:** Locked (Target: Milestone 1)
- **Features Adopted:**
  1. **Burner-Deck `[P]` Orders & Alley Dead-Drops:** Local NPC customers text custom orders to your phone; leave cash/supplies at alley dead-drops and run hand-to-hand deliveries.
  2. **Hands-On Safehouse Crafting & Packaging:** Upgrade benches inside your hideout to process & pack physical loadable crates/bags (replacing pure passive timer racks).
  3. **Nighttime Curfew & Patrol Bonus:** Late-night deliveries pay a high **Curfew Bonus** while police patrols sweep streets & checkpoints and chase you toward the bridges.
  4. **Front Business Laundering:** Buy local shops (Neon Laundromat, Noodle Diner, Ripper/Auto Shop) and physically drop off Dirty Cash daily to convert into bankable Clean Cash.
  5. **Hireable Local NPCs:** Hire **Bench Techs** (auto-pack at hideout) and **Street Runners** (run local drops restocked via dead-drops) for late-game scaling.

---

## ADR-008: *Cartel Pilots Wanted* Mechanics Integration
- **Status:** Locked (Target: Milestones 1 & 3)
- **Features Adopted:**
  1. **Arcade Smuggler Aircraft & Offshore Drop Zones (M1):** Flyable low-poly smuggler bush plane launching from the Harbor Airstrip/Pier to offshore islands/barges & rooftop drop zones (letting crews fly contraband over bridge lockdowns).
  2. **Physical Cargo Weight & Handling Physics (M1):** Loading crates into vans, box trucks, or aircraft affects acceleration, braking, turn radius, and plane takeoff/balance.
  3. **Multi-Crew Co-op Roles (M3):** Pilot/driver + passenger roles (mid-flight cargo dropper, patrol spotter, bay-door gunner).
  4. **Aircraft Upgrades & Hangar Fleet (M3):** Upgrade engine thrust, cargo racks, armor, and radar stealth.

---

## ADR-009: *Probably Stolen: Cyberpunk Shopkeeper Sim* & "Play Your Way" Side Hustles
- **Status:** Locked (Target: Milestones 2 & 3)
- **Features Adopted:**
  1. **Playable Shady Storefront & Appraisal/Fencing (M2):** Live shop counter where NPCs bring in "probably stolen" electronics & scavenged gear — appraise true value, haggle, and flip (or fence heist loot) while dodging surprise police inspections.
  2. **Player Hustle Specialties (M2):** Starting career perks/flavors (Fence, Chemist, Hydro/Aqua Grower, Gunsmith, Smuggler Pilot, Freight Hauler) that give each friend a unique identity without locking anyone out.
  3. **Chemistry Lab & Purifying (M2):** Cook and purify stimulants/compounds for higher purity tiers and max profit.
  4. **Indoor Hydroponic Farms & Plant Genetics (M2):** Grow indoor strains and splice/select plant genetics.
  5. **Water Purity / Hydro-Farming (M2):** Purify water to high-grade purity for premium sale or farm quality.
  6. **Aquaculture / Fish Farming (M2):** Raise multiple exotic fish species in hideout tanks for lucrative harbor/diner markets.
  7. **Keycard Cloning (M3):** Copy stolen/found security keycards for vault access, locked crate cracking, or black-market fencing.
  8. **CSGO-Style Locked Crates (M3):** Find smuggled locked crates and pay a hidden **Cracker** to open them, with an animated roll/reveal for rare loot, parts, or scrap. He works in the tunnels (ADR-035); a chalk mark on the crates matches marks sprayed on the walls that lead to him, and he goes on the map once met. Crates are a **gamble, not a hustle**: like the casino they lose money on average, so ADR-002's promise of a living does not cover them. Prizes are things from 1986.
  9. **Shady Trading Card Shop (M3):** Buy/sell collectible card packs & booster boxes, including **counterfeit / re-sealed / weighted boxes**. Players get tactile inspection tools (precision weight scale, UV/seal check) to spot fakes — and can choose to run an honest shop or **bluff/lie to customers** when flipping counterfeit/weighted packs (risking reputation/heat!).

---

## ADR-010: Legacy Cuts
- **Status:** Locked (the cleanup is finished)
- **Decision:** The Deal and Eliminator modes, the mode switcher, corporate factions and their lore, disks, briefcases and GPS-tracked cash are gone (ADR-001). Don't bring them back.

---

## ADR-011: Corner GPS Minimap
- **Status:** Locked
- **Decision:** Add a **corner GPS minimap** as a quality-of-life feature. Players set a **waypoint on the minimap**, and the minimap draws a **pathfinding route** to it. The minimap **replaces** the diegetic folded-paper `[M]` Scouting Map **and** the 3D waypoint light-beam; both are removed in the same PR that ships the minimap (not before, so navigation never has a gap). The Top Compass Bar, neon landmarks, and Bridge Status Gantries stay.
- **Rationale:** GPS-style navigation is expected quality of life in a driving/heist game, and the crew preferred it over sightline-only navigation.
- **Considered Options:** In-world neon route line + compass arrow (no corner map); corner minimap that is opt-in/off by default; keeping `[M]` alongside the minimap. Chose a single always-available corner minimap to keep one navigation surface.

---

## ADR-012: 1980s Crime Style & *Harbor Heat '86* Name
- **Status:** Locked
- **Decision:** The game is renamed **Harbor Heat '86** (the town is **Harbor City**; the GitHub repo is renamed `harbor-heat-86`). Its look becomes a **low-poly 1980s harbor town** instead of cyberpunk: pastel facades, period storefront neon, sodium-vapour street lamps, 1980s wardrobe (sport jackets over tees, jeans, aviators) and a full **day/night cycle** driven by the in-game clock (pastel morning, hard noon, golden hour, magenta sunset, navy night). No flying traffic, rain-slick chrome or cyberware visuals. ADR-003's **map layout** (Outskirts / Canal & Crossings / City Core / Offshore) is unchanged; only the art direction changes.
- **Rationale:** A convincing cyberpunk look needs a large asset and VFX budget the crew can't emulate with procedural low-poly geometry. A 1980s style reads well with simple shapes, flat colours and good lighting, and is far cheaper to build and keep consistent.
- **Considered Options:** Keep cyberpunk and invest in a neon/VFX pass (rejected: too expensive to reach AA quality); realistic modern day (rejected: less identity than the 1980s).

---

## ADR-013: Hosted Persistent Town & Join-Code Multiplayer
- **Status:** Locked
- **Decision:** Friends play together by opening the game's URL in a browser and entering the **crew code**. There is no download, install or account. One **crew server** (Node, with its own small WebSocket code and no framework) serves the built game and the multiplayer from a single address, and it hosts **one persistent Harbor City per server**. There are no rooms to browse, no matchmaking and no game modes: the crew code only keeps strangers out.
  - **Who owns what:**
    - **Each player's game owns** its own player, vehicles, health, money and Hideout, and the police chasing that player. Friends see these and can affect them: a shot, a ram or a helping hand is sent to the owner's game, which checks it and applies it.
    - **One player's game runs** what moves for everyone, such as pedestrians, traffic and a shared robbery. When that player leaves, another game carries on from where it was.
    - **The server owns** the crew code, who has which garage, bought homes, the Town Clock and the loot on the ground, and decides who gets each dropped item. It saves these to disk.
  - **Every message is checked twice:** by the server's validators, and by the game it is meant for. No game takes a friend's word for damage, money or loot.
  - **Saves:** each career is saved in the player's own browser for now. Moving careers to the server is the next step, because a lost browser or a new address loses the save.
  - **Join and leave:** a late joiner gets a full world snapshot. A dropped player keeps their slot for a short reconnect window, after which anything they were carrying drops in the world.
  - **Hosting:** a crew member hosts the server, at home or on a small machine with the Docker image, and friends reach it through a tunnel with a fixed address.
  - **Without a server,** two tabs in one browser still link up directly, for quick local testing. Anything that needs one judge, such as handing over cash, only works with a crew server.
  - **Tests:** the co-op scenarios play whole games through the real server code, in-process, as part of `npm run test:scenarios`.
- **Rationale:** The crew wants friends to drop in from a link. Letting each game own its own player keeps driving and shooting responsive without prediction or rollback, which would be overkill for 2–3 friends who trust each other. A server that owns the clock, homes and loot keeps the town going when everyone leaves, and stops one item ending up with two people. This does not bring back ADR-001's cut "lobby modes": there is one town and no mode select or matchmaking.
- **Considered Options:**
  - Colyseus, with the server running the whole town (not built: sharing each system between the players' games came sooner, and the server stays small enough for a Raspberry Pi. Look again if friends' towns drift apart or cheating becomes a problem).
  - A plain relay with no server of record (rejected: homes and loot would vanish with the last player).
  - Everything on the server, players' own vehicles included (rejected: driving would need client-side prediction to feel good).
  - Rooms with a fresh join code per session, like *Clutch Up* (rejected: the town would reset each session).

---

## ADR-014: Placeable Hideout Items Replace the Universal Hideout Terminal
- **Status:** Locked
- **Decision:** There is no universal Hideout Terminal. Everything a hideout offers comes from **placeable items** the player owns and places there. The starter flat comes with a table, a chair, a **crusty laptop** and a **dirty mattress**. The laptop opens the **Darkweb Storefront**, which sells legit and illicit items for the hideout. Orders are delivered to an alley **Dead-Drop**, and large items need a big enough vehicle (van, box truck, or semi with trailer) to bring home. Sleeping in your bed heals you and gives a **Well Rested** bonus, but never changes the time of day. **Loan Shark Debt** is paid in person at the loan shark.
- **Rationale:** The [U] terminal worked anywhere in the city (blind QA pass, Dec 2026), so the hideout had no reason to exist as a place and every purchase was risk-free. Placeable items give the hideout a physical identity and an upgrade path, and dead-drop delivery turns shopping into a short, risky trip that fits the Schedule I loop (ADR-007).
- **Considered Options:** Keep the terminal but lock it to the hideout (rejected: still one abstract menu with nothing to build); instant delivery to the hideout (rejected: no gameplay or risk).

---

## ADR-015: Physical Cash, Exposure, and Confiscation of Unhidden Illicit Goods
- **Status:** Locked
- **Decision:**
  - **Cash is physical.** Clean Cash splits into the **Wallet** (on you, can be robbed) and the **Bank** (safe). Dirty Cash exists on you, at your hideout, or in a front's safe.
  - **Busts** take **all** the Dirty Cash on you, at most **one** contraband tool, and all weapons and illicit cargo, which lie in a **Seized Duffel** near the spot for five minutes, for you or a friend to take back (#804). Job cargo is lost; legit cargo is kept. Your vehicle is **impounded** until a fee is paid only if you were caught in it, or you drove it while wanted and left it within 24 m of where you were caught; any other stays where it was, unsearched (only an island dock's boat, if wrecked or still out there, is brought to town). You wake up in a police cell and choose: pay a **Bond** from Clean Cash (Wallet, then Bank; it grows with Heat and what they found, $1,000 at least, so it always costs more than the hospital), or do **Community Service**: an orange vest and one bag of six pieces of litter, found around town without markers and put in a city bin. Friends can help fill it, or hand over cash for the bond through the bars. Or **wait for your crew**: a friend at the cell door breaks it open, slowly and quietly with a Lockpick or fast and loudly with a Crowbar. You then owe nothing for this bust, but you are both wanted at three stars at least. Until that is done the police hold your vehicle keys and your Bank is frozen. A bust never adds Loan Shark Debt. A cab offers a cheap ride back into town.
  - **Exposure** measures how much the police can tie crimes to you personally. Being caught with Illicit Goods raises it (ADR-027). It decays slowly over time and faster through bribes, changing your look, moving hideouts, community service and legit work.
  - **Hideout Raids** become more likely as Exposure rises. They confiscate all illicit goods and dirty cash that the player has not put in **Hidden Storage**. The starter flat has little hidden storage; upgraded hideouts add hidden storage and secret rooms.
  - **Going down** (0 health): you are critically injured, and a friend can help you up (ADR-032). If nobody does, police shooting you ends in a **Bust**. A friend's shot or car costs nothing at low Heat (ADR-032). Gangs and accidents end in the hospital with a bill; you lose illicit goods and dirty cash on you, and a gang that downs you also takes the clean cash in your Wallet.
  - **Dirty Cash vs. Clean Cash (#729):** Dirty Cash comes from bank/vault/Big Score heists and money printers, and **cannot be spent** directly on items, tools, fronts, or property. Mugging pedestrians at gunpoint and selling illegal goods (Fence, Tunnel Fence Truck, street orders) pay **Clean Cash**.
  - **Laundering (#729):** Happens through **Front Businesses** (steady, capped daily, raid risk; Dirty Cash sits in the front's safe and reaches the Bank bit by bit) **or** by **gambling Dirty Cash at the Pierlight Casino** (fast and risky, up to a daily limit). Slot machines, tables and every other game there take Dirty Cash directly for each play and pay winnings in Clean Cash. Chips are only part of the game being played: none are bought ahead or cashed in later, so no money is cleaned without being bet. Every game there has the real game's odds, so the house wins over time. The casino takes only so much Dirty Cash from each player a day, so a Front stays worth owning. Two days in every seven are **High Roller days**, when it takes more.
- **Rationale:** In the blind QA pass, busts cost nothing (cash untouched, vehicle repaired, heat reset), the mask only added heat, and the hideout was perfectly safe, so the crime loop had no stakes. Making cash and goods physical gives every carry, stash and hideout upgrade a meaning. Exposure separates *how hot you are right now* (heat) from *how much the police know about you* (Exposure), which gives the mask and legit work (Play Your Way, ADR-001) a real purpose. Builds on ADR-006's hideout raids.
- **Considered Options:** Take a fixed share of an abstract dirty-cash balance on bust (rejected: no reason to stash); take a share that grows with Heat (rejected in #804: cash on you should be at real risk, and the stash is there for it); impound every car nearby (rejected in #804: a car parked away from any crime did nothing wrong); a fine with the shortfall as debt (rejected in #804: community service gets a broke player going again); drive hideout raids from heat (rejected: heat already resets on bust, and the mask would have no long-term effect); keep busts free (rejected: no risk in the crime loop).

---

## ADR-016: Map Rebuild & Site/Placement
- **Status:** Locked
- **Decision:** Rebuild Harbor City from hand-authored terrain, roads, blocks and landmarks. Expand parameterized building archetypes deterministically into meshes, colliders, Sites and validation data. Bind gameplay features explicitly to named nodes on Sites. Migrate the current map first, preserving feature locations and behavior. Prototype block scale and one complete vertical route together. See [Map Spec](MAP_SPEC.md).
  - **Size:** grow to about 2 km² of land in a world of about 4 × 3 km by moving the districts outside the city about 600 m further away. The city (Downtown and the west shore) stays where it is and stays dense. Driving across the whole map should take 2–3 minutes. Districts keep their streets, interiors, jumps and Sites, with two exceptions: the city (Downtown and the west shore) gets a new street plan, and the homes and garages in the Outskirts are laid out again (ADR-018).
  - **Handmade layout:** the land is shaped first and the streets answer it. The coast and canal bend, each city district has its own street angle, one old avenue cuts across the grids, and roads on hills follow the slope. Blocks are filled with buildings that touch, and the towers stand in one cluster.
  - **Downtown streets:** crossing Downtown should take about 40 seconds, not a 17-second sprint. Y forks, angled blocks and offset corners replace the long straights, so players brake, turn and choose a route instead of holding the throttle.
  - **New ground:** a desert (with the dirt airstrip that doubles as a dragstrip) and a small mountain range beside the Outskirts, inside the same 2 km².
  - **Harbor and supply sites:** the container port becomes a working harbor, and farms, a quarry, an oil field and plants give freight real places to run between. Supplying them is an optional bonus (ADR-002).
  - **Fronts and targets are separate buildings:** a building a player can buy as a Front is never a heist or robbery target, for players or rival gangs, so Quick Stops are never for sale. Only the police can raid a Front.
  - **Order:** the map first learns curved and angled roads, buildings and walls. Then the city's land and streets are tried as a plain drivable sample before anything is built on them. Then the Outskirts move. A crew playtest of the longer getaway tunes how far the port and islands move, towards the two drive times above.
  - **Getaways:** heists can be near each other, so what makes a getaway hard is the police: after a heist they swarm the city, and the crew has to fight or slip through them to get out.
- **Rationale:** Explicit placement keeps game systems portable between layouts. Testing streets and elevated routes together lets the player experience determine their scale. Today every Big Score is 26 seconds or less from the starter garages at a sedan's top speed, too short for a chase (#399), and towing and car delivery wait for longer roads (#797). Moving districts adds that distance and keeps the interiors already built. Distance alone would only mean holding the throttle for longer, so the streets and the police have to ask something of the driver too. A study of the GTA V map showed that the handmade look comes from streets reacting to the land and from the odd corners where differently turned grids meet; every road here runs north–south or east–west on a rectangular island.
- **Considered Options:** 4 km² or more of land now (rejected: five times today's land, thin for 2–3 players online, and it needs whole new districts; look again after the 2 km² map is playtested). Keeping today's size and adding detail only (rejected: getaways stay too short). Moving the west shore and its heists away from Downtown too (rejected: the city should stay dense). Slowing Downtown with medians, roadworks and traffic on today's grid (rejected: it would still be a grid, with clutter).

---

## ADR-017: Cash-Out Ladder
- **Status:** Locked
- **Decision:** Provide Sites for local cash-outs at the pawn shop, fence van stops, and the underground Tunnel Fence Truck (#712), a mid-range cash-out at the container port berth, and long-range cash-outs via the airstrip and hangars. Selling illegal goods at cash-outs pays Clean Cash (#729). Later issues define buyers, schedules and off-map flights.
- **Rationale:** Each distance gives players a different trip through the city. Individual income paths remain self-contained.

---

## ADR-018: Hideout Areas & Raids
- **Status:** Locked
- **Decision:** Every player starts in a one-room flat in the same small apartment complex in the Outskirts, next door to the other players. Each flat is its owner's own Hideout; the courtyard, stairs and car park are shared. Players leave when they can afford more: today's large commercial garages become Hideouts to buy, alongside the neighbouring units in the upgrade areas. Author gates, chokepoints, cover and rooftop overwatch for defensive play. Implement raid behavior in a later issue.
- **Rationale:** Starting small and together makes the first bigger Hideout feel earned, and friends meet each other from the first minute. Friends can also settle next door later while owning their own space. The layouts give each area a distinct set of approaches and defensive positions.

---

## ADR-019: Money Printers Are Physical Hideout Items
- **Status:** Locked
- **Decision:**
  - A **Money Printer** is a physical item placed in the player's own **Hideout**. There are no racks. It prints **Dirty Cash** up to its **Daily Max** each in-game day and holds at most one day's output until collected. It prints in real play time wherever the player is, and stops while its owner is offline (ADR-025).
  - Three sizes (starting numbers, all Dirty Cash, open to tuning). Bigger printers earn more but take longer to pay back:

    | Size | Price | Power | Daily Max | Pays back in |
    |---|---|---|---|---|
    | Small | $1,500 | 1 | $1,000 | 1.5 days |
    | Medium | $10,000 | 2 | $2,500 | 4 days |
    | Huge | $36,000 | 4 | $6,000 | 6 days |

  - **Tune when built:** Small printers have the best return per dollar (four on tier 1 cost $6,000 and earn $4,000 a day). Check them against freight and other hustles so they don't crowd out Play Your Way. Options: a higher Small price or lower Daily Max, a cap on Smalls per Hideout, or tuning against freight pay per in-game day.
  - **Buying:** cash only, on the **Darkweb Storefront**, with no crafting for now. The printer is left at a **Dead-Drop** and needs a van or bigger to bring home.
  - **Power:** each Hideout tier has a **Power Limit** (4 / 8 / 14). A printer over the limit can be placed but stays off.
  - **Using it:** looking at a printer shows a card with its name, state (Printing / Daily max reached / No power), today's count ("$600 / $1,000 today") and its cash. **[E]** opens its screen, **[E]** again collects, and picking it up is a button there. Collected cash goes on the player until stashed. A picked-up printer keeps its stored cash.
  - **Alerts:** a burner-phone text when a printer reaches its Daily Max or loses power.
  - **Power Cooler:** a placeable device that gives printers within 3 m +25% Daily Max. It draws 1 power and costs $3,200 Clean on the Darkweb Storefront. Boosts don't stack.
  - **Risk:** printers are **Illicit Goods** (ADR-015): seized in a **Bust** if carried and taken in **Hideout Raids** and gang raids. Whether a printer in **Hidden Storage** can print is decided with raid behavior (ADR-018).
  - **Removed:** the abstract Credit Printer, Cyber Bench and Power Cooler racks and the hideout-wide power overload. Old saves get every rack refunded as Dirty Cash to the Hideout stash.
  - **Later direction, not built now:**
    - Fuel generators replace the tier Power Limit.
    - Crafting: Circuit Boards plus Metal Scrap (from dumpsters, E-Waste and a Hardware & Tools shop), built by a shady crafter in a defensible alley behind the tech store. While he works, rival gangs attack in waves the player defends against, scaled to the item's tier.
    - Stealing printers from gangs through phone jobs.
    - The Cyber Bench returns as keycard cloning (#24). Stash crates become rare loot from high-end raids and hard heists.
  - Part of #41 (ADR-014).
- **Rationale:** The terminal racks gave no sense of a machine at work. Players couldn't see progress, printers stopped while the player stood beside them, and the Power Cooler was never needed. Physical printers follow the HOOD and DarkRP model the crew wants: you see each printer working, collect from it in person, and risk losing it. Buying with cash first keeps the first version small ("cash is king"), and crafting comes later.
- **Considered Options:**
  - Racks holding 2 / 4 / 6 printers (rejected: an extra item with no gameplay of its own).
  - Crafting from the start (deferred: too much at once).
  - Printing only while the day clock runs (rejected: printers looked broken whenever they stopped).
  - Collecting straight into the stash (rejected: cash should be at risk until the player stashes it).

---

## ADR-020: Big-Score Interior Layout Template
- **Status:** Locked
- **Decision:**
  - Every **Big Score** interior (bank, casino-hotel, art gallery, jewelry exchange, armored-car depot, police evidence lockup) follows one layout template, in the spirit of heist games like Payday. The template takes their structure, not their maps; no level copies a real game's layout.
  - **A heist is played, not started.** No heist begins from an "[E] Start" prompt, and no timer alone pays one out. Players get in, deal with what guards the loot, and carry it away.
  - **Three zones**, each a Site area with named nodes:
    - **Public:** the lobby, shop floor or casino floor. Anyone can walk in unmasked. It has the counter or display cases.
    - **Staff:** offices, a break room and a **security room** with camera monitors, behind locked or keycard doors.
    - **Secure:** the vault, safe room, strongroom or evidence cage, behind a blast door, keycard or drill point.
  - **At least four entries, matching `docs/MAP_SPEC.md` (side, rear and roof access):** the front door, a **side** door, a separate **rear** or alley service door, and the **roof** (a hatch, skylight or roof door with a stair or ladder down). Add a loading dock, basement or sewer access where the building calls for it. At least one entry favours sneaking in (quiet, out of sight) and one favours going loud (fast, exposed).
  - **Sightlines and cover:** guard posts and cameras watch the doors into the staff and secure zones. The public and staff zones have solid cover (desks, pillars, counters, display cases, vehicles) for a loud shootout. No room is an open box.
  - **Vertical play:** every Big Score has a usable **interior** second level: a mezzanine, balcony, upper floor or basement. The roof entry doesn't count towards this; a single-floor building with a roof hatch fails. It's reachable without a ramp jump.
  - **Carry-out route:** there is a walkable route from the secure zone to a getaway point (an alley parking spot or loading dock where a van can stand), wide enough to carry a heavy bag. It's close enough to be worth running, and long enough that heavy loot matters.
  - **Named nodes** (Site nodes, so gameplay binds to them through Placements, rule 5):
    - **Already on `main`:** `front_entry` and `counter` (as on Quick Stops), `breach` for the secure-zone door and `vault` for the loot (as the heist Placements use).
    - **From the reference bank (preview branch):** `side_entry` (side door), `back_entry` (rear or alley service door), `roof_access` (where the roof route arrives on the roof), `roof_entry` (the hatch or roof door into the building) and `security_office`.
    - **New with this template:** `getaway`, plus `guard_*` and `camera_*` posts.
    - Quick Stops on `main` have only `front_entry`, `back_room` and `counter`. `back_entry` is a new name for them too: Quick Stops gain it for their back door when they're next touched.
  - **Reference build:** Harbor Credit Bank (`src/game/data/harborBank.ts`): public lobby with teller stations, a separate security corridor to the vault, a west side door and rear service door, an east service stair to the roof, and a roof hatch down into security.
  - **Quick Stops** use a reduced version: a public front with a counter, a back room, and front and back doors.
  - **Review:** this checklist is an **addition** to the Rule 7 blind A/B review, not a replacement. The reviewer compares captures under randomized labels as usual: for a change to an existing building, before against after; for a new building with no "before", the new building against the reference bank from matching views. It is asked about the points above: the zones, the entries, cover, the interior second level and the carry-out route (front approach, each entry, the main room from the mezzanine, the secure room, the carry-out route).
- **Rationale:** The five remaining Big Scores (#88) are the same kinds of jobs heist games are built around. A shared template keeps them consistent across builders and sessions, gives every job both a quiet and a loud way in, and makes them reviewable against a checklist rather than taste. Building on Sites and Placements keeps heist logic portable to any layout.
- **Considered Options:**
  - Free-form interiors per building (rejected: inconsistent, and hard to review blind).
  - One entry plus a vault (rejected: no choice of approach, which is the core of a heist).

---

## ADR-021: Real-Gravity Driving: Take-Off Comes From the Lip Angle
- **Status:** Locked
- **Decision:**
  - Vehicles fall at real gravity (9.8 m/s²). Nitro is removed: Shift does nothing in a car.
  - The car's body rides on four sprung wheels. It squats under power, dives under braking, leans in turns and drops its wheels in the air.
  - Cars are quick off the line but modest at the top: 97 km/h for the coupe, 85 for the sedan. The tyres grip hard, and only the handbrake makes a car slide.
  - A grounded car rides its surface. Where ordinary ground falls away (the top of a drive-up ramp, a crest, a deck edge), the car is held down while its wheels still reach the road, so only a fast car flies. A stunt ramp instead throws the car along its lip. No ramp has an extra "launch" boost.
  - Driveable ramps (about 15° or less) keep cars planted at normal speed. Stunt ramps are kickers that curl up from an almost flat foot.
  - In the air the nose follows the arc: up off the lip, then down towards the landing. A/D turns a little and W/S tips the nose. Cars land on their springs, keep most of their speed, and only a very hard nose-down landing costs health.
  - A long jump cuts from the chase camera to a roadside camera that pans with the car, then cuts back after the landing.
  - AI drivers use the same physics.
  - Map design follows the rules in `docs/MAP_SPEC.md` ("Vehicle vertical movement").
- **Rationale:** The driving should feel like GTA V (#132). With heavy gravity and a launch boost, cars felt sucked onto ramps and every ramp could fling them. Real gravity gives hang time, and tying take-off to the lip angle keeps garage ramps and hills drivable while jumps come from purpose-built kickers. Noah tuned the rule by driving it (#135).
- **Considered Options:**
  - Real gravity with the old ramps' launch boost, kept so cars still reached the old landing zones (rejected: low, flat arcs that blind review rated worse than the old jumps).
  - Real gravity where every ramp, not only stunt ramps, launches at its full angle (rejected after driving it: ordinary garage ramps threw cars into the air).

---

## ADR-022: Hideout Ownership, Moving Day, Item Placement & Hidden Rooms
- **Status:** Locked
- **Decision:**
  - **Single-Hideout Ownership & Permanent Reservation:** Each player owns **at most one Hideout at a time**. Purchasing a Hideout permanently reserves it for that player even while offline; other players cannot purchase another player's Hideout or another player's starter flat.
  - **Visit-to-Purchase:** Players browse and purchase an unowned Hideout by physically visiting its **For Sale Keypad** and pressing `[E]` to see its tier, Power Limit and Hidden Storage; `[E]` again buys it (For Sale properties are pinned on the GPS/map). There is no remote purchase.
  - **Full Sticker Price & "Moving Day" Logistics:** Buying a new Hideout costs its full sticker price (no trade-in discount). **No items are lost or force-refunded:** everything from the previous Hideout (placed items and Hidden Storage contents) is automatically packed into physical **Moving Boxes** (small items) and **Moving Crates** (larger equipment like Money Printers and Power Coolers) for the player to load into a vehicle and haul to the new Hideout.
  - **Placeable Inventory & Placement Mode:**
    - Each Hideout exposes a **Placeable Inventory** listing all items the player owns and has stored that are not currently placed.
    - Selecting an item (or holding a placeable item inside the Hideout) enters **Placement Mode** with a green/red ghost preview, `[R]` 45°/90° rotation, and a 3 m Power Cooler range ring.
    - Placement uses **soft magnetic snapping** to clean floor/wall slots, with a toggle key for free placement anywhere inside the Hideout.
  - **Hidden Storage vs. Live Equipment (resolves ADR-019 open question):**
    - **Tier 1 & Tier 2 Hidden Safes** are inactive storage only — printers and coolers cannot run inside a safe.
    - **Tier 3 Hidden Rooms** are walk-in concealed chambers where players can place and run live Money Printers and Power Coolers.
    - **Secret Door & Raids:** A Tier 3 Hidden Room's secret door opens with `[E]` and **auto-closes after 10 seconds**, keeping everything inside permanently raid-proof.
    - **Shared Power Limit:** Live equipment inside a Tier 3 Hidden Room shares the Hideout's single Power Limit (4 / 8 / 14 by tier, per ADR-019) — anything that physically fits draws from the same Hideout power budget.
  - **Fuse Box, Battery Bank & Vent Filter (#806):**
    - Every Hideout's **Fuse Box** gives each powered item a breaker. Power goes to the top breakers first. Players switch rigs off or move them up; a new rig starts at the bottom.
    - A **Battery Bank** adds 2 power to the limit, one per Hideout.
    - Printers left running are loud: once you have any Exposure, each unit of power they use adds 2% to the day's raid chance. A **Vent Filter** hides every printer within 3.5 m and needs no power. Numbers are open to tuning.
  - **Visiting Friends' Hideouts:** Hideout interactions (placing, picking up, collecting, opening Hidden Storage) are **owner-only by default**. Friends can visit and walk inside, but cannot move or take the owner's gear (an optional co-op permission toggle may be added later).
- **Rationale:**
  - Physically visiting For Sale properties and hauling Moving Boxes/Crates on "Moving Day" ties Hideout upgrades directly into Harbor Heat '86's driving, hauling, and neighborhood-exploration loops ("Play Your Way") without punishing players with lost or force-refunded gear.
  - Combining a Placeable Inventory with soft-snapping Placement Mode makes decorating and optimizing printer/cooler layouts clean and readable without locking players into rigid fixed slots.
  - Differentiating Tier 1–2 Safes (inactive raid-proof stash) from Tier 3 Hidden Rooms (live raid-proof operations sharing the Hideout Power Limit) gives Tier 3 real gameplay identity while preserving ADR-019's power-budget ceiling.
- **Considered Options:**
  - 50% trade-in credit and auto-teleporting all placed gear to the new Hideout (rejected: skips the physical hauling loop and makes moving feel menu-driven).
  - Force-refunding un-hauled leftovers at 50–100% (rejected: players shouldn't lose or liquidate equipment just for moving).
  - Releasing a player's Hideout when they go offline (rejected: friends in a <8-player persistent town expect their Hideout to stay theirs).
  - Exposing the Tier 3 Hidden Room to raids if the secret door is left open (rejected: auto-closing after 10 seconds avoids frustrating accidental losses while keeping the physical secret door).
  - Separate or bonus power circuit for the Tier 3 Hidden Room (rejected: a single shared Hideout Power Limit keeps Tier 3 balanced with ADR-019).

---

## ADR-023: 4-Tier Verticality, Mega-Scale Heist Buildings & OTIS Elevators
- **Status:** Locked
- **Decision:**
  - **Grand Heist Footprint Scale:** Major heist locations (Casino-Hotel, Art Gallery, Armored-Car Depot, Bank, Jewelry Exchange, Evidence Lockup) and major warehouses are scaled to occupy **50%–75% of their city block**, reserving the remaining 25%–50% for flanking alleys, loading/getaway bays, exterior fire escapes, and street cover (preserving ADR-020's four entries).
  - **The Art Gallery goes first (#858),** ahead of the MVP: a contemporary landmark on its present lot, in smooth curved bands of pale stone like the Guggenheim, with its art kept inside, about 44×22 m with a top floor leaning out over the canal, three gallery floors and a walkable roof (Tier 4). Boats keep a clear channel past it. The other buildings keep their size until after the MVP (#242).
  - **4-Tier Verticality Ladder (`docs/VERTICALITY_SPEC.md`):**
    - **Tier 1 (`F1 + Roof`):** Quick Stops, small shops, garage Hideouts.
    - **Tier 2 (`F1 → F2 + Roof`):** Mid-size interiors, warehouses and the starter apartments (stairs, mezzanines/catwalks, roof hatch).
    - **Tier 3 (`F1 → F2 → F3/Roof`):** Large Big Scores (stairs + **OTIS** elevator + skybridge/roof-jump links).
    - **Tier 4 (`F1 → F2 → F3 → F4/Roof` + Skyscraper `F10` Express):** Mega Big Scores and Downtown Skyscrapers (**OTIS** elevators, grand staircases, elevated skybridges, rooftop helipads/sky-ramps).
  - **Skyscraper Playable Interiors:** Tall downtown skyscrapers feature **3 playable OTIS stops** — **F1 Ground Lobby**, **F10 Panoramic Penthouse / Top Floor** (floor-to-ceiling city overlooks), and **Rooftop / Helipad** — with `F2–F9` skipped via an Express Shaft. Across the city, **only 1–2 skyscrapers offer buyable Penthouse Hideouts**; other skyscrapers serve as High-Stakes Penthouse Heist Targets or Public Overlooks / Helipads / Sky-Ramps.
  - **Elevators (1980s OTIS Flavor):** All in-game elevators are subtly styled as classic **OTIS** lifts (understated brass `OTIS` nameplate on the transom/panel, brass/steel bi-parting doors, floor-indicator strip, soft chime). Riding uses animated doors + a ~1.5 s floor-counter transit beat transitioning cleanly to the destination cab (zero physics clipping with carried loot or multiplayer crewmates).
  - **Heat & Lockdown Behavior:** Elevators work freely with carried loot and bulk bags at **Heat 0–2**, and enter **safety lockdown at Heat 3+**, forcing players onto stairs, fire escapes, roof hatches, or rooftop escapes during hot pursuits. Skyscrapers have no stairs, so their lockdown only stops trips **up**; the elevator always goes down.
- **Rationale:**
  - Big Scores at their first sizes (e.g. Pierlight Casino at 34×22 m and the old Tideline Art Gallery at 34×16 m) read too small for multi-stage heists, and Harbor City's skyline skyscrapers currently lack interior payoff. Dedicating 50%–75% of a block to grand heist locations and connecting F1–F4 + F10 skyscraper penthouses via OTIS elevators gives Harbor City real vertical depth and memorable skyline vistas while keeping performance clean by skipping middle skyscraper floors.
  - Limiting buyable Penthouse Hideouts to 1–2 exclusive towers keeps them prestigious while freeing other skyscrapers for heist targets and public overlooks/helipads.
  - Animated-door OTIS transitions (~1.5 s chime + floor counter) avoid moving-platform physics bugs with bulk bags and networked peers while preserving tactile 1980s flavor.
- **Considered Options:**
  - Physically moving 3D elevator cabs with real-time platform physics (rejected: high risk of clipping/jitter with bulk loot and multiplayer sync).
  - Making every floor F1–F10 playable on every skyscraper (rejected: bloated geometry and repetitive office floors).
  - Keeping existing 34×22 m Big Score footprints and only growing upward (rejected: Casino and Art Gallery need genuine grand-hall / warehouse floorplans).
  - Locking OTIS elevators at any Heat > 0 or never locking them down (rejected: Heat 0–2 free use + Heat 3+ safety lockdown balances everyday convenience with high-heat escape tension).

---

## ADR-024: New 3D Models Are Built in Blender With Baku
- **Status:** Locked
- **Decision:**
  - New 3D models (items, props, machines, furniture, vehicles) are built in headless Blender with [Baku](https://github.com/anomalyco/baku) and loaded as `.glb` files. The script that makes each model is committed in `art/baku/`. ADR-012's low-poly 1980s look is unchanged.
  - Models of things that work, run or open are animated, driven by game state.
  - Shapes made from game data (buildings, streets, terrain), parts that change while playing, and very simple shapes stay in code. Existing code-built models stay until there is a reason to remake them.
  - Baku is only needed to change a model, never to play or build the game.
- **Rationale:** The money printers were built both ways. A blind reviewer picked the Blender versions in all 10 final pairs (92-97% sure they read as a real machine, 87-96% that they look better overall, 94-96% that they are clearly animated), and the first Blender draft of the Medium already beat the finished code-built one. A hideout full of them showed no measurable frame-rate cost (measured before the paper was animated). The comparison wasn't perfectly even: the Blender versions came second, so they also had better designs and earlier feedback to build on.
- **Considered Options:** Keep modelling in code (simple and tiny, but bevels, shaped bodies and moving parts take more work, and it lost the comparison); modelling by hand in the Blender app (nobody on the crew does this today, and agents can't repeat it from a script).


---

## ADR-025: Hideout Essentials & a Town Clock That Sleeping Never Moves
- **Status:** Locked
- **Decision:**
  - **Essentials** are the placeable items that make a Hideout work (ADR-014). They draw no power, and only the owner can use them (ADR-022). Each opens its own Item Screen (ADR-026):
    - **Laptop:** opens the Darkweb Storefront. Orders arrive at an alley Dead-Drop after a short delay; large ones need a van or bigger.
    - **Bed:** a few seconds heals and gives **Well Rested**; players wake up there when they log in after two hours or more away. Mattress: more health. Mid bed: adds faster timed actions. Top bed: adds better pay.
    - **Cash Stash** (Shoebox, Lockbox, Strongbox): holds Dirty Cash put in and taken out by hand.
    - **Tool Locker:** stores tools and weapons.
    - **Key Rack:** one road vehicle key is equipped at a time (ADR-028). Hanging it puts that vehicle away; taking one brings its vehicle outside. A vehicle left away from the Hideout costs a tow fee and its cargo stays there. Illicit Goods must be unloaded first, and impounded vehicles can't be taken out.
    - **Fleet Screen:** shows AI vans, routes and jobs live and takes jobs. Hiring, routes and dismissal are in the Fleet app, on the laptop and as a free download on the burner phone. It needs no Fleet Screen.
  - **Starter set:** laptop, dirty mattress, table, chair and a free basic Key Rack. The rest is bought.
  - Each Hideout can have one active bed, one Cash Stash and one Tool Locker. Spare units stay packed and add no capacity.
  - Players can own one of each utility tool and carry three at a time, until the Inventory (ADR-026) replaces that limit with space. A fourth requires a placed Tool Locker. Without one, refuse the purchase before charging. Players can replace confiscated tools. On older saves, keep any excess tools in a reserve at home until a locker is placed. Contraband there remains at risk in raids.
  - A manual deposit moves only as much Dirty Cash as the Cash Stash can hold. The player keeps the rest, including the entire amount if there is no stash. Packing requires an empty stash with no pending payouts. A direct swap transfers the balance and pending reservations automatically if both fit. Otherwise leave the original stash and balance in place.
  - An AI smuggling van can depart only if the Cash Stash has room for the expected payout. Reserve that space at dispatch so other vans and manual deposits cannot use it twice. Release the reservation when the run pays out or ends without payment.
  - Players can sell old beds, empty Cash Stashes and printers for 50% of the price they paid, in the original currency. Free starter items have no resale value. Players can pack and redeploy their last laptop for free but cannot sell or discard it.
  - **Time:** the town clock belongs to the server and runs while the server does. A day lasts about 24 minutes (tunable in playtests). Nowhere on the map stops time; the one pause is the menu of a player alone in town (ADR-034).
  - **Offline:** everything an offline player owns or owes freezes: Hideout, printers, AI vans, Front revenue, Loan Shark Debt and Hideout Raids. No raid starts while they are away. Their own day moves on after a full day of their own play time.
  - **Coming back:** reloading or reconnecting within two real hours resumes the previous session: same place, carried items and active jobs. After two hours or more away, it isn't resumed. A Front Raid already under way doesn't wait either way: time away counts against it, and once the officers would have had the safe open, the player comes back to an emptied safe.
  - **Raids** can take everything in the Cash Stash, plus weapons and contraband tools (Cloned Keycard, Alarm Jammer, Thermal Vault Drill) in the Tool Locker. Hidden Storage protects only what the player puts in it. The Mask and Lockpick Kit are legal and never seized.
  - **Moved elsewhere:** repairs and the Van Ram Bumper to the Quick-Spray Auto Bay; Fronts are bought at the business.
  - **Remaining planning issues:** #316 to #318, #320 to #323, and van routes in #22.
- **Rationale:** One player's sleep can't skip time in a shared town, and a weekly player would be buried in debt if it grew while they were away. The long day keeps idle income, debt growth and Exposure decay slow for a player who stays online at home. Raids need real consequences, so valuables sit where a raid can reach them unless the player hides them. Checking payout capacity before departure keeps smuggling proceeds from accumulating in parked vans. The Key Rack rules stop vehicles becoming free Hidden Storage or a way to teleport loot home.
- **Considered Options:** pausing time in the Outskirts or inside the Hideout (rejected: one player can't stop a shared town); keeping a 6-minute day with no pause (rejected: idle income and debt move too fast); capping idle earnings (rejected for now); debt growing and raids starting while offline (rejected: punishes playing less often); seizing every tool (rejected: a raided player must be able to start again); free vehicle recall (rejected: skips the risky drive home).

---

## ADR-026: Menu Style & a Sized-Grid Inventory
- **Status:** Locked
- **Decision:**
  - **Scope:** menus only. The HUD keeps its current look.
  - **Look:** every menu follows the Burner Phone: chunky 1986 plastic, dark LCD screens, bright app icons and our own fonts. Money keeps the HUD's colours: green for Clean Cash, gold for Dirty Cash.
  - **Item Screens:** every usable item and counter opens its own screen, shaped like the object: a laptop, a steel locker, a key board, a cash register, a clipboard. The world stays in view and time keeps going.
  - **One key:** **[E]** opens the screen, **[E]** again does its main action, and **Esc** closes it. [E] never undoes what you just did, and a quick double tap only opens. Picking things up, doors and vehicles stay a single press. There is no menu that works away from its item.
  - **Laptop:** three apps. **Darkweb** sells, **Orders** tracks the parcel, **Hideout** shows power and items not placed yet.
  - **Laundering** at a Front happens at its cash register. The casino's tables are the only other way (ADR-015).
  - **Inventory:** items take squares by size and can be rotated; small goods and cash stack. Everyone has pockets, and a worn Backpack adds space. The game doesn't pause.
  - **Worn gear:** two weapons, armour, mask and Backpack, using no grid space.
  - **Quick Bar:** 3 slots shared by weapons and tools, shown in the HUD's Hands panel. Only what is on it can be used; the worn mask doesn't need a slot. Any number of tools can be carried if they fit.
  - **Bulk Items** (duffels, printers, pallets, air crates) are carried by hand, one at a time. Trunks keep simple spaces, one per item.
  - **Cash takes space,** Clean and Dirty. Legal pay goes to the Bank. A Dirty Cash payout that doesn't fit drops nearby for its owner only and disappears after 5 minutes. Cash dropped on purpose is not protected.
  - **Rarity:** one fixed level per item type (common, uncommon, rare, epic), judged from value, quality, source and spawn rate. It colours the square and changes no stats. A separate badge marks Illicit Goods.
  - **Busts and going down** take Illicit Goods from anywhere on the player (a Bust within the limits of ADR-015). The Backpack and legal items stay.
  - **Controls:** Tab opens the Inventory, R rotates, Ctrl-click moves an item across.
  - **Order:** the lost-tools fix (#315), menu style and icons, Inventory, then the Essentials (ADR-025) and the phone.
  - **Still open:** each item's rarity; grid and stack sizes; moving existing saves into the grid.
- **Rationale:** The old menus read like a debug screen: walls of text with no shape, one of which worked from anywhere. A screen that looks like the object tells you what it does before you read it. A sized grid makes carrying a choice and gives Backpacks a purpose, while keeping big loot out of it protects hauling and getaways. The illicit badge shows what a Bust would cost.
- **Considered Options:** a purple and neon menu skin (rejected by the crew); big loot in the Inventory (rejected: vehicles would matter less); a secure pouch (rejected: weakens Busts); separate weapon keys (rejected: going armed should cost a tool slot).

---

## ADR-027: Suspicion, Search Zones & Slipping Away
- **Status:** Locked
- **Decision:**
  - **Crimes heat up a place first.** Masked people, bodies, breaking glass and loud shots make civilians and police suspicious. Suppressed shots are silent.
  - **3-Ring Social Zones:** Big Score interiors divide into **Public** (free to enter unmasked), **Private** (staff halls and offices — guards warn and escort unmasked players out instead of triggering an instant alarm), and **Secure** (vaults and security booths — instant hostility/alarm if spotted).
  - **Civilians phone it in.** They need a moment to notice and about 10 seconds to call. Leaving their view in time, or stopping the call, stops the report.
  - **A report opens a Search Zone:** a circle on the minimap that police search. More finds raise its level; otherwise it fades.
  - **Being seen makes the Heat yours.** It follows you until you break every officer's line of sight and leave the Search Zone. Changing car unseen helps, and the Outskirts still cool Heat.
  - **The Mask makes you a criminal.** Without it you are a civilian: you can carry guns and illegal tools but not take them out, and can't start heists or robberies. Driving crimes work either way. You can put it on anywhere, but wearing it is suspicious and it only comes off at your own Hideout, in a Bust or at the hospital. It doesn't reduce Heat.
  - **Police Stops:** police can search a civilian in a Search Zone, after a driving offence, or with obvious loot in hand. The search is automatic, with a progress bar that later tools can affect. Leaving early gives you Heat.
  - **Exposure** rises only when police catch you with Illicit Goods, masked or not.
- **Rationale:** Heat used to land on the player for crimes nobody saw, so being careful earned nothing. Heating the place first rewards quiet play, gives a chance to fix mistakes, and keeps detection a change of pace instead of a failure.
- **Considered Options:** Heat per district (rejected: one broken window alerts several blocks); alerts per building (rejected: every interior needs its own rules); instant reports (rejected: no chance to recover); the Mask as an optional shield with half Heat (rejected: it becomes the right choice almost every time); taking it off anywhere (rejected: masking up should be a commitment).

---

## ADR-028: Personal Road Vehicles, Registration and Pickup
- **Status:** Locked
- **Decision:**
  - Browse road vehicles on the laptop and buy them in person at a dealership. Players keep the free Crew Sedan and Bayline box truck permanently.
  - A Vehicle Fixer can register stolen civilian road vehicles. Player-owned, fleet, police and mission vehicles are ineligible. Registration costs 40% of the dealer price in Dirty Cash, preserves damage and ends eligibility for a Chop Shop payout.
  - Check ownership capacity before charging for either purchase or registration. Store the vehicle and issue its key on the player's free basic Key Rack. The equipped key stays unchanged.
  - Resale pays 60% of what the player paid, less damage. Use the purchase price for a dealer vehicle and the registration fee for a fixer vehicle.
  - Hideout tiers 1, 2 and 3 allow 4, 6 and 8 Personal Road Vehicles respectively, including both starters. AI fleet vans are separate. Boats use marina keys and storage, and aircraft use hangar keys and storage.
  - The Key Rack follows ADR-025. At homes without a driveway, try the designated nearby Vehicle Pickup Spot, then its backup. Define both as Placements using the Hideout Site ID and named nodes. If neither is clear, leave the vehicle stored and charge nothing.
  - Tow wrecks for repair. On Moving Day, stored vehicles transfer to the new Hideout for free with their damage and legal cargo intact. A move does not recall vehicles left elsewhere or clear an impound.
- **Rationale:** The starter vehicles keep driving and freight available. The free rack lets players retrieve their first purchase without buying another item. Registration gives stolen vehicles a second use, while one ownership limit covers both ways to acquire a vehicle. A blocked pickup should never cost the player money or strand a vehicle inside an obstacle.

---

## ADR-029: Guard & Police AI: Behavior Trees on a Fixed Step, Yuka for On-Foot Steering
- **Status:** Locked
- **Decision:**
  - **Two layers.** A **Mistreevous** behavior tree decides what an NPC does (heist guard: patrol, notice, investigate, chase, search, return; police: patrol, roadblock, pursue, raid). Raid leaves follow ADR-018 and ADR-025: a raid never starts against an offline player, and its timers pause with the town clock. **Yuka** supplies on-foot steering (seek, arrive, obstacle avoidance), vision cones and short-term memory. Trees are text definitions kept in data, so tuning needs no code change.
  - **The sim stays authoritative and deterministic.** Each tree is stepped once per 60 Hz sim step, with `getDeltaTime` fixed at 1/60 and `random` set to the sim's seeded RNG. Yuka entities are updated by hand with `update(1/60)`. Its `EntityManager`, its `Time` clock, wander and navmesh random picks are not used. The game server runs all NPC AI as part of the world half of `GameSimulation` (ADR-013); clients only receive the results. The AI code and its libraries live in `shared`, so the server, the browser's `?solo` mode and the headless harness run the same trees.
  - **Cars keep their own driving.** Police and traffic vehicles still go through `vehiclePhysics.ts`: a tree leaf picks a target and the existing A* road graph produces a `BotDriveCommand`. Yuka never moves a vehicle.
  - **No second navigation system.** Pathing uses the existing graph or the baked nav from the pedestrian work. Yuka's navmesh is not adopted.
  - **Guards are placed by Site ID (ADR-016).** Posts, patrol routes and search points are Placements on named nodes (for example the `guard_*` posts of ADR-020), never coordinates in a tree.
  - **Detection follows ADR-027.** Trees read Suspicion, Search Zones and Heat; they do not invent their own alert rules.
  - **Yuka stays behind a thin adapter** (vector conversion at the boundary, no Yuka types in `sim/` state), so it can be vendored or replaced if it goes stale.
  - **First slice:** one heist guard, with a scenario in `test:scenarios` for noticing the player, losing sight and giving up, run twice from the same seed to prove identical results.
- **Rationale:** The sim must replay identically on the server and in scenarios, which rules out libraries that read the real clock or `Math.random` inside the tick. Both libraries can be driven this way: Mistreevous takes `random()` and `getDeltaTime()` options, and Yuka's steering and vision need neither. Splitting decision from movement keeps trees readable and lets the same trees drive guards and police. Yuka was last released in 2022, so it is isolated behind an adapter.
- **Considered Options:** Yuka alone, using its state machine and goal system (viable; rejected for now because text-defined trees are easier to tune and review); hand-written state machines (rejected: they grow tangled once heat levels and alerts combine); Yuka's navmesh (rejected: duplicates the road graph and baked nav); Yuka's vehicle movement for police cars (rejected: bypasses vehicle physics); letting libraries use the real clock and `Math.random` (rejected: breaks replay and host authority).

---

## ADR-030: Jolt Physics for Vehicles, People and the World
- **Status:** Locked
- **Decision:**
  - The game moves from hand-written physics to Jolt Physics (its WebAssembly build). Today cars, boats, planes and on-foot movement each have their own custom code in `src/game/sim/`.
  - One shared physics module owns the Jolt world. It loads the same way in the browser and in the headless Node harness, and the sim waits for it before the first step.
  - The map's buildings, ramps, bridges and canal edges become static bodies built from map data, and `verify:spatial` keeps checking the same data.
  - Cars and trucks move first, then the on-foot character, then boats and planes. Props and crates follow once those are stable. Each step is its own PR, and the old code for a thing is deleted when its replacement lands.
  - The civilian ragdolls (`ragdoll.ts`, `civilianHits.ts`) are kept as they are. They get an adapter so they collide with the new vehicle and world layer. Moving them onto Jolt is a separate decision.
  - The multiplayer model does not change: each client owns its own on-foot and vehicle physics and sends snapshots about 20 times a second. The first step must show that Jolt behaves the same in Node and the browser before anything else moves.
  - Handling is judged against today's, by blind review, and must be at least as good. Tuning beyond that stays in the driving-feel issue (#132).
  - Accepted only if the first step shows an acceptable bundle size, load time and frame cost, and keeps `test:scenarios` fast. Otherwise this ADR is withdrawn and nothing else moves.
- **Rationale:** Real mass, suspension, tyre friction and collision are what the driving-feel (#132), stunt-ramp (#168), cargo-weight (#7) and plane (#6) issues keep asking for, and today each is faked with tuned constants. A mature engine gives them one consistent behaviour instead of more special cases. Keeping the ragdolls avoids throwing away tuned, deterministic, blind-reviewed work that Jolt would not improve. Doing it in small steps keeps `main` playable throughout.
- **Considered Options:** Staying with hand-written physics (rejected: every new vehicle feature adds another special case). Rapier or cannon-es (not chosen: Jolt has a purpose-built vehicle constraint and character controller, and the vehicle work is the main reason to switch). Moving the ragdolls onto Jolt too (rejected for now: no gain for the cost, and it risks the tuned feel).

---

## ADR-031: In-Game Radio From Offline-Generated Music
- **Status:** Locked
- **Decision:**
  - Vehicles get a radio. `[,]` and `[.]` step back and forward through the stations and off. Three stations to start: synthwave (6 songs), rock (6 songs), and a mix of synth-pop, funk and Italo disco (12 songs). One synthwave and one rock song have vocals, sung to our own lyrics; the rest are instrumental.
  - The radio belongs to the vehicle: the driver or any passenger can tune it, and everyone aboard hears it. A player's own vehicles keep their setting between sessions; a vehicle nobody has tuned is on a random station.
  - Volume is a control on the Burner Phone. It is per player and never affects others.
  - Music is generated offline with ACE-Step 1.5 (MIT code and MIT weights; its model card states commercial use is allowed). Nothing generates at runtime, and the game never depends on a GPU or a model.
  - What is playing is a pure function of the day clock: `nowPlaying(tracks, clockSec)` returns a track and offset by looping the station's playlist. The driver sends their setting and clock with their vehicle's state, so everyone in a car hears the same song at the same moment. No audio is sent between players.
  - Playback streams an `<audio>` element through a second gain bus on the existing `sfxPlayer` AudioContext, so ducking (an open phone, a siren nearby, leaving the vehicle) lives in one place. Stations load lazily on first tune.
  - Tracks are committed for now, in `public/radio`: 48 kbps Opus, about 2 minutes each, 20 MB in total at most, and only the final picks. They move to the game server's host later; `VITE_RADIO_URL` sets the address they stream from. The generation script, prompts, seeds, model name and version for every track live in `art/radio`, so any track can be regenerated.
  - A human picks the final tracks. Loudness is normalised across tracks and loop seams are checked before a station ships.
  - **Reactive dispatch stings:** Brief (~3 s) police-scanner and DJ stings may play between tracks, referencing recent emergent city events (high-heat chases, alarms, stunt jumps) for lightweight world memory. Full DJ talk shows, ads, a Hideout station and in-world speakers remain out of scope for the first station set.
- **Rationale:** Radio adds a large share of the 1980s mood for little work, and the generated tracks need no licensing deals. Keeping generation offline avoids runtime cost and keeps builds reproducible. Deriving the playing track from the shared clock keeps friends in sync without extra netcode. A small, capped set of files in git keeps the first version simple: the game serves them itself, with no host to run and no cross-origin audio limits.
- **Considered Options:** Generating music at runtime (rejected: needs a GPU and is not reproducible). Streaming from a GitHub release (rejected: it sends no CORS header, so the browser won't let the game mix the audio). Syncing playback position over the network (rejected: the clock already gives the same result).

---

## ADR-032: Parties, Critical Injury & the Heist Cut Vote
- **Status:** Locked
- **Decision:**
  - **Party:** formed by invite and accept. Players outside it stay rivals. Only the Cut vote needs one.
  - **Knocked down:** a hit you survive can throw you limp, such as a car running into you. You get up by yourself after a moment, and it costs only the health it took.
  - **Critically injured:** at 0 health, whatever the cause, you bleed out for about 30 seconds. **Any** friend can help you up by holding a key over you; no party is needed. Alone, or to save time, press a key to give up at once.
  - **If nobody helps a critically injured player, the cause decides:**
    - **Police:** an officer walks over to cuff you, which takes several seconds and ends in a **Bust** (ADR-015). A friend can stop the officer or reach you first.
    - **Gangs and accidents** (crashes, being run over, falls, drowning): the hospital, with its bill and losses.
    - **A friend's shot or car:** at low Heat you wake at the hospital with no bill and nothing lost. At high Heat (3 or more, when police shoot) it is a **Bust**, so a friend can't get you out of a chase by shooting you.
  - **Prices:** a Bond always costs more than the hospital bill, so being shot is never the cheap way out of an arrest.
  - **Cut vote:** after a party's heist, the members who were on it split the take. Each proposes every member's share, totalling 100%, so lowering one share means giving it to someone else. Everyone sees every proposal live. A **Lock In** button confirms a choice, and only locked choices count. A locked choice can't be changed. The split pays as soon as more than half lock the same one (both of two). After 60 seconds without that, the take splits evenly.
- **Rationale:** Invites keep rival and allied crews possible. Bleeding out rewards playing together, and a race against the cuffs makes a rescue something to retell. Letting anyone help keeps two friends who never made a party from standing there useless. A visible vote lets friends argue over the cut without anyone being able to take it alone or stall it.
- **Considered Options:** always the hospital (rejected: dying would be cheaper than being arrested); officers who hold back until the time is up (rejected: a rescue would only be a wait); the whole server as one party (rejected: no rivals); cuts agreed before the heist (rejected: the crew wants to settle it after); the bag carrier keeping the cash (rejected: same reason).

---

## ADR-033: The Loan Shark
- **Status:** Locked
- **Decision:**
  - **Place:** one loan shark for the whole town, at a desk at the back of the pawn shop in Chrome Alley. Always there: day, night and at any Heat. The GPS map marks the spot, and the phone's Wallet shows the debt and pins the way there.
  - **Payment:** only in person, in Clean Cash (Bank first, then Wallet), part or all. You can't pay more than you owe, and Dirty Cash is refused.
  - **No borrowing:** debt only comes from fines you couldn't cover.
  - **Growth:** 15% a day, with no limit and no collectors for now.
  - **Your debt is yours:** a friend can't pay it for you.
- **Rationale:** These are the smallest answers that make paying a debt a trip through town (ADR-014) without adding a new system. Refusing Dirty Cash means it still has to be laundered first, at a **Front** or the casino (ADR-015).
- **Considered Options:** borrowing, a debt limit, and collectors who seize items (left for later: each needs its own balance pass); an office of its own (not needed: the pawn shop had plenty of empty floor and is easy to find).

---

## ADR-034: Join Screen, Esc Menu & Welcome Texts
- **Status:** Locked
- **Decision:**
  - **Join screen:** a title, a name, Start and the first few controls, on screen before the town has loaded. Friends only see you once you press Start. Returning players press one key. There are no accounts: the name is kept in the browser.
  - **Esc** closes whatever is open first. With nothing open it opens the menu: Resume, Settings and Controls.
  - **Pausing:** alone in town, the menu stops the game, Town Clock included. With a friend in town it only covers your screen and the town keeps going. If a friend arrives while you are paused, the town starts again.
  - **Settings** belong to the browser, not the career, and apply at once.
  - **Welcome texts:** a new career gets five texts on the Burner Phone that lead to a first paid freight or taxi job. They follow what the player does, never block anything, and can be skipped. While they run, a player without a van or truck is pointed at the free Bayline box truck first, then at the pickup; a pin the player sets wins. Existing careers never get them.
  - **One tab per garage:** a garage already open in another tab says so and doesn't start a second game on the same save. **Play here instead** makes the other tab save, stop and offer to bring the game back. Different garages run side by side.
  - **Captures and tests** skip all of it, except one tab per garage.
- **Rationale:** A new friend should find paid work without being told how. The town is shared, so one player can't stop it for the others, but stopping it for someone playing alone harms nobody.
- **Considered Options:** never pausing (rejected: unfair to someone alone who answers the door); a scripted tutorial (rejected: it forces one way to play).

---

## ADR-035: Tunnels Under the Street
- **Status:** Locked
- **Decision:**
  - **Tunnels are data:** floors, ramps, walls, ceilings, openings and exits in `src/game/data/`. The same data makes the ground, the colliders, the drawing and the `verify:spatial` checks. One connected network is one tunnel.
  - **Levels:** the height you are at decides which ground you stand on. In an opening there is only the tunnel. Under a ceiling, the street belongs to whoever is above it.
  - **Two levels don't meet:** people, cars and items above each other can't be used, hit, robbed or handed things through the street.
  - **Harbor City's tunnels are utility tunnels, not roads:** about 7.5 m wide, with a dirt floor, no road lines and no signs. Hand-sprayed words and arrows on the walls say where the ways out are. The way in from the building site is under its frame.
  - **No AI drives below.** Traffic, patrols and civilians stay on the street. When you go down, police cars wait at the ways out. Being below hides you from the street but doesn't clear Heat.
  - **Ways out:** four for every road vehicle and one on foot. The GPS only uses the ones you fit through.
  - **Light:** tunnels take no sun or sky. Lamps, headlights, a work light and muzzle flashes are worked out in the materials, not with real lights.
  - **Reloading** below the street puts you back on the tunnel floor, like anywhere else (ADR-025).
- **Rationale:** Tunnels can then be drawn and changed like roads, without code for each one. Reloading to your bed would make a tunnel a free way out of a chase.
- **Considered Options:** a separate map that you load into (rejected: a chase would end at the door).

---

## ADR-036: Hideout Furniture and Decor

- **Status:** Locked (#322)
- **Decision:** Start with a couch you can sit on, a walkable rug, a freestanding neon sign and a working floor radio. Sitting is voluntary and leaves the town clock running. The radio tunes existing stations under ADR-031. The starter laptop, table and chair stay together.
  - Owners arrange decor in floor Placement Mode (ADR-022). A rug may lie beneath furniture. Wall and ceiling mounts wait for a later decision.
  - Buy ordinary decor. Earn a cosmetic trophy once for each qualifying Big Score or personal record. Improving the same record updates its trophy. No trophy grants a bonus or gates progress.
  - Start with a provisional limit of 12 displayed decor pieces per Hideout, including displayed trophies. Essentials, work equipment and packed items do not count. Review the limit after profiling furnished homes.
- **Rationale:** A player can make a place to unwind and show friends what happened in town without taking space from the equipment their hustle depends on. Floor placement keeps the first set compatible with Moving Day.
- **Considered Options:** A playable arcade cabinet would need its own game. A purely decorative set would leave players unable to sit together or choose music.

---

## ADR-037: Big Score Heists: Identity, Stealth & Security Shutters
- **Status:** Locked (#799)
- **Decision:**
  - **Each Big Score is its own game on shared parts.** Shared: the alarm warning, guards, police waves, carried bags, a layout picked per visit, saves and co-op. Its own: one feeling, one main action, one way of going wrong. The Art Gallery is about a steady hand (tell real paintings from forgeries and cut them out cleanly); the Armored Depot is about greed (choose how much to load into the truck, then drive it).
  - **Stealth bar for all seven:** armed guards on rounds, monitored cameras (#801), and a complete run from entry to getaway with no alarm. The Gallery and Depot get it first; the others follow in their own PRs.
  - **Being seen is not failure.** It starts the alarm warning, and stealth progress carries into the loud job.
  - **Every alarm box is worked by hand, on one shared panel (#888).** Opening the lid gives you 20 seconds before the police are called. Behind it eight wires cross, a different way each visit and the same for everyone. Three of them have to be cut, in an order that is each building's own and never changes, with its own eight marks and five colours, so it can be learned. The order is written in the Security Panel Guidebook, sold on the darkweb and read from the hand; without it you guess. The answer can always be found by looking, never by colour alone. A wrong wire, or one cut too soon, costs 6 of those seconds and never ends the job.
  - **Security shutters** drop only when the alarm rings. A crowbar pries one slowly; a drill is faster, noisy and then busy. A longer way in and out always stays open.
  - **Every vault works the same way:**
    - **The outer door** stands open in business hours. Any alarm at the building, or a call to the police from nearby, slams it shut. After that, and outside business hours, it has to be drilled.
    - **The inner bar door** is always locked. One guard carries its key and is only on duty some days. Without the key, drill it or burn it with **Thermite**: fast, loud and used up, where the drill is slow, reusable and heard only by guards nearby.
    - **Caught inside:** an emergency release opens the outer door in about 20 seconds, enough to slip out while police gather, and a friend can drill it from outside. Anyone still in there once police have secured the area is flashbanged through the opening and arrested. The slam is loud and obvious, so it reads as the price of the alarm.
  - **Loot can lose quality through the player's own hands,** never by chance: a canvas ends pristine, scuffed or slashed. Damaged loot still pays.
  - **Solo always works.** A second player gets a useful job, never a required one.
- **Rationale:** Seven heists on one template would play alike. A shared base keeps them learnable and cheap to build; one distinct action each makes them worth retelling. The principles come from `docs/research/`.
- **Considered Options:** the same vault job in every building (rejected: they play alike); a separate system per heist (rejected: repeats co-op, save and police code); shutters that seal the only way out (rejected: a dead end is frustration, not tension); a vault that traps whoever is inside until police open it (rejected: a player alone could only wait); a vault that shuts itself on a timer (rejected: nothing in the building explains it).

---

## ADR-038: Event Nights & Town Weather
- **Status:** Locked (#799, #864)
- **Decision:**
  - **Events belong to one building,** such as an opening night at the Gallery or payroll night at the Depot. They roll with that visit's layout, on about one visit in three. Ordinary nights stay the normal case.
  - **Weather is town-wide:** clear, fog or storm, rolled with the town's day and the same for everyone. Clear is usual.
  - **Every special night helps one way and hurts another.** Fog hides you and the patrols. Thunder covers a noise made during the clap, and lightning lights dark rooms.
  - **It can be known before committing,** from the radio, posters or a look around unmasked.
  - Weather changes sight, sound and looks. It doesn't change driving.
- **Rationale:** Repeat runs stay fresh without hiding information. A night that only punishes would teach players to wait it out.
- **Considered Options:** events only (rejected: a storm over one building looks wrong); one town-wide roll that every job reacts to (rejected: touches every loop at once); surprises after the job starts as the main variety (rejected: less to plan around).
