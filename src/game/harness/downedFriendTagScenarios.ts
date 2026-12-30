import { createRemotePeerMotion, stepRemotePeerMotion } from '../net/remotePeerState';
import { DownedTag } from '../render/downedTag';
import { tagHeight } from '../render/friendTags';
import { KNOCKDOWN } from '../sim/playerKnockdown';
import type { AgentHarness } from './agentHarness';
import { coop } from './coopRoom';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const DT = 1 / 60;

export const downedFriendTagScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: "downed friend's tag (#776): it sits just over the limp body, and rises with them as they get up",
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      const me = a.sim.getLocalAgent(), car = a.sim.getLocalVehicle()!;
      Object.assign(car, { driverId: null });
      me.vehicleId = null;
      room.tick(0.5);
      const seen = () => b.sim.getSnapshot().peers.find((p) => p.name === me.name)!;
      // as b's game draws a: where they stand, and where their tag goes
      const motion = createRemotePeerMotion(seen()), tag = new DownedTag();
      const frame = () => {
        const peer = seen();
        stepRemotePeerMotion(motion, peer, DT);
        const at = tag.spot(motion.pos, peer.fallen, DT), f = peer.fallen;
        const head = f ? { x: motion.pos.x + f[0] / 100, y: motion.pos.y + f[1] / 100, z: motion.pos.z + f[2] / 100 } : null;
        return { down: Boolean(f), tag: { x: at.x, y: at.y + tagHeight(peer)!, z: at.z }, head, feet: { ...motion.pos } };
      };
      for (let t = 0; t < 0.5; t += DT) room.tick(DT), frame();
      const standing = frame();
      expect(!standing.down && Math.abs(standing.tag.y - standing.feet.y - 2.05) < 0.01, `standing, the tag is where it always was (${(standing.tag.y - standing.feet.y).toFixed(2)} m up)`);

      a.sim.knockdown.knock(me, { ...me.pos, y: me.pos.y + 0.5 }, { x: 4, y: 2, z: 0 }, false); // synthetic fixture
      let settled = Infinity, lying = 0, rising = -1, worst = 0, last = standing;
      for (let t = 0; t < KNOCKDOWN.maxSec + 4 && rising < 90; t += DT) {
        room.tick(DT);
        const f = frame();
        if (f.down && f.head) {
          lying++;
          const over = f.tag.y - f.head.y, off = Math.hypot(f.tag.x - f.head.x, f.tag.z - f.head.z);
          expect(over > 0.2 && over < 0.7, `lying there, the tag is ${over.toFixed(2)} m over their head, not just over the body`);
          settled = f.tag.y - f.feet.y;
          expect(off < 0.8, `lying there, the tag is ${off.toFixed(2)} m to one side of their head`);
        } else if (lying > 0) {
          rising++;
          // getting up, it rises with the body: the most a smooth 0.8 s rise of a body's height moves it in a frame, plus their walk
          const moved = Math.hypot(f.tag.x - last.tag.x, f.tag.y - last.tag.y, f.tag.z - last.tag.z) - Math.hypot(f.feet.x - last.feet.x, f.feet.y - last.feet.y, f.feet.z - last.feet.z);
          worst = Math.max(worst, moved);
        }
        last = f;
      }
      expect(lying > 30, `b should see a lying there a while (${lying} frames)`);
      expect(settled < 1, `lying still, the tag should be low over the body, not ${settled.toFixed(2)} m off the ground`);
      expect(rising >= 90, 'a should get up');
      expect(worst < 0.06, `getting up, the tag jumped ${worst.toFixed(2)} m in one frame`);
      expect(Math.abs(last.tag.y - last.feet.y - 2.05) < 0.01 && Math.hypot(last.tag.x - last.feet.x, last.tag.z - last.feet.z) < 0.01, 'back up, the tag is over their head again');
    }),
  },
];
