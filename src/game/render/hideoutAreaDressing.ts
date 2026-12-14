import * as THREE from 'three';
import { HIDEOUT_AREAS, hideoutAreaFrame } from '../data/hideoutAreas';
import type { CityConfig, PropDef } from '../data/types';
import { PALETTE, eraGrade, glowsAtNight, radialTexture } from './atmosphere';

/**
 * Shaped dressing for the upgrade hideout compounds (#197). The map data keeps simple boxes for collision; these
 * props are drawn here instead: cars and wrecks with wheels and glass, jersey barriers, sandbag nests, a roof AC
 * unit, a floodlight mast aimed at the gate, a guard booth and boom at a raised compound's ramp, a gate leaf at the
 * side gate, each unit's colour carried up onto its own stretch of roof, and pools of light under the lamps.
 */
const DRESSED = /_(body|cabin|barrier(_mid)?_\d+|sandbags_\d+_-?1|roof_unit|tyres|booth|floodlight)$/;

export function isDressedHideoutProp(id: string): boolean {
  return DRESSED.test(id) && HIDEOUT_AREAS.some((area) => id.startsWith(`${area.id}_`));
}

const mats = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: number, roughness = 0.82, metalness = 0.08): THREE.MeshStandardMaterial {
  const key = `${color}:${roughness}:${metalness}`;
  let m = mats.get(key);
  if (!m) mats.set(key, (m = new THREE.MeshStandardMaterial({ color: eraGrade(color), roughness, metalness, flatShading: true })));
  return m;
}

