import * as THREE from 'three';
import drillUrl from '../../assets/models/drill.glb?url';
import { PART_IDS, PARTS, type PartId } from '../data/benchParts';
import type { CareerEconomyState, PlacedHideoutItem } from '../data/types';
import { bench } from '../modes/bench';
import { SPOTS, WORK_SEC, type BenchHands } from '../sim/cyberBench';
import { FittedPart, JammerRig, MOUNTS, piece } from './benchParts';
import { prop } from './heistRigs';

/** Working at the Cyber Bench as the player sees it (#24): their own tools and parts laid out on the real bench. It only reads the hands; the rules are in sim/cyberBench.ts. */
/** The mat's height (art/baku/cyberBench.js) */
const TOP = 0.918;
const LEAN_SEC = 0.4;
/** How big each lies in its place in the tray */
const LOOSE: Record<PartId, number> = {
  drill_quiet_1: 0.34, drill_quiet_2: 0.28, drill_fast_1: 0.36, drill_fast_2: 0.22, jam_long_1: 0.5, jam_long_2: 0.34, jam_repeat_1: 0.5, jam_repeat_2: 0.38,
  drill_quiet_3: 0.25, drill_fast_3: 0.24, jam_long_3: 0.3, jam_repeat_3: 0.36,
};
/** Where the bins are that a part is built from */
const BINS = { scrap: 0.805, precision: -0.805 } as const;
const TOOLS = { drill: { scale: 0.55, yaw: Math.PI - 0.55 }, jammer: { scale: 0.68, yaw: -0.12 } } as const;
const EYE = new THREE.Vector3(0, 1.72, 0.92), LOOK = new THREE.Vector3(0, 1.02, 0.03);

