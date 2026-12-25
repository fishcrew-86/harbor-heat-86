# GPU Performance, Quality Presets, Anti-Aliasing & Sky IBL Design (PR 1)

- **Date:** 2026-12-21
- **Status:** Approved
- **Approach:** C (two-PR sequence; this spec covers **PR 1**)
  - **PR 1:** GPU performance overhaul, `Low / Medium / High` graphics presets, real anti-aliasing, and procedural sky environment reflections (`scene.environment`).
  - **PR 2 (follow-up):** Cheap-to-render 1980s visual pass (vertex ambient occlusion, subtle procedural surface/roughness textures, stronger matte-vs-gloss material contrast, color grading polish).

## Why

Harbor Heat '86 runs poorly on devices without a dedicated GPU while rendering flat-shaded primitives without anti-aliasing or environment reflections. Profiling the renderer revealed high per-pixel GPU cost with low visual payoff:

1. `interiorLightPool.ts` evaluated 32 real-time PBR `PointLight`s within a 150 m radius on every lit pixel, even when outdoors or when slots were dark.
2. `hangarDressing.ts` placed unpooled `SpotLight`s directly into the scene, plus 2 FX `PointLight`s (`gunFx`, `feedbackFx`).
3. `EffectComposer` ran full-resolution `HalfFloatType` passes (up to 2× DPR) including `AtmospherePass`, 5-mip `UnrealBloomPass`, `GradeShader`, and `OutputPass`.
4. `WebGLRenderer`'s `antialias: true` had no effect when rendering through `EffectComposer` (`samples: 0` and no FXAA pass).
5. `scene.environment` was never set, leaving metals, glass, and cars with nothing to reflect.
6. The procedural sky evaluated 10 FBM noise octaves per sky pixel every frame.
7. `preserveDrawingBuffer: true` was always enabled even outside automated captures.

## Approaches Considered

1. **Approach A — GPU pipeline fix + `Low / Medium / High` presets (1 PR):** Solves the iGPU bottleneck, adds real AA and procedural sky IBL, and gives players auto-detected live-switchable presets without touching geometry/textures.
2. **Approach B — Single optimized pipeline (no presets):** Simpler, zero UI, but forces a compromise between weak iGPUs and dedicated GPUs.
3. **Approach C — Approach A first (PR 1), then a cheap-to-render 1980s visual pass (PR 2):** Chosen so PR 1 stays focused on one clear feature (renderer perf + presets + AA + IBL) and PR 2 can build directly on the new IBL/AA foundation.

## PR 1 Universal Fixes (All Presets)

- Pool both interior `PointLight`s and hangar `SpotLight`s in `interiorLightPool.ts`; shrink activation range from `150 m` → `55 m` (`15 m` smooth fade) and support dynamic budget updates.
- Add one lightweight startup-baked procedural sky `PMREMGenerator` environment map (`scene.environment`), with `scene.environmentIntensity` driven by the day/night cycle.
- Restore real anti-aliasing: direct framebuffer hardware MSAA on `Low`, `FXAAShader` after `OutputPass` on `Medium` and `High`.
- Cut sky cloud noise from 10 FBM octaves to 5 (2 on `Low`), and shrink sky dome radius from `620 m` to `280 m` so it stays inside `Low`'s draw distance.
- Share one vertex-colored additive neon-sign halo material across all neon signs so halos batch into a single draw call per cell.
- Disable WebGL default-framebuffer MSAA (`antialias: false`) so `Low` direct rendering runs a true 1× sample pass (avoiding the +10–43% SwiftShader MSAA slowdown); `Medium` and `High` use `FXAAShader` after `OutputPass`.
- Cap `UnrealBloomPass` resolution (0.5× on `Medium`, 0.75× on `High`).
- Set `preserveDrawingBuffer: false` in normal play (keep `true` only when `?paused=1` or `navigator.webdriver`).
- Optimize city batching & geometry: widen static batching and street-dressing cells from `80 m`/map-wide to `240 m`, batch order-independent additive halos and untextured `MeshBasicMaterial` solids, stop flat ground/sidewalk/kerb/lot/litter chunks from casting shadows, and simplify flat uniform `10×10` terrain blocks into single quads inside frustum-cullable `30×30` chunks.

## Graphics Quality Presets

| Setting | Low (weak iGPU) | Medium (modern iGPU) | High (dedicated GPU) |
|---|---|---|---|
| Max DPR | `1.0` | `1.25` | `2.0` |
| Render Path | Direct framebuffer (`antialias: false`, `FogExp2` + ACES, 0 post passes) | `AtmospherePass` + 0.5× Bloom + `OutputPass` + FXAA | `AtmospherePass` + 0.75× Bloom + `GradeShader` + `OutputPass` + FXAA |
| Draw Distance | `900 m` | `1000 m` | `1200 m` |
| Shadows | `1024×1024`, `BasicShadowMap`, `70 m` half-frustum | `1024×1024`, `PCFSoftShadowMap`, `85 m` half-frustum | `2048×2048`, `PCFSoftShadowMap`, `95 m` half-frustum |
| Light Pool | `6` point, `0` spot | `8` point, `1` spot | `12` point, `2` spot |
| Sky Clouds | 2-octave (`0`) | 5-octave (`1`) | 5-octave (`1`) |
| Sky IBL | On | On | On |

## Auto-Detection, Persistence & UI

- Auto-detect from WebGL renderer string:
  - Software / Intel UHD / Intel HD / Mali / Adreno 3xx–5xx → `low`
  - Apple Silicon / Iris / Radeon(TM) Graphics / Vega → `medium`
  - Dedicated NVIDIA / AMD RX/Pro/R7/R9 / Intel Arc → `high`
  - Unknown / empty → `medium`
- Precedence: `?quality=low|med|medium|high` → `localStorage['hh-graphics-quality']` → automated (`navigator.webdriver`) defaults to `high` → GPU auto-detect.
- Live switcher placed inside the `[H]` Field Manual modal (`LOW` / `MEDIUM` / `HIGH` + live FPS readout & source tag), keeping the corner HUD uncluttered.

## Out of Scope for PR 1

- Changes to `simulation.ts`, `types.ts`, map layout, building geometry, or textures (PR 2).

## Verification

- All 4 gates pass: `npm run typecheck`, `npm run verify:spatial`, `npm run build`, `npm run test:scenarios`.
- Before/after GPU benchmark on HiDPI 1280×720 (`deviceScaleFactor: 2`) across downtown day/night, casino interior night, and hangar night on both D3D11 GPU and SwiftShader.
- Before/after hardware-GPU screenshots and Rule 7 blind A/B review.
