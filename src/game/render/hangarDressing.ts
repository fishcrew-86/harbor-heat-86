import * as THREE from 'three';
import { paintedOn } from './surfaceHints';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import deskUrl from '../../assets/models/hangarDesk.glb?url';
import cabinetUrl from '../../assets/models/hangarCabinet.glb?url';
import type { BuildingDef, CityConfig } from '../data/types';
import { hasArt } from './artModels';
import { PALETTE, eraGrade, glowsAtNight, radialTexture } from './atmosphere';
import { createRoomArt, hangCeiling, hangPrint, isDressedLandmarkProp, lineWall, mapFurniture, shade, type WallStyle } from './landmarkArt';
import { batchStaticMeshes, fillsLater } from './staticBatcher';
import { prewarmAsyncSubtree } from './shaderWarmup';

/**
 * Dressing for the private hangars at the County Airstrip (#234): an arched metal roof, hazard-striped jambs round
 * the sliding doors (drawn by doorMeshes.ts, #273), the hangar's number painted over the door, a taxi line out
 * across the apron to the strip, a windsock, ceiling lights, a fuel bowser drawn as a truck, Baku flight-dispatch
 * office furniture (desk + filing cabinet & corkboard route map), and pools of light from the apron lamps at night.
 */
export function isDressedHangarProp(id: string): boolean {
  return /^private_hangar_\d+_(bowser|office_desk|office_cabinet)$/.test(id) || isDressedLandmarkProp(id);
}