export function createCyberBenchRig(scene: THREE.Scene, hands: BenchHands, play: (id: string, volume?: number) => void) {
  const root = new THREE.Group();
  root.visible = false;
  scene.add(root);
  const drill = new THREE.Group(), drillPart = new FittedPart(), jammer = new JammerRig();
  const loose = new Map<PartId, { solid: THREE.Group; ghost: THREE.Group }>();
  const scrap = Array.from({ length: 4 }, () => piece('scrap'));
  const gears = Array.from({ length: 4 }, () => piece('precision'));
  /** One piece on its way from its bin to what is being built */
  const spares = { scrap: piece('scrap'), precision: piece('precision') };
  const shade = new THREE.MeshBasicMaterial({ color: 0x0a1d1c, transparent: true, opacity: 0.55, depthWrite: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd35a, transparent: true, opacity: 0.9, depthWrite: false }));
  let built = false;
  const build = () => {
    built = true;
    drill.add(prop(drillUrl), drillPart.root);
    for (const [tool, g] of [['drill', drill], ['jammer', jammer.root]] as const) {
      g.position.set(SPOTS[tool].x, TOP, SPOTS[tool].z);
      g.rotation.y = TOOLS[tool].yaw;
      g.scale.setScalar(TOOLS[tool].scale);
      // what it stands on is dark under it, or it seems to hover over the mat
      const under = new THREE.Mesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), shade);
      under.scale.set(tool === 'drill' ? 0.3 : 0.24, 1, tool === 'drill' ? 0.42 : 0.19);
      under.position.set(0, 0.006, tool === 'drill' ? 0.1 : 0);
      g.add(under);
    }
    for (const id of PART_IDS) {
      const both = { solid: piece(id), ghost: piece(id, true) };
      loose.set(id, both);
      both.ghost.position.set(SPOTS[id].x, TOP, SPOTS[id].z);
      both.ghost.scale.setScalar(LOOSE[id]);
      root.add(both.solid, both.ghost);
    }
    for (const [pile, x] of [[scrap, BINS.scrap], [gears, BINS.precision]] as const) pile.forEach((g, i) => { g.position.set(x + (i % 2 ? 0.015 : -0.015), 0.92 + i * 0.022, 0.27); g.rotation.y = i * 2.1; g.scale.setScalar(0.8); });
    root.add(drill, jammer.root, ...scrap, ...gears, spares.scrap, spares.precision, ring);
  };

  const view = { pos: new THREE.Vector3(), look: new THREE.Vector3() }, from = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  const tray = new THREE.Vector3(), seat = new THREE.Vector3();
  let id = '', near = 0, finished = 0, nextWork = 0, time = 0;

  /** A part on its way between the tray (0) and its tool (1) */
  function carry(part: PartId, t: number): void {
    const { tool } = PARTS[part], { scale, yaw } = TOOLS[tool], g = loose.get(part)!.solid, s = t * t * (3 - 2 * t);
    tray.set(SPOTS[part].x, TOP, SPOTS[part].z);
    seat.set(...MOUNTS[part]).multiplyScalar(scale).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw).add(tool === 'drill' ? drill.position : jammer.root.position);
    g.position.lerpVectors(tray, seat, s).y += Math.sin(Math.PI * s) * 0.16;
    g.rotation.y = yaw * s;
    g.scale.setScalar(LOOSE[part] + (scale - LOOSE[part]) * s);
  }

  return {
    /** Call before the camera moves. Returns the close view, or null to leave the camera alone. `standing`: your bench, when you are near it: its parts stay in the tray. */
    sync(camera: THREE.PerspectiveCamera, dt: number, standing: PlacedHideoutItem | undefined, career: Pick<CareerEconomyState, 'bench'>): { pos: THREE.Vector3; look: THREE.Vector3 } | null {
      const on = hands.bench;
      time += dt;
      const at = on?.at ?? standing;
      root.visible = at !== undefined;
      if (!at) {
        id = '';
        return null;
      }
      if (!built) build();
      root.position.set(at.x, at.y, at.z);
      root.rotation.y = at.yaw;
      root.updateMatrixWorld();
      const { fitted, parts, scrap: pieces, precision } = bench(career);
      scrap.forEach((g, i) => { g.visible = pieces > i * 2; });
      gears.forEach((g, i) => { g.visible = precision > i; });
      drill.visible = Boolean(on?.has('drill'));
      jammer.root.visible = Boolean(on?.has('jammer'));
      ring.visible = on !== null;
      spares.scrap.visible = spares.precision.visible = false;
      if (!on) {
        id = '';
        for (const part of PART_IDS) {
          const { solid, ghost } = loose.get(part)!;
          solid.visible = parts.includes(part);
          ghost.visible = false;
          carry(part, 0);
        }
        return null;
      }
      if (id !== on.id) {
        id = on.id;
        near = 0;
        finished = hands.finished;
        from.pos.copy(camera.position);
        from.look.set(0, 0, -1).applyQuaternion(camera.quaternion).add(camera.position);
      }
      if (finished !== hands.finished) {
        finished = hands.finished;
        play('gem_drill_fit', 0.5);
      }
      const { pick, work } = hands, job = hands.job(), t = work === null ? 0 : Math.min(1, work / WORK_SEC);
      if (work === null) nextWork = 0;
      else if (time > nextWork) {
        nextWork = time + 2.5;
        play('bench_work', 0.6);
      }
      const taking = job?.kind === 'take' && work !== null && (pick === 'drill' || pick === 'jammer') ? fitted[pick] : undefined;
      // a swap: the old part comes off first, then the new one goes on
      const old = job?.kind === 'fit' && work !== null && pick !== 'drill' && pick !== 'jammer' ? fitted[PARTS[pick].tool] : undefined, off = taking ?? old;
      const offAt = taking ? 1 - t : 1 - Math.min(1, t * 2), onAt = old ? Math.max(0, t * 2 - 1) : t;
      drillPart.set(off === fitted.drill ? undefined : fitted.drill);
      jammer.show(time, off === fitted.jammer ? undefined : fitted.jammer, 'off');
      for (const part of PART_IDS) {
        const { solid, ghost } = loose.get(part)!, here = parts.includes(part), building = pick === part && job?.kind === 'build' && work !== null;
        solid.visible = here || building || off === part;
        ghost.visible = !here && !building && fitted[PARTS[part].tool] !== part;
        carry(part, off === part ? offAt : pick === part && job?.kind === 'fit' ? onAt : 0);
        if (!building) continue;
        // four pieces go over one by one, and it grows with each: for Tier 3 every other one from the Precision Parts
        const trip = (t * 4) % 1, kind = PARTS[part].precision && Math.floor(t * 4) % 2 ? 'precision' : 'scrap', spare = spares[kind], from = BINS[kind];
        spare.visible = true;
        spare.position.set(from + (SPOTS[part].x - from) * trip, TOP + 0.03 + Math.sin(Math.PI * trip) * 0.16, 0.27 + (SPOTS[part].z - 0.27) * trip);
        spare.rotation.y = t * 9;
        solid.visible = t >= 0.25;
        solid.scale.multiplyScalar(0.25 + 0.75 * Math.min(1, Math.floor(t * 4) / 3));
      }
      const big = pick === 'drill' || pick === 'jammer', wide = !big && PARTS[pick].tier === 3;
      ring.position.set(SPOTS[pick].x, TOP + 0.006, SPOTS[pick].z);
      ring.scale.set(big ? 0.4 : wide ? 0.22 : 0.11, 1, big ? 0.24 : 0.085);
      (ring.material as THREE.MeshBasicMaterial).color.setHex(job?.kind ? 0xffd35a : 0x7f8a92);

      near = Math.min(1, near + dt / LEAN_SEC);
      const s = near * near * (3 - 2 * near);
      view.pos.lerpVectors(from.pos, root.localToWorld(seat.copy(EYE)), s);
      view.look.lerpVectors(from.look, root.localToWorld(seat.copy(LOOK)), s);
      return view;
    },
    dispose(): void { scene.remove(root); },
  };
}
