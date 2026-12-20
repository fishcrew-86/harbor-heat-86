import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import rodUrl from '../../assets/models/rod.glb?url';
import type { Fishing } from '../sim/fishing';
import { reachWithArm, type AgentRig } from './entityMeshes';

export function createFishingRig(scene: THREE.Scene, waterY: number) {
  const rod = new THREE.Group();
  const points = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({ color: 0xfff5c5 }));
  line.frustumCulled = false;
  const float = new THREE.Mesh(new THREE.SphereGeometry(.105, 10, 6),
    new THREE.MeshBasicMaterial({ color: 0xff572f }));
  const tackle = new THREE.Group();
  tackle.add(line, float);
  scene.add(tackle);
  let loading = false;
  return {
    sync(rig: AgentRig, cast: Fishing['cast']) {
      rod.visible = tackle.visible = !!cast;
      if (!cast) return;
      if (!loading) {
        loading = true;
        void new GLTFLoader().loadAsync(rodUrl).then(asset => rod.add(asset.scene));
      }
      if (rod.parent !== rig.root) rig.root.add(rod);
      const { age, bite } = cast;
      const hooked = age >= bite;
      const swing = Math.min(1, age / .55);
      rod.position.set(-.28, 1.17, .42);
      rod.rotation.x = -1.45 + 1.22 * swing - (hooked ? .18 + .09 * Math.sin(age * 16) : 0);
      rig.body.updateMatrix();
      const grip = rod.position.clone().applyMatrix4(rig.body.matrix.clone().invert());
      reachWithArm(rig.rightArm, grip, new THREE.Vector3(-1, -1, -.5));
      reachWithArm(rig.leftArm, grip.clone().add(new THREE.Vector3(.14,-.05,.13)), new THREE.Vector3(1,-1,-.5));
      const tip = rod.localToWorld(points[0].set(0, 0, 2.22));
      const flight = Math.min(1, Math.max(0, (age - .3) / .75));
      const end = rig.root.localToWorld(points[2].set(-.28, 0, 9));
      end.y = waterY + (hooked ? .09 * Math.sin(age * 18) : .08 + .03 * Math.sin(age * 3));
      end.lerp(tip, 1 - flight);
      end.y += 5 * flight * (1 - flight);
      float.position.copy(end);
      points[1].lerpVectors(tip, end, .5).y -= hooked ? 0 : .32 * flight;
      line.geometry.setFromPoints(points);
    },
    dispose() {
      line.geometry.dispose();
      line.material.dispose();
      float.geometry.dispose();
      float.material.dispose();
    },
  };
}
