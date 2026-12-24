import type { AgentState } from '../data/types';
import { buildSyntheticPeerAgent, createRemotePeerMotion, stepRemotePeerMotion } from '../net/remotePeerState';
import type { PeerStatePacket } from '../net/roomSync';
import { handsOnMask, MASK_HOLD_SEC, MASK_PULL_SEC, maskPull } from '../sim/maskUp';
import type { AgentHarness } from './agentHarness';

/** Masking up like Payday 2 (#545): hold [X], then the pull runs by itself. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const TICK = 1 / 60;
const PULL = MASK_HOLD_SEC + MASK_PULL_SEC;

function onFoot(h: AgentHarness): AgentState {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  return h.sim.getLocalAgent();
}
/** Presses [X] and keeps it down for `sec` */
function holdX(h: AgentHarness, sec: number): void {
  h.wait(TICK, { toggleMask: true, maskHeld: true });
  if (sec > TICK) h.wait(sec - TICK, { maskHeld: true });
}
function atHome(h: AgentHarness): AgentState {
  const me = onFoot(h);
  const home = h.sim.city.buildings.find((b) => b.id === h.sim.career.activeHideoutId)!;
  Object.assign(me.pos, { x: home.x, z: home.z });
  h.wait(TICK);
  expect(me.insideBuildingId === home.id, 'should be standing in the hideout');
  return me;
}

export const maskUpScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'mask-up (#545): hold [X], then it goes on by itself, and you are a civilian until it is on',
    run: (h) => {
      const me = onFoot(h);
      holdX(h, 1);
      expect(me.maskUp && !handsOnMask(me), 'the hold should be running');
      h.wait(TICK);
      expect(!me.maskUp && !me.masked, 'letting go early should cancel it');

      holdX(h, MASK_HOLD_SEC + 0.05);
      expect(handsOnMask(me), 'the pull should start after the hold');
      const at = { ...me.pos };
      h.wait(MASK_PULL_SEC * 0.6, { throttle: 1 });
      expect(Math.hypot(me.pos.x - at.x, me.pos.z - at.z) > 0.5, 'you should be able to walk while pulling it on');
      expect(!me.masked && !h.sim.career.maskOn, 'still a civilian until the pull ends');
      h.wait(MASK_PULL_SEC * 0.5);
      expect(me.masked && h.sim.career.maskOn && !me.maskUp, 'the mask should be on without holding [X]');
    },
  },
  {
    name: 'mask-up (#545): keeping [X] down never starts taking it off again',
    run: (h) => {
      const me = atHome(h);
      holdX(h, PULL * 2.5);
      expect(me.masked && !me.maskUp, 'one press should put it on once');
    },
  },
  {
    name: 'mask-up (#545): getting into a car or being busted stops it',
    run: (h) => {
      const me = onFoot(h);
      holdX(h, MASK_HOLD_SEC + 0.3);
      h.press('enter_exit');
      expect(me.vehicleId && !me.maskUp, 'getting in should stop the pull');
      h.wait(2);
      expect(!me.masked, 'a stopped pull should not finish');
      h.press('toggle_mask');
      expect(me.masked, 'you can mask up sitting in the car');
      me.masked = false;
      h.sim.career.maskOn = false;

      h.press('enter_exit');
      holdX(h, MASK_HOLD_SEC + 0.3);
      expect(me.maskUp, 'the pull should be running');
      (h.sim as unknown as { triggerBusted(a: AgentState): void }).triggerBusted(me);
      h.wait(2);
      expect(!me.maskUp && !me.masked, 'a bust should stop it');
    },
  },
  {
    name: 'mask-up (#545): it comes off only at your hideout, with your hands busy, and leaving stops it',
    run: (h) => {
      const me = atHome(h);
      const inside = { ...me.pos };
      h.press('toggle_mask');
      expect(me.masked, 'should be masked');
      holdX(h, MASK_HOLD_SEC + 0.2);
      h.wait(TICK * 3, { aim: true, fireSidearm: true });
      expect(handsOnMask(me) && !me.aiming && !h.sim.shotEvents.length, 'no aiming or firing with your hands on the mask');
      expect(me.masked, 'still masked until it is off');
      Object.assign(me.pos, h.sim.vehicles[0].pos);
      h.wait(MASK_PULL_SEC + 0.2);
      expect(me.masked && !me.maskUp, 'leaving the hideout should stop it with the mask on');
      Object.assign(me.pos, inside);
      h.wait(TICK);
      h.press('toggle_mask');
      expect(!me.masked, 'it should come off at home');
    },
  },
  {
    name: "mask-up (#545): a friend's pull plays smoothly, and old or broken packets show none",
    run: () => {
      const peer = { peerId: 'p', name: 'P', archetype: 'sedan', bayIndex: 1, inVehicle: false, pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, roll: 0, speed: 0, heldItemLabel: null, heat: 0, ts: 0 } as PeerStatePacket;
      const motion = createRemotePeerMotion(peer);
      const shown = (maskUp: unknown) => {
        stepRemotePeerMotion(motion, { ...peer, maskUp } as PeerStatePacket, TICK);
        return buildSyntheticPeerAgent(motion, peer).maskUp;
      };
      expect(shown(undefined) === undefined, 'an old packet should show nothing');
      expect(shown({ to: true, sec: NaN }) === undefined && shown({ sec: 1 }) === undefined, 'a broken packet should show nothing');
      const start = shown({ to: true, sec: MASK_HOLD_SEC })!.sec;
      const next = shown({ to: true, sec: MASK_HOLD_SEC })!.sec;
      expect(Math.abs(next - start - TICK) < 1e-6, 'it should run on between packets');
      expect(maskPull(shown({ to: true, sec: PULL })) === 1, 'it should catch up after a gap');
      expect(shown(undefined) === undefined, 'it should end when they finish');
    },
  },
];
