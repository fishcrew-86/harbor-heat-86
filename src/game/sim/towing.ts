import type { AgentState, CityConfig, PlayerInput, Vec3, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { distXZ, type SolidBox } from './math';
import { PROP_HOOK, type PropField } from './propCollision';
import { CABLE_M, hookOn, hookTaken, isGuest, keepOffTail, letGo, newWinch, pulleyOf, stepLifted, stepWinch, takeHook, vehicleHook, walkHook, type HookPoint, type WinchState } from './winch';

/**
 * The tow truck at work (#865): someone takes the hook off the back, walks it to a vehicle and reels that in, from the
 * back of the truck or from its seat. `winch.ts` is the cable and the lift; this is who works them.
 */

/** How close to the back of the truck you work the winch, and to a vehicle's end you hook it (m) */
const AT_WINCH = 2.4;
export const HOOK_REACH = 1.9;

export type TowSound = 'take' | 'hook' | 'lifted' | 'release' | 'snap' | 'home';
export interface TowNews { text: string; tone: 'info' | 'success' | 'alert' }

/** What friends' games have a say in (friendTows.ts) */
export interface FriendsThings {
  /** The cars they got out of */
  cars(): readonly VehicleState[];
  /** On a friend's hook already: a vehicle, or `prop:` and its id */
  taken(what: VehicleState | string): boolean;
  /** One of `cars` goes on this player's hook: what to hold instead, or null when it can't */
  adopt(car: VehicleState): VehicleState | null;
}

type Truck = VehicleState & { winch: WinchState };
const isTruck = (v: VehicleState): v is Truck => v.archetype === 'tow_truck' && !isGuest(v) && !!(v.winch ??= newWinch());

export class Towing {
  /** What to play, and where; the renderer empties it */
  readonly sounds: { kind: TowSound; at: Vec3 }[] = [];
  private readonly was = new Map<string, Vec3>();
  private warned = false;
  private now = 0;

  /** `props`: the street's own things, which can be hooked too */
  constructor(private readonly props: () => PropField | undefined = () => undefined, private readonly friends?: FriendsThings) {}

  private lost: TowNews | null = null;

  private trucks(vehicles: readonly VehicleState[]): Truck[] {
    return vehicles.filter(isTruck);
  }

  /** The truck whose hook this person is carrying */
  carrying(me: Pick<AgentState, 'id'>, vehicles: readonly VehicleState[]): Truck | null {
    return this.trucks(vehicles).find((t) => t.winch.mode === 'held' && t.winch.by === me.id) ?? null;
  }

  /** What a truck has hold of, and by which end */
  load(truck: VehicleState | null, vehicles: readonly VehicleState[]): { car: VehicleState; end: 1 | -1 } | null {
    const on = truck?.winch?.on;
    if (!on) return null;
    const cut = on.lastIndexOf(':');
    const car = vehicles.find((v) => v.id === on.slice(0, cut));
    return car ? { car, end: on.endsWith(':front') ? 1 : -1 } : null;
  }

  /** What a truck's hook is on: a vehicle, or something in the street */
  held(truck: VehicleState, vehicles: readonly VehicleState[]): HookPoint | null {
    const load = this.load(truck, vehicles), on = truck.winch?.on;
    if (load) return vehicleHook(load.car, load.end);
    return on?.startsWith(PROP_HOOK) ? this.props()?.hookPoint(on.slice(PROP_HOOK.length)) ?? null : null;
  }

  /** What a truck has behind it, and how far back that reaches (m): the chase camera makes room for it */
  trailing(truck: VehicleState, vehicles: readonly VehicleState[]): { id: string; length: number } | null {
    const w = truck.winch, point = w?.on ? this.held(truck, vehicles) : null;
    if (!w || !point) return null;
    const car = this.load(truck, vehicles)?.car, length = car ? VEHICLE_ARCHETYPES[car.archetype].length : 1.5;
    return { id: car?.id ?? point.id, length: w.mode === 'lifted' ? length : Math.min(16, (distXZ(pulleyOf(truck), point.at()) + length) * 1.4) }; // low on the road, so it takes more
  }

  private nameOf(truck: VehicleState, vehicles: readonly VehicleState[]): string {
    return this.held(truck, vehicles)?.label ?? 'load';
  }

  /** The truck that has hold of this vehicle */
  towedBy(car: VehicleState, vehicles: readonly VehicleState[]): Truck | null {
    return this.trucks(vehicles).find((t) => this.load(t, vehicles)?.car === car) ?? null;
  }

  /** The end of a vehicle the hook in your hands would go on */
  target(me: AgentState, vehicles: readonly VehicleState[]): HookPoint | null {
    const truck = this.carrying(me, vehicles);
    if (!truck) return null;
    const winches = this.trucks(vehicles).map((t) => t.winch);
    let best: HookPoint | null = null, nearest = HOOK_REACH;
    for (const v of [...vehicles, ...this.friends?.cars() ?? []]) {
      if (v === truck || v.impounded || this.friends?.taken(v) || distXZ(v.pos, me.pos) > 9) continue;
      for (const end of [1, -1] as const) {
        const point = vehicleHook(v, end), at = point.at(), d = distXZ(at, me.pos);
        // one hook to a vehicle, whichever end it is on
        if (d < nearest && Math.abs(at.y - me.pos.y) < 2 && !hookTaken(winches, `${v.id}:front`) && !hookTaken(winches, `${v.id}:back`)) {
          best = point;
          nearest = d;
        }
      }
    }
    for (const b of this.props()?.bodies ?? []) {
      const at = b.rigid?.pos ?? b.rest, d = distXZ(at, me.pos) - Math.min(b.rest.w, b.rest.d) / 2;
      if (d >= nearest || Math.abs(at.y - me.pos.y) > 2 || hookTaken(winches, PROP_HOOK + b.id) || this.friends?.taken(PROP_HOOK + b.id)) continue;
      best = this.props()!.hookPoint(b.id);
      nearest = d;
    }
    return best;
  }

  private atWinch(me: AgentState, vehicles: readonly VehicleState[]): Truck | null {
    if (me.vehicleId) return null;
    return this.trucks(vehicles).find((t) => !t.impounded && Math.abs(t.pos.y - me.pos.y) < 1.8 && distXZ(standAt(t), me.pos) < AT_WINCH) ?? null;
  }

  /** The hook on a load, close enough to take off by hand */
  private atHook(me: AgentState, vehicles: readonly VehicleState[]): Truck | null {
    if (me.vehicleId) return null;
    return this.trucks(vehicles).find((t) => {
      const point = this.held(t, vehicles);
      if (!point || t.winch.mode !== 'hooked') return false;
      const d = distXZ(point.at(), me.pos);
      return d < HOOK_REACH && d < distXZ(standAt(t), me.pos);
    }) ?? null;
  }

  /** What [E] and the winch keys do here, or null when it has nothing to do with a tow truck */
  prompt(me: AgentState, vehicles: readonly VehicleState[], handsFull: boolean): string | null {
    const mine = this.carrying(me, vehicles);
    if (mine) {
      const point = this.target(me, vehicles);
      if (point) return `[E] Hook the ${point.label} · [G] Let go`;
      if (this.atWinch(me, vehicles) === mine) return `[E] Put the hook back · walk it to what you want to pull`;
      const left = Math.max(0, Math.floor(CABLE_M - mine.winch.out));
      return left < 1 ? 'End of the cable · [G] Let go of the hook' : `Hook in hand · ${left} m of cable left · [G] Let go`;
    }
    const seat = vehicles.find((v) => v.id === me.vehicleId);
    if (seat && isTruck(seat)) return this.seatPrompt(seat, vehicles, me);
    if (seat) return this.stuckPrompt(seat, vehicles);
    const loose = this.atHook(me, vehicles);
    if (loose) return `[E] Take the hook off the ${this.nameOf(loose, vehicles)}`;
    const truck = this.atWinch(me, vehicles);
    if (!truck) return null;
    const name = this.nameOf(truck, vehicles);
    if (truck.winch.mode === 'lifted') return `[E] Set the ${name} down`;
    if (truck.winch.mode === 'hooked') return `Hold [E] Reel in the ${name} · hold [F] Let cable out`;
    if (truck.winch.mode === 'held') return null;
    return handsFull ? 'Put away what you are holding to take the hook' : '[E] Take the tow hook';
  }

  /** Why a vehicle on the hook, or a boat on dry land, won't go for whoever sits in it */
  private stuckPrompt(seat: VehicleState, vehicles: readonly VehicleState[]): string | null {
    const truck = this.towedBy(seat, vehicles), spec = VEHICLE_ARCHETYPES[seat.archetype];
    if (truck?.winch.mode === 'lifted') return 'Up on a tow truck, so it can’t drive · [E] at the back of the truck sets it down';
    if (truck && (spec.water || spec.air)) return 'On a tow truck’s cable · take the hook off to go';
    return seat.ashore ? 'Beached · a tow truck can pull it back to the water' : null;
  }

  private seatPrompt(truck: Truck, vehicles: readonly VehicleState[], me: AgentState): string | null {
    if (truck.driverId !== me.id) return null;
    const name = this.nameOf(truck, vehicles);
    if (truck.winch.strain > 0.05) return 'The cable is straining! Ease off';
    if (Math.abs(truck.speed) > 3) return null;
    if (truck.winch.mode === 'hooked') return `Hold [Q] Reel in the ${name} · hold [Z] Let cable out · [G] Release it`;
    if (truck.winch.mode === 'lifted') return `Towing the ${name} · [G] Set it down`;
    return null;
  }

  /** [E]. Null when it wasn't for the winch; `hooked` is what the hook has just gone onto */
  press(me: AgentState, vehicles: readonly VehicleState[], handsFull: boolean): { news?: TowNews; hooked?: VehicleState } | null {
    const mine = this.carrying(me, vehicles);
    if (mine) {
      let point = this.target(me, vehicles);
      const theirs = point && this.friends?.cars().find((c) => point!.id.startsWith(`${c.id}:`));
      if (point && theirs) {
        const car = this.friends!.adopt(theirs);
        point = car && vehicleHook(car, point.id.endsWith(':front') ? 1 : -1);
      }
      if (point) {
        if (!hookOn(mine.winch, mine, point)) return { news: { text: 'The cable doesn’t reach.', tone: 'info' } };
        this.sound('hook', point.at());
        if (point.id.startsWith(PROP_HOOK)) this.props()?.setHooked(point.id.slice(PROP_HOOK.length), true, this.now);
        if (point.tonnes === Infinity) return { news: { text: `Hooked the ${point.label}. It won’t budge, so your truck will`, tone: 'success' } };
        return { news: { text: `Hooked the ${point.label}. Reel it in at the back of the truck: hold [E]`, tone: 'success' }, hooked: point.lift?.car ?? this.load(mine, vehicles)?.car };
      }
      if (this.atWinch(me, vehicles) === mine) this.release(mine);
      return {};
    }
    const loose = this.atHook(me, vehicles);
    if (loose) return { news: this.release(loose, vehicles) };
    const truck = this.atWinch(me, vehicles);
    if (!truck || truck.winch.mode === 'held') return null;
    if (truck.winch.mode === 'lifted') return { news: this.release(truck, vehicles) };
    if (truck.winch.mode === 'hooked') return {}; // held down, it reels in
    if (handsFull || !takeHook(truck.winch, me.id)) return {};
    this.sound('take', pulleyOf(truck));
    return { news: { text: 'You have the tow hook. Walk it to a vehicle, or anything else you want to pull, and press [E]', tone: 'info' } };
  }

  /** [G]: drops the hook you carry, or lets go of the load from the driver's seat */
  drop(me: AgentState, vehicles: readonly VehicleState[]): TowNews | null {
    const mine = this.carrying(me, vehicles);
    if (mine) return this.release(mine) ?? { text: 'You let go of the hook.', tone: 'info' };
    const seat = vehicles.find((v) => v.id === me.vehicleId && v.driverId === me.id);
    if (!seat || !isTruck(seat) || !seat.winch.on) return null;
    return this.release(seat, vehicles) ?? null;
  }

  private release(truck: Truck, vehicles?: readonly VehicleState[]): TowNews | undefined {
    const load = vehicles && this.load(truck, vehicles), point = vehicles && this.held(truck, vehicles);
    this.sound('release', point ? point.at() : pulleyOf(truck));
    if (load) settle(load.car, truck.winch.mode === 'lifted');
    this.unhook(truck.winch.on);
    letGo(truck.winch);
    return point ? { text: `Let go of the ${point.label}.`, tone: 'info' } : undefined;
  }

  private unhook(on: string | undefined): void {
    if (on?.startsWith(PROP_HOOK)) this.props()?.setHooked(on.slice(PROP_HOOK.length), false, this.now);
  }

  /** Lets go of a vehicle that is about to be sold, stored or taken away */
  free(what: VehicleState | string, vehicles: readonly VehicleState[], why?: 'friend' | 'owner'): void {
    const truck = typeof what === 'string' ? this.propHolder(what, vehicles) : this.towedBy(what, vehicles);
    if (!truck) return;
    const name = this.nameOf(truck, vehicles);
    this.release(truck, vehicles);
    if (why) this.lost = { text: why === 'friend' ? `A friend’s hook was on the ${name} first.` : `${name}: its owner got in, so your hook let go.`, tone: 'info' };
  }

  private propHolder(id: string, vehicles: readonly VehicleState[]): Truck | null {
    return this.trucks(vehicles).find((t) => t.winch.on === PROP_HOOK + id) ?? null;
  }

  holdsProp(id: string, vehicles: readonly VehicleState[]): boolean {
    return this.propHolder(id, vehicles) !== null;
  }

  /** Before the vehicles move */
  before(vehicles: readonly VehicleState[]): void {
    this.was.clear();
    for (const t of this.trucks(vehicles)) this.was.set(t.id, { ...t.vel });
  }

  /** How this vehicle moves this step: `lifted` rides on the truck, `hooked` rolls on the end of the cable, `winching` is a truck that must stay awake */
  role(v: VehicleState, vehicles: readonly VehicleState[]): 'lifted' | 'hooked' | 'winching' | null {
    if (v.winch?.on) return 'winching';
    const truck = this.towedBy(v, vehicles);
    return truck ? (truck.winch.mode === 'lifted' ? 'lifted' : 'hooked') : null;
  }

  /** A truck and what is up on its lift are one: they don't bump into each other */
  readonly joined = (a: VehicleState, b: VehicleState): boolean =>
    (a.winch?.mode === 'lifted' && a.winch.on?.startsWith(`${b.id}:`)) || (b.winch?.mode === 'lifted' && b.winch.on?.startsWith(`${a.id}:`)) || false;

  /** After the vehicles have moved. `me` works a winch with `input`. */
  step(me: AgentState, input: Pick<PlayerInput, 'interactHeld' | 'horn' | 'winch' | 'handbrake' | 'throttle'>, vehicles: readonly VehicleState[], city: CityConfig, walls: SolidBox[], dt: number, resists: (car: VehicleState) => boolean = () => false): TowNews | null {
    let news: TowNews | null = this.lost;
    this.lost = null;
    this.now += dt;
    const here = this.atWinch(me, vehicles);
    for (const truck of this.trucks(vehicles)) {
      const w = truck.winch;
      if (w.mode === 'held') {
        const gone = w.by !== me.id || !me.alive || me.vehicleId || truck.impounded || distXZ(me.pos, truck.pos) > CABLE_M + 8;
        if (gone) this.release(truck);
        else walkHook(w, truck, me.pos);
      }
      const driving = truck.driverId === me.id && me.vehicleId === truck.id;
      if (w.mode === 'hooked') w.reel = driving ? input.winch ?? 0 : here === truck ? (input.interactHeld ? 1 : input.horn ? -1 : 0) : 0;
      const load = this.load(truck, vehicles);
      if (load?.car.impounded || (load && truck.impounded)) { this.release(truck, vehicles); continue; }
      const braced = !truck.driverId || (driving && (input.handbrake || (input.throttle === 0 && Math.abs(truck.speed) < 1)));
      const point = this.held(truck, vehicles), on = w.on;
      const event = stepWinch(w, truck, point, braced, dt);
      if (event === 'let_go') this.unhook(on);
      else if (point && w.on) keepOffTail(truck, point);
      if (load && w.mode === 'lifted') stepLifted(w, truck, this.was.get(truck.id) ?? truck.vel, load, city, walls, dt, resists(load.car) ? 1 : 0);
      // if you leave mid-tow, it is waiting where you had got to
      if (load && w.mode === 'lifted' && truck.grounded) { load.car.lastSafePos = { ...load.car.pos }; load.car.lastSafeYaw = load.car.yaw; }
      if (!event) continue;
      this.sound(event === 'let_go' ? 'snap' : event, pulleyOf(truck));
      const near = driving || distXZ(me.pos, truck.pos) < 25;
      if (event === 'let_go' && near) news = { text: `The cable let go${point ? ` of the ${point.label}` : ''}!`, tone: 'alert' };
      if (event === 'lifted' && near) news = { text: `The ${load?.car.label ?? 'load'} is up on the lift. Drive off with it`, tone: 'success' };
      if (event === 'let_go' && load) settle(load.car, false);
    }
    const seat = vehicles.find((v) => v.id === me.vehicleId && v.driverId === me.id);
    const straining = (seat?.winch?.strain ?? 0) > 0.05;
    if (straining && !this.warned) news ??= { text: 'The cable is straining!', tone: 'alert' };
    this.warned = straining;
    return news;
  }

  private sound(kind: TowSound, at: Vec3): void {
    if (this.sounds.length < 12) this.sounds.push({ kind, at });
  }
}

/** Where you stand to work the winch */
function standAt(truck: VehicleState): Vec3 {
  const back = VEHICLE_ARCHETYPES[truck.archetype].length / 2 + 0.9;
  return { x: truck.pos.x - Math.sin(truck.yaw) * back, y: truck.pos.y, z: truck.pos.z - Math.cos(truck.yaw) * back };
}

/** Off the hook it stands where it is, and if it ever has to be put back on the road, that is here too */
function settle(car: VehicleState, wasLifted: boolean): void {
  car.lastSafePos = { ...car.pos };
  car.lastSafeYaw = car.yaw;
  if (!wasLifted) return;
  car.yawVel = 0;
  car.pitchVel = 0;
  car.grounded = false; // awake, so that it comes down onto all four wheels
}
