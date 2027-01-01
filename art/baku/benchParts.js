// The alarm jammer, the twelve parts built and fitted at the Cyber Bench, and the scrap they are made from (#24).
// Rebuild: ba --session parts script --params '{"out":"<abs path>/src/assets/models/benchParts.glb"}' art/baku/benchParts.js
// Every piece stands on y = 0 round the origin at its fitted size. render/benchParts.ts puts them on the tools.
import { kit } from './kit.js';
await ba.session.reset({});
const { box, turned, rod, path, loft, prism, finish } = kit({
  olive: 0x5d6a3f, dark: 0x2b2f36, black: 0x17191e, steel: 0x8f989f, bright: 0xd3dade, cream: 0xe9dec0, red: 0xd23a2c, yellow: 0xf0b429,
  felt: 0x7f8a4a, strap: 0x6b3f24, copper: 0xd9793a, brass: 0xc9a55a, oil: 0x2f5d50, glass: 0xffc04a, blue: 0x2f7fd0, teal: 0x2fb5a8, board: 0x2c7a45, gold: 0xf2c24a,
  navy: 0x3f5f78, rubber: 0x23262b, maroon: 0x7c2f36, walnut: 0x7a4b2a, foam: 0x2f3338, lens: 0x7fe3d6, tin: 0x87949c,
});
const at = (g) => ({ b: (mat, ...a) => box(g, mat, ...a), t: (mat, axis, p, prof, n = 12) => turned(g, mat, axis, p, prof, n) });
const can = (t, mat, x, z, r, h, y = 0) => {
  t(mat, 'y', [x, y, z], [[0, r], [h, r]], 10);
  t('bright', 'y', [x, y + h, z], [[0, r * 0.86], [0.014, r * 0.86]], 10);
  t('black', 'y', [x, y + h * 0.18, z], [[0, r * 1.05], [0.03, r * 1.05]], 10);
};
{ // the jammer: an army surplus box with two whips and a lamp
  const { b, t } = at('jammer');
  b('olive', 0.36, 0.2, 0.24, 0, 0.115, 0, 0.016);
  for (const x of [-0.14, 0.14]) for (const z of [-0.08, 0.08]) b('black', 0.04, 0.02, 0.04, x, 0.008, z);
  b('dark', 0.3, 0.14, 0.012, 0, 0.115, 0.122, 0.006);
  for (let i = 0; i < 5; i++) b('black', 0.1, 0.008, 0.01, -0.08, 0.075 + i * 0.02, 0.13);
  t('cream', 'z', [0.05, 0.135, 0.126], [[0, 0.033], [0.022, 0.028]], 12);
  b('black', 0.006, 0.03, 0.006, 0.05, 0.15, 0.15);
  b('red', 0.03, 0.044, 0.03, 0.115, 0.1, 0.135, 0.006);
  b('steel', 0.2, 0.02, 0.03, 0, 0.262, 0, 0.005);
  for (const x of [-0.09, 0.09]) b('steel', 0.02, 0.05, 0.03, x, 0.235, 0);
  for (const x of [-0.14, 0.14]) {
    t('black', 'y', [x, 0.215, -0.07], [[0, 0.02], [0.05, 0.014]], 8);
    rod('jammer', 'steel', [x, 0.26, -0.07], [x * 1.5, 0.46, -0.07], 0.012, 0.012);
    rod('jammer', 'bright', [x * 1.5, 0.46, -0.07], [x * 1.95, 0.64, -0.07], 0.007, 0.007);
    t('red', 'y', [x * 1.95, 0.635, -0.07], [[0, 0.011], [0.022, 0.011]], 6);
  }
}
{ // lit while it holds: its own piece, so the game can light it
  const { t } = at('lamp');
  t('glass', 'y', [0.13, 0.215, 0.06], [[0, 0.02], [0.024, 0.018], [0.034, 0.008]], 10);
}
{ // Felt Sleeve: a thick blanket belted round the motor, open at the front
  const { b } = at('drill_quiet_1');
  b('felt', 0.37, 0.31, 0.29, 0, 0.155, 0, 0.05);
  for (const y of [0.07, 0.24]) b('red', 0.386, 0.03, 0.306, 0, y, 0, 0.05); // an army blanket's stripes
  for (const z of [-0.07, 0.07]) {
    b('strap', 0.385, 0.325, 0.03, 0, 0.155, z, 0.05);
    b('brass', 0.05, 0.012, 0.045, 0.06, 0.322, z, 0.003);
  }
}
{ // Oil-Bath Housing: the motor sunk in a fat tank
  const { b, t } = at('drill_quiet_2');
  t('oil', 'x', [-0.23, 0.18, 0], [[0, 0.14], [0.04, 0.198], [0.42, 0.198], [0.46, 0.14]], 16);
  for (const x of [-0.17, 0.155]) t('brass', 'x', [x, 0.18, 0], [[0, 0.206], [0.015, 0.206]], 16);
  t('brass', 'z', [0, 0.18, -0.215], [[0, 0.062], [0.03, 0.062]], 14);
  t('glass', 'z', [0, 0.18, -0.223], [[0, 0.045], [0.012, 0.045]], 14);
  t('brass', 'y', [0.13, 0.36, 0], [[0, 0.035], [0.035, 0.035]], 8);
  b('black', 0.07, 0.016, 0.02, 0.13, 0.401, 0);
}
/** A bare copper winding lying along z */
const coil = (g, x, y, r, l) => {
  const { t, b } = at(g);
  t('dark', 'z', [x, y, -l / 2], [[0, r * 0.8], [l, r * 0.8]], 12);
  for (let i = 0; i < 6; i++) t('copper', 'z', [x, y, -l / 2 + 0.035 + i * (l - 0.07) / 6], [[0, r], [(l - 0.07) / 9, r]], 12);
  for (const z of [-l / 2 - 0.005, l / 2 - 0.02]) t('steel', 'z', [x, y, z], [[0, r * 1.08], [0.025, r * 1.08]], 12);
  b('black', 0.03, 0.05, 0.05, x, y + r, -l / 4);
};
{ // Hot-Wound Motor: one bare winding strapped on
  coil('drill_fast_1', 0, 0.12, 0.118, 0.3);
  path('drill_fast_1', 'red', [[0, 0.25, -0.07], [0.05, 0.3, 0], [0, 0.25, 0.09]], 0.016);
}
{ // Twin-Coil Motor: two of them in a finned red cradle
  for (const x of [-0.235, 0.235]) {
    coil('drill_fast_2', x, 0.14, 0.11, 0.34);
    for (let i = 0; i < 4; i++) box('drill_fast_2', 'red', 0.014, 0.1, 0.3, x + (i - 1.5) * 0.04, 0.28, 0, 0.004);
  }
  box('drill_fast_2', 'red', 0.5, 0.03, 0.08, 0, 0.012, 0, 0.008);
}
{ // Spare Battery Pack: a lantern battery
  const { b, t } = at('jam_long_1');
  b('yellow', 0.13, 0.17, 0.13, 0, 0.085, 0, 0.008);
  b('black', 0.134, 0.045, 0.134, 0, 0.1, 0, 0.008);
  for (const x of [-0.03, 0.03]) t('bright', 'y', [x, 0.17, 0], [[0, 0.02], [0.03, 0.006]], 8);
  path('jam_long_1', 'red', [[-0.03, 0.2, 0], [-0.06, 0.24, 0.01], [-0.12, 0.2, 0.02]], 0.01);
}
{ // Car Battery Rig: what it says, with clamps
  const { b, t } = at('jam_long_2');
  b('black', 0.24, 0.17, 0.3, 0, 0.085, 0, 0.01);
  b('red', 0.25, 0.045, 0.31, 0, 0.185, 0, 0.008);
  b('cream', 0.006, 0.07, 0.16, 0.122, 0.09, 0);
  for (const [z, mat] of [[-0.1, 'red'], [0.1, 'dark']]) {
    t('bright', 'y', [0.05, 0.205, z], [[0, 0.018], [0.03, 0.016]], 8);
    b(mat, 0.05, 0.035, 0.05, 0.05, 0.245, z, 0.008);
    path('jam_long_2', mat, [[0.03, 0.25, z], [-0.06, 0.3, z * 0.8], [-0.17, 0.22, z * 0.5]], 0.018);
  }
}
{ // Split Capacitor: two cans on a bracket
  const { b, t } = at('jam_repeat_1');
  b('steel', 0.1, 0.02, 0.2, 0, 0.01, 0, 0.004);
  for (const z of [-0.05, 0.05]) can(t, 'blue', 0, z, 0.042, 0.15, 0.02);
}
{ // Capacitor Bank: six tall ones in a rack
  const { b, t } = at('jam_repeat_2');
  b('dark', 0.18, 0.03, 0.27, 0, 0.015, 0, 0.005);
  for (const x of [-0.045, 0.045]) for (const z of [-0.086, 0, 0.086]) can(t, 'teal', x, z, 0.039, 0.2, 0.03);
  for (const x of [-0.045, 0.045]) b('copper', 0.016, 0.008, 0.2, x, 0.25, 0);
  for (const x of [-0.088, 0.088]) b('steel', 0.008, 0.05, 0.27, x, 0.13, 0);
}
/** A hose or cord: round, and smoothly curved through its points */
const tube = (g, mat, pts, r, seg = 8, steps = 7) => {
  const at = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))], line = [];
  for (let i = 0; i + 1 < pts.length; i++) for (let s = 0; s < steps; s++) {
    const u = s / steps, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    line.push(b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u * u * u)));
  }
  line.push(pts.at(-1));
  const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); };
  const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  let side = null;
  loft(g, mat, line.map((p, i) => {
    const dir = norm(line[Math.min(i + 1, line.length - 1)].map((c, k) => c - line[Math.max(i - 1, 0)][k]));
    const up = norm(cross(dir, side ?? (Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])));
    side = cross(up, dir);
    return Array.from({ length: seg }, (_, j) => { const a = j / seg * Math.PI * 2; return p.map((c, k) => c + r * (Math.cos(a) * up[k] + Math.sin(a) * side[k])); });
  }));
};
{ // Submarine Gearbox: the motor inside a smooth pressure hull, bolted together at two flanges, with a porthole at the back
  const { t } = at('drill_quiet_3'), R = 0.192, H = 0.18;
  const dome = [0, 0.2, 0.4, 0.6, 0.8, 0.93, 1].map((k) => [Math.sin(k * Math.PI / 2) * 0.1, Math.cos(k * Math.PI / 2) * 0.13 + 0.062]);
  t('navy', 'x', [0, H, 0], [...[...dome].reverse().map(([d, r]) => [-0.14 - d, r]), ...dome.map(([d, r]) => [0.14 + d, r])], 28);
  for (const s of [-1, 1]) {
    t('steel', 'x', [s * 0.112 - 0.012, H, 0], [[0, R + 0.006], [0.003, R + 0.012], [0.021, R + 0.012], [0.024, R + 0.006]], 28);
    for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; t('bright', 'x', [s * 0.112 - 0.016, H + Math.sin(a) * (R + 0.003), Math.cos(a) * (R + 0.003)], [[0, 0.006], [0.032, 0.006]], 6); }
    t('brass', 'x', [s * 0.232 - (s < 0 ? 0.014 : 0), H, 0], [[0, 0.03], [0.014, 0.03]], 16);
  }
  t('brass', 'z', [0, H + 0.02, -0.212], [[0, 0.05], [0.006, 0.058], [0.04, 0.058]], 24);
  t('lens', 'z', [0, H + 0.02, -0.22], [[0, 0.018], [0.005, 0.034], [0.012, 0.041]], 24);
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * Math.PI * 2; t('dark', 'z', [Math.cos(a) * 0.05, H + 0.02 + Math.sin(a) * 0.05, -0.215], [[0, 0.004], [0.006, 0.005]], 6); }
}
{ // Air Turbine: two small ducted fans tight against the motor, with one hose between them
  const { t } = at('drill_fast_3'), g = 'drill_fast_3', Y = 0.15;
  for (const x of [-0.255, 0.255]) {
    t('tin', 'z', [x, Y, -0.19], [[0.05, 0.086], [0.004, 0.09], [-0.006, 0.097], [0, 0.105], [0.02, 0.109], [0.1, 0.108], [0.17, 0.1], [0.23, 0.084], [0.27, 0.066]], 28);
    t('red', 'z', [x, Y, -0.12], [[0, 0.108], [0.003, 0.1115], [0.021, 0.1115], [0.024, 0.108]], 28);
    t('black', 'z', [x, Y, -0.146], [[0, 0.085], [0.002, 0.085]], 28);
    t('dark', 'z', [x, Y, 0.07], [[0, 0.068], [0.03, 0.056]], 24);
    t('bright', 'z', [x, Y, -0.186], [[0, 0.003], [0.008, 0.012], [0.02, 0.019], [0.04, 0.022]], 14);
    for (let i = 0; i < 9; i++) loft(g, 'steel', [[0.018, 0, 0.9], [0.05, 0.16, 0.62], [0.083, 0.42, 0.4]].map(([r, sweep, pitch]) => {
      const a = i / 9 * Math.PI * 2 + sweep, c = 0.016 + r * 0.16;
      return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => {
        const along = u * c * Math.cos(pitch) - v * 0.0012 * Math.sin(pitch), deep = u * c * Math.sin(pitch) + v * 0.0012 * Math.cos(pitch);
        return [x + Math.cos(a) * r - Math.sin(a) * along, Y + Math.sin(a) * r + Math.cos(a) * along, -0.162 + deep];
      });
    }));
    for (const z of [-0.09, 0.0]) box(g, 'dark', 0.05, 0.05, 0.022, x * 0.6, Y, z, 0.006);
  }
  tube(g, 'black', [[-0.255, 0.25, -0.02], [-0.2, 0.3, 0.02], [-0.09, 0.335, 0.07], [0.09, 0.335, 0.07], [0.2, 0.3, 0.02], [0.255, 0.25, -0.02]], 0.015, 10);
  for (const x of [-0.255, 0.255]) t('brass', 'y', [x, 0.245, -0.02], [[0, 0.02], [0.018, 0.02]], 12);
}
{ // Switchboard Tap: a desk telephone exchange, its jacks in rows and three cords plugged up from the shelf
  const { b, t } = at('jam_long_3'), g = 'jam_long_3';
  prism(g, 'walnut', [[-0.1, 0], [0.11, 0], [0.11, 0.035], [0.0, 0.075], [-0.03, 0.27], [-0.1, 0.27]], -0.14, 0.14, 0.007);
  // the face leans back: everything on it follows the same slope
  const face = (v) => 0.0 - v * 0.03 / 0.195, on = (x, v, out = 0) => [x, 0.075 + v, face(v) + out];
  loft(g, 'dark', [[0.012, 0.002], [0.012, 0.006], [0.182, 0.006], [0.182, 0.002]].map(([v, o]) => on(0, v, o)).map(([, y, z]) => [[-0.122, y, z], [0.122, y, z]]).reduce((r, [p, q]) => [[...r[0], p], [...r[1], q]], [[], []]));
  for (let r = 0; r < 4; r++) for (let c = 0; c < 7; c++) {
    const p = on(-0.096 + c * 0.032, 0.036 + r * 0.032, 0.005);
    t('brass', 'z', p, [[0, 0.0085], [0.004, 0.0075]], 12);
    t('black', 'z', [p[0], p[1], p[2] + 0.0042], [[0, 0.0042], [0.0008, 0.0042]], 10);
  }
  for (let c = 0; c < 7; c++) t(c % 3 === 1 ? 'glass' : 'cream', 'z', on(-0.096 + c * 0.032, 0.164, 0.005), [[0, 0.007], [0.004, 0.006], [0.007, 0.003]], 10);
  for (const [mat, c, r, foot] of [['red', 1, 2, -0.075], ['yellow', 3, 1, 0], ['cream', 5, 2, 0.075]]) {
    const [x, y, z] = on(-0.096 + c * 0.032, 0.036 + r * 0.032, 0.008);
    t('bright', 'z', [x, y, z], [[0, 0.005], [0.008, 0.005]], 10);
    t(mat, 'z', [x, y, z + 0.007], [[0, 0.0085], [0.024, 0.0075], [0.03, 0.005]], 12);
    tube(g, mat, [[x, y, z + 0.034], [x + (foot - x) * 0.15, y - 0.012, z + 0.062], [x + (foot - x) * 0.7, y - 0.07, z + 0.066], [foot, 0.052, 0.058]], 0.0048, 8);
    t('black', 'y', [foot, 0.05, 0.058], [[0, 0.011], [0.008, 0.009]], 12);
  }
  for (const x of [-0.11, -0.0375, 0.0375, 0.11]) t('bright', 'y', [x, 0.04, 0.085], [[0, 0.006], [0.02, 0.008], [0.026, 0.005]], 10);
  b('brass', 0.07, 0.012, 0.003, 0, 0.02, 0.1115);
  tube(g, 'black', [[-0.13, 0.06, -0.06], [-0.16, 0.075, -0.05], [-0.185, 0.1, -0.03], [-0.2, 0.11, -0.01]], 0.009, 10);
}
{ // Hand Dynamo: a small magneto on a stand, a folding crank on its front and a lamp for each of its three holds
  const { b, t } = at('jam_repeat_3'), g = 'jam_repeat_3', Y = 0.118;
  prism(g, 'black', [[-0.1, 0], [0.1, 0], [0.1, 0.016], [0.07, 0.03], [-0.07, 0.03], [-0.1, 0.016]], -0.085, 0.085, 0.004);
  t('maroon', 'z', [0, Y, 0], [[-0.115, 0.05], [-0.108, 0.072], [-0.094, 0.084], [-0.075, 0.088], [0.075, 0.088], [0.094, 0.084], [0.108, 0.072], [0.115, 0.05]], 28);
  for (const z of [-0.066, 0.066]) t('brass', 'z', [0, Y, z - 0.006], [[0, 0.088], [0.002, 0.0915], [0.01, 0.0915], [0.012, 0.088]], 28);
  for (let i = -2; i <= 2; i++) t('dark', 'z', [0, Y, i * 0.02 - 0.003], [[0, 0.088], [0.001, 0.0905], [0.005, 0.0905], [0.006, 0.088]], 28);
  t('brass', 'z', [0, Y, 0.113], [[0, 0.03], [0.008, 0.028], [0.012, 0.018]], 20);
  t('steel', 'z', [0, Y, 0.12], [[0, 0.011], [0.026, 0.011]], 14);
  rod(g, 'bright', [0.006, Y - 0.01, 0.14], [-0.062, Y + 0.1, 0.14], 0.009, 0.02, [0, 0, 1], 0.003);
  for (const [x, y] of [[0, Y], [-0.058, Y + 0.094]]) t('bright', 'z', [x, y, 0.134], [[0, 0.014], [0.012, 0.014]], 16);
  t('red', 'z', [-0.058, Y + 0.094, 0.148], [[0, 0.01], [0.008, 0.014], [0.03, 0.0165], [0.055, 0.0145], [0.063, 0.009]], 18);
  b('dark', 0.05, 0.022, 0.12, 0, Y + 0.094, 0, 0.005);
  for (const z of [-0.036, 0, 0.036]) { t('brass', 'y', [0, Y + 0.104, z], [[0, 0.014], [0.006, 0.013]], 14); t('glass', 'y', [0, Y + 0.11, z], [[0, 0.0105], [0.012, 0.0105], [0.019, 0.007], [0.022, 0.002]], 14); }
  tube(g, 'black', [[0.05, 0.16, -0.06], [0.085, 0.18, -0.05], [0.115, 0.155, -0.035], [0.135, 0.13, -0.02]], 0.008, 10);
}
{ // Precision Parts: a ball race and a brass gear
  const { b, t } = at('precision');
  t('brass', 'y', [-0.02, 0.008, 0], [[0, 0.05], [0.022, 0.05]], 14);
  for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5; b('brass', 0.018, 0.022, 0.018, -0.02 + Math.cos(a) * 0.054, 0.019, Math.sin(a) * 0.054, 0, a); }
  t('dark', 'y', [-0.02, 0.031, 0], [[0, 0.014], [0.002, 0.014]], 8);
  t('bright', 'y', [0.035, 0.03, 0.025], [[0, 0.04], [0.02, 0.04]], 14);
  t('dark', 'y', [0.035, 0.051, 0.025], [[0, 0.028], [0.002, 0.028]], 14);
  t('bright', 'y', [0.035, 0.052, 0.025], [[0, 0.016], [0.004, 0.016]], 10);
}
{ // The case they come in: an open steel case, its parts bedded in foam. Its back is at -z.
  const { b, t } = at('case');
  b('steel', 0.46, 0.1, 0.3, 0, 0.05, 0, 0.012);
  b('foam', 0.42, 0.01, 0.26, 0, 0.1, 0);
  b('steel', 0.46, 0.3, 0.05, 0, 0.255, -0.165, 0.012);
  b('teal', 0.41, 0.25, 0.01, 0, 0.255, -0.137);
  b('cream', 0.28, 0.07, 0.006, 0, 0.29, -0.13);
  b('red', 0.22, 0.014, 0.004, 0, 0.29, -0.1265);
  for (const x of [-0.14, 0.14]) b('brass', 0.045, 0.045, 0.012, x, 0.075, 0.153, 0.004);
  rod('case', 'black', [-0.06, 0.06, 0.17], [0.06, 0.06, 0.17], 0.022, 0.022);
  for (const [x, z, r, mat] of [[-0.13, 0.03, 0.062, 'brass'], [0.01, -0.05, 0.05, 'bright'], [0.02, 0.07, 0.036, 'brass'], [0.14, 0.02, 0.055, 'bright']]) {
    t(mat, 'y', [x, 0.1, z], [[0, r * 0.84], [0.028, r * 0.84]], 14);
    for (let i = 0; i < 5; i++) b(mat, r * 2.1, 0.022, r * 0.26, x, 0.114, z, 0, i * Math.PI / 5); // ten teeth: cogs, not coins
    t('dark', 'y', [x, 0.129, z], [[0, r * 0.62], [0.002, r * 0.62]], 12);
    t(mat, 'y', [x, 0.131, z], [[0, r * 0.34], [0.012, r * 0.34]], 10);
  }
}
{ // Scrap Electronics: broken boards, chips and wire
  const { b, t } = at('scrap');
  b('board', 0.1, 0.008, 0.13, -0.01, 0.02, 0, 0, 0.25);
  b('board', 0.11, 0.008, 0.07, 0.01, 0.045, 0.02, 0, -0.4);
  b('black', 0.03, 0.014, 0.05, -0.02, 0.035, 0.02, 0, 0.25);
  b('gold', 0.09, 0.01, 0.012, 0.01, 0.057, 0.05, 0, -0.4);
  t('copper', 'y', [0.03, 0.03, -0.05], [[0, 0.022], [0.03, 0.022]], 8);
  path('scrap', 'red', [[-0.04, 0.03, -0.06], [0, 0.07, -0.02], [0.04, 0.04, 0.03]], 0.008);
}
await ba.asset.export(await finish(params.out));
