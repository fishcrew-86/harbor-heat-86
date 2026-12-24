// ba script --params '{"out":"<abs>/src/assets/models/coastGuardBoat.glb"}' art/baku/coastGuardBoat.js
// Builds a low-poly 1980s Harbor City Coast Guard patrol cutter (~11.5 m long, bow +Z, waterline y=0).
import { kit } from './kit.js';

await ba.session.reset({});
const { box, loft, turned, rod, finish } = kit({
  hull_navy: 0x16263d,
  hull_white: 0xeef2f6,
  deck_grey: 0x5c646c,
  rub_rubber: 0x22262b,
  cg_orange: 0xe64d1f,
  cg_blue: 0x1d4ed8,
  glass_dark: 0x1c2b3a,
  cabin_glow: 0xffd28a,
  steel: 0x8d97a0,
  steel_dark: 0x2d353c,
  beacon_red: 0xef4444,
  beacon_blue: 0x3b82f6,
  lens_glow: 0xfff8dc,
});

// Helper for tapered hull cross-sections facing +Z (bow at +5.8, stern at -5.4)
const section = (z, halfWBot, halfWTop, yBot, yTop) => [
  [-halfWBot, yBot, z],
  [halfWBot, yBot, z],
  [halfWTop, yTop, z],
  [-halfWTop, yTop, z],
];

// 1. Lower anti-fouling navy hull (-0.55..+0.25)
loft('cutter', 'hull_navy', [
  section(-5.4, 1.38, 1.55, -0.52, 0.25),
  section(-1.5, 1.48, 1.66, -0.58, 0.25),
  section(2.4, 1.24, 1.48, -0.55, 0.28),
  section(4.6, 0.56, 0.85, -0.45, 0.34),
  section(5.65, 0.08, 0.22, -0.32, 0.42),
], 0.03);

// 2. Crisp white freeboard (+0.24..+1.18, rising subtly at bow)
loft('cutter', 'hull_white', [
  section(-5.4, 1.56, 1.62, 0.24, 1.05),
  section(-1.5, 1.68, 1.74, 0.24, 1.12),
  section(2.4, 1.5, 1.62, 0.27, 1.26),
  section(4.6, 0.86, 1.02, 0.33, 1.44),
  section(5.75, 0.22, 0.32, 0.4, 1.54),
], 0.03);

// 3. Heavy black rubber rub-rail along gunwale
for (const s of [-1, 1]) {
  rod('cutter', 'rub_rubber', [s * 1.66, 1.02, -5.35], [s * 1.77, 1.08, -1.5], 0.14, 0.14);
  rod('cutter', 'rub_rubber', [s * 1.77, 1.08, -1.5], [s * 1.65, 1.22, 2.4], 0.14, 0.14);
  rod('cutter', 'rub_rubber', [s * 1.65, 1.22, 2.4], [s * 1.05, 1.4, 4.6], 0.14, 0.14);
  rod('cutter', 'rub_rubber', [s * 1.05, 1.4, 4.6], [s * 0.34, 1.48, 5.7], 0.14, 0.14);
}
rod('cutter', 'rub_rubber', [-1.64, 1.02, -5.42], [1.64, 1.02, -5.42], 0.16, 0.14);

// 4. Iconic diagonal Coast Guard orange-red & royal-blue racing stripes flush along both flanks
for (const s of [-1, 1]) {
  // With flat=[1,0,0], width (0.07) is hull-outward thickness and height (0.48 / 0.22) runs flush along the flank
  rod('cutter', 'cg_orange', [s * 1.56, 0.34, 2.25], [s * 1.64, 1.12, 1.5], 0.07, 0.48, [1, 0, 0]);
  rod('cutter', 'cg_blue', [s * 1.6, 0.34, 1.5], [s * 1.68, 1.12, 0.78], 0.07, 0.22, [1, 0, 0]);
}

// 5. Non-skid grey working deck + stern transom rail + twin exhaust stubs
box('cutter', 'deck_grey', 2.95, 0.12, 7.6, 0, 1.08, -1.35, 0.02);
box('cutter', 'deck_grey', 2.25, 0.12, 2.6, 0, 1.26, 3.25, 0.02);
box('cutter', 'hull_white', 3.05, 0.28, 0.2, 0, 1.22, -5.3, 0.02);
for (const s of [-0.9, 0.9]) {
  turned('cutter', 'steel_dark', 'z', [s, 0.45, -5.52], [[0, 0.14], [0.22, 0.13]], 8);
}

