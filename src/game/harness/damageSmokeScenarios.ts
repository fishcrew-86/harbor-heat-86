import * as THREE from 'three';
import type { VehicleState } from '../data/types';
import { DRIVER_EYE, ROAD_LAYOUT, type RoadKind } from '../data/roadLayout';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { SMOKES_BELOW } from '../sim/vehiclePhysics';
import { createDamageSmoke, GARBAGE_TRUCK_ENGINE, smokeSeverity, SMOKE_ENGINE } from '../render/damageSmoke';
import { removeRig } from '../render/disposeRig';
import { easeObjectFade, OCCLUDER_ALPHA } from '../render/occlusionFade';
import type { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const car = (share: number, disabled = false, speed = 0) => ({ health: 100 * share, maxHealth: 100, disabled, speed }) as VehicleState;

/** Over a few seconds of puffing: how many puffs show, how high the column gets and how dark it is */
function watch(kind: RoadKind, v: VehicleState) {
  const smoke = createDamageSmoke(SMOKE_ENGINE[kind], ROAD_LAYOUT[kind].roof);
  let top = -Infinity, shown = 0, widest = 0, behind = 0;
  for (let t = 0; t < 5; t += 1 / 30) {
    smoke.update(v, t);
    const puffs = smoke.puffs.filter((p) => p.alpha > 0);
    shown = Math.max(shown, puffs.length);
    for (const p of puffs) {
      top = Math.max(top, p.at.y);
      widest = Math.max(widest, p.size);
      behind = Math.min(behind, p.at.z - SMOKE_ENGINE[kind][1]);
    }
  }
  const color = ((smoke.group.children[0] as THREE.Mesh).material as THREE.MeshLambertMaterial).color;
  return { top, shown, widest, behind, light: color.getHSL({ h: 0, s: 0, l: 0 }).l };
}

export const damageSmokeScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'damage smoke (#771): it leaves the front of every road vehicle and rises well clear of its roof',
    run: () => {
      for (const kind of Object.keys(SMOKE_ENGINE) as RoadKind[]) {
        const { length } = VEHICLE_ARCHETYPES[kind];
        const [, z] = SMOKE_ENGINE[kind];
        expect(z > length * 0.25 && z < length / 2, `${kind}: the smoke should start over the engine, ${z} m forward of ${length / 2}`);
        const { top } = watch(kind, car(SMOKES_BELOW * 0.9));
        expect(top > ROAD_LAYOUT[kind].roof + 1.2, `${kind}: the column tops out at ${top.toFixed(2)} m, under 1.2 m above its ${ROAD_LAYOUT[kind].roof} m roof`);
      }
    },
  },
  {
    name: 'damage smoke (#771): the worse the damage, the more, the bigger and the darker the smoke',
    run: () => {
      expect(smokeSeverity(car(SMOKES_BELOW * 0.99)) < 0.05 && smokeSeverity(car(0.5, true)) === 1, 'severity runs from just smoking to a wreck');
      const hurt = watch('van', car(0.4)), bad = watch('van', car(0.15)), wreck = watch('van', car(0, true));
      expect(hurt.shown < bad.shown && bad.shown <= wreck.shown, `puffs ${hurt.shown}, ${bad.shown}, ${wreck.shown}`);
      expect(hurt.widest < bad.widest && bad.widest < wreck.widest, `widest puff ${hurt.widest}, ${bad.widest}, ${wreck.widest}`);
      expect(hurt.top < wreck.top, `a wreck's column should climb higher: ${hurt.top} vs ${wreck.top}`);
      expect(hurt.light > bad.light && bad.light > wreck.light, `grey to black: ${hurt.light}, ${bad.light}, ${wreck.light}`);
    },
  },
  {
    name: 'damage smoke (#771): it never goes through the cab, however bad the damage or fast the drive',
    run: () => {
      const rigs = [...Object.keys(SMOKE_ENGINE) as RoadKind[], 'garbage_truck' as const].map((kind) => kind === 'garbage_truck'
        ? { kind, engine: GARBAGE_TRUCK_ENGINE, roof: VEHICLE_ARCHETYPES[kind].height } : { kind, engine: SMOKE_ENGINE[kind], roof: ROAD_LAYOUT[kind].roof });
      for (const { kind, engine, roof } of rigs) {
        const [ex, ey, ez] = DRIVER_EYE[kind]!;
        for (const v of [car(0.4), car(0.15), car(0, true), car(0.15, false, 20)]) {
          const smoke = createDamageSmoke(engine, roof);
          for (let t = 0; t < 5; t += 1 / 30) {
            smoke.update(v, t);
            for (const p of smoke.puffs.filter((q) => q.alpha > 0)) {
              // either side of the cab alike: a passenger has eyes too
              const near = Math.hypot(Math.abs(p.at.x) - ex, p.at.y - ey, p.at.z - ez) - p.size / 2;
              expect(near > 0.15, `${kind}: a puff comes ${near.toFixed(2)} m from the driver's eyes`);
            }
          }
        }
      }
    },
  },
  {
    name: "damage smoke (#771): one car fading or leaving town doesn't touch another's smoke",
    run: () => {
      const make = () => {
        const smoke = createDamageSmoke(SMOKE_ENGINE.sedan, ROAD_LAYOUT.sedan.roof);
        const root = new THREE.Group().add(smoke.group);
        smoke.update(car(0.4), 1);
        return { smoke, root, puff: smoke.group.children[0] as THREE.InstancedMesh };
      };
      const a = make(), b = make();
      const paintOf = (m: THREE.Mesh) => m.material as THREE.MeshLambertMaterial;
      const full = paintOf(b.puff).opacity;
      for (let i = 0; i < 60; i++) easeObjectFade(a.root, OCCLUDER_ALPHA);
      expect(paintOf(a.puff).opacity < full && paintOf(b.puff).opacity === full, "only a's smoke fades");
      a.smoke.update(car(0, true), 2); // worse damage while faded
      expect(paintOf(a.puff).opacity < full, 'darker smoke stays faded');
      for (let i = 0; i < 60; i++) easeObjectFade(a.root, 1);
      expect(paintOf(a.puff).opacity === full, 'and comes back in full');
      let freed = 0, own = 0;
      b.puff.geometry.addEventListener('dispose', () => freed++);
      a.puff.addEventListener('dispose', () => own++);
      removeRig(a.root);
      expect(!freed, "removing one car must not free the shape the others' smoke is drawn with");
      expect(own === 1, 'but it frees its own list of puffs');
    },
  },
  {
    name: 'damage smoke (#771): driving off, the smoke trails back over the car',
    run: () => {
      const parked = watch('sedan', car(0.2)), driving = watch('sedan', car(0.2, false, 12));
      expect(driving.behind < parked.behind - 1, `a moving car should trail its smoke: ${driving.behind} vs ${parked.behind}`);
    },
  },
  {
    name: 'damage smoke (#750): puffs are see-through, thin out to nothing, and a car draws them all in one go',
    run: () => {
      const smoke = createDamageSmoke(SMOKE_ENGINE.sedan, ROAD_LAYOUT.sedan.roof);
      expect(smoke.group.children.length === 1, `one draw a car, not ${smoke.group.children.length}`);
      const cloud = smoke.group.children[0] as THREE.InstancedMesh, paint = cloud.material as THREE.MeshLambertMaterial;
      expect(paint.transparent && !paint.depthWrite, "see-through, and it must not hide what's drawn behind it later");
      for (const v of [car(0.4), car(0, true), car(0.15, false, 20)]) {
        const last = smoke.puffs.map(() => 0);
        for (let t = 0; t < 5; t += 1 / 60) {
          smoke.update(v, t);
          for (const [i, p] of smoke.puffs.entries()) {
            expect(p.alpha < 0.95, `a puff is as good as solid: ${p.alpha}`);
            // gone before it starts again at the engine, or it would blink out of the top of the column
            if (t > 0 && p.alpha > 0 && last[i] > 0) expect(Math.abs(p.alpha - last[i]) < 0.12, `puff ${i} jumps from ${last[i].toFixed(2)} to ${p.alpha.toFixed(2)}`);
            last[i] = p.alpha;
            const { center, radius } = cloud.boundingSphere!;
            expect(p.alpha === 0 || p.at.distanceTo(center) + p.size * 0.72 < radius, `a puff at ${p.at.toArray().map((n) => n.toFixed(1))} is outside what the camera checks`);
          }
        }
      }
    },
  },
];
