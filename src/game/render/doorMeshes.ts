import * as THREE from 'three';
import { CHOP_ID } from '../data/chopShop';
import { JAMB, LEAF_HEIGHT } from '../sim/shopGlass';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { playGameSfx } from '../audio/sfxPlayer';
import type { Vec3 } from '../data/types';
import { SLIDE_PANEL_OFFSETS, SWING_ANGLE, securityLeaves, slidePanels, type DoorDef, type DoorState } from '../sim/doors';
import { eraGrade, glowsAtNight } from './atmosphere';
import { DrawnTogether } from './drawTogether';
import { catchesLamps } from './lampLight';
import { holdStill } from './nearDetail';

/**
 * Draws the working doors (#273) from the simulation's door states: the moving panels, the fixed frame (guide rails or a
 * track, and a button box on either side of the wall) and the lamps, each drawn together with every other door's.
 * Swing doors (#280) are a fixed frame with a pane over the top, and two leaves turning on their hinges.
 * Door space: x along the opening, y up from the floor, z out of the building.
 */
const SLAT = 0.3;
const INDICES_PER_BOX = 36;
/** How far off a door can be heard */
const EARSHOT = 45;
const SWING_EARSHOT = 18;

function box(color: number, w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const c = new THREE.Color(eraGrade(color));
  // edges a few centimetres deep are drawn dark, not lit
  const { normal } = geo.attributes;
  geo.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: normal.count }, (_, i) => {
    const k = Math.abs(normal.getZ(i)) > 0.5 ? 1 : 0.05;
    return [c.r * k, c.g * k, c.b * k];
  }).flat(), 3));
  return geo;
}

/** A box with only its front and back drawn, for trim standing a few centimetres proud: from a distance edges that
 *  thin break up into dashes and glints. Keeps a box's index count, so draw ranges still count in boxes. */
function trim(...args: Parameters<typeof box>): THREE.BufferGeometry {
  const geo = box(...args);
  for (let i = 0; i < 24; i++) geo.index!.setX(i, 0); // BoxGeometry lists its four side faces first
  return geo;
}

/** The curtain of a roll-up door, slats ordered bottom to top so the ones already on the drum can be left undrawn */
function curtain(def: DoorDef): THREE.BufferGeometry {
  const w = def.width + 0.1;
  const n = Math.ceil(def.height / SLAT);
  return mergeGeometries([
    box(0x24282b, w, 0.12, 0.16, 0, 0.06, 0), // the rubber-edged bottom bar and its two handles
    box(0xd9b23c, 0.5, 0.06, 0.22, 0, 0.16, 0),
    ...Array.from({ length: n }, (_, i) => [
      // two painted slats in the unit's colour, and a dark rib along every joint (slats touch, so no light shows through)
      box(i === 3 || i === 4 ? def.accent : i % 2 ? 0xd9d8cf : 0xcccbc2, w, SLAT, 0.07, 0, 0.12 + (i + 0.5) * SLAT, 0),
      trim(0x6d7474, w, 0.05, 0.1, 0, 0.12 + (i + 1) * SLAT, 0),
    ]).flat(),
  ]);
}

/** One corrugated steel hangar panel, with a braced frame and a strip of small windows */
function hangarPanel(def: DoorDef): THREE.BufferGeometry {
  const w = def.width / 4;
  const h = def.height;
  const ribs = Math.round(w / 0.4);
  return mergeGeometries([
    box(0x9aa1a4, w, h - 0.1, 0.08, 0, h / 2 + 0.05, 0),
    ...Array.from({ length: ribs }, (_, i) => trim(0x838b8f, 0.12, h - 0.5, 0.14, (i + 0.5) * (w / ribs) - w / 2, h / 2 + 0.05, 0)),
    ...[0.2, h * 0.5, h - 0.12].map((y) => trim(0x5b6468, w, 0.22, 0.16, 0, y, 0)),
    ...[-1, 1].map((s) => box(0x5b6468, 0.14, h - 0.1, 0.16, s * (w / 2 - 0.07), h / 2 + 0.05, 0)),
    trim(def.accent, w - 0.28, 0.4, 0.155, 0, h * 0.5 + 0.35, 0),
    ...[-1, 0, 1].map((s) => trim(0x2c3a42, w * 0.24, 0.6, 0.165, s * w * 0.3, h * 0.78, 0)),
  ]);
}

