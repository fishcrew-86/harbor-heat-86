// The alarm jammer, the eight parts built and fitted at the Cyber Bench, and the scrap they are made from (#24).
// Rebuild: ba --session parts script --params '{"out":"<abs path>/src/assets/models/benchParts.glb"}' art/baku/benchParts.js
// Every piece stands on y = 0 round the origin at its fitted size. render/benchParts.ts puts them on the tools.
import { kit } from './kit.js';
await ba.session.reset({});
const { box, turned, rod, path, finish } = kit({
  olive: 0x5d6a3f, dark: 0x2b2f36, black: 0x17191e, steel: 0x8f989f, bright: 0xd3dade, cream: 0xe9dec0, red: 0xd23a2c, yellow: 0xf0b429,
  felt: 0x7f8a4a, strap: 0x6b3f24, copper: 0xd9793a, brass: 0xc9a55a, oil: 0x2f5d50, glass: 0xffc04a, blue: 0x2f7fd0, teal: 0x2fb5a8, board: 0x2c7a45, gold: 0xf2c24a,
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
  for (const y of [0.07, 0.24]) b('red', 0.374, 0.022, 0.294, 0, y, 0, 0.05); // an army blanket's stripes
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
