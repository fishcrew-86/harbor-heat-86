import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import cameraUrl from '../../assets/models/securityCamera.glb?url';
import relayUrl from '../../assets/models/cctvRelay.glb?url';
import { CCTV } from '../data/securityCameras';
import type { AgentState, Vec3 } from '../data/types';
import { castRay } from '../sim/ballistics';
import type { CameraStatus, SecurityCamera, SecurityCameras } from '../sim/securityCameras';

/**
 * The watched cameras (#801), drawn and heard from sim/securityCameras.ts. The patch of light on the floor is exactly what
 * a camera sees, cut off where a wall is in the way, and it turns red as the operator notices you. The brackets they hang
 * from belong to each building's interior.
 */
const SHOW = 55;
/** Width of the line round the patch (m) */
const RIM = 0.1;
const RAYS = 28;
const PITCH = 0.35;
/** How a dead camera hangs */
const HANG = 1.2, HANG_ROLL = 0.22;
/** White while it only watches, amber as it notices you, red when the call is about to go out */
const LIVE = new THREE.Color(0xeef4ff), NOTICED = new THREE.Color(0xffc861), ALERT = new THREE.Color(0xff2a1a), LOOPED = new THREE.Color(0x46e08a);

interface Drawn {
  cam: SecurityCamera;
  head: THREE.Group;
  lamp: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  floor: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  beam: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  rim: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  status: CameraStatus;
  /** Which way the light was last drawn */
  yaw: number;
  /** A shot camera hanging by its cable: how far it has tipped and rolled (rad), and how fast */
  tip: number; roll: number; tipSpeed: number; rollSpeed: number;
  /** When it broke while you were there (s) */
  brokeAt: number;
  tick: number;
}