/** The outside of the panel's windows: dark by day, lit from inside at night */
function hangarWindows(def: DoorDef): THREE.BufferGeometry {
  const w = def.width / 4;
  return mergeGeometries([-1, 0, 1].map((s) => new THREE.PlaneGeometry(w * 0.24, 0.6).translate(s * w * 0.3, def.height * 0.78, 0.1)));
}

/** One leaf of a keycard door: brushed steel, a wired window and a coloured band; the vault's is thick, ribbed and bolted */
function securityLeaf(def: DoorDef, side: number): THREE.BufferGeometry {
  const w = def.width / 2;
  const h = def.height;
  if (def.cell) {
    return mergeGeometries([
      ...[-0.28, 0, 0.28].map((x) => box(0x5c6670, 0.05, h - 0.06, 0.05, x * (w / 0.7), h / 2, 0)),
      ...[0.12, 1.15, h - 0.1].map((y) => box(0x283038, w - 0.02, 0.1, 0.08, 0, y, 0)),
      box(0x283038, 0.07, h - 0.04, 0.08, -side * (w / 2 - 0.04), h / 2, 0),
      ...(side > 0 ? [box(0xb8a36a, 0.2, 0.26, 0.12, -w / 2 + 0.14, 1.15, 0)] : []),
    ]);
  }
  if (def.vault) {
    return mergeGeometries([
      box(0x8b979c, w, h - 0.02, 0.3, 0, h / 2, 0),
      ...[0.35, 1.05, 1.75, 2.45].map((y) => box(0x5b6569, w - 0.1, 0.22, 0.38, 0, y, 0)),
      box(def.accent, 0.16, h - 0.06, 0.34, -side * (w / 2 - 0.09), h / 2, 0),
      ...[0.7, 1.4, 2.1].flatMap((y) => [-0.32, 0, 0.32].map((x) => box(0x3b4448, 0.09, 0.09, 0.36, x, y, 0))),
    ]);
  }
  return mergeGeometries([
    box(0xa9b3b5, w, h - 0.02, 0.1, 0, h / 2, 0),
    box(0x24343a, w * 0.42, 0.75, 0.12, 0, 1.65, 0),
    box(def.accent, w, 0.14, 0.115, 0, 1.05, 0),
    box(0x2b3134, 0.03, h - 0.04, 0.112, -side * (w / 2 - 0.015), h / 2, 0),
  ]);
}

function frame(def: DoorDef): THREE.BufferGeometry {
  const half = def.width / 2;
  const t = def.wallThickness;
  const parts: THREE.BufferGeometry[] = [];
  if (def.kind === 'rollup') {
    for (const s of [-1, 1]) for (const z of [-0.11, 0.11]) parts.push(box(0x3a4145, 0.14, def.height, 0.07, s * (half - 0.05), def.height / 2, z));
    parts.push(box(0x24282b, def.width, 0.03, 0.4, 0, 0.1, 0)); // the sill it shuts onto
  } else if (def.kind === 'security') {
    const deep = t + 0.08;
    for (const s of [-1, 1]) parts.push(box(0x4b565a, 0.1, def.height, deep, s * (half + 0.04), def.height / 2, 0));
    parts.push(box(0x4b565a, def.width + 0.18, 0.12, deep, 0, def.height, 0), box(0x24282b, def.width, 0.02, deep, 0, 0.08, 0));
  } else {
    const reach = half * 3;
    parts.push(box(0x3a3f44, reach, 0.55, 0.5, 0, def.height + 0.07, 0.24)); // top track, over the panels' heads, and floor guide
    parts.push(box(0x3a3f44, reach, 0.03, 0.4, 0, 0.05, 0.23));
  }
  for (const [z, side] of buttonSpots(def, t)) {
    if (def.kind === 'slide' && side > 0) parts.push(box(0x3a3f44, 0.12, 1.3, 0.12, half + 0.55, 0.65, z - 0.02)); // its post
    parts.push(box(0xd9b23c, 0.3, 0.42, 0.1, half + 0.55, 1.35, z), box(0x1f2124, 0.12, 0.12, 0.06, half + 0.55, 1.26, z + side * 0.06));
  }
  return mergeGeometries(parts);
}

