import { handsBusy } from '../sim/maskUp';
import { BELOW, TUNNEL_UNIFORMS } from './tunnelLight';
import * as THREE from 'three';
import { ACTION_CUES, RELOAD_CUES, shotSfx } from '../audio/gunSounds';
import { playGameSfx } from '../audio/sfxPlayer';
import { GUNS, isGun } from '../data/gunConfig';
import type { AgentState, ItemEntity, ShotEvent } from '../data/types';
import type { SimSnapshot } from '../sim/simulation';
import type { AgentRig, ItemRig } from './entityMeshes';
import { heard } from './hearing';
import { ShotStreak } from './shotStreak';
import { createGunModel, gunModelKind } from './gunMeshes';
import { clearLongGunPose, cycleSlide, foldBipod, GUN_IN_HAND, holdPistol, poseLongGun, RAISED_AFTER_SHOT_SEC } from './gunPoses';

const STALE_SHOT_MS = 600;
const SPARK_SEC = 0.32;
const HIT_MARK_SEC = 0.22;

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
  /** Officers with both hands on someone's cuffs (#47): their gun is put away */
  public holstered: { has(id: string): boolean } = new Set<string>();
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
  /** Your last shot left the gun on screen */
  private onMuzzle = false;

  private readonly flashLight: THREE.PointLight;
  private readonly streak: ShotStreak;
  /** Friends' shots take turns with these, so two firing at once don't wipe out each other's or yours */
  private readonly friendStreaks: ShotStreak[];
  private nextStreak = 0;
  /** Friends' shots of this frame, played once the friends are posed */
  private friendShots: ShotEvent[] = [];
  private readonly sparks: Spark[] = [];
  private readonly sparkGeo = new THREE.BoxGeometry(0.05, 0.05, 0.05);
  private readonly sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, fog: false });
  private readonly bloodMat = new THREE.MeshBasicMaterial({ color: 0xb91c1c, transparent: true, fog: false });
  private readonly tmpV = new THREE.Vector3();
  private readonly tmpQ = new THREE.Quaternion();

  constructor(
    private readonly scene: THREE.Scene,
    overlayRoot: HTMLElement,
    private readonly onRecoil: (radians: number, shot: ShotEvent) => void, private readonly through: (pos: { x: number; y: number; z: number }) => number = () => 1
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

    // The light is always in the scene (intensity 0 at rest), so firing never changes the light count and never
    // recompiles shaders.
    this.flashLight = new THREE.PointLight(0xffb54a, 0, 9, 2);
    scene.add(this.flashLight);
    const pellets = Math.max(...Object.values(GUNS).map((g) => g.pellets));
    this.streak = new ShotStreak(scene, this.flashLight, pellets);
    this.friendStreaks = [0, 1, 2].map(() => new ShotStreak(scene, this.flashLight, pellets));
  }

  /** How the agent's rig should hold its gun this frame. */
  public gunPose(agent: AgentState, snap: Pick<SimSnapshot, 'items' | 'shotEvents'>, simSec: number): 'none' | 'concealed' | 'low' | 'aim' {
    if (agent.vehicleId) return 'none';
    if (agent.storeCrew) return agent.aiming && !agent.pose ? 'aim' : 'none'; // holstered until they need it (#558)
    const heldId = agent.slots[agent.activeSlot];
    if (!heldId) return 'none';
    const held = snap.items.find((i) => i.id === heldId);
    if (!held || !isGun(held.kind)) return 'none';
    if ((agent.isLocal && !agent.masked) || handsBusy(agent) || this.holstered.has(agent.id)) return 'concealed';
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
      cycleSlide(gun, simSec - (this.firedSec.get(item.id) ?? -Infinity), item.ammo === 0);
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
      if (!rig.root.visible || (a.isLocal && !a.masked) || handsBusy(a) || this.holstered.has(a.id)) {
        itemRig.root.visible = false;
        continue;
      }
      itemRig.root.visible = true;
      const kind = gunModelKind(item.kind);
      if (kind !== 'pistol') {
        poseLongGun(rig, itemRig.root, kind, this.gunPose(a, snap, simSec) === 'aim', a.pitch);
        continue;
      }
      holdPistol(rig, itemRig.root);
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
      if (!ev.friendAtMs) this.playShot(ev, snap, simSec, itemRigs);
      // a hidden tab doesn't draw: coming back to it must not play every shot it missed
      else if (Date.now() - ev.friendAtMs < STALE_SHOT_MS) this.friendShots.push(ev);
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
      this.onRecoil(GUNS[ev.gun].kick, ev);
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
    // through the scope: no gun on screen, so no flash; the tracer starts well down range, clear of the scope view
    const scopedShot = local && this.scopedUp;
    // first person: from the gun on screen, which is drawn in front of everything, so the tracer starts clear of it
    const near = scopedShot || Boolean(local && this.localMuzzle?.(from));
    if (!near && mesh?.visible) {
      // The pose was set this frame, so refresh the world matrix before reading the muzzle from it.
      mesh.updateWorldMatrix(true, false);
      rig?.gun?.muzzle(from);
    }
    this.onMuzzle = near && !scopedShot;
    this.drawShot(ev, this.streak, from, simSec, near, scopedShot ? 2 : near ? 0.25 : 0);
    if (local && ev.hit === 'agent') {
      this.hitMarkSec = simSec;
      this.hitMarkKill = ev.killed;
      playGameSfx('hit_marker');
    }
  }

  /** Your own streak stays on the muzzle while the kick moves it. Call once the first-person gun is placed. */
  public followMuzzle(): void {
    if (this.onMuzzle && this.localMuzzle?.(this.tmpV)) this.streak.startFrom(this.tmpV);
  }

  /** The streak from the muzzle and the sparks where it lands */
  private drawShot(ev: ShotEvent, streak: ShotStreak, from: THREE.Vector3, simSec: number, near = false, lead = 0): void {
    const bullets = [{ to: ev.to, hit: ev.hit }, ...(ev.pellets ?? [])].map(({ to, hit }) => ({ to: new THREE.Vector3(to.x, to.y, to.z), hit }));
    streak.fire(from, bullets.map((b) => b.to), ev.suppressed, simSec, near, lead);
    for (const { to, hit } of bullets) {
      if (hit === 'none') continue;
      const isFlesh = hit === 'agent';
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
  }

  /** Who fired this frame, so that they are posed with the gun up before `playFriendShots` */
  public friendsFiring(): ReadonlySet<string> {
    return new Set(this.friendShots.map((ev) => ev.shooterId));
  }

  /** Call after the friends are posed: `gunOf` is the gun in a friend's hands, if it is drawn. */
  public playFriendShots(simSec: number, camera: THREE.Camera, gunOf: (peerId: string) => ItemRig | null): void {
    for (const ev of this.friendShots) {
      const from = new THREE.Vector3(ev.from.x, ev.from.y, ev.from.z);
      const { volume, pan } = heard(from, camera, ev.suppressed);
      if (volume > 0) playGameSfx(shotSfx(ev.gun, ev.suppressed), volume, pan);
      const rig = gunOf(ev.shooterId);
      if (rig?.gun) {
        rig.root.updateWorldMatrix(true, true);
        rig.gun.muzzle(from);
      }
      const streak = this.friendStreaks[this.nextStreak++ % this.friendStreaks.length];
      this.drawShot(ev, streak, from, simSec);
      streak.animate(simSec); // `update` has already run: without this a slow frame rate would never show it
    }
    this.friendShots = [];
  }

  private animate(simSec: number): void {
    for (const streak of [this.streak, ...this.friendStreaks]) streak.animate(simSec);
    // the concrete of a tunnel throws the flash back from much further off (#643)
    const { x, y, z } = this.flashLight.position;
    TUNNEL_UNIFORMS.tunnelFlash.value.set(x, y, z, y < BELOW ? this.flashLight.intensity * 0.18 : 0);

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
