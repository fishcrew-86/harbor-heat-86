import * as THREE from 'three';
import type { BuildingDef } from '../data/types';
import { lastStrike, THUNDER, weatherAt, type WeatherKind } from '../sim/weather';
import type { TownClock } from '../sim/simClock';

/** How the sky and the air look in today's weather (#864), each 0..1 */
export interface WeatherLook {
  fog: number;
  storm: number;
  flash: number;
}
export const CLEAR_LOOK: WeatherLook = { fog: 0, storm: 0, flash: 0 };

/** Lightning: a flicker, then the strike itself, dying away */
function flashAt(age: number): number {
  if (age < 0 || age >= THUNDER.flashSec) return 0;
  if (age < 0.07) return 0.7;
  if (age < 0.13) return 0.15;
  return 1 - (age - 0.13) / (THUNDER.flashSec - 0.13);
}

export function lookOf(clock: Pick<TownClock, 'timeSec' | 'dayLengthSec' | 'day'>, pick?: WeatherKind): WeatherLook {
  const { kind, amount } = weatherAt(clock, pick);
  if (!amount) return CLEAR_LOOK;
  if (kind === 'fog') return { fog: amount, storm: 0, flash: 0 };
  return { fog: 0, storm: amount, flash: flashAt(lastStrike(clock, kind)?.age ?? -1) };
}

const DROPS = 5000;
const REACH = 15; // metres of rain around the camera
const ROOFS = 4;

/**
 * Rain in a box that moves with the camera. The graphics card moves every drop, so it costs one draw and no work per frame.
 * It stays out of the buildings nearest the camera, so a shop seen from the street, or from inside, is dry.
 */
export class Rain {
  readonly mesh: THREE.Mesh;
  private readonly roofs = Array.from({ length: ROOFS * 2 }, () => new THREE.Vector3(0, -1000, 0));
  private readonly u = {
    time: { value: 0 }, amount: { value: 0 }, eye: { value: new THREE.Vector3() }, tint: { value: new THREE.Color() },
    clear: { value: 0.6 }, roofs: { value: this.roofs },
  };

  constructor(scene: THREE.Scene, private readonly buildings: readonly BuildingDef[]) {
    const seed = new Float32Array(DROPS * 4 * 4), corner = new Float32Array(DROPS * 4 * 2), index: number[] = [];
    let s = 1986;
    const next = () => ((s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let i = 0; i < DROPS; i++) {
      const drop = [next(), next(), next(), next()];
      for (let c = 0; c < 4; c++) {
        seed.set(drop, (i * 4 + c) * 4);
        corner.set([c % 2 ? 1 : -1, c < 2 ? 0 : 1], (i * 4 + c) * 2);
      }
      index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DROPS * 4 * 3), 3));
    geo.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    geo.setAttribute('corner', new THREE.BufferAttribute(corner, 2));
    geo.setIndex(index);
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `
        attribute vec4 seed; attribute vec2 corner; uniform float time, amount, clear; uniform vec3 eye, roofs[${ROOFS * 2}]; varying float vA; varying vec2 vC;
        void main(){
          vec3 box = vec3(${REACH * 2}.0, 18.0, ${REACH * 2}.0);
          vec3 fall = vec3(1.6, -13.0 - 4.0 * seed.w, 0.7);
          vec3 p = mod(seed.xyz * box + fall * time - eye, box) - box * 0.5 + eye;
          vec3 dir = normalize(fall), side = normalize(cross(dir, p - eye) + vec3(1e-4));
          float d = distance(p, eye);
          float a = smoothstep(clear, clear + 1.6, d) * (1.0 - smoothstep(${REACH - 6}.0, ${REACH}.0, d)) * step(seed.w, amount);
          for (int i = 0; i < ${ROOFS}; i++) {
            vec3 lo = roofs[i * 2], hi = roofs[i * 2 + 1];
            if (p.x > lo.x && p.x < hi.x && p.z > lo.z && p.z < hi.z && p.y < hi.y) a = 0.0;
          }
          p += dir * corner.y * (0.42 + 0.3 * seed.w) + side * corner.x * (0.0035 + 0.0007 * d);
          vA = a; vC = corner;
          gl_Position = a > 0.0 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 tint; varying float vA; varying vec2 vC;
        void main(){ gl_FragColor = vec4(tint, vA * 0.34 * sin(vC.y * 3.1416)); }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** `sheltered`: under the street. `inCar`: seen from the driver's seat, so none falls in the cab. */
  update(timeSec: number, look: WeatherLook, camera: THREE.Vector3, sky: THREE.Color, sheltered: boolean, inCar: boolean): void {
    this.mesh.visible = look.storm > 0 && !sheltered;
    if (!this.mesh.visible) return;
    this.u.time.value = timeSec % 600; // kept small, or the drops stutter after hours of play
    this.u.amount.value = look.storm;
    this.u.eye.value.copy(camera);
    this.u.clear.value = inCar ? 2.2 : 0.6;
    this.u.tint.value.copy(sky).lerp(WHITE, 0.3 + 0.5 * look.flash);
    let n = 0;
    for (const b of this.buildings) {
      if (n === ROOFS) break;
      if (Math.abs(b.x - camera.x) > b.width / 2 + REACH || Math.abs(b.z - camera.z) > b.depth / 2 + REACH) continue;
      this.roofs[n * 2].set(b.x - b.width / 2, 0, b.z - b.depth / 2);
      this.roofs[n * 2 + 1].set(b.x + b.width / 2, b.baseY + b.height, b.z + b.depth / 2);
      n++;
    }
    for (; n < ROOFS; n++) this.roofs[n * 2 + 1].y = -1000;
  }
}
const WHITE = new THREE.Color(0xdfe8f5);
