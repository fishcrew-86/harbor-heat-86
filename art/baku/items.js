// Carried and loaded items for the art library (src/game/render/itemMeshes.ts). Rebuild from the repo root:
//   ba --session items script --params '{"out":"<abs path>/src/assets/models/art/items.glb"}' art/baku/items.js
// Unlike the furniture, each model stands around the item's own pivot, which is not at its feet: the sim rests a pallet
// 0.14 m above the ground, for example. Keep every outline inside the size the game already uses (ITEM_BOUNDS).
import { kit } from './kit.js';
await ba.session.reset({});
const { box, prism, turned, rod, path, loft, sheet, mesh, finish } = kit({
  // money, as the printers print it
  bill: 0x5f9c68, billDark: 0x2e5a3a, billMid: 0x4f8f5a, paper: 0xf0e6b4, paperEdge: 0xcfc79a,
  // tech crate and sample case
  shell: 0x34506e, shellDark: 0x263a52, metal_alu: 0xb9c0c6, metal_steel: 0x7d868e, cyan: 0x2bb8cc, glow_led: 0x5cf0d8,
  rubber: 0x2b3033, orange: 0xe08a2e, orangeDark: 0xb7651f, white: 0xeef0ea, whiteShade: 0xcfd3cd, teal: 0x1f8f8a, ink: 0x263145, red: 0xd0392b,
  // holdall
  canvas: 0x3b4a63, canvasDark: 0x2a3548, lining: 0x171c26, web: 0xb08b56, webDark: 0x86673c, metal_gold: 0xf2b632, metal_goldDark: 0xc98a1c,
  // timber
  plank: 0x9a7d57, plankB: 0x86693f, plankC: 0xa88b63, batten: 0x5f4a30, rope: 0xc8b48a, canopyA: 0xe0703a, canopyB: 0xf0e4c8,
  deck: 0xdcbc85, deckB: 0xcba870, block: 0x8f6a3e, kraft: 0xb98450, kraftB: 0xc99663, kraftDark: 0x8f6238, tape: 0xead6ac, strap: 0xff7a3d, pink: 0xff4f9a,
  // bin bag
  gloss_bag: 0x36433f, gloss_bagLit: 0x4b5a55, gloss_bagDark: 0x27312e, tie: 0xe6c34a, cord: 0xd9cfae, board: 0x3f8f5c,
  // special freight
  glass_pane: 0xa8dcd8, paneEdge: 0x6fb8ae, foam: 0xf3ead2, metal_beam: 0x9a5a3c, metal_beamLit: 0xb5714d, beamEnd: 0xd8c84a,
  mint: 0x8fd3b6, berry: 0xe88aa6, vanilla: 0xf2dfa4, choc: 0x7a4a35, ice: 0xe9f1f2, iceShade: 0xbfd4da, blue: 0x3a78b8,
  gloss_drum: 0x2f6fa8, gloss_drumLit: 0x3f86c2, gloss_drumB: 0xc4502e, gloss_drumBLit: 0xd9653f, hazard: 0xf4c63a,
  safe: 0x4f6b57, safeDark: 0x3a5042,
});
const range = (n) => [...Array(n).keys()];
/** Flat quad facing dir */
const quad = (g, m, pts, dir) => sheet(g, m, pts, [[0, 1, 2, 3]], () => dir);
/** Box turned about its own upright axis, for things stacked by hand */
function askew(g, m, w, h, d, x, y, z, turn, bevel = 0) {
  const c = Math.cos(turn), s = Math.sin(turn);
  const ring = (dy) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const a = i * w / 2, b = j * d / 2; return [x + a * c + b * s, y + dy, z - a * s + b * c]; });
  return loft(g, m, [ring(-h / 2), ring(h / 2)], bevel);
}
/** Four-sided block that narrows upwards */
const taper = (g, m, w, h, d, k, x, y, z, bevel = 0) =>
  loft(g, m, [[1, -1], [k, 1]].map(([s, e]) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + i * s * w / 2, y + e * h / 2, z + j * (d / 2 - (1 - s) * w / 2)])), bevel);

// --- dirty cash: one fat brick of worn notes in a paper band, printed like the ones the printers turn out -----------
{
  const g = 'item_cash';
  // wads that don't quite line up, with paler seams between them
  const wads = [[0, 0, 'bill', 0], [0.0015, -0.002, 'billMid', 0.012], [-0.002, 0.001, 'bill', -0.01], [0.002, 0.0015, 'billMid', 0.008], [0, 0, 'bill', 0]];
  wads.forEach(([x, z, m, turn], i) => askew(g, m, 0.314, 0.0205, 0.174, x, -0.0475 + i * 0.0238, z, turn));
  box(g, 'paperEdge', 0.3, 0.11, 0.158, 0, 0, 0);
  for (const s of [1, -1]) {
    // the note on top and the one underneath: cream margin, green field, the portrait half under the band
    const y = s * 0.0581, at = (k) => y + s * k;
    const flat = (m, w, d, x, z, k) => quad(g, m, [[x - w / 2, at(k), z - d / 2], [x + w / 2, at(k), z - d / 2], [x + w / 2, at(k), z + d / 2], [x - w / 2, at(k), z + d / 2]], [0, s, 0]);
    flat('paper', 0.296, 0.156, 0, 0, 0.001);
    flat('bill', 0.268, 0.13, 0, 0, 0.003);
    const oval = (m, r, k) => sheet(g, m, range(12).map((i) => [Math.cos(i * Math.PI / 6) * r * 0.95, at(k), Math.sin(i * Math.PI / 6) * r]), [range(12)], () => [0, s, 0]);
    oval('paper', 0.06, 0.0045);
    oval('billDark', 0.052, 0.006);
    // "100" in two corners, as printed
    for (const e of [1, -1]) {
      flat('paper', 0.006, 0.026, e * 0.118, e * 0.04, 0.0045);
      for (const n of [1, 2]) { flat('paper', 0.013, 0.026, e * (0.118 - n * 0.017), e * 0.04, 0.0045); flat('bill', 0.005, 0.014, e * (0.118 - n * 0.017), e * 0.04, 0.006); }
      flat('billDark', 0.034, 0.008, e * 0.1, e * -0.042, 0.0045);
    }
  }
  box(g, 'paper', 0.062, 0.13, 0.19, 0, 0, 0, 0.004);
  // the bank teller's stamp on the band
  for (const z of [0.0955]) { box(g, 'red', 0.036, 0.004, 0.0015, 0, 0.012, z - 0.001); box(g, 'red', 0.036, 0.004, 0.0015, 0, -0.012, z - 0.001); }
}

