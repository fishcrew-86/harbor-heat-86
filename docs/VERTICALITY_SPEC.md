# Harbor City 4-Tier Verticality & Building Scale Spec

Companion architecture spec to **ADR-023** (`docs/DESIGN_DECISIONS.md`), **ADR-020** (Big-Score Interior Layout Template), and `docs/MAP_SPEC.md`.

---

## 1. Building Scale & Grand Heist Footprints

Harbor City's landmark heist buildings and industrial warehouses must read as monumental, multi-room structures — never small shops wearing a bigger sign.

- **Grand Heist Footprint Rule (50%–75% of a City Block):**
  - Every **Big Score** and major heist warehouse (Casino-Hotel, Art Gallery, Armored-Car Depot, Harbor Credit Bank, Jewelry Exchange, Evidence Lockup) is sized to occupy **50%–75% of its city block** (roughly **45–68 m × 34–50 m** on Harbor City's 80–100 m blocks).
  - The remaining **25%–50% of the block** is reserved for flanking service alleys, loading/getaway van bays, exterior fire escapes, service ramps, and street cover — preserving ADR-020's four-entry requirement (front, side, rear, and roof).
- **Industrial Warehouses:**
  - Freight hubs, smuggling hangars, and armored depots use tall, high-bay warehouse proportions (clear interior height ≥ 9–12 m with steel roof trusses, overhead catwalks, and full truck drive-in bays).

---

## 2. The 4-Tier Verticality Ladder (`F1 → F2 → F3/Roof → F4/Roof`)

Every enterable building in Harbor City belongs to one of **four Verticality Tiers**, defining how many playable elevations it spans and how players move between them:

| Verticality Tier | Playable Levels | Typical Buildings | Vertical Connections |
| :--- | :--- | :--- | :--- |
| **Tier 1** | **F1 + Roof** | Quick Stops, small shops, garage Hideouts, diners, liquor stores | Street-level interior (`F1`) + walkable roof via exterior ladder, service stair, or adjacent ramp. |
| **Tier 2** | **F1 → F2 + Roof** | Mid-size interiors, industrial warehouses, motel annexes, starter apartments, Precinct / City Hall | Interior staircase + `F2` mezzanine/catwalk/balcony + roof access hatch or stair. |
| **Tier 3** | **F1 → F2 → F3 / Roof** | Large Big Scores (Harbor Credit Bank, Armored Depot, Evidence Lockup) | Interior stairs across `F1–F3` + **OTIS** passenger/service elevator + roof hatch/helipad + elevated skybridge or roof-jump links to neighbouring decks. |
| **Tier 4** | **F1 → F2 → F3 → F4 / Roof** *(+ Skyscraper `F10` Express)* | Mega Big Scores (Pierlight Casino-Hotel, Art Gallery) & Downtown Skyscrapers | Grand staircases + **OTIS** elevators (including **F1 → F10 Express Shaft** on skyscrapers) + elevated skybridges between adjacent towers + rooftop helipads & sky-ramps. |

### Level Naming Convention
- **F1** — Ground / Street level (`baseY = 0` relative to building entry)
- **F2** — First upper level / mezzanine / catwalk (`+3.6 m` to `+4.5 m`)
- **F3 / Roof** — Second upper level (executive/security/gallery wing) or Tier 3 walkable roof (`+7.2 m` to `+9.0 m`)
- **F4 / Roof** — Third upper level (VIP suite/high-roller floor) or Tier 4 mega-building roof (`+10.8 m` to `+13.5 m`)
- **F10 / Penthouse & Rooftop** — Skyscraper top floor (`+32 m` to `+42 m`) with floor-to-ceiling panoramic glass overlooking Harbor City, plus roof/helipad access above it.

---

## 3. Skyscraper Playable Interiors (`F1`, `F10`, `Rooftop`)

Tall downtown skyscrapers (38–46 m+, e.g. Harbor Credit Tower, Neon Systems Spire, Chrome Auto Tower) are upgraded from solid filler boxes into playable vertical landmarks:

- **3 Playable Stops per Skyscraper:**
  1. **F1 Ground Lobby:** Grand street-level atrium with reception desk, security turnstiles, directory board, and an **OTIS** elevator bank.
  2. **F10 Panoramic Penthouse / Top Floor:** Full interior with **floor-to-ceiling panoramic windows** looking out across Harbor City's skyline, bridges, harbor, and islands.
  3. **Rooftop / Helipad:** Walkable roof deck above F10 with perimeter parapet, helipad markings, scouting sightlines, and (where authored) rooftop sky-ramps or skybridge links.
- **Express Shaft:** Floors `F2–F9` are skipped by the **OTIS Express Shaft** to keep frame rates fast and interior budgets focused on high-impact spaces.
- **Skyscraper Role Mix (Exclusivity Rule):**
  - **Only 1–2 buyable Penthouse Hideouts** are available across the entire city (high-tier prestige Hideouts with panoramic views and private rooftop helipad access).
  - Remaining skyscrapers serve as **High-Stakes Penthouse Heist Targets** (executive vaults, rare art/collectibles, VIP lounges) or **Public Overlooks, Helipads & Rooftop Sky-Ramps**.

---

## 4. Elevators (OTIS Flavor & Mechanics)

Every elevator in Harbor City uses classic 1980s **OTIS** hardware as subtle architectural flavor — brushed brass/dark-steel bi-parting doors, a small engraved `OTIS` nameplate on the transom/panel, a lit floor-indicator strip (`F1 · F2 · F3 · F4` or `F1 · F10 · ROOF`), and a soft arrival chime. Keep the branding understated and authentic.

### Transit Mechanics
1. Player walks into the cab (or presses `[E]` at the call button to open the doors) and picks a destination floor on the call panel.
2. Doors animate shut → **~1.5 s transit beat** with floor counter advancing and a soft arrival chime → player (and any carried loot/bulk bags) transitions cleanly to the matching cab on the destination floor → doors slide open.
3. Each elevator stop is authored as a named **Site Node** (e.g. `elevator_f1`, `elevator_f10`, `elevator_roof`) so placements, pathfinding, and spatial validation verify every floor cleanly.

### Heat & Heist Rules
- **Heat 0–2 (Normal / Low Heat):** Elevators operate freely on all unlocked floors, including while carrying loot crates and bulk duffel bags.
- **Heat 3+ (Police Lockdown / Loud Heist):** Elevators enter **safety lockdown** (`ELEVATOR LOCKDOWN — USE STAIRS`), forcing crews onto interior stairwells, exterior fire escapes, roof hatches, skybridges, or rooftop extraction when the city goes hot. Skyscrapers have no stairs: their elevators only refuse trips up (`ELEVATOR LOCKDOWN — DOWN ONLY`).
