// The casino floor's machines and tables for the art library (src/game/render/artModels.ts). Rebuild from the repo root:
//   ba --session casino script --params '{"out":"<abs path>/src/assets/models/art/casino.glb"}' art/baku/casino.js
// Each group is one model on its own origin: base on y = 0, front to +z. casinoRooms.ts places and tints them.
import bpy from 'bpy';
import { kit } from './kit.js';
await ba.session.reset({});
const K = kit({
  // recoloured to suit the room
  paint: 0x7a1f3a, paint_dark: 0x4a1226, wood: 0x6b3f26, wood_dark: 0x3f2618, wood_light: 0x8f5a38, felt: 0x1f7049, felt_dark: 0x175638, leather: 0x4a1a26,
  black: 0x18161c, dark: 0x2a272f, cream: 0xf1e8d2, white: 0xf7f3ea, red: 0xc4302b, blue: 0x2c5fa8, green: 0x3a8f52, yellow: 0xe8b53a, purple: 0x6a3f8f, orange: 0xe07a2c,
  metal_chrome: 0xcfd4d8, metal_brass: 0xcf9f48, metal_dark: 0x4a4f55, gloss_red: 0xc22a2a, gloss_black: 0x17161a, gloss_white: 0xf7f4ec, gloss_wood: 0x7a4526, gloss_wood_light: 0xa8683a,
  glow_belly: 0xd8486f, glow_top: 0xf0a840, glow_reel: 0xf6ecd0, glow_button: 0xffd27a, glow_white: 0xfff1cf, glow_red: 0xe2463c, glow_mint: 0x5fd8a0, glass_pane: 0xbfe0dc,
});
const { box, prism, turned, rod, path, loft, finish } = K;
const PI = Math.PI, SIDES = [-1, 1], up = (n) => [...Array(n).keys()];
/** A flat slab with the outline [x, z] from y0 to y1 */
const slab = (g, m, outline, y0, y1, bevel = 0) => loft(g, m, [y0, y1].map((y) => outline.map(([x, z]) => [x, y, z])), bevel);
/** Half-width w, half-depth d, corners cut round by `n` steps of a squared-off ellipse */
const oval = (w, d, n = 24, k = 0.55) => up(n).map((i) => { const a = ((i + 0.5) / n) * 2 * PI, c = Math.cos(a), s = Math.sin(a); return [Math.sign(c) * Math.abs(c) ** k * w, Math.sign(s) * Math.abs(s) ** k * d]; });
/** A ring turned round the y axis: the [height, radius] outline of its section, which closes on itself */
const hoop = (g, m, [x, y, z], section, seg) => {
  const at = section.flatMap(([h, r]) => up(seg).map((i) => { const a = (i / seg) * 2 * PI; return [x + Math.cos(a) * r, y + h, z + Math.sin(a) * r]; })), n = section.length;
  return K.mesh(g, m, at, up(n).flatMap((k) => up(seg).map((i) => { const j = (i + 1) % seg, l = (k + 1) % n; return [k * seg + i, k * seg + j, l * seg + j, l * seg + i]; })));
};
const chips = (g, x, y, z, n, m) => { turned(g, m, 'y', [x, y, z], [[0, 0.035], [n * 0.014, 0.035]], 8); if (n > 2) turned(g, 'white', 'y', [x, y + n * 0.007 - 0.005, z], [[0, 0.0365], [0.01, 0.0365]], 8); };
const card = (g, x, y, z, m) => { box(g, 'white', 0.09, 0.005, 0.13, x, y, z); box(g, m, 0.03, 0.002, 0.04, x, y + 0.0035, z); };