/** The fixed part of a swing door: jambs, a bar over the leaves and one under the lintel, and a threshold */
function swingFrame(def: DoorDef): THREE.BufferGeometry {
  const c = def.home ? 0xe6ddc8 : def.solid ? 0x3a3f44 : 0x8b9296;
  const bar = (y: number, h: number, d: number) => box(c, def.width, h, d, 0, y, 0);
  return mergeGeometries([
    ...[-1, 1].map((s) => box(c, JAMB, def.height, 0.16, s * (def.width - JAMB) / 2, def.height / 2, 0)),
    bar(LEAF_HEIGHT + 0.04, 0.14, 0.16), // laps over the leaves' top edge, so no light shows above them
    bar(def.height - 0.05, 0.1, 0.16), bar(0.07, 0.02, 0.3),
  ]);
}

/** One leaf, from its hinge at x = 0 towards -x: a metal surround, a kick plate (or a solid lower half) and a push bar each side */
function swingLeaf(def: DoorDef): THREE.BufferGeometry {
  const w = def.width / 2 - JAMB - 0.002;
  const c = def.solid ? def.accent : 0xa3abae;
  const post = def.solid ? 0.24 : 0.09;
  const sill = def.solid ? 1.3 : 0.32; // where the glass starts
  const at = (x0: number, x1: number, y0: number, y1: number, color: number, d = 0.06) => box(color, x1 - x0, y1 - y0, d, -(x0 + x1) / 2, (y0 + y1) / 2, 0);
  return mergeGeometries([
    at(0, post, 0.1, LEAF_HEIGHT, c), at(w - post, w, 0.1, LEAF_HEIGHT, c),
    at(post, w - post, 0.1, sill, c), at(post, w - post, LEAF_HEIGHT - post, LEAF_HEIGHT, c),
    at(w - 0.025, w, 0.1, LEAF_HEIGHT, 0x15181a, 0.066), // a dark rubber edge where the leaves meet
    ...(def.home ? [at(0.3, w - 0.3, 0.32, 1.12, 0xe6ddc8, 0.068), at(0.34, w - 0.34, 0.36, 1.08, c, 0.074), ...[-1, 1].map((s) => box(0xc9a45c, 0.07, 0.07, 0.07, 0.13 - w, 1.05, s * 0.065))] : def.solid ? [at(0.12, w - 0.12, 0.14, 0.42, 0xb8a36a, 0.07)] : []),
    ...(def.home ? [] : [-1, 1]).flatMap((s) => [
      box(def.solid ? 0xb8a36a : def.accent, w - 0.3, 0.07, 0.04, -w / 2, 1.08, s * 0.1),
      ...[0.2, w - 0.2].map((x) => box(0x3a3f44, 0.05, 0.05, 0.08, -x, 1.08, s * 0.06)),
    ]),
  ]);
}

