import { buildDoorColliders, doorInReach, stepDoors, type DoorBody } from '../sim/doors';
import type { SolidBox } from '../sim/math';
import { SHUTTER, Shutters, shutterErrors, type ShutterSet } from '../sim/shutters';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const wall = (id: string, minX: number, maxX: number, minZ: number, maxZ: number): SolidBox => ({ id, minX, maxX, minZ, maxZ, minY: 0, maxY: 4 });
/** Two halls, one above the other on the plan, with two openings between them: the direct one has a shutter, the far one never does */
const HALLS: SolidBox[] = [
  wall('n', -10, 10, -8.2, -8), wall('s', -10, 10, 8, 8.2), wall('w', -10.2, -10, -8, 8), wall('e', 10, 10.2, -8, 8),
  wall('mid_w', -10, -1.5, -0.1, 0.1), wall('mid_e', 1.5, 7.5, -0.1, 0.1),
];
const SET: ShutterSet = {
  buildingId: 'test_halls',
  shutters: [{ id: 'shutter_0', label: 'security shutter', x: 0, z: 0, baseY: 0, nx: 0, nz: 1, width: 3, height: 3 }],
  crowbar: { x: -8, y: 0, z: 6 }, // synthetic fixture
  way: { from: { x: 0, y: 0, z: 5 }, to: { x: 0, y: 0, z: -5 } }, // synthetic fixture
};
const AT = { x: 0, y: 0, z: 1 };
const TICK = 1 / 60;
/** Read fresh each time: stepping changes it between checks */
const openness = (s: Shutters): number => s.doors[0].open;

function run(s: Shutters, sec: number, each: () => void = () => {}, bodies: DoorBody[] = []): void {
  for (let t = 0; t < sec; t += TICK) {
    each();
    s.step(TICK);
    stepDoors(s.doors, [], bodies, TICK);
  }
}

export const shutterScenarios: { name: string; run: () => void }[] = [
  {
    name: 'security shutters (#860): they stay up until the alarm rings, then come down and block the way',
    run: () => {
      const s = new Shutters(SET);
      run(s, 30);
      expect(openness(s) === 1 && !buildDoorColliders(s.doors).length && !s.near(AT) && !s.prompt(AT, []), 'with no alarm the way stays open');
      s.ring();
      run(s, 3);
      expect(openness(s) === 0 && buildDoorColliders(s.doors).length === 1, 'the alarm should bring it down');
      const user = { pos: AT, yaw: Math.PI, speed: 0, driving: false, ownsBuildingId: SET.buildingId, hasAccess: () => true };
      expect(!doorInReach(s.doors, user), 'it has no button');
      stepDoors(s.doors, [user], [], TICK);
      expect(openness(s) === 0, 'and no keycard or owner opens it');
      expect(s.prompt(AT, [])?.includes('crowbar or a drill'), 'the prompt should say what opens it');
    },
  },
  {
    name: 'security shutters (#860): one never comes down on someone standing under it',
    run: () => {
      const s = new Shutters(SET);
      s.ring();
      run(s, 5, undefined, [{ pos: { x: 0, y: 0, z: 0 }, radius: 0.4 }]);
      expect(openness(s) > 0.9, `it should wait for them, but it is at ${openness(s)}`);
      run(s, 5);
      expect(openness(s) === 0, 'and drop once they step clear');
    },
  },
  {
    name: 'security shutters (#860): a crowbar is slow and quiet, a drill is quicker, loud and busy, and forced ones stay up',
    run: () => {
      const s = new Shutters(SET), id = 'shutter_0';
      s.ring();
      run(s, 3);
      run(s, SHUTTER.prySec / 2, () => s.pry(id, TICK));
      run(s, 5);
      expect(Math.abs(s.state[id].forced - 0.5) < 0.01, `letting go keeps the work done: ${s.state[id].forced}`);
      expect(s.noises([id])[0].range === SHUTTER.pryNoise && !s.noises().length, 'prying is heard only close by, and only while you pry');
      run(s, SHUTTER.prySec / 2 + 0.1, () => s.pry(id, TICK));
      run(s, 3);
      expect(openness(s) === 1 && !s.near(AT), 'the crowbar should have it up');
      s.ring();
      run(s, 3);
      expect(openness(s) === 1, 'a forced shutter does not come down again');

      s.reset();
      expect(!s.fit(id, 'me'), 'there is nothing to drill while it is up');
      s.ring();
      run(s, 3);
      expect(s.fit(id, 'me') && s.drilling('me') && !s.drilling('friend') && !s.fit(id, 'friend'), 'my drill is busy on it, and one is enough');
      expect(s.noises()[0].range === SHUTTER.drillNoise && SHUTTER.drillNoise > SHUTTER.pryNoise, 'a drill carries further than a crowbar');
      const shared = new Shutters(SET);
      shared.load(structuredClone(s.state));
      run(s, SHUTTER.drillSec + 0.1);
      run(shared, SHUTTER.drillSec + 0.1);
      expect(SHUTTER.drillSec < SHUTTER.prySec && !s.state[id].dropped && !s.drilling('me'), 'the drill works alone and is free again after');
      expect(JSON.stringify(shared.state) === JSON.stringify(s.state), 'a friend or a reload carries on from the same state');
    },
  },
  {
    name: 'security shutters (#860): the check catches a building with no way round or a crowbar out of reach',
    run: () => {
      expect(!shutterErrors(SET, HALLS).length, `these halls have a way round: ${shutterErrors(SET, HALLS).join('; ')}`);
      const sealed = shutterErrors(SET, [...HALLS, wall('mid_far', 7.5, 10, -0.1, 0.1)]);
      expect(sealed.length === 1 && sealed[0].includes('no way round'), `sealing the far opening should be caught: ${sealed}`);
      const behind = shutterErrors({ ...SET, crowbar: { x: -8, y: 0, z: -6 } }, [...HALLS, wall('mid_far', 7.5, 10, -0.1, 0.1)]); // synthetic fixture
      expect(behind.length === 2, `a crowbar behind the shutters should be caught too: ${behind}`);
    },
  },
];