// ---- A slot machine: 0.96 wide, 0.45 deep with its back on z = 0, and 1.9 high
{
  const g = 'slot_machine';
  box(g, 'black', 0.84, 0.08, 0.36, 0, 0.04, 0.2);
  // the cabinet: a belly, a sloping button deck, an upright reel head and a rounded crown
  prism(g, 'paint', [[0.01, 0.08], [0.4, 0.08], [0.4, 0.74], [0.45, 0.8], [0.45, 0.86], [0.33, 0.93], [0.3, 1.36], [0.36, 1.42], [0.36, 1.72], [0.31, 1.84], [0.22, 1.9], [0.01, 1.9]], -0.43, 0.43);
  for (const s of SIDES) path(g, 'metal_chrome', [[s * 0.435, 0.1, 0.405], [s * 0.435, 0.74, 0.405], [s * 0.435, 0.83, 0.455], [s * 0.435, 0.93, 0.335], [s * 0.435, 1.37, 0.305], [s * 0.435, 1.43, 0.365], [s * 0.435, 1.73, 0.365], [s * 0.435, 1.85, 0.31]], 0.03, 0.02, [1, 0, 0]);
  // belly glass, coin tray
  box(g, 'metal_chrome', 0.72, 0.34, 0.02, 0, 0.29, 0.405); box(g, 'glow_belly', 0.67, 0.29, 0.02, 0, 0.29, 0.411);
  for (const [i, m] of ['yellow', 'white', 'yellow'].entries()) { const x = (i - 1) * 0.2; box(g, m, 0.11, 0.028, 0.01, x, 0.36, 0.425); rod(g, m, [x + 0.04, 0.355, 0.425], [x - 0.02, 0.22, 0.425], 0.032, 0.01, [1, 0, 0]); }
  box(g, 'black', 0.6, 0.13, 0.03, 0, 0.6, 0.396); box(g, 'metal_chrome', 0.62, 0.03, 0.07, 0, 0.53, 0.415); box(g, 'metal_chrome', 0.62, 0.05, 0.015, 0, 0.55, 0.445);
  // the button deck
  for (const i of up(5)) box(g, i === 4 ? 'glow_red' : 'glow_button', 0.09, 0.025, 0.05, (i - 2) * 0.14, 0.905, 0.4, 0, 0.53);
  // reels behind a chrome surround
  box(g, 'metal_chrome', 0.76, 0.36, 0.03, 0, 1.145, 0.312, 0, -0.07); box(g, 'gloss_black', 0.7, 0.31, 0.03, 0, 1.145, 0.32, 0, -0.07);
  for (const i of up(3)) {
    const x = (i - 1) * 0.225;
    box(g, 'glow_reel', 0.195, 0.27, 0.02, x, 1.145, 0.331, 0, -0.07);
    for (const r of up(3)) box(g, ['red', 'green', 'purple', 'orange', 'blue'][(i * 2 + r * 3) % 5], r === 1 ? 0.11 : 0.09, r === 1 ? 0.075 : 0.05, 0.01, x, 1.145 + (r - 1) * 0.095, 0.341 - (r - 1) * 0.0067, 0, -0.07);
  }
  box(g, 'glow_red', 0.68, 0.008, 0.01, 0, 1.145, 0.349);
  // the award glass
  box(g, 'metal_chrome', 0.76, 0.3, 0.02, 0, 1.57, 0.362); box(g, 'glow_top', 0.71, 0.25, 0.02, 0, 1.57, 0.368);
  box(g, 'red', 0.5, 0.075, 0.01, 0, 1.64, 0.381); for (const i of up(6)) box(g, i % 2 ? 'cream' : 'black', 0.28, 0.018, 0.01, (i % 2 ? 1 : -1) * 0.165, 1.56 - (i >> 1) * 0.038, 0.38);
  box(g, 'glow_white', 0.34, 0.035, 0.12, 0, 1.905, 0.17);
  // the arm
  turned(g, 'metal_chrome', 'x', [0.425, 0.99, 0.2], [[0, 0.055], [0.04, 0.05]], 8); rod(g, 'metal_chrome', [0.462, 0.99, 0.2], [0.462, 1.32, 0.25], 0.02); turned(g, 'gloss_red', 'y', [0.462, 1.3, 0.25], [[0, 0.02], [0.02, 0.035], [0.05, 0.035], [0.07, 0.015]], 7);
}

/** A closed base under a table, set in from its edge so knees fit, with panels and a brass kick */
const plinth = (g, w, d, h, k) => { slab(g, 'black', oval(w + 0.01, d + 0.01, 20, k), 0, 0.1); slab(g, 'metal_brass', oval(w + 0.02, d + 0.02, 20, k), 0.1, 0.13); slab(g, 'wood', oval(w, d, 20, k), 0.13, h); };

