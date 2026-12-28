import * as THREE from 'three';
import type { VehicleState } from '../data/types';
import { ROAD_LAYOUT, type RoadKind } from '../data/roadLayout';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { SMOKES_BELOW } from '../sim/vehiclePhysics';
import { createDamageSmoke, smokeSeverity, SMOKE_ENGINE } from '../render/damageSmoke';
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
    const puffs = smoke.group.children.filter((p) => p.visible);
    shown = Math.max(shown, puffs.length);
    for (const p of puffs) {
      top = Math.max(top, p.position.y);
      widest = Math.max(widest, p.scale.x);
      behind = Math.min(behind, p.position.z - SMOKE_ENGINE[kind][1]);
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
    name: 'damage smoke (#771): driving off, the smoke trails back over the car',
    run: () => {
      const parked = watch('sedan', car(0.2)), driving = watch('sedan', car(0.2, false, 12));
      expect(driving.behind < parked.behind - 1, `a moving car should trail its smoke: ${driving.behind} vs ${parked.behind}`);
    },
  },
];
