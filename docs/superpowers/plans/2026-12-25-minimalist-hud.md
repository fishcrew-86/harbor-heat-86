# Minimalist Static HUD Implementation Plan

> **For agentic workers:** Execute task-by-task inline on branch `feat/648-minimalist-hud`. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the heavy boxed static perimeter HUD with Option A (clean translucent minimalist scrims, `720p` scaling, auto-hiding, and `#648` static HUD bug fixes) while keeping `[P]` Burner Phone and `[E]` Item Screens unchanged.

**Architecture:** Extract pure visibility and formatting decisions into `src/game/render/hudMinimal.ts` covered by auto-discovered scenarios in `src/game/harness/minimalHudScenarios.ts`. Restyle static HUD elements in `hud.ts`, `gpsMinimap.ts`, `feedbackFx.ts`, `radioDisplay.ts`, and `edgeArrow.ts`, and pass hideout/map state from `index.ts`.

**Tech Stack:** TypeScript, DOM/CSS, Three.js overlay, `tsx` scenario harness, Playwright D3D11 captures.

**Spec:** `docs/superpowers/specs/2026-12-25-minimalist-hud-design.md`

## Global Constraints
- Touch only static HUD files (`hud.ts`, `hudMinimal.ts`, `gpsMinimap.ts`, `feedbackFx.ts`, `radioDisplay.ts`, `edgeArrow.ts`, `index.ts`, `minimalHudScenarios.ts`). Do not touch `burnerPhone.*` or `itemScreens.*`.
- Preserve all `.sr-*` hooks expected by `look.ts` and `feedbackFx.ts`.
- Keep ADR-011 (top compass + corner minimap) and ADR-026 (1986 hardware item screens).
- Draft PR referencing `Part of #648` (not `Closes #648`); no local paths or committed captures.

## Review Focus
1. Driving + cash payout never dims HUD to `0.35` and never unhides `HANDS` (`.sr-drive-hide`).
2. Hiding the minimap inside hideout interiors leaves it visible when `fleet_screen` is open.
3. On-foot health bar hides at `100% HP` when `heat === 0 && !masked`, and shows when damaged, wanted, or masked.
4. Wallet never shows both `RENT PAUSED` and `RENT $X/DAY` at once.
5. Open modals (`phone`, `screen`, `map`, `help`) suppress `.sr-prompt` and `.sr-edge`; `edgeArrowScenarios.ts` stays green with `ARROW_HALF = { x: 24, y: 24 }`.

---

### Task 1: Pure Minimalist HUD Helpers & Unit Scenarios (TDD)
**Files:**
- Create: `src/game/harness/minimalHudScenarios.ts`
- Create: `src/game/render/hudMinimal.ts`

- [ ] Write failing `minimalHudScenarios.ts` testing `IDLE_OBJ_HIDE_SEC`, `shouldShowIdleObjective`, `shouldShowOnFootHealth`, `shouldShowCornerMinimap`, `formatBannerHeadline`, `formatMinimalPrompt`, `formatRentFooter`, and `formatSlotLabel` across all 5 Review Focus cases.
- [ ] Run `npm run test:scenarios -- minimal-hud` and confirm it fails before `hudMinimal.ts` exists.
- [ ] Implement `src/game/render/hudMinimal.ts`.
- [ ] Run `npm run test:scenarios -- minimal-hud` and confirm PASS.

### Task 2: Static HUD Restyle & Bug Fixes
**Files:**
- Modify: `src/game/render/feedbackFx.ts`
- Modify: `src/game/render/edgeArrow.ts`
- Modify: `src/game/render/gpsMinimap.ts`
- Modify: `src/game/render/radioDisplay.ts`
- Modify: `src/game/render/hud.ts`
- Modify: `src/game/index.ts`

- [ ] Remove `body.hh-moment` `opacity: 0.35` dimming rule in `feedbackFx.ts`.
- [ ] Set `ARROW_HALF = { x: 24, y: 24 }` in `edgeArrow.ts`.
- [ ] Shrink and refine corner `.sr-gps` styling in `gpsMinimap.ts` (constructor and `draw()` non-`vans` branch).
- [ ] Restyle `radioDisplay.ts` pill to minimalist translucent glass.
- [ ] Update `hud.ts` markup and CSS to minimalist translucent design, preserving `.sr-*` hooks, modal hardware styles, `setMapOpen(open)`, Placement Mode slot swap, modal prompt/edge suppression, chevron-only clamped Edge Arrow, and single-line plane/hands/wallet/objective/compass layouts with responsive `720p` scaling.
- [ ] Wire `shouldShowCornerMinimap` and `hud.setMapOpen(gps.open)` in `index.ts`.

### Task 3: Gates, Matched After Captures, Blind A/B & Draft PR
- [ ] Run `npm run typecheck`, `npm run verify:spatial`, `npm run build`, and `npm run test:scenarios`.
- [ ] Capture matched After screenshots (`1280×720` & `1920×1080`) and verify reduced `hudUnionPct` and zero regressions.
- [ ] Run randomized Rule 7 blind A/B review (`≥90%` confidence, zero regressions; iterate up to 5 rounds if needed).
- [ ] Commit, push branch, upload media via `node scripts/pr-media.mjs gist`, and open draft PR (`Part of #648`).
