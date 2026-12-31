import * as THREE from 'three';
import type { AgentState, VehicleState } from '../data/types';
import { MOTOR_EVERY } from '../audio/towSounds';
import type { Towing } from '../sim/towing';
import { CABLE_M, RATED_KN, type HookPoint, type WinchState } from '../sim/winch';
import { LIGHT_ITEM } from './crewPose';
import type { VehicleRig } from './entityMeshes';

const LINKS = 14;
/** The hook is modelled hanging this far under the pulley; its first bit is cable */
const HOOK_DROP = 0.5;
const UP = new THREE.Vector3(0, 1, 0);
const cableMat = new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.55, metalness: 0.6 });
const cableShape = new THREE.CylinderGeometry(0.018, 0.018, 1, 6, 1, true);

/** A truck whose cable to draw: what it holds, or who has the hook in their hand */
export interface CableOf {
  id: string;
  truck: VehicleState;
  rig: VehicleRig;
  winch: WinchState;
  load: HookPoint | null;
  holder: Holder | undefined;
}
type Holder = Pick<AgentState, 'pos' | 'yaw'>;

interface Line { cable: THREE.InstancedMesh; hook: THREE.Object3D | null; end: THREE.Vector3; nextMotor: number }

/** The cable and hook out behind every tow truck, the mark on what the hook would go on, and what the winch sounds like (#865) */
export class TowCables {
  readonly root = new THREE.Group();
  private readonly lines = new Map<string, Line>();
  private readonly mark: THREE.Group;

  constructor(private readonly towing: Towing, private readonly playSfx: (id: string, volume?: number) => void) {
    this.root.name = 'tow-cables';
    this.mark = createMark();
    this.root.add(this.mark);
  }

