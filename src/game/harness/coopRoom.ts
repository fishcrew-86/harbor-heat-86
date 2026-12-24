import { createEmptyPlayerInput } from '../sim/botAI';
import type { PlayerInput } from '../data/types';
import { GameSimulation } from '../sim/simulation';
import { AgentHarness, TICK_DT } from './agentHarness';

/**
 * Two or three whole games in one process, connected the way friends' browsers are (#566). Each player has their own
 * GameSimulation and RoomSyncAdapter, unchanged: only the browser around them is replaced, i.e. BroadcastChannel,
 * WebSocket, localStorage and the clock. Time only passes in `tick`, so runs are repeatable and never wait.
 *
 * - `tabs`: players share one browser, linked by BroadcastChannel (and one localStorage).
 * - `relay`: players are on their own machines, linked by `?ws=` through a relay that passes every message to the others.
 */
export type Link = 'tabs' | 'relay';

const RELAY = 'ws://localhost:7999';

interface Endpoint {
  owner: Player;
  receive: (data: unknown) => void;
}

export interface Player {
  readonly name: string;
  readonly h: AgentHarness;
  /** One-way delay to and from this player (ms) */
  delayMs: number;
  /** No network: what they send is lost, and so is what the others send them */
  offline: boolean;
  /** Tab in the background: the browser stops running the game but messages still arrive */
  asleep: boolean;
  /** Their browser's storage */
  storage: Map<string, string>;
}

export interface Books {
  money: number;
  goods: string;
}

/** What a player has: every dollar they hold, and every item in their hands, vehicles, home and world */
export function booksOf(h: AgentHarness): Books {
  const c = h.sim.career;
  const live = h.sim.items.filter((i) => !i.consumed);
  const cash = live.filter((i) => i.kind === 'cash_dirty').reduce((sum, i) => sum + i.value, 0);
  const safes = Object.values(c.frontSafes).reduce((sum, s) => sum + s.dirty, 0);
  const goods = [
    ...live.map((i) => i.kind),
    ...c.placeableInventory.map((i) => `packed ${i.kind}`),
    ...c.hiddenItems.map((i) => `hidden ${i.kind}`),
    ...Object.entries(c.utilityBelt).filter(([, has]) => has).map(([tool]) => `tool ${tool}`),
  ];
  return {
    money: Math.round(c.cleanCash + c.bankCash + c.dirtyCash + c.hideoutDirtyCash + c.safeDirtyCash + cash + safes - c.loanSharkDebt),
    goods: goods.sort().join(', '),
  };
}

export class CoopRoom {
  readonly players: Player[] = [];
  /** Every message sent, as it went out */
  readonly sent: { from: string; msg: { type: string } & Record<string, unknown> }[] = [];
  private nowMs = 1_000_000;
  private seq = 0;
  private queue: { at: number; seq: number; run: () => void }[] = [];
  private readonly channels = new Map<string, Set<Endpoint>>();
  private readonly sockets = new Set<Endpoint & { drop: () => void }>();
  private readonly lastArrival = new Map<string, number>();
  private readonly stepOf = new Map<Player, GameSimulation['step']>();
  private current: Player | null = null;
  private readonly sharedStorage = new Map<string, string>();
  private readonly restore: () => void;

