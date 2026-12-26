import { handsOnMask } from '../sim/maskUp';
import { BELOW, TUNNEL_UNIFORMS } from './tunnelLight';
import * as THREE from 'three';
import { ACTION_CUES, RELOAD_CUES, shotSfx } from '../audio/gunSounds';
import { playGameSfx } from '../audio/sfxPlayer';
import { GUNS, isGun } from '../data/gunConfig';
import type { AgentState, ItemEntity, ShotEvent } from '../data/types';
import type { SimSnapshot } from '../sim/simulation';
import type { AgentRig, ItemRig } from './entityMeshes';
import { createGunModel, gunModelKind } from './gunMeshes';
import { clearLongGunPose, foldBipod, poseLongGun } from './gunPoses';

/** After a shot the gun stays raised this long (seconds) even without holding aim. */
const RAISED_AFTER_SHOT_SEC = 0.7;
const TRACER_SEC = 0.07;
const FLASH_SEC = 0.05;
const SPARK_SEC = 0.32;
const HIT_MARK_SEC = 0.22;
/** The slide snaps back, then runs forward more slowly (seconds from the shot) */
const SLIDE_BACK_SEC = 0.03;
const SLIDE_HOME_SEC = 0.15;

/** The pistol mesh's barrel points along its +Z with the grip below; in the arm's frame the hand points along -Y from the elbow. */
const GUN_IN_HAND = new THREE.Matrix4().compose(
  new THREE.Vector3(0, -0.398, 0.03),
  new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2),
  new THREE.Vector3(1, 1, 1)
);

interface Spark {
  mesh: THREE.Mesh;
  origin: THREE.Vector3;
  vel: THREE.Vector3;
  t0: number;
}

/**
 * Everything the player sees and hears of the guns: the one in hand (raised while aiming or just
 * after a shot), the centre-screen crosshair with a hit marker, and per shot a muzzle flash, a tracer, impact
 * sparks, the shot sound and a camera kick. Shots come from the simulation's `shotEvents`.
 */
export class GunFx {
  private readonly crosshair: HTMLDivElement;
  /** Fully aimed down iron sights in first person: the gun's own sights are the aim, so the crosshair steps aside (hit markers still show) */
  public sightsUp = false;
  /** Fully aimed through a scope in first person: the screen becomes the scope view (the crosshair is its reticle) */
  public scopedUp = false;
  private readonly scope: HTMLDivElement;
  private lastSeq = -1;
  private lastLocalShotSec = -Infinity;
  /** When each gun last fired, by item id */
  private readonly firedSec = new Map<string, number>();
  /** Sounds of working the gun in hand, still to come: dropped if it is put away or the reload is cut short */
  private cues: { atSec: number; sfx: string; gunId: string; reload: boolean }[] = [];
  private lastReload: AgentState['reload'];
  private lastSuppressor: { gunId: string; state: ItemEntity['suppressor'] } | undefined;
  private hitMarkSec = -Infinity;
  private hitMarkKill = false;
  /** Where your own shots leave when the gun you see isn't the body's (the first-person gun, #650) */
  public localMuzzle: ((out: THREE.Vector3) => THREE.Vector3 | null) | null = null;

