// What the Cracker's crates can hold (#15), one object per prize, each about 1 m across so they fill the reel's cards.
// ba --session prizes script --params '{"out":"<absolute path>/src/assets/models/prizes.glb"}' art/baku/prizes.js
import { kit } from './kit.js';
await ba.session.reset({});
const { box, turned, rod, path, loft, finish } = kit({
  note: 0x8fc07f, noteDark: 0x5c8f58, noteInk: 0x3c6b43, notePale: 0xd7eccb, band: 0xe0453f, strap: 0xf0ead6,
  black: 0x23262e, ink: 0x101218, grey: 0x555c69, silver: 0xaab2bd, chrome: 0xdfe6ee, putty: 0xcfc6b0, puttyDark: 0xa2987f, keys: 0xefe7d2,
  screen: 0xa8f071, amber: 0xffb52e, pink: 0xff3d93, screenDark: 0x32101f, glass: 0x4d9dff, glassPale: 0xc4e4ff, rec: 0xff3b30,
  gold: 0xf5bd35, goldDark: 0xb97b17, dial: 0x142848, ice: 0xeefaff, red: 0xe3202e, redDark: 0x98121f, wood: 0xe0ad6b, rose: 0x6b3a22, board: 0x2f8a52, copper: 0xd98841,
});
const T = Math.PI * 2, range = (n) => [...Array(n).keys()];
/** A flat slab lying on the table, turned by yaw, its two ends lifted by curl */
function slab(g, m, w, h, d, x, y, z, yaw = 0, curl = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const at = (u, v, up) => [x + u * c + v * s, y + up, z - u * s + v * c];
  loft(g, m, [-1, -0.45, 0.45, 1].map((e) => { const up = Math.abs(e) === 1 ? curl : 0; return [at(e * w / 2, -d / 2, up), at(e * w / 2, d / 2, up), at(e * w / 2, d / 2, up + h), at(e * w / 2, -d / 2, up + h)]; }));
}
/** An outline in x and y, cut out of a board */
const cut = (g, m, outline, z0, z1, bevel = 0) => loft(g, m, [z0, z1].map((z) => outline.map(([x, y]) => [x, y, z])), bevel);