// --- smuggled computer parts: an aluminium-edged flight case ---------------------------------------------------------
{
  const g = 'item_tech_crate';
  box(g, 'shell', 0.424, 0.135, 0.324, 0, -0.04, 0);
  box(g, 'shellDark', 0.424, 0.072, 0.324, 0, 0.076, 0);
  box(g, 'cyan', 0.43, 0.024, 0.33, 0, -0.004, 0);
  // rims where lid meets case, and edging down every corner
  box(g, 'metal_alu', 0.434, 0.012, 0.334, 0, 0.034, 0);
  box(g, 'rubber', 0.428, 0.006, 0.328, 0, 0.043, 0);
  box(g, 'metal_alu', 0.434, 0.012, 0.334, 0, 0.052, 0);
  for (const y of [-0.103, 0.109]) {
    for (const z of [-0.158, 0.158]) box(g, 'metal_alu', 0.42, 0.016, 0.016, 0, y, z);
    for (const x of [-0.208, 0.208]) box(g, 'metal_alu', 0.016, 0.016, 0.32, x, y, 0);
  }
  for (const x of [-0.206, 0.206]) for (const z of [-0.156, 0.156]) {
    box(g, 'metal_alu', 0.02, 0.21, 0.02, x, 0, z);
    for (const y of [-0.1, 0.1]) box(g, 'metal_steel', 0.044, 0.04, 0.044, x * 0.961, y, z * 0.948, 0.011);
    box(g, 'rubber', 0.04, 0.012, 0.04, x * 0.85, -0.114, z * 0.85);
  }
  for (const x of [-0.125, 0.125]) { // butterfly catches
    box(g, 'metal_steel', 0.044, 0.06, 0.006, x, 0.042, 0.1655);
    turned(g, 'metal_alu', 'z', [x, 0.03, 0.163], [[0, 0.014], [0.007, 0.012]], 8);
  }
  // sprung handle between the catches
  for (const x of [-0.052, 0.052]) box(g, 'metal_steel', 0.018, 0.026, 0.009, x, -0.036, 0.1635);
  rod(g, 'rubber', [-0.05, -0.046, 0.1655], [0.05, -0.046, 0.1655], 0.014, 0.008);
  // lid: a chip drawn on a white label, and a battery tag still blinking
  box(g, 'white', 0.17, 0.004, 0.13, -0.07, 0.113, 0.02);
  box(g, 'ink', 0.056, 0.004, 0.056, -0.105, 0.1155, 0.022);
  for (const i of range(4)) { box(g, 'ink', 0.076, 0.003, 0.005, -0.105, 0.1145, 0.002 + i * 0.0135); }
  box(g, 'red', 0.05, 0.004, 0.014, -0.03, 0.1155, 0.055);
  for (const i of range(3)) box(g, 'ink', 0.05 - i * 0.012, 0.003, 0.006, -0.03 - i * 0.006, 0.115, 0.026 - i * 0.016);
  box(g, 'rubber', 0.07, 0.008, 0.044, 0.12, 0.115, 0.03, 0.003);
  box(g, 'glow_led', 0.012, 0.003, 0.012, 0.138, 0.1185, 0.03);
  box(g, 'metal_alu', 0.026, 0.002, 0.024, 0.11, 0.1192, 0.03);
}

// --- SynChem sample case: an insulated tub with a clip-on lid ----------------------------------------------------------
{
  const g = 'item_sample_case';
  taper(g, 'orange', 0.355, 0.158, 0.225, 1.06, 0, -0.028, 0, 0.012);
  box(g, 'orangeDark', 0.352, 0.012, 0.222, 0, -0.109, 0);
  for (const x of [-0.13, 0.13]) for (const z of [-0.075, 0.075]) box(g, 'rubber', 0.04, 0.012, 0.03, x, -0.109, z);
  for (const x of [-0.145, -0.115, 0.115, 0.145]) for (const s of [1, -1]) box(g, 'orangeDark', 0.012, 0.11, 0.008, x, -0.035, s * 0.1145, 0, s * 0.045); // ribs
  box(g, 'rubber', 0.385, 0.016, 0.255, 0, 0.062, 0, 0.004);
  taper(g, 'white', 0.38, 0.04, 0.25, 0.97, 0, 0.089, 0, 0.007);
  taper(g, 'whiteShade', 0.31, 0.014, 0.18, 0.93, 0, 0.114, 0);
  // grip: two posts and a rounded bar
  for (const x of [-0.074, 0.074]) prism(g, 'rubber', [[-0.022, 0.118], [0.022, 0.118], [0.013, 0.165], [-0.013, 0.165]], x - 0.011, x + 0.011);
  turned(g, 'rubber', 'x', [-0.09, 0.17, 0], [[0, 0.009], [0.012, 0.015], [0.168, 0.015], [0.18, 0.009]], 8);
  for (const x of [-0.085, 0.085]) { // spring clips over the seal
    box(g, 'metal_steel', 0.034, 0.062, 0.01, x, 0.052, 0.1225, 0.003);
    box(g, 'metal_alu', 0.022, 0.014, 0.004, x, 0.034, 0.1262);
  }
  for (const x of [-0.1, 0.1]) box(g, 'metal_steel', 0.05, 0.03, 0.008, x, 0.062, -0.1235); // hinges
  // front label with a snowflake, and a thermometer dial
  box(g, 'white', 0.12, 0.062, 0.006, -0.02, -0.022, 0.1165, 0, 0.045);
  box(g, 'teal', 0.12, 0.014, 0.007, -0.02, 0.003, 0.1178, 0, 0.045);
  for (const i of range(3)) { const a = i * Math.PI / 3, c = Math.cos(a) * 0.019, s = Math.sin(a) * 0.019; rod(g, 'blue', [-0.052 - c, -0.031 - s, 0.1192], [-0.052 + c, -0.031 + s, 0.1192], 0.005, 0.002, [0, 0, 1]); }
  for (const i of range(3)) box(g, 'ink', 0.05 - i * 0.01, 0.005, 0.002, 0.007 - i * 0.005, -0.019 - i * 0.012, 0.1195);
  turned(g, 'rubber', 'z', [0.075, -0.02, 0.112], [[0, 0.024], [0.008, 0.022]], 10);
  turned(g, 'white', 'z', [0.075, -0.02, 0.119], [[0, 0.017], [0.003, 0.016]], 10);
  rod(g, 'red', [0.075, -0.02, 0.1235], [0.085, -0.009, 0.1235], 0.004, 0.002, [0, 0, 1]);
}

