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

## Host it on a Raspberry Pi

The Pi runs a **published release**, not `main`. Publishing a release with a tag like `v0.1.0` makes GitHub build the image (`.github/workflows/release-image.yml`), once the server's host approves it. Drafts, pre-releases and other tags are ignored. The Pi changes version only when you update it. How to publish and update: [`docs/RELEASING.md`](../docs/RELEASING.md).

You need Docker on a 64-bit system and a Cloudflare Tunnel with a fixed address.

1. Put `docker-compose.yml` from this repo in a folder of its own, such as `~/harbor-heat-86`. Beside it, make a `.env` file with your code and the release to run:

   ```
   CREW_CODE=FISH-86
   GAME_VERSION=v0.1.0
   ```

2. In that folder, run `docker compose up -d`. `docker compose logs` shows the crew code.
3. Give the tunnel a public hostname that points to `http://localhost:4186`. This works when `cloudflared` runs directly on the Pi. A proxy in between, such as nginx, has to pass on WebSockets and the original `Host` header, or nobody can join.

- **First release only:** GitHub may keep the new image private. An organization owner can make it public in the package's settings. Until then the Pi can't download it without signing in.
- **An update restarts the server.** The town is kept and games rejoin by themselves, but update when nobody is in the middle of a heist.
- **Open tabs are told.** A tab from before the update shows a message, and its Esc menu gets an "Update the game" button. It never reloads by itself.
- **Optional: update by itself.** Leave `GAME_VERSION` out of `.env` and add the line below with `crontab -e`. Your approval of a release then also restarts your Pi's server.

  ```cron
  */5 * * * * cd "$HOME/harbor-heat-86" && docker compose pull -q && docker compose up -d
  ```

- **Try the image without a release:** `docker build -t harbor-heat-86 . && docker run --rm -p 4186:4186 harbor-heat-86`.

## When all 8 garages are taken

Every browser that joins gets a garage and keeps it, also while it's away. A second device, a private window or cleared browser data counts as a new browser, so a town can fill up. See who has which:

```bash
docker exec harbor-heat-86 node server/index.mjs garages         # on the Pi
npm run crew:garages                                             # with npm run crew
```

To free number 3, add `free 3` (with npm: `npm run crew:garages -- free 3`). The server can keep running. It won't free the garage of someone who is playing.

**The owner's progress goes with it.** It is saved in their browser under their garage's number, so if they come back and get another number, they start over. Their home becomes free too. Only free garages nobody uses.

## What friends share so far

- Shared: seeing each other walk, drive and ride along, the car a friend got out of (only its owner can use it), names and pins on the map, bays, doors, windows anyone shoots out or drives through (broken for everybody until the last player leaves), street lamps, benches and bins knocked over, locked bridges, which heist spots and Quick Stop tills are being robbed or have just been, gunshots (seen and heard, they hurt nobody in your game), and loot on the ground: money, stolen goods, guns and bags anyone drops. Dropped loot stays in town when its owner leaves or the server restarts. The time of day is the server's: it runs on while nobody plays, and stops only while someone alone in town has the menu open. Bought homes are kept too: nobody else can buy yours while you are away.
- Not yet: what's in a car's trunk, job cargo, police, pedestrians, shops and saves. Each player's game still has its own.

## How it fits together

- `index.ts`: the program. Serves `dist/`, and connects sockets to the host.
- `webSocket.ts`: the bit of the WebSocket protocol we need, so there is nothing to install.
- `crewHost.ts`: the door. Checks the code, recognises returning browsers, keeps one connection per player.
- `crewRoom.ts`: the town. Bays, who is online, and what everybody gets told.
- `townLoot.ts`: what lies on the ground, and who gets it.
- `validators.ts`, `types.ts`: every message, and the checks each one has to pass.
- `diskStore.ts`: saves the town as one JSON file.
- `garages.ts`: the command that lists the garages and frees one.

In the game, `src/game/net/crewLink.ts` is the other end of the line. `coopScenarios.ts` and `crewServerScenarios.ts` play whole games through it.
