// Gun models (#331). Rebuild one (kind: pistol, smg, bolt_rifle, shotgun, assault_rifle or machine_gun) from the repo root:
//   ba --session guns script --params '{"kind":"pistol","out":"<abs path>/src/assets/models/gun_pistol.glb"}' art/baku/guns.js
// Coordinates are the GAME's: x to the holder's left (cases eject to -x), y up, z towards the target, in metres. The hand
// wraps the origin: every grip fills about y -0.08..0.02, z -0.095..0.015, so all six sit in the hand the same way.
// Moving parts are their own objects with their origin on the hinge, for the game to move by name: slide, bolt and pump
// run along z; trigger, hammer and bipod_* turn about x; mag drops out. `suppressor` screws onto the barrel.
// Parts you can buy (#955), hidden until fitted: `mag_big` takes the place of `mag`, `sight` is a tube red dot and `grip` a
// front grip (rubber grips on the pistol). The SMG's `strap` makes way for its grip.
// `muzzle` and `muzzle_suppressed` are empty points where the shot leaves.
await ba.session.reset({});
for (const o of Array.from(D.objects)) D.objects.remove(o);
const S = params.kind === 'pistol' ? 1.14 : 1; // the pistol is a little oversized so it reads from the chase camera
const V = (x, y, z) => [x * S, -z * S, y * S];
const PAL = { steel: 0x77818e, frame: 0x4a525e, black: 0x343941, bright: 0xa9b1ba, wood: 0x775139, walnut: 0x553a2b, olive: 0x5c6440, brass: 0xc99a3c, red: 0xb83227, web: 0x7d6a48, lens: 0x4f8fb0, bore: 0x0b0c0e, dot: 0xff2a1c, glass: 0xc96a4a };
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const mats = {};
for (const [n, h] of Object.entries(PAL)) {
  const m = D.materials.new(n); m.use_nodes = true;
  const rgb = [lin(h >> 16 & 255), lin(h >> 8 & 255), lin(h & 255), 1];
  m.node_tree.nodes.get('Principled BSDF').inputs.get('Base Color').default_value = rgb;
  m.diffuse_color = rgb; mats[n] = m;
}
const groups = {}, pivots = {}, points = {};
const range = (n) => [...Array(n).keys()];
let count = 0;
/** Closed skin through rings of points that all have the same count */
function loft(group, mat, rings, bevel = 0) {
  const n = rings[0].length, f = [range(n), range(n).map((i) => (rings.length - 1) * n + i)];
  for (let r = 0; r + 1 < rings.length; r++) for (const i of range(n)) { const j = (i + 1) % n; f.push([r * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i]); }
  const name = `p${count++}`, me = D.meshes.new(name);
  me.from_pydata(rings.flat().map((v) => V(...v)), [], f);
  me.update();
  const ob = D.objects.new(name, me);
  me.materials.append(mats[mat]);
  C.scene.collection.objects.link(ob);
  if (bevel) { const b = ob.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 1; b.limit_method = 'ANGLE'; b.angle_limit = 0.5; }
  (groups[group] ??= []).push(ob);
  return ob;
}
/** Extrude a (z, y) side outline across the gun, from x0 to x1 */
const prism = (g, m, outline, x0, x1, bevel = 0) => loft(g, m, [x0, x1].map((x) => outline.map(([z, y]) => [x, y, z])), bevel);
/** Box from z0..z1 and y0..y1, w wide and centred on x */
const box = (g, m, z0, z1, y0, y1, w, bevel = 0, x = 0) => prism(g, m, [[z0, y0], [z1, y0], [z1, y1], [z0, y1]], x - w / 2, x + w / 2, bevel);
/** Round part along z: [z, radius] pairs about (x, y) */
const tube = (g, m, y, profile, seg = 12, x = 0) => loft(g, m, profile.map(([z, r]) => range(seg).map((i) => { const a = ((i + 0.5) / seg) * Math.PI * 2; return [x + Math.cos(a) * r, y + Math.sin(a) * r, z]; })));
/** Round part across the gun, from x0 to x1 about (z, y) */
const pin = (g, m, z, y, r, x0, x1, seg = 8) => prism(g, m, range(seg).map((i) => { const a = ((i + 0.5) / seg) * Math.PI * 2; return [z + Math.cos(a) * r, y + Math.sin(a) * r]; }), x0, x1);
/** Flat strip bent through (z, y) points, t thick: trigger guards, handles, wire stocks */
function strip(g, m, pts, t, w, x = 0) {
  const side = (s) => pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] - (b[1] - a[1]) / l * s, p[1] + (b[0] - a[0]) / l * s];
  });
  const up = side(t / 2), dn = side(-t / 2);
  loft(g, m, pts.map((_, i) => [[x - w / 2, up[i][1], up[i][0]], [x + w / 2, up[i][1], up[i][0]], [x + w / 2, dn[i][1], dn[i][0]], [x - w / 2, dn[i][1], dn[i][0]]]));
}
/** Both sides of the gun */
const both = (f) => { f(1); f(-1); };
const pivot = (g, y, z) => { pivots[g] = [0, y, z]; };
const trigger = (z, y, guard = true) => {
  pivot('trigger', y, z);
  strip('trigger', 'bright', [[z, y], [z + 0.007, y - 0.013], [z + 0.004, y - 0.026], [z + 0.01, y - 0.034]], 0.006, 0.01);
  if (guard) strip('body', 'frame', [[z - 0.022, y - 0.002], [z - 0.02, y - 0.036], [z - 0.008, y - 0.045], [z + 0.034, y - 0.045], [z + 0.046, y - 0.034], [z + 0.05, y]], 0.006, 0.014);
};
/** Barrel end: a dark bore set in the crown */
const bore = (g, y, z, r) => tube(g, 'bore', y, [[z - 0.004, r], [z + 0.0015, r]], 10);
/** Suppressor from z0 to z1: knurled collar, body with two grooves, stepped end cap */
function suppressor(y, z0, z1, r) {
  const L = z1 - z0;
  tube('suppressor', 'frame', y, [[z0 - 0.012, r * 0.72], [z0 + 0.018, r * 0.78]], 8);
  tube('suppressor', 'black', y, [[z0 + 0.012, r * 0.86], [z0 + 0.02, r], [z0 + L * 0.3, r], [z0 + L * 0.3 + 0.002, r * 0.9], [z0 + L * 0.3 + 0.008, r * 0.9], [z0 + L * 0.3 + 0.01, r],
    [z1 - 0.03, r], [z1 - 0.028, r * 0.9], [z1 - 0.022, r * 0.9], [z1 - 0.02, r], [z1 - 0.006, r], [z1, r * 0.8]], 14);
  bore('suppressor', y, z1, r * 0.35);
  pivots.suppressor = [0, y, z0];
  points.muzzle_suppressed = [0, y, z1 + 0.005];
}

