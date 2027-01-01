import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BridgeDef, BuildingDef } from '../data/types';
import { eraGrade, glowsAtNight } from './atmosphere';

const flatMat = (color: number, roughness = 0.72, metalness = 0.12) =>
  new THREE.MeshStandardMaterial({ color: eraGrade(color), roughness, metalness, flatShading: true });

type ShopArchetype = 'donuts' | 'diner' | 'liquor' | 'pawn' | 'bait' | 'records' | 'video' | 'market';

function classifyShop(b: BuildingDef): ShopArchetype {
  const s = `${b.id} ${b.name}`.toLowerCase();
  if (s.includes('donut')) return 'donuts';
  if (s.includes('diner') || s.includes('cafe') || s.includes('lunch')) return 'diner';
  if (s.includes('liquor')) return 'liquor';
  if (s.includes('pawn')) return 'pawn';
  if (s.includes('bait')) return 'bait';
  if (s.includes('record')) return 'records';
  if (s.includes('video')) return 'video';
  return 'market';
}

interface ShopStyle {
  bg: string;
  stripe: string;
  stripe2: string;
  border: string;
  text: string;
  trim: number;
  emissiveDay: number;
  emissiveNight: number;
  font: string;
}

const SHOP_STYLES: Record<ShopArchetype, ShopStyle> = {
  donuts:  { bg: '#3e1e36', stripe: '#f472b6', stripe2: '#fde68a', border: '#f472b6', text: '#fff1f5', trim: 0xf472b6, emissiveDay: 0.25, emissiveNight: 0.9,  font: 'bold 62px sans-serif' },
  diner:   { bg: '#182b3a', stripe: '#e11d48', stripe2: '#f8fafc', border: '#cbd5e1', text: '#fef3c7', trim: 0xe11d48, emissiveDay: 0.22, emissiveNight: 0.85, font: 'bold 58px sans-serif' },
  liquor:  { bg: '#1a1220', stripe: '#a855f7', stripe2: '#f59e0b', border: '#c084fc', text: '#fde047', trim: 0xa855f7, emissiveDay: 0.28, emissiveNight: 1.0,  font: 'bold 58px monospace' },
  pawn:    { bg: '#271c12', stripe: '#d97706', stripe2: '#fbbf24', border: '#f59e0b', text: '#fef08a', trim: 0xf59e0b, emissiveDay: 0.2,  emissiveNight: 0.78, font: 'bold 64px sans-serif' },
  bait:    { bg: '#3b2b1e', stripe: '#4d7c0f', stripe2: '#92400e', border: '#a8a29e', text: '#f5f5dc', trim: 0x65a30d, emissiveDay: 0.14, emissiveNight: 0.5,  font: 'bold 54px monospace' },
  records: { bg: '#111827', stripe: '#ec4899', stripe2: '#22d3ee', border: '#ec4899', text: '#f0f9ff', trim: 0xec4899, emissiveDay: 0.26, emissiveNight: 0.92, font: 'bold 56px monospace' },
  video:   { bg: '#0f172a', stripe: '#eab308', stripe2: '#38bdf8', border: '#facc15', text: '#ffffff', trim: 0xfacc15, emissiveDay: 0.26, emissiveNight: 0.92, font: 'bold 58px sans-serif' },
  market:  { bg: '#162c2b', stripe: '#ea580c', stripe2: '#facc15', border: '#f8fafc', text: '#fffbeb', trim: 0xea580c, emissiveDay: 0.2,  emissiveNight: 0.76, font: 'bold 56px sans-serif' },
};

