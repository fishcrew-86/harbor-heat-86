import * as THREE from 'three';
import { BAY_DOOR, CHOP_ID, LIFT } from '../data/chopShop';
import type { CityConfig } from '../data/types';
import type { ChopLift } from '../sim/chopLift';
import { removeRig } from './disposeRig';
import { createVehicleRig } from './entityMeshes';
import { createInteriorKit, mergeStatic } from './interiorKit';

/** The two-post lift in the chop shop's bay (#668): posts and a beam that stay, carriages and arms that ride up with the car */
const HEIGHT = 3.7;
const FLOOR = 0.1;
/** How far a car goes up, unless its roof would meet the beam first */
const MOST = 1.7;
const UNDER_BEAM = HEIGHT - 0.14 - 0.1;
/** Seen through the door from the yard, and no farther */
const RANGE = 60;

export function createChopLift(city: CityConfig): { root: THREE.Group; update: (lift: ChopLift, busySec: number, viewer: THREE.Vector3) => void } {
  const root = new THREE.Group();
  const shop = city.buildings.find((b) => b.id === CHOP_ID);
  if (!shop) return { root, update: () => {} };
  root.position.set(shop.x + LIFT.x, shop.baseY, shop.z + LIFT.z);

  const fixed = createInteriorKit(root);
  const moving = new THREE.Group();
  root.add(moving);
  const ride = createInteriorKit(moving);
  const blue = fixed.std(0x2f5f9e, 0.55), steel = fixed.std(0x6b7277, 0.5), dark = fixed.std(0x23272b, 0.8), yellow = fixed.std(0xe0a52c, 0.7);
  const orange = ride.std(0xd9742b, 0.6), rubber = ride.std(0x1c1e20, 0.95), arm = ride.std(0x59616a, 0.5);

  for (const s of [-1, 1]) {
    const z = s * LIFT.post;
    fixed.box(steel, 0.7, 0.04, 0.6, 0, FLOOR + 0.02, z);
    // an open channel facing the car, so the carriage is seen running in it
    fixed.box(blue, 0.44, HEIGHT - FLOOR, 0.1, 0, (HEIGHT + FLOOR) / 2, z + s * 0.13);
    for (const x of [-0.19, 0.19]) fixed.box(blue, 0.06, HEIGHT - FLOOR, 0.26, x, (HEIGHT + FLOOR) / 2, z - s * 0.02);
    fixed.box(dark, 0.08, HEIGHT - 0.5, 0.05, 0, HEIGHT / 2, z + s * 0.05);
    // painted lines either side of the way in
    fixed.box(yellow, 6.6, 0.012, 0.1, -0.2, FLOOR + 0.008, s * 1.62);
    ride.box(orange, 0.3, 0.62, 0.2, 0, FLOOR + 0.42, z - s * 0.06);
    // two arms a side, swung in under the sills, each with a rubber pad
    for (const x of [-1, 1]) {
      const from = new THREE.Vector2(x * 0.1, z - s * 0.16), to = new THREE.Vector2(x * 1.15, s * 0.74);
      const beam = ride.box(arm, from.distanceTo(to), 0.09, 0.13, (from.x + to.x) / 2, FLOOR + 0.12, (from.y + to.y) / 2);
      beam.rotation.y = -Math.atan2(to.y - from.y, to.x - from.x);
      ride.cyl(rubber, 0.11, 0.07, to.x, FLOOR + 0.18, to.y, 'y', 12);
    }
  }
  fixed.box(blue, 0.3, 0.14, LIFT.post * 2 + 0.36, 0, HEIGHT - 0.07, 0);
  // the pump and its switch, on the post away from the wall
  fixed.box(dark, 0.3, 0.42, 0.18, 0, 1.45, LIFT.post + 0.28);
  fixed.box(yellow, 0.1, 0.1, 0.05, 0, 1.55, LIFT.post + 0.39);
  mergeStatic(moving);
  root.children.filter((c) => c !== moving).forEach((c) => { c.castShadow = c.receiveShadow = true; });
  moving.traverse((o) => { o.castShadow = o.receiveShadow = true; });
  // merge only the fixed boxes, leaving `moving` untouched
  const fixedGroup = new THREE.Group();
  for (const c of [...root.children]) {
    if (c !== moving) fixedGroup.add(c);
  }
  mergeStatic(fixedGroup);
  root.add(fixedGroup);
  // a lamp strip outside over the garage door, so it can be found at night
  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, BAY_DOOR.width - 0.6), new THREE.MeshBasicMaterial({ color: 0xffdca6 }));
  strip.position.set(shop.width / 2 - LIFT.x + 0.1, BAY_DOOR.height + 0.2, 0);
  root.add(strip);

  let shown: ChopLift['car'] = null;
  let rig: THREE.Group | null = null;
  let most = 0;
  return {
    root,
    update(lift, busySec, viewer) {
      const { car } = lift;
      if (car !== shown) {
        if (rig) removeRig(rig);
        rig = null;
        most = 0;
        if (car) {
          const made = createVehicleRig(car);
          made.ramBumperMesh.visible = car.hasRamBumper;
          made.smokeMesh.visible = false;
          rig = made.root;
          root.add(rig);
        }
        shown = car;
      }
      root.visible = viewer.distanceTo(root.position) < RANGE;
      // measured as the arms start to move: on its first frame a model isn't all there yet
      if (rig && !most && lift.raised(busySec) > 0) most = Math.max(0.01, Math.min(MOST, UNDER_BEAM - (new THREE.Box3().setFromObject(rig).max.y - root.position.y)));
      const up = lift.raised(busySec) * most;
      moving.position.y = up;
      if (!rig || !car) return;
      // it rolls square onto the arms first, nose whichever way it came in
      const k = Math.min(1, car.sec), left = (1 - k) ** 2;
      const square = Math.sin(car.yaw) < 0 ? -Math.PI / 2 : Math.PI / 2;
      const off = Math.atan2(Math.sin(car.yaw - square), Math.cos(car.yaw - square));
      rig.position.set((car.pos.x - root.position.x) * left, car.pos.y - root.position.y + up, (car.pos.z - root.position.z) * left);
      rig.rotation.y = square + off * left;
    },
  };
}