// loose bills, fanned
range(8).forEach((i) => {
  const yaw = (i - 3.5) * 0.17 + Math.sin(i * 5) * 0.06, x = Math.sin(i * 4) * 0.05, y = 0.01 + i * 0.03, z = Math.cos(i * 3) * 0.05, up = 0.02 + (i % 3) * 0.02;
  slab('loose_bills', i % 2 ? 'note' : 'noteDark', 0.98, 0.012, 0.42, x, y, z, yaw, up);
  slab('loose_bills', 'notePale', 0.86, 0.006, 0.32, x, y + 0.01, z, yaw, up);
  slab('loose_bills', 'note', 0.8, 0.006, 0.27, x, y + 0.014, z, yaw, up);
  if (i === 7) turned('loose_bills', 'notePale', 'y', [x, y + 0.02, z], [[0, 0.1], [0.006, 0.1]], 16), turned('loose_bills', 'noteInk', 'y', [x, y + 0.026, z], [[0, 0.055], [0.005, 0.055]], 14);
});
// two strapped bricks of cash
for (const [x, y, z, yaw] of [[0, 0, 0, 0.1], [0.03, 0.235, -0.01, -0.16]]) {
  slab('street_wad', 'noteDark', 0.98, 0.21, 0.46, x, y, z, yaw);
  range(4).forEach((k) => slab('street_wad', 'notePale', 0.99, 0.012, 0.47, x, y + 0.03 + k * 0.045, z, yaw));
  slab('street_wad', 'note', 0.9, 0.01, 0.38, x, y + 0.21, z, yaw);
  slab('street_wad', 'strap', 0.2, 0.226, 0.485, x, y, z, yaw);
  slab('street_wad', 'amber', 0.07, 0.23, 0.49, x, y, z, yaw);
}
// three rolls in rubber bands
for (const [x, y] of [[-0.225, 0.22], [0.225, 0.22], [0, 0.61]]) {
  turned('street_roll', 'note', 'z', [x, y, -0.36], [[0, 0.2], [0.02, 0.215], [0.7, 0.215], [0.72, 0.2]], 18);
  for (const [r, m, d] of [[0.175, 'notePale', 0.726], [0.135, 'noteDark', 0.732], [0.095, 'notePale', 0.738], [0.055, 'ink', 0.744]]) turned('street_roll', m, 'z', [x, y, -0.36], [[0, r], [d, r]], 16);
  for (const z of [-0.12, 0.16]) turned('street_roll', 'band', 'z', [x, y, z], [[0, 0.222], [0.012, 0.23], [0.05, 0.23], [0.062, 0.222]], 18);
}
// a video recorder that has had a bad day
box('vcr_parts', 'grey', 1.04, 0.2, 0.62, 0, 0.13, -0.08, 0.015);
box('vcr_parts', 'black', 1.0, 0.15, 0.02, 0, 0.13, 0.235);
box('vcr_parts', 'ink', 0.46, 0.08, 0.02, -0.2, 0.15, 0.245);
box('vcr_parts', 'silver', 0.46, 0.012, 0.16, -0.2, 0.17, 0.32, 0, 0.5);
box('vcr_parts', 'rec', 0.15, 0.05, 0.02, 0.2, 0.16, 0.247);
range(4).forEach((i) => box('vcr_parts', 'silver', 0.05, 0.025, 0.02, 0.15 + i * 0.075, 0.095, 0.247));
box('vcr_parts', 'silver', 1.02, 0.018, 0.6, 0.06, 0.42, -0.2, 0, 0.5);
box('vcr_parts', 'board', 0.7, 0.02, 0.36, 0.05, 0.25, 0, 0, 0.12);
range(5).forEach((i) => box('vcr_parts', i % 2 ? 'ink' : 'copper', 0.08, 0.06, 0.07, -0.2 + i * 0.13, 0.285, 0.04 * (i % 2), 0, 0.12));
turned('vcr_parts', 'chrome', 'y', [-0.36, 0.23, 0], [[0, 0.1], [0.1, 0.1], [0.11, 0.08], [0.13, 0.08]], 16);
path('vcr_parts', 'copper', [[0.3, 0.27, 0.1], [0.42, 0.44, 0.24], [0.52, 0.3, 0.38], [0.44, 0.03, 0.44], [0.6, 0.03, 0.5]], 0.022);
path('vcr_parts', 'band', [[0.2, 0.27, 0.1], [0.28, 0.4, 0.28], [0.34, 0.16, 0.4], [0.2, 0.03, 0.48]], 0.022);
// brick cell phone
box('chrome_phone', 'black', 0.36, 0.86, 0.2, 0, 0.44, 0, 0.03);
box('chrome_phone', 'grey', 0.33, 0.82, 0.03, 0, 0.44, 0.1, 0.012);
box('chrome_phone', 'ink', 0.27, 0.13, 0.02, 0, 0.7, 0.118);
box('chrome_phone', 'screen', 0.24, 0.1, 0.012, 0, 0.7, 0.128);
range(3).forEach((i) => box('chrome_phone', 'ink', 0.045, 0.06, 0.008, -0.07 + i * 0.07, 0.7, 0.136));
range(4).forEach((r) => range(3).forEach((c) => box('chrome_phone', r === 3 && c === 2 ? 'rec' : r === 3 && c === 0 ? 'screen' : 'keys', 0.075, 0.062, 0.03, -0.096 + c * 0.096, 0.55 - r * 0.09, 0.125, 0.008)));
range(3).forEach((i) => box('chrome_phone', 'ink', 0.14, 0.012, 0.01, 0, 0.8 + i * 0.022, 0.12));
range(4).forEach((i) => box('chrome_phone', 'ink', 0.1, 0.01, 0.01, 0, 0.1 + i * 0.022, 0.12));
turned('chrome_phone', 'ink', 'y', [0.115, 0.86, -0.03], [[0, 0.045], [0.06, 0.04], [0.07, 0.027], [0.46, 0.024], [0.47, 0.033], [0.51, 0.03]], 10);
// shoulder TV camera
const cam = 'chrome_camera';
box(cam, 'grey', 0.36, 0.38, 0.72, 0, 0.42, -0.08, 0.03);
box(cam, 'black', 0.38, 0.12, 0.66, 0, 0.27, -0.08, 0.02);
box(cam, 'amber', 0.375, 0.035, 0.6, 0, 0.52, -0.08);
box(cam, 'black', 0.3, 0.3, 0.1, 0, 0.43, 0.32, 0.02);
turned(cam, 'ink', 'z', [0, 0.43, 0.36], [[0, 0.13], [0.06, 0.15], [0.26, 0.15], [0.3, 0.19], [0.42, 0.21], [0.42, 0.165], [0.39, 0.165]], 20);
for (const d of [0.46, 0.56]) turned(cam, 'grey', 'z', [0, 0.43, d], [[0, 0.158], [0.045, 0.158]], 20);
turned(cam, 'glass', 'z', [0, 0.43, 0.7], [[0, 0.16], [0.05, 0.16], [0.075, 0.1], [0.085, 0.03]], 18);
turned(cam, 'glassPale', 'z', [-0.06, 0.49, 0.765], [[0, 0.03], [0.012, 0.026]], 10);
path(cam, 'black', [[0, 0.6, -0.34], [0, 0.76, -0.3], [0, 0.76, 0.16], [0, 0.6, 0.22]], 0.075, 0.06);
box(cam, 'black', 0.14, 0.13, 0.32, -0.27, 0.6, 0.12, 0.015);
turned(cam, 'ink', 'z', [-0.27, 0.6, -0.13], [[0, 0.075], [0.07, 0.055], [0.1, 0.055]], 12);
turned(cam, 'ink', 'z', [0.2, 0.73, 0.02], [[0, 0.03], [0.24, 0.03], [0.25, 0.05], [0.44, 0.05]], 12);
box(cam, 'rec', 0.06, 0.05, 0.03, 0.1, 0.63, 0.29);
range(3).forEach((i) => box(cam, i ? 'silver' : 'rec', 0.012, 0.05, 0.05, 0.186, 0.4, -0.3 + i * 0.09));
box(cam, 'black', 0.3, 0.3, 0.16, 0, 0.42, -0.5, 0.02);
box(cam, 'black', 0.24, 0.09, 0.32, 0, 0.17, -0.12, 0.03);
// prototype game console with its pad and a cartridge in
const con = 'proto_console';
box(con, 'puttyDark', 1.0, 0.09, 0.62, 0, 0.055, -0.12, 0.015);
box(con, 'putty', 1.02, 0.14, 0.64, 0, 0.17, -0.12, 0.03);
box(con, 'black', 0.94, 0.05, 0.02, 0, 0.08, 0.195);
box(con, 'ink', 0.56, 0.03, 0.26, -0.1, 0.245, -0.2);
box(con, 'pink', 0.44, 0.36, 0.09, -0.1, 0.42, -0.2, 0.015);
box(con, 'keys', 0.34, 0.2, 0.012, -0.1, 0.46, -0.151);
range(3).forEach((i) => box(con, ['pink', 'amber', 'glass'][i], 0.34 - i * 0.07, 0.035, 0.01, -0.1 - i * 0.035, 0.52 - i * 0.055, -0.142));
box(con, 'rec', 0.09, 0.03, 0.06, 0.3, 0.25, 0.05, 0.008); box(con, 'puttyDark', 0.09, 0.03, 0.06, 0.42, 0.25, 0.05, 0.008);
box(con, 'screen', 0.035, 0.03, 0.012, 0.42, 0.18, 0.205);
box(con, 'putty', 0.52, 0.07, 0.24, 0.02, 0.05, 0.46, 0.015, 0.14);
box(con, 'black', 0.46, 0.012, 0.18, 0.02, 0.09, 0.46, 0, 0.14);
box(con, 'keys', 0.12, 0.022, 0.042, -0.13, 0.1, 0.46, 0, 0.14); box(con, 'keys', 0.042, 0.022, 0.12, -0.13, 0.1, 0.46, 0, 0.14);
for (const x of [0.12, 0.2]) turned(con, 'rec', 'y', [x, 0.088, 0.47], [[0, 0.032], [0.022, 0.03]], 12);
path(con, 'ink', [[-0.24, 0.05, 0.4], [-0.42, 0.02, 0.44], [-0.5, 0.02, 0.3], [-0.42, 0.06, 0.2]], 0.028);
// prototype laptop
const lap = 'proto_laptop';
box(lap, 'putty', 1.0, 0.1, 0.68, 0, 0.06, 0.1, 0.02);
box(lap, 'puttyDark', 0.9, 0.012, 0.36, 0, 0.114, 0.12);
range(4).forEach((r) => range(11).forEach((c) => box(lap, (r + c) % 11 === 10 || (r === 0 && c === 0) ? 'pink' : 'keys', 0.064, 0.026, 0.066, -0.385 + c * 0.077, 0.128, -0.01 + r * 0.082)));
box(lap, 'black', 0.42, 0.024, 0.05, 0, 0.126, 0.34);
const lean = 0.3, up = (y, z) => [0.13 + y * Math.cos(lean) + z * Math.sin(lean), -0.23 - y * Math.sin(lean) + z * Math.cos(lean)];
const face = (m, w, h, d, x, y, z, b = 0) => box(lap, m, w, h, d, x, ...up(y, z), b, -lean);
face('putty', 1.0, 0.7, 0.08, 0, 0.36, 0, 0.02);
face('ink', 0.84, 0.54, 0.012, 0, 0.38, 0.042);
face('screenDark', 0.78, 0.48, 0.012, 0, 0.38, 0.05);
[0.5, 0.34, 0.6, 0.28, 0.44].forEach((w, i) => face(i === 2 ? 'amber' : 'pink', w, 0.036, 0.01, -0.34 + w / 2, 0.555 - i * 0.082, 0.06));
face('screen', 0.04, 0.02, 0.012, 0.42, 0.06, 0.042);
for (const x of [-0.34, 0.34]) turned(lap, 'black', 'x', [x - 0.06, 0.125, -0.235], [[0, 0.045], [0.12, 0.045]], 10);
// gold watch, standing on its bracelet
const wat = 'mythic_watch';
range(17).forEach((i) => { // links, from one side of the case round the back to the other
  const b = (0.1 + (i / 16) * 0.8) * T, cy = 0.5 + Math.sin(b) * 0.37, cz = -0.3 + Math.cos(b) * 0.4;
  for (const [x, w, m] of [[0, 0.13, i % 2 ? 'gold' : 'goldDark'], [-0.125, 0.1, 'gold'], [0.125, 0.1, 'gold']]) box(wat, m, w, 0.13, 0.055, x, cy, cz, 0.01, -b);
});
turned(wat, 'goldDark', 'z', [0, 0.5, 0.02], [[0, 0.3], [0.04, 0.36], [0.1, 0.36]], 28);
turned(wat, 'gold', 'z', [0, 0.5, 0.1], [[0, 0.375], [0.05, 0.375], [0.08, 0.34], [0.08, 0.27], [0.055, 0.27]], 28);
turned(wat, 'dial', 'z', [0, 0.5, 0.1], [[0, 0.275], [0.06, 0.275]], 28);
range(18).forEach((i) => turned(wat, i % 3 ? 'ice' : 'glassPale', 'z', [Math.sin(i / 18 * T) * 0.308, 0.5 + Math.cos(i / 18 * T) * 0.308, 0.172], [[0, 0.036], [0.022, 0.03], [0.038, 0.008]], 6));
range(12).forEach((i) => { const s = Math.sin(i / 12 * T), c = Math.cos(i / 12 * T), r = i % 3 ? 0.2 : 0.18; rod(wat, i % 3 ? 'gold' : 'ice', [s * r, 0.5 + c * r, 0.166], [s * 0.24, 0.5 + c * 0.24, 0.166], i % 3 ? 0.018 : 0.03, 0.014); });
rod(wat, 'ice', [0, 0.5, 0.178], [-0.1, 0.6, 0.178], 0.03, 0.012); rod(wat, 'ice', [0, 0.5, 0.186], [0.12, 0.64, 0.186], 0.022, 0.012);
turned(wat, 'gold', 'z', [0, 0.5, 0.165], [[0, 0.025], [0.035, 0.022]], 10);
turned(wat, 'gold', 'x', [0.35, 0.5, 0.09], [[0, 0.03], [0.03, 0.055], [0.09, 0.055]], 10);
// rock star's guitar
const gtr = 'mythic_guitar';
const vee = [[0.02, 0.72], [0.14, 0.66], [0.47, 0.06], [0.35, -0.02], [0.08, 0.34], [-0.1, 0.34], [-0.37, -0.02], [-0.49, 0.06], [-0.16, 0.66]];
cut(gtr, 'red', vee, -0.05, 0.05, 0.018);
cut(gtr, 'keys', [[0.05, 0.6], [0.14, 0.58], [0.33, 0.17], [0.24, 0.14], [0.07, 0.4], [-0.09, 0.4], [-0.09, 0.56]], 0.05, 0.062);
for (const y of [0.45, 0.55]) { box(gtr, 'black', 0.18, 0.06, 0.03, -0.01, y, 0.07, 0.006); range(6).forEach((i) => box(gtr, 'chrome', 0.012, 0.012, 0.01, -0.07 + i * 0.024, y, 0.088)); }
box(gtr, 'gold', 0.2, 0.035, 0.045, -0.01, 0.37, 0.075, 0.006);
box(gtr, 'wood', 0.1, 0.9, 0.055, -0.01, 1.06, 0.03, 0.01);
box(gtr, 'rose', 0.095, 0.92, 0.022, -0.01, 1.05, 0.068);
range(11).forEach((i) => box(gtr, 'chrome', 0.096, 0.009, 0.008, -0.01, 0.7 + i * 0.075, 0.082));
[2, 4, 6, 8].forEach((i) => box(gtr, 'keys', 0.03, 0.03, 0.008, -0.01, 0.66 + i * 0.075, 0.082));
cut(gtr, 'red', [[-0.07, 1.48], [0.05, 1.48], [0.13, 1.68], [0.2, 1.92], [0.05, 1.8], [-0.09, 1.72]], 0.0, 0.05, 0.01);
range(3).forEach((i) => { for (const s of [0, 1]) turned(gtr, 'gold', 'x', [s ? 0.08 + i * 0.03 : -0.13, 1.55 + i * 0.08, 0.025], [[0, 0.018], [0.025, 0.018], [0.03, 0.032], [0.055, 0.032]], 8); });
range(4).forEach((i) => box(gtr, 'chrome', 0.005, 1.14, 0.005, -0.046 + i * 0.024, 0.94, 0.096));
[[0.24, 0.24], [0.28, 0.17], [0.32, 0.1]].forEach(([x, y]) => turned(gtr, 'gold', 'z', [x, y, 0.05], [[0, 0.03], [0.035, 0.027]], 10));

const result = await ba.asset.export(await finish(params.out));
return { bytes: result.bytes, warnings: result.warnings };
