// Crew character models (#341), built from blocks on a grid. Rebuild one (model: 1 to 6) from the repo root:
//   ba --session crew script --params '{"model":1,"out":"<abs path>/src/assets/models/crew_1.glb"}' art/baku/crew.js
// Coordinates are the GAME's: x to the character's left, y up, z forwards. Every part is a grid of 2.5 cm blocks counted
// from its joint (J below, the same as CREW_JOINTS in crewLooks.ts), where the game bends it. Materials are only names:
// the colours come from crewLooks.ts (see them with `npm run look -- model crew:1`). `hair` is whatever the `mask` hides.
await ba.session.reset({});
for (const o of Array.from(D.objects)) D.objects.remove(o);
const U = 0.025;
const J = {
  pelvis: [0, 0, 0], torso: [0, 0, 0], head: [0, 1.62, 0], hair: [0, 1.62, 0], mask: [0, 1.62, 0],
  thigh_l: [0.11, 0.86, 0], thigh_r: [-0.11, 0.86, 0], shin_l: [0.11, 0.44, 0], shin_r: [-0.11, 0.44, 0],
  upper_arm_l: [0.29, 1.5, 0], upper_arm_r: [-0.29, 1.5, 0], forearm_l: [0.29, 1.165, 0], forearm_r: [-0.29, 1.165, 0],
};
/** [block size, lift] where a part differs: slightly off-size parts never share a surface with the one they overlap, and soles meet the ground */
const FIT = { mask: [1.05, -0.004], hair: [1.012, 0], pelvis: [0.985, 0.013], shin: [0.985, 0.0033], forearm: [0.985, 0] };
const grids = {};
const key = (x, y, z) => `${x},${y},${z}`;
const grid = (g) => (grids[g] ??= new Map());
/** Fill blocks x0..x1, y0..y1, z0..z1 (ends not included) */
function fill(g, mat, x0, x1, y0, y1, z0, z1) { for (let x = x0; x < x1; x++) for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) grid(g).set(key(x, y, z), mat); }
function cut(g, x0, x1, y0, y1, z0, z1) { for (let x = x0; x < x1; x++) for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) grid(g).delete(key(x, y, z)); }
/** Recolour blocks that are already there */
function paint(g, mat, x0, x1, y0, y1, z0, z1) { for (let x = x0; x < x1; x++) for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) if (grid(g).has(key(x, y, z))) grid(g).set(key(x, y, z), mat); }
/** Block with its four upright edges knocked off */
function post(g, mat, x0, x1, y0, y1, z0, z1) { fill(g, mat, x0, x1, y0, y1, z0, z1); for (const x of [x0, x1 - 1]) for (const z of [z0, z1 - 1]) cut(g, x, x + 1, y0, y1, z, z + 1); }
/** The same call on both sides: op(g, mat, ...) for the left (+x), mirrored for the right */
const pair = (op, g, mat, x0, x1, ...r) => { op(g, mat, x0, x1, ...r); op(g, mat, -x1, -x0, ...r); };
const pairCut = (g, x0, x1, ...r) => { cut(g, x0, x1, ...r); cut(g, -x1, -x0, ...r); };
/** The same limb on both sides, given for the left */
const limb = (op, g, mat, x0, x1, ...r) => { op(`${g}_l`, mat, x0, x1, ...r); op(`${g}_r`, mat, -x1, -x0, ...r); };