// ---- Blackjack, 2.6 x 1.3 and 0.9 high: the dealer stands at -z, the players sit round the curve at +z
{
  const g = 'table_blackjack';
  const edge = (w, d, back) => [[-w, back], [w, back], [w, 0.02 * d], [w * 0.93, d * 0.45], [w * 0.74, d * 0.78], [w * 0.42, d * 0.96], [0, d], [-w * 0.42, d * 0.96], [-w * 0.74, d * 0.78], [-w * 0.93, d * 0.45], [-w, 0.02 * d]];
  slab(g, 'black', edge(1.02, 0.42, -0.5), 0, 0.1); slab(g, 'metal_brass', edge(1.03, 0.43, -0.51), 0.1, 0.13); slab(g, 'wood', edge(1.0, 0.4, -0.48), 0.13, 0.74);
  for (const i of up(4)) box(g, 'wood_light', 0.38, 0.4, 0.02, (i - 1.5) * 0.46, 0.43, -0.485);
  slab(g, 'gloss_wood', edge(1.24, 0.6, -0.62), 0.74, 0.88); slab(g, 'felt', edge(1.2, 0.55, -0.6), 0.88, 0.905);
  // the padded arm rest round the players' side, and the brass edge at the dealer's
  const outer = edge(1.3, 0.65, -0.62).slice(1).concat([[-1.3, -0.62]]), inner = edge(1.17, 0.53, -0.62).slice(1).concat([[-1.17, -0.62]]);
  for (const i of up(outer.length - 1)) slab(g, 'leather', [outer[i], outer[i + 1], inner[i + 1], inner[i]], 0.85, 0.94);
  box(g, 'metal_brass', 2.34, 0.03, 0.03, 0, 0.9, -0.62);
  // the chip rack, the shoe, the discards
  box(g, 'gloss_black', 0.8, 0.04, 0.2, 0, 0.92, -0.47); for (const i of up(8)) { const x = (i - 3.5) * 0.094; box(g, ['red', 'green', 'white', 'blue', 'yellow', 'red', 'purple', 'green'][i], 0.07, 0.035, 0.05 + ((i * 3) % 5) * 0.025, x, 0.945, -0.46); }
  box(g, 'gloss_black', 0.14, 0.11, 0.24, 0.72, 0.96, -0.42); box(g, 'white', 0.1, 0.015, 0.05, 0.72, 0.925, -0.28); box(g, 'gloss_red', 0.12, 0.07, 0.15, -0.72, 0.94, -0.45);
  // the layout: an arc of gold, a betting circle and a hand for each seat
  const arc = up(11).map((i) => { const a = PI * (0.12 + 0.076 * i); return [Math.cos(a) * 0.78, 0.907, -0.3 + Math.sin(a) * 0.38]; }); path(g, 'yellow', arc, 0.02, 0.004, [0, 0.01, 1]);
  for (const i of up(5)) {
    const a = PI * (0.12 + 0.19 * i), [x, z] = [Math.cos(a) * 0.98, -0.14 + Math.sin(a) * 0.52];
    turned(g, 'yellow', 'y', [x, 0.904, z], [[0, 0.085], [0.003, 0.085]], 12); turned(g, 'felt_dark', 'y', [x, 0.905, z], [[0, 0.07], [0.003, 0.07]], 12);
    if (i % 2 === 0 || i === 1) { card(g, x * 0.78 - 0.04, 0.91, z - 0.17, i % 2 ? 'red' : 'black'); card(g, x * 0.78 + 0.03, 0.914, z - 0.15, 'red'); chips(g, x, 0.908, z, 3 + i, ['red', 'blue', 'green', 'yellow', 'red'][i]); }
  }
  for (const x of [-0.06, 0.06]) card(g, x, 0.91, -0.27, x > 0 ? 'red' : 'black');
}