  /** One per pellet, all sharing a material */
  private readonly tracers: THREE.Mesh[] = [];
  private readonly tracerMat = new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, fog: false, depthWrite: false });
  private tracerT0 = -Infinity;
  private readonly flash: THREE.Mesh;
  private readonly flashLight: THREE.PointLight;
  private flashT0 = -Infinity;
  /** The flash is sized for a gun seen from the chase camera; the first-person gun is under a metre away */
  private flashScale = 1;
  private flashDrawnHere = true;
  private readonly sparks: Spark[] = [];
  private readonly sparkGeo = new THREE.BoxGeometry(0.05, 0.05, 0.05);
  private readonly sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, fog: false });
  private readonly bloodMat = new THREE.MeshBasicMaterial({ color: 0xb91c1c, transparent: true, fog: false });
  private readonly tmpM = new THREE.Matrix4();
  private readonly tmpV = new THREE.Vector3();
  private readonly tmpV2 = new THREE.Vector3();
  private readonly tmpQ = new THREE.Quaternion();
  private readonly tmpS = new THREE.Vector3();

  constructor(
    private readonly scene: THREE.Scene,
    overlayRoot: HTMLElement,
    private readonly onRecoil: (radians: number) => void, private readonly through: (pos: { x: number; y: number; z: number }) => number = () => 1
  ) {
    this.crosshair = document.createElement('div');
    this.crosshair.className = 'hh-crosshair';
    this.crosshair.innerHTML = '<i class="hh-ch-dot"></i><i class="hh-ch-l"></i><i class="hh-ch-r"></i><i class="hh-ch-t"></i><i class="hh-ch-b"></i><i class="hh-ch-x"></i>';
    overlayRoot.appendChild(this.crosshair);
    this.scope = document.createElement('div');
    this.scope.className = 'hh-scope';
    overlayRoot.prepend(this.scope); // first, so the HUD draws over the scope's dark surround
    const style = document.createElement('style');
    style.textContent = `
      .hh-crosshair { position: absolute; left: 50%; top: 50%; width: 0; height: 0; pointer-events: none; z-index: 30; display: none; --gap: 9px; }
      .hh-crosshair i { position: absolute; background: #fff7e6; box-shadow: 0 0 2px #000, 0 0 1px #000; transition: transform 60ms linear; }
      .hh-ch-dot { width: 3px; height: 3px; left: -1.5px; top: -1.5px; border-radius: 50%; }
      .hh-ch-l, .hh-ch-r { width: 7px; height: 2px; top: -1px; }
      .hh-ch-t, .hh-ch-b { width: 2px; height: 7px; left: -1px; }
      .hh-ch-l { left: calc(-1 * var(--gap) - 7px); } .hh-ch-r { left: var(--gap); }
      .hh-ch-t { top: calc(-1 * var(--gap) - 7px); } .hh-ch-b { top: var(--gap); }
      .hh-ch-x { display: none; width: 22px; height: 22px; left: -11px; top: -11px; background: none !important; box-shadow: none !important;
        background-image: linear-gradient(45deg, transparent 45%, currentColor 45%, currentColor 55%, transparent 55%), linear-gradient(-45deg, transparent 45%, currentColor 45%, currentColor 55%, transparent 55%) !important; color: #fff; filter: drop-shadow(0 0 1px #000); }
      .hh-crosshair.hh-hit .hh-ch-x { display: block; }
      .hh-crosshair.hh-kill .hh-ch-x { color: #ff4d4d; }
      .hh-crosshair.hh-aim { --gap: 5px; }
      .hh-crosshair.hh-sights i:not(.hh-ch-x) { display: none; }
      .hh-scope { position: absolute; inset: 0; pointer-events: none; display: none;
        background: radial-gradient(circle at 50% 50%, transparent 0, transparent 41vh, #0b0d10 41.6vh, #0b0d10 43vh, rgba(4,5,7,0.96) 43.4vh); }
      .hh-scope::after { content: ''; position: absolute; left: 50%; top: 50%; width: 82vh; height: 82vh; transform: translate(-50%, -50%); border-radius: 50%;
        box-shadow: inset 0 0 6vh rgba(0,0,0,0.55); }
      .hh-crosshair.hh-hip i:not(.hh-ch-x) { opacity: 0.75; }
    `;
    overlayRoot.appendChild(style);

    // Tracer: a thin glowing box stretched from muzzle to impact.
    const tracerGeo = new THREE.BoxGeometry(0.025, 0.025, 1).translate(0, 0, 0.5);
    for (let i = 0; i < Math.max(...Object.values(GUNS).map((g) => g.pellets)); i++) {
      const tracer = new THREE.Mesh(tracerGeo, this.tracerMat);
      tracer.visible = false;
      tracer.raycast = () => {};
      this.tracers.push(tracer);
      scene.add(tracer);
    }
    // Muzzle flash: a small star of crossed quads plus a light that is always in the scene (intensity 0 at
    // rest), so firing never changes the light count and never recompiles shaders.
    const flashGeo = new THREE.BufferGeometry();
    const quads: number[] = [];
    for (const a of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
      const c = Math.cos(a) * 0.14;
      const s = Math.sin(a) * 0.14;
      quads.push(-c, -s, 0, c, s, 0, c, s, 0.32, -c, -s, 0, c, s, 0.32, -c, -s, 0.32);
    }
    flashGeo.setAttribute('position', new THREE.Float32BufferAttribute(quads, 3));
    this.flash = new THREE.Mesh(flashGeo, new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, side: THREE.DoubleSide, fog: false, depthWrite: false }));
    this.flash.visible = false;
    this.flash.raycast = () => {};
    scene.add(this.flash);
    this.flashLight = new THREE.PointLight(0xffb54a, 0, 9, 2);
    scene.add(this.flashLight);
  }

  /** How the agent's rig should hold its gun this frame. */
  public gunPose(agent: AgentState, snap: Pick<SimSnapshot, 'items' | 'shotEvents'>, simSec: number): 'none' | 'concealed' | 'low' | 'aim' {
    if (agent.vehicleId) return 'none';
    if (agent.storeCrew) return agent.aiming && !agent.pose ? 'aim' : 'none'; // holstered until they need it (#558)
    const heldId = agent.slots[agent.activeSlot];
    if (!heldId) return 'none';
    const held = snap.items.find((i) => i.id === heldId);
    if (!held || !isGun(held.kind)) return 'none';
    if ((agent.isLocal && !agent.masked) || handsOnMask(agent)) return 'concealed';
    const justShot = agent.isLocal && simSec - this.lastLocalShotSec < RAISED_AFTER_SHOT_SEC && simSec >= this.lastLocalShotSec;
    // A shot this frame that update() has not played yet: raise the gun now so the flash leaves the muzzle.
    const pendingShot = this.lastSeq >= 0 && snap.shotEvents.some((e) => e.seq > this.lastSeq && e.shooterId === agent.id && e.kind === 'shot');
    return agent.aiming || justShot || pendingShot ? 'aim' : 'low';
  }

  /**
   * Call once per render after the item poses and cargo transitions have been applied.
   * `showCrosshair`: the local player is on foot in a normal third-person view with no menu open.
   */
  public update(snap: SimSnapshot, simSec: number, itemRigs: Map<string, ItemRig>, showCrosshair: boolean): void {
    this.consumeShots(snap, simSec, itemRigs);
    this.playHandling(snap, simSec);
    this.animate(simSec);
    for (const item of snap.items) {
      const gun = itemRigs.get(item.id)?.gun;
      if (!gun) continue;
      gun.setSuppressed(item.suppressor === 'fitted');
      if (item.kind === 'machine_gun') foldBipod(gun);
      const age = simSec - (this.firedSec.get(item.id) ?? -Infinity);
      // An empty magazine leaves the slide locked back.
      const back = age < SLIDE_BACK_SEC ? age / SLIDE_BACK_SEC : item.ammo === 0 ? 1 : 1 - (age - SLIDE_BACK_SEC) / (SLIDE_HOME_SEC - SLIDE_BACK_SEC);
      gun.cycle(THREE.MathUtils.clamp(back, 0, 1));
    }

    const me = snap.localAgent;
    const pose = this.gunPose(me, snap, simSec);
    const visible = showCrosshair && !me.maskUp && pose !== 'none' && pose !== 'concealed' && me.alive;
    this.crosshair.style.display = visible ? 'block' : 'none';
    this.scope.style.display = visible && this.scopedUp && me.aiming ? 'block' : 'none';
    if (visible) {
      const hitAge = simSec - this.hitMarkSec;
      const hit = hitAge >= 0 && hitAge < HIT_MARK_SEC;
      this.crosshair.classList.toggle('hh-hit', hit);
      this.crosshair.classList.toggle('hh-kill', hit && this.hitMarkKill);
      this.crosshair.classList.toggle('hh-aim', Boolean(me.aiming));
      this.crosshair.classList.toggle('hh-hip', !me.aiming);
      this.crosshair.classList.toggle('hh-sights', this.sightsUp && Boolean(me.aiming));
    }
  }

  public setVisible(visible: boolean): void {
    if (!visible) this.crosshair.style.display = this.scope.style.display = 'none';
  }

  /**
   * Puts each gun in its holder's hands before cargo transitions are applied, and a long gun's holder in its pose.
   * Call after the rigs have their walking poses.
   */
  public placeHeldGuns(snap: SimSnapshot, simSec: number, itemRigs: Map<string, ItemRig>, agentRigs: Map<string, AgentRig>): void {
    for (const a of snap.agents) {
      const holder = agentRigs.get(a.id);
      if (holder) clearLongGunPose(holder);
      if (holder && a.storeCrew) {
        const gun = this.crewGun(holder);
        gun.visible = this.gunPose(a, snap, simSec) === 'aim';
      }
      if (a.vehicleId) continue;
      const heldId = a.slots[a.activeSlot];
      if (!heldId) continue;
      const itemRig = itemRigs.get(heldId);
      const rig = agentRigs.get(a.id);
      if (!itemRig || !rig) continue;
      const item = snap.items.find((i) => i.id === heldId);
      if (!item || !isGun(item.kind) || item.holderId !== a.id) continue;
      if (!rig.root.visible || (a.isLocal && !a.masked) || handsOnMask(a)) {
        itemRig.root.visible = false;
        continue;
      }
      itemRig.root.visible = true;
      const kind = gunModelKind(item.kind);
      if (kind !== 'pistol') {
        poseLongGun(rig, itemRig.root, kind, this.gunPose(a, snap, simSec) === 'aim', a.pitch);
        continue;
      }
      const elbow = rig.rightArm.userData.elbow as THREE.Group;
      elbow.updateWorldMatrix(true, false);
      this.tmpM.multiplyMatrices(elbow.matrixWorld, GUN_IN_HAND);
      this.tmpM.decompose(itemRig.root.position, itemRig.root.quaternion, this.tmpS);
    }
  }

  /** A guard's or officer's own pistol: part of them, not an item */
  private crewGun(rig: AgentRig): THREE.Object3D {
    const held = rig.root.userData.crewGun as THREE.Object3D | undefined;
    if (held) return held;
    const { root } = createGunModel('pistol');
    GUN_IN_HAND.decompose(root.position, root.quaternion, root.scale);
    (rig.rightArm.userData.elbow as THREE.Group).add(root);
    return rig.root.userData.crewGun = root;
  }

  private consumeShots(snap: SimSnapshot, simSec: number, itemRigs: Map<string, ItemRig>): void {
    const events = snap.shotEvents;
    if (this.lastSeq < 0) {
      // First frame: don't replay shots fired before this renderer existed.
      this.lastSeq = events.length > 0 ? events[events.length - 1].seq : 0;
      return;
    }
    for (const ev of events) {
      if (ev.seq <= this.lastSeq) continue;
      this.lastSeq = ev.seq;
      this.playShot(ev, snap, simSec, itemRigs);
    }
  }

  /** Your own gun being reloaded, worked by hand or fitted with a suppressor */
  private playHandling(snap: SimSnapshot, simSec: number): void {
    const me = snap.localAgent;
    const heldId = me.vehicleId ? null : me.slots[me.activeSlot];
    const held = snap.items.find((i) => i.id === heldId);
    const { reload } = me;
    if (reload && held && isGun(held.kind) && (reload.gunId !== this.lastReload?.gunId || reload.sec > this.lastReload.sec)) {
      const startSec = simSec + reload.sec - GUNS[held.kind].reloadSec;
      this.cues = RELOAD_CUES[held.kind].map(([sec, sfx]) => ({ atSec: startSec + sec, sfx, gunId: held.id, reload: true }));
    }
    this.lastReload = reload && { ...reload };
    this.cues = this.cues.filter((cue) => {
      if (cue.gunId !== heldId || (cue.reload && !reload)) return false;
      if (simSec < cue.atSec) return true;
      playGameSfx(cue.sfx);
      return false;
    });

    const last = this.lastSuppressor;
    if (held?.suppressor && last?.gunId === held.id && last.state && last.state !== held.suppressor) {
      playGameSfx(held.suppressor === 'fitted' ? 'gun_suppressor_on' : 'gun_suppressor_off');
    }
    this.lastSuppressor = held && { gunId: held.id, state: held.suppressor };
  }

  private playShot(ev: ShotEvent, snap: SimSnapshot, simSec: number, itemRigs: Map<string, ItemRig>): void {
    const local = ev.shooterId === snap.localAgent.id;
    if (ev.kind === 'dry') {
      if (local) playGameSfx('gun_dry');
      return;
    }
    if (local) {
      this.lastLocalShotSec = simSec;
      this.onRecoil(GUNS[ev.gun].kick);
    }
    const loud = this.through(ev.from), shot = shotSfx(ev.gun, ev.suppressed);
    playGameSfx(shot, loud);
    // a tunnel answers twice (#643)
    if (ev.from.y < BELOW && !ev.suppressed) for (const [ms, volume] of [[130, 0.3], [290, 0.14]]) setTimeout(() => playGameSfx(shot, loud * volume), ms);

    // Use the rendered gun, including its position during the trunk transfer.
    const from = this.tmpV.set(ev.from.x, ev.from.y, ev.from.z);
    const shooter = snap.agents.find((a) => a.id === ev.shooterId);
    const heldId = shooter?.slots[shooter.activeSlot];
    const gun = heldId ? snap.items.find((item) => item.id === heldId && isGun(item.kind) && item.holderId === ev.shooterId) : undefined;
    if (gun) this.firedSec.set(gun.id, simSec);
    if (gun && local) this.cues = (ACTION_CUES[ev.gun] ?? []).map(([sec, sfx]) => ({ atSec: simSec + sec, sfx, gunId: gun.id, reload: false }));
    const rig = gun ? itemRigs.get(gun.id) : undefined;
    const mesh = rig?.root;
    this.flashScale = 1;
    // through the scope: no gun on screen, so no flash; the tracer starts well down range, clear of the scope view
    const scopedShot = local && this.scopedUp;
    if (scopedShot) {
      this.flashScale = 0.5;
    } else if (local && this.localMuzzle?.(from)) {
      // first person: from the gun on screen, a flash to match; aimed, the gun hides its middle, so it is wider
      this.flashScale = snap.localAgent.aiming ? 0.85 : 0.42;
    } else if (mesh?.visible) {
      // The pose was set this frame, so refresh the world matrix before reading the muzzle from it.
      mesh.updateWorldMatrix(true, false);
      rig?.gun?.muzzle(from);
    }
    const bullets = [{ to: ev.to, hit: ev.hit }, ...(ev.pellets ?? [])];
    this.tracerT0 = simSec;
    this.tracers.forEach((tracer, i) => {
      const len = bullets[i] ? from.distanceTo(this.tmpV2.copy(bullets[i].to)) : 0;
      tracer.userData.live = len > 0.05;
      if (!tracer.userData.live) return;
      tracer.position.copy(from);
      // first person: start it clear of the gun on screen, which is drawn in front of everything
      const lead = scopedShot ? Math.min(2, len / 2) : this.flashScale < 1 ? Math.min(0.25, len / 2) : 0;
      tracer.lookAt(this.tmpV2);
      tracer.translateZ(lead);
      tracer.scale.set(1, 1, len - lead);
    });
    const to = this.tmpV2.copy(ev.to);
    this.flash.position.copy(from);
    this.flash.lookAt(to);
    this.flash.rotateZ(Math.random() * Math.PI);
    this.flashLight.position.copy(from);
    // in first person the gun is right under the light: put it a metre down the shot, where it lights the scene, not the gun
    if (this.flashScale < 1) this.flashLight.position.add(this.tmpS.copy(to).sub(from).normalize());
    this.flashT0 = ev.suppressed ? -Infinity : simSec; // a suppressor hides the flash
    this.flashDrawnHere = this.flashScale === 1; // the first-person gun draws its own flash on its muzzle; only the light is ours

    for (const bullet of bullets) {
      if (bullet.hit === 'none') continue;
      to.copy(bullet.to);
      const isFlesh = bullet.hit === 'agent';
      const back = this.tmpQ.setFromUnitVectors(new THREE.Vector3(0, 0, 1), from.clone().sub(to).normalize());
      for (let i = 0; i < (bullets.length > 1 ? 2 : isFlesh ? 5 : 7); i++) {
        const mesh = new THREE.Mesh(this.sparkGeo, isFlesh ? this.bloodMat : this.sparkMat);
        mesh.position.copy(to);
        mesh.raycast = () => {};
        const spread = new THREE.Vector3((Math.random() - 0.5) * 1.6, Math.random() * 1.2, 1).normalize().applyQuaternion(back);
        this.sparks.push({ mesh, origin: to.clone(), vel: spread.multiplyScalar(2.5 + Math.random() * 2.5), t0: simSec });
        this.scene.add(mesh);
      }
    }
    if (local && ev.hit === 'agent') {
      this.hitMarkSec = simSec;
      this.hitMarkKill = ev.killed;
      playGameSfx('hit_marker');
    }
  }

  private animate(simSec: number): void {
    const ta = simSec - this.tracerT0;
    const tracing = ta >= 0 && ta < TRACER_SEC;
    for (const tracer of this.tracers) tracer.visible = tracing && tracer.userData.live;
    if (tracing) this.tracerMat.opacity = 0.9 * (1 - ta / TRACER_SEC);

    const fa = simSec - this.flashT0;
    const flashOn = fa >= 0 && fa < FLASH_SEC;
    this.flash.visible = flashOn && this.flashDrawnHere;
    // a light under a metre from the lens would blow out the hands: dimmer in first person
    this.flashLight.intensity = flashOn ? 11 * (this.flashScale < 1 ? 0.3 : 1) * (1 - fa / FLASH_SEC) : 0;
    // the concrete of a tunnel throws it back from much further off (#643)
    const { x, y, z } = this.flashLight.position;
    TUNNEL_UNIFORMS.tunnelFlash.value.set(x, y, z, y < BELOW ? this.flashLight.intensity * 0.18 : 0);
    if (flashOn) {
      (this.flash.material as THREE.MeshBasicMaterial).opacity = 1 - fa / FLASH_SEC;
      this.flash.scale.setScalar((0.8 + fa * 8) * this.flashScale);
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      const age = simSec - s.t0;
      if (age >= SPARK_SEC || age < 0) {
        this.scene.remove(s.mesh);
        this.sparks.splice(i, 1);
        continue;
      }
      // Closed-form ballistic arc from the impact point, so it looks the same at any frame rate.
      s.mesh.scale.setScalar(1 - age / SPARK_SEC);
      const o = s.origin;
      s.mesh.position.set(o.x + s.vel.x * age, o.y + s.vel.y * age - 4.9 * age * age, o.z + s.vel.z * age);
    }
  }
}
