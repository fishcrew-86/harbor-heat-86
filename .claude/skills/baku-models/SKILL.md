---
name: baku-models
description: Build or change a 3D model for Harbor Heat in headless Blender with Baku and load it as a .glb. Use when asked to make, remodel, improve or animate a 3D model (item, prop, machine, vehicle, furniture), unless it has to be generated in code from game data.
---

# Baku models

Baku (`ba`) is headless Blender scripted in JavaScript. It is the default for new 3D models (ADR-024). The worked example is the money printers: `art/baku/printers.js` (models) and `src/game/render/printerMeshes.ts` (loading and animation).

## Set up once per machine
Only someone changing a model needs Baku; the game just loads the `.glb`. Follow the install steps at https://github.com/anomalyco/baku, then run `ba guide`. On Windows the program is `%LOCALAPPDATA%\baku\current\bin\ba.exe`.

## Make a model
1. **Write a script** in `art/baku/`, one per family of models, and commit it with the `.glb` it makes. Copy the helpers from `printers.js`; they take game coordinates.
2. **Fit the game:** metres, front faces **+Z**, base on **y = 0**, flat low-poly colours, 1980s shapes (ADR-012). Keep the size the gameplay code expects.
3. **Export** with `ba.asset.export` to `src/assets/models/<name>.glb`.
4. **Look at it:** `npm run look -- model src/assets/models/<name>.glb`, then in the game from near, across the room, by day and at night.
5. **Review it** with the blind reviewer (AGENTS.md rule 7), and shut down your `ba` session.

## Animate it
Anything that works, runs or opens should move. Make each moving part its own object with its origin on the axle or hinge, and name it so the game can find it (the printers use `roller_*`, `idler_*`, `wheel_*`, `web_*`). Drive it from game state, so it stops when the machine stops. Check several frames in a row: the biggest visible part must move, not just small ones.

## What we learned
- **Flat pieces can vanish.** Blender can't tell which side of an open sheet is the front, so give it a facing yourself (`sheet()` in `printers.js`) and don't recalculate its normals.
- **Print fine detail as a texture,** not stacked geometry. It scrolls, and stays clean from far away.
- **Keep flat layers at least 3 mm apart** so they can't flicker.
- **Put the best feature where the player sees it.** Prompts cover the lower half of a machine up close.
- **Share materials** between copies, and show a stand-in until the `.glb` loads.
- Judge on a real graphics card (`--gpu`) as well as the default software renderer.

## Keep it in code when
The shape comes from game data (buildings, streets, terrain), changes while playing (cash piles, lamps), or is only a box or two.
