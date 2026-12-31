# Harbor City exposure baseline (#697)

The renderer uses Three.js ACES Filmic and sRGB display output. Both startup
and the live lighting update use `sampleHarborLighting(townHours(sim.townClock))`.
The clock uses decimal hours. Exposure interpolates with smoothstep between
keys, including the transition back to midnight.

| Town time | Exposure |
|---|---:|
| 00:00, 04:48, 06:18 | 1.40 |
| 08:00, 12:00, 16:00 | 1.20 |
| 18:00 | 1.18 |
| 19:18 | 1.16 |
| 20:36 | 1.40 |

## Where the display conversion happens

- **Low** renders the scene to the canvas. Standard materials, the sky and
  streetlamp cones apply tone mapping followed by output color conversion.
  Cones use additive blending with their fade in source alpha. This keeps
  the falloff linear in the blend weight. Screen overlays follow the scene.
- **Medium and High** render into linear half-float targets. Three.js
  disables material tone mapping for these targets and selects linear sRGB
  output in `WebGLPrograms.getParameters`. The same sky and cone shader chunks
  therefore leave scene values in linear HDR. Bloom and the optional High
  film grade run before `OutputPass`, which applies ACES and the sRGB transfer
  once. FXAA runs on the display image.

Bloom strength moves from 0.16 to 0.26 and its threshold from 1.05 to 1.15
as the night factor rises. The High grade lifts dark tones below 0.12 linear
luminance. Low uses separate ambient lighting and skips bloom and grading.

## Rechecking the baseline

Run `npm run test:scenarios -- --serial "ACES (#697)"` for the clock checks.
For visual comparisons, pause the game with the debug hook, hide the HUD and
use `setFreePose([0, 6, -94, 0, 3, -10])` at hours 6.3, 12, 19.3 and 0.
Compare shaded car interiors, road markings, sky gradients and the yellow
storefront trim. Check Low at midnight and Medium at dusk. At midnight also
check the pier billboard from `[4, 9, 78, 0, 5, 20]` on High.
Repeat after #696 before using these settings for material work.
