import { DRIVER_EYE, ROAD_LAYOUT, type RoadKind } from '../data/roadLayout';
import { carSeat, riderEye, seatedPose } from '../sim/carSeats';
import { getSeatSpecs } from '../sim/passengerSeats';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const KINDS = Object.keys(ROAD_LAYOUT) as RoadKind[];

export const carCrewScenarios: { name: string; run: () => void }[] = [
  {
    name: 'people in cars (#238): everyone fits under the roof, above the floor and between the doors of every car',
    run: () => {
      for (const kind of KINDS) for (const seat of ['driver' as const, ...getSeatSpecs(kind).keys()]) {
        const at = carSeat(kind, seat), pose = seatedPose(kind, seat);
        if (!at || !pose) continue;
        const { recline: r, scale: s, root } = pose, { floor } = ROAD_LAYOUT[kind].cabin;
        /** Height of a point on the leaning body that is `y` up it when standing */
        const up = (y: number) => root.y + s * y * Math.cos(r);
        const hair = up(1.86), hip = up(0.86);
        const sole = hip - s * (0.42 * Math.cos(pose.thigh - r) + 0.44 * Math.cos(pose.thigh - r + pose.knee));
        expect(hair <= at.roof, `${kind}/${seat}: the head is at ${hair.toFixed(2)}, the roof at ${at.roof}`);
        expect(hair > at.roof - 0.25, `${kind}/${seat}: sunk out of sight at ${hair.toFixed(2)}`);
        expect(sole > floor - 0.05, `${kind}/${seat}: a foot is through the floor at ${sole.toFixed(2)}`);
        expect(s > 0.75 && s <= 1, `${kind}/${seat}: scaled to ${s.toFixed(2)}`);
        expect(Math.abs(at.x) + 0.12 < ROAD_LAYOUT[kind].side[0], `${kind}/${seat}: outside the doors`);
      }
      for (const kind of KINDS) expect(seatedPose(kind, 'driver') && seatedPose(kind, 0), `${kind}: the front seats should show`);
      expect(!seatedPose('van', 1) && !seatedPose('boat', 'driver'), 'nobody shows in the windowless hold');
    },
  },
  {
    name: 'people in cars (#238): a passenger looks out from their own seat, not the driver\'s',
    run: () => {
      for (const kind of [...KINDS, 'boat' as const]) {
        const [x, y] = DRIVER_EYE[kind]!;
        const eye = riderEye(kind, 0)!;
        expect(eye[0] * x < 0 && Math.abs(eye[1] - y) < 0.02, `${kind}: the front passenger's eye is at ${eye}`);
      }
      const back = riderEye('sedan', 1)!;
      expect(back[2] < DRIVER_EYE.sedan![2] - 0.4, 'the back seat should look out from the back');
      expect(!riderEye('van', 1), 'the hold has no windows to look out of');
    },
  },
];