const officeModels = new Map<string, Promise<THREE.Group>>();
function loadOfficeModel(url: string, glows: boolean): Promise<THREE.Group> {
  let pending = officeModels.get(url);
  if (!pending) {
    pending = new GLTFLoader().loadAsync(url).then(({ scene }) => {
      scene.traverse((part) => {
        if (!(part instanceof THREE.Mesh)) return;
        part.castShadow = part.receiveShadow = true;
        const m = part.material as THREE.MeshStandardMaterial;
        m.flatShading = true;
        if (!glows) return;
        if (m.name === 'mint' || m.name === 'amber' || m.name === 'bulb') {
          m.emissive.copy(m.color);
          m.emissiveIntensity = m.name === 'bulb' ? 2.0 : 1.1;
        } else if (m.name === 'screen') {
          m.emissive.setHex(0x0b4f4a);
          m.emissiveIntensity = 0.65;
        }
      });
      batchStaticMeshes(scene, [], { singleCell: true });
      return scene;
    });
    officeModels.set(url, pending);
  }
  return pending;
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
  const taxiPaintGeos: THREE.BufferGeometry[] = [];
  const addTaxiPaint = (w: number, d: number, x: number, y: number, z: number) => {
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    g.translate(x, y, z);
    taxiPaintGeos.push(g);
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
    const door = b.interior!.doorWidth;
    const dh = b.interior!.doorHeight;
    for (const s of [-1, 1]) {
      // hazard-striped jamb
      for (let k = 0; k < 8; k++) {
        add(new THREE.BoxGeometry(0.16, dh / 8, 0.3), k % 2 ? hazardK : hazardY, front + 0.05, b.baseY + dh * (k + 0.5) / 8, b.z + s * (door / 2 + 0.15));
      }
    }
    // the hangar's number painted big over the door
    const tex = numberTexture(i + 1, b.accentColor ?? 0xd9822b);
    if (tex) {
      const sign = add(new THREE.PlaneGeometry(6.4, 2), paintedOn(glowsAtNight(new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, transparent: true, roughness: 0.9 }), 'emissiveIntensity', 0, 0.55)),
        front + 0.06, b.baseY + dh + 1.4, b.z, false);
      sign.rotation.y = Math.PI / 2;
    }
    // a taxi line from the door out across the apron to the strip, with a hold-short bar at the edge
    addTaxiPaint(14, 0.3, front + 7, b.baseY + 0.05, b.z);
    for (const dz of [-1.2, -0.6, 0, 0.6, 1.2]) addTaxiPaint(0.3, 0.4, 427.2, b.baseY + 0.05, b.z + dz * 2.6);
    // ceiling lights inside
    for (const dx of [-5, 0, 5]) {
      add(new THREE.BoxGeometry(0.4, 0.1, b.depth - 6), lampGlass, b.x + dx, b.baseY + dh + 0.6, b.z, false);
    }
    // a floodlight over the door, lighting the apron in front of it
    add(new THREE.BoxGeometry(0.5, 0.3, 1.4), lampGlass, front + 0.4, b.baseY + dh + 0.5, b.z, false);
    // its light, so the shut doors read at night (#273): shining down, so it misses the sign over the door, and from
    // above the ceiling, which it would otherwise light through the wall
    const flood = new THREE.SpotLight(0xfff1dc, 70, 24, 1.28, 0.25, 1.4);
    flood.position.set(front + 10, b.baseY + b.height + 0.3, b.z);
    flood.target.position.set(front + 10, b.baseY, b.z);
    root.add(flood, flood.target);
    flat(16, 16, poolMat, front + 6, b.baseY + 0.06, b.z);
    // the workshop wall: a pegboard of tools over the workbench, and an engine on a stand beside it
    const north = b.z - b.depth / 2 + 0.3;
    if (hasArt('lm_engine')) dressHangar(root, b, city);
    else {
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
    }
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
    // Warm interior office ceiling lamp + point light so the Baku dispatch desk & chart wall read clearly day and night
    const oxMid = b.x - b.width / 2 + 3.3;
    const ozMid = oz0 + 3.0;
    const officeLampMat = glowsAtNight(
      new THREE.MeshStandardMaterial({ color: 0xfff0c8, emissive: 0xfff3dc, flatShading: true }),
      'emissiveIntensity',
      0.2,
      0.7,
    );
    add(new THREE.BoxGeometry(1.2, 0.08, 0.32), officeLampMat, oxMid, b.baseY + 2.75, ozMid, false);
    const officeLight = new THREE.PointLight(0xffe6b8, 3.2, 10, 1.5);
    officeLight.position.set(oxMid, b.baseY + 2.55, ozMid);
    root.add(officeLight);
    // Worn rubber floor mat in front of the dispatch desk
    flat(2.4, 1.5, mat(0x3a4042, 0.95, 0.0), oxMid - 0.8, b.baseY + 0.02, oz0 + 3.2);
    // the apron lamps' light, and a pool inside the door
    for (const s of [-1, 1]) {
      const m = flat(18, 18, poolMat, front + 4, b.baseY + 0.06, b.z + s * (b.depth / 2 + 1.6));
      m.castShadow = false;
    }
  });

  if (taxiPaintGeos.length) {
    const mergedPaint = mergeGeometries(taxiPaintGeos, false);
    for (const g of taxiPaintGeos) g.dispose();
    if (mergedPaint) {
      const m = new THREE.Mesh(mergedPaint, paint);
      m.castShadow = false;
      m.receiveShadow = true;
      m.renderOrder = 2;
      root.add(m);
    }
  }

  // a windsock at the north end of the lots, by the strip
  const first = hangars[0];
  const wx = 427.5;
  const wz = first.z - first.depth / 2 - 4.8;
  add(new THREE.CylinderGeometry(0.06, 0.08, 6, 6), mat(0xd0d3d4, 0.5, 0.6), wx, 3, wz);
  const sock = add(new THREE.ConeGeometry(0.45, 2.4, 8, 1, true), mat(0xe0703a, 0.8), wx, 5.7, wz + 1.2);
  sock.rotation.x = Math.PI / 2 + 0.25;
  (sock.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;

  // Baku hangar office furniture (desk + filing cabinet & corkboard route map)
  // No stand-in mesh here because sceneBuilder batches static meshes before GLBs finish loading.
  for (const p of city.props.filter((q) => /^private_hangar_\d+_office_(desk|cabinet)$/.test(q.id))) {
    const isDesk = p.id.endsWith('_office_desk');
    const holder = new THREE.Group();
    holder.position.set(p.x, p.baseY, p.z);
    // Desk faces north (-Z) toward the player entering the office; cabinet backs against west wall facing east (+X)
    holder.rotation.y = isDesk ? Math.PI : Math.PI / 2;
    root.add(fillsLater(holder));
    void loadOfficeModel(isDesk ? deskUrl : cabinetUrl, isDesk)
      .then((tpl) => {
        const instance = tpl.clone();
        holder.add(instance);
        holder.updateMatrixWorld(true);
        instance.traverse((o) => {
          o.matrixAutoUpdate = false;
          o.matrixWorldAutoUpdate = false;
        });
        prewarmAsyncSubtree(instance);
      })
      .catch((err) => console.warn(`Could not load hangar office model for ${p.id}`, err));
  }

  // fuel bowsers: a cab, a tank and wheels
  for (const p of city.props.filter((q) => /^private_hangar_\d+_bowser$/.test(q.id))) {
    const along = p.width >= p.depth;
    const len = along ? p.width : p.depth;
    const g = new THREE.Group();
    g.position.set(p.x, p.baseY, p.z);
    g.rotation.y = along ? 0 : Math.PI / 2;
    const truck = createRoomArt('bowser');
    if (truck.art('lm_bowser', 0, 0, 0, 0, [len / 4.6, 1, 1], { paint: p.color, paint_d: shade(p.color, 0.75) })) {
      truck.finish(g);
      root.add(g);
      continue;
    }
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

/** The inside of a private hangar: ribbed steel walls, a trussed ceiling and the workshop. All three are the same. */
function dressHangar(root: THREE.Group, b: BuildingDef, city: CityConfig): void {
  // hangars furnished alike in the map share their meshes
  const mine = city.props.filter((p) => p.id.startsWith(`${b.id}_`));
  const layout = mine.map((p) => [p.id.slice(b.id.length), p.x - b.x, p.baseY - b.baseY, p.z - b.z, p.width, p.height, p.depth, p.yaw].map((v) => (typeof v === 'number' ? v.toFixed(3) : v)).join());
  const room = createRoomArt(`private_hangar${layout.join('|')}`);
  const at = mapFurniture(room, b.id, city);
  const wall = b.interior!.wallThickness;
  const [ix, iz] = [b.width / 2 - wall, b.depth / 2 - wall];
  const top = b.height - 0.78; // the accent band round the roof reaches down to here
  const look: WallStyle = { kind: 'tin', wall: 0xb9bdb8, dado: 0x5f7886, rail: 0xd9a63c, trim: 0x4b565c };
  const door = b.interior!.doorWidth / 2 + 0.3;
  for (const n of [1, -1] as const) lineWall(room, { axis: 'z', n, at: -n * iz, from: -ix, to: ix, top }, look);
  lineWall(room, { axis: 'x', n: 1, at: -ix, from: -iz, to: iz, top }, look);
  lineWall(room, { axis: 'x', n: -1, at: ix, from: -iz, to: -door, top }, look);
  lineWall(room, { axis: 'x', n: -1, at: ix, from: door, to: iz, top }, look);
  const office = at(`${b.id}_office_wall_z`);
  lineWall(room, { axis: 'z', n: -1, at: office.z - office.d / 2, from: -ix, to: office.x + office.w / 2 + 0.1, top: office.h }, { ...look, kind: 'panel', wall: 0xd7d2c4 });
  hangCeiling(room, 'joists', ix * 2, iz * 2, 0, top, 0, 0xb4b6ae, 0x5f6b71);
  // poured floor bays, and a yellow line round the aircraft's stand
  room.box(0x6d716f, ix * 2, 0.004, iz * 2, 0, 0.061, 0);
  for (let i = 0; i < 6; i++) for (let k = 0; k < 7; k++) room.box(shade(0x969790, 0.94 + ((i * 7 + k * 5) % 6) * 0.02), (ix * 2) / 6 - 0.03, 0.008, (iz * 2) / 7 - 0.03, -ix + ((i + 0.5) * ix) / 3, 0.064, -iz + ((k + 0.5) * iz * 2) / 7);
  for (const s of [-1, 1]) room.box(0xd9b23c, ix + 2.2, 0.006, 0.12, (ix - 2.2) / 2, 0.07, s * 5.1);
  const north = -iz + 0.05;
  const bench = at(`${b.id}_workbench`);
  const chest = at(`${b.id}_tool_chest`);
  bench.art('lm_bench', { fit: [4 / 0.92, 0.95 / 0.97, 1.2 / 0.91] });
  room.art('lm_pegboard', bench.x, 1.4, north, 0, 0.92);
  room.art('lm_engine', bench.x - 4, 0.06, -10.1);
  chest.art('lm_tool_chest', { fit: [1.4, 1.3, 0.7], tint: { paint: 0xc4742c, paint_d: 0xa65f22 } });
  at(`${b.id}_fuel_drums`).art('lm_drums', { fit: [2.2, 1.1, 1.4], tint: { paint: 0x3d6f8f } });
  at(`${b.id}_tug`).art('lm_tug', { fit: [2.4, 1.2, 1.6] });
  at(`${b.id}_tarp_load`).art('lm_tarp_load', { fit: [3, 1.6, 2] });
  room.art('lm_shelf_high', chest.x, 2.4, north);
  room.art('lm_fusebox', 8.4, 1.4, north);
  room.art('lm_extinguisher', 4.4, 1, north);
  room.art('lm_heater', -ix + 1, top - 1.35, -iz + 1.2, Math.PI / 4);
  room.art('room_clock', -ix + 0.05, 3.2, 0, Math.PI / 2, 1.5);
  const inside = new THREE.Group();
  inside.position.set(b.x, b.baseY, b.z);
  root.add(inside);
  hangPrint(inside, room, 'engine', 1.7, 1.25, -ix + 0.05, 2.6, -5, Math.PI / 2, 0x4b565c);
  hangPrint(inside, room, 'routes', 2, 1.35, -ix + 0.05, 2.6, -2.2, Math.PI / 2, 0x4b565c);
  hangPrint(inside, room, 'safety', 0.9, 1.2, 0.9, 2.4, north, 0, 0xd9a63c);
  hangPrint(inside, room, 'load', 1.1, 0.7, 6.6, 2.4, north, 0, 0x4b565c);
  room.finish(inside, 110);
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