/** Open tube along z about (0, y), for looking through */
function hoop(g, m, y, z0, z1, ri, ro, seg = 16) {
  loft(g, m, range(seg + 1).map((i) => { const a = ((i + 0.5) / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return [[c * ri, y + s * ri, z0], [c * ro, y + s * ro, z0], [c * ro, y + s * ro, z1], [c * ri, y + s * ri, z1]]; }));
}
/** A 1980s red dot: a fat tube on a mount that stands on the gun at height `on`, its axis at y, its dot on the axis */
function sight(y, on, z0) {
  hoop('sight', 'black', y, z0, z0 + 0.042, 0.0275, 0.0305, 20);
  hoop('sight', 'frame', y, z0 - 0.003, z0 + 0.006, 0.0277, 0.0322, 20); hoop('sight', 'frame', y, z0 + 0.036, z0 + 0.046, 0.0277, 0.0322, 20);
  tube('sight', 'glass', y, [[z0 + 0.034, 0.028], [z0 + 0.035, 0.028]], 20);
  tube('sight', 'dot', y, [[z0 + 0.031, 0.0015], [z0 + 0.0315, 0.0015]], 8);
  box('sight', 'frame', z0 + 0.008, z0 + 0.036, on - 0.004, y - 0.028, 0.018, 0.002);
  box('sight', 'black', z0 + 0.014, z0 + 0.028, y + 0.029, y + 0.039, 0.014, 0.002); // turrets
  box('sight', 'black', z0 + 0.014, z0 + 0.028, y - 0.007, y + 0.007, 0.011, 0.002, -0.0345);
  pin('sight', 'bright', z0 + 0.021, on + 0.005, 0.005, 0.009, 0.016); // clamp screw
}
/** Ribbed grip hanging from y0 under the barrel, centred on z */
function foregrip(z, y0) {
  prism('grip', 'black', [[z - 0.021, y0 + 0.004], [z + 0.021, y0 + 0.004], [z + 0.019, y0 - 0.012], [z + 0.015, y0 - 0.1], [z - 0.019, y0 - 0.1], [z - 0.017, y0 - 0.012]], -0.0155, 0.0155, 0.005);
  for (const i of range(4)) box('grip', 'frame', z - 0.0195, z + 0.0175, y0 - 0.085 + i * 0.018, y0 - 0.078 + i * 0.018, 0.034, 0.002);
  box('grip', 'frame', z - 0.022, z + 0.018, y0 - 0.108, y0 - 0.099, 0.036, 0.003);
  box('grip', 'frame', z - 0.026, z + 0.026, y0 - 0.002, y0 + 0.008, 0.036, 0.002);
}

const GUNS = {
  // ---- Service 9mm: open-topped slide over a bright barrel, walnut grips
  pistol() {
    const y = 0.055;
    tube('body', 'bright', y, [[-0.01, 0.0105], [0.168, 0.0105], [0.172, 0.009]], 10);
    bore('body', y, 0.172, 0.006);
    pivot('slide', y, 0);
    prism('slide', 'steel', [[-0.108, 0.032], [0.022, 0.032], [0.022, 0.08], [-0.098, 0.08], [-0.108, 0.07]], -0.019, 0.019, 0.004);
    both((s) => prism('slide', 'steel', [[0.02, 0.032], [0.142, 0.032], [0.142, 0.062], [0.034, 0.062], [0.02, 0.078]], s * 0.0125, s * 0.019));
    prism('slide', 'steel', [[0.14, 0.032], [0.158, 0.034], [0.163, 0.044], [0.163, 0.066], [0.154, 0.076], [0.14, 0.078]], -0.019, 0.019, 0.003);
    for (const z of range(6)) both((s) => box('slide', 'black', -0.096 + z * 0.0085, -0.0925 + z * 0.0085, 0.038, 0.074, 0.003, 0, s * 0.0195));
    box('slide', 'black', 0.146, 0.156, 0.076, 0.087, 0.006);
    both((s) => box('slide', 'black', -0.1, -0.088, 0.078, 0.089, 0.009, 0, s * 0.0085));
    // frame, with the tang over the web of the hand
    prism('body', 'frame', [[-0.122, 0.014], [-0.118, 0.026], [-0.105, 0.034], [0.128, 0.034], [0.128, 0.018], [0.116, 0.01], [0.034, 0.008], [-0.02, 0.006], [-0.03, -0.02], [-0.058, -0.132], [-0.128, -0.132], [-0.104, -0.02], [-0.104, 0.008]], -0.0165, 0.0165, 0.003);
    both((s) => prism('body', 'walnut', [[-0.096, -0.004], [-0.034, -0.004], [-0.038, -0.026], [-0.062, -0.12], [-0.118, -0.12], [-0.098, -0.024]], s * 0.016, s * 0.0235, 0.003));
    both((s) => { pin('body', 'bright', -0.064, -0.018, 0.0045, s * 0.023, s * 0.0252); pin('body', 'bright', -0.089, -0.106, 0.0045, s * 0.023, s * 0.0252); });
    box('body', 'black', -0.076, -0.05, 0.02, 0.028, 0.041, 0.002); // safety
    box('body', 'black', -0.028, 0.02, 0.022, 0.029, 0.004, 0, 0.0185); // slide release
    pin('body', 'black', 0.03, 0.02, 0.005, -0.019, 0.019);
    pivot('mag', -0.13, -0.09);
    prism('mag', 'steel', [[-0.044, -0.04], [-0.092, -0.04], [-0.122, -0.134], [-0.068, -0.134]], -0.012, 0.012);
    prism('mag', 'black', [[-0.05, -0.132], [-0.134, -0.132], [-0.137, -0.146], [-0.046, -0.146]], -0.019, 0.019, 0.003);
    pivot('hammer', 0.036, -0.104);
    prism('hammer', 'black', [[-0.1, 0.03], [-0.1, 0.048], [-0.118, 0.066], [-0.128, 0.062], [-0.114, 0.044], [-0.112, 0.03]], -0.005, 0.005);
    trigger(-0.002, 0.008);
    points.muzzle = [0, y, 0.178];
    suppressor(y, 0.17, 0.335, 0.0205);
    pivots.mag_big = [pivots.mag[0], pivots.mag[1] - 0.066, pivots.mag[2] - 0.016]; // lower: the hand takes it by the foot
    prism('mag_big', 'steel', [[-0.044, -0.04], [-0.092, -0.04], [-0.136, -0.2], [-0.084, -0.2]], -0.012, 0.012);
    prism('mag_big', 'black', [[-0.08, -0.198], [-0.14, -0.198], [-0.144, -0.212], [-0.076, -0.212]], -0.016, 0.016, 0.003);
    for (const i of range(3)) both((s) => box('mag_big', 'black', -0.118 - i * 0.004, -0.084 - i * 0.004, -0.158 - i * 0.014, -0.154 - i * 0.014, 0.002, 0, s * 0.0123));
    // on a bracket off the frame, so the slide runs free under it
    sight(0.13, 0.098, 0.005);
    prism('sight', 'frame', [[-0.01, 0.014], [0.07, 0.014], [0.05, 0.094], [0.008, 0.094]], 0.0195, 0.0245, 0.001);
    box('sight', 'frame', 0.008, 0.05, 0.091, 0.099, 0.034, 0.001, 0.0075);
    for (const z of [0.008, 0.05]) pin('sight', 'bright', z, 0.024, 0.005, 0.024, 0.0265);
    // rubber target grips: fatter, with a shelf under the palm
    both((s) => prism('grip', 'black', [[-0.1, 0.0], [-0.03, 0.0], [-0.032, -0.026], [-0.054, -0.124], [-0.124, -0.124], [-0.102, -0.024]], s * 0.0165, s * 0.0275, 0.005));
    both((s) => { for (const i of range(5)) box('grip', 'frame', -0.108 + 0.004 * i, -0.05 + 0.004 * i, -0.108 + i * 0.02, -0.102 + i * 0.02, 0.003, 0, s * 0.028); });
    prism('grip', 'black', [[-0.046, -0.118], [-0.138, -0.118], [-0.142, -0.13], [-0.04, -0.13]], -0.034, 0.034, 0.005);
  },

  // ---- Compact SMG: a steel box with the long magazine through the grip, wire stock and a front strap
  smg() {
    const y = 0.062;
    box('body', 'steel', -0.135, 0.145, 0.022, 0.066, 0.05, 0.004);
    box('body', 'frame', -0.135, 0.145, 0.0655, 0.102, 0.046, 0.005);
    box('body', 'black', 0.0, 0.075, 0.07, 0.092, 0.003, 0, -0.0235); // ejection port
    both((s) => { for (const z of [-0.11, 0.12]) pin('body', 'bright', z, 0.04, 0.005, s * 0.024, s * 0.0268); box('body', 'frame', -0.08, 0.1, 0.04, 0.046, 0.003, 0, s * 0.0255); });
    tube('body', 'frame', y, [[0.14, 0.018], [0.158, 0.018], [0.16, 0.0125], [0.2, 0.0125]], 10);
    for (const z of [0.168, 0.178, 0.188]) tube('body', 'black', y, [[z, 0.0142], [z + 0.004, 0.0142]], 10);
    bore('body', y, 0.2, 0.0065);
    // cocking knob on top, in its slot
    box('body', 'black', -0.05, 0.1, 0.1, 0.1035, 0.012);
    pivot('bolt', 0.1, 0.07);
    box('bolt', 'bright', 0.06, 0.08, 0.1, 0.112, 0.009);
    tube('bolt', 'bright', 0.1175, [[0.057, 0.008], [0.061, 0.0105], [0.079, 0.0105], [0.083, 0.008]], 8);
    strip('body', 'black', [[0.134, 0.1], [0.134, 0.124], [0.126, 0.124], [0.126, 0.1]], 0.004, 0.016);
    both((s) => box('body', 'black', -0.126, -0.116, 0.1, 0.12, 0.007, 0, s * 0.01));
    // grip, with the magazine running out of the bottom
    prism('body', 'frame', [[-0.092, 0.026], [-0.006, 0.026], [-0.01, -0.1], [-0.086, -0.1]], -0.021, 0.021, 0.004);
    both((s) => { for (const i of range(5)) box('body', 'black', -0.08, -0.018, -0.092 + i * 0.017, -0.083 + i * 0.017, 0.003, 0, s * 0.0215); });
    pivot('mag', -0.1, -0.048);
    box('mag', 'steel', -0.076, -0.02, -0.262, -0.05, 0.028, 0.003);
    box('mag', 'black', -0.08, -0.016, -0.274, -0.26, 0.034, 0.003);
    for (const i of range(3)) both((s) => box('mag', 'black', -0.07, -0.026, -0.235 + i * 0.04, -0.23 + i * 0.04, 0.002, 0, s * 0.0143));
    // wire stock, pulled out
    both((s) => strip('body', 'bright', [[-0.12, 0.034], [-0.335, 0.034], [-0.35, 0.026], [-0.35, -0.055]], 0.008, 0.008, s * 0.018));
    box('body', 'black', -0.358, -0.342, -0.07, 0.04, 0.046, 0.004);
    // webbing strap under the barrel
    pivots.strap = [0, 0.03, 0.142];
    strip('strap', 'web', [[0.142, 0.03], [0.162, 0.026], [0.168, -0.01], [0.158, -0.062], [0.14, -0.072], [0.124, -0.06], [0.118, -0.01], [0.124, 0.026]], 0.005, 0.026);
    trigger(0.018, 0.024);
    points.muzzle = [0, y, 0.206];
    suppressor(y, 0.198, 0.42, 0.027);
    pivots.mag_big = pivots.mag;
    box('mag_big', 'steel', -0.076, -0.02, -0.372, -0.05, 0.028, 0.003);
    box('mag_big', 'black', -0.08, -0.016, -0.386, -0.37, 0.034, 0.003);
    for (const i of range(6)) both((s) => box('mag_big', 'black', -0.07, -0.026, -0.345 + i * 0.04, -0.34 + i * 0.04, 0.002, 0, s * 0.0143));
    sight(0.156, 0.102, -0.09);
    foregrip(0.121, 0.022);
  },

  // ---- Scoped bolt-action: one long wooden stock, slim barrel
  bolt_rifle() {
    const y = 0.07;
    prism('body', 'wood', [[-0.408, 0.028], [-0.418, -0.115], [-0.395, -0.118], [-0.16, -0.05], [-0.11, -0.056], [-0.075, -0.056], [-0.045, -0.03], [-0.02, -0.002], [0.15, -0.002], [0.42, 0.022], [0.45, 0.034], [0.45, 0.056], [0.43, 0.064], [-0.01, 0.064], [-0.04, 0.052], [-0.075, 0.028], [-0.11, 0.022], [-0.15, 0.034], [-0.19, 0.046], [-0.33, 0.046]], -0.021, 0.021, 0.007);
    prism('body', 'black', [[-0.404, 0.03], [-0.414, -0.117], [-0.432, -0.114], [-0.424, 0.026]], -0.02, 0.02, 0.003);
    prism('body', 'walnut', [[0.412, 0.018], [0.452, 0.03], [0.452, 0.058], [0.412, 0.066]], -0.0225, 0.0225, 0.005); // forend cap
    both((s) => prism('body', 'walnut', [[-0.1, -0.044], [-0.074, -0.046], [-0.05, -0.024], [-0.052, 0.014], [-0.098, 0.008]], s * 0.0195, s * 0.0225)); // checkering
    tube('body', 'steel', y, [[-0.052, 0.013], [-0.046, 0.018], [0.2, 0.018], [0.215, 0.0155], [0.3, 0.0125], [0.715, 0.0095]], 12);
    bore('body', y, 0.715, 0.005);
    tube('body', 'frame', y, [[0.688, 0.0125], [0.712, 0.0125]], 10);
    box('body', 'black', 0.03, 0.115, 0.066, 0.082, 0.004, 0, -0.0165); // ejection port
    box('body', 'frame', 0.03, 0.14, -0.008, 0.0, 0.028, 0.002);
    // bolt handle, turned down on the right
    pivot('bolt', y, -0.02);
    tube('bolt', 'bright', y, [[-0.082, 0.009], [-0.076, 0.0125], [-0.05, 0.0125]], 10);
    loft('bolt', 'bright', [[-0.014, 0.07, 0], [-0.036, 0.058, -0.006], [-0.05, 0.03, -0.014]].map(([x, yy, z]) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x, yy + a * 0.0055, z - 0.012 + b * 0.0055])));
    loft('bolt', 'black', [[0.018, 0.006], [0.028, 0.0125], [0.012, 0.0125], [0.004, 0.006]].map(([yy, r]) => range(8).map((i) => { const a = (i / 8) * Math.PI * 2; return [-0.052 + Math.cos(a) * r, yy, -0.027 + Math.sin(a) * r]; })).sort((a, b) => a[0][1] - b[0][1]));
    // scope
    const s = 0.128;
    tube('body', 'black', s, [[-0.082, 0.0195], [-0.04, 0.0205], [-0.024, 0.0135], [0.15, 0.0135], [0.186, 0.025], [0.248, 0.025]], 12);
    tube('body', 'lens', s, [[0.246, 0.0215], [0.2495, 0.0215]], 12);
    tube('body', 'lens', s, [[-0.0835, 0.0165], [-0.08, 0.0165]], 12);
    for (const z of [0.0, 0.126]) { tube('body', 'steel', s, [[z, 0.0175], [z + 0.018, 0.0175]], 10); box('body', 'steel', z, z + 0.018, 0.084, 0.116, 0.016); }
    box('body', 'black', 0.058, 0.078, s + 0.01, s + 0.027, 0.02, 0.003); box('body', 'black', 0.058, 0.078, s - 0.01, s + 0.01, 0.02, 0.003, -0.018);
    // sling swivels
    for (const [z, yy] of [[0.36, 0.014], [-0.33, -0.1]]) strip('body', 'steel', [[z - 0.012, yy + 0.004], [z - 0.01, yy - 0.014], [z + 0.01, yy - 0.014], [z + 0.012, yy + 0.004]], 0.004, 0.016);
    trigger(0.0, -0.002);
    points.muzzle = [0, y, 0.721];
    suppressor(y, 0.7, 0.93, 0.0215);
    pivots.mag_big = [0, 0, 0.085];
    prism('mag_big', 'steel', [[0.04, 0.006], [0.132, 0.006], [0.136, -0.082], [0.046, -0.094]], -0.0135, 0.0135, 0.003);
    prism('mag_big', 'black', [[0.14, -0.08], [0.141, -0.09], [0.042, -0.103], [0.042, -0.092]], -0.0165, 0.0165, 0.002);
    for (const z of [0.065, 0.092]) both((s) => box('mag_big', 'frame', z, z + 0.008, -0.076, -0.012, 0.002, 0, s * 0.0138));
  },

  // ---- Pump shotgun: fat barrel over a magazine tube, ribbed wooden pump, spare shells on the side
  shotgun() {
    const y = 0.07;
    prism('body', 'steel', [[-0.03, 0.012], [0.165, 0.008], [0.175, 0.016], [0.175, 0.082], [0.165, 0.092], [0.0, 0.092], [-0.03, 0.062]], -0.022, 0.022, 0.005);
    prism('body', 'wood', [[-0.026, 0.058], [-0.026, 0.012], [-0.05, -0.022], [-0.09, -0.044], [-0.15, -0.048], [-0.4, -0.118], [-0.41, 0.018], [-0.39, 0.024], [-0.18, 0.03], [-0.12, 0.022], [-0.07, 0.034]], -0.02, 0.02, 0.007);
    prism('body', 'red', [[-0.396, 0.022], [-0.388, -0.117], [-0.42, -0.124], [-0.43, 0.016]], -0.0195, 0.0195, 0.003); // rubber recoil pad
    tube('body', 'frame', y, [[0.17, 0.019], [0.2, 0.0165], [0.66, 0.0165]], 12);
    bore('body', y, 0.66, 0.0115);
    tube('body', 'steel', 0.034, [[0.17, 0.014], [0.585, 0.014]], 10);
    tube('body', 'frame', 0.034, [[0.583, 0.0165], [0.606, 0.0165], [0.61, 0.012]], 10);
    box('body', 'frame', 0.56, 0.578, 0.03, 0.076, 0.03, 0.003); // barrel clamp
    tube('body', 'brass', y + 0.021, [[0.642, 0.0045], [0.65, 0.0045]], 8);
    box('body', 'black', 0.06, 0.135, 0.046, 0.078, 0.004, 0, -0.0215); // ejection port
    pivot('bolt', 0.062, 0.1);
    box('bolt', 'bright', 0.066, 0.13, 0.05, 0.074, 0.004, 0, -0.0225);
    // pump
    pivot('pump', 0.034, 0.36);
    const P = (z, r) => range(10).map((i) => { const a = ((i + 0.5) / 10) * Math.PI * 2; return [Math.cos(a) * r * 1.05, 0.034 + Math.sin(a) * r * (Math.sin(a) > 0 ? 0.6 : 1.05), z]; });
    const rib = [[0.272, 0.022], [0.28, 0.027]];
    for (const i of range(7)) rib.push([0.29 + i * 0.02, 0.027], [0.294 + i * 0.02, 0.0235], [0.3 + i * 0.02, 0.0235], [0.304 + i * 0.02, 0.027]);
    rib.push([0.44, 0.027], [0.448, 0.022]);
    loft('pump', 'wood', rib.map(([z, r]) => P(z, r)));
    both((s) => box('pump', 'steel', 0.15, 0.28, 0.03, 0.038, 0.004, 0, s * 0.0165)); // action bars
    // four shells on the left of the receiver
    box('body', 'black', 0.02, 0.15, 0.022, 0.048, 0.005, 0, 0.0235);
    for (const i of range(4)) {
      const z = 0.036 + i * 0.033, ring = (yy, r) => range(8).map((k) => { const a = (k / 8) * Math.PI * 2; return [0.0355 + Math.cos(a) * r, yy, z + Math.sin(a) * r]; });
      loft('body', 'red', [ring(0.02, 0.0115), ring(0.076, 0.0115), ring(0.079, 0.009)]);
      loft('body', 'brass', [ring(0.004, 0.0128), ring(0.007, 0.012), ring(0.022, 0.012)]);
    }
    trigger(0.022, 0.012);
    points.muzzle = [0, y, 0.666];
    // a longer tube under the barrel, screwed on where the cap was
    pivots.mag_big = [0, 0.034, 0.6];
    tube('mag_big', 'bright', 0.034, [[0.6, 0.0175], [0.624, 0.0175]], 10);
    tube('mag_big', 'steel', 0.034, [[0.62, 0.0165], [0.645, 0.0165]], 10);
    tube('mag_big', 'bright', 0.034, [[0.643, 0.0185], [0.657, 0.0185], [0.662, 0.013]], 10);
    sight(0.13, 0.092, 0.03);
    foregrip(0.3, 0.008);
  },

  // ---- Assault rifle: black furniture, carry handle, curved magazine, tall front sight
  assault_rifle() {
    const y = 0.068;
    prism('body', 'frame', [[-0.125, 0.036], [-0.02, 0.012], [0.03, 0.008], [0.125, 0.008], [0.14, 0.03], [0.14, 0.092], [-0.125, 0.092]], -0.02, 0.02, 0.004);
    box('body', 'steel', -0.12, 0.135, 0.052, 0.0555, 0.0415); // upper and lower halves
    box('body', 'black', 0.04, 0.105, 0.06, 0.082, 0.004, 0, -0.0195); // ejection port
    pin('body', 'steel', -0.004, 0.072, 0.0085, -0.029, -0.018); pin('body', 'bright', -0.1, 0.044, 0.005, -0.022, 0.022); pin('body', 'bright', 0.128, 0.036, 0.005, -0.022, 0.022);
    // carry handle with the rear sight in it
    prism('body', 'frame', [[-0.12, 0.088], [-0.124, 0.132], [-0.112, 0.142], [-0.07, 0.142], [0.075, 0.132], [0.104, 0.09], [0.082, 0.09], [0.062, 0.117], [-0.07, 0.124], [-0.086, 0.088]], -0.0095, 0.0095, 0.003);
    box('body', 'black', -0.112, -0.09, 0.14, 0.152, 0.016, 0.002);
    pivot('bolt', 0.09, -0.12);
    box('bolt', 'bright', -0.142, -0.118, 0.082, 0.091, 0.044, 0.002); // charging handle
    // stock
    tube('body', 'frame', 0.066, [[-0.2, 0.0165], [-0.12, 0.0165]], 10);
    prism('body', 'black', [[-0.17, 0.088], [-0.4, 0.088], [-0.41, 0.08], [-0.41, -0.05], [-0.395, -0.056], [-0.17, 0.034]], -0.0185, 0.0185, 0.006);
    box('body', 'frame', -0.418, -0.406, -0.05, 0.084, 0.034, 0.003);
    // grip
    prism('body', 'black', [[-0.088, 0.03], [-0.02, 0.018], [-0.03, -0.01], [-0.052, -0.104], [-0.112, -0.1], [-0.092, -0.01]], -0.0185, 0.0185, 0.005);
    trigger(0.0, 0.014);
    // curved magazine
    pivot('mag', 0.01, 0.07);
    prism('mag', 'steel', [[0.036, 0.02], [0.104, 0.02], [0.108, -0.06], [0.124, -0.13], [0.146, -0.186], [0.082, -0.208], [0.058, -0.145], [0.042, -0.068]], -0.0135, 0.0135, 0.003);
    prism('mag', 'black', [[0.15, -0.184], [0.154, -0.196], [0.078, -0.222], [0.076, -0.208]], -0.0165, 0.0165, 0.002);
    both((s) => { for (const d of [0.018, 0.038]) prism('mag', 'frame', [[0.036 + d, 0], [0.042 + d, 0], [0.05 + d, -0.068], [0.066 + d, -0.145], [0.084 + d, -0.195], [0.078 + d, -0.193], [0.06 + d, -0.145], [0.044 + d, -0.068]], s * 0.013, s * 0.0152); });
    // ribbed handguard, barrel, front sight
    tube('body', 'steel', y, [[0.138, 0.031], [0.15, 0.031]], 10);
    const hg = [[0.15, 0.03]];
    for (const i of range(9)) hg.push([0.16 + i * 0.026, 0.0305 - i * 0.0007], [0.163 + i * 0.026, 0.027 - i * 0.0007], [0.171 + i * 0.026, 0.027 - i * 0.0007], [0.174 + i * 0.026, 0.0305 - i * 0.0007]);
    hg.push([0.4, 0.024]);
    tube('body', 'black', y, hg, 10);
    tube('body', 'steel', y, [[0.398, 0.0255], [0.406, 0.0255]], 10);
    tube('body', 'steel', y, [[0.4, 0.0105], [0.6, 0.0105]], 10);
    prism('body', 'frame', [[0.425, 0.056], [0.47, 0.056], [0.458, 0.082], [0.452, 0.128], [0.44, 0.128], [0.432, 0.082]], -0.009, 0.009, 0.002);
    both((s) => box('body', 'frame', 0.438, 0.454, 0.124, 0.142, 0.003, 0, s * 0.0085));
    strip('body', 'steel', [[0.43, 0.054], [0.434, 0.038], [0.454, 0.038], [0.458, 0.054]], 0.004, 0.014);
    tube('body', 'frame', y, [[0.592, 0.013], [0.598, 0.0145], [0.644, 0.0145], [0.65, 0.012]], 10);
    for (const s of [1, -1]) box('body', 'bore', 0.608, 0.638, y - 0.003, y + 0.003, 0.003, 0, s * 0.0135);
    bore('body', y, 0.65, 0.0075);
    points.muzzle = [0, y, 0.656];
    pivots.mag_big = pivots.mag;
    prism('mag_big', 'steel', [[0.036, 0.02], [0.104, 0.02], [0.108, -0.06], [0.124, -0.13], [0.15, -0.196], [0.19, -0.262], [0.134, -0.298], [0.09, -0.222], [0.058, -0.145], [0.042, -0.068]], -0.0135, 0.0135, 0.003);
    prism('mag_big', 'black', [[0.195, -0.262], [0.203, -0.274], [0.136, -0.314], [0.128, -0.299]], -0.0165, 0.0165, 0.002);
    both((s) => { for (const d of [0.018, 0.038]) prism('mag_big', 'frame', [[0.036 + d, 0], [0.042 + d, 0], [0.05 + d, -0.068], [0.066 + d, -0.145], [0.096 + d, -0.218], [0.12 + d, -0.262], [0.114 + d, -0.262], [0.09 + d, -0.218], [0.06 + d, -0.145], [0.044 + d, -0.068]], s * 0.0125, s * 0.0148); });
    sight(0.174, 0.134, -0.045);
    foregrip(0.262, 0.04);
  },

  // ---- Belt-fed machine gun: big receiver, heavy barrel on a bipod, brass belt out of an olive box
  machine_gun() {
    const y = 0.072;
    prism('body', 'steel', [[-0.15, 0.03], [-0.03, 0.01], [0.225, 0.01], [0.225, 0.09], [-0.15, 0.09]], -0.031, 0.031, 0.005);
    prism('body', 'frame', [[-0.145, 0.088], [0.18, 0.088], [0.18, 0.112], [0.05, 0.126], [-0.06, 0.126], [-0.145, 0.104]], -0.033, 0.033, 0.005); // feed cover
    for (const z of [-0.02, 0.01, 0.04]) box('body', 'black', z, z + 0.012, 0.125, 0.128, 0.046);
    both((s) => { for (const z of [-0.12, -0.01, 0.19]) pin('body', 'bright', z, 0.05, 0.006, s * 0.03, s * 0.0335); });
    box('body', 'black', 0.05, 0.14, 0.05, 0.078, 0.004, 0, -0.0305);
    pivot('bolt', 0.04, 0.16);
    box('bolt', 'bright', 0.15, 0.17, 0.034, 0.046, 0.034, 0.003, -0.044); // cocking handle
    strip('body', 'black', [[-0.075, 0.122], [-0.075, 0.146], [-0.067, 0.146], [-0.067, 0.122]], 0.005, 0.03); // rear sight
    // stock and grip
    prism('body', 'black', [[-0.145, 0.088], [-0.2, 0.084], [-0.42, 0.084], [-0.435, 0.07], [-0.425, -0.075], [-0.4, -0.085], [-0.24, 0.012], [-0.145, 0.026]], -0.024, 0.024, 0.008);
    strip('body', 'steel', [[-0.43, 0.082], [-0.44, 0.07], [-0.43, -0.076]], 0.006, 0.044);
    prism('body', 'black', [[-0.09, 0.034], [-0.016, 0.016], [-0.028, -0.01], [-0.05, -0.108], [-0.112, -0.104], [-0.094, -0.01]], -0.02, 0.02, 0.005);
    trigger(0.004, 0.014);
    // barrel, gas tube, forearm
    tube('body', 'frame', y, [[0.22, 0.026], [0.25, 0.026], [0.252, 0.018], [0.7, 0.0155]], 12);
    tube('body', 'black', y, [[0.695, 0.0215], [0.705, 0.0235], [0.765, 0.0235], [0.775, 0.019]], 12);
    for (const s of [1, -1]) box('body', 'bore', 0.712, 0.756, y - 0.004, y + 0.004, 0.003, 0, s * 0.0222);
    bore('body', y, 0.775, 0.011);
    tube('body', 'steel', 0.036, [[0.22, 0.013], [0.585, 0.013], [0.592, 0.009]], 10);
    prism('body', 'black', [[0.228, 0.004], [0.45, 0.012], [0.46, 0.022], [0.46, 0.056], [0.228, 0.06]], -0.03, 0.03, 0.007);
    for (const i of range(5)) both((s) => box('body', 'frame', 0.258 + i * 0.038, 0.276 + i * 0.038, 0.024, 0.048, 0.003, 0, s * 0.0305));
    prism('body', 'frame', [[0.555, 0.026], [0.59, 0.026], [0.59, 0.082], [0.555, 0.082]], -0.02, 0.02, 0.004);
    prism('body', 'black', [[0.655, 0.084], [0.685, 0.084], [0.676, 0.13], [0.668, 0.13]], -0.004, 0.004); // front sight
    strip('body', 'steel', [[0.3, 0.084], [0.3, 0.128], [0.312, 0.138]], 0.008, 0.012); // carry handle
    tube('body', 'black', 0.142, [[0.295, 0.0105], [0.3, 0.013], [0.415, 0.013], [0.42, 0.0105]], 8);
    // bipod, legs down: each turns about its top to fold back under the barrel
    for (const [n, s] of [['bipod_l', 1], ['bipod_r', -1]]) {
      pivots[n] = [s * 0.018, 0.03, 0.572];
      const at = (t) => [s * (0.02 + 0.1 * t), 0.032 - 0.262 * t, 0.572 + 0.03 * t];
      const leg = (m, t0, t1, r) => loft(n, m, [t0, t1].map((t) => { const [x, yy, z] = at(t); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + a * r, yy, z + b * r]); }));
      leg('steel', 0, 0.62, 0.0085); leg('bright', 0.6, 0.96, 0.0055);
      const [fx, fy, fz] = at(1);
      box(n, 'black', fz - 0.02, fz + 0.02, fy, fy + 0.014, 0.034, 0.003, fx);
    }
    // ammo box on the left, and the belt climbing out of it into the feed cover
    box('mag', 'olive', 0.02, 0.17, -0.125, 0.0, 0.085, 0.005, 0.078);
    box('mag', 'olive', 0.014, 0.176, -0.006, 0.01, 0.093, 0.004, 0.078);
    box('mag', 'frame', 0.085, 0.105, -0.06, 0.006, 0.006, 0, 0.1225); // latch
    box('mag', 'brass', 0.035, 0.07, -0.085, -0.05, 0.002, 0, 0.1208); // stencil
    box('mag', 'steel', 0.06, 0.13, -0.01, 0.02, 0.02, 0.002, 0.038); // hanger
    pivots.mag = [0.078, 0, 0.095];
    const arc = [[0.085, 0.004], [0.088, 0.022], [0.087, 0.04], [0.082, 0.057], [0.073, 0.072], [0.061, 0.083], [0.047, 0.09], [0.033, 0.093]];
    for (const [x, yy] of arc) {
      tube('belt', 'brass', yy, [[0.06, 0.0078], [0.112, 0.0078], [0.12, 0.0052]], 7, x);
      tube('belt', 'bright', yy, [[0.118, 0.0048], [0.134, 0.0048], [0.146, 0.0015]], 6, x);
      tube('belt', 'black', yy, [[0.078, 0.0092], [0.092, 0.0092]], 7, x);
    }
    pivots.belt = [0.033, 0.093, 0.1];
    points.muzzle = [0, y, 0.782];
    sight(0.18, 0.126, -0.03);
    foregrip(0.285, 0.008);
  },
};
GUNS[params.kind]();

