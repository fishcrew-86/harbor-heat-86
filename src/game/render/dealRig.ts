import * as THREE from 'three';
import { playGameSfx } from '../audio/sfxPlayer';
import { resolveCityPlacementVec3 } from '../data/sites';
import type { GameSimulation } from '../sim/simulation';
import { createAgentRig, reachWithArm, type AgentRig } from './entityMeshes';

export function createDealRig(scene: THREE.Scene, sim: GameSimulation) {
  const root = new THREE.Group(), counter = new THREE.Group(), cash = new THREE.Group();
  scene.add(root);
  root.add(counter, cash);
  root.visible = false;
  const desk = sim.city.props.find(p => p.id === 'fnc_desk');
  const al = createAgentRig(0x2a2420, 0x8f2d26);
  if (desk) {
    al.root.position.set(desk.x, desk.baseY + 0.07, desk.z - 0.92);
    al.leftArm.rotation.x = al.rightArm.rotation.x = -0.35;
    scene.add(al.root);
  }
  const van = createAgentRig(0x3e3130, 0xee9656);
  counter.add(van.root);
  van.root.position.set(0, 0.07, -0.92);
  function box(parent: THREE.Object3D, color: number, x: number, y: number, z: number, w: number, h: number, d: number) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), new THREE.MeshStandardMaterial({ color }));
    m.position.set(x,y,z);
    parent.add(m);
    return m;
  }
  box(counter, 0x704027, 0, 1.02, 0, 2, 0.1, 1);
  box(root, 0xe6ac59, 0, 1.085, 0, 1.6, 0.02, 0.9);
  box(root, 0x173f43, 0, 1.098, 0, 1.57, 0.01, 0.87);
  const cases = Array.from({length: 5}, () => {
    const g = new THREE.Group();
    root.add(g);
    box(g,0x312944,0,0,0,0.38,0.14,0.27);
    box(g,0x9584b9,0,0,0,0.385,0.018,0.275);
    for (const x of [-0.13,0.13]) box(g,0xffbd4b,x,0,0.139,0.04,0.06,0.01);
    box(g,0xfccc79,0,0.071,0,0.15,0.004,0.06);
    return g;
  });
  const stacks = Array.from({length: 9}, (_, i) => {
    const g = new THREE.Group();
    cash.add(g);
    g.position.set(0.21 + (i%3)*0.17, 1.105, -0.2 + Math.floor(i/3)*0.13);
    box(g,0x98b885,0,0.04,0,0.155,0.08,0.1);
    box(g,0xffdf89,0,0.04,0,0.04,0.083,0.103);
    return g;
  });
  const label = document.createElement('canvas');
  label.width = 512;
  label.height = 144;
  const ctx = label.getContext('2d')!, texture = new THREE.CanvasTexture(label);
  texture.colorSpace = THREE.SRGBColorSpace;
  const band = new THREE.Mesh(new THREE.PlaneGeometry(0.57,0.16),new THREE.MeshBasicMaterial({map:texture}));
  cash.add(band);
  band.position.set(0.36,1.17,0.26);
  band.rotation.x = -1;
  let last = 0, prior: AgentRig | undefined;
  return {
    sync() {
      const active = sim.screens.open?.id === 'fence';
      const bid = active ? sim.screens.fenceNews() : [...sim.roomSync.peers.values()].find(p => p.deal)?.deal;
      const truck = active ? sim.screens.open?.ref === 'tunnel_truck' : bid?.truck;
      root.visible = !!(active || bid);
      if (!root.visible && !prior) { last = 0; return null; }
      const clerk = truck ? van : al;
      if (prior && (!root.visible || prior !== clerk)) {
        prior.head.rotation.set(0,0,0);
        for (const arm of [prior.leftArm, prior.rightArm]) {
          arm.rotation.set(-0.35,0,0);
          arm.userData.elbow.quaternion.identity();
        }
        prior = undefined;
      }
      if (!root.visible) { last = 0; return null; }
      if (truck) {
        const spot = resolveCityPlacementVec3(sim.city, 'tunnel_truck');
        root.position.set(spot.x,spot.y,spot.z - 1.3);
      } else if (desk) root.position.set(desk.x,desk.baseY,desk.z);
      counter.visible = !!truck;
      const lift = Math.sin(Math.PI * (bid?.lift ?? 0) / 0.85);
      const mood = bid?.mood ?? 0;
      if (clerk) {
        prior = clerk;
        clerk.head.rotation.set(0.13 + lift * 0.4, mood < 0 ? 0.32 : -lift * 0.22, mood * 0.115);
        reachWithArm(clerk.rightArm, new THREE.Vector3(-0.26,1.19 + lift * 0.31,0.55), new THREE.Vector3(-1,-1,0));
        reachWithArm(clerk.leftArm, new THREE.Vector3(0.28,1.14 + 0.1 * mood,0.49), new THREE.Vector3(1,-1,0));
      }
      cases.forEach((g,i) => {
        g.visible = i < (bid?.count ?? 0);
        g.position.set(-0.3, 1.18 + i * 0.15 + lift * 0.31, -0.06 - lift * 0.28);
        g.rotation.set(lift * 0.4, -0.15 - lift * 0.4, 0);
      });
      // Keep the exact payable amount visible whenever quick acceptance is available.
      cash.visible = !!bid;
      if (bid && last !== bid.cash) {
        if (active) playGameSfx(mood > 0 ? 'fence_hmm' : 'fence_huff');
        last = bid.cash;
        stacks.forEach((g,i) => { g.visible = i < Math.ceil(last / 2000); });
        ctx.fillStyle = '#fff0bf';
        ctx.fillRect(0,0,512,144);
        ctx.fillStyle = '#183e30';
        ctx.textAlign = 'center';
        ctx.font = 'bold 100px monospace';
        ctx.fillText('$' + last.toLocaleString(),256,107,480);
        texture.needsUpdate = true;
      }
      if (!active) return null;
      return { pos: root.position.clone().add(new THREE.Vector3(0,2.06,1.32)),
        look: root.position.clone().add(new THREE.Vector3(0,1.32,-0.06)) };
    },
    dispose() {
      root.add(al.root);
      root.removeFromParent();
      root.traverse(m => {
        if (m instanceof THREE.Mesh) {
          m.geometry.dispose();
          if (!Array.isArray(m.material)) m.material.dispose();
        }
      });
      texture.dispose();
    },
  };
}
