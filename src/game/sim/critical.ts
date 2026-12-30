import type { AgentState, Vec3 } from '../data/types';
import { HEAT } from '../data/heatRules';
import type { PeerStatePacket } from '../net/roomSync';
import { distXZ } from './math';

/**
 * Critically injured (#47, ADR-032): any hit that leaves you at 0 health. You lie limp where you fell (the body is
 * playerKnockdown.ts's) and bleed out, and any friend can help you up (helpUp.ts). If nobody does, what put you there
 * decides how it ends. A hit you survive only knocks you down, which is not this.
 */
export const CRITICAL = {
  /** You bleed out for this long (s) */
  bleedSec: 30,
  /** You lie there at least this long before a key gives up, so one you were already pressing doesn't (s) */
  giveUpSec: 2.5,
  /** An officer cuffs you from this close (m), and it takes this long (s) */
  cuffReach: 1.7,
  cuffSec: 5,
  /** Shot or run over by a friend at this Heat or more, you are arrested all the same */
  friendBustHeat: HEAT.shoot,
} as const;

export type CriticalCause = 'police' | 'gang' | 'friend' | 'accident';
/** `free`: the hospital, with no bill and nothing lost */
export type CriticalEnd = 'bust' | 'hospital' | 'free';

/** Kept in the career, so a reload finds you still lying there */
export interface CriticalInjury {
  cause: CriticalCause;
  /** The gang that did it: they empty your Wallet */
  gang?: string;
  /** Your Heat when you went down: cooling off on the ground changes nothing */
  heat: number;
  /** Seconds since */
  sec: number;
  /** The vehicle you were at the wheel of: an arrest impounds it, as any arrest in it does */
  carId?: string;
}

export function endOf(c: Pick<CriticalInjury, 'cause' | 'heat'>): CriticalEnd {
  if (c.cause === 'police') return 'bust';
  if (c.cause === 'friend') return c.heat >= CRITICAL.friendBustHeat ? 'bust' : 'free';
  return 'hospital';
}

/** One from a save, or null when it can't be read */
export function savedInjury(raw: unknown): CriticalInjury | null {
  const c = raw as Partial<CriticalInjury> | null | undefined;
  if (!c || typeof c !== 'object' || !['police', 'gang', 'friend', 'accident'].includes(c.cause as string)) return null;
  const num = (v: unknown, most: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(most, v)) : 0);
  return {
    cause: c.cause!, heat: num(c.heat, HEAT.max), sec: num(c.sec, CRITICAL.bleedSec),
    ...(typeof c.gang === 'string' ? { gang: c.gang } : {}), ...(typeof c.carId === 'string' ? { carId: c.carId } : {}),
  };
}

const PROMPT: Record<CriticalEnd, string> = {
  bust: '[E] Give up and be arrested',
  hospital: '[E] Give up and wake at the hospital',
  free: '[E] Give up and wake at the hospital (no bill)',
};

/** What the HUD shows while you lie there (render/criticalHud.ts) */
export interface CriticalView {
  /** Seconds left */
  left: number;
  /** 0..1 of the time left */
  part: number;
  /** 0..1 while an officer cuffs you */
  cuffs: number | null;
  /** The officer coming for you, or cuffing you */
  officer: string | null;
  end: CriticalEnd;
}

/** Your side: the time, and the officer who comes to cuff you */
export class BleedOut {
  private officer: string | null = null;
  private cuffSec = 0;

  clear(): void {
    this.officer = null;
    this.cuffSec = 0;
  }

  /** Who walks over to cuff you. The others hold back. */
  get walker(): string | null {
    return this.officer;
  }

  /**
   * One step. `officers`: police on foot who could come for you; `reaches`: nothing solid between them and you.
   * True once the time is up or the cuffs are on.
   */
  step(c: CriticalInjury, me: AgentState, officers: readonly AgentState[], reaches: (cop: AgentState) => boolean, dt: number): boolean {
    c.sec += dt;
    if (endOf(c) !== 'bust') this.clear();
    else {
      let cop = officers.find((o) => o.id === this.officer);
      if (!cop) {
        cop = [...officers].sort((a, b) => distXZ(a.pos, me.pos) - distXZ(b.pos, me.pos))[0];
        this.officer = cop?.id ?? null;
        this.cuffSec = 0;
      }
      const beside = cop && distXZ(cop.pos, me.pos) <= CRITICAL.cuffReach && Math.abs(cop.pos.y - me.pos.y) < 1.5 && reaches(cop);
      this.cuffSec = beside ? this.cuffSec + dt : 0;
    }
    return c.sec >= CRITICAL.bleedSec || this.cuffSec >= CRITICAL.cuffSec;
  }

