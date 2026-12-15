import * as THREE from 'three';
import type { VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { VehicleRig } from './entityMeshes';
import { glowsAtNight } from './atmosphere';

/**
 * A low-poly 1980s speedboat (#233): a white deep-V hull with a pointed bow and a stripe in the crew colour, a
 * cockpit behind a raked windscreen, a bench seat, an outboard motor on the transom, and a foam wake that grows with
 * speed. The rig's origin is at the waterline.
 */
const mat = (color: number, roughness = 0.6, metalness = 0.2) => new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });

export function createBoatRig(v: Pick<VehicleState, 'archetype' | 'color' | 'accentColor'>): VehicleRig {
  const spec = VEHICLE_ARCHETYPES[v.archetype];
  const L = spec.length;
  const W = spec.width;
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const hullMat = mat(0xeeeae0, 0.45, 0.15);
  hullMat.side = THREE.DoubleSide;
  const accentMat = mat(v.accentColor, 0.45, 0.2);
  // the side stripe glows in the crew colour at night, so the hull reads on dark water
  const stripeMat = glowsAtNight(new THREE.MeshStandardMaterial({ color: v.accentColor, emissive: v.accentColor, roughness: 0.4, flatShading: true }), 'emissiveIntensity', 0, 1.2);
  const trimMat = mat(0x2d323b, 0.6, 0.3);
  const chromeMat = mat(0xdbe2ea, 0.25, 0.7);

  // the hull: a deck-plan outline with a pointed bow, extruded down, its bottom pinched into a V
  const shape = new THREE.Shape();
  shape.moveTo(-W / 2, -L / 2);
  shape.lineTo(W / 2, -L / 2);
  shape.lineTo(W / 2, L * 0.12);
  shape.quadraticCurveTo(W / 2, L * 0.38, 0, L / 2);
  shape.quadraticCurveTo(-W / 2, L * 0.38, -W / 2, L * 0.12);
  shape.lineTo(-W / 2, -L / 2);
  const depth = 0.95;
  const hullGeo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 6 });
  // the shape lies in x/y with y as length: stand it so y becomes z (forward) and the extrusion runs downward
  hullGeo.rotateX(Math.PI / 2);
  const pos = hullGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    // after the turn the extrusion runs from y = 0 (deck) down to y = -depth (keel)
    const y = pos.getY(i);
    const t = -y / depth;
    // the bottom narrows to a keel, and the bow's sheer rises a little
    pos.setX(i, pos.getX(i) * (1 - 0.65 * t));
    pos.setY(i, 0.55 + y + Math.max(0, pos.getZ(i) / (L / 2)) * 0.25 * (1 - t));
  }
  hullGeo.computeVertexNormals();
  const hull = new THREE.Mesh(hullGeo, hullMat);
  body.add(hull);
  // the stripe along each side and the gunwale rub-rail
  for (const s of [-1, 1]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, L * 0.62), stripeMat);
    stripe.position.set(s * (W / 2 - 0.02), 0.28, -L * 0.12);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, L * 0.66), trimMat);
    rail.position.set(s * (W / 2), 0.55, -L * 0.1);
    body.add(stripe, rail);
  }
  // the deck: a foredeck over the bow, an open cockpit behind the windscreen
  const foredeck = new THREE.Mesh(new THREE.BoxGeometry(W * 0.82, 0.08, L * 0.36), hullMat);
  foredeck.position.set(0, 0.62, L * 0.18);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(W * 0.86, 0.06, L * 0.5), mat(0x8a6a4a, 0.8));
  floor.position.set(0, 0.32, -L * 0.2);
  body.add(foredeck, floor);
  const screen = new THREE.Mesh(new THREE.BoxGeometry(W * 0.78, 0.5, 0.05), mat(0x3a566e, 0.15, 0.5));
  screen.position.set(0, 0.88, -0.05);
  screen.rotation.x = -0.5;
  const frame = new THREE.Mesh(new THREE.BoxGeometry(W * 0.8, 0.05, 0.08), chromeMat);
  frame.position.set(0, 1.1, -0.16);
  const helm = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.45, 0.5), trimMat);
  helm.position.set(-0.4, 0.55, -0.55);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.03, 5, 10), trimMat);
  wheel.position.set(-0.4, 0.86, -0.75);
  wheel.rotation.x = -0.9;
  // the helm seat the pilot sits on, behind the wheel
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.45), accentMat);
  seat.position.set(-0.4, 0.55, -1.3);
  const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.45, 0.08), accentMat);
  seatBack.position.set(-0.4, 0.97, -1.52);
  body.add(seat, seatBack);
  const bench = new THREE.Mesh(new THREE.BoxGeometry(W * 0.8, 0.3, 0.6), accentMat);
  bench.position.set(0, 0.5, -L * 0.33);
  body.add(screen, frame, helm, wheel, bench);
  // the outboard on the transom
  const motor = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.7, 0.6), trimMat);
  motor.position.set(0, 0.75, -L / 2 - 0.25);
  const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.9, 0.2), trimMat);
  leg.position.set(0, 0.05, -L / 2 - 0.3);
  const cowl = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.12, 0.62), accentMat);
  cowl.position.set(0, 1.12, -L / 2 - 0.25);
  body.add(motor, leg, cowl);
  // a nav light on each side of the bow
  // the bow points along +z, so port (left) is +x: red to port, green to starboard
  for (const [s, c] of [[1, 0xff3030], [-1, 0x30ff60]] as const) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.16), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 2.4 }));
    lamp.position.set(s * W * 0.32, 0.68, L * 0.3);
    body.add(lamp);
  }
  const sternLight = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6e0, emissiveIntensity: 2.4 }));
  sternLight.position.set(0, 1.45, -L / 2 - 0.25);
  const sternPole = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.35, 0.04), chromeMat);
  sternPole.position.set(0, 1.27, -L / 2 - 0.25);
  body.add(sternLight, sternPole);
  body.traverse((o) => { o.castShadow = true; });

  // the wake: two foam streaks spreading from the stern corners in a V, and the prop wash between them, each
  // fading out behind the boat; sync stretches it with speed
  const quad = (a: number[], b: number[], c: number[], d: number[]) => [a, b, c, d];
  const quads = [
    quad([-W * 0.48, 0, 0], [-W * 0.3, 0, 0], [-W * 1.9, 0, -1], [-W * 1.55, 0, -1]),
    quad([W * 0.3, 0, 0], [W * 0.48, 0, 0], [W * 1.55, 0, -1], [W * 1.9, 0, -1]),
    quad([-0.35, 0, 0], [0.35, 0, 0], [-0.8, 0, -0.7], [0.8, 0, -0.7]),
  ];
  const posArr: number[] = [];
  const uvArr: number[] = [];
  const idx: number[] = [];
  quads.forEach((q, k) => {
    q.forEach((p) => posArr.push(...p));
    uvArr.push(0, 0, 1, 0, 0, 1, 1, 1);
    const o = k * 4;
    idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
  });
  const wakeGeo = new THREE.BufferGeometry();
  wakeGeo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  wakeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  wakeGeo.setIndex(idx);
  const foam = new THREE.MeshBasicMaterial({ map: foamTexture(), color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const wake = new THREE.Mesh(wakeGeo, foam);
  // the rig rides 0.22 m below the surface (the boat's draft), so the foam lies just above that
  wake.position.set(0, 0.36, -L / 2);
  wake.renderOrder = 3;
  wake.visible = false;
  // white water churned up right behind the transom
  const boil = new THREE.Mesh(new THREE.CircleGeometry(0.75, 10), new THREE.MeshBasicMaterial({ map: foamTexture(), color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false }));
  boil.rotation.x = -Math.PI / 2;
  boil.scale.set(1.3, 1.6, 1);
  boil.position.set(0, 0.37, -L / 2 - 0.7);
  boil.userData.foam = 'boil';
  boil.visible = false;
  root.add(boil);
  root.add(wake);

  const none = new THREE.Group();
  const smokeMesh = new THREE.Mesh(new THREE.SphereGeometry(0.5, 6, 4), new THREE.MeshBasicMaterial({ color: 0x555555, transparent: true, opacity: 0.5 }));
  smokeMesh.visible = false;
  root.add(smokeMesh);
  const ramBumperMesh = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01));
  ramBumperMesh.visible = false;
  const cargoAnchor = new THREE.Group();
  cargoAnchor.position.set(0, 0.36, -L * 0.42);
  body.add(cargoAnchor);
  return {
    root, bodyGroup: body, frontWheelPivots: [], wheelMeshes: [], smokeMesh, trunkPivot: none, rearDoors: [], ramBumperMesh,
    chassisMat: hullMat, cargoAnchor, cargoStyle: 'lid',
    exhaustLocal: new THREE.Vector3(0, 0.9, -L / 2 - 0.55),
    rearWheelLocal: [new THREE.Vector3(-W * 0.3, 0.05, -L / 2), new THREE.Vector3(W * 0.3, 0.05, -L / 2)],
    holdMat: null,
    wake,
  };
}

let foamTex: THREE.Texture | null = null;
/** white foam that fades out along the wake (v = 0 at the stern, 1 at its far end), with a little broken texture */
function foamTexture(): THREE.Texture | null {
  if (foamTex || typeof document === 'undefined') return foamTex;
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 128;
  const g = c.getContext('2d')!;
  for (let y = 0; y < 128; y++) {
    const a = Math.pow(1 - y / 128, 1.2);
    for (let x = 0; x < 32; x++) {
      const n = ((x * 73 + y * 151) % 17) / 17;
      g.fillStyle = `rgba(255,255,255,${(a * (0.6 + 0.4 * n)).toFixed(3)})`;
      g.fillRect(x, y, 1, 1);
    }
  }
  foamTex = new THREE.CanvasTexture(c);
  return foamTex;
}
