import * as THREE from 'three';
import type { BuildingDef, CityConfig } from '../data/types';
import { PALETTE, eraGrade, glowsAtNight, radialTexture } from './atmosphere';

/**
 * Dressing for the private hangars at the County Airstrip (#234): an arched metal roof, sliding doors run back
 * either side of the opening with hazard-striped jambs, the hangar's number painted over the door, a taxi line out
 * across the apron to the strip, a windsock, ceiling lights, a fuel bowser drawn as a truck, and pools of light from
 * the apron lamps at night.
 */
export function isDressedHangarProp(id: string): boolean {
  return /^private_hangar_\d+_bowser$/.test(id);
}

const mat = (color: number, roughness = 0.7, metalness = 0.2) =>
  new THREE.MeshStandardMaterial({ color: eraGrade(color), roughness, metalness, flatShading: true });

export function dressHangars(city: CityConfig): THREE.Group {
  const root = new THREE.Group();
  const hangars = city.buildings.filter((b) => b.interior?.role === 'hangar');
  if (!hangars.length) return root;
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, cast = true) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };
  const hazardY = mat(0xd9b23c, 0.6);
  const hazardK = mat(0x1f2124, 0.6);
  const paint = new THREE.MeshBasicMaterial({ color: 0xe8c547, transparent: true, opacity: 0.9, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  const lampGlass = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xfff0c8, emissive: 0xfff3dc, flatShading: true }), 'emissiveIntensity', 0.2, 2.2);
  const poolMat = glowsAtNight(new THREE.MeshBasicMaterial({ map: radialTexture(), color: PALETTE.sodium, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }), 'opacity', 0, 0.4);
  const flat = (w: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
    const mesh = add(new THREE.PlaneGeometry(w, d), m, x, y, z, false);
    mesh.rotation.x = -Math.PI / 2;
    mesh.renderOrder = 2;
    return mesh;
  };

  hangars.forEach((b: BuildingDef, i) => {
    const front = b.x + b.width / 2;
    const roofM = mat(0x8d9396, 0.45, 0.55);
    roofM.side = THREE.DoubleSide;
    // the arched roof: a low barrel vault along the hangar's length, with ribs
    const vault = new THREE.CylinderGeometry(b.width / 2 + 0.3, b.width / 2 + 0.3, b.depth + 0.6, 18, 1, true, -Math.PI / 2, Math.PI);
    vault.rotateX(-Math.PI / 2);
    vault.scale(1, 0.42, 1);
    add(vault, roofM, b.x, b.baseY + b.height - 0.05, b.z);
    for (let k = 0; k <= 6; k++) {
      const rib = new THREE.TorusGeometry(b.width / 2 + 0.34, 0.08, 4, 18, Math.PI);
      rib.scale(1, 0.42, 1);
      add(rib, mat(0x6b7174, 0.5, 0.6), b.x, b.baseY + b.height - 0.05, b.z - b.depth / 2 + (b.depth * k) / 6);
    }
    // gable ends of the vault, in the hangar's own colour
    for (const s of [-1, 1]) {
      const shape = new THREE.Shape();
      const R = b.width / 2 + 0.3;
      shape.moveTo(-R, 0);
      for (let a = 0; a <= 18; a++) shape.lineTo(-Math.cos((a / 18) * Math.PI) * R, Math.sin((a / 18) * Math.PI) * R * 0.42);
      shape.lineTo(-R, 0);
      const end = add(new THREE.ShapeGeometry(shape), mat(b.color, 0.8), b.x, b.baseY + b.height - 0.05, b.z + s * (b.depth / 2 + 0.3));
      end.rotation.y = s > 0 ? 0 : Math.PI;
      (end.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    }
    // sliding doors run back along the front wall either side of the opening, on a top track
    const door = b.interior!.doorWidth;
    const dh = b.interior!.doorHeight;
    const panelM = mat(0x9aa1a4, 0.5, 0.5);
    for (const s of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        const pz = b.z + s * (door / 2 + 1 + k * 0.25 + 1.0);
        add(new THREE.BoxGeometry(0.12, dh, 2), panelM, front + 0.12 + k * 0.14, b.baseY + dh / 2, pz + s * k * 0.3);
      }
      // hazard-striped jamb
      for (let k = 0; k < 8; k++) {
        add(new THREE.BoxGeometry(0.16, dh / 8, 0.3), k % 2 ? hazardK : hazardY, front + 0.05, b.baseY + dh * (k + 0.5) / 8, b.z + s * (door / 2 + 0.15));
      }
    }
    add(new THREE.BoxGeometry(0.2, 0.25, b.depth - 1), mat(0x3a3f44, 0.5, 0.6), front + 0.2, b.baseY + dh + 0.25, b.z);
    // the hangar's number painted big over the door
    const tex = numberTexture(i + 1, b.accentColor ?? 0xd9822b);
    if (tex) {
      const sign = add(new THREE.PlaneGeometry(6.4, 2), glowsAtNight(new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, transparent: true, roughness: 0.9 }), 'emissiveIntensity', 0, 0.55),
        front + 0.06, b.baseY + dh + 1.4, b.z, false);
      sign.rotation.y = Math.PI / 2;
    }
    // a taxi line from the door out across the apron to the strip, with a hold-short bar at the edge
    flat(14, 0.3, paint, front + 7, b.baseY + 0.05, b.z);
    for (const dz of [-1.2, -0.6, 0, 0.6, 1.2]) flat(0.3, 0.4, paint, 427.2, b.baseY + 0.05, b.z + dz * 2.6);
    // ceiling lights inside
    for (const dx of [-5, 0, 5]) {
      add(new THREE.BoxGeometry(0.4, 0.1, b.depth - 6), lampGlass, b.x + dx, b.baseY + dh + 0.6, b.z, false);
    }
    // a floodlight over the door, lighting the apron in front of it
    add(new THREE.BoxGeometry(0.5, 0.3, 1.4), lampGlass, front + 0.4, b.baseY + dh + 0.5, b.z, false);
    flat(16, 16, poolMat, front + 6, b.baseY + 0.06, b.z);
    // the workshop wall: a pegboard of tools over the workbench, and an engine on a stand beside it
    const north = b.z - b.depth / 2 + 0.3;
    add(new THREE.BoxGeometry(4, 1.6, 0.06), mat(0xb59a72, 0.9), b.x - 2, b.baseY + 2.1, north + 0.05, false);
    for (let k = 0; k < 9; k++) {
      add(new THREE.BoxGeometry(0.08, 0.3 + (k % 3) * 0.15, 0.05), mat(k % 2 ? 0x4b5153 : 0xc0392b, 0.5, 0.6),
        b.x - 3.6 + k * 0.4, b.baseY + 2.3 - (k % 2) * 0.35, north + 0.1, false);
    }
    const ex = b.x - 6;
    const ez = north + 1.6;
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.08, 0.9, 0.08), mat(0xc0392b, 0.6), ex + s * 0.5, b.baseY + 0.45, ez);
    add(new THREE.BoxGeometry(1.2, 0.08, 0.6), mat(0xc0392b, 0.6), ex, b.baseY + 0.9, ez);
    const engine = add(new THREE.CylinderGeometry(0.4, 0.45, 1, 10), mat(0x6b7174, 0.4, 0.7), ex, b.baseY + 1.3, ez);
    engine.rotation.z = Math.PI / 2;
    const prop = add(new THREE.BoxGeometry(0.06, 1.8, 0.16), mat(0x2b2d30, 0.6), ex + 0.55, b.baseY + 1.3, ez);
    prop.rotation.x = 0.4;
    // the office: a window into the hangar and a sign over its door
    const ox1 = b.x - b.width / 2 + 6.3;
    const oz0 = b.z + b.depth / 2 - 6.3;
    add(new THREE.BoxGeometry(0.06, 1, 2.6), glowsAtNight(new THREE.MeshStandardMaterial({ color: 0x31424c, emissive: 0xffd9a0, roughness: 0.2,
      flatShading: true }), 'emissiveIntensity', 0.15, 0.9), ox1 + 0.12, b.baseY + 1.6, oz0 + 4, false);
    const officeTex = labelTexture('OFFICE');
    if (officeTex) {
      const plate = add(new THREE.PlaneGeometry(1.6, 0.4), new THREE.MeshStandardMaterial({ map: officeTex, roughness: 0.9 }), ox1 + 0.13, b.baseY + 2.4, oz0 + 1, false);
      plate.rotation.y = Math.PI / 2;
    }
    // the apron lamps' light, and a pool inside the door
    for (const s of [-1, 1]) {
      const m = flat(18, 18, poolMat, front + 4, b.baseY + 0.06, b.z + s * (b.depth / 2 + 1.6));
      m.castShadow = false;
    }
  });

  // a windsock at the north end of the lots, by the strip
  const first = hangars[0];
  const wx = 427.5;
  const wz = first.z - first.depth / 2 - 4.8;
  add(new THREE.CylinderGeometry(0.06, 0.08, 6, 6), mat(0xd0d3d4, 0.5, 0.6), wx, 3, wz);
  const sock = add(new THREE.ConeGeometry(0.45, 2.4, 8, 1, true), mat(0xe0703a, 0.8), wx, 5.7, wz + 1.2);
  sock.rotation.x = Math.PI / 2 + 0.25;
  (sock.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;

  // fuel bowsers: a cab, a tank and wheels
  for (const p of city.props.filter((q) => isDressedHangarProp(q.id))) {
    const along = p.width >= p.depth;
    const len = along ? p.width : p.depth;
    const g = new THREE.Group();
    g.position.set(p.x, p.baseY, p.z);
    g.rotation.y = along ? 0 : Math.PI / 2;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.8, 2), mat(p.color, 0.5, 0.3));
    cab.position.set(len / 2 - 0.7, 1.25, 0);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.6, 1.8), mat(0x1d2730, 0.15, 0.6));
    glass.position.set(len / 2 + 0.01, 1.7, 0);
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, len - 1.6, 12), mat(0xe2ded2, 0.4, 0.5));
    tank.rotation.z = Math.PI / 2;
    tank.position.set(-0.8, 1.35, 0);
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(len, 0.3, 1.9), mat(0x2b2d30, 0.6, 0.5));
    chassis.position.y = 0.45;
    g.add(cab, glass, tank, chassis);
    for (const sx of [len / 2 - 0.9, -len / 2 + 1.2]) for (const sz of [-0.95, 0.95]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.3, 10), mat(0x1c1c1e, 0.9));
      w.rotation.x = Math.PI / 2;
      w.position.set(sx, 0.4, sz);
      g.add(w);
    }
    g.traverse((o) => { o.castShadow = true; });
    root.add(g);
  }
  return root;
}

function labelTexture(text: string): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 32;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2b3036';
  g.fillRect(0, 0, 128, 32);
  g.fillStyle = '#f2efe6';
  g.font = 'bold 22px monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 64, 17);
  return new THREE.CanvasTexture(c);
}

function numberTexture(n: number, color: number): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 80;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2b3036';
  g.fillRect(0, 0, 256, 80);
  g.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
  g.fillRect(0, 70, 256, 10);
  g.fillStyle = '#f2efe6';
  g.font = 'bold 52px monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(`HANGAR ${n}`, 128, 38);
  return new THREE.CanvasTexture(c);
}
