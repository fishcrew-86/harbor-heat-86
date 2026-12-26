import { showsFpsGun, type FpsGunView } from '../render/fpsGunView';
import type { AgentHarness } from './agentHarness';

/** The first-person gun (#650): shown when your own body would show the gun but the camera has hidden it */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const FIRST: FpsGunView = { firstPerson: true, viewPose: false, carryingBulk: false, freeCamera: false, gunPose: 'low' };

export const fpsGunScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'first-person gun (#650): masked on foot with a gun out in first person, it shows, at the hip or aimed',
    run: (h) => {
      if (h.sim.getLocalVehicle()) h.press('enter_exit');
      h.wait(0.3);
      const me = h.sim.getLocalAgent();
      expect(!me.vehicleId && me.alive, 'the player should be on foot');
      expect(showsFpsGun(FIRST, me), 'a gun held low in first person should show');
      expect(showsFpsGun({ ...FIRST, gunPose: 'aim' }, me), 'an aimed gun in first person should show');
    },
  },
  {
    name: 'first-person gun (#650): hidden in third person, with no gun or a hidden one, and while sitting, carrying or on a free camera',
    run: (h) => {
      if (h.sim.getLocalVehicle()) h.press('enter_exit');
      h.wait(0.3);
      const me = h.sim.getLocalAgent();
      expect(!showsFpsGun({ ...FIRST, firstPerson: false }, me), 'third person draws the gun on the body instead');
      expect(!showsFpsGun({ ...FIRST, gunPose: 'none' }, me), 'no gun in hand, no first-person gun');
      expect(!showsFpsGun({ ...FIRST, gunPose: 'concealed' }, me), 'an unmasked player keeps the gun out of sight, as in third person');
      expect(!showsFpsGun({ ...FIRST, viewPose: true }, me), 'sitting or at a telescope, the hands are busy');
      expect(!showsFpsGun({ ...FIRST, carryingBulk: true }, me), 'carrying something bulky, the hands are full');
      expect(!showsFpsGun({ ...FIRST, freeCamera: true }, me), 'a free or debug camera is not your eyes');
    },
  },
  {
    name: 'first-person gun (#650): hidden in a vehicle, when down, and while pulling a mask on',
    run: (h) => {
      if (!h.sim.getLocalVehicle()) h.press('enter_exit');
      h.wait(0.3);
      const me = h.sim.getLocalAgent();
      expect(me.vehicleId, 'the player should be in the car');
      expect(!showsFpsGun(FIRST, me), 'driving or riding, there is no gun in your hands');
      h.press('enter_exit');
      h.wait(0.5);
      expect(!h.sim.getLocalAgent().vehicleId, 'the player should be out of the car');
      expect(!showsFpsGun(FIRST, { ...me, vehicleId: null, alive: false }), 'down, nothing is held');
      h.hold({ mask: true }, 0.6);
      const pulling = h.sim.getLocalAgent();
      expect(pulling.maskUp, 'holding [X] should start pulling the mask on');
      expect(!showsFpsGun(FIRST, pulling), 'both hands are on the mask');
    },
  },
];
