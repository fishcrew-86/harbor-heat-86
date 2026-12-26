import * as THREE from 'three';
import { playGameSfx } from '../audio/sfxPlayer';
import type { ShopGlass } from '../sim/shopGlass';
import type { CityConfig, Vec3 } from '../data/types';
import { nightGlowSignature } from './atmosphere';
import { DrawnTogether } from './drawTogether';
import { BrokenGlass } from './brokenGlass';

const ZERO_MATRIX = new THREE.Matrix4().makeScale(0, 0, 0);
const STREAK_SHOW_DIST = 102;
const STREAK_HIDE_DIST = 110;

interface InstancedPaneRef {
  mesh: THREE.InstancedMesh;
  index: number;
}

interface CullableStreak {
  show: (on: boolean) => void;
  id: string;
  x: number;
  y: number;
  z: number;
  hiddenByDist: boolean;
  /** Light from the shop rather than glass: it stays when the window breaks */
  stays: boolean;
}

/** What makes two see-through surfaces look alike */
const seeThroughLook = (m: THREE.Material) => {
  const s = m as THREE.MeshStandardMaterial;
  return [s.color?.toArray(), s.emissive?.toArray(), s.emissiveIntensity, s.roughness, s.metalness, s.opacity, s.side, s.flatShading, s.vertexColors, s.map?.uuid, s.emissiveMap?.uuid,
    s.depthWrite, s.depthTest, s.fog, s.toneMapped, s.premultipliedAlpha, s.blending, s.blendSrc, s.blendDst, s.blendSrcAlpha, s.blendDstAlpha, s.alphaTest,
    s.polygonOffset, s.polygonOffsetFactor, s.polygonOffsetUnits, s.envMapIntensity, s.onBeforeCompile === THREE.Material.prototype.onBeforeCompile ? '' : s.uuid, nightGlowSignature(s)].join(',');
};

export class GlassFx {
  readonly panes: THREE.Object3D[] = [];
  private readonly bursts = new Map<string, number>();
  private readonly brokenIds = new Set<string>();
  private readonly instancedPanes = new Map<string, InstancedPaneRef[]>();
  private readonly instancedMeshes: THREE.InstancedMesh[] = [];
  private readonly sheets: DrawnTogether[] = [];
  private readonly cullableStreaks: CullableStreak[] = [];
  private readonly leftovers: BrokenGlass;
  private readonly chip = new THREE.Object3D();
  private readonly shards = new THREE.InstancedMesh(
    new THREE.TetrahedronGeometry(1), new THREE.MeshBasicMaterial({ color: 0xbcecff }), 384);

  constructor(scene: THREE.Scene, root: THREE.Object3D, city: CityConfig) {
    this.leftovers = new BrokenGlass(scene, city);
    this.register(root);
    this.shards.frustumCulled = false;
    this.shards.count = 0;
    scene.add(this.shards);
  }

  register(root: THREE.Object3D) {
    root.traverse(o => { if (o.userData.shopGlass) this.panes.push(o); });
  }

  /**
   * Collapse static opaque storefront glass boxes into InstancedMeshes and distance-cull
   * transparent glass reflection streaks without altering breaking or sound behavior.
   */
  optimizeStaticPanes(cityRoot: THREE.Object3D): void {
    cityRoot.updateMatrixWorld(true);
    const groups = new Map<string, { mat: THREE.Material; items: { mesh: THREE.Mesh; id: string; matrix: THREE.Matrix4 }[] }>();
    const keptPanes: THREE.Object3D[] = [];
    const pos = new THREE.Vector3();
    const seeThrough = new Map<string, THREE.Mesh[]>();
    const scaleMat = new THREE.Matrix4();

    for (const obj of this.panes) {
      const id = String(obj.userData.shopGlass);
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || (mesh as unknown as THREE.InstancedMesh).isInstancedMesh || Array.isArray(mesh.material)) {
        keptPanes.push(obj);
        continue;
      }
      const mat = mesh.material;
      if (mat.transparent) {
        const look = [mat.type, seeThroughLook(mat), mesh.receiveShadow, mesh.renderOrder, Object.keys(mesh.geometry.attributes).sort(), !!mesh.geometry.index].join('|');
        const alike = seeThrough.get(look);
        if (alike) alike.push(mesh);
        else seeThrough.set(look, [mesh]);
        continue;
      }
      if (!(mesh.geometry instanceof THREE.BoxGeometry) || !(mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshBasicMaterial)) {
        keptPanes.push(obj);
        continue;
      }
      const std = mat instanceof THREE.MeshStandardMaterial ? mat : null;
      const key = [
        mat.type,
        mat.color.getHexString(),
        std ? std.emissive.getHexString() : '-',
        std ? std.emissiveIntensity : '-',
        std ? std.roughness : '-',
        std ? std.metalness : '-',
        std ? std.flatShading : '-',
        nightGlowSignature(mat),
      ].join('|');
      const { width, height, depth } = mesh.geometry.parameters;
      scaleMat.makeScale(width, height, depth);
      const worldMat = new THREE.Matrix4().multiplyMatrices(mesh.matrixWorld, scaleMat);
      let g = groups.get(key);
      if (!g) {
        g = { mat, items: [] };
        groups.set(key, g);
      }
      g.items.push({ mesh, id, matrix: worldMat });
    }