function makeShopFasciaTexture(name: string, style: ShopStyle): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = style.bg;
  ctx.fillRect(0, 0, 512, 128);

  // Retro 1980s dual horizontal accent bands
  ctx.fillStyle = style.stripe;
  ctx.fillRect(0, 10, 512, 12);
  ctx.fillRect(0, 106, 512, 12);
  ctx.fillStyle = style.stripe2;
  ctx.fillRect(0, 24, 512, 5);
  ctx.fillRect(0, 99, 512, 5);

  ctx.strokeStyle = style.border;
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 506, 122);

  ctx.fillStyle = style.text;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = style.font;
  ctx.fillText(name.toUpperCase(), 256, 65, 464);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function addShopEmblem(storefront: THREE.Group, archetype: ShopArchetype, roofTopY: number, frontHalf: number, faceW: number): void {
  const steelMat = flatMat(0x2f3640, 0.55, 0.65);

  if (archetype === 'donuts') {
    // Giant frosted pink rooftop donut on steel struts
    const g = new THREE.Group();
    g.position.set(0, roofTopY + 1.55, frontHalf - 0.15);
    for (const sx of [-0.65, 0.65]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.1, 0.14), steelMat);
      strut.position.set(sx, -1.0, 0);
      g.add(strut);
    }
    const dough = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.36, 10, 18), flatMat(0xc98842, 0.8));
    const frosting = new THREE.Mesh(new THREE.TorusGeometry(0.96, 0.32, 10, 18), glowsAtNight(
      new THREE.MeshStandardMaterial({ color: 0xf472b6, emissive: 0xf472b6, roughness: 0.4, flatShading: true }),
      'emissiveIntensity', 0.1, 0.55,
    ));
    frosting.position.z = 0.08;
    g.add(dough, frosting);
    const sprinkleColors = [0xfef08a, 0x38bdf8, 0xffffff, 0x4ade80];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.07), flatMat(sprinkleColors[i % sprinkleColors.length], 0.5));
      sp.position.set(Math.cos(a) * 0.95, Math.sin(a) * 0.95, 0.41);
      sp.rotation.z = a + 0.6;
      g.add(sp);
    }
    storefront.add(g);
    return;
  }

  if (archetype === 'pawn') {
    // Classic projecting 3D brass three-sphere pawnbroker bracket
    const g = new THREE.Group();
    g.position.set(faceW * 0.5 - 0.55, roofTopY - 0.3, frontHalf + 0.65);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.35), steelMat);
    arm.position.set(0, 0.45, 0);
    const brass = new THREE.MeshStandardMaterial({ color: 0xf5b700, roughness: 0.25, metalness: 0.85, emissive: 0x7c5300, flatShading: true });
    glowsAtNight(brass, 'emissiveIntensity', 0.08, 0.45);
    const positions: [number, number][] = [[0, -0.35], [-0.28, 0.05], [0.28, 0.05]];
    for (const [pz, py] of positions) {
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.55 - py, 6), steelMat);
      chain.position.set(0, (0.45 + py) * 0.5, pz);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), brass);
      ball.position.set(0, py, pz);
      g.add(chain, ball);
    }
    g.add(arm);
    storefront.add(g);
    return;
  }

  // Subtle pawn-shop corner bracket stays attached cleanly at the wall corner
  if (archetype === 'diner') {
    // Chrome-trimmed retro coffee mug silhouette perched above marquee
    const g = new THREE.Group();
    g.position.set(0, roofTopY + 0.62, frontHalf + 0.1);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.38, 0.9, 10), flatMat(0xf8fafc, 0.35, 0.2));
    const rim = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.09, 0.65), flatMat(0xe11d48, 0.4));
    rim.position.y = -0.45;
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.07, 6, 10, Math.PI), flatMat(0xf8fafc, 0.35));
    handle.position.set(0.46, 0.05, 0);
    handle.rotation.z = -Math.PI / 2;
    const steam = glowsAtNight(
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfde68a, roughness: 0.4, flatShading: true }),
      'emissiveIntensity', 0.1, 0.65,
    );
    for (const sx of [-0.18, 0.18]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.08), steam);
      w.position.set(sx, 0.72, 0);
      w.rotation.z = sx > 0 ? 0.22 : -0.22;
      g.add(w);
    }
    g.add(cup, rim, handle);
    storefront.add(g);
    return;
  }

  if (archetype === 'liquor') {
    // Neon cocktail-glass emblem mounted over the fascia
    const g = new THREE.Group();
    g.position.set(0, roofTopY + 1.1, frontHalf + 0.15);
    const neon = glowsAtNight(
      new THREE.MeshStandardMaterial({ color: 0xe879f9, emissive: 0xd946ef, roughness: 0.3, flatShading: true }),
      'emissiveIntensity', 0.25, 1.05,
    );
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.68, 0.78, 8), neon);
    cone.rotation.x = Math.PI;
    cone.position.y = 0.25;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.65, 6), neon);
    stem.position.y = -0.35;
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.07, 8), neon);
    foot.position.y = -0.68;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.48, 0.12), steelMat);
    post.position.y = -0.92;
    const olive = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), flatMat(0x84cc16, 0.5));
    olive.position.set(0.22, 0.45, 0.1);
    g.add(cone, stem, foot, post, olive);
    storefront.add(g);
    return;
  }

  if (archetype === 'bait') {
    // Weathered wooden fish silhouette on twin steel posts
    const g = new THREE.Group();
    g.position.set(0, roofTopY + 0.72, frontHalf + 0.12);
    for (const sx of [-0.45, 0.45]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.7, 0.12), steelMat);
      post.position.set(sx, -0.45, 0);
      g.add(post);
    }
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.68, 0.2), flatMat(0x4d7c0f, 0.85));
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.55, 4), flatMat(0x65a30d, 0.85));
    tail.rotation.z = Math.PI / 2;
    tail.position.x = -1.05;
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 6), flatMat(0xfef9c3, 0.6));
    eye.position.set(0.55, 0.1, 0.12);
    g.add(body, tail, eye);
    storefront.add(g);
    return;
  }

  if (archetype === 'records') {
    // 3D vinyl record disc mounted firmly above marquee on a steel pedestal
    const g = new THREE.Group();
    g.position.set(0, roofTopY + 0.92, frontHalf + 0.12);
    const pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.5, 0.18), steelMat);
    pedestal.position.y = -0.82;
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.14, 18), flatMat(0x111827, 0.35, 0.45));
    disc.rotation.x = Math.PI / 2;
    const label = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.16, 12), glowsAtNight(
      new THREE.MeshStandardMaterial({ color: 0xec4899, emissive: 0xec4899, roughness: 0.4, flatShading: true }),
      'emissiveIntensity', 0.15, 0.8,
    ));
    label.rotation.x = Math.PI / 2;
    g.add(pedestal, disc, label);
    storefront.add(g);
    return;
  }

  if (archetype === 'video') {
    // 3D VHS cassette emblem mounted above marquee on twin steel posts
    const g = new THREE.Group();
    g.position.set(0, roofTopY + 0.78, frontHalf + 0.12);
    for (const sx of [-0.55, 0.55]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.55, 0.12), steelMat);
      post.position.set(sx, -0.58, 0);
      g.add(post);
    }
    const shell = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.95, 0.24), flatMat(0x1e293b, 0.55));
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.24, 0.27), glowsAtNight(
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xeab308, roughness: 0.4, flatShading: true }),
      'emissiveIntensity', 0.15, 0.68,
    ));
    stripe.position.y = 0.2;
    for (const sx of [-0.45, 0.45]) {
      const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.27, 10), flatMat(0xe2e8f0, 0.4));
      reel.rotation.x = Math.PI / 2;
      reel.position.set(sx, -0.14, 0);
      g.add(reel);
    }
    g.add(shell, stripe);
    storefront.add(g);
  }
}