  view(c: CriticalInjury): CriticalView {
    const left = Math.max(0, CRITICAL.bleedSec - c.sec);
    return { left, part: left / CRITICAL.bleedSec, cuffs: this.cuffSec > 0 ? Math.min(1, this.cuffSec / CRITICAL.cuffSec) : null, officer: this.officer, end: endOf(c) };
  }

  /** For friends' games: the state itself, so someone who joins now knows it too */
  news(c: CriticalInjury | undefined): { critical?: { left: number; cuffs?: number } } {
    if (!c) return {};
    const { left, cuffs } = this.view(c);
    return { critical: { left: Math.ceil(left), ...(cuffs === null ? {} : { cuffs: Math.round(cuffs * 20) / 20 }) } };
  }
}

export const mayGiveUp = (c: CriticalInjury): boolean => c.sec >= CRITICAL.giveUpSec;
export const criticalPrompt = (c: CriticalInjury): string | null => (mayGiveUp(c) ? PROMPT[endOf(c)] : null);

/** A friend's critical state from their packet. A relay passes on anything, so one that makes no sense is no news. */
export function friendCritical(p: Pick<PeerStatePacket, 'critical' | 'fallen'>): { left: number; cuffs: number | null } | null {
  const c = p.critical;
  if (!c || typeof c !== 'object' || !p.fallen || !Number.isFinite(c.left) || c.left < 0 || c.left > CRITICAL.bleedSec) return null;
  return { left: c.left, cuffs: typeof c.cuffs === 'number' && c.cuffs >= 0 && c.cuffs <= 1 ? c.cuffs : null };
}

/** Says once when a friend goes critical, and when an officer starts to cuff them */
export class FriendsInTrouble {
  private readonly known = new Map<string, { cuffed: boolean }>();

  step(peers: Iterable<PeerStatePacket>, say: (text: string) => void): void {
    const now = new Set<string>();
    for (const p of peers) {
      const c = friendCritical(p);
      if (!c) continue;
      now.add(p.peerId);
      const was = this.known.get(p.peerId) ?? { cuffed: false };
      if (!this.known.has(p.peerId)) say(`${p.name} is critically injured! Help them up within ${Math.ceil(c.left)}s.`);
      if (c.cuffs !== null && !was.cuffed) say(`An officer is cuffing ${p.name}! Stop them or help ${p.name} up.`);
      this.known.set(p.peerId, { cuffed: was.cuffed || c.cuffs !== null });
    }
    for (const id of this.known.keys()) if (!now.has(id)) this.known.delete(id);
  }
}

/** The officers who kneel over someone to cuff them: yours, and each friend's as their game has it */
export function cuffingOfficers(own: CriticalView | null, peers: Iterable<PeerStatePacket>, friendCops: readonly AgentState[]): Set<string> {
  const out = new Set<string>();
  if (own?.officer && own.cuffs !== null) out.add(own.officer);
  for (const p of peers) {
    if (friendCritical(p)?.cuffs == null) continue;
    const near = friendCops.filter((o) => o.alive && distXZ(o.pos, p.pos) < CRITICAL.cuffReach + 1).sort((a, b) => distXZ(a.pos, p.pos) - distXZ(b.pos, p.pos))[0];
    if (near) out.add(near.id);
  }
  return out;
}

/** Straight away from whatever hit you, for the fall (m/s) */
export function fallAway(me: Vec3, from: Vec3 | null, push: number): Vec3 {
  const dx = from ? me.x - from.x : 0, dz = from ? me.z - from.z : 0, d = Math.hypot(dx, dz) || 1;
  return { x: (dx / d) * push, y: 0.5, z: (dz / d) * push };
}
