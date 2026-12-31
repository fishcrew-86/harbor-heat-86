# Agent Playtest Harness

A headless way for an AI agent (or a test) to **play Harbor Heat**: no browser, no rendering. It drives the real `GameSimulation` through the same `PlayerInput` the keyboard produces, so anything the harness can do, a player can do.

Code lives in `src/game/harness/`:

| File | Purpose |
|---|---|
| `agentHarness.ts` | `AgentHarness` class: `observe()`, `press()`, `hold()`, `wait()`, `goto()` autopilot, `menu()`, `cheat*()` |
| `commands.ts` | JSON command protocol + CLI word parser shared by server, client, and scripts |
| `server.ts` | Persistent HTTP session on `127.0.0.1` (default port 4180) |
| `client.ts` | CLI client; also runs offline command scripts |
| `scenarios.ts` | Playable regression tests (`npm run test:scenarios`) |

## Quick start (interactive play)

```bash
npm run agent:serve          # keep running (background it) — prints the port
npm run agent -- help        # command reference
npm run agent -- observe     # what you see right now
npm run agent -- pois        # every place you can travel to
npm run agent -- goto fence --fast
npm run agent -- press interact
```

Simulated time only advances when a command asks it to (`goto`, `hold`, `wait`, `press`), so the world waits while the agent thinks.

Options: `npm run agent:serve -- --port 4199 --seed 7` (seeded `Math.random` for reproducible runs); clients use `AGENT_PORT=4199`.

Raw HTTP works too: `curl -s 127.0.0.1:4180 -d '{"cmd":"goto","target":"hideout"}'`. POST an array to run a batch.

## Commands

| Command | CLI form | Notes |
|---|---|---|
| `observe` | `observe [radius=45]` | Player, vehicle, wallet, heat, blocked bridges, job, heist, raid, `prompt` (what E/F does now), **new** events since last observe, nearby vehicles/items/agents/places with distance, compass bearing, and ahead/left/right/behind |
| `pois` | `pois` | All named destinations |
| `goto` | `goto <target> [--fast] [timeout=90] [radius=] [--stay-in-car]` | Road-graph autopilot (walks or drives). Targets: POI id, alias (`hideout`, `fence`, `bank`, `lab`, `laundromat`, `chop_shop`, `recycling`), `job`, `waypoint`, a vehicle/item id, or `x,z`. Driving to a narrow-door interior parks at the door, hops out, and walks in. Returns `arrived`/`timeout`/`stuck`/`busted` |
| `press` | `press <button>` | `interact` (E), `enter_exit`, `drop` (G), `give` (F: what you hold, or cash with an empty hand), `toggle_mask` (holds X until the mask is on or off, about 3 s), `fire`, `suppressor` (Q), `recover` (R, heat 0 only; on foot it reloads), `lock` (K), `shift_up`, `shift_down`, `slot_1..3` |
| `hold` | `hold throttle=1 steer=0.3 for=2 [--handbrake] [--sprint] [--fire] [turn=90]` | Raw driving/walking. `steer>0` = right; `turn>0` = turn right on foot |
| `wait` | `wait <seconds>` | Heists progress while you stay close; heat cools in the Outskirts |
| `menu` | `menu <action>` | Phone buttons: `accept_freight`, `freight:<0-5>`, `text:accept`, `text:decline` |
| `screen` | `screen <action> [key]` | A button on the open item screen. `press interact` at a usable item or counter opens it, a second `press interact` does `screen.main`, and `screen close` shuts it. `help` lists every screen's buttons, e.g. `screen order drill`, `screen take_item 0`, `screen route 1:pier` |
| `reset` | `reset [seed]` | Fresh career and world |
| `cheat` | `cheat teleport=x,z clean= dirty= debt= heat= give=<item> tool=<tool> vehicle=<coupe|sedan|van|truck>` | **Test setup only** (new careers start with only the crew sedan; use `vehicle=` to add others) — don't use when judging normal play |

Add `--full` to the CLI to keep empty/null fields in the output.

## Offline scripts

Run a list of commands in a fresh seeded world, no server needed:

```bash
npm run agent -- --script my-run.json --seed 7
```

`my-run.json` is an array of CLI strings and/or JSON commands:

```json
["menu accept_freight", "goto job --fast", "press enter_exit", {"cmd": "observe"}]
```

## Scenario tests

`npm run test:scenarios` plays the core loops end-to-end and asserts results: boot/starter kit, recycling, freight pallet delivery, chop shop + cooldown, lab heist → fence, heat roadblocks + Outskirts cooling, hideout cash drop. Filter with `npm run test:scenarios -- fence`. CI runs them on every PR.

