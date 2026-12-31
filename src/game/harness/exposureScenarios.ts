import { sampleHarborLighting } from '../render/atmosphere';

export const exposureScenarios = [{
  name: 'ACES (#697): exposure follows the clock and wraps smoothly at midnight',
  run() {
    const keys = [
      [0, 1.4], [4.8, 1.4], [6.3, 1.4], [8, 1.2], [12, 1.2],
      [16, 1.2], [18, 1.18], [19.3, 1.16], [20.6, 1.4], [24, 1.4],
    ];
    for (const [hour, expected] of keys) {
      for (const offset of [-24, 0, 24]) {
        const { exposure } = sampleHarborLighting(hour + offset);
        if (!(Math.abs(exposure - expected) < 1e-6)) throw new Error(`Exposure at ${hour + offset}: ${exposure}`);
      }
    }
    let previous = sampleHarborLighting(0).exposure;
    for (let minute = 1; minute <= 1440; minute++) {
      const { exposure } = sampleHarborLighting(minute / 60);
      if (!Number.isFinite(exposure) || exposure < 1.16 || exposure > 1.4 || Math.abs(exposure - previous) > 0.005) {
        throw new Error(`Exposure jump at minute ${minute}: ${previous} to ${exposure}`);
      }
      previous = exposure;
    }
  },
}];