// --- the bank job's holdall: too full to zip up ------------------------------------------------------------------------
{
  const g = 'item_gold_duffel';
  const N = 14;
  // round-shouldered section that sags flat on its base; `top` is how high the back is stretched there
  const section = (x, half, top, base = -0.19) => range(N).map((i) => {
    const a = (i / N) * Math.PI * 2 - Math.PI / 2 + Math.PI / N;
    const s = Math.sin(a), c = Math.cos(a), sq = (v, p) => Math.sign(v) * Math.abs(v) ** p;
    return [x, (top + base) / 2 + sq(s, 0.62) * (top - base) / 2, sq(c, 0.7) * half];
  });
  loft(g, 'canvas', [section(-0.32, 0.145, 0.085, -0.16), section(-0.3, 0.178, 0.12, -0.18), section(-0.17, 0.196, 0.142), section(0, 0.188, 0.13), section(0.17, 0.197, 0.146), section(0.3, 0.176, 0.118, -0.18), section(0.32, 0.143, 0.083, -0.16)]);
  // stiff base and end panels with piping
  box(g, 'canvasDark', 0.55, 0.026, 0.27, 0, -0.177, 0, 0.01);
  for (const s of [1, -1]) {
    loft(g, 'canvasDark', [section(s * 0.314, 0.152, 0.092, -0.165), section(s * 0.329, 0.12, 0.06, -0.135)]);
    path(g, 'webDark', [[s * 0.33, -0.02, -0.055], [s * 0.338, 0.002, -0.03], [s * 0.338, 0.002, 0.03], [s * 0.33, -0.02, 0.055]], 0.022, 0.006, [0, 1, 0]);
  }
  // the open zip: a dark mouth, teeth along both lips, and the pull left at one end
  const mouth = [[-0.25, 0.012], [-0.19, 0.072], [-0.06, 0.092], [0.07, 0.092], [0.18, 0.078], [0.235, 0.03]];
  const lipY = (x) => 0.146 + 0.012 * Math.cos(x * 9);
  const lining = [...mouth.map(([x, z]) => [x, lipY(x) + 0.002, z]), ...[...mouth].reverse().map(([x, z]) => [x, lipY(x) + 0.002, -z])];
  sheet(g, 'lining', lining, [range(lining.length)], () => [0, 1, 0]);
  for (const s of [1, -1]) {
    const lip = mouth.map(([x, z]) => [x, lipY(x) + 0.004, s * (z + 0.006)]);
    path(g, 'canvasDark', lip, 0.024, 0.022, [0, 1, 0]);
    path(g, 'metal_steel', lip.map(([x, y, z]) => [x, y + 0.013, z - s * 0.004]), 0.008, 0.006, [0, 1, 0]);
  }
  rod(g, 'metal_steel', [0.24, 0.158, 0], [0.325, 0.128, 0], 0.01, 0.006, [0, 0, 1]);
  box(g, 'metal_gold', 0.026, 0.006, 0.016, 0.262, 0.16, 0);
  // bullion heaped in the mouth
  const ingot = (x, y, z, turn, m, tip = 0) => {
    const c = Math.cos(turn), s = Math.sin(turn);
    const ring = (w, d, dy) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const a = i * w / 2, b = j * d / 2; return [x + a * c + b * s, y + dy + a * tip, z - a * s + b * c]; });
    loft(g, m, [ring(0.15, 0.066, -0.021), ring(0.126, 0.044, 0.021)]);
  };
  ingot(-0.13, 0.162, 0.03, 0.12, 'metal_goldDark');
  ingot(-0.12, 0.163, -0.036, -0.1, 'metal_gold');
  ingot(0.045, 0.165, 0.04, -0.2, 'metal_gold');
  ingot(0.05, 0.164, -0.035, 0.08, 'metal_goldDark');
  ingot(0.16, 0.158, 0.004, 1.3, 'metal_gold');
  ingot(-0.045, 0.203, 0.004, 0.45, 'metal_gold', 0.05);
  // webbing straps sewn round the belly, each running on into a handle that has flopped over the side
  const wrap = (x) => section(x, 0.2, 0.147).filter(([, y, z]) => !(y > 0.12 && Math.abs(z) < 0.12)).sort((a, b) => Math.atan2(a[2], a[1] + 0.02) - Math.atan2(b[2], b[1] + 0.02));
  for (const x of [-0.15, 0.15]) {
    const pts = wrap(x);
    path(g, 'web', pts.map(([a, y, z]) => [a, Math.max(-0.187, y * 1.01), z * 1.012]), 0.036, 0.008, [1, 0, 0]);
    for (const s of [1, -1]) { box(g, 'webDark', 0.044, 0.044, 0.008, x, -0.05, s * 0.2005); box(g, 'web', 0.024, 0.024, 0.004, x, -0.05, s * 0.206); }
  }
  for (const s of [1, -1]) {
    path(g, 'web', [[-0.15, 0.115, s * 0.165], [-0.135, 0.165, s * 0.16], [-0.09, 0.19, s * 0.172], [0, 0.198, s * 0.18], [0.09, 0.19, s * 0.172], [0.135, 0.165, s * 0.16], [0.15, 0.115, s * 0.165]], 0.026, 0.01, [0, 0, 1]);
    rod(g, 'canvasDark', [-0.05, 0.196, s * 0.178], [0.05, 0.196, s * 0.178], 0.034, 0.022, [0, 0, 1], 0.006);
  }
}

