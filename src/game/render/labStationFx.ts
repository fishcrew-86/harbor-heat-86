import * as THREE from 'three';
import { LAB_ID, LAB_STATIONS } from '../data/synchemLab';
import type { AgentState, CityConfig } from '../data/types';
import { labVisit, type LabStations } from '../sim/labStations';
import { createItemRig } from './entityMeshes';
import { createInteriorKit } from './interiorKit';

/** The SynChem lab's moving parts, driven by its stations' state: only stepped while the player is close enough to see. */
const NEAR = 45;
const UP = 4.5;

export function createLabStationFx(city: CityConfig): { root: THREE.Group; update: (lab: LabStations, career: Parameters<typeof labVisit>[0], now: number, viewer: AgentState['pos']) => void } {
  const root = new THREE.Group();
  const home = city.buildings.find((b) => b.id === LAB_ID);
  if (!home) return { root, update: () => {} };
  root.position.set(home.x, home.baseY, home.z);
  const { std, box, cyl } = createInteriorKit(root);
  const steel = std(0x9aa5a9, 0.35, 0.55);
  const cream = std(0xd8ceb2, 0.75);
  const dark = std(0x262c30, 0.55, 0.2);
  const teal = std(0x2f8f92, 0.6);
  const paper = std(0xf3f0e6, 0.9);
  const lit = (color: number, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });

  // centrifuge: a drum on bench C with an open bowl and a rotor of tubes
  cyl(cream, 0.34, 0.3, -2.9, 1.15, 1, 'y', 20);
  cyl(dark, 0.28, 0.02, -2.9, 1.31, 1, 'y', 20);
  const rotor = new THREE.Group();
  rotor.position.set(-2.9, 1.34, 1);
  for (let i = 0; i < 6; i++) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 6), i % 2 ? std(0xd9772f, 0.5) : teal);
    t.position.set(Math.cos((i * Math.PI) / 3) * 0.18, 0, Math.sin((i * Math.PI) / 3) * 0.18);
    rotor.add(t);
  }
  root.add(rotor);

  // burner with a flask on a stand
  cyl(steel, 0.05, 0.16, 3.6, 1.08, -2.6, 'y', 10);
  for (const s of [-1, 1]) cyl(dark, 0.012, 0.42, 3.6 + s * 0.13, 1.2, -2.6, 'y', 5);
  box(dark, 0.3, 0.015, 0.2, 3.6, 1.41, -2.6);
  cyl(std(0x4a8fd0, 0.3), 0.1, 0.14, 3.6, 1.49, -2.6, 'y', 12);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.22, 8), lit(0x7fc4ff));
  flame.position.set(3.6, 1.27, -2.6);
  root.add(flame);

  // chromatograph: a cabinet with a pen running over chart paper
  box(cream, 1.1, 0.5, 0.6, 8.7, 1.25, 0.8);
  box(dark, 0.9, 0.3, 0.02, 8.7, 1.28, 0.49);
  box(paper, 0.8, 0.24, 0.01, 8.7, 1.28, 0.478);
  const pen = box(std(0xb33a2c, 0.5), 0.03, 0.06, 0.03, 8.7, 1.28, 0.465);
  const trace = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 60 }, (_, i) => {
    const k = i / 59;
    const peak = (at: number, h: number) => h * Math.exp(-(((k - at) * 22) ** 2));
    return new THREE.Vector3(8.33 + k * 0.74, 1.19 + peak(0.25, 0.1) + peak(0.52, 0.17) + peak(0.78, 0.06), 0.468);
  })), new THREE.LineBasicMaterial({ color: 0xb33a2c }));
  root.add(trace);

  // the reaction in the first fume hood
  const mix = new THREE.MeshStandardMaterial({ color: 0x2f7fd0, emissive: 0x2f7fd0, emissiveIntensity: 0.25, roughness: 0.3 });
  const flask = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 12), mix);
  flask.position.set(-2.9, 1.2, -11);
  root.add(flask);
  cyl(steel, 0.05, 0.22, -2.9, 1.46, -11, 'y', 10);
  const bubbles = Array.from({ length: 8 }, (_, i) => {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.03 + (i % 3) * 0.012, 6, 5), lit(0xffd9a0, 0.7));
    root.add(b);
    return b;
  });

  const water = cyl(lit(0xa8d8ee, 0.38), 0.15, 2.3, 4.4, 1.25, -11.2, 'y', 10);
  const pour = cyl(std(0x3a2418, 0.4), 0.012, 0.16, -8.8, 1.1, 11.08, 'y', 6);
  cyl(paper, 0.05, 0.1, -8.8, 1.01, 11.08, 'y', 10);
  const steam = [0, 1, 2].map((i) => {
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.05 + i * 0.015, 7, 5), lit(0xffffff, 0.22));
    root.add(p);
    return p;
  });

  // the reactors' drive shafts, and their panel's needles
  const shafts = [-2.4, 4.6].map((x) => {
    const g = new THREE.Group();
    g.position.set(x, 4.68, 6.3);
    for (const a of [0, Math.PI / 2]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.07, 0.12), steel);
      arm.rotation.y = a;
      g.add(arm);
    }
    root.add(g);
    return g;
  });
  const needles = [0, 1, 2].map((i) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.75 + i * 0.35, 1.06, 6.27);
    const n = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.09, 0.01), dark);
    n.position.y = 0.04;
    pivot.add(n);
    root.add(pivot);
    return pivot;
  });

  // the control room: a bank of camera monitors, and the door release with its lamp
  const live = [0x9fd6c4, 0x86bfae, 0xb2dccf, 0x7fb5a6].map((c) => lit(c));
  const looped = lit(0xe0a040);
  const screens = [0, 1, 2, 3].map((i) => {
    const y = UP + 1.2 + Math.floor(i / 2) * 0.5;
    const z = -7.1 + (i % 2) * 0.62;
    box(cream, 0.36, 0.46, 0.58, -5.42, y, z);
    box(dark, 0.02, 0.38, 0.5, -5.61, y, z);
    return box(live[i], 0.02, 0.3, 0.4, -5.625, y, z);
  });
  const bars = screens.map((s) => box(lit(0xffffff, 0.35), 0.022, 0.03, 0.4, -5.63, s.position.y, s.position.z));
  box(std(0xe0b429, 0.6), 0.3, 0.05, 0.4, -5.7, UP + 0.97, -9.2);
  const lever = box(std(0xb33a2c, 0.5), 0.06, 0.2, 0.06, -5.7, UP + 1.08, -9.2);
  const releaseLamp = box(lit(0xb03a2a), 0.08, 0.08, 0.08, -5.5, UP + 1.05, -9.0);
  const [lampOff, lampOn] = [lit(0x8a2a20), lit(0x58e08a)];

  // the sample cases, until they are taken
  const cases = LAB_STATIONS.filter((s) => s.kind === 'sample').map((s) => {
    const rig = createItemRig({ kind: 'lab_sample' }).root;
    rig.position.set(s.pos.x - home.x, s.id.startsWith('vault') ? 1.28 : 1.16, s.pos.z - home.z);
    root.add(rig);
    return { id: s.id, rig };
  });

  const blue = new THREE.Color(0x2f7fd0);
  const amber = new THREE.Color(0xe07a28);
  let spin = 0;
  let stir = 0;
  let last = 0;
  const update = (lab: LabStations, career: Parameters<typeof labVisit>[0], now: number, viewer: AgentState['pos']) => {
    const near = Math.hypot(viewer.x - home.x, viewer.z - home.z) < NEAR;
    root.visible = near;
    const dt = Math.min(0.1, Math.max(0, now - last));
    last = now;
    if (!near) return;
    const on = (id: string) => lab.running(id, now);
    const left = (id: string) => Math.max(0, (lab.until[id] ?? 0) - now);

    spin += ((on('centrifuge') ? 26 : 0) - spin) * Math.min(1, dt * 1.6);
    rotor.rotation.y += spin * dt;
    flame.visible = on('burner');
    flame.scale.set(1, 0.85 + Math.sin(now * 31) * 0.12, 1);

    const tracing = on('chromatograph');
    const k = tracing ? 1 - left('chromatograph') / 9 : lab.until.chromatograph ? 1 : 0;
    trace.geometry.setDrawRange(0, Math.floor(k * 60));
    pen.position.x = 8.33 + k * 0.74;

    const cooking = on('hood');
    mix.color.lerp(cooking ? amber : blue, Math.min(1, dt * 0.8));
    mix.emissive.copy(mix.color);
    bubbles.forEach((b, i) => {
      b.visible = cooking;
      const t = (now * 0.7 + i * 0.37) % 1;
      b.position.set(-2.9 + Math.sin(i * 2.4 + now * 2) * 0.05, 1.56 + t * 0.5, -11 + Math.cos(i * 1.7) * 0.05);
    });
    water.visible = on('shower');
    water.scale.set(1 + Math.sin(now * 40) * 0.08, 1, 1 + Math.cos(now * 37) * 0.08);

    const brewing = on('coffee');
    pour.visible = brewing;
    steam.forEach((p, i) => {
      p.visible = brewing;
      const t = (now * 0.5 + i / 3) % 1;
      p.position.set(-8.8 + Math.sin(now * 2 + i) * 0.03, 1.12 + t * 0.4, 11.02);
    });

    stir += ((on('reactor') ? 5 : 0) - stir) * Math.min(1, dt * 0.9);
    for (const s of shafts) s.rotation.y += stir * dt;
    needles.forEach((n, i) => { n.rotation.z = 0.9 - (stir / 5) * (1.2 + i * 0.25) + Math.sin(now * 9 + i) * 0.03 * stir; });

    const loop = on('monitors');
    screens.forEach((s, i) => {
      s.material = loop ? looped : live[(i + Math.floor(now / 3)) % 4];
      bars[i].position.y = s.position.y + 0.13 - ((now * 0.12 + i * 0.07) % 0.26);
      bars[i].visible = !loop;
    });
    const released = on('release');
    lever.rotation.x = released ? 0.7 : -0.4;
    releaseLamp.material = released ? lampOn : lampOff;

    const { taken } = labVisit(career);
    for (const c of cases) c.rig.visible = !taken.includes(c.id);
  };
  return { root, update };
}