// ---- shared anatomy
function legs({ w = 7, d = 8, knee = 6, boot = false, crease = true, stripe = false } = {}) {
  const i = -3, o = i + w; // inner and outer side
  limb(post, 'thigh', 'trousers', i, o, -9, 3, -(d >> 1), d >> 1);
  limb(post, 'thigh', 'trousers', i, i + knee, -19, -9, -3, 4);
  limb(post, 'shin', 'trousers', i, i + knee, boot ? -10 : -15, 2, -3, 4);
  if (!boot) limb(fill, 'shin', 'trousers', i, i + knee, -16, -14, -3, 4); // hem
  if (crease) { limb(paint, 'thigh', 'trousers_dark', i, o, -2, -1, 2, 5); limb(paint, 'thigh', 'trousers_dark', i + 1, i + 3, -17, -16, 2, 4); limb(paint, 'shin', 'trousers_dark', i, i + knee, -13, -12, 2, 4); }
  if (stripe) { limb(paint, 'thigh', 'accent', i + knee - 1, o, -19, 3, 0, 1); limb(paint, 'shin', 'accent', i + knee - 1, i + knee, -16, 2, 0, 1); }
  // shoes
  const t = boot ? -9 : -15;
  limb(post, 'shin', 'shoe', i, i + 6, -17, -15, -4, 8);
  limb(fill, 'shin', 'shoe', i, i + 6, -17, t, -3, 4);
  limb(fill, 'shin', 'sole', i, i + 6, -18, -17, -4, 7);
  limb(fill, 'shin', 'sole', i + 1, i + 5, -18, -17, 7, 8);
  if (boot) limb(paint, 'shin', 'sole', i, i + 6, -11, -10, -4, 5);
  else { limb(paint, 'shin', 'sole', i + 2, i + 4, -16, -15, 4, 5); limb(paint, 'shin', 'sole', i + 2, i + 4, -16, -15, 6, 7); }
}
/** Arms: sleeve cloth down to `end` blocks below the elbow (above it when positive), then skin and a square fist */
function arms({ w = 6, end = -9, cuff = 'top_dark', fist = 5, m = 'top' } = {}) {
  const i = -3, o = i + w; // close to the body, however slim the arm
  limb(post, 'upper_arm', m, i, o, -15, 2, -3, 3);
  limb(fill, 'upper_arm', m, i, o - 1, 2, 3, -2, 2);
  pair(fill, 'torso', m, 7, 11, 57, 61, -2, 2); // shoulder joint, hidden inside the sleeve
  limb(post, 'forearm', 'skin', i, i + 5, -12, 2, -3, 2);
  if (end <= 0) {
    limb(post, 'forearm', m, i, o, end, 2, -3, 3);
    if (cuff) limb(fill, 'forearm', cuff, i, o, end, end + 2, -3, 3);
    limb(paint, 'upper_arm', 'top_dark', i, o, -13, -12, -3, 0); // fold behind the elbow
  } else { limb(paint, 'upper_arm', 'skin', i, o, -15, -13 + end, -3, 3); if (cuff) limb(fill, 'upper_arm', cuff, i, o, -13 + end, -12 + end, -3, 3); }
  limb(fill, 'forearm', 'skin', -2, 2, -16, -11, -2, fist - 2);
  limb(fill, 'forearm', 'skin', -3, -2, -14, -12, 0, 3); // thumb, on the body side
  limb(paint, 'forearm', 'skin_dark', 1, 2, -16, -14, -1, 0); limb(paint, 'forearm', 'skin_dark', 1, 2, -16, -14, 1, 2);
}
function hips({ h = 8, d = 4, buckle = true, belt = 'belt' } = {}) {
  post('pelvis', 'trousers', -h, h, 33, 39, -d, d + 1);
  fill('pelvis', 'trousers', -3, 3, 32, 33, -d + 1, d);
  fill('pelvis', belt, -h + 1, h - 1, 38, 40, -d, d + 1); pair(fill, 'pelvis', belt, h - 1, h, 38, 40, -d + 1, d);
  if (buckle) fill('pelvis', 'metal', -1, 1, 38, 40, d + 1, d + 2);
}
/** Head: square jaw, ears, nose, and a face drawn in single blocks */
function head({ jaw = 4, lashes = false, brow = 2, stubble = false } = {}) {
  const g = 'head';
  fill(g, 'skin', -2, 2, -4, 2, -3, 2);
  post(g, 'skin', -5, 5, 2, 14, -5, 5);
  fill(g, 'skin', -jaw, jaw, 1, 2, -1, 5); cut(g, -5, 5, 2, 3, -5, -3);
  if (jaw < 4) pairCut(g, 4, 5, 2, 4, 3, 5); // narrower chin
  pair(fill, g, 'skin', 5, 6, 6, 9, -1, 1);
  fill(g, 'skin', -1, 1, 6, 8, 5, 6); paint(g, 'skin_dark', -1, 1, 6, 7, 5, 6);
  pair(paint, g, 'white', 2, 4, 8, 9, 4, 5); pair(paint, g, 'eye', 2, 3, 8, 9, 4, 5); // one block of white each, or they read as four dots
  if (lashes) { pair(paint, g, 'eye', 1, 4, 9, 10, 4, 5); pair(paint, g, 'hair', 1, 4, 10, 11, 4, 5); }
  else pair(paint, g, 'hair', 1, 1 + brow + 1, 10, 11, 4, 5);
  paint(g, 'lip', -2, 2, 4, 5, 4, 5); if (lashes) paint(g, 'lip', -1, 1, 3, 4, 4, 5);
  if (stubble) paint(g, 'skin_dark', -4, 4, 2, 4, 4, 5);
}
/** Ski mask: a block hood with an eye slot */
function mask() {
  const g = 'mask';
  fill(g, 'mask', -3, 3, -4, 2, -3, 3);
  post(g, 'mask', -6, 6, 1, 15, -6, 6); fill(g, 'mask', -1, 1, 5, 8, 6, 7);
  pairCut(g, 5, 6, 14, 15, -6, 6); cut(g, -6, 6, 14, 15, 5, 6); cut(g, -6, 6, 14, 15, -6, -5); // rounded crown
  pairCut(g, 5, 6, 1, 3, -6, 6); cut(g, -6, 6, 1, 2, 5, 6);
  cut(g, -4, 4, 8, 11, 4, 7); // open over the eyes, with the face behind
  cut(g, -4, 4, 2, 14, -4, 5);
  paint(g, 'mask_light', -5, 5, 7, 8, 5, 6); paint(g, 'mask_light', -5, 5, 11, 12, 5, 6); pair(paint, g, 'mask_light', 4, 5, 7, 12, 5, 6);
}