/**
 * Replaces the clone-stamp quick-stop rectangle & tiny repeating side blade sign
 * with archetype-specific 1980s fascia marquees and 3D rooftop/facade emblems.
 */
export function buildStorefrontSignage(
  storefront: THREE.Group,
  b: BuildingDef,
  doorHeight: number,
  faceW: number,
  frontHalf: number,
  _accent: number,
): void {
  const archetype = classifyShop(b);
  const style = SHOP_STYLES[archetype];
  const signWidth = Math.min(8.6, faceW - 1.0);
  const signHeight = Math.min(2.15, signWidth / 4);
  const signY = doorHeight + 0.46 + 0.16 + signHeight / 2;

  const backing = new THREE.Mesh(
    new THREE.BoxGeometry(signWidth + 0.28, signHeight + 0.26, 0.26),
    flatMat(0x1b2029, 0.6, 0.35),
  );
  backing.position.set(0, signY, frontHalf + 0.12);
  storefront.add(backing);

  const tex = makeShopFasciaTexture(b.name, style);
  const faceMat = tex
    ? glowsAtNight(
        new THREE.MeshStandardMaterial({
          map: tex,
          emissive: 0xffffff,
          emissiveMap: tex,
          roughness: 0.45,
          metalness: 0.1,
          flatShading: true,
        }),
        'emissiveIntensity',
        style.emissiveDay,
        style.emissiveNight,
      )
    : flatMat(style.trim, 0.5);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(signWidth, signHeight), faceMat);
  face.position.set(0, signY, frontHalf + 0.26);
  storefront.add(face);

  // Subtle glowing trim bars top & bottom
  const trimMat = glowsAtNight(
    new THREE.MeshStandardMaterial({ color: style.trim, emissive: style.trim, roughness: 0.35, flatShading: true }),
    'emissiveIntensity',
    0.2,
    0.95,
  );
  for (const dy of [-signHeight / 2 - 0.14, signHeight / 2 + 0.14]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(signWidth + 0.32, 0.07, 0.3), trimMat);
    bar.position.set(0, signY + dy, frontHalf + 0.14);
    storefront.add(bar);
  }

  addShopEmblem(storefront, archetype, signY + signHeight / 2 + 0.16, frontHalf, faceW);
}

