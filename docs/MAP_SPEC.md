# Harbor City Map Spec

Proposed for [issue #40](https://github.com/Dudeltron14/harbor-heat-86/issues/40).

## Current-map migration

- Give buildings, lots and authored public spaces such as roadside spawn locations stable Site IDs, districts and tier hints. Add named front, side, back and roof entries, back rooms, counters, loading docks and parking nodes wherever the geometry supports them.
- Bind the fence, heists, front shops, stashes, City Hall recycling and spawns to explicit Site and node IDs in a separate placements file. Inventory other coordinate consumers in simulation, modes and the harness. Preserve existing feature IDs, positions, elevations, headings and behavior during migration.
- Make spatial verification fail on unresolved references, blocked entries or unreachable approaches. Describe each approach by travel mode, connected surfaces and elevations. Give validation and GPS an explicit unreachable result and preserve the current AI fallback. Make the location check fail on hard-coded world locations in simulation, modes and the harness while permitting physics vectors, local offsets and synthetic fixtures.
- Before the new-map cutover, verify that saves still resolve owned fronts by stable ID and that active raids resolve to their Site on the new map. Supply an explicit migration wherever a saved ID or coordinate needs to change.

## Harbor City (the game's map)

Run `npm run dev` and open the base URL. Harbor City, which started as the North Exchange preview, is the game's one map (#176). `createNorthExchange()` builds it on top of the original town in `cityConfig.ts`, which is now only its foundation layer: nothing loads that layer on its own. The game, the headless harness, the scenarios and `verify:spatial` all use `HARBOR_CITY` (`src/game/data/harborCity.ts`).

A new career starts at home, in the sedan at starter bay 1 in the Outskirts. `?bay=<1-8>` picks another bay, and `?room=` and `?ws=` work as before. Careers use the `north-exchange` save, so preview progress carries over. Old-town careers aren't loaded.

Start at the Exchange Garage apron. Take the ramp to the garage deck, cross the connector to Harbor Lookout and descend to Exchange Cross Street. The stunt ramp drops into a lower recovery lane. Sunrise Diner, Flip Side Records and Rewind Video each have street and stockroom doors. Press `M` to expand the corner GPS.

Take Exchange Link west to Alder Point. Turn north onto Alder Court to reach the turnaround. On foot, look for Wren Passage and the west footway. The loading lane behind Exchange Link has two aprons.

The Ring Street building site (#643, `data/constructionSite.ts`) fills the block between Casting Street and West Harbor Ave. It has two gates on Casting Street, one on West Harbor Ave and one on Midtown Cross. Scaffold stairs by the south gate climb to the three open floors. Keep x -206 to -165, z -77 to -69.4 clear of anything on the ground: the tunnel ramp goes down there, inside the frame, to the east from the `portal` node.

The tunnels (#643, `data/tunnelNetwork.ts`) are one network north of the canal, floor at -7 m: narrow utility tunnels in a loop under Downtown, from Chrome Alley to the blocks north of the canal, with an underground bay beside the way in from the building site, and five ways out. The floor is dirt, there are no road signs or lines, and no AI drives there: traffic and patrols stay on the street, and police wait at the ways out. The building site, North Exchange, Container Port and canal drain exits take every road vehicle; the stairs in the alley by the laundromat are for people. Rooms, ramps and holes are listed there and `tunnelDig.ts` works out the floors, walls and ceilings. Placements: `tunnel_portal`, `tunnel_bay`, `tunnel_truck`, `tunnel_quay` and `tunnel_exit_*`. The sprayed arrows on the walls are worked out from the road graph (`data/tunnelSigns.ts`). The Cracker (#15) works in a den off the north line under Harbor Credit Row (`cracker`, `cracker_counter`). His mark hangs at each `cracker_mark_*`, and its arrow is worked out from the same roads (`data/cracker.ts`).

For Tideline Boardwalk, follow Waterfront Boulevard west past Neon Pier. The parking ramp leads across the service bridge to the motor hotel roof. The back-lane ramp descends to the service lane, and the shorter stunt drop leads into the recovery yard.

For Old Town, follow North Ring Street west and turn south onto Casting Street. The Foundry Garage ramp runs west across the walkover to the foundry roof. The southern ramp returns to Foundry Street. The separate north drop lands in the lower yard. Follow Yard Lane east to get back to Casting Street.

The expanded preview spans 1.6 ? 1.2 km including sea. For Lighthouse Island, take East Coast Road from the east side of North Exchange and follow the causeway. From Waterfront Boulevard, continue east into the container yard for the crane catwalk and buyer berth. The public airstrip is off the Outskirts Highway. Its hangars and the three island hideout areas are shells. Aircraft access and ownership are future work.

The South Marsh dirt track starts at two signed turnoffs on County Airstrip Road, east of the Outskirts. The western entrance runs south around the pools and rises toward the eastern turnoff near the public airstrip. Both ends return to the highway. The GPS shows the dirt legs in tan.

The preview has eight drive-in starter bays along the Outskirts Highway. Add `&bay=1` through `&bay=8` to the preview URL to start at a selected garage. Its interior, racks, stash, recovery point and **Your Hideout** pin follow the selected bay. This is a local playtest selector and reuses the preview career. Persistent crew assignments and shared save handling remain separate.

Foundry Pawn, Shift Change Cafe, and Iron Gate Market have a street entrance, counter, stockroom, and rear door on Foundry Street. The pawn counter is a Site for the later cash-out system.

The expanded GPS zooms under the mouse pointer when you scroll. The toolbar buttons zoom around the center of the current view.

The cash-out layout reserves van parking at Foundry Street, the Telegraph block in North Exchange, and Tideline. The port berth has Site nodes for a guard post, a searchlight mount, and an open-water patrol lane. The van schedule and dockside buyer gameplay are separate.

Harbor Credit Bank has a public lobby and teller counter, a security corridor and vault, and west-side and rear service doors. The exterior service stair on the east side reaches the roof. Use the marked maintenance hatch and alternate between its landings to enter the security corridor. Use the west or rear door to leave the bank from there. The existing drill interaction and vault reward are in use.

Press `M` to open or close the expanded GPS at any driving speed.

## World layout

Target roughly 1 × 0.75 km of land within a roughly 1.6 × 1.2 km world including sea. Share one terrain heightfield across rendering, physics and spatial validation. Keep downtown, boardwalk and docks flat and shape the residential hills, marsh channels and coastal cliffs.

Define how physics distinguishes terrain support, raised structures and water. Replace the fixed canal-shore recovery with a rule that returns players and vehicles to a verified safe point on the landmass they departed. Test recovery at the canal, coast and island shores, including a bridge over water.

| Area | Authored features |
| --- | --- |
| Downtown financial core | Harbor bank, jewelry exchange and a garage-to-rooftop route. |
| Boardwalk and resort waterfront | Casino-hotel, art gallery and a garage-to-rooftop route. |
| Docks and container port | Armored-car depot, freighter buyer berth with space for guards, and a crane/container route. |
| Old town and residential hills | Police evidence lockup, pawn shop and a garage-to-rooftop route. |
| Marsh and coastal highway | Dirt escape track, public airstrip and buyable private hangar lots. |
| Offshore | Causeway to lighthouse island and its landing strip, smugglers' cay with dirt strip and dock, and a rocky island with a tight landing strip. Each island gets a hideout area. |

Connect the city with three lockdown bridges and the secret canal stunt jump. Distribute about 16 quick stops across the districts, including convenience stores, gas stations, ATMs, diners, liquor stores, pawn, video rental and record shops. Quick stops get front and back doors, a counter and back room. Big scores get full interiors with side, rear and roof access and a locked or hidden room. Filler buildings get exterior shells.

Put eight individual starter garages on one row (the next layout replaces them as the place players start, see Starter apartments below). Provide three to four neighbouring upgrade units at each of the motel annex, marsh boathouse, salvage shed, rooftop loft and three islands. Include gates, chokepoints, cover and rooftop overwatch. Reserve parking for the roaming fence van, room around the freighter berth for patrol boats and searchlights, and airstrip access for future off-map flights. Radar coverage, pop-up hotspots, off-map flight, raid behavior and fence behavior are outside this issue's implementation scope.

Author districts, road graphs, blocks and landmarks by hand. Generate meshes, colliders, Sites and validator input deterministically from parameterized building archetypes and authored lots. Give each elevated network a distinct destination and every jump a drop-down recovery.

## Next layout: a dense city, further from everything else

Proposed in ADR-016. Nothing in this section is built yet. The sections above describe the map as it is: 1.6 × 1.2 km with 0.8 km² of land.

Target about 2 km² of land in a world of about 4 × 3 km. The city stays dense: Downtown and the west shore stay where they are, and their heists can be near each other. The districts outside the city move further away. Move them whole and leave their insides alone, with two exceptions (below): the city gets a new coast and new streets, and the homes and garages in the Outskirts are laid out again. North is -z and east is +x. Distances are starting points to tune by driving. The 2 km² is today's 0.8 km², the desert and mountains (0.55 km²), and about 0.65 km² of farmland, coast and road corridors between the city and the places outside it.

| Group | What moves with it | Move |
| --- | --- | --- |
| City: Downtown | North Exchange, Alder Point, Ring Street Works, Casting Street, the tunnels, the three exit bridges and the canal jump | Stays, with new streets (below) |
| Outskirts | Commercial garages, chop shop, freight yard, motel annex, recycling plant, South Marsh and the county airfield | 600 m south |
| City: west shore | Tideline Boardwalk, Pierlight Casino, the art gallery, Old Town west of Casting Street, and the evidence lockup | Stays, with a new coast and new streets (below) |
| Port | Container port and armored depot | 600 m east |
| Islands | Lighthouse Island, Smugglers' Cay and Rocky Island | To about (1250, -700), (1550, 950) and (-1550, -950) |

**A handmade layout.** These come from studying the GTA V map next to ours. Use the ideas, never its layout, and not its size: it is built for far more than 2–3 players. The percentages are rough measurements from map images, to be tuned.

- **Land before streets.** Draw the coast, a bay, the bends of the canal and the hills first. Today the island is a rectangle with straight shores. The west shore gets a curved beach, a marina and a headland; the port keeps its straight quays, which look right there.
- **An angle for each district.** Each city district is a small grid turned its own way, set by its shore, canal bend or hill. The triangles and forks where two grids meet are the best corners: give each one a small plaza, a corner shop or a landmark.
- **One old avenue** cuts across the grids. It bends, so it keeps to the straight-street limit below.
- **Full blocks.** Buildings cover about 10% of Downtown's ground today and roads about 37%. Aim for at least 30% buildings and under 30% road: narrower streets, buildings that share walls, and alleys and yards behind them. Leave the four entries and getaway space around Big Scores (ADR-020, ADR-023).
- **Four clear road sizes:** highway, avenue, street and alley. Try one raised, curving highway along the edge between two districts: a fast way out with nowhere to hide and few ramps.
- **Roads follow hills.** The west shore's hill becomes a neighbourhood of winding streets, and the mountain pass follows its slopes.
- **One big odd shape per district,** such as the casino pier, the container port or a rail yard, that the streets have to bend around.
- **One cluster of towers,** so the skyline tells you where you are.
- **Several passes.** Block everything in quickly, then go over each district again asking: is it distinctive, does it fit its neighbours, what do you see at the end of each street, and who lives here?

**Downtown's new streets.** Today three streets run dead straight across Downtown's full 396 m, which a sedan covers in 17 s at top speed, and nearly every road on the map is a straight piece on a grid.

- **Targets:** about 40 s across Downtown and 2–3 minutes across the whole map, in a sedan driven well.
- **How:** Y forks, angled blocks, offset corners and streets that end at a landmark. As a starting point, no street inside Downtown runs straight for more than about 120 m.
- **Sample first:** a plain grey-box of the city's new land and streets that can be driven, before any building moves. It passes when a crossing takes about 40 s, players brake and pick different routes, and they want to drive it again. If they only feel stuck, open it up.
- **What moves with the new streets, here and on the west shore:** buildings and their interiors, the garage, tunnels, canal jump, bridges' approaches, and cars and goods in saves. The Harbor Credit Bank heist is rebuilt after this, not before.
- **What has to learn curves and angles first:** roads (`RoadDef` is a north–south or east–west rectangle), buildings (`BuildingDef` has no angle) with their interiors and doors, solid walls (`SolidBox` can't be turned), street lamps and dressing, the map checks, traffic, police routes, the GPS and police roadblocks (#602 only finds straight north–south and east–west streets).

**New ground.** Both areas join the Outskirts and fit inside the 2 km² of land. Neither is a safe zone: Heat cools only in the Outskirts.

- **Desert**, west of the Outskirts, about 0.25 km²: flat and open, with an oil field and a new dirt airstrip that doubles as the dirt dragstrip.
- **Mountains**, south of the Outskirts, about 0.3 km²: peaks of about 90 m, one winding pass, a quarry and iron mine, and a logging camp with a sawmill.

Left out on purpose: a dirt speedway, a motocross track and a drive-in cinema.

**Harbor.** The container port becomes a working harbor with a ship at the quay, cranes, a customs shed and a truck gate. Containers bring fancy cars, food, steel, lab chemicals and equipment, drugs and guns. Food goes to the food plant and steel to the steel mill. Cars go to the dealership, or to the chop shop if stolen. Lab goods go to Hideout crafting (ADR-007), and drugs and guns to the buyers who already take them.

**Supply sites.** Each is a freight stop. Supplying one pays a bonus and is never required (ADR-002): every site always has some basic output, so no chain can stall.

| Site | Where | Takes in | Sends out |
| --- | --- | --- | --- |
| Farm and ranch | Farmland | Fuel | Produce, milk, meat |
| Cold store and food plant | Port road | Food containers, farm goods | Packed food |
| Supermarket | Downtown | Packed food | Better pay on food deliveries while stocked; the basic jobs are always there |
| Oil field | Desert | Planks | Crude oil |
| Refinery and fuel depot | Port | Crude oil | Fuel |
| Quarry and iron mine | Mountains | Fuel, planks | Stone, sand, ore |
| Steel mill | Port | Ore, imported steel | Beams for Ring Street Works |
| Concrete plant | Downtown to Outskirts road | Stone, sand | Concrete for Ring Street Works |
| Logging camp and sawmill | Mountains | Fuel | Planks |

**Fronts and targets stay apart.** A building a player can buy as a Front is never a heist or robbery target, for players or rival gangs. That includes Quick Stops: a diner sold as a Front is a different building from a diner that can be held up.

**Outskirts character.** Today's settlement sits just across the canal and is a row of commercial garages, so it reads as an industrial edge of Downtown. After the move it should read as the edge of town: one or two storeys, wide gaps, dirt lots and open land in view from every street. The garages move to the freight yard's side, away from the homes.

**Starter apartments.** All eight players start in one small complex in the Outskirts (ADR-018).

- Two storeys round a shared courtyard: four one-room flats on each floor, with outside stairs and a walkway.
- Each flat is about 6 × 7 m, against 22 × 20 m for today's first garage. It is a Tier 1 Hideout (the lowest Hideout tier), with the same starter set (ADR-025), Power Limit (ADR-019) and small hidden safe (ADR-022), as today's starter garage, in far less floor space.
- One shared car park with two numbered spaces per flat, for the free sedan and box truck. Other vehicles stay on the Key Rack (ADR-028). No flat has a garage door, so cars and freight pallets stay outside; anything carried by hand, printers included, goes in by the stairs.
- A player who buys a bigger Hideout moves out (ADR-022), and the empty flat stays reserved for new players.
- Today's eight garages become Hideouts to buy, a step up with room to drive in and work on bulk cargo. A player whose save already lives in one keeps it.

**Links.** Give every hub at least two ways in, so a roadblock never closes one off.

- Downtown to the Outskirts: a highway from the exit bridges, and a slower back road, through farmland.
- Downtown to the port: the waterfront road and an inland road. The tunnels' port exit stays at Downtown's east edge and opens onto the waterfront road.
- The west shore and the port each get a road straight to the Outskirts. The west shore's crosses the desert.
- The mountains join both the Outskirts and the desert, so the pass is never a dead end.
- Lighthouse Island keeps a road causeway. The other two islands stay boat and plane only.

**Drive times** at a sedan's top speed (23.5 m/s), measured on today's road graph and again with the moves applied. "Outskirts home" is today's first starter garage, and the same spot after the move. The straight roads to the Outskirts are not counted, and corners and traffic add time.

| Drive | Today | After |
| --- | --- | --- |
| Outskirts home to the bank | 12 s | 38 s |
| Outskirts home to the jewelry exchange | 20 s | 46 s |
| Outskirts home to the armored depot | 20 s | 71 s |
| Outskirts home to the casino | 22 s | 48 s |
| Outskirts home to the evidence lockup | 26 s | 52 s |
| Bank to the casino | 18 s | 18 s |

**Getaways.** Heists in the city can be a short drive apart, and distance home is only part of the getaway. After a heist the police swarm the city: the more of them there are on the streets and at the ways out, the harder it is to leave. How many come, what calls them and how a crew shakes them off still has to be designed.

**Before any district moves:**

- The Outskirts safe zone, the canal and the coastline become map data. Today `isInOutskirts` counts everything south of the canal as safe.
- Movers look up nearby walls instead of checking all of them (about 4,700 boxes).
- Open sea draws no terrain, far hubs show as silhouettes, and the skyline ring stays inside the draw distance.
- Traffic and pedestrians stay near players, so the same numbers still fill the streets.
- One offset per district is applied while the map is built. Saves carry parked cars and dropped goods along with their district.

**Order.** One pull request each: map-data zones (which free the coast and canal to bend), curved and angled roads, then angled buildings and walls, the city land and street sample, Downtown's new streets, the west shore's coast and streets, bigger-world preparation, Outskirts, port and harbor, islands, desert and mountains, then the other supply sites and landmarks. After the Outskirts move, the crew playtests the longer getaway. That tunes how far the port and islands move, not whether they do. Each move also rechecks cab, freight and smuggling pay, draw calls and frame time.

Give the city and each place outside it one tall landmark that shows from the next. New streets inside them stay narrow (10–12 m), and highways can be wider. Consider 4 km² only after this layout has been playtested.

## Vehicle vertical movement

Cars follow real gravity (9.8 m/s², ADR-021) and their bodies ride on four springs. Where ordinary ground falls away at the top of a drive-up ramp, a crest or a deck edge, the car is held down while its wheels still reach the road, so only a fast car flies. A stunt ramp throws the car along its lip. Design every slope, crest and jump against these rules:

- **Driveable ramps** (garage, deck, terrace and return ramps): keep them at about 15° or less, so a car stays planted over the top at normal speed and only hops at high speed. Make each ramp's top meet its deck or roof flush, with no step.
- **Hills and road crests** follow the same rule. A gentle crest keeps cars down, and a sharp break-over at speed throws them a little. Shape terrain crests on purpose where a hop is wanted.
- **Stunt jumps** are free-standing kickers that curl up from an almost flat foot (#168). They are 10–12 m long and rise 1.7–2.4 m, with a lip of about 17–20°. Speed does the rest: a longer run-up is a longer jump. Each jump has a real gap, a named landing target and a minimum clearing speed. A car below that speed falls into a drop-down recovery.
- **Placement:** no ramp stands on a street; `verify:spatial` fails if one does. Put stunt ramps where GTA V does: vacant lots, yards, plazas, quays and roofs beside the street, with the run-up in the open and the flight over a road, water or a rooftop.
- **Landings:** cars come down nose first, squat, bounce once on the springs and keep most of their speed. Size each landing zone for the arc at full throttle with no nitro.

Speed at the lip, time in the air and distance from the lip, flat out from a normal run-up (15 m on the rooftop, 30–40 m on the street):

| Ramp | Coupe | Sedan | Van | Truck |
| --- | --- | --- | --- | --- |
| Rooftop | 73 km/h, 2.2 s, 43 m | 65 km/h, 2.0 s, 36 m | 57 km/h, 1.7 s, 28 m | 53 km/h, 1.6 s, 25 m |
| Plaza | 90 km/h, 1.4 s, 34 m | 80 km/h, 1.1 s, 25 m | 69 km/h, 18 m (short of the roof) | 62 km/h, 19 m (short of the roof) |
| Canal | 90 km/h, 2.5 s, 59 m | 80 km/h, 2.2 s, 48 m | 67 km/h, 1.8 s, 33 m | 60 km/h, 30 m (in the water) |
| Midtown gap | 90 km/h, 2.0 s, 49 m | 81 km/h, 1.8 s, 39 m | 69 km/h, 1.5 s, 29 m | 61 km/h, 1.4 s, 24 m |
| Ring Street | 94 km/h, 1.8 s, 45 m | 82 km/h, 1.4 s, 32 m | 68 km/h, 1.0 s, 20 m | 61 km/h, 1.0 s, 19 m (only just) |

The Ring Street jump lands on `ring_street_works_podium`. A sedan needs about 65 km/h at the lip. A slower car drops into the open yard or rolls on under the podium, which has no walls, and drives out by any gate. Flat out, the muscle car and the exotic clear the podium and come down by West Harbor Ave. The site's gates are listed in `kerbGates`: street lamps and furniture slide along the kerb to clear them, and nothing else in the city moves.

Top speeds are 97 km/h (coupe), 85 (sedan), 70 (van), 63 (truck) and 94 (police). The targets are placed for the sedan at full speed. A jump predicted to last 1.25 s or more is shown from the roadside camera, so keep a clear spot beside the flight that can see the landing. Check a jump with the `ramps:` scenarios in `test:scenarios` and the `npm run record -- jumps` recording.

## Navigation and acceptance

The corner GPS shipped on the current map (#66), replacing the folded-paper Scouting Map and the waypoint beam under ADR-011. Extend it with the new map's authored data and road graph for waypoint pinning and route drawing. Carry over Clutch Up's legible road hierarchy and zoom-dependent detail. Keep the compass, skyline gantries and neon landmarks.

Before each PR, pass typecheck, build, all gameplay scenarios and spatial validation with zero errors. Cover terrain contact, entry reachability, neighbouring hideouts, crossings, runway and landing-strip clearance, and jump recovery. For final review, have a builder and a separate blind critic inspect each district, landmark, island and vertical route from approach/chase, side profile, low ground-contact and elevated overview. Iterate to the issue's 95% handcrafted-quality target.