When you add a hustle or change a loop, add a scenario for it.

## Conventions

- Compass bearings: `0` = North (toward the city core, −Z), `90` = East (+X), matching the HUD compass bar.
- The Outskirts (south of the canal) are safe: heat cools there and police can't bust you.
- Items given to you land in an empty hand slot; switch to it (`press slot_2`) before using it.
- What's **not** covered: rendering, HUD layout, camera, and multiplayer sync. Check those in the browser (`npm run dev`, `?debug=1`, `window.__HARBOR_HEAT_DEBUG__`).

---

# Look & Listen: see and hear the game

`npm run look` lets an agent check what something **looks** or **sounds** like. It starts the Vite dev server, drives the real renderer in headless Chromium through Playwright, and writes PNGs (plus WAVs for sounds) to `agent-captures/<mode>/`, which is gitignored. It also prints a JSON report: file paths, measurements, warnings, and any page errors. Open the PNG with your image tool to look at it.

Code: `src/game/harness/look/` (`look.ts` CLI, `viewer.html`/`viewer.ts` studio page, `modelCatalog.ts`, `audioAnalysis.ts`). Sounds: `src/game/audio/sfxBank.ts`.

| Mode | Example | You get |
|---|---|---|
| `list` | `npm run look -- list` | Every model id, sound id, UI target, and scene view |
| `model` | `npm run look -- model vehicle:sedan item:cyber_stash art/new_bike.glb` | 6-view contact sheet (3/4, front, both sides, back, top) on a 1 m grid with the game's tone mapping, plus size in metres, triangle count, palette, emissive, and warnings (floating/sinking, off-centre pivot, wrong units, too many tris) |
| `ui` | `npm run look -- ui phone hideout top-right --do "cheat dirty=25000 heat=2"` | Element screenshot, bounding box, and visible text of each HUD panel/modal |
| `scene` | `npm run look -- scene --view exit_bridges:approach --view play --do "goto fence --fast"` | Full in-game frames (HUD included unless `--hide-hud`) from camera presets or the player camera after harness moves |
| `sound` | `npm run look -- sound sfx:cash_in sfx/new_hit.wav` | Waveform + log-frequency spectrogram PNG, a WAV a human can play, and numbers: duration, peak/RMS dBFS, clipping, attack, decay, silence, pitch and note, spectral centroid, band energy, timeline, a plain-language `summary`, and `warnings` |

Options: `--do "<harness command>"` (repeatable; any command from the table above, run against the live in-browser sim before `ui`/`scene` captures), `--view <target>:<angle>` (repeatable), `--hide-hud`, `--size 1600x900`, `--out <dir>`, `--headed`, `--browser chromium|msedge|chrome`, `--gpu`.

## Adding new content so agents can check it

- **3D model:** models face **+Z**, stand on **y = 0**, use **metres**. Register a factory in `CUSTOM_MODELS` in `src/game/harness/look/modelCatalog.ts`, or point `look model` at the `.glb/.gltf` file directly. The money printers and guns are built in Blender from `art/baku/printers.js`, `guns.js` and `crew.js`; their headers have the rebuild command. `gun:<kind>` shows a gun alone and `held:<kind>` in a character's hands (add `+suppressed`). The crew come from `crew.js`: `crew:1` to `crew:8` show each garage bay's character (add `+masked`, `+walk`, `+run`, `+light`, `+bulk` or `+aim`).
- **Sound effect:** register it in `SFX_BANK` (`src/game/audio/sfxBank.ts`) as a Web Audio render function, so it plays live in-game and renders offline for analysis. Or analyse a `.wav/.mp3/.ogg` file directly.
- **Join screen:** captures, recordings and any automated browser skip it and the welcome texts. Add `?join=1` (`npm run look -- ui join --query join=1`) to see it. The Esc menu is `ui pause`, `ui settings` and `ui controls`.
- **UI panel:** add its selector to `UI_TARGETS` in `look.ts`, and a case to `openPanel` in `src/game/index.ts` if it's a modal.

## Agents can't actually hear

The sound report is a proxy. It reliably catches silence, clipping, late starts, cut-off tails, wrong pitch or direction, and muddy versus hissy balance, but whether a sound *feels* right is a human call. Hand the `.wav` to the user for the final listen.

## Browser

Playwright's bundled Chromium is used when installed (`npx playwright install chromium`). Otherwise it falls back to installed Edge or Chrome. WebGL runs on SwiftShader, so no GPU is needed; `--headed` uses a real window. SwiftShader can hide GPU-only rendering bugs (a black 3D view on real GPUs once slipped through this way), so check render-pipeline changes with `--headed` or the launcher on a real GPU too. SwiftShader also draws far geometry through near walls: rows of tiny dark or red dots along the horizon line on interior walls (#118). The game itself doesn't do this. Pass `--gpu` to render through the machine's GPU (ANGLE Metal on macOS) when judging interiors or making blind-review captures.