/** Panes of clear glass, each with two pale streaks so it reads as glass: [left, right, bottom, top] */
function panes(...rects: [number, number, number, number][]): THREE.BufferGeometry {
  return mergeGeometries(rects.flatMap(([x0, x1, y0, y1]) => {
    const pane = (w: number, x: number, lean: number, z: number, rgba: number[]) => {
      const geo = new THREE.PlaneGeometry(w, y1 - y0);
      const { position } = geo.attributes;
      for (let i = 0; i < 4; i++) position.setX(i, position.getX(i) + Math.sign(position.getY(i)) * lean);
      geo.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: 4 }, () => rgba).flat(), 4));
      return geo.translate(x, (y0 + y1) / 2, z);
    };
    const w = x1 - x0;
    const lean = Math.min(w * 0.12, (y1 - y0) * 0.15);
    const streak = [0.9, 0.96, 1, 0.2];
    return [
      pane(w, (x0 + x1) / 2, 0, 0, [0.42, 0.64, 0.74, 0.17]),
      pane(w * 0.14, x0 + w * 0.34, lean, 0.004, streak), pane(w * 0.05, x0 + w * 0.5, lean, 0.004, streak),
    ];
  }));
}

/** Beside the opening, inside and out: [z in door space, which way it faces]. A hangar's panels slide over the wall,
 *  so its outside button stands on a post in front of them. A security shutter has none (#860). */
function buttonSpots(def: DoorDef, t: number): [number, number][] {
  if (def.shutter) return [];
  return def.kind !== 'slide' ? [[t / 2 + 0.05, 1], [-t / 2 - 0.05, -1]] : [[SLIDE_PANEL_OFFSETS[1] + 0.7, 1], [-t - 0.05, -1]];
}

