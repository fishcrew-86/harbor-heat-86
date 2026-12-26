import { resolveCityPlacementVec3 } from '../data/sites';
import type { AgentState, CareerEconomyState, CityConfig } from '../data/types';
import { saveCareerToStorage } from '../modes/economy';
import { distXZ } from './math';

export function fishingSpots(city: CityConfig) {
  return ['pier_fishing', 'dock_fishing', 'bank_fishing']
    .filter(id => city.placements[id])
    .map(id => ({ ...resolveCityPlacementVec3(city, id), id, direction: id === 'bank_fishing' ? -1 : 1 }));
}

const catches = {
  mullet: { label: 'Harbor mullet', price: 90 },
  bass: { label: 'Striped bass', price: 180 },
  butterfly: { label: '★ EXOTIC · Butterflyfish', price: 750 },
};
type Fish = keyof typeof catches;
export function saleValue({ fish }: CareerEconomyState) {
  return fish.mullet * catches.mullet.price + fish.bass * catches.bass.price + fish.butterfly * catches.butterfly.price;
}

export class Fishing {
  readonly spots: ReturnType<typeof fishingSpots>;
  cast: { spot: ReturnType<typeof fishingSpots>[number]; age: number; bite: number } | null = null;
  roll = Math.random;
  constructor(city: CityConfig) {
    this.spots = fishingSpots(city);
  }

  near(a: AgentState) {
    if (a.alive && !a.vehicleId && !a.masked)
      return this.spots.find(p => Math.abs(a.pos.y - p.y) < 1.5 && distXZ(a.pos, p) < 3);
  }

  prompt(a: AgentState, c: CareerEconomyState) {
    if (!this.near(a)) return null;
    if (a.slots[a.activeSlot]) {
      const free = a.slots.indexOf(null);
      return free < 0 ? 'Fishing · Free a hand to cast' : `[${free + 1}] Free hand for fishing`;
    }
    if (this.cast) return this.cast.age >= this.cast.bite ? '[E] REEL NOW · Line tight!' : 'Fishing · Wait for the bite…';
    const value = saleValue(c);
    const sell = value ? ` · [G] Sell all $${value.toLocaleString()} Clean` : '';
    return (a.utilityBelt.rod ? '[E] Cast · Harbor Rod' : 'Fishing · Order a Harbor Rod on your laptop') + sell;
  }

  step(a: AgentState, c: CareerEconomyState, dt: number, interact: boolean, sell: boolean,
    report: (text: string, tone: 'info' | 'success' | 'alert') => void) {
    const spot = a.slots[a.activeSlot] ? undefined : this.near(a);
    if (!a.utilityBelt.rod || spot !== this.cast?.spot) this.cast = null;
    if (!spot) return false;
    if (!this.cast && sell && saleValue(c)) {
      const total = saleValue(c);
      c.cleanCash += total;
      c.fish = { mullet: 0, bass: 0, butterfly: 0 };
      saveCareerToStorage(c);
      report(`Catch sold · +$${total.toLocaleString()} Clean Cash`, 'success');
      return true;
    }
    if (!a.utilityBelt.rod) return false;
    if (!this.cast) {
      if (!interact) return false;
      a.yaw = spot.direction > 0 ? 0 : Math.PI;
      this.cast = { spot, age: 0, bite: 4 + this.roll() * 5 };
      return true;
    }
    if (Math.cos(a.yaw) * spot.direction < .7) {
      this.cast = null;
      return false;
    }
    const line = this.cast;
    line.age += dt;
    if (line.age > line.bite + 3) {
      report('Fish got away · cast again', 'info');
      this.cast = null;
    } else if (interact && line.age >= line.bite) {
      this.cast = null;
      const roll = this.roll();
      if (roll < .1) report('Old tin can · recycled at the dock', 'info');
      else {
        const kind: Fish = roll < .68 ? 'mullet' : roll < .95 ? 'bass' : 'butterfly';
        c.fish[kind]++;
        saveCareerToStorage(c);
        report(`${catches[kind].label} · $${catches[kind].price} · kept`, kind === 'butterfly' ? 'success' : 'info');
      }
    }
    return true;
  }
}
