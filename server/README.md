# Harbor Heat '86: crew server

One address that serves the game and the town your crew shares (ADR-013, #25).

## Run it

```bash
npm run crew
```

It builds the game, starts the server and prints a crew code with an invite link. Open the link yourself, then send friends the same kind of link with an address they can reach. Whoever has the code can join, so only share it with the crew.

| Setting | What it does |
|---|---|
| `CREW_CODE=FISH-86` | Your own code: 4 to 12 letters, digits or dashes. Otherwise one is made up on the first run and kept in `data/crew-code.txt`. |
| `PORT=4187` | Another port than 4186. |
| `DATA_DIR=...` | Where the town is saved. Normally `data/`, which git ignores. |
| `npm run crew -- --lan` | Also lets in computers on your own network. Without it, only this computer can connect. |

**Friends elsewhere** need a tunnel to your computer, for example Cloudflare's: `cloudflared tunnel --url http://localhost:4186`. Send them the address it prints, with `/#code=YOUR-CODE` behind it.

**Keep the same address.** A browser remembers who you are and your save per address. The free tunnel above gets a new address every time, so everyone would start over in a new bay. For real play, use a tunnel with a fixed address until saves live on the server.

**Try it alone:** open the link, then open `http://localhost:4186/?bay=2` in a second tab. `?bay=` only makes the tab a different player here; the server picks the bay.

## What friends share so far

- Shared: seeing each other walk, drive and ride along, the car a friend got out of (only its owner can use it), names and pins on the map, bays, doors, windows anyone shoots out or drives through (broken for everybody until the last player leaves), locked bridges, which heist spots and Quick Stop tills are being robbed or have just been, gunshots (seen and heard, they hurt nobody in your game), and loot on the ground: money, stolen goods, guns and bags anyone drops. Dropped loot stays in town when its owner leaves or the server restarts. The time of day is the server's: it runs on while nobody plays, and stops only while someone alone in town has the menu open. Bought homes are kept too: nobody else can buy yours while you are away.
- Not yet: what's in a car's trunk, job cargo, police, pedestrians, shops and saves. Each player's game still has its own.

## How it fits together

- `index.ts`: the program. Serves `dist/`, and connects sockets to the host.
- `webSocket.ts`: the bit of the WebSocket protocol we need, so there is nothing to install.
- `crewHost.ts`: the door. Checks the code, recognises returning browsers, keeps one connection per player.
- `crewRoom.ts`: the town. Bays, who is online, and what everybody gets told.
- `townLoot.ts`: what lies on the ground, and who gets it.
- `validators.ts`, `types.ts`: every message, and the checks each one has to pass.
- `diskStore.ts`: saves the town as one JSON file.

In the game, `src/game/net/crewLink.ts` is the other end of the line. `coopScenarios.ts` and `crewServerScenarios.ts` play whole games through it.
