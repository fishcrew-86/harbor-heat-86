import { FLEET_ROUTES, fleetBay } from '../data/fleetConfig';
import { RATS, type RatKind } from '../data/ratPen';
import { resolveCityPlacementVec3 } from '../data/sites';
import type { AgentState, CareerEconomyState, CityConfig, FleetContract, FleetRoute, Vec3, VehicleState } from '../data/types';
import { saveCareerToStorage } from '../modes/economy';
import { distXZ } from './math';

type Stop = 'Loading' | 'Unloading' | 'Repair' | 'Inspection' | 'Parked';
type Report = (text: string, tone: 'info' | 'success' | 'alert') => void;

/** One live van per hire slot. Reloading restarts the journey at the yard, never a payout. */
export class FleetRun {
  route: FleetRoute | null = null;
  stop: Stop | null = 'Loading';
  seconds = 2;
  private checked = false;
  private yard: Vec3;
  private destination: Vec3;
  /** The far end of the last trip */
  private far: Vec3;
  constructor(readonly slot: number, readonly van: VehicleState, readonly driver: AgentState,
    readonly contract: FleetContract, private city: CityConfig) {
    this.yard = resolveCityPlacementVec3(city, fleetBay(slot));
    this.seconds += (slot - 1) * 2;
    this.destination = this.far = this.yard;
  }

  get status() {
    return this.stop ?? (this.route ? FLEET_ROUTES[this.route].name : 'Return to yard');
  }

  /** How far along the van is between the yard (0) and its delivery (1). Straight lines: it drives a little further. */
  get along(): number {
    const out = distXZ(this.van.pos, this.yard), left = distXZ(this.van.pos, this.far);
    return this.far === this.yard ? 0 : out / Math.max(1, out + left);
  }

  private wait(stop: Stop, seconds: number) {
    this.stop = stop;
    this.seconds = seconds;
  }

  step(c: CareerEconomyState, dt: number, roll: () => number, report: Report): Vec3 | null {
    const { contract, van, driver, slot } = this;
    if (c.clockPausedInOutskirts) return null;
    if (van.impounded || (van.driverId && van.driverId !== driver.id)) return null;
    if (this.stop !== 'Repair' && (van.disabled || !driver.alive || !van.driverId)) {
      this.wait('Repair', 15);
      contract.expenses += 250;
      report(`Van ${slot} · roadside assistance · $250 due next delivery`, 'alert');
      saveCareerToStorage(c);
    }
    if (this.stop) {
      this.seconds = Math.max(0, this.seconds - dt);
      if (this.seconds > 0) return null;
      if (this.stop === 'Repair') {
        van.disabled = false;
        van.health = van.maxHealth;
        driver.alive = true;
        driver.health = 100;
        driver.vehicleId = van.id;
        van.driverId = driver.id;
        this.stop = null;
      } else if (this.stop === 'Inspection') {
        this.stop = null;
      } else if (this.stop === 'Unloading') {
        if (distXZ(van.pos, this.destination) > 10) {
          this.stop = null;
          return this.destination;
        }
        const job = FLEET_ROUTES[this.route!];
        let bonus = 0;
        let extra = '';
        if (this.route === 'rats') {
          let sold = 0;
          const remaining = () => 2 - sold;
          const takeFrom = (bucket: Record<RatKind, number>, kind: RatKind) => {
            const take = Math.min(bucket[kind], remaining());
            if (take <= 0) return;
            bucket[kind] -= take;
            sold += take;
            bonus += take * RATS[kind].price;
          };
          for (const placed of c.placedHideoutItems) {
            if (remaining() <= 0) break;
            if (placed.kind !== 'rat_pen' || !placed.ratPen) continue;
            takeFrom(placed.ratPen.boxed, 'fancy');
            takeFrom(placed.ratPen.boxed, 'feeder');
            takeFrom(placed.ratPen.grown, 'fancy');
            takeFrom(placed.ratPen.grown, 'feeder');
          }
          if (sold > 0) extra = ` · +${sold} rat${sold === 1 ? '' : 's'} sold`;
        } else if (this.route === 'fronts') {
          const fronts = Math.min(4, c.ownedFrontIds.length);
          if (fronts > 0) {
            bonus = fronts * 200;
            c.exposure = Math.max(0, c.exposure - 1);
            extra = ` · ${fronts} front${fronts === 1 ? '' : 's'} restocked`;
          }
        }
        const fees = Math.min(job.gross + bonus - job.upkeep, contract.expenses);
        const net = job.gross + bonus - job.upkeep - fees;
        contract.expenses -= fees;
        contract.deliveries++;
        contract.earnings += net;
        c.bankCash += net;
        report(`Van ${slot} · ${job.name} +$${net.toLocaleString()} banked${extra} · $${(job.upkeep + fees).toLocaleString()} costs`, 'success');
        this.route = null;
        this.destination = this.yard;
        this.stop = null;
        saveCareerToStorage(c);
      } else if (distXZ(van.pos, this.yard) > 10) {
        this.stop = null;
        return this.yard;
      } else if (contract.assignment === 'park') {
        this.stop = 'Parked';
        return null;
      } else {
        this.route = contract.assignment;
        this.destination = this.far = resolveCityPlacementVec3(this.city, FLEET_ROUTES[this.route].stop);
        this.checked = false;
        this.stop = null;
      }
    }
    const distance = distXZ(van.pos, this.destination);
    if (distance < 9) {
      this.wait(this.route ? 'Unloading' : 'Loading', 3);
      return null;
    }
    if (this.route && !this.checked && distXZ(van.pos, this.yard) > 35) {
      this.checked = true;
      const job = FLEET_ROUTES[this.route];
      const risk = roll();
      if (risk < job.theft) {
        report(`Van ${slot} · cargo stolen · returning empty`, 'alert');
        this.route = null;
        this.destination = this.yard;
      } else if (risk < job.theft + .06) {
        this.wait('Repair', 10);
        contract.expenses += 250;
        saveCareerToStorage(c);
        report(`Van ${slot} · breakdown · $250 repair due`, 'alert');
        return null;
      } else if (risk < job.theft + .06 + Math.min(.3, c.heat * .06)) {
        this.wait('Inspection', 8);
        report(`Van ${slot} · police inspection · 8s delay`, 'info');
        return null;
      }
    }
    return this.destination;
  }
}
