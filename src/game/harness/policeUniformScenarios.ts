import * as THREE from 'three';
import { dressForRole, dressGuard, dressPolice, POLICE_UNIFORM_PARTS, type UniformRig } from '../render/policeUniform';
import { batchStaticMeshes } from '../render/staticBatcher';

class AssertionFailed extends Error {}
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new AssertionFailed(msg);
}

/** A stand-in for createAgentRig's groups and named clothes (the real rig module pulls in .glb files) */
function stubRig(): UniformRig {
  const mesh = (name: string) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial({ color: 0x3a5f8f }));
    m.name = name;
    return m;
  };
  const root = new THREE.Group();
  const torso = new THREE.Group();
  const hips = new THREE.Group();
  const head = new THREE.Group();
  const leftArm = new THREE.Group();
  const rightArm = new THREE.Group();
  root.add(torso, hips);
  torso.add(head, leftArm, rightArm, mesh('jacket'), mesh('lapel'));
  hips.add(mesh('trouser'), mesh('shoe'), mesh('sole'));
  head.add(mesh('hair'));
  return { root, torso, hips, head, leftArm, rightArm };
}

function partsOf(rig: UniformRig): string[] {
  const names: string[] = [];
  rig.root.traverse((o) => {
    if ((POLICE_UNIFORM_PARTS as readonly string[]).includes(o.name)) names.push(o.name);
  });
  return names;
}

function colorOf(rig: UniformRig, name: string): THREE.Color {
  const m = rig.root.getObjectByName(name) as THREE.Mesh;
  return (m.material as THREE.MeshStandardMaterial).color;
}

export const policeUniformScenarios: { name: string; run: () => void }[] = [
  {
    name: 'police uniform (#463): officers get cap, badge, duty belt, tie and patches; other agents do not',
    run: () => {
      const cop = stubRig();
      expect(dressForRole(cop, { isPolice: true, isLocal: false }), 'a police bot must be dressed');
      const parts = partsOf(cop);
      for (const p of POLICE_UNIFORM_PARTS) expect(parts.includes(p), `police rig is missing ${p}`);
      expect(parts.filter((p) => p === 'policePatch').length === 2, 'one shoulder patch per arm');
      const cap = cop.root.getObjectByName('policeCap')!;
      expect(cap.parent === cop.head, 'the cap must ride on the head group so it follows head motion');

      const trouser = colorOf(cop, 'trouser');
      expect(trouser.r + trouser.g + trouser.b < 0.15, `uniform trousers must be near-black, got #${trouser.getHexString()}`);
      const tm = (cop.root.getObjectByName('trouser') as THREE.Mesh).material as THREE.MeshStandardMaterial;
      expect(tm.metalness === 0 && tm.roughness >= 0.9, 'trousers stay matte so bright light cannot wash them out');

      dressPolice(cop);
      expect(partsOf(cop).length === parts.length, 'dressing twice must not add a second uniform');

      for (const agent of [
        { isPolice: false, isLocal: false }, // gang driver or civilian
        { isPolice: false, isLocal: true }, // the player
      ]) {
        const rig = stubRig();
        const before = colorOf(rig, 'trouser').getHex();
        expect(!dressForRole(rig, agent), 'a non-police agent must not be dressed');
        expect(partsOf(rig).length === 0, 'a non-police rig must have no uniform parts');
        expect(colorOf(rig, 'trouser').getHex() === before, 'a non-police rig keeps its own clothes');
      }
    },
  },
  {
    name: 'security guard (#558): dressGuard works on batched rigs and recolours trousers, belt and shoes',
    run: () => {
      const rig = stubRig();
      const belt = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial({ color: 0x3a5f8f }));
      belt.name = 'belt';
      rig.hips.add(belt);
      const knee = new THREE.Group();
      const shin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial({ color: 0x3a5f8f }));
      shin.name = 'trouser';
      knee.add(shin);
      rig.root.add(knee);
      batchStaticMeshes(rig.hips, [], { singleCell: true, keepNames: true });
      batchStaticMeshes(knee, [], { singleCell: true, keepNames: true });
      const headBefore = rig.head.children.length;
      const torsoBefore = rig.torso.children.length;
      const hipsBefore = rig.hips.children.length;
      dressGuard(rig);
      expect(rig.head.children.length === headBefore + 4, 'guard cap parts should be added to head');
      expect(rig.torso.children.length === torsoBefore + 2, 'guard tie and badge should be added to torso');
      expect(rig.hips.children.length === hipsBefore + 1, 'guard holster should be added to hips');
      expect(colorOf(rig, 'trouser').getHex() === 0x23262e, `guard trousers should be dark grey, got #${colorOf(rig, 'trouser').getHexString()}`);
      expect(colorOf(rig, 'belt').getHex() === 0x14151a, `guard belt should be black, got #${colorOf(rig, 'belt').getHexString()}`);
      expect(colorOf(rig, 'shoe').getHex() === 0x14151a, `guard shoes should be black, got #${colorOf(rig, 'shoe').getHexString()}`);
      expect(colorOf(rig, 'sole').getHex() === 0x14151a, `guard soles should be black, got #${colorOf(rig, 'sole').getHexString()}`);
    },
  },
];