  /** Everything as drawn this frame. `friends`: their trucks */
  update(vehicles: readonly VehicleState[], rigs: ReadonlyMap<string, VehicleRig>, agents: readonly AgentState[], target: HookPoint | null, time: number, camera: THREE.Camera, friends: readonly CableOf[] = []): void {
    const far = (p: { x: number; y: number; z: number }) => Math.hypot(p.x - camera.position.x, p.y - camera.position.y, p.z - camera.position.z);
    const trucks = [...friends];
    for (const truck of vehicles) {
      const w = truck.winch, rig = rigs.get(truck.id);
      if (w && rig) trucks.push({ id: truck.id, truck, rig, winch: w, load: this.towing.held(truck, vehicles), holder: agents.find((a) => a.id === w.by) });
    }
    for (const [id, line] of this.lines) {
      if (trucks.some((t) => t.id === id)) continue;
      this.root.remove(line.cable);
      if (line.hook) this.root.remove(line.hook);
      line.cable.dispose();
      this.lines.delete(id);
    }
    for (const { id, truck, rig, winch: w, load, holder: person } of trucks) {
      const pulley = rig.bodyGroup.getObjectByName('pulley'), stowed = rig.bodyGroup.getObjectByName('hook');
      if (!pulley || !stowed) continue;
      const away = w.mode !== 'home' || w.out > 0.7;
      stowed.visible = !away;
      let line = this.lines.get(id);
      if (!line) {
        if (!away) continue;
        const cable = new THREE.InstancedMesh(cableShape, cableMat, LINKS);
        cable.frustumCulled = false;
        cable.castShadow = true;
        const hook = stowed.clone();
        hook.visible = true;
        hook.matrixAutoUpdate = hook.matrixWorldAutoUpdate = true;
        this.root.add(cable, hook);
        this.lines.set(id, line = { cable, hook, end: new THREE.Vector3(), nextMotor: 0 });
      }
      line.cable.visible = away;
      if (line.hook) line.hook.visible = away;
      if (!away) continue;

      const from = pulley.getWorldPosition(new THREE.Vector3());
      const holder = w.mode === 'held' && person;
      let middle = 0; // from the pulley to the load's middle, which is what the winch measures
      if (load) {
        line.end.copy(load.at() as THREE.Vector3);
        const x = from.x - line.end.x, z = from.z - line.end.z, flat = Math.hypot(x, z);
        middle = line.end.distanceTo(from);
        const out = flat > 0.01 ? (load.side?.(x / flat, z / flat) ?? 0) + (load.top ? 0.08 : 0) : 0;
        line.end.y += (load.top ?? 0) * THREE.MathUtils.clamp((out + 0.8 - flat) / 0.8, 0, 1);
        line.end.x += (x / flat || 0) * out;
        line.end.z += (z / flat || 0) * out;
      }
      else if (holder) inHand(holder, line.end);
      else {
        // wound home along the ground, then up to the boom
        const flat = new THREE.Vector3(line.end.x - from.x, 0, line.end.z - from.z), drop = from.y - truck.pos.y - 0.25;
        const reach = Math.sqrt(Math.max(0, w.out ** 2 - drop ** 2));
        flat.setLength(Math.max(0.001, Math.min(reach, flat.length())));
        line.end.set(from.x + flat.x, from.y - Math.min(drop, w.out), from.z + flat.z);
      }
      const toHook = line.end.clone().sub(from), gap = toHook.length();
      // a slack cable hangs, and lies on the road where it reaches it
      const slack = load && w.mode === 'lifted' ? 0 : Math.max(0, Math.min(CABLE_M, w.out) - (middle || gap)), sag = Math.min(2.2, Math.sqrt(0.375 * gap * slack));
      const ground = truck.pos.y + 0.03, low = Math.min(ground, line.end.y - (load?.under ?? 0.4) + 0.03); // the load can lie lower than the truck
      const top = line.end.clone().addScaledVector(toHook, -Math.min(1, HOOK_DROP / Math.max(gap, 0.01)));
      if (holder) top.y = Math.max(top.y, line.end.y - 0.1);
      let a = from.clone();
      const step = new THREE.Vector3(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1);
      for (let i = 1; i <= LINKS; i++) {
        const k = i / LINKS, b = from.clone().lerp(top, k);
        b.y = Math.max(b.y - sag * 4 * k * (1 - k), ground + (low - ground) * k);
        step.copy(b).sub(a);
        const l = Math.max(0.001, step.length());
        q.setFromUnitVectors(UP, step.divideScalar(l));
        m.compose(a.clone().add(b).multiplyScalar(0.5), q, s.set(1, l * 1.04, 1));
        line.cable.setMatrixAt(i - 1, m);
        a = b;
        if (i === LINKS && line.hook) {
          line.hook.position.copy(b);
          line.hook.quaternion.setFromUnitVectors(UP, step.negate());
        }
      }
      line.cable.instanceMatrix.needsUpdate = true;

      const turning = w.mode === 'hooked' ? w.reel !== 0 : w.mode === 'home';
      if (turning && time >= line.nextMotor) {
        const v = 1 - far(from) / 35;
        if (v > 0) this.playSfx(w.pull > RATED_KN * 0.55 ? 'tow_motor_strain' : 'tow_motor', v * v * 0.8);
        line.nextMotor = time + MOTOR_EVERY;
      } else if (!turning) line.nextMotor = 0;
    }
    for (const { kind, at } of this.towing.sounds.splice(0)) {
      const v = 1 - far(at) / 40;
      if (v > 0) this.playSfx(`tow_${kind}`, v * v);
    }
    this.mark.visible = target !== null;
    if (target) {
      const at = target.at();
      this.mark.position.set(at.x, at.y, at.z);
      this.mark.quaternion.copy(camera.quaternion);
      this.mark.scale.setScalar(1 + 0.12 * Math.sin(time * 6));
    }
  }
}

/** Where the right hand of someone carrying a light thing is */
function inHand(a: Holder, out: THREE.Vector3): void {
  const { right, up, forward } = LIGHT_ITEM, sin = Math.sin(a.yaw), cos = Math.cos(a.yaw);
  out.set(a.pos.x - cos * right + sin * forward, a.pos.y + up - 0.12, a.pos.z + sin * right + cos * forward);
}

/** An amber ring where the hook will go, seen through the car it is on */
function createMark(): THREE.Group {
  const mark = new THREE.Group();
  const ring = (r: number, width: number, color: number, order: number) => {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(r - width, r, 28), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92, depthTest: false, toneMapped: false }));
    mesh.renderOrder = order;
    return mesh;
  };
  mark.add(ring(0.235, 0.075, 0x1b1204, 998), ring(0.22, 0.045, 0xffb020, 999));
  mark.visible = false;
  return mark;
}
