import * as THREE from 'three';
import type { VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { VehicleRig } from './entityMeshes';
import { CRAFT_FAR, createFarCar } from './farCar';
import { crewPaint, mountVehicleModel } from './vehicleModels';

const { clamp } = THREE.MathUtils;

/**
 * A low-poly 1980s high-wing bush plane (#255), modelled in Blender (#306): cream with stripes in the crew colour, a
 * radial engine, a cargo door, and a strut-braced wing. The propeller spins with the engine, the rudder, ailerons and
 * elevators follow the controls, and the wheels roll. The rig's origin is on the ground under the main wheels, nose
 * along +z.
 */
export function createPlaneRig(v: Pick<VehicleState, 'archetype' | 'color' | 'accentColor'>): VehicleRig {
  const L = VEHICLE_ARCHETYPES[v.archetype].length;
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const skin = new THREE.MeshStandardMaterial({ color: 0xebe5d3, roughness: 0.5, metalness: 0.2, flatShading: true });

  // at speed the propeller blurs into a faint disc, rather than blades that seem to stand still or turn backwards
  const blur = new THREE.Mesh(new THREE.CircleGeometry(1.15, 48), new THREE.MeshBasicMaterial({ color: 0x3a3f47, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
  blur.position.set(0, 1.45, 4.3);
  blur.visible = false;
  body.add(blur);

  let animate: VehicleRig['animate'];
  const rig: Pick<VehicleRig, 'far'> = {}; // filled in once the model has loaded
  mountVehicleModel('plane', root, body, crewPaint(skin, v.accentColor, 1.3), [1.3, 2.3, L * 0.9], (part) => {
    const [prop, rudder, elevator, left, right] = ['prop', 'rudder', 'elevator', 'aileron_l', 'aileron_r'].map(part);
    const wheels = [part('wheel_l'), part('wheel_r')];
    let last = { t: 0, spin: 0, pitch: 0 };
    animate = (s, t) => {
      const dt = t - last.t;
      if (dt <= 0) return;
      const ease = 1 - Math.exp(-10 * dt);
      const steer = clamp(s.steerAngle, -1, 1);
      prop.rotation.z = s.wheelSpin;
      const rate = (s.wheelSpin - last.spin) / dt; // radians a second
      blur.material.opacity += (clamp((rate - 25) / 50, 0, 1) * 0.2 - blur.material.opacity) * ease;
      blur.visible = blur.material.opacity > 0.01;
      // turning right: the rudder swings right, the right aileron lifts and the left one drops
      rudder.rotation.y = steer * 0.4;
      right.rotation.x = steer * 0.35;
      left.rotation.x = -steer * 0.35;
      const noseUp = (last.pitch - s.pitch) / dt;
      elevator.rotation.x += (clamp(noseUp * 0.8, -0.4, 0.4) - elevator.rotation.x) * ease;
      if (s.grounded) for (const w of wheels) w.rotation.x += (s.speed / 0.42) * dt;
      last = { t, spin: s.wheelSpin, pitch: s.pitch };
    };
    rig.far = createFarCar(root, body, part('body').parent, [prop, rudder, elevator, left, right, ...wheels], skin, CRAFT_FAR);
  }, ['prop', 'rudder', 'elevator', 'aileron_l', 'aileron_r', 'wheel_l', 'wheel_r']);

  const smokeMesh = new THREE.Mesh(new THREE.SphereGeometry(0.5, 6, 4), new THREE.MeshBasicMaterial({ color: 0x555555, transparent: true, opacity: 0.5 }));
  smokeMesh.visible = false;
  root.add(smokeMesh);
  const ramBumperMesh = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01));
  ramBumperMesh.visible = false;
  const cargoAnchor = new THREE.Group();
  cargoAnchor.position.set(0, 0.85, -L * 0.1);
  body.add(cargoAnchor);
  return Object.assign(rig, {
    root, bodyGroup: body, frontWheelPivots: [], wheelMeshes: [], smokeMesh, trunkPivot: new THREE.Group(), rearDoors: [], ramBumperMesh,
    chassisMat: skin, cargoAnchor, cargoStyle: 'lid' as const,
    exhaustLocal: new THREE.Vector3(0.42, 0.84, 2.65),
    rearWheelLocal: [new THREE.Vector3(-1.12, 0, L * 0.27), new THREE.Vector3(1.12, 0, L * 0.27)],
    animate: (s: VehicleState, t: number) => animate?.(s, t),
  });
}
