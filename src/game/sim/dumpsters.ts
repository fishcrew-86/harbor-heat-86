import { ELECTRONICS_SHOPS, FINDS, PART_IDS, PARTS, type PartId } from '../data/benchParts';
import { GARBAGE_BINS } from '../data/garbageRoute';
import { streetLayout } from '../data/streetLayout';
import type { AgentState, CityConfig, Vec3 } from '../data/types';
import { bench, townWeek } from '../modes/bench';
import { roll } from './storeHeist';

/**
 * Looking through the town's dumpsters for Scrap Electronics (#24). What is in each one this week comes from its id and the
 * week, so it is the same in everyone's game, and whoever looks first has it.
 */
export interface Dumpster {
  id: string;
  x: number;
  y: number;
  z: number;
  /** Behind a shop that throws out electronics */
  electronics: boolean;
  /** The street prop it is, when a car can push it somewhere else */
  prop?: string;
}
export const SEARCH_SEC = 2;
const REACH = 2.7;

const known = new WeakMap<CityConfig, Dumpster[]>();
export function dumpsters(city: CityConfig): Dumpster[] {
  const made = known.get(city);
  if (made) return made;
  const all = [
    ...streetLayout(city).props.filter((p) => p.asset === 'dumpster').map((p) => ({ x: p.x, y: p.y, z: p.z, prop: p.id })),
    ...GARBAGE_BINS.filter((b) => b.size === 'dumpster').map((b) => ({ x: b.x, y: 0, z: b.z })),
    ...city.props.filter((p) => p.kind === 'dumpster').map((p) => ({ x: p.x, y: p.baseY, z: p.z })),
  ];
  const shops = city.buildings.filter((b) => ELECTRONICS_SHOPS.includes(b.id));
  // named by where they stand: the layout numbers its props anew whenever something is added
  const list = all.map((d): Dumpster => ({ ...d, id: `dump_${Math.round(d.x)}_${Math.round(d.z)}`, electronics: shops.some((b) => Math.abs(d.x - b.x) < b.width / 2 + 3 && Math.abs(d.z - b.z) < b.depth / 2 + 3) }));
  known.set(city, list);
  return list;
}

const hash = (s: string) => [...s].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
const LOOSE = PART_IDS.filter((id) => PARTS[id].tier === 1);

/** What lies in one this week */
export function dumpsterFind({ id, electronics }: Pick<Dumpster, 'id' | 'electronics'>, week: number): { scrap: number; part?: PartId } {
  const seed = hash(id) ^ Math.imul(week + 1, 0x9e3779b1), odds = electronics ? FINDS.electronics : FINDS.any, r = roll(seed, 1);
  if (r < odds.part) return { scrap: 0, part: LOOSE[Math.floor(roll(seed, 2) * LOOSE.length)] };
  return { scrap: r < odds.part + odds.scrap ? odds.pieces[Math.floor(roll(seed, 3) * odds.pieces.length)] : 0 };
}

interface DumpsterWorld {
  city: CityConfig;
  day: () => number;
  career: () => Parameters<typeof bench>[0];
  friends: () => Iterable<{ searched?: { week: number; ids: string[] } }>;
  /** Where a street prop lies now */
  propAt: (id: string) => Vec3 | null;
  say: (text: string, tone: 'info' | 'gold') => void;
  save: () => void;
}

/** One player's hands in the trash */
export class DumpsterSearch {
  private hold: { id: string; sec: number } | null = null;
  constructor(private readonly w: DumpsterWorld) {}

  private get week(): number { return townWeek(this.w.day()); }
  private searched(id: string): boolean {
    const { week } = this, mine = bench(this.w.career()).searched;
    return mine.week === week && mine.ids.includes(id);
  }
  private mark(ids: readonly string[]): void {
    const b = bench(this.w.career()), { week } = this, old = b.searched.week === week ? b.searched.ids : [];
    b.searched = { week, ids: [...new Set([...old, ...ids])] };
  }

  /** What friends have been through stays empty for you too, also once they have left */
  private hear(): void {
    for (const f of this.w.friends()) {
      if (f.searched?.week !== this.week || f.searched.ids.every((id) => this.searched(id))) continue;
      const all = dumpsters(this.w.city);
      this.mark(f.searched.ids.filter((id) => all.some((d) => d.id === id)));
    }
  }

  /** For friends: what you have been through this week */
  news(): { searched?: { week: number; ids: string[] } } {
    const { searched } = bench(this.w.career());
    return searched.week === this.week && searched.ids.length ? { searched } : {};
  }

  near(me: AgentState): Dumpster | null {
    if (!me.alive || me.vehicleId) return null;
    let best: Dumpster | null = null, bestD = REACH;
    for (const d of dumpsters(this.w.city)) {
      if (Math.abs(d.x - me.pos.x) > 200 || Math.abs(d.z - me.pos.z) > 200) continue;
      const at = (d.prop && this.w.propAt(d.prop)) || d, dx = at.x - me.pos.x, dz = at.z - me.pos.z, away = Math.hypot(dx, dz);
      if (away >= bestD || Math.abs(at.y - me.pos.y) > 1.5 || (dx * Math.sin(me.yaw) + dz * Math.cos(me.yaw)) / (away || 1) < 0.5) continue;
      [best, bestD] = [d, away];
    }
    return best;
  }

  get holding(): { sec: number; need: number; label: string } | null { return this.hold && { sec: this.hold.sec, need: SEARCH_SEC, label: 'Search the dumpster' }; }

  prompt(me: AgentState): string | null {
    const d = this.near(me);
    if (!d) return null;
    if (this.hold) return 'Searching… keep holding [E]';
    return this.searched(d.id) ? 'Dumpster: picked clean this week' : '[E] Hold to search the dumpster';
  }

  press(me: AgentState): boolean {
    const d = this.near(me);
    if (!d || this.searched(d.id)) return false;
    this.hold = { id: d.id, sec: 0 };
    return true;
  }

  step(me: AgentState, held: boolean, dt: number): void {
    this.hear();
    if (!this.hold) return;
    const d = this.near(me);
    if (!held || d?.id !== this.hold.id || this.searched(d.id)) {
      this.hold = null;
      return;
    }
    if ((this.hold.sec += dt) < SEARCH_SEC) return;
    this.hold = null;
    const b = bench(this.w.career()), { scrap, part } = dumpsterFind(d, this.week);
    this.mark([d.id]);
    b.scrap += scrap;
    if (part) b.parts.push(part);
    this.w.say(part ? `Somebody threw out a ${PARTS[part].label}! Fit it at a Cyber Bench.` : scrap ? `Scrap Electronics +${scrap} · you have ${b.scrap}` : 'Nothing but garbage.', part || scrap ? 'gold' : 'info');
    this.w.save();
  }
}
