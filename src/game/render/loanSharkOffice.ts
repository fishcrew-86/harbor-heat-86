import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import url from '../../assets/models/loanShark.glb?url';
import { resolveCityPlacementVec3 } from '../data/sites';
import { LOAN_OFFICE } from '../data/loanShark';
import type { CityConfig } from '../data/types';
import { DOOR_W } from '../data/walkIns';
import { createNeonSign, eraGrade } from './atmosphere';
import { nearOnly } from './nearDetail';

/**
 * The loan shark (#317): the Blender-built desk and character (art/baku/loanShark.js) in the back office of The Mezzanine,
 * a neon sign over them, and two more on the street. The walls and safe round them are ordinary walk-in furniture
 * (data/tradePlans.ts), and the desk stands where its collision box does.
 */
const RED = 0xff3b4e;
const FLOOR = 0.08;

export function dressLoanShark(city: CityConfig): THREE.Group {
  const root = new THREE.Group();
  const shop = city.buildings.find((b) => b.id === city.placements.loan_shark?.siteId);
  const desk = shop && city.props.find((p) => p.id.startsWith(`wi_${shop.id}_loan_desk_`));
  if (!shop || !desk) return root;
  const customer = resolveCityPlacementVec3(city, 'loan_shark');

  // in the office's own frame: the desk in the middle, the customer at +z, the back wall behind
  const office = new THREE.Group();
  office.position.set(desk.x, shop.baseY, desk.z);
  office.rotation.y = Math.atan2(customer.x - desk.x, customer.z - desk.z);
  const back = new THREE.Mesh(new THREE.BoxGeometry(LOAN_OFFICE.half * 2 - 0.2, 2.3, 0.05),
    new THREE.MeshStandardMaterial({ color: eraGrade(0x1f5a58), roughness: 0.85 }));
  back.position.set(0, 2.15, -2.2);
  back.receiveShadow = true;
  const sign = createNeonSign('CASH LOANS', RED, 3.2);
  sign.position.set(0, 2.72, -2.08);
  const seat = new THREE.Group();
  seat.position.y = FLOOR;
  seat.name = 'loan-shark';
  seat.userData.loadsLate = true; // still empty when the city is batched, which throws bare groups away
  office.add(back, sign, seat);
  root.add(nearOnly(new THREE.Group(), 50).add(office));
  new GLTFLoader().loadAsync(url).then(({ scene }) => {
    scene.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      part.receiveShadow = true;
      const m = part.material as THREE.MeshStandardMaterial;
      m.flatShading = true;
      if (m.name === 'teal') m.emissive.copy(m.color).multiplyScalar(0.5); // the banker's lamp
    });
    seat.add(scene);
    seat.updateWorldMatrix(true, true); // the office was placed before the model came, and nothing there moves again
  }).catch((err) => console.warn('Could not load the loan shark model', err));

  // on the street: a sign that sticks out beside the door, read from along the alley, and one in a pane of the window facing out
  const street = new THREE.Group();
  const door = shop.interior!.doorSide;
  const [ox, oz] = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] }[door];
  street.position.set(shop.x + (ox * shop.width) / 2, shop.baseY, shop.z + (oz * shop.depth) / 2);
  street.rotation.y = Math.atan2(ox, oz);
  const beside = DOOR_W / 2 + 1.1;
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.72, 2.7), new THREE.MeshStandardMaterial({ color: 0x17131c, roughness: 0.6 }));
  board.position.set(beside, 3.85, 1.5);
  board.castShadow = true;
  // it hangs from an arm bolted to the wall
  const steel = new THREE.MeshStandardMaterial({ color: 0x4a4a55, roughness: 0.5, metalness: 0.4 });
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.5, 0.06), steel);
  plate.position.set(beside, 4.42, 0.03);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 2.75), steel);
  arm.position.set(beside, 4.45, 1.4);
  street.add(board, plate, arm);
  for (const z of [0.6, 2.4]) {
    const hanger = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.05), steel);
    hanger.position.set(beside, 4.31, z);
    street.add(hanger);
  }
  for (const s of [-1, 1]) {
    const face = createNeonSign('CASH LOANS', RED, 2.6);
    face.position.set(beside + s * 0.07, 3.85, 1.5);
    face.rotation.y = (s * Math.PI) / 2;
    street.add(face);
  }
  const inWindow = createNeonSign('CASH LOANS', RED, 1.66);
  inWindow.position.set(4.76, 2.35, -0.42);
  street.add(inWindow);
  root.add(street);
  return root;
}
