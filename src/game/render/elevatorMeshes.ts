import * as THREE from 'three';
import type { Vec3 } from '../data/types';
import { counterText, ELEVATOR_DOOR_WIDTH, type ElevatorState } from '../sim/elevators';
import type { ArtPlacement } from './artModels';
import { modules } from './furnitureArt';
import { createInteriorKit, mergeStatic } from './interiorKit';
import { holdStill } from './nearDetail';
import { drawFittings, hasRoomArt, placed } from './roomArt';

/** The elevators' cabs, sliding doors and lit counters (#240), drawn from the simulation's door states. Door space: z out of the cab. */
const NEAR = 60;
/** Nobody sees a cab from the floors above or below it */
const SAME_FLOOR = 5;
const DOOR_H = 2.6;
const WINDOW_H = 0.78;
/** How often a landing goes by */
const LANDING_SEC = 0.3;

export function createElevatorMeshes(states: ElevatorState[]): { root: THREE.Group; update: (viewer: Vec3) => void } {
  const root = new THREE.Group();
  const stops = states.flatMap((e) => e.def.stops.map((stop, i) => {
    const { def } = e;
    const group = new THREE.Group();
    group.position.set(def.x, stop.y, def.z);
    group.rotation.y = Math.atan2(def.nx, def.nz);
    root.add(group);
    const kit = createInteriorKit(group);
    const { std, glow, box, light, paint, face } = kit;
    const brass = std(0xd9b364, 0.6, 0.15);
    const steel = std(0xb4bab8, 0.75, 0.1);
    const walnut = std(0x86573a, 0.5);
    const carpet = std(0x4a2a2c, 0.98);
    const lamp = glow(0xfff1d2, 0xffe6bc, 0.6, 0.4);
    const front = def.depth / 2;
    const hw = def.width / 2;
    const half = ELEVATOR_DOOR_WIDTH / 2;

    // the cab: walnut panels over a brass rail, a lit ceiling
    box(carpet, def.width, 0.03, def.depth, 0, 0.09, 0);
    box(walnut, def.width, DOOR_H, 0.04, 0, DOOR_H / 2, -front + 0.02);
    for (const s of [-1, 1]) {
      box(walnut, 0.04, DOOR_H, def.depth, s * (hw - 0.02), DOOR_H / 2, 0);
      box(brass, 0.05, 0.06, def.depth - 0.3, s * (hw - 0.09), 1.0, -0.09);
    }
    box(brass, def.width - 0.13, 0.06, 0.05, 0, 1.0, -front + 0.09);
    box(steel, def.width, 0.08, def.depth, 0, DOOR_H + 0.04, 0);
    box(lamp, 1.5, 0.04, 1.2, 0, DOOR_H - 0.01, -0.1);
    light(0xffe2b8, 1.8, 3.4, 0, 1.7, -0.3);
    // the head over the doors, and the brass frame round them
    box(steel, def.width + 0.36, 0.5, 0.16, 0, DOOR_H + 0.25, front); // set back from the wall face, so the two never flicker
    for (const s of [-1, 1]) box(brass, 0.12, DOOR_H, 0.26, s * (half + 0.06), DOOR_H / 2, front + 0.01);
    box(brass, ELEVATOR_DOOR_WIDTH + 0.24, 0.12, 0.26, 0, DOOR_H + 0.02, front + 0.01);
    box(steel, ELEVATOR_DOOR_WIDTH, 0.02, 0.3, 0, 0.1, front);
    const plate = (y: number, z: number, yaw: number) => face((ctx, w, h) => {
      ctx.fillStyle = '#a9884a';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#3a2a14';
      ctx.textAlign = 'center';
      ctx.font = `bold ${Math.round(h * 0.7)}px Georgia`;
      ctx.fillText('O T I S', w / 2, h * 0.76);
    }, 0.36, 0.1, 0, y, z, yaw);
    plate(DOOR_H + 0.02, front + 0.146, 0);
    // the floor buttons, by the doors inside
    box(brass, 0.4, 1.05, 0.05, half + 0.3, 1.52, front - 0.145);
    mergeStatic(group);
    // raised panels above and below the rail, a skirting, a moulding round the ceiling and a rim round its light
    const tint = { wood: 0x966443, wood_dark: 0x5b3824, casing: 0x5b3824, casing_dark: 0x40271a };
    const art: ArtPlacement[] = [];
    const wall = (x: number, z: number, yaw: number, len: number) => {
      const { at, stretch } = modules(len, 0.95);
      const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
      for (const q of at) for (const [y, h] of [[0.18, 0.95], [1.02, 1.65]]) art.push(placed('room_panel', x + q * c, y, z - q * s, yaw, [stretch * 0.95, h, 0.7], tint));
      art.push(placed('room_run_skirting', x, 0.1, z, yaw, [len, 0.7, 0.5], tint), placed('room_run_trim', x, DOOR_H, z, yaw, [len, 1, 1], tint));
    };
    wall(0, -front + 0.04, 0, def.width - 0.08);
    for (const s of [-1, 1]) wall(s * (hw - 0.04), -0.05, (-s * Math.PI) / 2, def.depth - 0.2);
    if (hasRoomArt()) drawFittings(group, art);

    const shaftDark = std(0x1a1614, 0.9);
    const landingLit = new THREE.MeshBasicMaterial({ color: 0xffd99a });
    const lit = new THREE.MeshBasicMaterial({ color: 0xffc45a });
    const unlit = new THREE.MeshBasicMaterial({ color: 0x5d4a2a });
    const buttons = def.stops.map((_, k) => box(unlit, 0.09, 0.09, 0.03, half + 0.3, 1.14 + k * 0.2, front - 0.175));

    // one counter, shown over the doors outside and in
    const map = paint(() => {}, 128, 64);
    const ctx = (map?.image as HTMLCanvasElement | undefined)?.getContext('2d') ?? null;
    if (map) {
      const mat = new THREE.MeshBasicMaterial({ map });
      // over the doors outside and in, and at eye height above the buttons
      const plates = new THREE.Group();
      group.add(plates);
      for (const [x, y, z, yaw, w] of [[0, DOOR_H + 0.29, front + 0.125, 0, 0.52], [0, DOOR_H - 0.17, front - 0.115, Math.PI, 0.52], [half + 0.3, 1.86, front - 0.175, Math.PI, 0.36]]) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 2), mat);
        m.position.set(x, y, z);
        m.rotation.y = yaw;
        plates.add(m);
      }
      mergeStatic(plates);
    }
    const leaves = [-1, 1].map((s) => {
      const leaf = new THREE.Group();
      const w = half + 0.02;
      for (const [mat, lw, lh, ld, lz] of [[steel, w, DOOR_H - 0.1, 0.05, 0], [brass, 0.05, DOOR_H - 0.1, 0.062, 0]] as [THREE.Material, number, number, number, number][]) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(lw, lh, ld), mat);
        m.position.set(mat === brass ? -s * (w / 2 - 0.03) : 0, DOOR_H / 2 + 0.05, lz);
        leaf.add(m);
      }
      // a narrow window with the lit landings sliding past it, and a kick plate
      const part = (mat: THREE.Material, w2: number, h: number, d: number, y: number) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w2, h, d), mat);
        m.position.y = y;
        leaf.add(m);
        return m;
      };
      part(brass, 0.2, 0.86, 0.06, 1.55);
      part(shaftDark, 0.14, WINDOW_H, 0.066, 1.55);
      part(brass, w - 0.12, 0.26, 0.056, 0.26);
      mergeStatic(leaf);
      const landing = part(landingLit, 0.14, 0.16, 0.07, 1.55);
      leaf.position.z = front - 0.14;
      group.add(leaf);
      return { leaf, s, w, landing };
    });
    let shown = '';
    const draw = () => {
      const r = e.ride?.phase === 'travel' ? e.ride : null;
      const up = r && def.stops[r.to].y > def.stops[r.from].y ? 1 : -1;
      for (const { leaf, s, w, landing } of leaves) {
        leaf.position.x = s * (w / 2 + e.open[i] * (half - 0.02));
        landing.visible = r !== null;
        // landings pass downwards on the way up
        const pass = r ? (r.t / LANDING_SEC) % 1 : 0;
        landing.position.y = 1.55 + up * (0.5 - pass) * (WINDOW_H - 0.16);
      }
      buttons.forEach((b, k) => { b.material = e.ride && e.ride.to === k ? lit : unlit; });
      const text = counterText(e, i);
      if (!ctx || !map || text === shown) return;
      shown = text;
      ctx.fillStyle = '#120d09';
      ctx.fillRect(0, 0, 128, 64);
      ctx.fillStyle = '#ffae3a';
      ctx.textAlign = 'center';
      ctx.font = 'bold 50px "Courier New", monospace';
      ctx.fillText(text, 64, 49);
      map.needsUpdate = true;
    };
    draw();
    holdStill(group, () => group.visible);
    return { group, draw, roof: i === def.stops.length - 1 };
  }));
  return {
    root,
    update: (viewer) => {
      for (const { group, draw, roof } of stops) {
        const above = viewer.y - group.position.y; // a roof's is in the open, so it shows from anywhere higher too
        group.visible = group.position.distanceToSquared(viewer as THREE.Vector3) < NEAR * NEAR && above > -SAME_FLOOR && (roof || above < SAME_FLOOR);
        if (group.visible) draw();
      }
    },
  };
}