// ---- Poker, 2.6 x 1.3 and 0.9 high, padded all round
{
  const g = 'table_poker', K5 = 0.5;
  plinth(g, 0.95, 0.42, 0.72, K5);
  slab(g, 'gloss_wood', oval(1.22, 0.58, 24, K5), 0.72, 0.87); slab(g, 'felt', oval(1.18, 0.54, 24, K5), 0.87, 0.9);
  const [a, b, c] = [oval(1.3, 0.65, 24, K5), oval(1.12, 0.48, 24, K5), oval(1.09, 0.45, 24, K5)];
  for (const i of up(24)) { const j = (i + 1) % 24; slab(g, 'leather', [a[i], a[j], b[j], b[i]], 0.84, 0.945); slab(g, 'gloss_wood_light', [b[i], b[j], c[j], c[i]], 0.88, 0.912); }
  for (const i of up(6)) { const x = [-0.75, 0, 0.75][i % 3], z = i < 3 ? -0.565 : 0.565; turned(g, 'metal_brass', 'y', [x + 0.25, 0.943, z], [[0, 0.05], [0.006, 0.05]], 8); turned(g, 'black', 'y', [x + 0.25, 0.945, z], [[0, 0.036], [0.006, 0.036]], 8); for (const k of [0, 1]) { box(g, 'red', 0.09, 0.006, 0.13, x + k * 0.05 - 0.03, 0.905 + k * 0.004, z * 0.62); } chips(g, x - 0.17, 0.902, z * 0.62, 4 + ((i * 5) % 6), ['blue', 'red', 'green', 'yellow', 'purple', 'red'][i]); chips(g, x - 0.25, 0.902, z * 0.6, 2 + ((i * 3) % 5), ['green', 'yellow', 'red', 'blue', 'red', 'purple'][i]); }
  for (const i of up(5)) card(g, (i - 2) * 0.115, 0.904, 0, i % 2 ? 'red' : 'black');
  for (const [x, z, n, m] of [[0.42, 0.04, 5, 'red'], [0.5, -0.03, 7, 'blue'], [0.41, -0.07, 3, 'green'], [-0.42, 0.02, 2, 'yellow']]) chips(g, x, 0.902, z, n, m);
}

// ---- Craps, 3.4 x 1.6 and 0.95 high: a deep tub with a rail to lean on
{
  const g = 'table_craps', k = 0.35, n = 28;
  plinth(g, 1.45, 0.58, 0.62, 0.3);
  for (const i of up(6)) for (const s of SIDES) box(g, 'wood_light', 0.36, 0.34, 0.02, (i - 2.5) * 0.43, 0.38, s * 0.578);
  slab(g, 'gloss_wood', oval(1.6, 0.7, n, k), 0.62, 0.74); slab(g, 'felt', oval(1.56, 0.66, n, k), 0.74, 0.755);
  const [a, b, c] = [oval(1.7, 0.8, n, k), oval(1.62, 0.72, n, k), oval(1.52, 0.62, n, k)];
  for (const i of up(n)) { const j = (i + 1) % n; slab(g, 'gloss_wood', [a[i], a[j], b[j], b[i]], 0.66, 0.96); slab(g, 'felt_dark', [b[i], b[j], c[j], c[i]], 0.74, 0.9); slab(g, 'leather', [a[i], a[j], c[j], c[i]], 0.95, 1.0); }
  // the layout: boxes either side of the middle, the pass line and the centre bets
  for (const s of SIDES) {
    for (const i of up(6)) { box(g, 'cream', 0.15, 0.004, 0.2, s * 0.98 + (i - 2.5) * 0.16, 0.757, -0.28); box(g, i % 2 ? 'felt' : 'felt_dark', 0.13, 0.004, 0.18, s * 0.98 + (i - 2.5) * 0.16, 0.759, -0.28); box(g, 'yellow', 0.05, 0.003, 0.07, s * 0.98 + (i - 2.5) * 0.16, 0.7615, -0.28); }
    box(g, 'red', 0.95, 0.004, 0.13, s * 0.98, 0.757, -0.06); box(g, 'cream', 0.95, 0.004, 0.018, s * 0.98, 0.758, 0.06); box(g, 'yellow', 0.95, 0.004, 0.09, s * 0.98, 0.757, 0.18); box(g, 'cream', 1.0, 0.004, 0.018, s * 0.98, 0.758, 0.36);
    for (const i of up(3)) chips(g, s * (0.65 + i * 0.3), 0.758, 0.27 - (i % 2) * 0.5, 3 + i * 2, ['red', 'blue', 'green'][i]);
  }
  box(g, 'cream', 0.62, 0.004, 0.62, 0, 0.757, -0.02); for (const i of up(6)) { box(g, i % 2 ? 'red' : 'black', 0.27, 0.004, 0.17, (i % 2 ? 1 : -1) * 0.145, 0.759, -0.21 + (i >> 1) * 0.19); for (const q of SIDES) box(g, 'white', 0.05, 0.003, 0.05, (i % 2 ? 1 : -1) * 0.145 + q * 0.05, 0.7615, -0.21 + (i >> 1) * 0.19); }
  for (const [x, z] of [[0.52, 0.12], [0.62, 0.02]]) box(g, 'gloss_red', 0.05, 0.05, 0.05, x, 0.782, z, 0.008);
  // the boxman's bank of chips
  for (const i of up(10)) box(g, ['red', 'green', 'blue', 'yellow', 'white'][i % 5], 0.055, 0.05, 0.12, (i - 4.5) * 0.065, 0.785, -0.52);
}