    for (const [first, ...rest] of seeThrough.values()) {
      const list = [first, ...rest];
      const sheet = new DrawnTogether(cityRoot, first.material as THREE.Material, list.length, list.map((m) => m.geometry), first);
      this.sheets.push(sheet);
      for (const mesh of list) {
        mesh.getWorldPosition(pos);
        const i = sheet.add(mesh.geometry, mesh.matrixWorld);
        this.cullableStreaks.push({ show: (on) => sheet.show(i, on), id: String(mesh.userData.shopGlass), x: pos.x, y: pos.y, z: pos.z, hiddenByDist: false, stays: mesh.userData.glassGlow === true });
        mesh.removeFromParent();
      }
    }

    for (const g of groups.values()) {
      if (g.items.length < 2) {
        for (const item of g.items) keptPanes.push(item.mesh);
        continue;
      }
      const unitGeo = new THREE.BoxGeometry(1, 1, 1);
      const inst = new THREE.InstancedMesh(unitGeo, g.mat, g.items.length);
      inst.name = 'shopGlass-instanced';
      inst.castShadow = false;
      inst.receiveShadow = false;
      for (let i = 0; i < g.items.length; i++) {
        const item = g.items[i];
        inst.setMatrixAt(i, item.matrix);
        const list = this.instancedPanes.get(item.id) ?? [];
        list.push({ mesh: inst, index: i });
        this.instancedPanes.set(item.id, list);
        item.mesh.removeFromParent();
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingBox();
      inst.computeBoundingSphere();
      inst.matrixAutoUpdate = false;
      inst.matrixWorldAutoUpdate = false;
      cityRoot.add(inst);
      this.instancedMeshes.push(inst);
    }

    this.panes.length = 0;
    this.panes.push(...keptPanes);
  }

  update(glass: ShopGlass, time: number, listener: Vec3, viewer: Vec3 = listener) {
    const mesh = this.shards, chip = this.chip;
    let count = 0, volume = 0;
    for (const [id, p] of glass.broken) {
      if (!this.bursts.has(id)) {
        this.bursts.set(id, glass.historical.has(id) ? -Infinity : time);
        this.brokenIds.add(id);
        for (const pane of this.panes) if (pane.userData.shopGlass === id && !pane.userData.glassGlow) pane.visible = false;
        const refs = this.instancedPanes.get(id);
        if (refs) {
          for (const ref of refs) {
            ref.mesh.setMatrixAt(ref.index, ZERO_MATRIX);
            ref.mesh.instanceMatrix.needsUpdate = true;
          }
        }
        this.leftovers.add(p, this.panes);
        const distance = Math.hypot(p.x-listener.x, p.z-listener.z, p.y-listener.y);
        if (distance < 40 && !glass.historical.has(id)) volume = Math.max(volume, (1-distance/40)**2);
      }
      const t = time-this.bursts.get(id)!;
      const groundY = this.leftovers.show(p, t, viewer);
      if (t > 1.15) continue;
      const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
      for (let i=0; i<48 && count<mesh.instanceMatrix.count; i++) {
        const along = ((i*17%48)/48-0.5)*p.width + Math.sin(i*4)*t;
        const out = 0.09 + (0.45+i%9*0.27)*t;
        const floor = groundY+0.02;
        const y = p.y+((i*31%47)/47-0.5)*p.height + (i%8)*0.34*t - 4.9*t*t;
        if (y < floor) continue;
        chip.position.set(p.x+c*along+s*out, y, p.z-s*along+c*out);
        chip.rotation.set(i+t*9, i*2+t*13, 4*i+t*5);
        chip.scale.set(0.04+i%4*0.015, 0.07+i%7*0.025, 0.009);
        chip.updateMatrix();
        mesh.setMatrixAt(count++, chip.matrix);
      }
    }
    for (const st of this.cullableStreaks) {
      if (this.brokenIds.has(st.id) && !st.stays) {
        st.show(false);
        continue;
      }
      const dist = Math.hypot(viewer.x - st.x, viewer.y - st.y, viewer.z - st.z);
      if (st.hiddenByDist) {
        if (dist <= STREAK_SHOW_DIST) {
          st.hiddenByDist = false;
          st.show(true);
        }
      } else if (dist > STREAK_HIDE_DIST) {
        st.hiddenByDist = true;
        st.show(false);
      }
    }
    // Both leaves can break on the same impact.
    if (volume) playGameSfx('shop_glass', volume);
    mesh.count = count;
    if (count) mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    for (const sheet of this.sheets) sheet.dispose();
    for (const inst of this.instancedMeshes) {
      inst.geometry.dispose();
      inst.dispose();
    }
    this.leftovers.dispose();
    this.shards.geometry.dispose();
    this.shards.material.dispose();
    this.shards.dispose();
  }
}
