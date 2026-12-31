import * as THREE from 'three';
import alarmUrl from '../../assets/models/alarmBox.glb?url';
import type { AlarmWires, Site } from '../sim/wirePanel';
import { WireRig } from './alarmWires';
import { prop } from './heistRigs';

/** The alarm box on its wall: a lid that hangs open once someone has been in it, its wires, and a lamp that says how bad things are */
export class AlarmRig {
  readonly root: THREE.Group;
  private lid?: THREE.Object3D;
  private readonly wires = new WireRig();
  private readonly lamp = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff2a1a }));

  constructor() {
    this.root = prop(alarmUrl, (m) => { this.lid = m.getObjectByName('lid'); });
    this.root.add(this.wires.root, this.lamp);
    this.lamp.position.set(0.14, 0.285, 0.07);
  }

  /** `play` is told what to sound here */
  update(time: number, dt: number, at: { x: number; y: number; z: number; yaw: number }, seed: number, site: Site, alarm: AlarmWires, alert: boolean, play: (id: string, loud?: number) => void): void {
    this.root.position.set(at.x, at.y, at.z);
    this.root.rotation.y = at.yaw;
    const open = alarm.lid || alarm.cut;
    if (this.lid) {
      if (open && this.lid.rotation.y > -0.01 && this.wires.known(seed, site)) play('gem_drill_fit', 0.4);
      this.lid.rotation.y += ((open ? -2.1 : 0) - this.lid.rotation.y) * (1 - Math.exp(-dt * 9));
    }
    this.wires.root.visible = !this.lid || this.lid.rotation.y < -0.002;
    const news = this.wires.update(dt, seed, site, alarm);
    if (news) play('gem_snip');
    if (news === 'wrong') play('panel_zap');
    this.lamp.visible = !alarm.cut && (alert ? time % 0.4 < 0.2 : time % 2 < 1.7);
  }
}
