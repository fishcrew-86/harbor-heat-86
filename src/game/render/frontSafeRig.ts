import * as THREE from 'three';
import type { CityConfig } from '../data/types';
import { cashInFrontSafe, FRONT_DAILY_LAUNDER_CAP } from '../modes/frontSafe';
import type { SimSnapshot } from '../sim/simulation';

/** The same safe the officers walk to. The camera stays on the open side of the door. */
export function frontSafeRig(scene: THREE.Scene, city: CityConfig) {
  const cube = new THREE.BoxGeometry();
  const materials = new Map<number, THREE.MeshStandardMaterial>();
  function box(parent: THREE.Object3D, color: number, x: number, y: number, z: number, w: number, h: number, d: number) {
    if (!materials.has(color)) materials.set(color, new THREE.MeshStandardMaterial({ color, roughness: .65, emissive: color, emissiveIntensity: .22 }));
    const mesh = new THREE.Mesh(cube, materials.get(color));
    mesh.position.set(x,y,z);
    mesh.scale.set(w,h,d);
    parent.add(mesh);
    return mesh;
  }
  const safes = city.frontBusinesses.map(f => {
    const node = city.sites.find(s => s.id === f.buildingId)!.nodes.raid_safe;
    const root = new THREE.Group();
    root.rotation.y = f.kind === 'pawn_shop' ? Math.PI / 2 : 0;
    root.position.set(node.x,node.baseY + .89,node.z);
    root.translateZ(-.94);
    scene.add(root);
    const steel = 0x496179, trim = 0x9bb6bd;
    box(root,0x101827,0,0,-.12,1.12,1.14,.42);
    for (const s of [-1,1]) {
      box(root,steel,.535*s,0,.2,.09,1.16,.35);
      box(root,steel,0,.53*s,.2,1.04,.1,.35);
      box(root,trim,0,.49*s,.38,.99,.015,.012);
    }
    const door = new THREE.Group();
    root.add(door);
    door.position.set(-.54,0,.405);
    box(door,steel,.54,0,0,1.07,1.08,.1);
    box(door,0x26374c,.54,0,.055,.95,.96,.04);
    box(door,trim,.79,0,.15,.06,.4,.16);
    for (const y of [-.34,0,.34]) box(door,trim,1.075,y,0,.09,.07,.07);
    const bundles = Array.from({length:20}, (_,i) => {
      const pile = new THREE.Group();
      root.add(pile);
      pile.position.set((i%4-1.5)*.235,-.40+Math.floor(i/4)*.165,.23);
      box(pile,0x78ba89,0,0,0,.219,.143,.23);
      box(pile,0x244e3e,0,.067,0,.213,.016,.219);
      for (const y of [-.045,-.012,.021,.048]) box(pile,0xb8d8aa,0,y,.116,.217,.007,.003);
      box(pile,0xffcb63,0,0,0,.053,.15,.24);
      return pile;
    });
    const hand = new THREE.Group();
    root.add(hand);
    box(hand,0x273047,0,-.16,.16,.15,.39,.16);
    box(hand,0xd49572,0,.06,0,.15,.17,.18);
    box(hand,0xd49572,-.086,.095,-.015,.055,.12,.08).rotation.z = .42;
    for (let i = 0; i < 4; i++) box(hand,0xe6aa87,(i-1.5)*.037,.15,-.06,.033,.10,.085);
    root.updateMatrixWorld();
    const pos = root.localToWorld(new THREE.Vector3(.1,.16,1.66));
    const look = root.localToWorld(new THREE.Vector3(0,-.05,.2));
    return { f,root,door,bundles,hand,pos,look };
  });
  return {
    sync(snap: SimSnapshot) {
      let shot = null;
      for (const {f,root,door,bundles,hand,pos,look} of safes) {
        const view = snap.screen?.id === 'front_safe' && snap.screen.ref === f.id ? snap.screen : null;
        const guest = snap.peers.find(p => p.safeWork && pos.distanceToSquared(p.pos) < 10);
        const transfer = view?.transfer;
        const open = !!view || !!guest;
        root.visible = open || f.kind === 'auto_respray';
        door.rotation.y = open ? 1.88 : 0;
        let dirty = cashInFrontSafe(snap.career,f.id);
        if (view) shot = {pos,look};
        if (transfer && view?.front) dirty += transfer.progress * (transfer.taking ? -dirty : Math.min(view.front.left, snap.career.dirtyCash));
        const count = Math.min(20,Math.ceil(dirty * 20 / FRONT_DAILY_LAUNDER_CAP));
        const t = transfer?.progress ?? 0;
        hand.visible = !!transfer || (!view && !!guest?.safeWork && guest.safeWork !== 'open');
        hand.position.set(.25*Math.cos(t*12),-.5+.43*Math.abs(Math.sin(t*12)),.52);
        bundles.forEach((b,i) => { b.visible = i < count; });
      }
      return shot;
    },
    dispose() {
      for (const {root} of safes) scene.remove(root);
      cube.dispose();
      materials.forEach(m => m.dispose());
    }
  };
}