// ---- Roulette, 2.8 x 1.4 and 0.9 high at the felt: the bowl at -x, the layout (printed by render/rouletteRig.ts) at +x,
// the players along +z. What moves is its own model on its own origin: the rotor on its axle, the ball, a chip, the marker.
{
  const g = 'table_roulette';
  plinth(g, 1.12, 0.46, 0.72, 0.35);
  for (const s of SIDES) for (const i of up(3)) { box(g, 'wood_light', 0.5, 0.36, 0.02, (i - 1) * 0.62, 0.42, s * 0.465); box(g, 'gloss_wood', 0.42, 0.28, 0.02, (i - 1) * 0.62, 0.42, s * 0.47); }
  slab(g, 'gloss_wood', oval(1.37, 0.67, 32, 0.22), 0.72, 0.87); slab(g, 'metal_brass', oval(1.385, 0.685, 32, 0.22), 0.8, 0.82); slab(g, 'felt', oval(1.34, 0.64, 32, 0.22), 0.87, 0.9);
  const [a, b] = [oval(1.4, 0.7, 32, 0.22), oval(1.31, 0.61, 32, 0.22)]; for (const i of up(32)) { const j = (i + 1) % 32; slab(g, 'leather', [a[i], a[j], b[j], b[i]], 0.85, 0.93, 0.012); }
  // the bowl: a turned rim, the track the ball runs in, and the slope down to the rotor
  const [cx, cz] = [-0.82, -0.1];
  hoop(g, 'gloss_wood', [cx, 0.9, cz], [[0, 0.51], [0.05, 0.525], [0.1, 0.525], [0.118, 0.518], [0.118, 0.5], [0, 0.49]], 40);
  hoop(g, 'metal_brass', [cx, 1.0, cz], [[0, 0.527], [0.016, 0.529], [0.023, 0.522], [0.023, 0.504], [0.016, 0.499], [0, 0.505]], 40);
  hoop(g, 'gloss_wood_light', [cx, 0.96, cz], [[0.055, 0.503], [0.055, 0.499], [0, 0.496], [-0.006, 0.468], [-0.028, 0.41], [-0.045, 0.4], [-0.058, 0.4], [-0.058, 0.503]], 40);
  turned(g, 'black', 'y', [cx, 0.9, cz], [[0, 0.41], [0.004, 0.41]], 40);
  for (const i of up(8)) { const t = ((i + 0.5) / 8) * 2 * PI, c = Math.cos(t), s = Math.sin(t), q = i % 2 ? [-s, 0, c] : [c, -0.3, s]; rod(g, 'metal_brass', [cx + c * 0.445 - q[0] * 0.024, 0.951 - q[1] * 0.024, cz + s * 0.445 - q[2] * 0.024], [cx + c * 0.445 + q[0] * 0.024, 0.951 + q[1] * 0.024, cz + s * 0.445 + q[2] * 0.024], 0.016, 0.012, [0, 1, 0]); }
  // the dealer's rack of chips along the far side
  box(g, 'gloss_black', 0.92, 0.035, 0.17, 0.5, 0.917, -0.49);
  for (const i of up(9)) { const x = 0.5 + (i - 4) * 0.096, l = 0.09 + ((i * 5) % 4) * 0.017; turned(g, ['red', 'green', 'blue', 'yellow', 'purple', 'orange', 'black', 'red', 'green'][i], 'z', [x, 0.945, -0.565], [[0, 0.036], [l, 0.036]], 12); for (const k of up(3)) turned(g, 'white', 'z', [x, 0.945, -0.55 + k * 0.03], [[0, 0.0366], [0.004, 0.0366]], 12); }
}
{
  const g = 'roulette_rotor', n = 38, at = (t, r, y) => [Math.cos((t / n) * 2 * PI) * r, y, Math.sin((t / n) * 2 * PI) * r];
  turned(g, 'gloss_black', 'y', [0, 0, 0], [[-0.012, 0.405], [0.012, 0.405]], 76);
  // the number ring is printed by the game on top of this one
  hoop(g, 'metal_brass', [0, 0, 0], [[0.011, 0.408], [0.021, 0.408], [0.024, 0.402], [0.024, 0.397], [0.011, 0.395]], 76);
  const ring = (m, r0, r1, y0, y1) => { for (const i of up(76)) loft(g, m, [y0, y1].map((y) => [at(i / 2, r1, y), at((i + 1) / 2, r1, y), at((i + 1) / 2, r0, y), at(i / 2, r0, y)])); };
  ring('gloss_black', 0.318, 0.396, 0.011, 0.02);
  for (const i of up(n)) loft(g, i === 0 || i === 19 ? 'green' : (i < 19) === (i % 2 === 1) ? 'black' : 'red', [0.0115, 0.0135].map((y) => [at(i - 0.5, 0.318, y), at(i + 0.5, 0.318, y), at(i + 0.5, 0.236, y), at(i - 0.5, 0.236, y)]));
  for (const i of up(n)) rod(g, 'metal_chrome', at(i + 0.5, 0.238, 0.021), at(i + 0.5, 0.319, 0.021), 0.004, 0.017, [0, 0, 1]);
  turned(g, 'metal_brass', 'y', [0, 0, 0], [[0.012, 0.24], [0.03, 0.238], [0.033, 0.228]], 76);
  turned(g, 'gloss_wood_light', 'y', [0, 0, 0], [[0.032, 0.229], [0.044, 0.2], [0.066, 0.09]], 38);
  for (const i of up(8)) { const t = (i / 8) * n; rod(g, 'gloss_wood', at(t, 0.215, 0.0385), at(t, 0.095, 0.0665), 0.012, 0.004, [0, 0, 1]); }
  turned(g, 'metal_brass', 'y', [0, 0, 0], [[0.06, 0.1], [0.072, 0.098], [0.08, 0.05], [0.09, 0.03], [0.13, 0.021], [0.142, 0.036], [0.158, 0.036], [0.17, 0.02], [0.185, 0.024], [0.2, 0.012], [0.205, 0.003]], 20);
  for (const i of up(4)) { const t = (i / 4) * 2 * PI + 0.4, c = Math.cos(t), s = Math.sin(t); rod(g, 'metal_brass', [c * 0.02, 0.15, s * 0.02], [c * 0.115, 0.15, s * 0.115], 0.013); turned(g, 'metal_brass', 'y', [c * 0.118, 0.15, s * 0.118], [[-0.016, 0.005], [-0.009, 0.015], [0.009, 0.015], [0.016, 0.005]], 10); }
}
turned('roulette_ball', 'gloss_white', 'y', [0, 0, 0], [[-0.0135, 0.003], [-0.0105, 0.0085], [-0.005, 0.0125], [0, 0.0135], [0.005, 0.0125], [0.0105, 0.0085], [0.0135, 0.003]], 14);
// a chip, 9 mm thick: the game recolours `paint` for what it is worth and prints its face
{
  const g = 'roulette_chip';
  turned(g, 'paint', 'y', [0, 0, 0], [[0, 0.036], [0.001, 0.038], [0.008, 0.038], [0.009, 0.036]], 24);
  for (const i of up(6)) { const pts = [-1, 0, 1].map((k) => ((i + k * 0.2) / 6) * 2 * PI); loft(g, 'white', [0.0008, 0.0082].map((y) => [...pts.map((t) => [Math.cos(t) * 0.0385, y, Math.sin(t) * 0.0385]), ...[...pts].reverse().map((t) => [Math.cos(t) * 0.03, y, Math.sin(t) * 0.03])])); }
}
// the dealer's marker, stood on the number that won
turned('roulette_marker', 'glass_pane', 'y', [0, 0, 0], [[0, 0.03], [0.006, 0.03], [0.012, 0.014], [0.05, 0.012], [0.056, 0.018]], 16);
turned('roulette_marker', 'metal_brass', 'y', [0, 0.056, 0], [[0, 0.02], [0.006, 0.022], [0.016, 0.016], [0.024, 0.004]], 16);