// --- air-drop crate: rough planks, battens, iron corners and a lifting sling ---------------------------------------------
{
  const g = 'item_air_crate';
  const at = 0.16;
  box(g, 'batten', 0.74, 0.56, 0.74, 0, at, 0); // the dark that shows between the planks
  const tone = ['plank', 'plankB', 'plankC'];
  range(5).forEach((i) => {
    const y = -0.082 + i * 0.121;
    for (const s of [1, -1]) {
      box(g, tone[(i + (s > 0 ? 0 : 1)) % 3], 0.79, 0.112, 0.03, 0, y, s * 0.382);
      box(g, tone[(i * 2 + (s > 0 ? 1 : 2)) % 3], 0.03, 0.112, 0.76, s * 0.382, y, 0);
    }
    box(g, tone[(i * 2) % 3], 0.79, 0.03, 0.146, 0, 0.449, -0.316 + i * 0.158);
  });
  for (const s of [1, -1]) {
    for (const y of [-0.105, 0.425]) { box(g, 'batten', 0.8, 0.068, 0.022, 0, y, s * 0.405, 0.005); box(g, 'batten', 0.022, 0.068, 0.8, s * 0.405, y, 0, 0.005); }
    // one brace corner to corner on each side
    rod(g, 'batten', [-0.35, -0.07, s * 0.403], [0.35, 0.39, s * 0.403], 0.06, 0.016, [0, 1, 0]);
    for (const t of [1, -1]) {
      box(g, 'batten', 0.062, 0.62, 0.062, s * 0.387, at, t * 0.387, 0.008);
      for (const y of [-0.105, 0.425]) box(g, 'metal_steel', 0.09, 0.05, 0.09, s * 0.375, y, t * 0.375, 0.006);
      box(g, 'metal_alu', 0.014, 0.014, 0.004, s * 0.3, 0.425, t * 0.4175);
      box(g, 'metal_alu', 0.014, 0.014, 0.004, s * 0.3, -0.105, t * 0.4175);
    }
    // the stencil: two worn bars and an "up" arrow, sprayed over the planks
    for (const [w, y] of [[0.22, 0.345], [0.15, 0.29]]) box(g, 'red', w, 0.034, 0.004, -0.2 + w / 2, y, s * 0.3985);
    const u = -0.285;
    quad(g, 'red', [[u - 0.05, 0.3, s * 0.3995], [u + 0.05, 0.3, s * 0.3995], [u, 0.37, s * 0.3995], [u, 0.37, s * 0.3995]], [0, 0, s]);
    box(g, 'red', 0.034, 0.075, 0.004, u, 0.265, s * 0.3985);
  }
  // rope from each top corner to an iron ring, and the packed canopy strapped down beside it
  for (const x of [1, -1]) for (const z of [1, -1]) path(g, 'rope', [[x * 0.37, 0.468, z * 0.37], [x * 0.2, 0.476, z * 0.215], [x * 0.035, 0.482, z * 0.035]], 0.03, 0.026, [0, 1, 0]);
  turned(g, 'metal_steel', 'y', [0, 0.474, 0], [[0, 0.055], [0.012, 0.068], [0.028, 0.055]], 10);
  turned(g, 'rope', 'y', [0, 0.49, 0], [[0, 0.034], [0.014, 0.024]], 8);
}
{
  // the canopy it falls under: ten gores, scalloped at the hem, with a vent at the crown
  const g = 'item_chute';
  const gores = 10, R = 1.545, hem = 3.328, crown = 3.98;
  const prof = [[0.12, 1], [0.42, 0.9], [0.72, 0.64], [0.92, 0.31], [1, 0]];
  const at = (i, k, lift = 0) => {
    const [r, h] = prof[k], mid = i % 2 === 1, a = (i / (gores * 2)) * Math.PI * 2;
    const rad = R * r * (mid ? 0.985 : 1);
    return [Math.cos(a) * rad, hem + (crown - hem) * h + (mid ? 0.045 * Math.sin(r * 2.6) + (k === 4 ? 0.07 : 0) : 0) * (k ? 1 : 0) - lift, Math.sin(a) * rad];
  };
  for (const [inner, lift] of [[false, 0], [true, 0.012]]) for (const i of range(gores)) {
    const v = [], f = [];
    for (const k of range(5)) for (const j of [0, 1, 2]) v.push(at(i * 2 + j, k, lift));
    for (const k of range(4)) for (const j of [0, 1]) f.push([k * 3 + j, k * 3 + j + 1, k * 3 + j + 4, k * 3 + j + 3]);
    sheet(g, i % 2 ? 'canopyB' : 'canopyA', v, f, (p) => (inner ? [-p[0], 2 - p[1], -p[2]] : [p[0], p[1] - 2, p[2]]));
  }
  turned(g, 'canopyB', 'y', [0, 3.955, 0], [[0, 0.16], [0.02, 0.1]], 10);
  // shroud lines gather into four risers at the crate's sling
  for (const i of range(gores)) {
    const top = at(i * 2, 4), a = (i / gores) * Math.PI * 2;
    rod(g, 'rope', top, [Math.cos(a) * 0.12, 1.25, Math.sin(a) * 0.12], 0.018, 0.018);
  }
  turned(g, 'metal_steel', 'y', [0, 1.2, 0], [[0, 0.1], [0.03, 0.14], [0.06, 0.1]], 10);
  for (const x of [1, -1]) for (const z of [1, -1]) rod(g, 'web', [x * 0.06, 1.22, z * 0.06], [x * 0.37, 0.5, z * 0.37], 0.035, 0.012);
}

