import { bulkHold, PALLET_HOLD, STRAP, wristsAt } from '../render/crewPose';

/** Hands on a carried load's sides (#377): the shared hold that places the load and the hands. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** Visible sizes of the bulk loads, as their meshes are built (pivot-relative) */
const LOADS = {
  freight_pallet: { min: { x: -0.45, y: -0.14, z: -0.45 }, max: { x: 0.45, y: 0.57, z: 0.45 } },
  smuggle_crate: { min: { x: -0.41, y: -0.11, z: -0.41 }, max: { x: 0.41, y: 0.5, z: 0.41 } },
  vault_duffel: { min: { x: -0.32, y: -0.18, z: -0.2 }, max: { x: 0.32, y: 0.18, z: 0.2 } },
  too_wide: { min: { x: -1, y: 0, z: -0.3 }, max: { x: 1, y: 0.5, z: 0.3 } },
};

export const carryGripScenarios = [
  {
    name: 'carry grip (#377): both hands take the sides of a carried pallet, crate or bag, at a height the arms reach',
    run: () => {
      for (const [kind, b] of Object.entries(LOADS)) {
        const hold = bulkHold(b);
        const width = Math.max(-b.min.x, b.max.x);
        if (kind !== 'too_wide') expect(hold.halfWidth > width && hold.halfWidth < width + 0.06, `${kind}: hands should sit just outside its sides, got ±${hold.halfWidth}`);
        const nearFace = hold.forward + b.min.z;
        expect(nearFace > 0.08, `${kind}: the load should ride clear of the belly, near face at ${nearFace}`);
        expect(hold.gripZ > nearFace && hold.gripZ < nearFace + 0.2, `${kind}: fingers should sit on the sides just past the near face`);
        expect(hold.gripY > hold.up + b.min.y && hold.gripY < hold.up + b.max.y, `${kind}: the hands should be on the load's sides, not above or below it`);
        const wrist = wristsAt(hold);
        const strap = hold.halfWidth - STRAP.inFromHand - STRAP.thick / 2;
        if (kind !== 'too_wide') expect(strap > width && wrist.x > strap, `${kind}: the strap should lie outside the load and the wrists outside the strap (#458), got ${strap} and ${wrist.x}`);
        expect(wrist.z < hold.gripZ && wrist.z > 0.1, `${kind}: the wrists should be behind the fists and in front of the body, got ${wrist.z}`);
        expect(Math.abs(hold.bottom - (hold.up + b.min.y)) < 1e-9, `${kind}: the strap should pass right under the load`);
        expect(hold.gripY > 0.85 && hold.gripY < 1.05, `${kind}: the hands should be at a height near-straight arms reach, got ${hold.gripY}`);
      }
      expect(bulkHold(LOADS.too_wide).halfWidth <= 0.55, 'a load wider than arm span should stop the hands at arm length');
      expect(PALLET_HOLD.halfWidth === bulkHold(LOADS.freight_pallet).halfWidth, 'the stand-in hold is a pallet');
    },
  },
];
