import { FINISHES, lookOfCar, PAINTS, paintPrice, withPaint, type CarLook, type PaintPart } from '../data/carPaint';
import type { VehicleState } from '../data/types';

/** What the paint screen shows (#949) */
export interface PaintView { carId: string; label: string; part: PaintPart; look: CarLook; price: number }

/**
 * Trying paint on a car (#949). The colours go on the real car, and on friends' screens, as `tryOn`. That is never
 * saved: paying makes it the car's own, and leaving any other way takes it off again.
 */
export class PaintShop {
  private car: VehicleState | null = null;
  private part: PaintPart = 'body';

  begin(car: VehicleState): void {
    this.end();
    this.car = car;
    this.part = 'body';
  }

  end(): void {
    if (this.car) delete this.car.tryOn;
    this.car = null;
  }

  view(): PaintView | null {
    const { car, part } = this;
    return car && { carId: car.id, label: car.label, part, look: lookOfCar(car), price: this.price() };
  }

  pick(what: string, key: string): void {
    const { car } = this;
    if (!car) return;
    if (what === 'part') this.part = key === 'stripe' ? 'stripe' : 'body';
    const n = Number(key);
    if (what === 'color' && PAINTS[n]) car.tryOn = withPaint(lookOfCar(car), this.part, { color: PAINTS[n].hex });
    if (what === 'finish' && FINISHES[n]) car.tryOn = withPaint(lookOfCar(car), this.part, { finish: n });
  }

  /** Puts on what was tried, if `pay` takes the money. The price, or null when it didn't. */
  buy(pay: (cost: number) => boolean): number | null {
    const { car } = this, cost = this.price();
    if (!car?.tryOn || !cost || !pay(cost)) return null;
    Object.assign(car, car.tryOn);
    delete car.tryOn;
    return cost;
  }

  private price(): number {
    const { car } = this;
    return car?.tryOn ? paintPrice(lookOfCar({ ...car, tryOn: undefined }), car.tryOn) : 0;
  }
}