// --- freight: the same block pallet under every kind of load --------------------------------------------------------------
function pallet(g) {
  for (const z of [-0.385, 0, 0.385]) {
    box(g, 'deckB', 0.9, 0.028, 0.13, 0, -0.126, z);
    for (const x of [-0.385, 0, 0.385]) box(g, 'block', 0.13, 0.082, 0.13, x, -0.071, z);
  }
  range(5).forEach((i) => {
    const x = (i - 2) * 0.192;
    box(g, i % 2 ? 'deckB' : 'deck', 0.132, 0.034, 0.9, x, -0.013, 0, 0.006);
  });
}
const cornerLabel = (g, x, y, z, s) => {
  box(g, 'white', 0.2, 0.14, 0.006, x, y, z);
  box(g, 'pink', 0.2, 0.034, 0.008, x, y + 0.04, z);
  range(3).forEach((i) => box(g, 'ink', 0.08 - i * 0.018, 0.01, 0.008, x - s * (0.045 + i * 0.009), y + 0.002 - i * 0.024, z));
  range(5).forEach((i) => box(g, 'ink', 0.006 + (i % 2) * 0.005, 0.045, 0.008, x + s * (0.02 + i * 0.014), y - 0.028, z));
};
{
  const g = 'item_freight';
  pallet(g);
  // a carton with folded flaps, taped down the seam, corners softened
  const carton = (w, h, d, x, y, z, m, arrow) => {
    box(g, m, w, h, d, x, y, z, 0.009);
    box(g, 'kraftDark', 0.004, 0.003, d - 0.02, x, y + h / 2 + 0.0005, z);
    box(g, 'tape', 0.06, h * 0.32, d + 0.006, x, y + h * 0.345, z);
    if (!arrow) return;
    const f = z + arrow * (d / 2 + 0.003);
    for (const e of [-0.026, 0.026]) {
      const u = x + arrow * (w * 0.32) + e;
      box(g, 'ink', 0.009, 0.05, 0.004, u, y - h * 0.12, f);
      quad(g, 'ink', [[u - 0.017, y - h * 0.12 + 0.022, f + arrow * 0.003], [u + 0.017, y - h * 0.12 + 0.022, f + arrow * 0.003], [u, y - h * 0.12 + 0.046, f + arrow * 0.003], [u, y - h * 0.12 + 0.046, f + arrow * 0.003]], [0, 0, arrow]);
    }
  };
  let m = 0;
  for (const x of [-0.213, 0.213]) for (const z of [-0.213, 0.213]) carton(0.41, 0.3, 0.41, x, 0.155, z, m++ % 3 ? 'kraft' : 'kraftB', Math.sign(z));
  carton(0.84, 0.258, 0.41, 0, 0.436, -0.213, 'kraftB', -1);
  carton(0.4, 0.2, 0.38, -0.2, 0.407, 0.2, 'kraft', 1);
  // a clipboard of paperwork left on the low corner
  askew(g, 'kraftDark', 0.17, 0.008, 0.23, 0.22, 0.314, 0.215, 0.25);
  askew(g, 'white', 0.15, 0.004, 0.2, 0.22, 0.32, 0.22, 0.25);
  askew(g, 'metal_steel', 0.06, 0.012, 0.02, 0.193, 0.322, 0.118, 0.25);
  // polyester straps with crimped buckles
  for (const x of [-0.285, 0.285]) {
    const top = (x < 0) ? [[0.418, 0.0], [0.418, 0.309]] : [[0.422, 0], [0.422, 0.31]];
    path(g, 'strap', [[x, top[0][1], top[0][0]], [x, 0.31, top[1][0]], [x, 0.31, x < 0 ? 0.395 : 0.0]], 0.04, 0.007, [1, 0, 0]);
    path(g, 'strap', [[x, 0.309, -0.003], [x, 0.567, -0.004], [x, 0.567, -0.422], [x, 0, -0.422]], 0.04, 0.007, [1, 0, 0]);
    box(g, 'metal_steel', 0.052, 0.034, 0.012, x, 0.1, 0.425, 0.003);
    box(g, 'metal_steel', 0.052, 0.034, 0.012, x, 0.3, -0.426, 0.003);
  }
  path(g, 'strap', [[-0.285, 0.31, 0.394], [-0.285, 0.51, 0.394], [-0.285, 0.51, 0.0]], 0.04, 0.007, [1, 0, 0]);
  for (const s of [1, -1]) cornerLabel(g, 0, 0.16, s * 0.426, s);
}
{
  // glass: panes on edge in a braced timber frame, corners padded
  const g = 'item_freight_glass';
  pallet(g);
  for (const z of [-0.3, 0.3]) box(g, 'plankC', 0.86, 0.05, 0.09, 0, 0.03, z, 0.006);
  for (const [i, x] of [-0.21, -0.105, 0, 0.105, 0.21].entries()) {
    box(g, 'glass_pane', 0.016, 0.47, 0.74, x, 0.3, 0);
    for (const y of [0.066, 0.534]) box(g, 'paneEdge', 0.02, 0.01, 0.75, x, y, 0);
    for (const z of [-0.372, 0.372]) box(g, 'paneEdge', 0.02, 0.47, 0.01, x, 0.3, z);
    if (i < 4) for (const z of [-0.3, 0.3]) for (const y of [0.085, 0.51]) box(g, 'foam', 0.08, 0.06, 0.08, x + 0.0525, y, z);
  }
  for (const s of [1, -1]) {
    for (const z of [-0.3, 0.3]) {
      box(g, 'plank', 0.045, 0.55, 0.075, s * 0.265, 0.28, z, 0.006);
      rod(g, 'plankB', [s * 0.42, 0.02, z], [s * 0.285, 0.4, z], 0.045, 0.05, [1, 0, 0]);
      box(g, 'metal_alu', 0.006, 0.016, 0.016, s * 0.29, 0.5, z);
    }
    box(g, 'plankC', 0.03, 0.085, 0.8, s * 0.3, 0.32, 0, 0.005);
    box(g, 'plankC', 0.6, 0.06, 0.05, 0, 0.541, s * 0.3, 0.006);
    // red wine-glass sign on a white card
    const f = s * 0.392;
    box(g, 'plankC', 0.6, 0.18, 0.024, 0, 0.3, s * 0.392, 0.005);
    box(g, 'white', 0.3, 0.15, 0.006, 0, 0.3, f + s * 0.014);
    const p = (u, v) => [u, 0.3 + v, f + s * 0.0185];
    quad(g, 'red', [p(-0.032, 0.055), p(0.032, 0.055), p(0.014, 0.004), p(-0.014, 0.004)], [0, 0, s]);
    box(g, 'red', 0.008, 0.05, 0.004, 0, 0.283, f + s * 0.018); box(g, 'red', 0.044, 0.009, 0.004, 0, 0.256, f + s * 0.018);
    for (const e of [-1, 1]) box(g, 'red', 0.05, 0.12, 0.003, e * 0.115, 0.3, f + s * 0.0175);
  }
}
{
  // steel: short girders stacked flange to flange, painted ends, chained down
  const g = 'item_freight_steel';
  pallet(g);
  const beam = (x, y, m, L = 0.88) => {
    const w = 0.084, t = 0.014, h = 0.077;
    const out = [[-w, -h], [w, -h], [w, -h + t * 1.6], [t * 0.7, -h + t * 2.2], [t * 0.7, h - t * 2.2], [w, h - t * 1.6], [w, h], [-w, h], [-w, h - t * 1.6], [-t * 0.7, h - t * 2.2], [-t * 0.7, -h + t * 2.2], [-w, -h + t * 1.6]];
    loft(g, m, [-L / 2, L / 2].map((z) => out.map(([u, v]) => [x + u, y + v, z])));
    for (const s of [1, -1]) { box(g, 'beamEnd', w * 2 + 0.004, 0.02, 0.05, x, y + h - 0.009, s * (L / 2 - 0.028)); box(g, 'beamEnd', 0.024, 0.11, 0.05, x, y, s * (L / 2 - 0.028)); }
  };
  [-0.27, -0.09, 0.09, 0.27].forEach((x, i) => beam(x, 0.087, i % 2 ? 'metal_beam' : 'metal_beamLit'));
  for (const z of [-0.25, 0.25]) box(g, 'block', 0.74, 0.034, 0.06, 0, 0.183, z);
  [-0.18, 0, 0.18].forEach((x, i) => beam(x, 0.279, i % 2 ? 'metal_beamLit' : 'metal_beam', 0.84));
  for (const z of [-0.25, 0.25]) box(g, 'block', 0.54, 0.034, 0.06, 0, 0.375, z);
  [-0.09, 0.09].forEach((x, i) => beam(x, 0.471, i % 2 ? 'metal_beam' : 'metal_beamLit', 0.8));
  for (const z of [-0.14, 0.14]) {
    path(g, 'strap', [[-0.4, 0, z], [-0.366, 0.17, z], [-0.276, 0.36, z], [-0.186, 0.556, z], [0.186, 0.556, z], [0.276, 0.36, z], [0.366, 0.17, z], [0.4, 0, z]], 0.045, 0.01, [0, 0, 1]);
    box(g, 'metal_steel', 0.09, 0.02, 0.06, 0.02, 0.561, z, 0.005);
  }
  box(g, 'white', 0.13, 0.004, 0.09, -0.27, 0.168, 0.33); box(g, 'red', 0.13, 0.006, 0.02, -0.27, 0.169, 0.36);
}
{
  // ice cream: a cold box with tubs of the day on top
  const g = 'item_freight_icecream';
  pallet(g);
  box(g, 'ice', 0.84, 0.27, 0.84, 0, 0.14, 0, 0.022);
  box(g, 'iceShade', 0.8, 0.02, 0.8, 0, 0.011, 0);
  box(g, 'rubber', 0.85, 0.012, 0.85, 0, 0.226, 0);
  box(g, 'ice', 0.86, 0.045, 0.86, 0, 0.256, 0, 0.012);
  for (const s of [1, -1]) {
    range(3).forEach((i) => box(g, ['berry', 'vanilla', 'mint'][i], 0.842, 0.02, 0.005, 0, 0.09 - i * 0.022, s * 0.4215));
    range(3).forEach((i) => box(g, ['berry', 'vanilla', 'mint'][i], 0.005, 0.02, 0.842, s * 0.4215, 0.09 - i * 0.022, 0));
    for (const x of [-0.24, 0.24]) box(g, 'metal_steel', 0.05, 0.08, 0.014, x, 0.226, s * 0.43, 0.003);
    // a snowflake on a blue panel
    box(g, 'blue', 0.13, 0.1, 0.006, 0, 0.155, s * 0.422);
    for (const i of range(3)) { const a = i * Math.PI / 3, c = Math.cos(a) * 0.036, n = Math.sin(a) * 0.036; rod(g, 'white', [-c, 0.155 - n, s * 0.4265], [c, 0.155 + n, s * 0.4265], 0.009, 0.003, [0, 0, 1]); }
  }
  const lids = ['berry', 'mint', 'vanilla', 'choc'];
  const tub = (x, y, z, i) => {
    turned(g, i % 2 ? 'white' : 'foam', 'y', [x, y, z], [[0, 0.098], [0.1, 0.112]], 9);
    turned(g, lids[i % 4], 'y', [x, y + 0.028, z], [[0, 0.1045], [0.04, 0.1095]], 9);
    turned(g, lids[i % 4], 'y', [x, y + 0.098, z], [[0, 0.12], [0.024, 0.12], [0.03, 0.108]], 9);
  };
  range(9).forEach((i) => tub(-0.255 + (i % 3) * 0.255, 0.279, -0.255 + Math.floor(i / 3) * 0.255, i + Math.floor(i / 3)));
  for (const [i, [x, z]] of [[-0.255, -0.255], [0, -0.255], [0.255, -0.255], [-0.255, 0]].entries()) tub(x, 0.41, z, i + 2);
  // twine keeps the tubs together
  for (const z of [-0.255]) path(g, 'strap', [[-0.435, 0.03, z], [-0.435, 0.28, z], [-0.38, 0.54, z], [-0.33, 0.548, z], [0.33, 0.548, z], [0.38, 0.54, z], [0.435, 0.28, z], [0.435, 0.03, z]], 0.034, 0.008, [0, 0, 1]);
}
{
  // solvents: four ribbed steel drums, strapped, with flame diamonds
  const g = 'item_freight_drums';
  pallet(g);
  const R = 0.196;
  for (const [i, [x, z]] of [[-0.212, -0.212], [0.212, -0.212], [-0.212, 0.212], [0.212, 0.212]].entries()) {
    const m = i === 1 ? 'gloss_drumB' : 'gloss_drum', lit = i === 1 ? 'gloss_drumBLit' : 'gloss_drumLit';
    turned(g, m, 'y', [x, 0.004, z], [[0, R], [0.018, R + 0.008], [0.03, R - 0.004], [0.165, R - 0.004], [0.178, R + 0.007], [0.191, R - 0.004], [0.345, R - 0.004], [0.358, R + 0.007], [0.371, R - 0.004], [0.522, R - 0.004]], 12);
    turned(g, 'metal_steel', 'y', [x, 0.524, z], [[0, R - 0.004], [0.004, R + 0.008], [0.022, R + 0.008], [0.026, R - 0.012]], 12);
    turned(g, lit, 'y', [x, 0.548, z], [[0, R - 0.02], [0.005, R - 0.022]], 12);
    turned(g, 'rubber', 'y', [x + 0.1, 0.55, z + 0.05], [[0, 0.03], [0.018, 0.026]], 8);
    turned(g, 'metal_alu', 'y', [x - 0.11, 0.55, z - 0.03], [[0, 0.018], [0.012, 0.015]], 6);
    // each drum shows its label outwards
    for (const [dx, dz] of [[Math.sign(x), 0], [0, Math.sign(z)]]) {
      const p = (u, v, k) => (dx ? [x + dx * (R + k), 0.27 + v, z + u] : [x + u, 0.27 + v, z + dz * (R + k)]);
      const dir = [dx, 0, dz];
      quad(g, 'hazard', [p(-0.075, 0, 0.004), p(0, -0.075, 0.004), p(0.075, 0, 0.004), p(0, 0.075, 0.004)], dir);
      quad(g, 'ink', [p(-0.03, -0.018, 0.007), p(0, -0.036, 0.007), p(0.03, -0.018, 0.007), p(0.004, 0.042, 0.007)], dir);
      quad(g, 'hazard', [p(-0.01, -0.018, 0.01), p(0, -0.028, 0.01), p(0.012, -0.018, 0.01), p(0.002, 0.008, 0.01)], dir);
    }
  }
  // one strap round all four
  const c = 0.33, o = 0.426;
  path(g, 'strap', [[-c, 0.43, -o], [c, 0.43, -o], [o, 0.43, -c], [o, 0.43, c], [c, 0.43, o], [-c, 0.43, o], [-o, 0.43, c], [-o, 0.43, -c], [-c, 0.43, -o]], 0.04, 0.008, [0, 1, 0]);
  box(g, 'metal_steel', 0.06, 0.055, 0.014, 0.05, 0.43, 0.43, 0.003);
}
{
  // bullion: two banded strongboxes under an open tray of bars
  const g = 'item_freight_bullion';
  pallet(g);
  for (const s of [1, -1]) {
    const x = s * 0.212;
    box(g, 'safe', 0.4, 0.25, 0.82, x, 0.13, 0, 0.012);
    box(g, 'safeDark', 0.412, 0.014, 0.832, x, 0.2, 0);
    for (const z of [-0.27, 0.27]) { box(g, 'metal_steel', 0.418, 0.262, 0.05, x, 0.132, z, 0.005); }
    for (const t of [1, -1]) {
      box(g, 'metal_steel', 0.07, 0.09, 0.012, x, 0.19, t * 0.414, 0.003);
      box(g, 'metal_gold', 0.044, 0.04, 0.02, x, 0.142, t * 0.42, 0.005);
      for (const e of [-0.12, 0.12]) box(g, 'metal_alu', 0.02, 0.02, 0.006, x + e, 0.07, t * 0.4125);
      box(g, 'white', 0.09, 0.055, 0.005, x - 0.12, 0.13, t * 0.4125); box(g, 'red', 0.09, 0.012, 0.006, x - 0.12, 0.146, t * 0.413);
    }
  }
  // tray
  box(g, 'plankB', 0.7, 0.024, 0.62, 0, 0.274, 0);
  for (const s of [1, -1]) { box(g, 'plank', 0.72, 0.09, 0.024, 0, 0.312, s * 0.31, 0.005); box(g, 'plankC', 0.024, 0.09, 0.6, s * 0.348, 0.312, 0, 0.005); }
  const bar = (x, y, z, along, m) => {
    const [w, d] = along ? [0.2, 0.09] : [0.09, 0.2];
    loft(g, m, [[w, d, -0.033], [w - 0.03, d - 0.03, 0.033]].map(([a, b, dy]) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + i * a / 2, y + dy, z + j * b / 2])));
  };
  const gold = (n) => (n % 3 === 1 ? 'metal_goldDark' : 'metal_gold');
  for (const i of range(3)) for (const j of range(6)) bar((i - 1) * 0.212, 0.32, (j - 2.5) * 0.096, true, gold(i + j));
  for (const i of range(6)) for (const j of range(2)) bar((i - 2.5) * 0.096, 0.388, (j - 0.5) * 0.212, false, gold(i + j * 2));
  for (const i of range(2)) for (const j of range(4)) bar((i - 0.5) * 0.212, 0.456, (j - 1.5) * 0.096, true, gold(i * 2 + j));
  for (const i of range(3)) bar((i - 1) * 0.096, 0.524, 0, false, gold(i + 2));
  for (const z of [-0.05, 0.05]) box(g, 'strap', 0.3, 0.008, 0.022, 0, 0.5625, z);
}

