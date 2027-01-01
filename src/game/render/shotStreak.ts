import * as THREE from 'three';

const TRACER_SEC = 0.07;
const FLASH_SEC = 0.05;

/** A thin glowing box stretched from muzzle to impact */
const tracerGeo = new THREE.BoxGeometry(0.025, 0.025, 1).translate(0, 0, 0.5);
/** A small star of crossed quads */
const flashGeo = new THREE.BufferGeometry();
const quads: number[] = [];
for (const a of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
  const c = Math.cos(a) * 0.14;
  const s = Math.sin(a) * 0.14;
  quads.push(-c, -s, 0, c, s, 0, c, s, 0.32, -c, -s, 0, c, s, 0.32, -c, -s, 0.32);
}
flashGeo.setAttribute('position', new THREE.Float32BufferAttribute(quads, 3));

/** The muzzle flash and tracers of one shot, used again for the next. `light` is shared: the newest flash has it. */
export class ShotStreak {
  /** One per pellet, all sharing a material */
  private readonly tracers: THREE.Mesh[] = [];
  private readonly tracerMat = new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, fog: false, depthWrite: false });
  private readonly flashMat = new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, side: THREE.DoubleSide, fog: false, depthWrite: false });
  private readonly flash = new THREE.Mesh(flashGeo, this.flashMat);
  private tracerT0 = -Infinity;
  private flashT0 = -Infinity;
  private near = false;
  private ends: THREE.Vector3[] = [];
  private lead = 0;

  constructor(scene: THREE.Scene, private readonly light: THREE.PointLight, pellets: number) {
    for (let i = 0; i < pellets; i++) this.tracers.push(new THREE.Mesh(tracerGeo, this.tracerMat));
    for (const mesh of [this.flash, ...this.tracers]) {
      mesh.visible = false;
      mesh.raycast = () => {};
      scene.add(mesh);
    }
  }

  /**
   * `near`: from the first-person gun, under a metre from the camera. It draws its own flash on its muzzle, so only the
   * light is ours. `lead`: how far down the shot the tracers start, in metres.
   */
  public fire(from: THREE.Vector3, ends: THREE.Vector3[], suppressed: boolean, simSec: number, near = false, lead = 0): void {
    this.near = near;
    this.tracerT0 = simSec;
    this.ends = ends;
    this.lead = lead;
    this.startFrom(from);
    this.flash.position.copy(from);
    this.flash.lookAt(ends[0]);
    this.flash.rotateZ(Math.random() * Math.PI);
    this.flashT0 = suppressed ? -Infinity : simSec; // a suppressor hides the flash
    if (suppressed) return;
    this.light.position.copy(from);
    // the gun is right under the light: a metre down the shot it lights the scene instead
    if (near) this.light.position.add(ends[0].clone().sub(from).normalize());
    this.light.userData.streak = this;
  }

  /** Lays the tracers from here to where they land. The first-person gun calls it again as the kick moves its muzzle. */
  public startFrom(from: THREE.Vector3): void {
    this.tracers.forEach((tracer, i) => {
      const end = this.ends[i], len = end ? from.distanceTo(end) : 0;
      tracer.userData.live = len > 0.05;
      if (!tracer.userData.live) return;
      tracer.position.copy(from);
      tracer.lookAt(end);
      const skip = Math.min(this.lead, len / 2);
      tracer.translateZ(skip);
      tracer.scale.set(1, 1, len - skip);
    });
  }

  public animate(simSec: number): void {
    const ta = simSec - this.tracerT0;
    const tracing = ta >= 0 && ta < TRACER_SEC;
    for (const tracer of this.tracers) tracer.visible = tracing && tracer.userData.live;
    if (tracing) this.tracerMat.opacity = 0.9 * (1 - ta / TRACER_SEC);

    const fa = simSec - this.flashT0;
    const on = fa >= 0 && fa < FLASH_SEC;
    this.flash.visible = on && !this.near;
    if (this.light.userData.streak === this) this.light.intensity = on ? 11 * (this.near ? 0.3 : 1) * (1 - fa / FLASH_SEC) : 0;
    if (!on) return;
    this.flashMat.opacity = 1 - fa / FLASH_SEC;
    this.flash.scale.setScalar(0.8 + fa * 8);
  }
}
