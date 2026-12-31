import * as THREE from 'three';
import { paintedOn } from './surfaceHints';
import { HIDEOUT_AREAS, atHideoutRamp, hideoutAreaFrame } from '../data/hideoutAreas';
import type { CityConfig, PropDef } from '../data/types';
import { artParts, hasArt, type ArtPlacement } from './artModels';
import { PALETTE, eraGrade, glowsAtNight, radialTexture } from './atmosphere';
import { setSiteLamps } from './lampLight';
import { nearOnly } from './nearDetail';
import { createRoadRig } from './roadVehicles';
import { mergeStreetArt, shade, StreetArt, streetMaterial, streetPlace } from './streetArt';

/**
 * Shaped dressing for the upgrade hideout compounds (#197). The map data keeps simple boxes for collision; these
 * props are drawn here instead: cars and wrecks with wheels and glass, jersey barriers, sandbag nests, a roof AC
 * unit, a guard booth and boom at a raised compound's ramp, a gate leaf at the
 * side gate, each unit's colour carried up onto its own stretch of roof, and pools of light under the lamps.
 */
const DRESSED = /(?<!_boat_\d+)_(body|cabin|barrier(_mid|_w|_m)?_\d+|sandbags_\d+_-?1|roof_unit|tyres|van|pallets|drums|trailer|booth|gate_leaf)$/;

export function isDressedHideoutProp(id: string): boolean {
  return DRESSED.test(id) && HIDEOUT_AREAS.some((area) => id.startsWith(`${area.id}_`));
}

/** Parked cars stop being drawn this far away, like the small street furniture */
const CARS_SEEN_FROM = 170;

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

/** a raised compound's ramp boom: shut across the ramp, open while a vehicle is at its foot or on the ramp */
const BOOM_SHUT = 0;
const BOOM_OPEN = 1.45;
/** how fast the arm swings, in radians a second */
const BOOM_SPEED = 2.6;
interface Boom { arm: THREE.Group; area: (typeof HIDEOUT_AREAS)[number]; angle: number }

export interface HideoutDressing {
  group: THREE.Group;
  /** the moving arms: keep them out of the static batcher */
  booms: THREE.Object3D[];
  /** swing each ramp boom towards open or shut; deterministic in the sim clock */
  updateBooms(vehicles: readonly { pos: { x: number; z: number }; yaw: number }[], simSec: number): void;
}

