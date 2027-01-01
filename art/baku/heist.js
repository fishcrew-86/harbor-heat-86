// The Gem Exchange robbery's props (#558). Rebuild one (kind: drill, safe, alarmBox, breakerBox, wireCutters or jewelryBag) from the repo root:
//   ba --session heist script --params '{"kind":"drill","out":"<abs path>/src/assets/models/drill.glb"}' art/baku/heist.js
// Fronts face +Z and bases stand on y = 0, except the alarm and breaker boxes, whose backs are on z = 0 with their middles at y = 0, and the
// wire cutters (kind wireCutters): jaws meet at the origin, handles along +y, halves `left` and `right` turn about z at y = 0.045.
// storeHeistFx.ts moves these by name: drill `bit` and `chuck` (about z), safe `door` (about y, hinged at its left edge) and
// `dial` (about z), alarm box `lid` (about y), breaker box `door` (about y, hinged at its left edge, modelled shut), `lever` (about x,
// modelled up, which is on) and `lock` (shown once the guards have locked it).
import { kit } from './kit.js';
await ba.session.reset({});
const { box, turned, rod, path, pivot, finish } = kit({
  yellow: 0xe8a81c, black: 0x1b1d22, dark: 0x34383f, steel: 0x8f989f, bright: 0xc9d0d4, red: 0xc93a2b, green: 0x3c5b4c,
  brass: 0xc9a55a, cream: 0xe6dcc4, blue: 0x2f6fae, canvas: 0x2a3140, strap: 0x151922, gem: 0x6fe0ff, rose: 0xff5b86, gold: 0xf2c24a,
});

