import { readFileSync } from 'node:fs';
import { CREW_JOINTS, CREW_LOOKS, crewColor, crewLookIndex, type CrewPaint } from '../render/crewLooks';
import { HARBOR_CITY } from '../data/harborCity';
import { easeStance, lightItemPos, plantedFoot, poseTorso, SPRINT_SPEED, STAND, stepRound, stridePhase, WALK_SPEED, WAIST, walkBob, walkPose, legHeading, type Feet, type Hands } from '../render/crewPose';
import type { AgentState } from '../data/types';
import { stepAgentOnFoot } from '../sim/agentPhysics';
import { createItem, stepWorldItems } from '../sim/itemSystem';
import { GameSimulation } from '../sim/simulation';
import { PoseInterpolator } from '../render/poseInterpolation';
import * as THREE from 'three';

/** Crew character scenarios (#341): looks, model files and poses. Run with the rest in scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const at = (speed: number, hands: Hands = 'free', phase = Math.PI / 2, time = 0) => walkPose({ phase, speed, hands, time });

interface Gltf {
  scenes: { nodes: number[] }[];
  nodes: { name: string; mesh: number; translation?: number[]; rotation?: number[]; scale?: number[] }[];
  meshes: { primitives: { indices: number; attributes: { POSITION: number } }[] }[];
  accessors: { count: number; min?: number[]; max?: number[] }[];
  materials: { name: string }[];
}

export const crewScenarios: { name: string; run: () => void }[] = [
  {
    name: 'crew: the legs run the way you move, not the way you face (#946)',
    run: () => {
      const east = legHeading(0, 5, 0), west = legHeading(0, -5, 0);
      expect(east.turn > 1 && !east.back && west.turn < -1 && !west.back, `a strafe should turn the legs sideways: ${east.turn}, ${west.turn}`);
      const reverse = legHeading(0, 0, -5);
      expect(reverse.back && Math.abs(reverse.turn) < 0.01, 'backing up strides in reverse, facing ahead');
      expect(legHeading(0, 0, 5).turn === 0 && legHeading(1, 0, 0).turn === 0, 'straight ahead and standing still leave the legs square');
    },
  },
  {
    name: 'crew: every starter bay has its own look',
    run: () => {
      const seen = [1, 2, 3, 4, 5, 6, 7, 8].map((b) => JSON.stringify(CREW_LOOKS[crewLookIndex(b)]));
      expect(new Set(seen).size === 8, 'bays 1 to 8 must all look different');
      expect(new Set(CREW_LOOKS.slice(0, 6).map((l) => l.model)).size === 6, 'the first six use six bodies');
    },
  },
  {
    name: 'crew: odd bay numbers still get a look',
    run: () => {
      expect(crewLookIndex(9) === 0 && crewLookIndex(16) === 7, 'bays past 8 repeat');
      for (const bad of [0, -3, NaN, 2.5]) expect(CREW_LOOKS[crewLookIndex(bad)], `bay ${bad} needs a look`);
    },
  },
  {
    name: 'crew: clothes are light enough to see on a dark road',
    run: () => {
      const light = (hex: number) => [0.2126, 0.7152, 0.0722].reduce((sum, w, i) => sum + w * (((hex >> (16 - 8 * i)) & 255) / 255) ** 2.2, 0);
      CREW_LOOKS.forEach((look, i) => {
        for (const part of ['top', 'trousers', 'shoe'] as const) expect(light(look.paint[part]) >= 0.12, `look ${i + 1}: ${part} is too dark (${light(look.paint[part]).toFixed(3)})`);
      });
    },
  },
  {
    name: 'crew: model files fit the rig and the limits',
    run: () => {
      for (const look of CREW_LOOKS.slice(0, 6)) {
        const file = `crew_${look.model}.glb`;
        const bytes = readFileSync(new URL(`../../assets/models/${file}`, import.meta.url));
        expect(bytes.length <= 300 * 1024, `${file} is over 300 KB`);
        const gltf: Gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
        const parts = gltf.scenes[0].nodes.map((i) => gltf.nodes[i]);
        const names = parts.map((n) => n.name);
        expect(names.sort().join() === Object.keys(CREW_JOINTS).sort().join(), `${file} parts: ${names}`);
        for (const { name, translation = [0, 0, 0], rotation, scale } of parts) {
          const off = Math.max(...CREW_JOINTS[name].map((v, i) => Math.abs(v - translation[i])));
          expect(off < 0.001 && !rotation && !scale, `${file} ${name} is not on its joint: ${translation}`);
        }
        const reach = (name: string, side: 'min' | 'max') => {
          const node = parts.find((n) => n.name === name)!;
          return Math[side](...gltf.meshes[node.mesh].primitives.map((p) => gltf.accessors[p.attributes.POSITION][side]![0])) + CREW_JOINTS[name][0];
        };
        expect(reach('torso', 'max') > reach('upper_arm_l', 'min'), `${file}: daylight between the shoulder and the arm`);
        const triangles = gltf.meshes.flatMap((m) => m.primitives).reduce((n, p) => n + gltf.accessors[p.indices].count / 3, 0);
        expect(triangles <= 5000, `${file} has ${triangles} triangles`);
        for (const { name } of gltf.materials) expect(Number.isInteger(crewColor(look, name as CrewPaint)), `${file} has an unknown paint "${name}"`);
      }
    },
  },
  {
    name: 'crew: elbows bend more in a run than a walk',
    run: () => {
      expect(at(7).elbowR < at(2).elbowR && at(2).elbowR < 0, 'running bends the elbow further forward');
      expect(at(7).elbowR >= -2, 'never folds through the upper arm');
      expect(at(WALK_SPEED).elbowR > -0.6, `a walk keeps the arms relaxed, not pumping: ${at(WALK_SPEED).elbowR}`);
      expect(at(SPRINT_SPEED).elbowR < -1.2, `a sprint pumps them: ${at(SPRINT_SPEED).elbowR}`);
    },
  },
  {
    name: 'crew: shoulders turn against the hips, and stay square with full hands',
    run: () => {
      expect(at(2).torsoYaw > 0 && at(2).hipsYaw < 0, 'right shoulder leads while the right leg is back');
      for (const h of ['light', 'bulk', 'gun_low', 'gun_aim'] as const) expect(at(7, h).torsoYaw === 0, `${h} keeps the torso square`);
      for (const h of ['bulk', 'gun_aim'] as const) expect(at(7, h).elbowL === 0 && at(7, h).elbowR === 0, `${h} keeps straight arms`);
    },
  },
  {
    name: 'crew: the leg coming forward bends, and a sprint leans in',
    run: () => {
      // at half a stride both legs pass under the hips: the right one is coming forward, the left one carries the weight
      const pass = at(WALK_SPEED, 'free', Math.PI);
      expect(pass.kneeR > 0.4 && pass.kneeL < 0.15, `right knee lifts, left stays firm: ${pass.kneeR}, ${pass.kneeL}`);
      expect(at(SPRINT_SPEED, 'free', Math.PI).kneeR > pass.kneeR + 0.3, 'a sprint lifts the knee higher');
      expect(at(WALK_SPEED, 'free', 1.5 * Math.PI).kneeR < 0.15, 'the leg is straight as it lands');
      expect(at(SPRINT_SPEED).lean > at(WALK_SPEED).lean + 0.08, 'a sprint leans forward');
      expect(at(WALK_SPEED, 'free', 0).sway > 0 && at(WALK_SPEED, 'free', Math.PI).sway < 0, 'the weight moves over the leg on the ground');
      for (const p of [0, Math.PI]) expect(at(WALK_SPEED, 'free', p).shoulders * at(WALK_SPEED, 'free', p).sway < 0, 'the shoulders tip back against the sway');
      const still = at(0, 'free', Math.PI);
      expect([still.kneeL, still.kneeR, still.lean, still.sway, still.shoulders].every((v) => Math.abs(v) < 1e-9), 'stands straight');
      for (const h of ['bulk', 'gun_low', 'gun_aim'] as const) expect(at(SPRINT_SPEED, h, 0).sway === 0 && at(SPRINT_SPEED, h).lean === at(6, h).lean, `${h} stays steady`);
    },
  },
  {
    name: 'crew: the waist stays joined and the hips sway only a little as they walk',
    run: () => {
      const body = new THREE.Group();
      const torso = new THREE.Group();
      body.add(torso);
      const waist = (part: THREE.Object3D) => part.localToWorld(new THREE.Vector3(0, WAIST, 0));
      for (const speed of [WALK_SPEED, SPRINT_SPEED]) {
        let split = 0;
        let sway = 0;
        for (let i = 0; i < 24; i++) {
          const pose = at(speed, 'free', (i / 24) * Math.PI * 2);
          body.rotation.z = pose.sway;
          poseTorso(torso, pose);
          body.updateMatrixWorld(true);
          split = Math.max(split, waist(torso).distanceTo(waist(body)));
          sway = Math.max(sway, Math.abs(waist(body).x));
        }
        expect(split < 0.005, `at ${speed} m/s the chest slides ${(split * 100).toFixed(1)} cm off the hips`);
        expect(sway < 0.02, `at ${speed} m/s the hips sway ${(sway * 100).toFixed(1)} cm each way`);
      }
    },
  },
  {
    name: 'crew: a walk has no jerks, in the body, knees or elbows',
    run: () => {
      const n = 720;
      for (const speed of [WALK_SPEED, SPRINT_SPEED]) {
        const parts: Record<string, (phase: number) => number> = {
          body: walkBob, knee: (p) => at(speed, 'free', p).kneeR, elbow: (p) => at(speed, 'free', p).elbowR,
        };
        for (const [part, f] of Object.entries(parts)) {
          const v = Array.from({ length: n }, (_, i) => f((i / n) * Math.PI * 2));
          const range = Math.max(...v) - Math.min(...v);
          // the sharpest change of speed within half a degree of the stride, as a share of the whole movement
          const jerk = Math.max(...v.map((y, i) => Math.abs(v[(i + 1) % n] - 2 * y + v[(i + n - 1) % n]))) / range;
          expect(jerk < 0.0004, `the ${part} jerks at ${speed} m/s: ${jerk.toFixed(5)}`);
        }
      }
    },
  },
  {
    name: 'crew: steps come at a natural rate, and the bounce is gentler than gravity',
    run: () => {
      for (const [speed, most] of [[WALK_SPEED, 2.8], [SPRINT_SPEED, 4.3]]) {
        const me: AgentState = { ...new GameSimulation().getLocalAgent(), vehicleId: null, walkPhase: 0, grounded: true };
        const yaw = me.yaw;
        me.vel = { x: Math.sin(yaw) * speed, y: 0, z: Math.cos(yaw) * speed };
        stepAgentOnFoot(me, { throttle: 1, steer: 0, strafe: 0, lookDeltaX: 0, lookDeltaY: 0, sprint: speed === SPRINT_SPEED }, HARBOR_CITY, [], 1 / 60);
        const perSecond = stridePhase(me.walkPhase) * 60;
        expect(perSecond > 0 && perSecond / Math.PI < most, `${(perSecond / Math.PI).toFixed(1)} steps a second at ${speed} m/s`);
        const d = 0.01;
        const pull = Math.max(...Array.from({ length: 360 }, (_, i) => Math.abs(walkBob(i * d + d) - 2 * walkBob(i * d) + walkBob(i * d - d)) / d ** 2)) * perSecond ** 2;
        expect(pull < 9.8, `the body bounces at ${(pull / 9.8).toFixed(1)} g at ${speed} m/s`);
      }
    },
  },
  {
    name: 'crew: legs and arms move smoothly between game steps, like the body',
    run: () => {
      const me = { ...new GameSimulation().getLocalAgent(), walkPhase: 1 };
      const poses = new PoseInterpolator();
      poses.capture([], [me]);
      poses.alpha = 0.25;
      const drawn = poses.agent({ ...me, walkPhase: 1.2 }).walkPhase;
      expect(Math.abs(drawn - 1.05) < 1e-9, `a quarter of the way from 1 to 1.2 should be 1.05, drawn at ${drawn}`);
    },
  },
  {
    name: 'crew: a light item is drawn where the game holds it',
    run: () => {
      const sim = new GameSimulation();
      const me = { ...sim.getLocalAgent(), yaw: 1.1, vehicleId: null };
      const item = createItem('cash_dirty', { ...me.pos });
      item.holderId = me.id;
      stepWorldItems([item], [me], HARBOR_CITY, 1 / 60);
      const p = lightItemPos(me);
      expect(Math.hypot(p.x - item.pos.x, p.y - item.pos.y, p.z - item.pos.z) < 1e-6, `drawn at ${JSON.stringify(p)}, held at ${JSON.stringify(item.pos)}`);
    },
  },
  {
    name: 'crew: breathes only when standing with free hands',
    run: () => {
      expect(at(0, 'free', 0, 1).breath !== at(0, 'free', 0, 2).breath, 'idle breath moves');
      expect(at(7, 'free', 0, 1).breath === 0 && at(0, 'gun_aim', 0, 1).breath === 0, 'no breath while running or aiming');
    },
  },
  {
    name: 'crew: they ease into a relaxed stance with both feet on the ground (#551)',
    run: () => {
      let k = 0;
      let frames = 0;
      while (k < 1 && frames < 120) {
        const next = easeStance(k, true, 1 / 60);
        expect(next > k && next - k < 0.1, `no snap into the stance: ${k} to ${next}`);
        k = next;
        frames++;
      }
      expect(k === 1 && frames < 60, 'settled within a second');
      expect(easeStance(1, false, 1 / 60) < 1 && easeStance(1, false, 1) === 0, 'leaves it when setting off');
      for (const { forward, out, knee } of [STAND.slackLeg, STAND.firmLeg]) {
        // hip to knee to the sole, as the rig bends them
        const lift = 0.86 - (0.42 * Math.cos(forward) + 0.44 * Math.cos(forward - knee)) * Math.cos(out);
        expect(lift >= 0 && lift < 0.012, `a foot hangs ${(lift * 100).toFixed(1)} cm off the ground`);
      }
    },
  },
  {
    name: 'crew: turning on the spot, they step round instead of sliding (#551)',
    run: () => {
      for (const rate of [-2.6, 1.2, 2.6]) {
        const feet: Feet = { left: 0, right: 0, stepping: 0, t: 0 };
        let yaw = 0;
        let steps = 0;
        const at = (side: 1 | -1) => {
          const { forward, left } = plantedFoot(side, side === 1 ? feet.left : feet.right);
          const x = side * 0.17 + left * 0.86;
          const z = 0.04 + forward * 0.86;
          return { x: x * Math.cos(yaw) + z * Math.sin(yaw), z: z * Math.cos(yaw) - x * Math.sin(yaw) };
        };
        for (let i = 0; i < 180; i++) {
          const was = [at(1), at(-1)];
          const stepping = feet.stepping;
          const turn = i < 120 ? rate / 60 : 0;
          yaw += turn;
          stepRound(feet, turn, 1 / 60);
          if (feet.stepping && !stepping) steps++;
          const now = [at(1), at(-1)];
          ([1, -1] as const).forEach((side, f) => {
            const slid = Math.hypot(now[f].x - was[f].x, now[f].z - was[f].z);
            if (side !== feet.stepping && side !== stepping) expect(slid < 0.002, `a planted foot slides ${(slid * 100).toFixed(1)} cm in a frame at ${rate} rad/s`);
          });
          const apart = Math.hypot(now[0].x - now[1].x, now[0].z - now[1].z);
          expect(apart > 0.2, `the feet come within ${(apart * 100).toFixed(0)} cm of each other`);
        }
        expect(steps >= 4, `only ${steps} steps`);
        expect(Math.abs(feet.left) < 0.09 && Math.abs(feet.right) < 0.09, 'the feet end up under the body');
      }
    },
  },
];
