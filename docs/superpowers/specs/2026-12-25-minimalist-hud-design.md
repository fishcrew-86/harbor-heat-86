# Minimalist Static HUD Design

- **Date:** 2026-12-25
- **Status:** Approved
- **Issue:** Part of #648

## Intent & Why

A strictly blind review across `1280×720` and `1920×1080` found that the stylized boxed perimeter HUD covers **17.84%** of `720p` on a fresh boot (`25.70%` worst-case at Heat 3 night curfew — 2.1× the `1080p` ratio), repeats waypoint distances 3–4×, hides/dims critical info to `opacity: 0.35` during wallet payouts, leaks world prompts under open modals, and keeps unused idle/health/minimap chrome on screen. The user chose to **minimalize the static perimeter HUD** while **keeping and expanding item-specific 1986 hardware GUIs** (`[P]` Burner Phone and `[E]` Item Screens).

## Goals, Non-Goals & Anti-Goals

### Goals
- Replace thick boxed retro slabs on the static HUD with **slim translucent dark-glass scrims**, `1 px` hairlines, tabular sans typography, and meaningful color coding (mint = Clean/Safe, amber = Dirty/Active, coral-red = Heat/Alerts/Debt).
- Cut `1280×720` static HUD coverage significantly (`~17.84%` boot → `≤10%`, `~25.70%` worst-case → `≤17%`) via DPI scaling below `900p` and context-driven auto-hiding.
- Fix static HUD bugs found in `#648`: `opacity: 0.35` dimming during payouts, `HANDS` ghosting while driving, duplicate distance indicators, dim LED clock, `C`/`D` cryptic labels, `RENT PAUSED` + `$X/DAY` contradiction, `Hidden · Hold [X]` mask slot confusion, `ALT/M/0` wrap on plane, placement bar covering the green ghost mesh, duplicate `$` on printer prompt, missing fishing reel/cancel cue, and prompts/arrows leaking behind open modals.

### Non-Goals
- Do **not** alter `[P]` Burner Phone (`burnerPhone.ts`/`.css`) or `[E]` Item Screens (`itemScreens.ts`/`.css`) — they retain their diegetic 1980s hardware look.
- Do **not** redesign the `[M]` Full Map overlay contents or `[H]` Field Manual content (tracked separately under `#648`).
- Do **not** change gameplay simulation, economy, law, or map data.

### Anti-Goals
- Removing the Top Compass Bar or Corner GPS Minimap (ADR-011 keeps both, minimized).
- Breaking `feedbackFx.ts` payout bill animations or existing `.sr-*` DOM hooks used by `look.ts` and open PRs.

## Constraints
- Preserve all existing HUD selectors (`.sr-compass`, `.sr-top-left`, `.sr-top-right`, `.sr-bottom-left`, `.sr-bottom-right`, `.sr-prompt`, `.sr-printer-card`, `.sr-edge`, `.sr-gps`, `.sr-panel`, `.sr-lcd-row`, `.sr-cash-clean`, `.sr-cash-dirty`, `.sr-safe-clean`, `.sr-safe-dirty`, `.sr-fund-safe`, `.sr-keyhints`, `.sr-help`).
- Keep ADR-011 (compass + corner GPS minimap) and ADR-026 (hardware item screens).
- Pass all 4 gates (`typecheck`, `verify:spatial`, `build`, `test:scenarios`) and Rule 7 blind A/B review (≥90% confidence, day & night, zero regressions).

## Approaches Considered
- **Option A — Clean Translucent Minimalist + Auto-Hide (Picked):** Slim dark-glass scrims with crisp tabular typography, responsive scaling below `900p`, smart auto-hiding, and existing `.sr-*` hooks preserved. Best readability over bright 1980s facades and night skies with lowest merge-conflict risk.
- **Option B — Ultra-Minimal Floating Borderless (rejected):** Hard to read over Harbor City's pastel facades/sky, drops the ADR-011 compass bar, and causes deeper conflicts with in-flight PRs touching `hud.ts`.
- **Option C — Option A + Classic Toggle (rejected):** Carries temporary duplicate CSS we don't need; Rule 7 blind A/B review compares before/after directly.

## Decided Design
- **Files touched:** `src/game/render/hud.ts`, `src/game/render/hudMinimal.ts` (pure helpers), `src/game/render/gpsMinimap.ts`, `src/game/render/feedbackFx.ts`, `src/game/render/radioDisplay.ts`, `src/game/render/edgeArrow.ts`, `src/game/index.ts`, plus `src/game/harness/minimalHudScenarios.ts`.
- **Compass:** Slim centered pill (`~360×32 px` at `720p`); Heat pips hidden at Heat 0; bridge lockdown banner reads `2 BRIDGES CLOSED · USE GREEN GANTRY`.
- **Objective & Event Feed:** Idle `NO ACTIVE JOB` collapses after 8 s on first session (immediately for returning players); active card is a compact 2-line strip holding the only waypoint distance; Event Feed capped to 2 compact lines (`5 s` TTL, suppressing `"Placed ..."` lines while an item screen is open).
- **Wallet & Clock:** Plain crisp tabular `MON · 14:28` + `CLEAN` / `DIRTY` (never `C`/`D`); never shows both `RENT PAUSED` and `RENT $X/DAY`; `body.hh-moment` `0.35` dim removed while flying bills & wallet glow stay.
- **Hands & Mask:** Single `nowrap` row with dedicated `[X] MASK` chip and `Concealed` label for unmasked guns; hidden in vehicles and Placement Mode.
- **Telemetry & Health:** Drops `INTERIOR`/`ON FOOT`; hides on-foot health bar at `100% HP` when `heat === 0 && !masked`; single-line plane readout `ALT 42m · PWR 100% · CARGO 0/4`.
- **Prompt, Key Hints & Placement Mode:** Prompts & Edge Arrow hidden behind open modals (`phone`, `screen`, `map`, `help`); Placement Mode replaces bottom `key_hints` slot below the ghost mesh with distinct `[` `]` keycaps; printer prompt omits duplicate `$` when Printer Card is visible; fishing prompt adds `[E] Reel · Move Cancel`.
- **Minimap & Edge Arrow:** Corner minimap slimmed (`clamp(112px, 14vw, 196px)`, `bottom: 92px`) and auto-hidden inside hideout interiors (except when `fleet_screen` is open) and during Placement Mode; Edge Arrow is chevron-only when clamped off-screen (`ARROW_HALF = { x: 24, y: 24 }`).

## Left to the Builder
Exact padding/font pixel values, scrim blur opacity tuning, and scenario fixture details, verified visually via matched D3D11 captures and blind A/B review.