const KINDS = {
  /** A thermal drill clamped to a door: motor behind, bit reaching forward to z = 0.42 where the safe's face is */
  drill() {
    const b = (mat, ...a) => box('frame', mat, ...a);
    for (const x of [-0.2, 0.2]) {
      b('dark', 0.05, 0.62, 0.05, x, 0.31, 0.3, 0.006);           // the jig's uprights
      b('red', 0.11, 0.07, 0.06, x, 0.62, 0.36, 0.01);             // magnetic feet on the safe
      b('red', 0.11, 0.07, 0.06, x, 0.1, 0.36, 0.01);
      b('steel', 0.035, 0.035, 0.46, x, 0.36, 0.1, 0.005);         // rails the motor slides on
    }
    b('dark', 0.46, 0.05, 0.05, 0, 0.62, 0.3, 0.006);
    b('dark', 0.46, 0.05, 0.05, 0, 0.1, 0.3, 0.006);
    b('yellow', 0.3, 0.26, 0.3, 0, 0.36, -0.06, 0.035);            // motor housing
    b('black', 0.31, 0.05, 0.24, 0, 0.36, -0.06, 0.008);
    for (let i = 0; i < 5; i++) b('black', 0.2, 0.014, 0.01, 0, 0.27 + i * 0.03, -0.215);
    turned('frame', 'dark', 'z', [0, 0.36, 0.08], [[0, 0.11], [0.05, 0.1], [0.08, 0.065]], 16);
    b('black', 0.06, 0.2, 0.08, 0, 0.13, -0.1, 0.015);             // grip and trigger
    b('red', 0.03, 0.06, 0.03, 0, 0.19, -0.045, 0.006);
    b('dark', 0.3, 0.17, 0.1, 0, 0.6, -0.1, 0.012, -0.35);         // control head, tilted up at you
    b('dark', 0.05, 0.12, 0.05, 0, 0.52, -0.09, 0.006);             // its stalk
    path('frame', 'black', [[0.15, 0.4, -0.16], [0.24, 0.3, -0.22], [0.26, 0.1, -0.2], [0.2, 0.02, -0.1]], 0.016);
    pivot('chuck', 0, 0.36, 0.17);
    turned('chuck', 'steel', 'z', [0, 0.36, 0.15], [[0, 0.055], [0.05, 0.055], [0.09, 0.032]], 8);
    for (let i = 0; i < 3; i++) {
      const a = (i * 2 * Math.PI) / 3;
      box('chuck', 'dark', 0.022, 0.022, 0.05, Math.cos(a) * 0.055, 0.36 + Math.sin(a) * 0.055, 0.175);
    }
    pivot('bit', 0, 0.36, 0.3);
    turned('bit', 'bright', 'z', [0, 0.36, 0.23], [[0, 0.017], [0.18, 0.017], [0.2, 0.003]], 8);
    // two raised flutes winding round it, wide enough to see turning from across the room
    for (const start of [0, Math.PI]) for (let i = 0; i < 12; i++) {
      const p = (k) => { const a = start + k * 0.85; return [Math.cos(a) * 0.024, 0.36 + Math.sin(a) * 0.024, 0.235 + k * 0.0145]; };
      rod('bit', i % 2 ? 'yellow' : 'dark', p(i), p(i + 1), 0.018, 0.014);
    }
  },
  /** 0.9 wide, 1.1 high, 0.9 deep, with a real inside behind the door */
  safe() {
    const b = (mat, ...a) => box('frame', mat, ...a);
    b('green', 0.08, 1.02, 0.8, -0.41, 0.57, -0.05, 0.01);
    b('green', 0.08, 1.02, 0.8, 0.41, 0.57, -0.05, 0.01);
    b('green', 0.9, 0.08, 0.8, 0, 1.06, -0.05, 0.012);
    b('green', 0.9, 0.08, 0.8, 0, 0.1, -0.05, 0.012);
    b('green', 0.76, 0.92, 0.06, 0, 0.58, -0.42);
    b('dark', 0.74, 0.02, 0.6, 0, 0.62, -0.1);                      // shelf
    b('green', 0.74, 0.9, 0.01, 0, 0.58, -0.385);
    for (const x of [-0.36, 0.36]) for (const z of [-0.36, 0.26]) turned('frame', 'black', 'y', [x, 0, z], [[0, 0.05], [0.06, 0.05]], 10);
    pivot('door', -0.43, 0.58, 0.36);
    box('door', 'green', 0.86, 0.98, 0.1, 0, 0.58, 0.4, 0.015);
    box('door', 'dark', 0.66, 0.78, 0.05, 0, 0.58, 0.33, 0.01);     // the plug that seats inside the frame
    box('door', 'brass', 0.74, 0.015, 0.012, 0, 0.98, 0.452);
    box('door', 'brass', 0.74, 0.015, 0.012, 0, 0.18, 0.452);
    for (const x of [-0.365, 0.365]) box('door', 'brass', 0.015, 0.815, 0.012, x, 0.58, 0.452);
    for (const y of [0.3, 0.58, 0.86]) turned('door', 'steel', 'x', [0.31, y, 0.33], [[0, 0.025], [0.1, 0.025]], 8); // bolts
    for (const y of [0.3, 0.86]) turned('door', 'steel', 'y', [-0.44, y - 0.07, 0.42], [[0, 0.03], [0.14, 0.03]], 10); // hinges
    box('door', 'brass', 0.3, 0.09, 0.012, 0, 0.86, 0.455, 0.004);
    rod('door', 'bright', [0.2, 0.42, 0.5], [0.2, 0.62, 0.5], 0.03, 0.03);
    turned('door', 'bright', 'z', [0.2, 0.58, 0.45], [[0, 0.035], [0.05, 0.03]], 10);
    pivot('dial', -0.05, 0.56, 0.46);
    turned('dial', 'black', 'z', [-0.05, 0.56, 0.45], [[0, 0.095], [0.02, 0.095], [0.03, 0.05], [0.065, 0.045]], 20);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      box('dial', 'cream', 0.012, 0.012, 0.004, -0.05 + Math.cos(a) * 0.078, 0.56 + Math.sin(a) * 0.078, 0.472);
    }
  },
  /** A wall box 0.42 x 0.56, wires behind the lid */
  alarmBox() {
    const b = (mat, ...a) => box('frame', mat, ...a);
    b('dark', 0.42, 0.56, 0.02, 0, 0, 0.01);
    for (const x of [-0.2, 0.2]) b('cream', 0.02, 0.56, 0.14, x, 0, 0.07);
    for (const y of [-0.27, 0.27]) b('cream', 0.42, 0.02, 0.14, 0, y, 0.07);
    b('steel', 0.05, 0.5, 0.05, 0, 0.52, 0.03);                     // conduit up the wall
    b('green', 0.36, 0.36, 0.008, 0, 0.0, 0.024);                   // the board the wires cross in front of
    b('dark', 0.36, 0.055, 0.05, 0, 0.222, 0.045, 0.004);           // sockets, one for each thing it feeds (#888)
    b('black', 0.36, 0.045, 0.045, 0, -0.226, 0.043, 0.004);        // terminals: the wires end here, bare just above
    for (let i = 0; i < 8; i++) {
      const x = (i - 3.5) * 0.042;
      turned('frame', 'bright', 'y', [x, 0.178, 0.05], [[0, 0.013], [0.018, 0.013]], 12);
      b('brass', 0.03, 0.024, 0.012, x, -0.222, 0.069, 0.003);
      turned('frame', 'dark', 'z', [x, -0.222, 0.075], [[0, 0.007], [0.002, 0.007]], 10);
      turned('frame', 'bright', 'y', [x, -0.204, 0.05], [[0, 0.013], [0.01, 0.011]], 12);
    }
    pivot('lid', -0.21, 0, 0.14);
    box('lid', 'cream', 0.42, 0.56, 0.018, 0, 0, 0.15, 0.005);
    box('lid', 'red', 0.34, 0.12, 0.006, 0, 0.17, 0.161);
    for (let i = 0; i < 4; i++) box('lid', 'dark', 0.2, 0.012, 0.006, 0, -0.06 - i * 0.04, 0.161);
    turned('lid', 'steel', 'z', [0.16, -0.02, 0.158], [[0, 0.022], [0.012, 0.022]], 10);
  },
  /** A building's breaker box (#798), 0.5 x 0.72: two rows of switches behind its door, the main lever on its right side */
  breakerBox() {
    const b = (mat, ...a) => box('frame', mat, ...a);
    b('dark', 0.47, 0.69, 0.066, 0, 0, 0.033);                                      // thick enough to cover any trim on the wall
    for (const x of [-0.24, 0.24]) b('steel', 0.02, 0.72, 0.16, x, 0, 0.08);
    for (const y of [-0.35, 0.35]) b('steel', 0.5, 0.02, 0.16, 0, y, 0.08);
    for (const x of [-0.13, 0.13]) b('steel', 0.055, 0.45, 0.055, x, 0.58, 0.05);   // conduits up the wall
    b('steel', 0.055, 0.5, 0.055, 0, -0.6, 0.05);
    b('cream', 0.4, 0.6, 0.02, 0, 0, 0.06);                                         // the dead front the switches stand in
    for (let i = 0; i < 14; i++) {
      const x = i % 2 ? 0.075 : -0.075, y = 0.15 - Math.floor(i / 2) * 0.062;
      b('black', 0.12, 0.05, 0.03, x, y, 0.082, 0.003);
      b('bright', 0.03, 0.02, 0.024, x + (i % 2 ? -0.025 : 0.025), y, 0.104, 0.003);
      b('yellow', 0.022, 0.034, 0.004, x + (i % 2 ? 0.085 : -0.085), y, 0.071);     // the circuits' labels
    }
    b('red', 0.26, 0.04, 0.03, 0, 0.212, 0.082, 0.004);
    turned('frame', 'black', 'z', [0, 0.268, 0.068], [[0, 0.027], [0.016, 0.025]], 16); // the lamp's seat
    pivot('door', -0.25, 0, 0.16);
    box('door', 'steel', 0.5, 0.72, 0.016, 0, 0, 0.168, 0.004);
    box('door', 'yellow', 0.24, 0.24, 0.006, 0, 0.12, 0.178);                       // HIGH VOLTAGE, as a bolt on a yellow plate
    rod('door', 'black', [0.045, 0.205, 0.182], [-0.035, 0.115, 0.182], 0.034, 0.006, [0, 0, 1], 0);
    rod('door', 'black', [-0.04, 0.12, 0.182], [0.045, 0.125, 0.182], 0.03, 0.006, [0, 0, 1], 0);
    rod('door', 'black', [0.04, 0.13, 0.182], [-0.045, 0.035, 0.182], 0.034, 0.006, [0, 0, 1], 0);
    box('door', 'dark', 0.03, 0.09, 0.02, 0.2, -0.08, 0.184, 0.004);
    // the main lever: a yoke on the right side with a red grip
    b('dark', 0.05, 0.3, 0.1, 0.275, 0, 0.08, 0.006);
    pivot('lever', 0.32, 0, 0.08);
    turned('lever', 'steel', 'x', [0.3, 0, 0.08], [[0, 0.035], [0.04, 0.035]], 16);
    rod('lever', 'steel', [0.325, 0, 0.08], [0.325, 0.16, 0.15], 0.022, 0.03, [1, 0, 0], 0.003);
    rod('lever', 'red', [0.325, 0.14, 0.141], [0.325, 0.25, 0.189], 0.04, 0.045, [1, 0, 0], 0.01);
    pivot('lock', 0.2, -0.08, 0.2);
    box('lock', 'brass', 0.075, 0.065, 0.03, 0.2, -0.13, 0.21, 0.006);
    for (const x of [0.178, 0.222]) rod('lock', 'bright', [x, -0.1, 0.21], [x, -0.065, 0.21], 0.01, 0.01, [0, 0, 1], 0.002);
    box('lock', 'bright', 0.054, 0.01, 0.01, 0.2, -0.063, 0.21, 0.002);
  },
  wireCutters() {
    for (const [half, d] of [['left', -1], ['right', 1]]) {
      pivot(half, 0, 0.045, 0);
      const r = (mat, a, b, w, t) => rod(half, mat, a, b, w, t, [1, 0, 0], 0.002);
      r('bright', [d * 0.004, 0, d * 0.002], [d * 0.013, 0.03, d * 0.002], 0.009, 0.012);
      r('bright', [d * 0.013, 0.028, d * 0.002], [d * 0.005, 0.056, d * 0.002], 0.02, 0.012);
      r('red', [d * 0.006, 0.054, 0], [d * 0.02, 0.09, 0], 0.014, 0.014);
      r('red', [d * 0.02, 0.088, 0], [d * 0.021, 0.15, 0], 0.014, 0.014);
      r('red', [d * 0.021, 0.148, 0], [d * 0.014, 0.19, 0], 0.013, 0.013);
    }
    turned('right', 'dark', 'z', [0, 0.045, -0.011], [[0, 0.009], [0.022, 0.009]], 12);
  },
  /** An open-topped holdall, 0.62 long, with trays and stones showing */
  jewelryBag() {
    const b = (mat, ...a) => box('frame', mat, ...a);
    b('canvas', 0.62, 0.26, 0.36, 0, 0.14, 0, 0.05);
    for (const z of [-0.15, 0.15]) b('canvas', 0.56, 0.08, 0.05, 0, 0.29, z, 0.018);
    for (const x of [-0.27, 0.27]) b('canvas', 0.05, 0.08, 0.3, x, 0.29, 0, 0.018);
    b('strap', 0.05, 0.28, 0.372, -0.15, 0.14, 0, 0.006);
    b('strap', 0.05, 0.28, 0.372, 0.15, 0.14, 0, 0.006);
    for (const z of [-0.17, 0.17]) {
      rod('frame', 'strap', [-0.15, 0.27, z], [-0.1, 0.42, z * 0.7], 0.035, 0.014);
      rod('frame', 'strap', [0.15, 0.27, z], [0.1, 0.42, z * 0.7], 0.035, 0.014);
      rod('frame', 'strap', [-0.1, 0.42, z * 0.7], [0.1, 0.42, z * 0.7], 0.035, 0.014);
    }
    b('gold', 0.42, 0.02, 0.2, 0, 0.3, 0, 0.004);
    b('blue', 0.4, 0.02, 0.18, 0, 0.315, 0);
    const stones = [[-0.15, 'gem'], [-0.08, 'gold'], [0, 'rose'], [0.08, 'gem'], [0.15, 'gold']];
    for (const [i, [x, m]] of stones.entries()) turned('frame', m, 'y', [x, 0.325, i % 2 ? 0.04 : -0.04], [[0, 0.012], [0.02, 0.032], [0.034, 0.02]], 6);
    for (const x of [-0.11, 0.05]) turned('frame', 'gold', 'y', [x, 0.325, 0.02], [[0, 0.03], [0.012, 0.03]], 10);
  },
};
KINDS[params.kind]();
await ba.asset.export(await finish(params.out));