  constructor(private readonly link: Link) {
    const names = ['BroadcastChannel', 'WebSocket', 'localStorage'] as const;
    const real = names.map((n) => Object.getOwnPropertyDescriptor(globalThis, n));
    const realNow = Date.now;
    this.restore = () => {
      Date.now = realNow;
      names.forEach((n, i) => {
        if (real[i]) Object.defineProperty(globalThis, n, real[i]);
        else delete (globalThis as Record<string, unknown>)[n];
      });
    };
    const room = this;
    const set = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });

    set('localStorage', {
      getItem: (k: string) => room.current?.storage.get(k) ?? null,
      setItem: (k: string, v: string) => void room.current?.storage.set(k, String(v)),
    });

    set('BroadcastChannel', class {
      onmessage: ((ev: { data: unknown }) => void) | null = null;
      private readonly end: Endpoint = { owner: room.current!, receive: (data) => this.onmessage?.({ data }) };
      private readonly peers: Set<Endpoint>;
      constructor(name: string) {
        // a channel never leaves its browser
        const key = link === 'tabs' ? name : `${name} on ${room.current!.name}`;
        if (!room.channels.has(key)) room.channels.set(key, new Set());
        this.peers = room.channels.get(key)!;
        this.peers.add(this.end);
      }
      postMessage(msg: unknown) {
        room.log(this.end.owner, msg);
        for (const to of this.peers) if (to !== this.end) room.send(this.end.owner, to.owner, () => this.peers.has(to) && to.receive(structuredClone(msg)));
      }
      close() {
        this.peers.delete(this.end);
      }
    });

    set('WebSocket', class {
      static readonly OPEN = 1;
      readyState = 0;
      onopen: (() => void) | null = null;
      onclose: (() => void) | null = null;
      onmessage: ((ev: { data: string }) => void) | null = null;
      private readonly end = {
        owner: room.current!,
        receive: (data: unknown) => this.onmessage?.({ data: data as string }),
        drop: () => this.shut(),
      };
      constructor(readonly url: string) {
        const { owner } = this.end;
        room.after(2 * owner.delayMs, () => {
          if (this.readyState === 3) return;
          if (owner.offline) return this.shut();
          this.readyState = 1;
          room.sockets.add(this.end);
          this.onopen?.();
        }, owner);
      }
      private shut() {
        if (this.readyState === 3) return;
        this.readyState = 3;
        room.sockets.delete(this.end);
        this.onclose?.();
      }
      send(data: string) {
        room.log(this.end.owner, JSON.parse(data));
        for (const to of room.sockets) if (to !== this.end) room.send(this.end.owner, to.owner, () => room.sockets.has(to) && to.receive(data));
      }
      close() {
        this.shut();
      }
    });
    Date.now = () => Math.floor(this.nowMs);
  }

  private log(from: Player, msg: unknown): void {
    this.sent.push({ from: from.name, msg: msg as CoopRoom['sent'][number]['msg'] });
  }

  private after(ms: number, run: () => void, as: Player): void {
    this.queue.push({ at: this.nowMs + ms, seq: this.seq++, run: () => this.as(as, run) });
  }

  /** Messages between two players arrive in the order they were sent, however the delay changes */
  private send(from: Player, to: Player, run: () => void): void {
    if (from.offline || to.offline) return;
    const route = `${from.name}>${to.name}`;
    const at = Math.max(this.lastArrival.get(route) ?? 0, this.nowMs + from.delayMs + to.delayMs);
    this.lastArrival.set(route, at);
    this.after(at - this.nowMs, () => !to.offline && run(), to);
  }

  /** Runs `fn` in this player's browser */
  private as<T>(p: Player, fn: () => T): T {
    const was = this.current;
    this.current = p;
    try {
      return fn();
    } finally {
      this.current = was;
    }
  }

  /** Opens the game. The lowest name in the room hosts, as the lowest id does. `storage` is an earlier visit's. */
  join(name: string, { bay = this.players.length + 1, delayMs = 0, storage }: { bay?: number; delayMs?: number; storage?: Map<string, string> } = {}): AgentHarness {
    const p = { name, delayMs, offline: false, asleep: false, storage: storage ?? (this.link === 'tabs' ? this.sharedStorage : new Map()) } as Player;
    const sim = this.as(p, () => new GameSimulation('coop', this.link === 'relay' ? RELAY : undefined, undefined, `coop-bay${bay}`, bay));
    Object.defineProperty(sim.roomSync, 'peerId', { value: name });
    const step = sim.step.bind(sim);
    this.stepOf.set(p, step);
    // whichever game a scenario plays, everyone's time passes with it
    sim.step = (input, dt) => this.step(new Map([[p, input]]), dt);
    Object.assign(p, { h: new AgentHarness({ sim }) });
    this.players.push(p);
    return p.h;
  }

  player(h: AgentHarness): Player {
    return this.players.find((p) => p.h === h)!;
  }

  /** Closes the game properly. Returns the storage, to come back with. */
  leave(h: AgentHarness): Map<string, string> {
    const p = this.player(h);
    this.as(p, () => p.h.sim.dispose());
    this.players.splice(this.players.indexOf(p), 1);
    return p.storage;
  }

  /** The browser died: nobody hears a word */
  crash(h: AgentHarness): Map<string, string> {
    const p = this.player(h);
    p.offline = true;
    return this.leave(h);
  }

  /** The connection drops, and the browser notices */
  drop(h: AgentHarness): void {
    const p = this.player(h);
    p.offline = true;
    for (const s of [...this.sockets]) if (s.owner === p) this.as(p, s.drop);
  }

  private step(inputs: Map<Player, PlayerInput>, dt: number): void {
    this.nowMs += dt * 1000;
    for (;;) {
      const due = this.queue.filter((m) => m.at <= this.nowMs + 1e-6).sort((a, b) => a.at - b.at || a.seq - b.seq)[0];
      if (!due) break;
      this.queue.splice(this.queue.indexOf(due), 1);
      due.run();
    }
    for (const p of [...this.players]) {
      if (!p.asleep) this.as(p, () => this.stepOf.get(p)!(inputs.get(p) ?? createEmptyPlayerInput(), dt));
    }
  }

  /** Presses one of the game's buttons for this player, in their own browser: anything that saves goes to their storage */
  click<T>(h: AgentHarness, action: (sim: GameSimulation) => T): T {
    return this.as(this.player(h), () => action(h.sim));
  }

  /** Everyone plays for `sec`, holding what `held` gives them */
  tick(sec: number, held: [AgentHarness, Partial<PlayerInput>][] = []): void {
    const inputs = new Map(held.map(([h, input]) => [this.player(h), { ...createEmptyPlayerInput(), ...input }]));
    for (let i = Math.max(1, Math.round(sec / TICK_DT)); i > 0; i--) this.step(inputs, TICK_DT);
  }

  /** The players press at the very same moment */
  together(presses: [AgentHarness, Partial<PlayerInput>][]): void {
    this.tick(TICK_DT, presses);
  }

  close(): void {
    this.restore();
  }
}