function makeBridgeSignTexture(title: string, subtitle: string, bg: string, border: string, accent: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = border;
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 504, 120);

  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.font = 'bold 34px monospace';
  ctx.fillText(title.toUpperCase(), 256, 56, 468);

  ctx.fillStyle = accent;
  ctx.font = 'bold 20px monospace';
  ctx.fillText(subtitle.toUpperCase(), 256, 94, 468);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Replaces the identical plain black bridge exit gantry frames with 3 district-distinct
 * sculpted steel truss gantries while keeping the green/red lockdown statusBar intact.
 */
export function buildExitBridgeGantry(
  group: THREE.Group,
  br: BridgeDef,
  gz: number,
  gantryH: number,
  hw: number,
  watchMat: THREE.MeshStandardMaterial,
): THREE.MeshStandardMaterial {
  const isWest = br.id.includes('west');
  const isEast = br.id.includes('east');
  const watchGeos: THREE.BufferGeometry[] = [];
  const steel = watchMat.clone();
  const watchMatrix = new THREE.Matrix4();
  const addWatch = (geo: THREE.BufferGeometry, x: number, y: number, z: number, rz = 0) => {
    watchMatrix.makeRotationZ(rz).setPosition(x, y, z);
    geo.applyMatrix4(watchMatrix);
    watchGeos.push(geo);
  };

  // Lattice twin side towers (paired vertical chords + horizontal rungs)
  for (const side of [-1, 1]) {
    const tx = br.x + side * hw;
    for (const dz of [-0.45, 0.45]) {
      addWatch(new THREE.BoxGeometry(0.45, gantryH + 1.0, 0.45), tx, (gantryH + 1.0) * 0.5, gz + dz);
    }
    for (let y = 2.0; y < gantryH; y += 2.6) {
      addWatch(new THREE.BoxGeometry(0.4, 0.25, 1.05), tx, y, gz);
    }
  }

  // Double-chord overhead truss beam
  const span = br.lengthX + 2.2;
  addWatch(new THREE.BoxGeometry(span, 0.5, 0.9), br.x, gantryH - 0.1, gz);
  addWatch(new THREE.BoxGeometry(span, 0.45, 0.9), br.x, gantryH + 1.35, gz);

  // Diagonal truss web struts across the overhead span
  const bays = 6;
  const bayW = (span - 2.0) / bays;
  for (let i = 0; i < bays; i++) {
    const bx = br.x - (span - 2.0) * 0.5 + (i + 0.5) * bayW;
    addWatch(new THREE.BoxGeometry(0.22, 1.65, 0.35), bx, gantryH + 0.62, gz, (i % 2 === 0 ? 1 : -1) * 0.55);
  }

  // District-specific architectural crowns & trim
  if (isWest) {
    // Maritime harbor portal: stepped crown + warm pier beacon caps
    const crown = new THREE.Mesh(new THREE.BoxGeometry(span * 0.55, 0.65, 1.0), flatMat(0x1e3a5f, 0.5, 0.45));
    crown.position.set(br.x, gantryH + 1.9, gz);
    group.add(crown);
    const beaconMat = glowsAtNight(
      new THREE.MeshStandardMaterial({ color: 0xfde68a, emissive: 0xf59e0b, roughness: 0.3, flatShading: true }),
      'emissiveIntensity', 0.2, 1.1,
    );
    for (const side of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 8), beaconMat);
      cap.position.set(br.x + side * hw, gantryH + 1.45, gz);
      group.add(cap);
    }
  } else if (isEast) {
    // Industrial steel portal: hazard chevron corner plates + overhead conduit pipe
    const hazardMat = flatMat(0xf59e0b, 0.55, 0.2);
    for (const side of [-1, 1]) {
      const gusset = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 1.05), hazardMat);
      gusset.position.set(br.x + side * (hw - 0.55), gantryH - 0.9, gz);
      gusset.rotation.z = side * Math.PI / 4;
      group.add(gusset);
    }
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, span + 0.6, 8), flatMat(0x7c2d12, 0.65, 0.5));
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(br.x, gantryH + 1.8, gz + 0.3);
    group.add(pipe);
  } else {
    // Central Causeway: sleek double cyan-accent highway rails
    const railMat = glowsAtNight(
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, roughness: 0.35, flatShading: true }),
      'emissiveIntensity', 0.15, 0.85,
    );
    for (const dz of [-0.52, 0.52]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(span, 0.14, 0.14), railMat);
      rail.position.set(br.x, gantryH + 0.6, gz + dz);
      group.add(rail);
    }
  }

  // District-styled bridge signboard hung cleanly beneath the truss
  const signPalette = isWest
    ? { bg: '#0c243c', border: '#fbbf24', accent: '#fde68a', sub: 'HARBOR EXIT  •  OUTSKIRTS' }
    : isEast
      ? { bg: '#261f18', border: '#f59e0b', accent: '#fcd34d', sub: 'INDUSTRIAL EXIT  •  OUTSKIRTS' }
      : { bg: '#0f2942', border: '#38bdf8', accent: '#bae6fd', sub: 'MAIN EXIT  •  OUTSKIRTS' };
  const tex = makeBridgeSignTexture(br.name, signPalette.sub, signPalette.bg, signPalette.border, signPalette.accent);
  const signMat = tex
    ? new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.55 })
    : flatMat(0x0f2942);
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(br.lengthX - 1.4, 2.35, 0.35), signMat);
  signBoard.position.set(br.x, gantryH - 2.0, gz);
  group.add(signBoard);

  // Hanger brackets linking signboard up to the truss
  for (const sx of [-1, 1]) {
    addWatch(new THREE.BoxGeometry(0.22, 1.0, 0.22), br.x + sx * (br.lengthX * 0.32), gantryH - 0.55, gz);
  }
  const mergedWatch = mergeGeometries(watchGeos, false);
  for (const geo of watchGeos) geo.dispose();
  if (mergedWatch) {
    const watchMesh = new THREE.Mesh(mergedWatch, steel);
    watchMesh.castShadow = true;
    watchMesh.receiveShadow = true;
    group.add(watchMesh);
  }

  // police lamps on the towers show the curfew watch; the frame itself stays bare steel (#945)
  for (const side of [-1, 1]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.34, 0.5), watchMat);
    lamp.position.set(br.x + side * hw, gantryH + 1.75, gz);
    group.add(lamp);
  }

  // Bright Glowing Status Light Bar (Green = Open, Flashing Red = Blocked!)
  const statusBarMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x22c55e,
    emissiveIntensity: 1.05,
    flatShading: true,
  });
  const statusBar = new THREE.Mesh(new THREE.BoxGeometry(br.lengthX * 0.86, 0.72, 0.95), statusBarMat);
  statusBar.position.set(br.x, gantryH + 0.65, gz);
  group.add(statusBar);

  return statusBarMat;
}