## Video of the AI playing

`npm run record -- freight` plays the freight loop in the real rendered game and saves `agent-captures/video/freight.webm` (gitignored). The page runs paused; the script advances the sim in 0.15 s slices through `runCommand` so every slice renders. Playback speed follows render speed, not wall-clock. Add a loop by writing an async function in `look/record.ts` and registering it in `LOOPS`. To show a clip in a PR, upload it with `node scripts/pr-media.mjs gist --dir <dir>`, which makes versions that play on phones.

### Nighttime curfew (#4)

Run `npm run test:scenarios -- curfew` and `npm run test:scenarios -- air-drops`.
In town, watch the wallet at 22:00 and 05:00. The blue gantry frames fade over
15 game minutes. Green and red still indicate bridge access. Curfew and the
HUD clock follow the shared Town Clock (which never stops); the Outskirts
only pause your personal day clock.

Manual freight and smuggling crates earn 40% extra at handoff or successful
landing, even if accepted earlier. Jobly shows the current rate. Taxi fares
keep their own pricing. Up to two extra cruisers join from clear police spawns.
During curfew an officer who sees you near a bridge checkpoint or in a search
zone has a 65% inspection chance. Outside curfew only search zones roll (35%).

### Manual freight (#27)

Open Jobly on the burner phone [P]. Use **Pin free truck** to locate the player's Bayline box truck. After pinning another destination, the Journal can restore the active freight stop. The harness accepts `menu freight:0` through `menu freight:5` in board order. `menu accept_freight` takes the basic supply run.

| Index | Load | Route | Max Clean Cash | Time / distance allowance | Prior deliveries |
|---|---|---|---:|---|---:|
| 0 | Supplies | East → Pier | $700 | 90s / 390m | 0 |
| 1 | Glass | Yard → East | $600 | 75s / 290m | 0 |
| 2 | Two steel pallets | Pier → Yard | $900 | 135s / 490m | 0 |
| 3 | Ice cream | Pier → East | $925 | 55s / 390m | 1 |
| 4 | Solvents | East → Yard | $825 | 75s / 290m | 2 |
| 5 | Bullion | Yard → Pier | $1,250 | 100s / 490m | 3 |

- A single supply pallet can be walked in at reduced integrity. Use a van or truck for special loads. Both steel pallets must arrive in one stopped box truck. Time starts at pickup for a single load and when the driver takes the loaded truck for steel. Mileage counts driving with the load.
- Payout uses the weakest pallet's integrity, with double loss for glass and a 25% floor. Apply a 10% reduction for excess mileage and another 10% for late delivery. Late ice cream loses 50% instead of 10%. The existing Well Rested pay bonus applies last. Solvents below 75% integrity add one Heat on delivery. Bullion adds one Heat at pickup.
- Confirm replacements on the same route within eight seconds. Reloading restarts a pending haul at pickup, without paying out. Completed runs persist.

**Balance target.** Aim for $6,000–$12,000 Clean before bills per 360 seconds of active City time. Eight to fifteen runs averaging $800 each reach this range. Loading, repositioning, bridge choice and crashes affect throughput. Time in the Outskirts pauses the day clock, so this is a tuning target, not an earnings cap.

The automated driver used the starter box truck for a continuous Pier → Yard → East → Pier circuit. It completed 17 jobs before the first rollover, earning $12,348 gross ($9,348 after starter rent). That is $348 above the target for a near-perfect circuit with no return trips empty. The first 12 deliveries earned $8,693 after tuning, down from $19,762 during development. This measures the three starter offers, not a guarantee for every route mix.

The short Yard → East run pays the same as one full $600 litter bag. A 100m standard daytime taxi fare pays $1,550. The chop shop pays Clean Cash by class and condition (about $480 for a clean Sedan, $760 for a Coupe) with a 90s cooldown. Even the riskiest freight load pays less than the $9,500 face value of one illicit tech crate. Longer routes, a second loading cycle, strict deadlines and police attention justify the higher quotes. Run `npm run test:scenarios -- freight` to check the economy and drive the free truck through a full two-pallet delivery.

### Casino vault and precinct evidence cage

Both are one robbery system: `sim/vaultHeist.ts` (rules and shared state), `sim/vaultRobbery.ts` (the local player, items, doors, saves), `render/vaultHeistFx.ts` (what is drawn and heard) and `data/vaultHeist.ts` (each building's guards' rounds, loot and hiding places; positions are Site nodes in `data/casino.ts` and `data/evidenceLockup.ts`).

