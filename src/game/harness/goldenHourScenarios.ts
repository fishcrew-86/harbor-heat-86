import * as THREE from 'three';
import { sunDirection } from '../render/atmosphere';
import { goldenAmount } from '../render/goldenHour';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const goldenAt = (hour: number) => goldenAmount(sunDirection(hour, new THREE.Vector3()).y);

export const goldenHourScenarios = [
  {
    name: 'golden hour: full before sunset, and noon and night keep their own light',
    run: () => {
      for (const h of [17.8, 18.4, 19]) expect(goldenAt(h) > 0.95, `golden at ${h}, got ${goldenAt(h)}`);
      for (const h of [0, 3, 10, 12, 14, 21, 23]) expect(goldenAt(h) === 0, `not golden at ${h}, got ${goldenAt(h)}`);
    },
  },
  {
    name: 'golden hour: fades without a jump at any minute of the day',
    run: () => {
      for (let m = 0; m < 24 * 60; m++) {
        const step = Math.abs(goldenAt((m + 1) / 60) - goldenAt(m / 60));
        expect(step < 0.05, `golden light jumps by ${step.toFixed(3)} at minute ${m}`);
      }
    },
  },
];