/**
 * Plays `run` in a room, then counts every player's money and goods. They must be what they were when that player
 * joined, plus what `run` says was earned or spent with `earned`.
 */
export function coop(link: Link, run: (room: CoopRoom, earned: (h: AgentHarness, money: number, goods?: string[]) => void) => void): () => void {
  return () => {
    const room = new CoopRoom(link);
    const opened = new Map<AgentHarness, Books>();
    const change = new Map<AgentHarness, { money: number; goods: string[] }>();
    const { join, leave } = room;
    const check = (h: AgentHarness) => {
      const was = opened.get(h)!;
      const extra = change.get(h) ?? { money: 0, goods: [] };
      const now = booksOf(h);
      const name = room.player(h).name;
      const goods = [...(was.goods ? was.goods.split(', ') : []), ...extra.goods].sort().join(', ');
      if (now.money !== was.money + extra.money) throw new Error(`${name} has $${now.money}, but should have $${was.money + extra.money}`);
      if (now.goods !== goods) throw new Error(`${name} has goods:\n${now.goods}\nbut should have:\n${goods}`);
    };
    room.join = (...args) => {
      const h = join.apply(room, args);
      opened.set(h, booksOf(h));
      return h;
    };
    room.leave = (h) => {
      check(h);
      return leave.call(room, h);
    };
    try {
      run(room, (h, money, goods = []) => {
        const was = change.get(h) ?? { money: 0, goods: [] };
        change.set(h, { money: was.money + money, goods: [...was.goods, ...goods] });
      });
      for (const p of room.players) check(p.h);
    } finally {
      room.close();
    }
  };
}