- Who has the key, the alarm box, the chained way in, the guards' rounds and the bags' shelves change on every visit, and overnight if nobody touched the place. In the browser `__sim.vaults.all[0].state.plan` (0 casino, 1 precinct) shows the current ones; `keeper: null` means the key guard is off duty.
- The bar door is always locked. Quiet: lift its key off the key guard's belt (no mask needed), cut the alarm, unlock it. Without the key, fix a Thermal Vault Drill to it (75 s) and restart it when it jams.
- The casino also has an outer vault door, `state.outer`: open from 8 AM to 10 PM (`?hour=12`), shut at night. An alarm, or a call to the police from within 45 m, slams it. Then it has to be drilled (50 s), and a drilled lock never shuts again. The precinct's cage has no outer door.
- Caught behind it: hold [E] at the red emergency release, and 20 s later the door opens a gap. Officers who reach the door open it 45 s after the slam, throw in a flashbang and arrest whoever is inside. A friend can drill it from outside.
- The alarm box, here and at the Gem Exchange, is worked by hand (`sim/wirePanel.ts`): [E] opens it, the mouse moves along the feet of the five wires, a click cuts. Only the telephone's wire stops the alarm; each wrong one takes 6 s off the warning, or starts it. An agent's observation lists where each wire ends as `alarmBox`. Without cutters (vaults only) hold the click for 2.6 s.
- Bags are paid at your Hideout as Dirty Cash. Each pays 20% more if it is cashed in before any alarm has rung on that visit.
- Scenarios: `npm run test:scenarios -- "vault heist"`.

### Street orders (#3)

The first text comes 45 seconds in, or 45 seconds after Sal's first-job texts (#563) end or are skipped. Later ones come 3 to 4 minutes after the last, or 75 seconds after you accept one. At most two are open, and none come while you have Heat. `menu text:accept` or `menu text:decline` answers the oldest one waiting. Follow `goto waypoint` to the supplier's dead-drop, `press interact`, then `goto waypoint` and `press interact` again at the customer. On foot, by car or out of a parked car's trunk all work. The autopilot can cut corners off bridges and buildings; sidestep and try again.

**Balance.** An order pays $500 plus $6 a metre from supplier to customer, more for radios and IDs: about $800 to $1,650 Clean, +40% during curfew. Running four on foot made about $1,240 a minute. Driving takes about 20 seconds an order, so the 75 second gap between texts is the cap: about $1,040 a minute, the low end of freight's $1,000 to $2,000. Late, lost or cancelled after pickup costs 20% of the pay.

### Laptop orders (#310)

Use `observe` to locate `laptop.placed`. Walk within 2.5 m inside your own hideout. `press interact` to open the laptop, then use `screen order jammer`, `screen order printer_small` or `screen order tool_locker`. Orders charge once and arrive after 15 simulation seconds. Follow the GPS to Chrome Alley, press [E] to collect, then [E] at home to unpack. Use a van or box truck for bulky orders and return in that vehicle. On foot, unpack inside your home. Check `order` in the observation for time left, carrier and cargo.
### Dockside fishing (#394, #556)

Order the rod on the laptop with `screen order rod`: $600 Clean Cash and a free belt slot. On foot, select an empty hand with `press slot_2` or `press slot_3` and follow a Fishing diamond on the GPS.

1. **Cast:** face the water. `press interact` casts 6 m; `hold --interact for=1` casts further, up to 22 m.
2. **Wait** until `player.fishing.biting` is true, then `press interact` within 1.3 s. Pressing during a nibble spooks the fish.
3. **Fight:** `player.fishing` shows `move`, `side`, `tension`, `drag` and `lineOut`. `hold --interact` reels, `throttle=1` / `throttle=-1` tightens or loosens the drag, `--turn` swings the rod, and `strafe` walks the dock. Answers: let a `run` go, swing against a `turn` (away from `side`), walk towards the `side` of a `wrap`, tighten up on a `dive`, stop reeling on a `headShake`.
4. **Keep it:** `press interact`. Catches with their weights are in `player.fish`.

With no line out, `press drop` at a fishing spot sells the catch for Clean Cash. Both bait shops buy it too: `cheat station=bait_shop` opens the counter, then `screen sell bass`, `screen sell` for all of it, or `screen buy` for the rod. For setup, `cheat fish=bass:42` puts a 42 lb bass on the line already in the water (`mullet`, `catfish`, `bass`, `butterfly`). `npm run record -- fishing` films three catches; `fishing-side` and `fishing-low` film one each from other angles.
