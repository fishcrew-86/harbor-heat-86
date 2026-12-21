// Same 24-hour town clock as the HUD, including the paused Outskirts.
export const CURFEW_BONUS = 40;
export const inCurfew = (hour: number) => hour >= 22 || hour < 5;
export const deliveryPay = (base: number, hour: number) =>
  Math.round(base * (inCurfew(hour) ? 1 + CURFEW_BONUS / 100 : 1));

/** Fade the checkpoint lights over 15 in-game minutes on each side of the shift. */
export function curfewLight(hour: number) {
  return inCurfew(hour) ? Math.min(1, (hour >= 22 ? hour - 22 : 5 - hour) * 4) : 0;
}