export function dressHideoutAreas(city: CityConfig): HideoutDressing {
  const root = new THREE.Group();
  const booms: Boom[] = [];
  const wallFloods: { x: number; z: number }[] = [];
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
  // the security floods throw a whiter, brighter pool than the sodium lamps, so the corners they light read as lit (#229)
  const floodPoolMat = glowsAtNight(new THREE.MeshBasicMaterial({ map: radialTexture(), color: 0xffe2b8, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }), 'opacity', 0, 0.44);
  const floodGlass = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xfffaf0, emissive: 0xfff1dc, flatShading: true }), 'emissiveIntensity', 0.3, 4.5);
  const pool = (x: number, y: number, z: number, size: number, m0: THREE.Material = poolMat) => {
    const m = add(new THREE.PlaneGeometry(size, size), m0, x, y + 0.08, z);
    m.rotation.x = -Math.PI / 2;
    m.castShadow = m.receiveShadow = false;
    m.renderOrder = 2;
  };
  /** a prop's box as a long axis and a short one: rotY turns local +x onto the long side */
  const axes = (p: PropDef) => (p.width >= p.depth ? { len: p.width, wid: p.depth, rotY: 0 } : { len: p.depth, wid: p.width, rotY: Math.PI / 2 });
  // burlap, not putty: a darker, smooth-shaded bag in three worn tones, with only a faint warm lift at night, so the
  // nests keep their shape under the lamps instead of going pale and flat (#229)
  const sandbagGeo = new THREE.SphereGeometry(1, 12, 8);
  const sandbagMat = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x2a1e10, roughness: 1, metalness: 0 }),
    'emissiveIntensity', 0, 0.6);
  const sandbagTones = [0x8a7450, 0x76633f, 0x9a8258].map((c) => new THREE.Color(eraGrade(c)));

  /** the yards' library models; the ones people steer by at night (gates, barriers, booms) go in `lit` and catch more light */
  const art = hasArt('st_booth');
  const placed: ArtPlacement[] = [];
  const lit: ArtPlacement[] = [];
  const footFences = new StreetArt();
  for (const area of HIDEOUT_AREAS) {
    const areaSandbags: THREE.Matrix4[] = [];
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
      if (hasArt('st_booth')) {
        // the same sedan people drive, parked; its nose is modelled towards +z, the yard's cars point along +x
        const rig = createRoadRig({ archetype: 'sedan', color: body.color, accentColor: 0xb9b4a8, hasRamBumper: false });
        rig.chassisMat.emissive.copy(rig.chassisMat.color);
        glowsAtNight(rig.chassisMat, 'emissiveIntensity', 0, 0.34);
        rig.root.position.set(body.x, body.baseY, body.z);
        rig.root.rotation.y = rotY + Math.PI / 2;
        root.add(nearOnly(new THREE.Group().add(rig.root), CARS_SEEN_FROM));
        continue;
      }
      const paint = litMat(body.color, 0.5, 0.35);
      const lights = () => {
        for (const s of [-1, 1]) for (const t of [-1, 1]) {
          const light = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.32), s > 0 ? lampGlass : mat(0xb02a22, 0.4));
          light.position.set(s * (len / 2 + 0.01), 0.66, t * (wid / 2 - 0.3));
          car.add(light);
        }
      };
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
    for (const cabin of hasArt('st_booth') ? [] : areaProps.filter((p) => p.id.endsWith('_cabin'))) {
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
    for (const b of areaProps.filter((p) => /_barrier(_mid|_w|_m)?_\d+$/.test(p.id))) {
      const { len, wid, rotY } = axes(b);
      if (art) {
        lit.push(streetPlace('st_barrier', b.x, b.baseY, b.z, rotY, len / 1.9, b.height / 0.9, wid / 0.6));
        continue;
      }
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
      if (art) {
        placed.push(streetPlace('st_sandbags', s.x, s.baseY, s.z, rotY, len / 1.8, s.height / 0.95, wid / 0.7));
        continue;
      }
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
            areaSandbags.push(m);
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
      const plate = add(new THREE.PlaneGeometry(5, 5), paintedOn(new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 })),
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
      if (hasArt('st_bench')) continue; // the street models bring their own detail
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
        if (kind !== 'vent_stack' && kind !== 'trailer') {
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
    if (ac && hasArt('ex_hvac')) {
      const { len, wid, rotY } = axes(ac);
      placed.push(streetPlace('ex_hvac', ac.x, ac.baseY, ac.z, rotY, len / 2.66, ac.height / 1.58, wid / 1.76));
    } else if (ac) {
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
    for (const tyres of areaProps.filter((p) => p.id.endsWith('_tyres'))) {
      if (art) {
        placed.push(streetPlace('st_tyres', tyres.x, tyres.baseY, tyres.z, 0, tyres.width / 2, tyres.height / 1.1, tyres.depth / 2));
        continue;
      }
      for (const [dx, dz, count] of [[-0.5, -0.5, 3], [0.5, 0.4, 2], [-0.4, 0.55, 1]] as const) {
        for (let k = 0; k < count; k++) {
          const t = add(new THREE.TorusGeometry(0.4, 0.16, 6, 12), tyre, tyres.x + dx, tyres.baseY + 0.16 + k * 0.33, tyres.z + dz);
          t.rotation.x = Math.PI / 2;
        }
      }
    }

    /* ---------------- vans: a tall box body on wheels, a raked windscreen, a stripe down each side (#229) ---------------- */
    for (const v of areaProps.filter((p) => p.id.endsWith('_van'))) {
      const { len, wid, rotY } = axes(v);
      if (art) {
        placed.push(streetPlace(v.id.endsWith('_wreck_van') ? 'st_van_wreck' : 'st_van', v.x, v.baseY, v.z, rotY, len / 5.2, v.height / 2.3, wid / 2.1,
          { paint: v.color, paint_lo: shade(v.color, 0.62) }));
        continue;
      }
      const g = new THREE.Group();
      g.position.set(v.x, v.baseY, v.z);
      g.rotation.y = rotY;
      const part = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
        const mesh = new THREE.Mesh(geo, m);
        mesh.position.set(x, y, z);
        mesh.castShadow = mesh.receiveShadow = true;
        g.add(mesh);
        return mesh;
      };
      const paint = litMat(v.color, 0.55, 0.3);
      const bodyH = v.height - 0.4;
      part(new THREE.BoxGeometry(len - 0.9, bodyH, wid), paint, -0.45, 0.4 + bodyH / 2, 0);
      // the cab: lower, with a raked windscreen
      part(new THREE.BoxGeometry(0.9, bodyH * 0.55, wid), paint, len / 2 - 0.45, 0.4 + bodyH * 0.275, 0);
      const screen = part(new THREE.BoxGeometry(0.08, bodyH * 0.5, wid * 0.9), glass, len / 2 - 0.62, 0.4 + bodyH * 0.76, 0);
      screen.rotation.z = 0.32;
      part(new THREE.BoxGeometry(0.8, 0.08, wid), paint, len / 2 - 0.85, 0.4 + bodyH, 0);
      for (const t of [-1, 1]) {
        // a two-tone stripe and the cab's side window
        part(new THREE.BoxGeometry(len - 1.0, 0.42, 0.02), litMat(0xd9682a, 0.6), -0.45, 0.4 + bodyH * 0.45, t * (wid / 2 + 0.01));
        part(new THREE.BoxGeometry(len - 1.0, 0.12, 0.02), litMat(0xe8b03a, 0.6), -0.45, 0.4 + bodyH * 0.45 + 0.34, t * (wid / 2 + 0.01));
        part(new THREE.BoxGeometry(0.7, bodyH * 0.32, 0.02), glass, len / 2 - 0.95, 0.4 + bodyH * 0.76, t * (wid / 2 + 0.01));
        part(new THREE.BoxGeometry(len * 0.5, 0.08, 0.03), hazardLit, -0.6, 0.62, t * (wid / 2 + 0.02));
        for (const s of [-1, 1]) {
          const w = part(new THREE.CylinderGeometry(0.38, 0.38, 0.26, 10), tyre, s * (len / 2 - 0.95), 0.38, t * (wid / 2 - 0.1));
          w.rotation.x = Math.PI / 2;
          part(new THREE.BoxGeometry(0.05, 0.16, 0.3), s > 0 ? lampGlass : mat(0xb02a22, 0.4), s * (len / 2 + 0.01), 0.8, t * (wid / 2 - 0.3));
        }
      }
      for (const s of [-1, 1]) part(new THREE.BoxGeometry(0.14, 0.18, wid * 0.96), mat(0x2b2d30, 0.6, 0.5), s * (len / 2 + 0.04), 0.42, 0);
      root.add(g);
    }

    /* ---------------- a boat on its trailer: a frame on two wheels, a white hull with a stripe and a windscreen ---------------- */
    for (const p of areaProps.filter((q) => q.id.endsWith('_trailer'))) {
      const { len, wid, rotY } = axes(p);
      if (art) {
        placed.push(streetPlace('st_boat_trailer', p.x, p.baseY, p.z, rotY, len / 6.4, p.height / 1.2, wid / 2.4, { paint_trim: 0x2f5f8a }));
        continue;
      }
      const g = new THREE.Group();
      g.position.set(p.x, p.baseY, p.z);
      g.rotation.y = rotY;
      for (const t of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(len * 0.92, 0.12, 0.12), steel);
        rail.position.set(-len * 0.04, 0.42, t * wid * 0.3);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(len * 0.4, 0.06, 0.02), hazardLit);
        strip.position.set(-len * 0.2, 0.42, t * (wid * 0.3 + 0.07));
        g.add(rail, strip);
      }
      const tongue = new THREE.Mesh(new THREE.BoxGeometry(len * 0.2, 0.1, 0.1), steel);
      tongue.position.set(len * 0.42, 0.42, 0);
      g.add(tongue);
      // the hull, seen from above: square at the stern, a pointed bow toward the tongue
      const L = len * 0.82;
      const W = wid * 0.92;
      const outline = new THREE.Shape([[-L / 2, -W / 2], [L * 0.2, -W / 2], [L / 2, 0], [L * 0.2, W / 2], [-L / 2, W / 2]].map(([a, b]) => new THREE.Vector2(a, b)));
      const hullH = p.height - 0.5;
      const hullGeo = new THREE.ExtrudeGeometry(outline, { depth: hullH, bevelEnabled: false });
      hullGeo.rotateX(-Math.PI / 2);
      const hull = new THREE.Mesh(hullGeo, litMat(0xe8e4da, 0.5, 0.1));
      hull.position.set(-len * 0.06, 0.5, 0);
      const stripeGeo = new THREE.ExtrudeGeometry(outline, { depth: 0.12, bevelEnabled: false });
      stripeGeo.rotateX(-Math.PI / 2);
      stripeGeo.scale(1.01, 1, 1.02);
      const stripe = new THREE.Mesh(stripeGeo, litMat(0x2f5f8a, 0.5, 0.1));
      stripe.position.set(-len * 0.06, 0.5 + hullH * 0.62, 0);
      const screen = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.4, W * 0.7), glass);
      screen.position.set(-len * 0.06 + L * 0.02, 0.5 + hullH + 0.18, 0);
      screen.rotation.z = 0.5;
      g.add(hull, stripe, screen);
      g.traverse((o) => { o.castShadow = o.receiveShadow = true; });
      root.add(g);
    }

    /* ---------------- pallet stacks: slatted pallets under shrink-wrapped cartons, with a strap ---------------- */
    for (const p of areaProps.filter((q) => q.id.endsWith('_pallets'))) {
      const { len, wid, rotY } = axes(p);
      if (art) {
        // a tall stack is one loaded pallet on another; together they are 1.57 m
        const tall = p.height > 1.3;
        const k = p.height / (tall ? 1.57 : 0.97);
        if (tall) placed.push(streetPlace('st_pallet_low', p.x, p.baseY, p.z, rotY, len / 1.2, k, wid));
        placed.push(streetPlace('st_pallet_high', p.x, p.baseY + (tall ? 0.6 * k : 0), p.z, rotY, len / 1.2, k, wid));
        continue;
      }
      const wood = litMat(0x8a6a42, 0.9);
      const load = litMat(0xb08a5a, 0.85);
      const palletH = 0.14;
      const layers = p.height > 1.3 ? 2 : 1;
      const loadH = (p.height - palletH * layers) / layers;
      for (let k = 0; k < layers; k++) {
        const y0 = p.baseY + k * (palletH + loadH);
        for (const t of [-0.4, 0, 0.4]) {
          const o = new THREE.Vector3(0, 0, t * wid).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
          add(new THREE.BoxGeometry(len, palletH * 0.6, 0.14), wood, p.x + o.x, y0 + palletH * 0.3, p.z + o.z, rotY);
        }
        add(new THREE.BoxGeometry(len, 0.04, wid), wood, p.x, y0 + palletH - 0.02, p.z, rotY);
        add(new THREE.BoxGeometry(len * 0.94, loadH - 0.02, wid * 0.94), load, p.x, y0 + palletH + loadH / 2, p.z, rotY);
        add(new THREE.BoxGeometry(0.06, loadH + 0.01, wid * 0.96), hazardLit, p.x, y0 + palletH + loadH / 2, p.z, rotY);
      }
    }

    /* ---------------- oil drums: four 55-gallon drums with rims and a hazard band ---------------- */
    for (const p of areaProps.filter((q) => q.id.endsWith('_drums'))) {
      if (art) {
        placed.push(streetPlace('st_drum_four', p.x, p.baseY, p.z, 0, p.width / 1.6, p.height, p.depth / 1.6, { metal_drum: p.color, metal_drum_lo: shade(p.color, 0.66) }));
        continue;
      }
      const paint = litMat(p.color, 0.6, 0.35);
      const rim = mat(new THREE.Color(p.color).multiplyScalar(0.55).getHex(), 0.5, 0.5);
      const r = Math.min(p.width, p.depth) / 4 - 0.03;
      const h = p.height - 0.05;
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b], k) => {
        const x = p.x + a * (p.width / 4);
        const z = p.z + b * (p.depth / 4);
        // one drum stands a little lower, tipped back on its rim, so the cluster isn't a block
        const dh = k === 3 ? -0.06 : 0;
        add(new THREE.CylinderGeometry(r, r, h + dh, 12), paint, x, p.baseY + (h + dh) / 2, z);
        for (const y of [0.33, 0.66]) add(new THREE.CylinderGeometry(r + 0.02, r + 0.02, 0.04, 12), rim, x, p.baseY + (h + dh) * y, z);
        add(new THREE.CylinderGeometry(r + 0.015, r + 0.015, 0.08, 12), k % 2 ? hazardLit : rim, x, p.baseY + h + dh - 0.06, z);
        add(new THREE.CylinderGeometry(r * 0.2, r * 0.2, 0.04, 6), rim, x + r * 0.5, p.baseY + h + dh + 0.01, z);
      });
    }

    /* ---------------- the vehicle gate's leaf: a barred steel gate, slid back along the fence ---------------- */
    const leafProp = P('gate_leaf');
    if (leafProp && art) {
      const { len, rotY } = axes(leafProp);
      lit.push(streetPlace('st_gate_leaf', leafProp.x, leafProp.baseY, leafProp.z, rotY, len / 8, leafProp.height / 2.1, 1));
    } else if (leafProp) {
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
    for (const c of areaProps.filter((p) => /_(body|container|tyres|net_crates|crates|dumpster|trailer|van|pallets|drums)$/.test(p.id) && p.baseY === f.G)) pool(c.x, c.baseY, c.z, 9);
    for (const u of [f.laneU - 2, f.u0 + 3]) {
      const nest = f.at(u, f.roofV + 0.9);
      pool(nest.x, f.H, nest.z, 8);
    }

    /* ---------------- security floods (#229): on the fence lines and between the units' doors, so no corner sinks to black ---------------- */
    /** a flood on a mount, aimed along `dir` and down; `post` stands it on a pole from the ground (a fence post) */
    const flood = (x: number, z: number, y: number, dir: [number, number], post: number | null, poolAt: { x: number; z: number }, poolSize: number) => {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      g.rotation.y = Math.atan2(dir[0], dir[1]);
      if (art) {
        placed.push(streetPlace('st_flood', x, y, z, g.rotation.y));
        if (post !== null) placed.push(streetPlace('st_flood_pole', x, y, z, g.rotation.y, 1, (y - post) / 2.7, 1));
      } else if (post !== null) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, y - post, 6), steel);
        pole.position.y = -(y - post) / 2;
        g.add(pole);
      }
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.7), steel);
      arm.position.set(0, 0, 0.35);
      const head = new THREE.Group();
      head.position.set(0, -0.05, 0.75);
      head.rotation.x = 0.6;
      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 0.28), mat(0x2f3438, 0.5, 0.5));
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.32, 0.04), floodGlass);
      lens.position.z = 0.15;
      if (art) head.add(lens);
      else head.add(housing, lens);
      if (!art) g.add(arm);
      g.add(head);
      g.traverse((o) => { o.castShadow = true; });
      root.add(g);
      pool(poolAt.x, f.G, poolAt.z, poolSize, floodPoolMat);
    };
    const leaf0 = f.gateU + f.gate / 2 - 1.4;
    // along the road fence, clear of the gate, its sliding leaf and the corner lamps; mounted just over the fence top (2.7 m)
    // so from across the road a head always sits below a neighbour's sign, never in front of it
    const roadFloods = [-0.8 * f.hw, -0.35 * f.hw, 0.35 * f.hw, 0.8 * f.hw]
      .filter((u) => Math.abs(u - f.gateU) > f.gate / 2 + 1.5 && !(u > leaf0 && u < leaf0 + f.gate + 3));
    for (const u of roadFloods) {
      const m = f.at(u, 0.05);
      flood(m.x, m.z, f.G + 2.7, [-f.nx, -f.nz], f.G, f.at(u, 5), 20);
    }
    for (const side of [-1, 1]) {
      // low and near the road end of the side fence, so from across the road its head stays under a neighbour's sign
      const m = f.at(side * f.hw, f.Y * 0.25);
      flood(m.x, m.z, f.G + 2.7, [-side * f.rx, -side * f.rz], f.G, f.at(side * (f.hw - 5.5), f.Y * 0.35), 21);
    }
    for (let i = 1; i < f.n; i++) {
      const u = f.u0 + f.W * i;
      const m = f.at(u, f.Y - 0.05);
      // its pool sits right under the lamp, against the wall, so the glow never shows without its fixture in view
      flood(m.x, m.z, f.G + area.unitH - 1.5, [f.nx, f.nz], null, f.at(u, f.Y - 2.5), 9);
      wallFloods.push(f.at(u, f.Y - 1));
    }

    /* ---------------- a raised compound's middle: a lit residents' sign over the mid-yard barriers ---------------- */
    const mid = areaProps.filter((p) => /_barrier_mid_\d+$/.test(p.id));
    const signTex = residentsTexture(area.name.toUpperCase());
    if (mid.length >= 2 && signTex) {
      const [a, b] = [mid[0], mid[mid.length - 1]];
      const top = a.baseY + a.height;
      for (const p of [a, b]) add(new THREE.BoxGeometry(0.12, 1.7, 0.12), steel, p.x, top + 0.85, p.z);
      const cx = (a.x + b.x) / 2;
      const cz = (a.z + b.z) / 2;
      const alongX = Math.abs(a.x - b.x) > Math.abs(a.z - b.z);
      const L = Math.hypot(a.x - b.x, a.z - b.z) + 0.6;
      const face = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xf2ead8, emissive: 0xffffff, emissiveMap: signTex, map: signTex, roughness: 0.5 }),
        'emissiveIntensity', 0.12, 0.55);
      add(new THREE.BoxGeometry(alongX ? L : 0.22, 0.85, alongX ? 0.22 : L), face, cx, top + 1.45, cz);
      add(new THREE.BoxGeometry(alongX ? L + 0.1 : 0.3, 0.08, alongX ? 0.3 : L + 0.1), steel, cx, top + 1.92, cz);
      pool(cx, f.G, cz, 18);
    }

    /* ---------------- the side gate: a header over its posts and a mesh leaf swung open inside ---------------- */
    const sg = f.sideGate;
    const hinge = f.at(-f.hw, sg.v0 - 0.25);
    const head = f.at(-f.hw, (sg.v0 + sg.v1) / 2);
    const vAlongX = Math.abs(f.nx) > 0.5;
    if (art) lit.push(streetPlace('st_gate_header', head.x, f.G + 2.48, head.z, vAlongX ? 0 : Math.PI / 2, sg.v1 - sg.v0 + 0.9, 1, 1));
    else add(new THREE.BoxGeometry(vAlongX ? sg.v1 - sg.v0 + 0.9 : 0.16, 0.16, vAlongX ? 0.16 : sg.v1 - sg.v0 + 0.9), hazardLit, head.x, f.G + 2.48, head.z);
    const leafEnd = f.at(-f.hw + 1.7, sg.v0 - 0.25);
    const leaf = new THREE.Group();
    leaf.position.set((hinge.x + leafEnd.x) / 2, f.G, (hinge.z + leafEnd.z) / 2);
    leaf.rotation.y = Math.atan2(leafEnd.z - hinge.z, -(leafEnd.x - hinge.x));
    if (art) lit.push(streetPlace('st_side_leaf', leaf.position.x, leaf.position.y, leaf.position.z, leaf.rotation.y));
    else for (const y of [0.15, 2]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.07, 0.07), hazardLit);
      rail.position.y = y;
      leaf.add(rail);
    }
    if (!art) for (let k = 0; k <= 5; k++) {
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
        if (art) lit.push(streetPlace('st_gatepost', p.x, 0, p.z, 0, 0.32 / 0.5, 2.6 / 2.4, 0.32 / 0.5));
        else add(new THREE.BoxGeometry(0.32, 2.6, 0.32), hazardLit, p.x, 1.3, p.z);
      }
      const top = f.at(-f.hw - 1.6, footV);
      if (art) lit.push(streetPlace('st_gate_header', top.x, 2.6, top.z, vAlongX ? Math.PI / 2 : 0, 3.02, 1.1, 1.1));
      else add(new THREE.BoxGeometry(vAlongX ? 0.18 : 3.02, 0.18, vAlongX ? 3.02 : 0.18), hazardLit, top.x, 2.6, top.z);
      add(new THREE.BoxGeometry(0.5, 0.16, 0.3), lampGlass, top.x, 2.79, top.z);
      pool(top.x, 0, top.z, 9);
      // short fence panels either side, so the frame is a gate in a fence, not a frame on its own
      const fenceMat = mat(0x8a9396, 0.4, 0.6);
      for (const [ua, ub] of [[-f.hw - 6.5, -f.hw - 3.15], [-f.hw - 0.05, -f.hw + 0.6]] as const) {
        const c = f.at((ua + ub) / 2, footV);
        const L = ub - ua;
        if (footFences.prop({ id: `${prefix}foot_fence`, kind: 'railing', x: c.x, z: c.z, baseY: 0, width: vAlongX ? 0.1 : L, depth: vAlongX ? L : 0.1, height: 2.4, yaw: 0, solid: false, color: 0x8a9396 })) continue;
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
      if (art) lit.push(streetPlace('st_side_leaf', lh.x, 0, lh.z, footLeaf.rotation.y));
      else for (const y of [0.15, 2]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.07, 0.07), hazardLit);
        rail.position.y = y;
        footLeaf.add(rail);
      }
      if (!art) for (let k = 0; k <= 5; k++) {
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
      if (art) placed.push(streetPlace('st_booth', booth.x, booth.baseY, booth.z, 0, booth.width / 2.2, booth.height / 2.7, booth.depth / 2.2,
        { paint: booth.color, paint_hi: shade(booth.color, 1.12), paint_lo: shade(booth.color, 0.55) }));
      else add(new THREE.BoxGeometry(booth.width, 1.0, booth.depth), wall, booth.x, booth.baseY + 0.5, booth.z);
      add(new THREE.BoxGeometry(booth.width - 0.05, 1.1, booth.depth - 0.05), windowGlow, booth.x, booth.baseY + 1.55, booth.z);
      if (!art) for (const s of [-1, 1]) for (const t of [-1, 1]) {
        add(new THREE.BoxGeometry(0.12, 1.1, 0.12), wall, booth.x + s * (booth.width / 2 - 0.06), booth.baseY + 1.55, booth.z + t * (booth.depth / 2 - 0.06));
      }
      if (!art) {
        add(new THREE.BoxGeometry(booth.width + 0.6, 0.18, booth.depth + 0.6), mat(0x3e4246, 0.7), booth.x, booth.baseY + 2.2, booth.z);
        add(new THREE.BoxGeometry(booth.width + 0.62, 0.1, booth.depth + 0.62), hazard, booth.x, booth.baseY + 2.08, booth.z);
        add(new THREE.BoxGeometry(booth.width * 0.7, 0.4, booth.depth * 0.7), mat(0x3e4246, 0.7), booth.x, booth.baseY + 2.49, booth.z);
      }
      pool(booth.x, booth.baseY, booth.z, 10);
      // the boom at the foot of the ramp, on the far side of the ramp from the compound's sign: it lies shut across
      // the ramp, and swings up while a vehicle is at the foot or on the ramp (#229)
      const foot = f.at(f.gateU - 3.9, -f.RAMP - 0.6);
      if (art) lit.push(streetPlace('st_boom_post', foot.x, 0, foot.z, Math.atan2(-f.rz, f.rx)));
      else {
        add(new THREE.BoxGeometry(0.55, 1.1, 0.55), mat(0xd9d6cc, 0.7), foot.x, 0.55, foot.z);
        add(new THREE.BoxGeometry(0.6, 0.12, 0.6), hazard, foot.x, 0.2, foot.z);
      }
      // a red warning lamp on the post's head, lit by day and glowing at night
      if (!art) add(new THREE.CylinderGeometry(0.13, 0.13, 0.2, 10), mat(0x2b2d30, 0.6, 0.5), foot.x, 1.2, foot.z);
      add(new THREE.SphereGeometry(0.14, 10, 6), glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xff3a2a, emissive: 0xff2a1a, roughness: 0.3 }),
        'emissiveIntensity', 0.6, 3), foot.x, 1.36, foot.z);
      pool(foot.x, 0, foot.z, 14, floodPoolMat);
      const arm = new THREE.Group();
      arm.position.set(foot.x, 1.0, foot.z);
      arm.rotation.order = 'YXZ';
      arm.rotation.set(0, Math.atan2(-f.rz, f.rx), BOOM_SHUT);
      const segs = 8;
      if (art) {
        for (const { geometry, finish } of artParts('st_boom_arm')) {
          const part = new THREE.Mesh(geometry, streetMaterial(finish, 0.6));
          part.castShadow = true;
          arm.add(part);
        }
      } else {
        // a thick arm in bold red and white bands, which catch a little light even by day
        const band = (color: number) => glowsAtNight(new THREE.MeshStandardMaterial({ color: eraGrade(color), emissive: color, roughness: 0.5, flatShading: true }),
          'emissiveIntensity', 0.12, 0.6);
        const [red, white] = [band(0xd42a1e), band(0xf6f3ea)];
        for (let k = 0; k < segs; k++) {
          const seg = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.22, 0.2), k % 2 ? red : white);
          seg.position.x = 0.3 + 0.45 + k * 0.9;
          arm.add(seg);
        }
        // a round STOP disc hung from the middle of the arm
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.05, 16), red);
        disc.rotation.x = Math.PI / 2;
        disc.position.set(0.3 + segs * 0.45, -0.38, 0);
        const discRim = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.04, 16), white);
        discRim.rotation.x = Math.PI / 2;
        discRim.position.set(0.3 + segs * 0.45, -0.38, 0);
        arm.add(disc, discRim);
        // a counterweight behind the pivot
        const weight = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.26, 0.2), new THREE.MeshStandardMaterial({ color: eraGrade(0x3e4246), roughness: 0.6, metalness: 0.4, flatShading: true }));
        weight.position.x = -0.3;
        arm.add(weight);
      }
      root.add(arm);
      // the fork the arm rests in when shut, just past the far side of the ramp
      const rest = f.at(f.gateU - 3.9 + 0.3 + segs * 0.9 - 0.2, -f.RAMP - 0.6);
      if (art) lit.push(streetPlace('st_boom_rest', rest.x, 0, rest.z, arm.rotation.y));
      else add(new THREE.BoxGeometry(0.16, 0.94, 0.16), mat(0xd9d6cc, 0.7), rest.x, 0.47, rest.z);
      if (!art) add(new THREE.BoxGeometry(0.2, 0.06, 0.2), hazard, rest.x, 0.92, rest.z);
      booms.push({ arm, area, angle: BOOM_SHUT });
    }

    if (areaSandbags.length) {
      const bags = new THREE.InstancedMesh(sandbagGeo, sandbagMat, areaSandbags.length);
      areaSandbags.forEach((m, i) => {
        bags.setMatrixAt(i, m);
        bags.setColorAt(i, sandbagTones[(i * 7 + (i >> 2)) % 3]);
      });
      bags.computeBoundingSphere();
      bags.castShadow = bags.receiveShadow = true;
      root.add(bags);
    }
  }

  mergeStreetArt(root, placed);
  mergeStreetArt(root, lit, 0.45);
  setSiteLamps('hideouts', wallFloods);
  footFences.build(root);
  let lastSec: number | null = null;
  return {
    group: root,
    booms: booms.map((b) => b.arm),
    updateBooms(vehicles, simSec) {
      const dt = lastSec === null ? 0 : Math.min(0.1, Math.max(0, simSec - lastSec));
      lastSec = simSec;
      for (const b of booms) {
        const target = vehicles.some((v) => atHideoutRamp(b.area, v.pos.x, v.pos.z, v.yaw)) ? BOOM_OPEN : BOOM_SHUT;
        const step = BOOM_SPEED * dt;
        b.angle += Math.max(-step, Math.min(step, target - b.angle));
        b.arm.rotation.z = b.angle;
      }
    },
  };
}

const residentsTextures = new Map<string, THREE.Texture>();
/** a backlit residents' sign: the compound's name over RESIDENTS ONLY, dark letters on a warm white box */
function residentsTexture(name: string): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  let tex = residentsTextures.get(name);
  if (tex) return tex;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f4ecd8';
  g.fillRect(0, 0, 512, 160);
  g.fillStyle = '#c0392b';
  g.fillRect(0, 0, 512, 22);
  g.fillRect(0, 138, 512, 22);
  g.fillStyle = '#1e2428';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'bold 40px monospace';
  g.fillText(name, 256, 58, 480);
  g.font = 'bold 34px monospace';
  g.fillText('RESIDENTS ONLY', 256, 106, 480);
  tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  residentsTextures.set(name, tex);
  return tex;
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