/** Covers a block of hair in curls: every other 2 x 2 patch of its surface stands out by one block */
function curls(g, where) {
  const add = [], cells = grid(g);
  for (const id of cells.keys()) {
    const p = id.split(',').map(Number);
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1]]) {
      const [x, y, z] = [p[0] + dx, p[1] + dy, p[2] + dz];
      const patch = (x >> 1) + (y >> 1) + (z >> 1);
      if (!cells.has(key(x, y, z)) && patch % 2 === 0 && where(x, y, z) && y > 1) add.push([key(x, y, z), patch % 4 === 0 ? 'hair_light' : 'hair']);
    }
  }
  for (const [id, mat] of add) cells.set(id, mat);
}

const CREW = {
  // 1. Feathered hair, moustache and aviators; cream blazer, sleeves pushed up, over a teal tee
  1() {
    hips(); legs(); arms({ end: -5 });
    const t = 'torso';
    post(t, 'shirt', -7, 7, 39, 62, -4, 5);
    // blazer: back and sides, square shoulders, fronts that part over the tee
    post(t, 'top', -8, 8, 34, 44, -6, 6); post(t, 'top', -8, 8, 44, 52, -5, 6); post(t, 'top', -9, 9, 52, 62, -5, 6);
    fill(t, 'top', -8, 8, 62, 63, -4, 4); fill(t, 'top_dark', -3, 3, 62, 64, -5, -3);
    for (const [y0, y1, w] of [[34, 37, 4], [37, 42, 3], [42, 47, 2], [47, 50, 1], [50, 54, 2], [54, 59, 3], [59, 63, 3]]) { cut(t, -w, w, y0, y1, 5, 6); paint(t, 'shirt', -w, w, y0, y1, 4, 5); }
    paint(t, 'shirt_dark', -2, 1, 44, 45, 4, 5); paint(t, 'shirt_dark', 0, 2, 51, 52, 4, 5);
    cut(t, -6, 6, 34, 39, -4, 4); // hollow skirt, clear of the hips
    cut(t, -3, 3, 34, 39, 4, 6);
    fill(t, 'shirt', -2, 2, 60, 63, 2, 4);
    for (const [y0, y1, w] of [[50, 54, 2], [54, 59, 3], [59, 62, 3]]) pair(fill, t, 'top_dark', w, w + 2, y0, y1, 6, 7); // lapels
    pair(paint, t, 'top_dark', 4, 7, 40, 41, 5, 6);
    fill(t, 'accent', 5, 7, 55, 56, 6, 7);
    fill(t, 'metal', -2, -1, 47, 48, 6, 7);
    paint(t, 'top_dark', 0, 1, 34, 41, -6, -5); // back vent
    head({ jaw: 4 });
    const h = 'hair';
    post(h, 'hair', -6, 6, 12, 16, -6, 6); cut(h, -4, 4, 11, 13, 4, 6);
    fill(h, 'hair', -5, 5, 3, 12, -6, -4); fill(h, 'hair', -4, 4, 0, 3, -6, -4);
    pair(fill, h, 'hair', 5, 6, 8, 13, -5, 3); pair(fill, h, 'hair', 5, 6, 4, 8, -5, -1);
    pair(fill, h, 'hair', 6, 7, 10, 14, -4, 4); // wings swept back
    pair(fill, h, 'hair', 1, 5, 15, 17, -3, 5); pair(fill, h, 'hair', 2, 5, 13, 15, 6, 7);
    fill(h, 'hair', -3, 3, 5, 6, 5, 6); pair(fill, h, 'hair', 2, 3, 4, 5, 5, 6);
    pair(fill, h, 'lens', 1, 4, 8, 10, 5, 6); pair(fill, h, 'lens', 1, 3, 7, 8, 5, 6);
    fill(h, 'metal', -4, 4, 10, 11, 5, 6); pair(fill, h, 'metal', 5, 6, 9, 10, 3, 5);
    mask();
  },

  // 2. Big perm and hoops; coral jacket with power shoulders, black tee, high-waisted light jeans
  2() {
    hips({ h: 7 }); legs({ w: 7, d: 8 }); arms({ w: 5, end: -8, fist: 4 });
    const t = 'torso';
    post(t, 'shirt', -6, 6, 39, 62, -4, 4); fill(t, 'shirt', -5, 5, 51, 56, 4, 5);
    post(t, 'top', -7, 7, 40, 45, -5, 5); post(t, 'top', -6, 6, 45, 49, -5, 5); post(t, 'top', -7, 7, 49, 57, -5, 6); post(t, 'top', -9, 9, 57, 62, -5, 5);
    for (const [y0, y1, w] of [[40, 45, 3], [45, 49, 2], [49, 53, 2], [53, 57, 3], [57, 62, 3]]) { cut(t, -w, w, y0, y1, 4, 6); paint(t, 'shirt', -w, w, y0, y1, 3, 4); }
    fill(t, 'shirt', -3, 3, 51, 56, 4, 5); paint(t, 'shirt_dark', -2, 2, 50, 51, 3, 4);
    pair(fill, t, 'top', 5, 10, 61, 64, -3, 3); // shoulder pads
    fill(t, 'top_dark', -3, 3, 62, 64, -5, -3);
    pair(fill, t, 'top_dark', 3, 5, 54, 57, 6, 7); pair(fill, t, 'top_dark', 3, 5, 57, 62, 5, 6);
    pair(fill, t, 'accent', 3, 4, 46, 47, 5, 6);
    paint(t, 'skin', -2, 2, 59, 62, 3, 4); paint(t, 'skin', -1, 1, 58, 59, 3, 4);
    head({ jaw: 3, lashes: true });
    const h = 'hair';
    post(h, 'hair', -7, 7, 12, 17, -7, 6); cut(h, -4, 4, 11, 13, 4, 6);
    post(h, 'hair', -8, 8, 4, 14, -7, 3); cut(h, -5, 5, 1, 13, -4, 6);
    pair(post, h, 'hair', 5, 9, 2, 11, -5, 4); fill(h, 'hair', -6, 6, 0, 8, -8, -5);
    fill(h, 'hair', -4, 4, 16, 18, -5, 4); fill(h, 'hair', -3, -1, 12, 14, 5, 7); fill(h, 'hair', 1, 3, 13, 15, 5, 7);
    curls(h, (x, y, z) => z < 4 || Math.abs(x) > 4 || y > 13);
    pair(fill, h, 'metal', 5, 6, 2, 5, 4, 5); pairCut(h, 5, 6, 3, 4, 4, 5);
    mask();
  },

  // 3. Heavyset, full beard; bowling shirt worn loose, a cream panel down each side of the buttons, bare forearms
  3() {
    hips({ h: 9, d: 5, buckle: false }); legs({ w: 8, d: 10, knee: 7 }); arms({ w: 7, end: 5, fist: 6 });
    const t = 'torso';
    post(t, 'top', -9, 9, 35, 46, -6, 8); post(t, 'top', -9, 9, 46, 53, -6, 7); post(t, 'top', -9, 9, 53, 62, -5, 6);
    fill(t, 'top', -8, 8, 38, 45, 8, 9); fill(t, 'top', -7, 7, 62, 63, -4, 4);
    cut(t, -7, 7, 35, 40, -5, 6); // hollow hem, clear of the hips
    for (const [y0, y1, z] of [[35, 38, 7], [38, 45, 8], [45, 46, 7], [46, 53, 6], [53, 58, 5]]) { pair(paint, t, 'shirt', 2, 5, y0, y1, z, z + 1); paint(t, 'top_dark', 0, 1, y0, y1, z, z + 1); }
    for (const [y, z] of [[40, 9], [44, 9], [49, 7], [54, 6]]) fill(t, 'shirt', 0, 1, y, y + 1, z, z + 1);
    pair(fill, t, 'top_dark', 2, 5, 57, 60, 6, 7); pair(fill, t, 'top_dark', 3, 5, 60, 63, 4, 6); fill(t, 'top_dark', -4, 4, 62, 64, -5, -3);
    paint(t, 'skin', -2, 2, 58, 62, 5, 6); paint(t, 'skin', -1, 1, 56, 58, 5, 6); fill(t, 'skin', -2, 2, 61, 63, 2, 4);
    paint(t, 'top_dark', -5, 5, 35, 36, -6, 8);
    head({ jaw: 5, brow: 3 });
    const h = 'hair';
    post(h, 'hair', -6, 6, 13, 16, -6, 6); cut(h, -6, 6, 15, 16, 5, 6); cut(h, -4, 4, 12, 14, 5, 6);
    fill(h, 'hair', -5, 5, 4, 13, -6, -4); pair(fill, h, 'hair', 5, 6, 10, 13, -5, 4); pair(fill, h, 'hair', 5, 6, 4, 10, -5, -2);
    // beard, joined to the hair by the sideburns
    pair(fill, h, 'hair', 5, 6, 1, 10, 1, 4); pair(fill, h, 'hair', 3, 6, 1, 6, 3, 6); fill(h, 'hair', -5, 5, 0, 3, -1, 6); fill(h, 'hair', -4, 4, -1, 1, 2, 6);
    fill(h, 'hair', -3, 3, 3, 4, 5, 6); fill(h, 'hair', -3, 3, 5, 6, 5, 6);
    paint(h, 'hair_light', -2, 2, 0, 1, 5, 6); pair(paint, h, 'hair_light', 3, 4, 2, 4, 5, 6);
    mask();
  },

  // 4. Athletic; high ponytail and headband, zipped track jacket with mint trim and striped trousers
  4() {
    hips({ h: 7, belt: 'top_dark', buckle: false }); legs({ w: 7, d: 8, crease: false, stripe: true }); arms({ w: 5, end: -10, cuff: 'accent', fist: 4 });
    const t = 'torso';
    post(t, 'top', -7, 7, 38, 46, -5, 5); post(t, 'top', -6, 6, 46, 50, -4, 5); post(t, 'top', -7, 7, 50, 57, -5, 6); post(t, 'top', -8, 8, 57, 62, -5, 5);
    fill(t, 'top', -6, 6, 62, 63, -4, 3);
    post(t, 'accent', -7, 7, 37, 39, -5, 5);
    post(t, 'top_dark', -4, 4, 62, 65, -4, 4); cut(t, -1, 1, 63, 65, 3, 4); cut(t, -3, 3, 63, 65, -3, 3);
    for (const [y0, y1, z] of [[39, 50, 4], [50, 57, 5], [57, 62, 4]]) paint(t, 'accent', 0, 1, y0, y1, z, z + 1); // zip
    for (const i of [0, 1, 2, 3, 4, 5]) pair(paint, t, 'accent', 1 + i, 2 + i, 51 + i, 53 + i, 3, 6); // chest chevron
    pair(paint, t, 'top_dark', 3, 6, 42, 43, 4, 5);
    for (const g of ['upper_arm', 'forearm']) limb(paint, g, 'accent', 1, 2, -16, 4, 0, 1);
    head({ jaw: 4, lashes: true });
    const h = 'hair';
    post(h, 'hair', -6, 6, 12, 15, -6, 6); cut(h, -4, 4, 11, 12, 4, 6); post(h, 'hair', -5, 5, 15, 17, -6, 5);
    fill(h, 'hair', -5, 5, 5, 12, -6, -4); pair(fill, h, 'hair', 5, 6, 8, 12, -5, 1);
    post(h, 'accent', -6, 6, 11, 13, -6, 6); cut(h, -5, 5, 11, 12, -4, 5);
    fill(h, 'accent', -2, 2, 13, 15, -8, -6);
    fill(h, 'hair', -2, 2, 13, 17, -10, -8); post(h, 'hair', -3, 3, 6, 16, -12, -8); fill(h, 'hair', -2, 2, 2, 6, -11, -8); fill(h, 'hair', -1, 1, 0, 2, -10, -9);
    paint(h, 'hair_light', -2, -1, 4, 14, -12, -11); paint(h, 'hair_light', 1, 2, 7, 16, -12, -11);
    mask();
  },

  // 5. Lean, flat-top; red zip-up varsity jacket with pale sleeves over a white tee, grey jeans and high-tops
  5() {
    hips({ h: 7 }); legs({ w: 7, d: 8, boot: true }); arms({ end: -10, m: 'shirt' });
    const t = 'torso';
    post(t, 'shirt', -6, 6, 39, 62, -4, 5);
    post(t, 'top', -7, 7, 41, 50, -5, 6); post(t, 'top', -8, 8, 50, 62, -5, 6); fill(t, 'top', -7, 7, 62, 63, -4, 4);
    post(t, 'top_dark', -7, 7, 39, 42, -5, 6);
    cut(t, -3, 3, 39, 63, 5, 6); paint(t, 'shirt', -3, 3, 39, 62, 4, 5); paint(t, 'shirt_dark', -2, 1, 47, 48, 4, 5);
    pair(paint, t, 'accent', 3, 4, 42, 60, 5, 6); // zip
    post(t, 'top_dark', -5, 5, 62, 66, -5, 5); cut(t, -3, 3, 62, 66, -3, 5); // stand-up collar
    fill(t, 'shirt', -3, 3, 61, 63, 1, 4);
    pair(fill, t, 'top_dark', 4, 7, 54, 56, 6, 7); pair(paint, t, 'top_dark', 4, 8, 57, 58, 5, 6);
    for (const i of [0, 1, 2]) pair(paint, t, 'accent', 4 + i, 5 + i, 44 + i, 46 + i, 5, 6); // slanted pocket
    paint(t, 'top_dark', -8, 8, 57, 58, -5, -4);
    limb(fill, 'upper_arm', 'top_dark', -3, 1, 3, 4, -1, 1); // epaulette
    limb(paint, 'upper_arm', 'top_dark', -3, 3, -10, -9, -3, 3); limb(paint, 'forearm', 'top_dark', -3, 3, -2, -1, -3, 3);
    head({ jaw: 4, brow: 3 });
    const h = 'hair';
    post(h, 'hair', -6, 6, 12, 18, -6, 6); cut(h, -4, 4, 11, 13, 5, 6);
    fill(h, 'hair', -5, 5, 5, 12, -6, -4); pair(fill, h, 'hair', 5, 6, 9, 12, -5, 2);
    paint(h, 'hair_light', -5, 5, 17, 18, -5, 5);
    mask();
  },

  // 6. Blonde bob with a fringe; denim jacket, collar up, over a yellow tee, boots
  6() {
    hips({ h: 7 }); legs({ w: 7, d: 8, boot: true }); arms({ w: 5, end: -8, fist: 4 });
    const t = 'torso';
    post(t, 'shirt', -6, 6, 39, 62, -4, 4); fill(t, 'shirt', -5, 5, 51, 56, 4, 5);
    post(t, 'top', -7, 7, 41, 46, -5, 5); post(t, 'top', -6, 6, 46, 50, -5, 5); post(t, 'top', -7, 7, 50, 57, -5, 6); post(t, 'top', -8, 8, 57, 62, -5, 5);
    fill(t, 'top', -7, 7, 62, 63, -4, 3); post(t, 'top_dark', -7, 7, 39, 41, -5, 5);
    cut(t, -3, 3, 39, 63, 4, 6); paint(t, 'shirt', -3, 3, 39, 62, 3, 4); fill(t, 'shirt', -3, 3, 51, 56, 4, 5); paint(t, 'shirt_dark', -2, 2, 50, 51, 3, 4);
    post(t, 'top_dark', -5, 5, 62, 66, -5, 4); cut(t, -3, 3, 62, 66, -3, 4); pair(fill, t, 'top_dark', 3, 6, 59, 62, 5, 6); // collar up
    fill(t, 'skin', -2, 2, 61, 63, 2, 4); paint(t, 'skin', -2, 2, 60, 62, 3, 4);
    pair(fill, t, 'top_dark', 3, 6, 54, 56, 6, 7); pair(fill, t, 'metal', 4, 5, 54, 55, 7, 8); // pocket flaps
    for (const [y, z] of [[43, 4], [47, 4], [52, 5]]) pair(paint, t, 'metal', 4, 5, y, y + 1, z, z + 1);
    paint(t, 'accent', -8, 8, 57, 58, -5, -4); pair(paint, t, 'accent', 3, 8, 57, 58, 4, 5); // stitching
    head({ jaw: 4, lashes: true });
    const h = 'hair';
    post(h, 'hair', -6, 6, 13, 16, -6, 6); post(h, 'hair', -7, 7, 3, 14, -7, 4); cut(h, -5, 5, 2, 13, -4, 6);
    pair(fill, h, 'hair', 5, 7, 2, 12, 2, 5); fill(h, 'hair', -6, 6, 2, 4, -6, -4);
    fill(h, 'hair', -5, 5, 11, 14, 5, 7); cut(h, 1, 5, 11, 12, 5, 7); // fringe, longer on one side
    for (const x of [-4, -1, 2]) { paint(h, 'hair_light', x, x + 1, 11, 16, 4, 7); paint(h, 'hair_light', x, x + 1, 4, 16, -7, -5); }
    for (const z of [-5, -1, 3]) pair(paint, h, 'hair_light', 6, 7, 3, 14, z, z + 1);
    mask();
  },
};
CREW[params.model]();

