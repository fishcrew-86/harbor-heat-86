// The two hands closed round the pistol's grip, seen in first person (#938). Rebuild from the repo root:
//   ba --session hands script --params '{"out":"<abs path>/src/assets/models/pistol_hands.glb"}' art/baku/pistol_hands.js
// Coordinates are the PISTOL MODEL's (gun_pistol.glb), in metres: x (+ is the player's left), y up, +z to the muzzle.
// Each hand is one object, hand_r (the shooting hand) and hand_l (the support hand), painted the crew skin by the game.
await ba.session.reset({});
for (const o of Array.from(D.objects)) D.objects.remove(o);
const V = (p) => [p[0], -p[2], p[1]];
const sub = (a, b) => a.map((c, i) => c - b[i]);
const len = (a) => Math.hypot(...a);

/** A limb of balls from point to point, each [x, y, z, radius], close enough to remesh into one smooth skin */
function limb(verts, faces, pts) {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], steps = Math.max(1, Math.ceil(len(sub(b.slice(0, 3), a.slice(0, 3))) / 0.0025));
    for (let s = 0; s <= steps; s++) ball(verts, faces, a.map((c, k) => c + (b[k] - c) * s / steps));
  }
}
function ball(verts, faces, [x, y, z, r]) {
  const N = 10, M = 6, base = verts.length;
  for (let j = 0; j <= M; j++) for (let i = 0; i < N; i++) {
    const t = Math.PI * j / M, f = 2 * Math.PI * i / N, k = Math.max(Math.sin(t), 0.06);
    verts.push(V([x + r * k * Math.cos(f), y - r * Math.cos(t), z + r * k * Math.sin(f)]));
  }
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
    const a = base + j * N + i, b = base + j * N + (i + 1) % N;
    faces.push([a, a + N, b + N, b]);
  }
  faces.push(Array.from({ length: N }, (_, i) => base + i), Array.from({ length: N }, (_, i) => base + M * N + N - 1 - i));
}

// A finger is root, knuckle, middle joint, tip: fat at the joints, so each one reads
const RIGHT = [
  // palm on the back strap and down the right side, then the web of the thumb
  [[-0.012, -0.03, -0.128, 0.017], [-0.016, -0.065, -0.142, 0.022], [-0.018, -0.104, -0.15, 0.021]],
  [[-0.028, -0.035, -0.116, 0.016], [-0.032, -0.07, -0.12, 0.018], [-0.028, -0.105, -0.134, 0.018]],
  // three fingers round the front strap
  ...[-0.055, -0.078, -0.101].map((y, i) => [[-0.028, y + 0.008, -0.118 - i * 0.008, 0.012], [-0.037, y + 0.003, -0.072 - i * 0.012, 0.0122], [-0.026, y, -0.038 - i * 0.012, 0.0108], [-0.004, y - 0.002, -0.028 - i * 0.012, 0.0112], [0.022, y - 0.002, -0.04 - i * 0.012, 0.0092]]),
  // the trigger finger, along the frame and into the guard
  [[-0.026, -0.03, -0.112, 0.0125], [-0.037, -0.022, -0.068, 0.012], [-0.031, -0.019, -0.032, 0.0102], [-0.018, -0.022, -0.012, 0.0102], [-0.003, -0.024, -0.005, 0.0088]],
  // the thumb forward along the left side
  [[-0.008, -0.028, -0.132, 0.016], [0.022, -0.016, -0.112, 0.014], [0.032, -0.006, -0.085, 0.012], [0.03, -0.003, -0.06, 0.0105], [0.029, -0.002, -0.042, 0.0085]],
];
const LEFT = [
  // the heel fills the gap on the left side of the grip
  [[0.036, -0.066, -0.114, 0.018], [0.041, -0.09, -0.124, 0.023], [0.042, -0.116, -0.132, 0.022]],
  [[0.038, -0.06, -0.092, 0.015], [0.04, -0.09, -0.096, 0.018], [0.037, -0.122, -0.108, 0.017]],
  // four fingers over the shooting hand's, round to the right side
  ...[-0.047, -0.069, -0.091, -0.113].map((y, i) => [[0.04, y - 0.004, -0.1 - i * 0.008, 0.012], [0.044, y - 0.009, -0.056 - i * 0.012, 0.0118], [0.031, y - 0.012, -0.022 - i * 0.012, 0.0102], [0.006, y - 0.014, -0.01 - i * 0.012, 0.0106], [-0.022, y - 0.012, -0.018 - i * 0.012, 0.0096], [-0.037, y - 0.01, -0.036 - i * 0.012, 0.0086]]),
  // the thumb under the other, along the frame
  [[0.04, -0.064, -0.118, 0.016], [0.042, -0.042, -0.09, 0.0135], [0.037, -0.03, -0.064, 0.0115], [0.032, -0.027, -0.04, 0.0102], [0.029, -0.026, -0.02, 0.0085]],
];

const skin = D.materials.new('skin');
skin.diffuse_color = [0.5, 0.25, 0.15, 1];
for (const [name, limbs] of [['hand_r', RIGHT], ['hand_l', LEFT]]) {
  const verts = [], faces = [];
  for (const l of limbs) limb(verts, faces, l);
  const me = D.meshes.new(name);
  me.from_pydata(verts, [], faces);
  me.update();
  me.materials.append(skin);
  const ob = D.objects.new(name, me);
  C.scene.collection.objects.link(ob);
  const remesh = ob.modifiers.new('fuse', 'REMESH');
  remesh.mode = 'VOXEL';
  remesh.voxel_size = 0.0022;
  const thin = ob.modifiers.new('thin', 'DECIMATE');
  thin.ratio = 0.09;
}
await ba.asset.export({ path: params.out });
