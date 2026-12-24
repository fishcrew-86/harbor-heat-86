import * as THREE from 'three';
import { HIDEOUT_AREAS, hideoutAreaFrame } from '../data/hideoutAreas';
import type { CityConfig, PropDef } from '../data/types';
import { artModel, artParts, hasArt } from './artModels';
import { PALETTE, eraGrade, glowsAtNight, radialTexture } from './atmosphere';

/**
 * Shaped dressing for the upgrade hideout compounds (#197). The map data keeps simple boxes for collision; these
 * props are drawn here instead: cars and wrecks with wheels and glass, jersey barriers, sandbag nests, a roof AC
 * unit, a guard booth and boom at a raised compound's ramp, a gate leaf at the
 * side gate, each unit's colour carried up onto its own stretch of roof, and pools of light under the lamps.
 */
const DRESSED = /_(body|cabin|barrier(_mid)?_\d+|sandbags_\d+_-?1|roof_unit|tyres|booth|gate_leaf)$/;

export function isDressedHideoutProp(id: string): boolean {
  return DRESSED.test(id) && HIDEOUT_AREAS.some((area) => id.startsWith(`${area.id}_`));
}

const mats = new Map<string, THREE.MeshStandardMaterial>();
/** cover in the yard catches the compound's lamps at night: a faint lift of its own colour, so it never sinks to black */
function litMat(color: number, roughness = 0.82, metalness = 0.08): THREE.MeshStandardMaterial {
  const key = `lit:${color}:${roughness}:${metalness}`;
  let m = mats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: eraGrade(color), emissive: eraGrade(color), roughness, metalness, flatShading: true });
    mats.set(key, glowsAtNight(m, 'emissiveIntensity', 0, 0.34));
  }
  return m;
}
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
  const concrete = litMat(0xb9b4a8, 0.95);
  const steel = mat(0x4b5153, 0.45, 0.6);
  const hazard = mat(0xd9b23c, 0.6);
  // gate leaves, headers and boom stripes are reflective: they catch the lamps at night
  const reflective = (color: number) => glowsAtNight(new THREE.MeshStandardMaterial({ color: eraGrade(color), emissive: color, roughness: 0.6, flatShading: true }),
    'emissiveIntensity', 0, 0.45);
  const hazardLit = reflective(0xd9b23c);
  const lampGlass = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xfff0c8, emissive: PALETTE.sodium, flatShading: true }), 'emissiveIntensity', 0.3, 4);
  const windowGlow = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0x31424c, emissive: 0xffc878, roughness: 0.2, flatShading: true }), 'emissiveIntensity', 0.02, 0.45);
  const poolMat = glowsAtNight(new THREE.MeshBasicMaterial({ map: radialTexture(), color: PALETTE.sodium, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }), 'opacity', 0, 0.36);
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
      const paint = litMat(body.color, 0.5, 0.35);
      const lights = () => {
        for (const s of [-1, 1]) for (const t of [-1, 1]) {
          const light = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.32), s > 0 ? lampGlass : mat(0xb02a22, 0.4));
          light.position.set(s * (len / 2 + 0.01), 0.66, t * (wid / 2 - 0.3));
          car.add(light);
        }
      };
      if (hasArt('lm_yard_car_paint')) {
        for (const { geometry } of artParts('lm_yard_car_paint')) car.add(new THREE.Mesh(geometry, paint));
        // an instanced copy each, as the city's batcher would lose the trim's baked colours
        for (const part of artModel('lm_yard_car_trim').children as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) {
          const trim = new THREE.InstancedMesh(part.geometry, part.material, 1);
          trim.setMatrixAt(0, new THREE.Matrix4());
          car.add(trim);
        }
        lights();
        car.traverse((o) => { o.castShadow = o.receiveShadow = true; });
        root.add(car);
        continue;
      }
      const shell = new THREE.Mesh(new THREE.BoxGeometry(len, 0.55, wid), paint);
      shell.position.y = 0.55;
      const hood = new THREE.Mesh(new THREE.BoxGeometry(len * 0.98, 0.06, wid * 0.96), mat(body.color, 0.4, 0.4));
      hood.position.y = 0.85;
      car.add(shell, hood);
      lights();
      for (const s of [-1, 1]) {
        const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, wid * 0.94), mat(0x2b2d30, 0.6, 0.5));
        bumper.position.set(s * (len / 2 + 0.03), 0.38, 0);
        car.add(bumper);
        for (const t of [-1, 1]) {
          const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 10), tyre);
          wheel.rotation.x = Math.PI / 2;
          wheel.position.set(s * (len / 2 - 0.8), 0.34, t * (wid / 2 - 0.08));
          car.add(wheel);
        }
      }
      car.traverse((o) => { o.castShadow = true; });
      root.add(car);
    }
    for (const cabin of hasArt('lm_yard_car_paint') ? [] : areaProps.filter((p) => p.id.endsWith('_cabin'))) {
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
        const band = add(new THREE.BoxGeometry(len * 0.8, 0.1, 0.02), hazardLit, 0, 0, 0);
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
              new THREE.Vector3(bagL * 0.62, ch * 0.66, wid * 0.36),
            );
            sandbagMatrices.push(m);
          }
        }
      }
    }

    /* ---------------- each unit's colour on its own stretch of roof, so the roof reads as the units' ---------------- */
    for (let i = 0; i < f.n; i++) {
      const accentColor = area.accents[i % area.accents.length];
      // the cap glows at night like the units' own neon trim below it
      const accent = glowsAtNight(new THREE.MeshStandardMaterial({ color: eraGrade(accentColor), emissive: accentColor, roughness: 0.6, flatShading: true }),
        'emissiveIntensity', 0.05, 1.6);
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

    /* ---------------- detail on the rest of the cover: slats, ribs, lids, wheels and reflector strips ---------------- */
    const along = (p: PropDef, t: number, side: number, out = 0.02) => {
      const { len, wid, rotY } = axes(p);
      const o = new THREE.Vector3(t * len, 0, side * (wid / 2 + out)).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
      return { x: p.x + o.x, z: p.z + o.z, rotY, len, wid };
    };
    for (const p of areaProps.filter((q) => /_(container|net_crates|crates|trailer|dumpster|scrap_bin|ice_machine|bait_freezer|vent_stack)$/.test(q.id))) {
      if (hasArt('st_bench') && !/_(trailer|vent_stack)$/.test(p.id)) continue; // the street models bring their own detail
      const kind = p.id.slice(prefix.length);
      const dark = litMat(new THREE.Color(p.color).multiplyScalar(0.6).getHex(), 0.85);
      for (const side of [-1, 1]) {
        if (kind === 'container') {
          // corrugated ribs down both long sides
          for (let k = -6; k <= 6; k++) {
            const a = along(p, k / 14, side);
            add(new THREE.BoxGeometry(0.1, p.height - 0.2, 0.06), dark, a.x, p.baseY + p.height / 2, a.z, a.rotY);
          }
        } else if (kind === 'net_crates' || kind === 'crates') {
          // plank slats and corner posts
          for (const h of [0.33, 0.66]) {
            const a = along(p, 0, side);
            add(new THREE.BoxGeometry(a.len, 0.07, 0.05), dark, a.x, p.baseY + p.height * h, a.z, a.rotY);
          }
          for (const t of [-0.5, 0, 0.5]) {
            const a = along(p, t * 0.97, side);
            add(new THREE.BoxGeometry(0.12, p.height, 0.06), dark, a.x, p.baseY + p.height / 2, a.z, a.rotY);
          }
        } else if (kind === 'dumpster' || kind === 'scrap_bin') {
          for (const t of [-0.4, 0.4]) {
            const a = along(p, t, side, -0.25);
            const w = add(new THREE.CylinderGeometry(0.14, 0.14, 0.12, 8), tyre, a.x, p.baseY + 0.14, a.z, a.rotY);
            w.rotation.x = Math.PI / 2;
          }
          const a = along(p, 0, side, 0.06);
          add(new THREE.BoxGeometry(a.len * 0.7, 0.06, 0.06), steel, a.x, p.baseY + p.height * 0.7, a.z, a.rotY);
        } else if (kind === 'trailer') {
          for (const t of [-0.08, 0.08]) {
            const a = along(p, t, side, 0.1);
            const w = add(new THREE.CylinderGeometry(0.36, 0.36, 0.22, 10), tyre, a.x, p.baseY + 0.36, a.z, a.rotY);
            w.rotation.x = Math.PI / 2;
          }
        } else {
          // fridges and vents: a dark panel on each face
          const a = along(p, 0, side);
          add(new THREE.BoxGeometry(a.len * 0.7, p.height * 0.5, 0.04), dark, a.x, p.baseY + p.height * 0.55, a.z, a.rotY);
        }
        // a reflector strip on each long face, so the cover reads in the lamps at night
        if (kind !== 'vent_stack') {
          const r = along(p, 0, side, 0.05);
          add(new THREE.BoxGeometry(r.len * 0.6, 0.08, 0.03), hazardLit, r.x, p.baseY + Math.min(p.height - 0.2, 0.75), r.z, r.rotY);
        }
      }
      if (kind === 'dumpster' || kind === 'scrap_bin') {
        add(new THREE.BoxGeometry(p.width + 0.12, 0.1, p.depth + 0.12), dark, p.x, p.baseY + p.height + 0.05, p.z);
      }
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

    /* ---------------- the vehicle gate's leaf: a barred steel gate, slid back along the fence ---------------- */
    const leafProp = P('gate_leaf');
    if (leafProp) {
      const { len, rotY } = axes(leafProp);
      const g = new THREE.Group();
      g.position.set(leafProp.x, leafProp.baseY, leafProp.z);
      g.rotation.y = rotY;
      for (const y of [0.12, leafProp.height - 0.06]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.12, 0.1), hazardLit);
        rail.position.y = y;
        g.add(rail);
      }
      const bars = Math.round(len / 0.32);
      for (let k = 0; k <= bars; k++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(k % 8 === 0 ? 0.12 : 0.05, leafProp.height - 0.1, 0.05), hazardLit);
        bar.position.set(-len / 2 + (len * k) / bars, leafProp.height / 2, 0);
        g.add(bar);
      }
      const brace = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(len / 2, leafProp.height - 0.3), 0.08, 0.06), hazardLit);
      brace.position.set(-len / 4, leafProp.height / 2, 0);
      brace.rotation.z = Math.atan2(leafProp.height - 0.3, len / 2);
      g.add(brace);
      root.add(g);
    }

    /* ---------------- the gate stands in the yard lamps' light ---------------- */
    const gateSpot = f.at(f.gateU, 5);
    pool(gateSpot.x, f.G, gateSpot.z, 16);
    // a soft fill over the middle of the yard, so the units' doors and the cover between them never sink to black
    for (const k of [0.25, 0.5, 0.75]) {
      const fill = f.at(-f.hw + 2 * f.hw * k, f.Y * 0.55);
      pool(fill.x, f.G, fill.z, f.hw * 1.1);
    }
    // and the way in from the road is lit too, so the gate reads from the street at night
    const gateOut = f.at(f.gateU, -4);
    pool(gateOut.x, 0, gateOut.z, 16);

    /* ---------------- lamps in the compound: pools of light under them at night ---------------- */
    for (const lamp of areaProps.filter((p) => p.kind === 'lamp')) {
      pool(lamp.x, lamp.baseY, lamp.z, lamp.id.includes('yard_lamp') ? 18 : 11);
    }
    // the yard cover and the overwatch nests stand in their own light, so they read at night
    for (const c of areaProps.filter((p) => /_(body|container|tyres|net_crates|crates|dumpster|trailer)$/.test(p.id) && p.baseY === f.G)) pool(c.x, c.baseY, c.z, 9);
    for (const u of [f.laneU - 2, f.u0 + 3]) {
      const nest = f.at(u, f.roofV + 0.9);
      pool(nest.x, f.H, nest.z, 8);
    }

    /* ---------------- the side gate: a header over its posts and a mesh leaf swung open inside ---------------- */
    const sg = f.sideGate;
    const hinge = f.at(-f.hw, sg.v0 - 0.25);
    const head = f.at(-f.hw, (sg.v0 + sg.v1) / 2);
    const vAlongX = Math.abs(f.nx) > 0.5;
    add(new THREE.BoxGeometry(vAlongX ? sg.v1 - sg.v0 + 0.9 : 0.16, 0.16, vAlongX ? 0.16 : sg.v1 - sg.v0 + 0.9), hazardLit, head.x, f.G + 2.48, head.z);
    const leafEnd = f.at(-f.hw + 1.7, sg.v0 - 0.25);
    const leaf = new THREE.Group();
    leaf.position.set((hinge.x + leafEnd.x) / 2, f.G, (hinge.z + leafEnd.z) / 2);
    leaf.rotation.y = Math.atan2(leafEnd.z - hinge.z, -(leafEnd.x - hinge.x));
    for (const y of [0.15, 2]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.07, 0.07), hazardLit);
      rail.position.y = y;
      leaf.add(rail);
    }
    for (let k = 0; k <= 5; k++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.85, 0.05), hazardLit);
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
        add(new THREE.BoxGeometry(0.32, 2.6, 0.32), hazardLit, p.x, 1.3, p.z);
      }
      const top = f.at(-f.hw - 1.6, footV);
      add(new THREE.BoxGeometry(vAlongX ? 0.18 : 3.02, 0.18, vAlongX ? 3.02 : 0.18), hazardLit, top.x, 2.6, top.z);
      add(new THREE.BoxGeometry(0.5, 0.16, 0.3), lampGlass, top.x, 2.79, top.z);
      pool(top.x, 0, top.z, 9);
      // short fence panels either side, so the frame is a gate in a fence, not a frame on its own
      const fenceMat = mat(0x8a9396, 0.4, 0.6);
      for (const [ua, ub] of [[-f.hw - 6.5, -f.hw - 3.15], [-f.hw - 0.05, -f.hw + 0.6]] as const) {
        const c = f.at((ua + ub) / 2, footV);
        const L = ub - ua;
        for (const y of [0.2, 1.2, 2.2]) add(new THREE.BoxGeometry(vAlongX ? 0.07 : L, 0.07, vAlongX ? L : 0.07), fenceMat, c.x, y, c.z);
        for (let k = 0; k <= Math.round(L / 1.1); k++) {
          const q = f.at(ua + (L * k) / Math.round(L / 1.1), footV);
          add(new THREE.BoxGeometry(0.08, 2.3, 0.08), fenceMat, q.x, 1.15, q.z);
        }
      }
      const footLeaf = new THREE.Group();
      const lh = f.at(-f.hw - 3, footV - 0.8);
      footLeaf.position.set(lh.x, 0, lh.z);
      footLeaf.rotation.y = Math.atan2(-f.nx, -f.nz) + Math.PI / 2;
      for (const y of [0.15, 2]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.07, 0.07), hazardLit);
        rail.position.y = y;
        footLeaf.add(rail);
      }
      for (let k = 0; k <= 5; k++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.85, 0.05), hazardLit);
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
      // on the far side of the ramp from the compound's sign, so the arm never crosses it
      const foot = f.at(f.gateU - 3.9, -f.RAMP - 0.6);
      add(new THREE.BoxGeometry(0.45, 1.1, 0.45), mat(0xd9d6cc, 0.7), foot.x, 0.55, foot.z);
      pool(foot.x, 0, foot.z, 12);
      const arm = new THREE.Group();
      arm.position.set(foot.x, 1.0, foot.z);
      arm.rotation.order = 'YXZ';
      arm.rotation.set(0, Math.atan2(f.rz, -f.rx) - Math.PI / 2, 1.2);
      for (let k = 0; k < 6; k++) {
        const seg = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.12, 0.12), k % 2 ? reflective(0xc0392b) : reflective(0xf2efe6));
        seg.position.x = 0.45 + k * 0.85;
        arm.add(seg);
      }
      root.add(arm);
    }
  }

  if (sandbagMatrices.length) {
    const bags = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 5), litMat(0xb8a47a, 0.95), sandbagMatrices.length);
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