// ---- A change booth, 1.2 x 1 and 1.6 high: a panelled counter, brass bars and a lit canopy. The window is at +z
{
  const g = 'booth_change';
  box(g, 'black', 1.16, 0.08, 0.96, 0, 0.04, 0); box(g, 'wood', 1.16, 0.82, 0.96, 0, 0.49, 0);
  for (const s of SIDES) { for (const i of [-1, 1]) { box(g, 'wood_dark', 0.46, 0.56, 0.02, i * 0.27, 0.48, s * 0.485); box(g, 'wood_light', 0.36, 0.46, 0.02, i * 0.27, 0.48, s * 0.493); } box(g, 'wood_light', 0.02, 0.5, 0.7, s * 0.585, 0.48, 0); }
  box(g, 'metal_brass', 1.2, 0.03, 1.0, 0, 0.115, 0); box(g, 'gloss_wood_light', 1.2, 0.05, 1.0, 0, 0.925, 0);
  for (const x of SIDES) for (const z of SIDES) turned(g, 'metal_brass', 'y', [x * 0.55, 0.95, z * 0.45], [[0, 0.04], [0.03, 0.025], [0.55, 0.025], [0.58, 0.04]], 8);
  for (const s of SIDES) { for (const i of up(9)) if (s < 0 || i < 3 || i > 5) rod(g, 'metal_brass', [(i - 4) * 0.12, 0.95, s * 0.45], [(i - 4) * 0.12, 1.52, s * 0.45], 0.014); box(g, 'glass_pane', 0.02, 0.56, 0.86, s * 0.55, 1.23, 0); }
  box(g, 'metal_brass', 0.4, 0.02, 0.03, 0, 1.3, 0.45); box(g, 'metal_dark', 0.34, 0.012, 0.16, 0, 0.955, 0.4);
  for (const i of up(4)) turned(g, i % 2 ? 'metal_brass' : 'metal_chrome', 'y', [0.3 + (i % 2) * 0.09, 0.95, -0.1 + (i >> 1) * 0.1], [[0, 0.035], [0.05 + i * 0.025, 0.035]], 8);
  box(g, 'cream', 0.26, 0.18, 0.24, -0.3, 1.04, -0.12, 0.02); box(g, 'green', 0.18, 0.08, 0.02, -0.3, 1.08, 0.005);
  box(g, 'gloss_black', 1.22, 0.07, 1.02, 0, 1.555, 0); box(g, 'metal_brass', 1.24, 0.025, 1.04, 0, 1.6, 0); box(g, 'glow_white', 0.8, 0.012, 0.6, 0, 1.515, 0);
}

const res = await ba.asset.export(await finish(params.out));
const tris = {}; for (const o of Array.from(bpy.data.objects)) { let t = 0; for (const p of o.data.polygons) t += p.vertices.length - 2; tris[o.name] = t; }
return { tris, warnings: res.warnings, bytes: res.bytes };
