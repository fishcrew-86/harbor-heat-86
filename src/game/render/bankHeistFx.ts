import * as THREE from 'three';
import type { CityConfig, Vec3 } from '../data/types';
import { BANK_SITE_ID, type BankHeistView } from '../sim/bankHeist';
import { artModel, hasArt } from './artModels';
import { eraGrade } from './atmosphere';

/**
 * Harbor Credit Bank Big Score props (#594), drawn from the run's state: the round vault door (it swings open), the drill on
 * it, the two CCTV cameras with their red lamps, the console or relay this run put the camera loop at, and the vault
 * keycard where this run left it. Positions come from the bank's Site nodes through the sim's view; only stepped nearby.
 */
const NEAR = 60;

export function createBankHeistFx(city: CityConfig): { root: THREE.Group; update: (view: BankHeistView | null, now: number, viewer: Vec3) => void } {
  const root = new THREE.Group();
  const bank = city.buildings.find((b) => b.id === BANK_SITE_ID);
  const site = city.sites.find((s) => s.id === BANK_SITE_ID);
  if (!bank || !site) return { root, update: () => {} };
  root.position.set(bank.x, bank.baseY, bank.z);
  const local = (p: { x: number; z: number }, y = 0) => new THREE.Vector3(p.x - bank.x, y, p.z - bank.z);
  const std = (color: number, roughness = 0.6, metalness = 0) => new THREE.MeshStandardMaterial({ color: eraGrade(color), roughness, metalness });
  const steel = std(0x68767c, 0.42, 0.53);
  const brass = std(0xb49a5d, 0.46, 0.5);
  const dark = std(0x24282d, 0.6, 0.2);
  const cream = std(0xd9d2c0, 0.7);
  const yellow = std(0xe8a81c, 0.5, 0.1);
  const walnut = std(0x58402f, 0.75);
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const box = (mat: THREE.Material, w: number, h: number, d: number, parent: THREE.Object3D, x = 0, y = 0, z = 0) =>
    mesh(new THREE.BoxGeometry(w, h, d), mat, parent, x, y, z);

  // --- the round vault door on the blast wall, hinged at its west edge ----------------------------------------------
  const doorNode = site.nodes.vault_door;
  // the door's face is 0.84 m ahead of where you stand to drill it
  const ahead = { x: Math.sin(doorNode.yaw ?? 0), z: Math.cos(doorNode.yaw ?? 0) };
  const doorFace = local({ x: doorNode.x + ahead.x * 0.84, z: doorNode.z + ahead.z * 0.84 }, 2);
  const R = 1.68;
  const hinge = new THREE.Group();
  hinge.position.set(doorFace.x - R, 2, doorFace.z);
  root.add(hinge);
  const leaf = new THREE.Group();
  leaf.position.set(R, 0, 0);
  hinge.add(leaf);
  if (hasArt('lm_vault_door')) {
    // the Blender door from #555 (3.5 m across, centred 1.75 m up), scaled and placed as bankInterior.ts placed it
    const art = artModel('lm_vault_door');
    art.scale.setScalar(0.96);
    art.position.set(0, -1.75 * 0.96, 0.01);
    leaf.add(art);
  } else {
    const disk = mesh(new THREE.CylinderGeometry(R, R, 0.35, 32), steel, leaf);
    disk.rotation.x = Math.PI / 2;
    mesh(new THREE.TorusGeometry(1.5, 0.065, 8, 36), brass, leaf, 0, 0, 0.22);
    mesh(new THREE.TorusGeometry(0.43, 0.045, 8, 20), brass, leaf, 0, 0, 0.29);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      box(brass, 0.085, 0.085, 0.06, leaf, Math.cos(a) * 1.37, Math.sin(a) * 1.37, 0.2);
    }
    for (const angle of [0, Math.PI / 2]) box(brass, 0.81, 0.05, 0.05, leaf, 0, 0, 0.29).rotation.z = angle;
  }
  for (const y of [-0.9, 0.9]) box(steel, 0.32, 0.4, 0.3, hinge, 0.05, y, 0.12); // hinge knuckles
  // what the open door shows: a dark strongroom with gold stacked inside
  const inside = new THREE.Group();
  inside.position.set(doorFace.x, 2, doorFace.z - 0.17);
  root.add(inside);
  mesh(new THREE.CircleGeometry(1.5, 32), std(0x4a3f33, 0.8), inside);
  // warm strip lights along the strongroom ceiling, and the light they throw on the gold, shelves and door edge
  const strip = new THREE.MeshBasicMaterial({ color: 0xffe2a8 });
  for (const y of [1.05, 0.95]) box(strip, 1.6, 0.05, 0.02, inside, 0, y, 0.04);
  const vaultLight = new THREE.PointLight(0xffc27a, 4, 4.5, 1.6);
  vaultLight.position.set(0, 0.6, 0.5);
  inside.add(vaultLight);
  const gold = new THREE.MeshStandardMaterial({ color: 0xf2c24a, emissive: 0x6b4a08, emissiveIntensity: 0.6, roughness: 0.3, metalness: 0.8 });
  for (let row = 0; row < 3; row++) for (let i = 0; i < 4 - row; i++) box(gold, 0.36, 0.14, 0.05, inside, (i - (3 - row) / 2) * 0.4, -0.95 + row * 0.15, 0.03);
  for (const y of [-0.2, 0.4]) box(steel, 2.2, 0.04, 0.05, inside, 0, y, 0.03); // shelves
  inside.visible = false;

  // --- the drill clamped to the door ---------------------------------------------------------------------------------
  const drill = new THREE.Group();
  drill.position.set(doorFace.x - 0.75, 2, doorFace.z + 0.2); // on the lock side, clear of the hatch frame's post
  root.add(drill);
  // a steel plate clamped to the door face by two red magnetic feet, the rig bolted to it
  box(steel, 0.62, 0.62, 0.04, drill, 0, 0, 0);
  for (const y of [-0.24, 0.24]) {
    box(std(0xc93a2b, 0.5), 0.5, 0.09, 0.07, drill, 0, y, 0.05);
    box(dark, 0.05, 0.05, 0.36, drill, -0.22, y, 0.2);
    box(dark, 0.05, 0.05, 0.36, drill, 0.22, y, 0.2);
  }
  box(yellow, 0.4, 0.34, 0.34, drill, 0, 0, 0.42);
  box(dark, 0.41, 0.06, 0.3, drill, 0, 0, 0.42);
  for (let i = 0; i < 4; i++) box(dark, 0.26, 0.016, 0.01, drill, 0, -0.1 + i * 0.05, 0.595); // vents
  // the turning chuck and bit, with a stripe so the spin shows
  const chuck = new THREE.Group();
  chuck.position.set(0, 0, 0.16);
  drill.add(chuck);
  mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.12, 10), std(0x8f989f, 0.35, 0.6), chuck).rotation.x = Math.PI / 2;
  box(yellow, 0.15, 0.03, 0.125, chuck);
  const bit = chuck;
  // a lit readout on top: time left as a glowing bar
  const screen = box(new THREE.MeshBasicMaterial({ color: 0x08130d }), 0.3, 0.13, 0.02, drill, 0, 0.24, 0.48);
  const bar = box(new THREE.MeshBasicMaterial({ color: 0x7dffd8 }), 0.26, 0.06, 0.01, drill, 0, 0.24, 0.495);
  screen.rotation.x = bar.rotation.x = -0.5;
  const glow = new THREE.PointLight(0xff9a3a, 0, 2.5, 2);
  glow.position.set(0, 0, 0.3);
  drill.add(glow);
  const sparks = Array.from({ length: 7 }, () =>
    mesh(new THREE.SphereGeometry(0.025, 5, 3), new THREE.MeshBasicMaterial({ color: 0xffc35a }), drill, 0, 0, 0.08));
  drill.visible = false;

  // --- CCTV cameras on their wall mounts ----------------------------------------------------------------------------
  const lamps = new Map<string, { lamp: THREE.MeshBasicMaterial; halo: THREE.MeshBasicMaterial; glow: THREE.PointLight }>();
  for (const [id, n] of Object.entries(site.nodes)) {
    if (!id.startsWith('camera_')) continue;
    const cam = new THREE.Group();
    cam.position.copy(local(n, n.baseY));
    cam.rotation.y = n.yaw ?? 0;
    cam.scale.setScalar(1.35); // reads from across the lobby
    root.add(cam);
    box(dark, 0.08, 0.3, 0.08, cam, 0, 0.15, -0.25); // bracket up to the ceiling line
    const head = new THREE.Group();
    head.rotation.x = 0.4; // tilted down at the floor
    cam.add(head);
    box(cream, 0.2, 0.18, 0.46, head);
    box(cream, 0.26, 0.03, 0.52, head, 0, 0.11, 0.02); // sun hood
    mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.06, 12), dark, head, 0, 0, 0.25).rotation.x = Math.PI / 2;
    const lamp = new THREE.MeshBasicMaterial({ color: 0x400808 });
    mesh(new THREE.SphereGeometry(0.045, 10, 8), lamp, head, 0.07, 0.05, 0.24);
    // a soft halo and a faint light so the lamp glows at a distance
    const halo = new THREE.MeshBasicMaterial({ color: 0xff3a22, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending });
    mesh(new THREE.SphereGeometry(0.1, 10, 8), halo, head, 0.07, 0.05, 0.24);
    const glow = new THREE.PointLight(0xff2a1a, 0.8, 1.6, 2);
    glow.position.set(0.07, 0.05, 0.32);
    head.add(glow);
    lamps.set(id, { lamp, halo, glow });
  }

  // --- the camera loop: CCTV monitors on the security desk, or a relay box by the back door --------------------------
  const deskSet = new THREE.Group();
  root.add(deskSet);
  const crt = (x: number) => {
    box(std(0x8c8a80, 0.7), 0.44, 0.36, 0.4, deskSet, x, 0.18, 0);
    return box(new THREE.MeshBasicMaterial({ color: 0x2f6b4c }), 0.36, 0.27, 0.01, deskSet, x, 0.19, 0.205);
  };
  const deskScreens = [crt(-0.24), crt(0.24)];
  box(dark, 0.46, 0.04, 0.09, deskSet, 0, 0.02, 0.24); // switcher with its buttons, on the desk top
  const relay = new THREE.Group();
  root.add(relay);
  box(std(0x7c8478, 0.6, 0.2), 0.56, 0.74, 0.18, relay);
  box(std(0xb83a2b, 0.6), 0.5, 0.08, 0.01, relay, 0, 0.3, 0.095);
  const relayScreen = box(new THREE.MeshBasicMaterial({ color: 0x2f6b4c }), 0.3, 0.2, 0.01, relay, 0, 0.08, 0.095);
  for (let i = 0; i < 4; i++) box(dark, 0.05, 0.05, 0.03, relay, -0.15 + i * 0.1, -0.18, 0.1);
  box(steel, 0.06, 1.6, 0.06, relay, 0.2, 1.1, -0.05); // conduit up the wall
  deskSet.visible = relay.visible = false;

  // --- the vault keycard, and the guard's podium when it waits at a guard post ---------------------------------------
  const card = new THREE.Group();
  card.scale.setScalar(1.9); // big enough to spot from across the room
  root.add(card);
  box(new THREE.MeshStandardMaterial({ color: 0xfffbef, emissive: 0x6a6658, roughness: 0.35 }), 0.13, 0.012, 0.085, card);
  box(new THREE.MeshStandardMaterial({ color: 0x3f8ee0, emissive: 0x123a66, roughness: 0.4 }), 0.13, 0.013, 0.022, card, 0, 0.001, -0.02);
  box(new THREE.MeshStandardMaterial({ color: 0xffd164, emissive: 0x5a4210, roughness: 0.3, metalness: 0.4 }), 0.026, 0.014, 0.02, card, -0.04, 0.002, 0.02); // chip
  // the lanyard coiled flat beside it, inside the card's own footprint
  box(std(0xc93a2b, 0.6), 0.012, 0.008, 0.06, card, 0.07, 0, 0.0);
  box(std(0xc93a2b, 0.6), 0.04, 0.008, 0.012, card, 0.085, 0, 0.032);
  box(std(0xc93a2b, 0.6), 0.012, 0.008, 0.06, card, 0.1, 0, 0.0);
  const podium = new THREE.Group();
  root.add(podium);
  box(walnut, 0.6, 1.06, 0.46, podium, 0, 0.53, 0);
  box(brass, 0.66, 0.04, 0.52, podium, 0, 1.08, 0);
  box(std(0xe6dcc4, 0.9), 0.24, 0.01, 0.3, podium, -0.12, 1.105, 0.02); // the sign-in sheet
  card.visible = podium.visible = false;

  let shownSeed = -1;
  return {
    root,
    update(view, now, viewer) {
      root.visible = Math.hypot(viewer.x - bank.x, viewer.z - bank.z) < NEAR;
      if (!root.visible) return;
      const open = Boolean(view?.vaultOpen);
      const swing = open ? Math.min(1, (view?.vaultOpenSec ?? 0) / 1.6) : 0;
      hinge.rotation.y = -1.4 * (1 - (1 - swing) ** 3);
      inside.visible = swing > 0.05;

      const d = view?.drill;
      drill.visible = Boolean(d) && !open;
      if (d && !open) {
        if (d.running) bit.rotation.z = now * 30;
        bar.scale.x = Math.max(0.02, d.progress);
        bar.position.x = -0.13 * (1 - d.progress);
        glow.intensity = d.running ? 1.2 + 0.8 * Math.abs(Math.sin(now * 31)) : 0;
        // sparks spray out and down from the bit, a new shower every few frames
        sparks.forEach((sp, i) => {
          const t = (now * 3 + i / sparks.length) % 1;
          const a = i * 2.4 + Math.floor(now * 3 + i / sparks.length) * 1.7;
          sp.visible = d.running;
          sp.position.set(Math.cos(a) * 0.35 * t, Math.sin(a) * 0.2 * t - 0.5 * t * t, 0.1 + 0.25 * t);
          sp.scale.setScalar(1.2 - t);
        });
      }

      for (const [id, { lamp, halo, glow }] of lamps) {
        const live = Boolean(view?.camerasLive);
        const on = live && (view?.watching === id ? Math.sin(now * 18) > 0 : true);
        lamp.color.setHex(on ? 0xff2a1a : 0x2a1010);
        halo.opacity = on ? 0.45 : 0;
        glow.intensity = on ? 0.8 : 0;
      }

      const loop = view?.stage !== 'complete' ? view?.objectives.find((o) => o.id === 'cameras') : undefined;
      deskSet.visible = loop?.nodeId === 'security_office';
      relay.visible = loop?.nodeId === 'cctv_relay';
      const screenColor = loop?.done ? 0x2a5f9a : 0x2f6b4c;
      for (const s of [...deskScreens, relayScreen]) (s.material as THREE.MeshBasicMaterial).color.setHex(screenColor);
      if (loop) {
        const target = deskSet.visible ? deskSet : relay;
        // both are built facing +z, toward whoever uses them
        target.position.copy(local(loop.pos, loop.pos.y));
        target.rotation.y = deskSet.visible ? loop.yaw + Math.PI : loop.yaw;
        if (deskSet.visible) deskSet.translateZ(-0.15); // set back so the switcher sits on the desk, not over its edge
      }

      const key = view?.stage === 'approach' ? view.objectives.find((o) => o.id === 'keycard') : undefined;
      card.visible = Boolean(key && !key.done);
      podium.visible = Boolean(key && key.nodeId.startsWith('guard_'));
      if (key && view && view.seed !== shownSeed) {
        shownSeed = view.seed;
        card.position.copy(local(key.pos, key.pos.y));
        card.rotation.y = key.yaw + 0.3;
        podium.position.copy(local(key.pos, 0));
        podium.rotation.y = key.yaw;
      }
    },
  };
}
