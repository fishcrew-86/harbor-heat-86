# Harbor Heat '86 — Sound Garden (Shared SFX Library)

The shared **Sound Garden** is a read-only web app and HTTP API serving the crew's indexed SFX library (**5,400+ sounds** across 11 Harbor Heat categories).

- **Live URL:** `https://sound.dudeltron14.win`
- **AI Manifest:** `https://sound.dudeltron14.win/llms.txt`

> **Note:** The server is hosted via a crew member's Cloudflare Tunnel in **read-only mode** and may occasionally be offline. Do not commit raw third-party SFX packs or local machine paths to this repo.

---

## 1. Web UI (For Humans)

Open `https://sound.dudeltron14.win` in a browser to browse, audition, layer, and export sounds:

- **Garden:** Interactive procedural canvas tree of the 11 category buckets. Click a bucket to expand pack clusters, click again to browse sounds (pan/zoom supported). Also includes **Tag Canopy**, **Plain List**, and **Surprise Me**.
- **Library:** Fast search and filtering by bucket and audio format (`WAV`, `OGG`, `MP3`, `FLAC`).
- **Potions:** 5 real-time Web Audio effects (`Tape Pitch`, `Harbor Reverb`, `Grit Drive`, `Muffle Filter`, `Alley Echo`) plus saved presets. Drag a potion flask onto any Forge clip for per-clip effect stacks.
- **Forge:** 6-lane interactive timeline with ruler/range selection, `AUTO SNAP`, edge trimming, `Shift`+edge tape-stretch, fade handles, automatic same-lane crossfades, Knife slicing (`S`), Reverse (`R`), Undo/Redo (`Ctrl+Z`/`Ctrl+Y`), Render in place, **5 Variations**, and a **Robot Voice** synthesizer.
- **Exports:** Clicking **Save WAV** (dock, Forge, or Robot Voice) renders in the browser and downloads straight to your own machine — nothing is written to the host server.

---

## 2. Read-Only HTTP API (For AI Agents & Scripts)

The web UI is client-side JavaScript/Canvas, so AI agents should query the read-only HTTP endpoints directly instead of scraping `/`.

| Endpoint | Purpose |
|---|---|
| `GET /llms.txt` | Compact plain-text guide with total count, endpoint syntax, and all bucket IDs. |
| `GET /api/buckets` | JSON summary of all category buckets (`id`, `label`, `count`), `total`, and `readOnly`. |
| `GET /api/search?q=<terms>&bucket=<id>&ext=<fmt>&limit=<1..100>&offset=<0..>` | Case-insensitive keyword search across filename, pack, bucket, and tags. All whitespace-separated terms must match; filename hits rank first. Default `limit=25` (max `100`). Returns `audioUrl` and `peaksUrl` for each match. |
| `GET /api/audio/<id>` | Stream or download the audio file (supports HTTP `Range` / `206 Partial Content`). |
| `GET /api/peaks/<id>` | 300-bin waveform peak summary and duration for WAV files. |
| `GET /api/catalog` | Full catalog JSON (gzip-compressed when `Accept-Encoding: gzip` is sent). Large (~2.35 MB uncompressed) — prefer `/api/search` for agents. |

All `POST` routes are disabled in read-only mode and return `403 Forbidden`.

### Example Queries

```text
GET https://sound.dudeltron14.win/llms.txt
GET https://sound.dudeltron14.win/api/buckets
GET https://sound.dudeltron14.win/api/search?q=boat+horn&limit=10
GET https://sound.dudeltron14.win/api/search?q=gunshot&bucket=03_weapons_combat_explosions&ext=wav&limit=20
GET https://sound.dudeltron14.win/api/audio/<id>
```

---

## 3. Category Buckets

| Bucket ID | Label |
|---|---|
| `01_vehicles_engines_traffic` | Vehicles & Traffic |
| `02_aircraft_boats_harbor` | Aircraft & Boats |
| `03_weapons_combat_explosions` | Weapons & Combat |
| `04_heist_doors_locks_security` | Heist & Security |
| `05_footsteps_movement_cloth` | Footsteps & Cloth |
| `06_fishing_water_aquaculture` | Fishing & Water |
| `07_economy_cash_items_shop` | Economy & Items |
| `08_lab_chemistry_industrial` | Lab & Industrial |
| `09_ambience_city_weather_night` | City & Weather |
| `10_civilians_animals_voice` | Voice & Animals |
| `11_ui_phone_retro80s_stingers` | UI, Phone & 80s |

---

## 4. Using Sounds in Harbor Heat '86

1. Find candidate sounds via the UI or `GET /api/search`.
2. Download or trim/layer the WAV you need locally.
3. **Public repo & licensing:** Sound Garden mixes crew-made recordings with third-party SFX packs. Do not commit raw third-party packs into this repo, and verify each sound's license allows redistribution in a public repo before committing or shipping outside crew builds.
4. For any in-game audio addition or change, follow `AGENTS.md` Rules 7 & 8: inspect with `npm run look -- sound <file>`, attach a playable preview to the PR, and have a human listen.