/** `lampLitWalls` names the buildings whose walls catch the lamps (see exteriorArt.ts): their doors do too */
export function createDoorMeshes(doors: readonly DoorState[], lampLitWalls: ReadonlySet<string> = new Set()): { root: THREE.Group; update: (doors: readonly DoorState[], ear: Vec3, viewer?: Vec3) => void } {
  const root = new THREE.Group();
  const places = new THREE.Group(); // where everything is. Nothing in it is drawn, so three.js needn't look inside
  places.visible = false;
  holdStill(places);
  root.add(places);
  const steel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, flatShading: true });
  const floodlit = catchesLamps(steel.clone(), 0.5); // or a shutter is a black hole in a lit wall
  const lamp = (color: number) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.1 });
  const shut = lamp(0xd8432f);
  const opened = lamp(0x4fc06a);
  const glass = glowsAtNight(new THREE.MeshStandardMaterial({ color: eraGrade(0x2c3a42), emissive: 0xffd9a0, roughness: 0.3 }), 'emissiveIntensity', 0, 0.9);

  const pane = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, roughness: 0.2, metalness: 0 });
  // a shop door's bright metal catches a little light at night, so it still reads from the street
  const shopMetal = glowsAtNight(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, flatShading: true, emissive: 0xc9d2d6 }), 'emissiveIntensity', 0, 0.12);

  // the chop shop's shutter has a lamp strip over it (#668): its own colours come up at night, stripe and all
  const lampLit = glowsAtNight(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, flatShading: true, emissive: 0xffd9a6 }), 'emissiveIntensity', 0, 0.42);
  lampLit.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;');
  };

  const steelFrames: THREE.BufferGeometry[] = [];
  const floodlitFrames: THREE.BufferGeometry[] = [];
  const shopFrames: THREE.BufferGeometry[] = [];
  const frameMtx = new THREE.Matrix4();
  // `part` only holds the place, and one call draws all of them that share a surface
  interface Part { part: THREE.Object3D; geometry: THREE.BufferGeometry; surface: THREE.Material; cast: boolean; drawn?: { by: DrawnTogether; i: number } }
  const parts: Part[] = [];

  const rigs = doors.map(({ def }) => {
    const g = new THREE.Group();
    g.position.set(def.x, def.baseY, def.z);
    g.rotation.y = Math.atan2(def.nx, def.nz);
    frameMtx.makeRotationY(g.rotation.y).setPosition(def.x, def.baseY, def.z);
    places.add(g);
    const own = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, surface: THREE.Material, cast = false): Part => {
      const p: Part = { part: new THREE.Mesh(geometry, surface), geometry, surface, cast };
      parent.add(p.part);
      parts.push(p);
      return p;
    };
    if (def.kind === 'swing') {
      const half = def.width / 2 - JAMB;
      const post = def.solid ? 0.24 : 0.09;
      const metal = def.solid ? steel : shopMetal;
      (def.solid ? steelFrames : shopFrames).push(swingFrame(def).applyMatrix4(frameMtx));
      const transom = own(g, panes([-half, half, LEAF_HEIGHT + 0.11, def.height - 0.1]), pane);
      transom.part.userData = { shopGlass: def.id+'/top', glassPane: true, drawnElsewhere: true };
      const leafGeo = swingLeaf(def);
      const leafGlass = panes([post - half + 0.01, -post, def.solid ? 1.3 : 0.32, LEAF_HEIGHT - post]);
      const leaves = [1, -1].map((s) => {
        const leaf = own(g, leafGeo, metal);
        leaf.part.position.x = s * half;
        const window = own(leaf.part, leafGlass, pane);
        window.part.userData = { shopGlass: def.id+'/'+s, glassPane: true, drawnElsewhere: true };
        return { leaf, window };
      });
      return {
        group: g, lights: null, rolling: null, panels: leaves.map((l) => l.leaf), drawn: NaN, moving: 0,
        glass: [transom, ...leaves.map((l) => l.window)], parts: [transom, ...leaves.flatMap((l) => [l.leaf, l.window])],
      };
    }
    // a vault's own door is drawn with its heist; only its sound is made here
    if (def.drawnBy) return { group: g, lights: null, rolling: null, panels: [], drawn: NaN, moving: 0, glass: [], parts: [] };
    const inLight = lampLitWalls.has(def.buildingId);
    (inLight ? floodlitFrames : steelFrames).push(frame(def).applyMatrix4(frameMtx));
    const bulbs = buttonSpots(def, def.wallThickness).map(([z, side]) =>
      new THREE.BoxGeometry(0.1, 0.1, 0.06).translate(def.width / 2 + 0.55, 1.46, z + side * 0.06));
    const lights = bulbs.length ? [shut, opened].map((lit) => own(g, mergeGeometries(bulbs), lit)) : null;
    if (def.kind === 'security') {
      const panels = [-1, 1].map((s) => own(g, securityLeaf(def, s), steel));
      return { group: g, lights, rolling: null, panels, drawn: NaN, moving: 0, glass: [], parts: panels };
    }
    if (def.kind === 'slide') {
      const panelGeo = hangarPanel(def);
      const windowGeo = hangarWindows(def);
      const panels = Array.from({ length: 4 }, () => own(g, panelGeo, steel, true));
      const windows = panels.map((p) => own(p.part, windowGeo, glass));
      panels[1].part.scale.x = panels[3].part.scale.x = 1.08; // the back pair reach behind the front pair, so no light shows between
      return { group: g, lights, rolling: null, panels, drawn: NaN, moving: 0, glass: [], parts: [...panels, ...windows] };
    }
    // a curtain part of the way up is drawn on its own, as slats go missing from its top; shut, it joins the others
    const geometry = curtain(def);
    const face = def.buildingId === CHOP_ID ? lampLit : inLight ? floodlit : steel;
    const rolling = new THREE.Mesh(geometry, face);
    rolling.receiveShadow = true;
    root.add(rolling);
    return { group: g, lights, rolling, panels: [own(g, geometry, face)], drawn: NaN, moving: 0, glass: [], parts: [] };
  });
  root.updateMatrixWorld(true);
  // the frames never move, but share a draw with the doors in them: apart, three.js looks the surface's shader up twice a frame
  const frames = new Map<THREE.Material, THREE.BufferGeometry>();
  for (const [list, surface] of [[steelFrames, steel], [floodlitFrames, floodlit], [shopFrames, shopMetal]] as const) {
    const merged = list.length ? mergeGeometries([...list], false) : null;
    if (merged) frames.set(surface, merged);
    for (const f of list) f.dispose();
  }
  for (const surface of new Set([...frames.keys(), ...parts.map((p) => p.surface)])) for (const castShadow of [false, true]) {
    const list = parts.filter((p) => p.surface === surface && p.cast === castShadow);
    const frame = castShadow ? undefined : frames.get(surface);
    if (!list.length && !frame) continue;
    const by = new DrawnTogether(root, surface, list.length + (frame ? 1 : 0), [...list.map((p) => p.geometry), ...(frame ? [frame] : [])], { castShadow, receiveShadow: surface !== pane && surface !== glass });
    for (const p of list) p.drawn = { by, i: by.add(p.geometry, p.part.matrixWorld) };
    if (frame) by.add(frame, new THREE.Matrix4());
    frame?.dispose();
  }
  const show = ({ drawn }: Part, on: boolean) => drawn!.by.show(drawn!.i, on);

  const place = (rig: (typeof rigs)[number]) => {
    for (const { part } of rig.panels) part.updateMatrix();
    rig.group.updateMatrixWorld(true);
    for (const { part, drawn } of rig.parts) drawn!.by.move(drawn!.i, part.matrixWorld);
  };

  const update = (states: readonly DoorState[], ear: Vec3, viewer: Vec3 = ear) => {
    states.forEach(({ def, open, moving }, i) => {
      const rig = rigs[i];
      const dist = Math.hypot(ear.x - def.x, ear.y - def.baseY, ear.z - def.z);
      const camDist = Math.hypot(viewer.x - def.x, viewer.y - def.baseY, viewer.z - def.z);
      rig.lights?.forEach((l, lit) => show(l, camDist <= 85 && lit === Number(open > 0)));
      for (const p of rig.glass) show(p, camDist <= 115 && p.part.visible); // hidden once broken
      if (def.kind === 'swing') {
        const near = 1 - dist / SWING_EARSHOT;
        if (near > 0 && moving !== rig.moving) {
          if (moving === 1) playGameSfx(def.solid ? 'swing_door_push' : 'shop_door_push', near);
          else if (moving === 0) playGameSfx('swing_door_shut', near);
        }
        rig.moving = moving;
        if (open === rig.drawn) return;
        rig.drawn = open;
        rig.panels[0].part.rotation.y = open * SWING_ANGLE;
        rig.panels[1].part.rotation.y = Math.PI - open * SWING_ANGLE;
        place(rig);
        return;
      }
      if (moving !== rig.moving && moving !== 0) {
        const near = 1 - dist / EARSHOT;
        if (near > 0) playGameSfx(def.kind === 'slide' || def.kind === 'security' ? 'hangar_door_slide' : moving > 0 ? 'garage_door_open' : 'garage_door_close', near * near);
      }
      rig.moving = moving;
      if (def.kind === 'security') {
        for (const p of rig.panels) show(p, camDist <= 110);
        if (camDist > 110) return;
      }
      if (open === rig.drawn) return;
      rig.drawn = open;
      if (def.kind === 'security' && rig.panels.length) securityLeaves(def, open).forEach((x, k) => { rig.panels[k].part.position.x = x; });
      if (def.kind === 'slide') slidePanels(def, open).forEach((p, k) => rig.panels[k].part.position.set(p.along, 0, p.out));
      const { rolling } = rig;
      if (!rolling) return place(rig);
      const lift = open * def.height;
      show(rig.panels[0], open === 0);
      rolling.visible = open > 0 && open < 1;
      rig.panels[0].part.position.y = lift;
      place(rig);
      rolling.matrix.copy(rig.panels[0].part.matrixWorld);
      rolling.matrixWorldNeedsUpdate = true;
      // slats above the opening are on the drum inside the lintel
      rolling.geometry.setDrawRange(0, INDICES_PER_BOX * (2 + 2 * Math.ceil((def.height - lift) / SLAT)));
    });
  };
  update(doors, { x: Infinity, y: 0, z: 0 });
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    o.matrixAutoUpdate = false;
  });
  return { root, update };
}