// --- e-waste bag: a tied bin bag with something square in it ------------------------------------------------------------
{
  const g = 'item_scrap_bag';
  const seg = 14;
  // uneven bulges round the bag; the creases run up into the neck
  const bulge = (i, k) => 1 + 0.055 * Math.sin(i * 2.7 + k * 1.3) + (i % 2 ? -0.035 : 0.03) * (0.6 + k * 0.32) + (i === 3 || i === 4 ? 0.05 : 0);
  const rows = [[-0.179, 0.17], [-0.15, 0.235], [-0.06, 0.272], [0.05, 0.262], [0.14, 0.2], [0.21, 0.115], [0.25, 0.046]];
  const ring = ([y, r], k) => range(seg).map((i) => {
    const a = (i / seg) * Math.PI * 2, b = r * bulge(i, k);
    return [Math.cos(a) * b * 1.01, y + (k > 0 && k < 5 ? 0.012 * Math.sin(i * 1.9 + k) : 0), Math.sin(a) * b * 0.85];
  });
  loft(g, 'gloss_bag', rows.map(ring));
  // stretched highlights along a few creases
  for (const i of [1, 5, 8, 11]) {
    const v = [2, 3, 4, 5].flatMap((k) => { const r = ring(rows[k], k), p = r[i], q = r[(i + 1) % seg], w = 0.5; return [p, p.map((c, n) => c + (q[n] - c) * w)].map(([x, y, z]) => [x * 1.012, y + 0.003, z * 1.012]); });
    sheet(g, i % 2 ? 'gloss_bagLit' : 'gloss_bagDark', v, [[0, 1, 3, 2], [2, 3, 5, 4], [4, 5, 7, 6]], (p) => [p[0], 0.05, p[2]]);
  }
  // tied neck and the ruffle above it
  turned(g, 'tie', 'y', [0, 0.243, 0], [[0, 0.05], [0.012, 0.056], [0.026, 0.05]], 8);
  rod(g, 'tie', [0.03, 0.256, 0.04], [0.085, 0.215, 0.075], 0.02, 0.006);
  rod(g, 'tie', [-0.01, 0.256, 0.05], [-0.03, 0.2, 0.105], 0.02, 0.006);
  const ruff = (y, r, j) => range(10).map((i) => { const a = (i / 10) * Math.PI * 2, b = r * (i % 2 ? 0.72 : 1.1); return [Math.cos(a) * b, y + (i % 2 ? 0 : j) , Math.sin(a) * b]; });
  loft(g, 'gloss_bagDark', [ruff(0.262, 0.04, 0), ruff(0.31, 0.068, 0), ruff(0.352, 0.1, 0.028)]);
  // a circuit board through a split, and a dead monitor's plug
  const split = [0.199, 0.055, 0.146];
  quad(g, 'lining', [[0.13, -0.02, 0.205], [0.262, -0.012, 0.108], [0.245, 0.125, 0.105], [0.128, 0.118, 0.19]].map(([x, y, z]) => [x * 1.005, y, z * 1.005]), [1, 0, 1]);
  askew(g, 'board', 0.115, 0.1, 0.012, split[0], split[1], split[2] + 0.018, 0.92);
  askew(g, 'metal_gold', 0.1, 0.012, 0.016, split[0], split[1] + 0.052, split[2] + 0.018, 0.92);
  askew(g, 'ink', 0.036, 0.036, 0.024, split[0] + 0.008, split[1] + 0.004, split[2] + 0.026, 0.92);
  path(g, 'cord', [[-0.03, 0.25, 0.045], [-0.09, 0.2, 0.125], [-0.125, 0.11, 0.205], [-0.13, 0.03, 0.226]], 0.014, 0.014);
  box(g, 'cord', 0.034, 0.042, 0.026, -0.13, 0.012, 0.222, 0.005);
  for (const e of [-0.008, 0.008]) box(g, 'metal_alu', 0.005, 0.024, 0.008, -0.13 + e, -0.018, 0.222);
}

await ba.asset.export(await finish(params.out));