// ---- Join: one flat-shaded object per moving part, origin on its hinge
const out = [];
for (const o of Object.values(groups).flat()) {
  for (const x of D.objects) x.select_set(x === o);
  C.view_layer.objects.active = o;
  bpy.ops.object.mode_set({ mode: 'EDIT' }); bpy.ops.mesh.select_all({ action: 'SELECT' });
  bpy.ops.mesh.normals_make_consistent({ inside: false }); bpy.ops.object.mode_set({ mode: 'OBJECT' });
}
for (const [g, obs] of Object.entries(groups)) {
  for (const x of D.objects) x.select_set(obs.includes(x));
  C.view_layer.objects.active = obs[0];
  bpy.ops.object.convert({ target: 'MESH' });
  if (obs.length > 1) bpy.ops.object.join();
  const o = obs[0], p = V(...(pivots[g] ?? [0, 0, 0]));
  o.name = g;
  for (const v of o.data.vertices) v.co = [v.co[0] - p[0], v.co[1] - p[1], v.co[2] - p[2]];
  o.location = p;
  o.data.shade_flat();
  out.push(g);
}
for (const [n, p] of Object.entries(points)) {
  const e = D.objects.new(n, null);
  e.location = V(...p);
  C.scene.collection.objects.link(e);
  out.push(n);
}
const res = await ba.asset.export({ path: params.out, objects: out, export_animations: false });
return { out, warnings: res.warnings, bytes: res.bytes };