// ---- turn each grid into flat faces, one rectangle per run of the same paint
const names = [...new Set(Object.values(grids).flatMap((g) => [...g.values()]))];
const mats = Object.fromEntries(names.map((n) => { const m = D.materials.new(n); m.use_nodes = true; return [n, m]; }));
const out = [];
let quads = 0;
for (const [g, cells] of Object.entries(grids)) {
  const [k, lift] = FIT[g.replace(/_[lr]$/, '')] ?? [1, 0], verts = [], faces = [], paints = [];
  for (const axis of [0, 1, 2]) for (const dir of [1, -1]) {
    const a = (axis + 1) % 3, b = (axis + 2) % 3, layers = new Map();
    for (const [id, mat] of cells) {
      const p = id.split(',').map(Number), q = [...p]; q[axis] += dir;
      if (cells.has(q.join())) continue;
      if (!layers.has(p[axis])) layers.set(p[axis], new Map());
      layers.get(p[axis]).set(`${p[a]},${p[b]}`, mat);
    }
    for (const [level, open] of layers) {
      const order = [...open.keys()].map((s) => s.split(',').map(Number)).sort((s, t) => s[1] - t[1] || s[0] - t[0]);
      for (const [i, j] of order) {
        const mat = open.get(`${i},${j}`);
        if (!mat) continue;
        let w = 1, h = 1;
        while (open.get(`${i + w},${j}`) === mat) w++;
        while ([...Array(w).keys()].every((n) => open.get(`${i + n},${j + h}`) === mat)) h++;
        for (let n = 0; n < w; n++) for (let m = 0; m < h; m++) open.delete(`${i + n},${j + m}`);
        const at = (s, t) => { const p = []; p[axis] = level + (dir > 0 ? 1 : 0); p[a] = s; p[b] = t; const [x, y, z] = p.map((v) => v * U * k); return [x, -z, y + lift]; };
        const corners = [at(i, j), at(i + w, j), at(i + w, j + h), at(i, j + h)], base = verts.length;
        verts.push(...(dir > 0 ? corners : corners.reverse()));
        faces.push([base, base + 1, base + 2, base + 3]); paints.push(mat); quads++;
      }
    }
  }
  const me = D.meshes.new(g), used = [...new Set(paints)];
  me.from_pydata(verts, [], faces);
  for (const n of used) me.materials.append(mats[n]);
  paints.forEach((n, i) => { me.polygons[i].material_index = used.indexOf(n); });
  me.update();
  const o = D.objects.new(g, me), [x, y, z] = J[g];
  o.location = [x, -z, y];
  C.scene.collection.objects.link(o);
  out.push(g);
}
const res = await ba.asset.export({ path: params.out, objects: out, export_animations: false });
return { triangles: quads * 2, warnings: res.warnings, bytes: res.bytes };