export class CctvFx {
  readonly root = new THREE.Group();
  private readonly drawn: Drawn[] = [];
  private readonly relays = new Map<string, { group: THREE.Group; lid?: THREE.Object3D; open: boolean }>();
  private readonly poses = new Map<string, AgentState['pose']>();
  private readonly sparks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.02, 0.02, 0.08), new THREE.MeshBasicMaterial({ color: 0xffd27a }), 48);
  private readonly dummy = new THREE.Object3D();
  private last = 0;

  constructor(private readonly cameras: SecurityCameras, private readonly playSfx: (id: string, volume?: number) => void = () => {}) {
    const loader = new GLTFLoader();
    const lampGeo = new THREE.SphereGeometry(0.035, 10, 8);
    for (const net of cameras.networks) {
      for (const cam of net.cameras) {
        const head = new THREE.Group();
        head.position.set(cam.pos.x, cam.pos.y, cam.pos.z);
        head.rotation.set(PITCH, cam.yaw, 0, 'YXZ');
        head.scale.setScalar(1.25);
        const lamp = new THREE.Mesh(lampGeo, new THREE.MeshBasicMaterial({ color: ALERT }));
        lamp.position.set(0.105, 0.075, 0.355);
        head.add(lamp);
        const light = () => new THREE.MeshBasicMaterial({ color: LIVE, transparent: true, vertexColors: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
        const { floor, beam, rim } = this.reach(cam, net.walls);
        const d: Drawn = { cam, head, lamp, floor: new THREE.Mesh(floor, light()), beam: new THREE.Mesh(beam, light()), rim: new THREE.Mesh(rim, light()), status: cameras.status(cam), yaw: cam.yaw, tip: PITCH, roll: 0, tipSpeed: 0, rollSpeed: 0, brokeAt: -10, tick: 0 };
        d.floor.renderOrder = 2;
        d.rim.renderOrder = 3;
        d.beam.renderOrder = 4;
        d.beam.material.blending = THREE.AdditiveBlending; // a shaft of light: it must not darken the room when you stand in it
        this.root.add(head, d.floor, d.rim, d.beam);
        this.drawn.push(d);
      }
      const group = new THREE.Group();
      group.position.set(net.relay.x, net.relay.y + 1.35, net.relay.z);
      group.rotation.y = net.relay.yaw + Math.PI; // its back to the building
      this.relays.set(net.siteId, { group, open: false });
      this.root.add(group);
    }
    loader.loadAsync(cameraUrl).then(({ scene }) => { for (const d of this.drawn) d.head.add(scene.clone()); })
      .catch((error) => console.warn('Security camera model unavailable', error));
    loader.loadAsync(relayUrl).then(({ scene }) => {
      for (const r of this.relays.values()) {
        const model = scene.clone();
        r.group.add(model);
        r.lid = model.getObjectByName('lid');
      }
    }).catch((error) => console.warn('Camera relay model unavailable', error));
    this.sparks.frustumCulled = false;
    this.sparks.count = 0;
    this.root.add(this.sparks);
  }

  /** The floor a camera covers, a line round it, and the faint shaft from its lens to the edge of it */
  private reach(cam: SecurityCamera, walls: SecurityCameras['networks'][number]['walls']): Record<'floor' | 'beam' | 'rim', THREE.BufferGeometry> {
    const world = { colliders: walls, vehicles: [], agents: [], ignoreAgentId: null };
    const lens = { x: cam.pos.x + Math.sin(cam.yaw) * 0.5, y: cam.pos.y, z: cam.pos.z + Math.cos(cam.yaw) * 0.5 };
    // the floor in front of it: a plant or a bench may stand right below, so the lowest of a few points
    const floors = [0, 1, 2, 3].flatMap((far) => {
      const hit = castRay(world, { x: lens.x + Math.sin(cam.yaw) * far, y: lens.y, z: lens.z + Math.cos(cam.yaw) * far }, { x: 0, y: -1, z: 0 }, 5);
      return hit.kind === 'world' ? [hit.point.y] : [];
    });
    const y = (floors.length ? Math.min(...floors) : Math.floor(cam.pos.y / 4) * 4) + 0.1; // the drawn floors indoors lie up to 8 cm above the ground people walk on
    const edge: Vec3[] = [];
    for (let i = 0; i <= RAYS; i++) {
      const yaw = cam.yaw + CCTV.halfAngle * (i / RAYS * 2 - 1), dir = { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) };
      // at chest height, as people are seen
      const hit = castRay(world, { ...lens, y: y + 1.35 }, dir, CCTV.range - 0.5);
      const far = Math.max(0.3, hit.kind === 'none' ? CCTV.range - 0.5 : hit.t - 0.05);
      edge.push({ x: lens.x + dir.x * far, y, z: lens.z + dir.z * far });
    }
    // it starts where its blind spot ends
    const inner = edge.map((e, i) => {
      const yaw = cam.yaw + CCTV.halfAngle * (i / RAYS * 2 - 1), far = Math.min(CCTV.blindSpot, Math.hypot(e.x - cam.pos.x, e.z - cam.pos.z));
      return { x: cam.pos.x + Math.sin(yaw) * far, y, z: cam.pos.z + Math.cos(yaw) * far };
    });
    const fan = (from: Vec3) => {
      const pos: number[] = [];
      for (let i = 0; i < RAYS; i++) for (const p of [from, edge[i], edge[i + 1]]) pos.push(p.x, p.y, p.z);
      return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    };
    const patch = () => {
      const pos: number[] = [];
      for (let i = 0; i < RAYS; i++) for (const p of [inner[i], edge[i], edge[i + 1], inner[i], edge[i + 1], inner[i + 1]]) pos.push(p.x, p.y, p.z);
      return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    };
    // the line round it: a strip just inside every edge
    const start = { ...lens, y }, line: number[] = [];
    const strip = (a: Vec3, b: Vec3, mid: Vec3) => {
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      let nx = -(b.z - a.z) / len, nz = (b.x - a.x) / len;
      if (nx * (mid.x - a.x) + nz * (mid.z - a.z) < 0) { nx = -nx; nz = -nz; }
      const up = 0.01, A = [a.x + nx * RIM, y + up, a.z + nz * RIM], B = [b.x + nx * RIM, y + up, b.z + nz * RIM];
      line.push(a.x, y + up, a.z, b.x, y + up, b.z, ...A, b.x, y + up, b.z, ...B, ...A);
    };
    const middle = edge[RAYS / 2];
    strip(inner[0], edge[0], middle);
    strip(inner[RAYS], edge[RAYS], middle);
    for (let i = 0; i < RAYS; i++) {
      strip(edge[i], edge[i + 1], start);
      strip(inner[i], inner[i + 1], middle);
    }
    // brightest at its camera and fainter further out, so where two patches cross you can tell whose is whose
    const fade = (g: THREE.BufferGeometry) => {
      const p = g.getAttribute('position'), rgba: number[] = [];
      for (let i = 0; i < p.count; i++) rgba.push(1, 1, 1, 1 - 0.7 * Math.min(1, Math.hypot(p.getX(i) - lens.x, p.getZ(i) - lens.z) / CCTV.range));
      return g.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4));
    };
    const rim = fade(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(line, 3)));
    return { rim, floor: fade(patch()), beam: fade(fan({ x: cam.pos.x + Math.sin(cam.yaw) * 0.55, y: cam.pos.y - 0.18, z: cam.pos.z + Math.cos(cam.yaw) * 0.55 })) };
  }

  /** Turns a camera to where it points today */
  private point(d: Drawn): void {
    const net = this.cameras.networks.find((n) => n.siteId === d.cam.siteId)!, shapes = this.reach(d.cam, net.walls);
    d.yaw = d.head.rotation.y = d.cam.yaw;
    for (const part of ['floor', 'beam', 'rim'] as const) {
      d[part].geometry.dispose();
      d[part].geometry = shapes[part];
    }
  }

  /** `night` 0 by day to 1 after dark, when the same light looks much brighter */
  update(time: number, me: AgentState, night = 0): void {
    const dt = Math.min(0.1, Math.max(0, time - this.last));
    this.last = time;
    const play = (id: string, at: Vec3, reach: number, loud = 1) => {
      const v = 1 - Math.hypot(at.x - me.pos.x, at.y - me.pos.y, at.z - me.pos.z) / reach;
      if (v > 0) this.playSfx(id, v * v * loud);
    };
    let n = 0;
    for (const d of this.drawn) {
      const { cam } = d, near = Math.hypot(cam.pos.x - me.pos.x, cam.pos.z - me.pos.z) < SHOW;
      const status = this.cameras.status(cam), level = this.cameras.level(cam);
      if (status !== d.status && near) {
        if (status === 'broken') {
          // the bullet kicks it up and round, then it falls limp
          Object.assign(d, { brokeAt: time, tip: d.head.rotation.x, roll: 0, tipSpeed: -5, rollSpeed: cam.pos.x * 7 % 2 > 1 ? 4 : -4 });
          play('cctv_break', cam.pos, 40);
        }
        else if (status === 'looped') play('gem_snip', cam.pos, 14);
      }
      d.status = status;
      d.head.visible = near;
      const watching = near && (status === 'live' || status === 'looped');
      d.floor.visible = d.beam.visible = d.rim.visible = watching;
      if (!near) continue;
      if (d.yaw !== cam.yaw) this.point(d);
      const broken = status === 'broken', since = time - d.brokeAt;
      if (broken) limp(d, dt);
      else {
        d.tip += ((status === 'dead' ? 0.75 : PITCH) - d.tip) * (1 - Math.exp(-dt * 3));
        d.roll *= Math.exp(-dt * 3);
      }
      d.head.rotation.x = d.tip;
      d.head.rotation.z = d.roll;
      // the lamp and the light stutter out as it dies
      const dying = broken && since < 0.7 && (since * 23) % 1 < 0.7 - since;
      if (dying) d.floor.visible = d.rim.visible = d.beam.visible = true;
      d.lamp.visible = dying || !broken && status !== 'dead' && (level > 0 ? time % (0.34 - level * 0.22) < 0.1 : true);
      d.lamp.material.color.copy(status === 'looped' ? LOOPED : ALERT);
      if (watching) {
        // a looped camera's patch blinks through its last five seconds
        const ending = status === 'looped' && this.cameras.loopLeft(cam) < 5 && time % 0.5 < 0.25;
        const color = status === 'looped' ? LOOPED : LIVE;
        const strength = (me.masked ? 1 : 0.8) * (1 - night * 0.45) * (ending ? 0.35 : 1);
        d.floor.material.color.copy(color);
        if (status === 'live' && level > 0) d.floor.material.color.copy(NOTICED).lerp(ALERT, level);
        d.beam.material.color.copy(d.floor.material.color);
        d.rim.material.color.copy(d.floor.material.color);
        d.floor.material.opacity = (level > 0 || status === 'looped' ? 0.12 + level * 0.3 : 0.05) * strength;
        d.rim.material.opacity = (0.75 + level * 0.25) * strength;
        d.beam.material.opacity = (0.015 + level * 0.05) * strength;
      }
      if (level > 0 && time >= d.tick) {
        d.tick = time + 0.42 - level * 0.28;
        play('gem_beep', cam.pos, 30, 0.8);
      }
      const t = since;
      for (let i = 0; broken && t < 1.1 && i < 16 && n < 48; i++) {
        const a = i * 2.4, out = (0.6 + (i % 5) * 0.35) * t;
        this.dummy.position.set(cam.pos.x + Math.cos(a) * out, cam.pos.y + (1 + (i % 4) * 0.5) * t - 4.9 * t * t, cam.pos.z + Math.sin(a) * out);
        this.dummy.rotation.set(a, a * 2, 0);
        this.dummy.scale.setScalar(1.3 * (1.1 - t));
        this.dummy.updateMatrix();
        this.sparks.setMatrixAt(n++, this.dummy.matrix);
      }
    }
    this.sparks.count = n;
    if (n) this.sparks.instanceMatrix.needsUpdate = true;
    for (const [siteId, r] of this.relays) {
      const near = Math.hypot(r.group.position.x - me.pos.x, r.group.position.z - me.pos.z) < SHOW;
      r.group.visible = near;
      const open = this.cameras.blind(siteId) && this.cameras.hub(siteId) === 'back_entry';
      if (open && !r.open && near) play('gem_snip', r.group.position, 16);
      r.open = open;
      if (r.lid) r.lid.rotation.y += ((open ? -2 : 0) - r.lid.rotation.y) * (1 - Math.exp(-dt * 6));
    }
    for (const a of this.cameras.people) {
      if (a.pose === 'tied' && this.poses.get(a.id) === 'handsUp') play('gem_tie', a.pos, 10);
      this.poses.set(a.id, a.pose);
    }
  }
}

/** One moment of a shot camera's fall: its motor lets go, and it swings under its own weight until it hangs still */
function limp(d: Drawn, dt: number): void {
  for (let left = dt; left > 0; left -= 1 / 120) {
    const h = Math.min(left, 1 / 120);
    d.tipSpeed += ((HANG - d.tip) * 34 - d.tipSpeed * 2.6) * h;
    d.rollSpeed += ((HANG_ROLL - d.roll) * 26 - d.rollSpeed * 2.2) * h;
    d.tip += d.tipSpeed * h;
    d.roll += d.rollSpeed * h;
  }
}