// 6. Bow safety pulpit railings + mounted orange life-ring buoy
for (const s of [-1, 1]) {
  rod('cutter', 'steel', [s * 1.4, 1.28, 2.5], [s * 1.4, 1.92, 2.5], 0.055, 0.055);
  rod('cutter', 'steel', [s * 0.92, 1.4, 4.2], [s * 0.92, 2.02, 4.2], 0.055, 0.055);
  rod('cutter', 'steel', [s * 1.4, 1.92, 2.5], [s * 0.92, 2.02, 4.2], 0.055, 0.055);
  rod('cutter', 'steel', [s * 0.92, 2.02, 4.2], [0, 2.08, 5.45], 0.055, 0.055);
}
turned('cutter', 'cg_orange', 'x', [1.14, 1.95, -0.35], [[0, 0.34], [0.1, 0.34]], 10);

// 7. Angular 1980s enclosed wheelhouse cabin + warm glowing windshield interior
box('cutter', 'hull_white', 2.25, 1.45, 3.55, 0, 1.85, -0.15, 0.04);
box('cutter', 'hull_white', 2.15, 0.85, 2.25, 0, 2.85, -0.45, 0.04);
// Cabin roof overhang visor
box('cutter', 'hull_white', 2.42, 0.16, 2.85, 0, 3.3, -0.32, 0.03);
box('cutter', 'cg_orange', 2.46, 0.1, 2.89, 0, 3.22, -0.32, 0.02);
// Sloped forward marine windshield + side windows with subtle night glow behind glass
box('cutter', 'glass_dark', 1.88, 0.56, 0.08, 0, 2.82, 0.68, 0.01, -0.18);
box('cutter', 'cabin_glow', 1.72, 0.44, 0.04, 0, 2.82, 0.62, 0.005, -0.18);
for (const s of [-1, 1]) {
  box('cutter', 'glass_dark', 0.08, 0.52, 1.25, s * 1.09, 2.82, -0.35);
  box('cutter', 'cabin_glow', 0.04, 0.4, 1.12, s * 1.04, 2.82, -0.35);
  // Lower cabin porthole / door panel
  box('cutter', 'steel_dark', 0.06, 0.95, 0.58, s * 1.14, 1.75, -0.85);
}

// 8. Radar mast arch, rotating T-bar scanner & red/blue patrol beacon domes
for (const s of [-0.72, 0.72]) {
  rod('cutter', 'steel', [s, 3.32, -1.05], [s * 0.82, 4.45, -1.35], 0.09, 0.09);
}
box('cutter', 'steel', 1.38, 0.14, 0.36, 0, 4.45, -1.35, 0.02);
turned('cutter', 'steel_dark', 'y', [0, 4.52, -1.35], [[0, 0.14], [0.22, 0.12]], 8);
// Marine T-bar radar scanner
box('cutter', 'hull_white', 1.25, 0.12, 0.18, 0, 4.78, -1.35, 0.02);
// Twin law-enforcement beacon domes (red port, blue starboard)
turned('cutter', 'beacon_red', 'y', [-0.52, 3.4, 0.65], [[0, 0.14], [0.18, 0.14], [0.26, 0.05]], 10);
turned('cutter', 'beacon_blue', 'y', [0.52, 3.4, 0.65], [[0, 0.14], [0.18, 0.14], [0.26, 0.05]], 10);

// 9. Roof-mounted swivel searchlight housing (faces +Z bow; spotlight cone originates here)
turned('cutter', 'steel_dark', 'y', [0, 3.35, 0.95], [[0, 0.12], [0.32, 0.1]], 8);
turned('cutter', 'steel_dark', 'z', [0, 3.72, 0.78], [[0, 0.22], [0.46, 0.28]], 10);
turned('cutter', 'lens_glow', 'z', [0, 3.72, 1.23], [[0, 0.23], [0.06, 0.22]], 10);

// Stern deck cargo locker + twin cleats
box('cutter', 'deck_grey', 1.55, 0.58, 0.92, 0, 1.4, -3.1, 0.03);
for (const s of [-1.25, 1.25]) {
  box('cutter', 'steel', 0.12, 0.16, 0.42, s, 1.2, -4.6);
}

const result = await ba.asset.export(await finish(params.out));
return { bytes: result.bytes, warnings: result.warnings };
