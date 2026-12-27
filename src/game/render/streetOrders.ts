import * as THREE from 'three';
import { resolveCityPlacementVec3 } from '../data/sites';
import type { CityConfig } from '../data/types';
import type { SimSnapshot } from '../sim/simulation';
import { MAX_OPEN_ORDERS } from '../sim/streetOrders';
import { glowsAtNight } from './atmosphere';
import { dropRing } from './deadDrop';
import { createAgentRig, type AgentRig } from './entityMeshes';
import { lampGlow } from './lampLight';

/** Customer coats and shirts, picked by their name so the same customer always looks the same */
const LOOKS = [[0x7a3b52, 0xe8c26a], [0x35506b, 0xd9d2c0], [0x5d6b3a, 0xc9543f], [0x8a5a34, 0x2f3b52], [0x54406e, 0xe39a5b], [0x3d5f5a, 0xe6dcc6]] as const;

const nightLifted = new WeakMap<THREE.Material, THREE.Material>();

/** They stand still in the dark, so their own colours come up a little after sunset. By day nothing changes. */
export function easierToSeeAtNight(person: THREE.Object3D): void {
  person.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const mat = o.material;
    if (!(mat instanceof THREE.MeshStandardMaterial)) return;
    let copy = nightLifted.get(mat);
    if (!copy) {
      const cloned = mat.clone();
      if (cloned.vertexColors) {
        const before = cloned.onBeforeCompile;
        const key = cloned.customProgramCacheKey();
        cloned.customProgramCacheKey = () => `${key}|customerNightLift`;
        cloned.onBeforeCompile = (shader, renderer) => {
          before.call(cloned, shader, renderer);
          shader.uniforms.uCustomerLift = lampGlow;
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform float uCustomerLift;')
            .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * 0.22 * uCustomerLift;');
        };
      } else {
        cloned.emissive.copy(cloned.color);
        glowsAtNight(cloned, 'emissiveIntensity', 0, 0.22);
      }
      nightLifted.set(mat, cloned);
      copy = cloned;
    }
    o.material = copy;
  });
}

/** Where an accepted street order goes next (#3): a ring at the spot, and the customer once you have their package */
export class StreetOrderMeshes {
  private readonly spots: { people: Map<number, AgentRig>; root: THREE.Group }[] = [];

  constructor(scene: THREE.Scene, private readonly city: CityConfig) {
    for (let i = 0; i < MAX_OPEN_ORDERS; i++) {
      const root = new THREE.Group();
      root.add(dropRing());
      root.visible = false;
      scene.add(root);
      this.spots.push({ people: new Map(), root });
    }
  }

  update(snap: SimSnapshot): void {
    const orders = snap.career.streetOrders?.offers.filter((o) => o.status === 'accepted') ?? [];
    this.spots.forEach(({ people, root }, i) => {
      const order = orders[i];
      root.visible = Boolean(order);
      if (!order) return;
      const pos = resolveCityPlacementVec3(this.city, order.pickedUp ? order.dropId : order.supplierId);
      root.position.set(pos.x, pos.y, pos.z);
      const look = [...order.buyerName].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % LOOKS.length;
      const waits = order.pickedUp && order.handoff === 'meet';
      if (waits && !people.has(look)) {
        const rig = createAgentRig(LOOKS[look][0], LOOKS[look][1]);
        rig.maskMesh.visible = false;
        easierToSeeAtNight(rig.root);
        root.add(rig.root);
        people.set(look, rig);
      }
      const me = snap.localAgent.pos;
      for (const [key, rig] of people) {
        rig.root.visible = waits && key === look;
        rig.root.rotation.y = Math.atan2(me.x - pos.x, me.z - pos.z);
        // one hand up, so they stand out from people passing by
        const close = Math.hypot(me.x - pos.x, me.z - pos.z) < 30;
        rig.leftArm.rotation.z = close ? 2.65 + 0.25 * Math.sin(snap.townClock.timeSec * 5) : 0;
      }
    });
  }
}