export function dressHideoutAreas(city: CityConfig): THREE.Group {
  const root = new THREE.Group();
  const byId = new Map(city.props.map((p) => [p.id, p]));
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rotY = 0): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };
  const glass = mat(0x1d2730, 0.15, 0.6);
  const tyre = mat(0x1c1c1e, 0.9);
  const concrete = mat(0xb9b4a8, 0.95);
  const steel = mat(0x4b5153, 0.45, 0.6);
  const hazard = mat(0xd9b23c, 0.6);
  const lampGlass = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xfff0c8, emissive: PALETTE.sodium, flatShading: true }), 'emissiveIntensity', 0.3, 4);
  const windowGlow = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0x31424c, emissive: 0xffc878, roughness: 0.2, flatShading: true }), 'emissiveIntensity', 0.02, 1.4);
  const poolMat = glowsAtNight(new THREE.MeshBasicMaterial({ map: radialTexture(), color: PALETTE.sodium, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }), 'opacity', 0, 0.5);
  const pool = (x: number, y: number, z: number, size: number) => {
    const m = add(new THREE.PlaneGeometry(size, size), poolMat, x, y + 0.08, z);
    m.rotation.x = -Math.PI / 2;
    m.castShadow = m.receiveShadow = false;
    m.renderOrder = 2;
  };
  /** a prop's box as a long axis and a short one: rotY turns local +x onto the long side */
  const axes = (p: PropDef) => (p.width >= p.depth ? { len: p.width, wid: p.depth, rotY: 0 } : { len: p.depth, wid: p.width, rotY: Math.PI / 2 });
  const sandbagMatrices: THREE.Matrix4[] = [];

  for (const area of HIDEOUT_AREAS) {
    const prefix = `${area.id}_`;
    if (!city.props.some((p) => p.id.startsWith(prefix))) continue;
    const f = hideoutAreaFrame(area);
    const P = (id: string) => byId.get(prefix + id);
    const areaProps = city.props.filter((p) => p.id.startsWith(prefix));

    /* ---------------- cars and wrecks: a body on wheels, a glazed cabin, lights at both ends ---------------- */
    for (const body of areaProps.filter((p) => p.id.endsWith('_body'))) {
      const { len, wid, rotY } = axes(body);
      const car = new THREE.Group();
      car.position.set(body.x, body.baseY, body.z);
      car.rotation.y = rotY;
      const paint = mat(body.color, 0.5, 0.35);
      const shell = new THREE.Mesh(new THREE.BoxGeometry(len, 0.55, wid), paint);
      shell.position.y = 0.55;
      const hood = new THREE.Mesh(new THREE.BoxGeometry(len * 0.98, 0.06, wid * 0.96), mat(body.color, 0.4, 0.4));
      hood.position.y = 0.85;
      car.add(shell, hood);
      for (const s of [-1, 1]) {
        const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, wid * 0.94), mat(0x2b2d30, 0.6, 0.5));
        bumper.position.set(s * (len / 2 + 0.03), 0.38, 0);
        car.add(bumper);
        for (const t of [-1, 1]) {
          const light = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.32), s > 0 ? lampGlass : mat(0xb02a22, 0.4));
          light.position.set(s * (len / 2 + 0.01), 0.66, t * (wid / 2 - 0.3));
          const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 10), tyre);
          wheel.rotation.x = Math.PI / 2;
          wheel.position.set(s * (len / 2 - 0.8), 0.34, t * (wid / 2 - 0.08));
          car.add(light, wheel);
        }
      }
      car.traverse((o) => { o.castShadow = true; });
      root.add(car);
    }
    for (const cabin of areaProps.filter((p) => p.id.endsWith('_cabin'))) {
      const { len, wid, rotY } = axes(cabin);
      const h = cabin.height - 0.85;
      const roof = add(new THREE.BoxGeometry(len * 0.86, 0.08, wid * 0.9), mat(byId.get(cabin.id.replace(/_cabin$/, '_body'))?.color ?? cabin.color, 0.5, 0.35),
        cabin.x, cabin.baseY + cabin.height - 0.04, cabin.z, rotY);
      roof.castShadow = true;
      add(new THREE.BoxGeometry(len, h - 0.08, wid), glass, cabin.x, cabin.baseY + 0.85 + (h - 0.08) / 2, cabin.z, rotY);
      // pillars at the corners of the glasshouse
      for (const s of [-1, 1]) for (const t of [-1, 1]) {
        const off = new THREE.Vector3(s * (len / 2 - 0.05), 0, t * (wid / 2 - 0.05)).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
        add(new THREE.BoxGeometry(0.1, h, 0.1), mat(0x2a3038, 0.6), cabin.x + off.x, cabin.baseY + 0.85 + h / 2, cabin.z + off.z);
      }
    }

    /* ---------------- jersey barriers: a sloped concrete profile with a reflector band ---------------- */
    const profile = new THREE.Shape([[-0.5, 0], [0.5, 0], [0.5, 0.09], [0.26, 0.33], [0.2, 1], [-0.2, 1], [-0.26, 0.33], [-0.5, 0.09]].map(([a, b]) => new THREE.Vector2(a, b)));
    for (const b of areaProps.filter((p) => /_barrier(_mid)?_\d+$/.test(p.id))) {
      const { len, wid, rotY } = axes(b);
      const geo = new THREE.ExtrudeGeometry(profile, { depth: len, bevelEnabled: false });
      geo.translate(0, 0, -len / 2);
      geo.scale(wid, b.height, 1);
      geo.rotateY(Math.PI / 2);
      add(geo, concrete, b.x, b.baseY, b.z, rotY);
      for (const s of [-1, 1]) {
        const band = add(new THREE.BoxGeometry(len * 0.8, 0.1, 0.02), hazard, 0, 0, 0);
        const off = new THREE.Vector3(0, 0, s * wid * 0.215).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
        band.position.set(b.x + off.x, b.baseY + b.height * 0.75, b.z + off.z);
        band.rotation.set(-s * 0.06, rotY, 0);
      }
    }

    /* ---------------- sandbag nests: staggered courses of bags ---------------- */
    for (const s of areaProps.filter((p) => /_sandbags_\d+_-?1$/.test(p.id))) {
      const { len, wid, rotY } = axes(s);
      const courses = 4;
      const ch = s.height / courses;
      for (let c = 0; c < courses; c++) {
        const per = 3;
        const bagL = len / per;
        for (let k = 0; k < per; k++) {
          for (let r = 0; r < 2; r++) {
            const t = -len / 2 + bagL * (k + 0.5) + (c % 2 ? bagL * 0.25 : -bagL * 0.1);
            const off = new THREE.Vector3(Math.max(-len / 2 + bagL / 2, Math.min(len / 2 - bagL / 2, t)), 0, (r - 0.5) * wid * 0.5)
              .applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
            const m = new THREE.Matrix4().compose(
              new THREE.Vector3(s.x + off.x, s.baseY + ch * (c + 0.5), s.z + off.z),
              new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY + ((k + c + r) % 3 - 1) * 0.06),
              new THREE.Vector3(bagL * 0.54, ch * 0.62, wid * 0.3),
            );
            sandbagMatrices.push(m);
          }
        }
      }
    }

    /* ---------------- each unit's colour on its own stretch of roof, so the roof reads as the units' ---------------- */
    for (let i = 0; i < f.n; i++) {
      const accent = mat(area.accents[i % area.accents.length], 0.6);
      const uc = f.u0 + f.W * (i + 0.5);
      const c = f.at(uc, f.Y + 0.15);
      const along = Math.abs(f.rx) > 0.5;
      // a coloured coping cap on the front parapet over each unit's door
      add(new THREE.BoxGeometry(along ? f.W - 0.3 : 0.4, 0.08, along ? 0.4 : f.W - 0.3), accent, c.x, f.H + 1.09, c.z);
      // and the unit's number painted big on its roof, read from the overwatch
      const tex = numberTexture(i + 1, area.accents[i % area.accents.length]);
      if (!tex) continue;
      const spot = f.at(uc, f.Y + f.D * 0.62);
      const plate = add(new THREE.PlaneGeometry(5, 5), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 }),
        spot.x, f.H + 0.02, spot.z);
      plate.rotation.set(-Math.PI / 2, 0, f.yaw(-f.nx, -f.nz) + Math.PI);
      plate.castShadow = false;
    }

    /* ---------------- roof AC unit: casing, fan grille, fins ---------------- */
    const ac = P('roof_unit');
    if (ac) {
      add(new THREE.BoxGeometry(ac.width, ac.height - 0.1, ac.depth), mat(0xc7cac6, 0.6, 0.3), ac.x, ac.baseY + 0.1 + (ac.height - 0.1) / 2, ac.z);
      add(new THREE.BoxGeometry(ac.width + 0.1, 0.1, ac.depth + 0.1), steel, ac.x, ac.baseY + 0.05, ac.z);
      const fan = add(new THREE.CylinderGeometry(Math.min(ac.width, ac.depth) * 0.36, Math.min(ac.width, ac.depth) * 0.36, 0.06, 14), mat(0x2b2f33, 0.5, 0.5),
        ac.x, ac.baseY + ac.height + 0.02, ac.z);
      fan.castShadow = false;
      const { len, wid, rotY } = axes(ac);
      for (let k = -3; k <= 3; k++) {
        const off = new THREE.Vector3(k * len * 0.12, 0, wid / 2 + 0.01).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
        add(new THREE.BoxGeometry(0.04, ac.height * 0.6, 0.02), steel, ac.x + off.x, ac.baseY + ac.height * 0.5, ac.z + off.z, rotY);
      }
    }

    /* ---------------- tyre stacks ---------------- */
    const tyres = P('tyres');
    if (tyres) {
      for (const [dx, dz, count] of [[-0.5, -0.5, 3], [0.5, 0.4, 2], [-0.4, 0.55, 1]] as const) {
        for (let k = 0; k < count; k++) {
          const t = add(new THREE.TorusGeometry(0.4, 0.16, 6, 12), tyre, tyres.x + dx, tyres.baseY + 0.16 + k * 0.33, tyres.z + dz);
          t.rotation.x = Math.PI / 2;
        }
      }
    }

    /* ---------------- floodlight mast on the stair head, its heads aimed down at the gate ---------------- */
    const flood = P('floodlight');
    if (flood) {
      add(new THREE.CylinderGeometry(0.1, 0.16, flood.height, 6), steel, flood.x, flood.baseY + flood.height / 2, flood.z);
      add(new THREE.BoxGeometry(0.5, 0.06, 0.5), steel, flood.x, flood.baseY + 0.03, flood.z);
      const gate = f.at(f.gateU, 6);
      const aim = Math.atan2(gate.x - flood.x, gate.z - flood.z);
      const bar = add(new THREE.BoxGeometry(1.6, 0.08, 0.08), steel, flood.x, flood.baseY + flood.height, flood.z, aim);
      bar.castShadow = false;
      for (const s of [-0.6, 0.6]) {
        const head = new THREE.Group();
        head.position.set(flood.x + Math.cos(aim) * s, flood.baseY + flood.height + 0.18, flood.z - Math.sin(aim) * s);
        head.rotation.order = 'YXZ';
        head.rotation.set(0.55, aim, 0);
        const can = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 0.3), mat(0x2b2f33, 0.5, 0.5));
        const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.34), lampGlass);
        lens.position.z = 0.16;
        head.add(can, lens);
        root.add(head);
      }
      pool(gate.x, f.G, gate.z, 22);
    }

    /* ---------------- lamps in the compound: pools of light under them at night ---------------- */
    for (const lamp of areaProps.filter((p) => p.kind === 'lamp' && !p.id.endsWith('_floodlight'))) {
      pool(lamp.x, lamp.baseY, lamp.z, lamp.id.includes('yard_lamp') ? 18 : 11);
    }

    /* ---------------- the side gate: a header over its posts and a mesh leaf swung open inside ---------------- */
    const sg = f.sideGate;
    const hinge = f.at(-f.hw, sg.v0 - 0.25);
    const head = f.at(-f.hw, (sg.v0 + sg.v1) / 2);
    const vAlongX = Math.abs(f.nx) > 0.5;
    add(new THREE.BoxGeometry(vAlongX ? sg.v1 - sg.v0 + 0.9 : 0.16, 0.16, vAlongX ? 0.16 : sg.v1 - sg.v0 + 0.9), hazard, head.x, f.G + 2.48, head.z);
    const leafEnd = f.at(-f.hw + 1.7, sg.v0 - 0.25);
    const leaf = new THREE.Group();
    leaf.position.set((hinge.x + leafEnd.x) / 2, f.G, (hinge.z + leafEnd.z) / 2);
    leaf.rotation.y = Math.atan2(leafEnd.z - hinge.z, -(leafEnd.x - hinge.x));
    for (const y of [0.15, 2]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.07, 0.07), hazard);
      rail.position.y = y;
      leaf.add(rail);
    }
    for (let k = 0; k <= 5; k++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.85, 0.05), hazard);
      bar.position.set(-0.8 + k * 0.32, 1.07, 0);
      leaf.add(bar);
    }
    root.add(leaf);
    if (f.G) {
      // a raised compound's side gate is up at the podium: frame the foot of its outside stair as the way in too,
      // with posts, a header and a leaf standing open
      const footV = sg.v0 - 1 - 12.6;
      for (const u of [-f.hw - 3, -f.hw - 0.2]) {
        const p = f.at(u, footV);
        add(new THREE.BoxGeometry(0.22, 2.6, 0.22), hazard, p.x, 1.3, p.z);
      }
      const top = f.at(-f.hw - 1.6, footV);
      add(new THREE.BoxGeometry(vAlongX ? 0.18 : 3.02, 0.18, vAlongX ? 3.02 : 0.18), hazard, top.x, 2.6, top.z);
      add(new THREE.BoxGeometry(0.5, 0.16, 0.3), lampGlass, top.x, 2.79, top.z);
      pool(top.x, 0, top.z, 9);
      const footLeaf = new THREE.Group();
      const lh = f.at(-f.hw - 3, footV - 0.8);
      footLeaf.position.set(lh.x, 0, lh.z);
      footLeaf.rotation.y = Math.atan2(-f.nx, -f.nz) + Math.PI / 2;
      for (const y of [0.15, 2]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.07, 0.07), hazard);
        rail.position.y = y;
        footLeaf.add(rail);
      }
      for (let k = 0; k <= 5; k++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.85, 0.05), hazard);
        bar.position.set(-0.8 + k * 0.32, 1.07, 0);
        footLeaf.add(bar);
      }
      root.add(footLeaf);
    }

    /* ---------------- a raised compound's ramp: a guard booth at the top, a boom at the foot ---------------- */
    const booth = P('booth');
    if (booth) {
      const wall = mat(booth.color, 0.8);
      add(new THREE.BoxGeometry(booth.width, 1.0, booth.depth), wall, booth.x, booth.baseY + 0.5, booth.z);
      add(new THREE.BoxGeometry(booth.width - 0.05, 1.1, booth.depth - 0.05), windowGlow, booth.x, booth.baseY + 1.55, booth.z);
      for (const s of [-1, 1]) for (const t of [-1, 1]) {
        add(new THREE.BoxGeometry(0.12, 1.1, 0.12), wall, booth.x + s * (booth.width / 2 - 0.06), booth.baseY + 1.55, booth.z + t * (booth.depth / 2 - 0.06));
      }
      add(new THREE.BoxGeometry(booth.width + 0.6, 0.18, booth.depth + 0.6), mat(0x3e4246, 0.7), booth.x, booth.baseY + 2.2, booth.z);
      add(new THREE.BoxGeometry(booth.width + 0.62, 0.1, booth.depth + 0.62), hazard, booth.x, booth.baseY + 2.08, booth.z);
      add(new THREE.BoxGeometry(booth.width * 0.7, 0.4, booth.depth * 0.7), mat(0x3e4246, 0.7), booth.x, booth.baseY + 2.49, booth.z);
      pool(booth.x, booth.baseY, booth.z, 10);
      // the boom at the foot of the ramp, raised
      const foot = f.at(f.gateU + 3.9, -f.RAMP - 0.6);
      add(new THREE.BoxGeometry(0.45, 1.1, 0.45), mat(0xd9d6cc, 0.7), foot.x, 0.55, foot.z);
      const arm = new THREE.Group();
      arm.position.set(foot.x, 1.0, foot.z);
      arm.rotation.order = 'YXZ';
      arm.rotation.set(0, Math.atan2(f.rz, -f.rx) + Math.PI / 2, 1.2);
      for (let k = 0; k < 6; k++) {
        const seg = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.12, 0.12), k % 2 ? mat(0xc0392b, 0.6) : mat(0xf2efe6, 0.6));
        seg.position.x = 0.45 + k * 0.85;
        arm.add(seg);
      }
      root.add(arm);
    }
  }

  if (sandbagMatrices.length) {
    const bags = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 5), mat(0xb8a47a, 0.95), sandbagMatrices.length);
    sandbagMatrices.forEach((m, i) => bags.setMatrixAt(i, m));
    bags.castShadow = bags.receiveShadow = true;
    root.add(bags);
  }
  return root;
}

const numberTextures = new Map<string, THREE.Texture>();
function numberTexture(n: number, color: number): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const key = `${n}:${color}`;
  let tex = numberTextures.get(key);
  if (tex) return tex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.strokeStyle = `#${color.toString(16).padStart(6, '0')}`;
  g.lineWidth = 8;
  g.strokeRect(10, 10, 108, 108);
  g.fillStyle = g.strokeStyle;
  g.font = 'bold 84px monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(n), 64, 70);
  tex = new THREE.CanvasTexture(c);
  numberTextures.set(key, tex);
  return tex;
}
