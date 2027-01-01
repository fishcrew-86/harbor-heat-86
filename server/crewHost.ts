import { createHash } from 'node:crypto';
import { CrewRoom, type RoomClient } from './crewRoom';
import type { SaveStore } from './diskStore';
import { PROTOCOL, type ServerMessage } from './types';
import { normalizeCrewCode } from './validators';

/** Friends plus a few spares: tabs being reloaded, and somebody trying codes */
export const MAX_CONNECTIONS = 32;
/** A wrong code is answered this late, so trying them all takes forever */
export const WRONG_CODE_MS = 1000;
/** Who connects and says nothing is sent away */
export const HELLO_MS = 10_000;
/** Every player hears from the server at least this often. The game gives up on a line that stays silent for longer (net/crewLink.ts). */
export const BEAT_MS = 4000;
const KEY_RE = /^[a-f0-9]{32}$/;

export interface Wire {
  send(msg: ServerMessage): void;
  close(): void;
}

export interface Caller {
  receive(text: string): void;
  gone(): void;
}

/** Everyone else sees a player's id, so it is never the secret key their browser proves itself with */
export const playerIdFor = (key: string): string => `p_${createHash('sha256').update(key).digest('hex').slice(0, 16)}`;

/** Lets friends into the one town this server runs (ADR-013). Knows nothing about sockets: index.ts plugs those in. */
export class CrewHost {
  readonly room: CrewRoom;
  private readonly playing = new Map<string, { client: RoomClient; wire: Wire }>();
  private connections = 0;
  private seq = 0;

  constructor(
    code: string,
    store: SaveStore,
    now?: () => number,
    private readonly later: (run: () => void, ms: number) => void = (run, ms) => void setTimeout(run, ms).unref(),
    private readonly idFor = playerIdFor,
    /** The build of the page it hands out right now */
    build?: () => string | undefined,
  ) {
    this.room = new CrewRoom(code, store, now, build);
    this.room.onCreate();
  }

  get online(): number {
    return this.playing.size;
  }

  connect(wire: Wire): Caller {
    this.connections += 1;
    const client: RoomClient = { sessionId: `s${++this.seq}`, send: (msg) => wire.send(msg) };
    let playerId: string | null = null;
    let state: 'new' | 'refused' | 'in' | 'gone' = 'new';

    const refuse = (code: string, message: string, ms = 0) => {
      state = 'refused';
      const tell = () => {
        if (state !== 'refused') return;
        wire.send({ type: 'error', code, message });
        wire.close();
      };
      if (ms) this.later(tell, ms);
      else tell();
    };
    const leave = () => {
      if (playerId === null || this.playing.get(playerId)?.client !== client) return;
      this.playing.delete(playerId);
      this.room.onLeave(client);
      if (!this.playing.size) this.room.onEmpty();
    };

    if (this.connections > MAX_CONNECTIONS) refuse('server_busy', 'Too many people are connecting. Try again soon.');
    else this.later(() => { if (state === 'new') refuse('no_hello', 'Nobody introduced themselves.'); }, HELLO_MS);

    return {
      receive: (text) => {
        if (state !== 'new' && state !== 'in') return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(text);
        } catch {
          return;
        }
        if (state === 'in') return this.room.onMessage(client, msg);
        if (!msg || msg.type !== 'hello') return refuse('no_hello', 'Nobody introduced themselves.');
        if (msg.protocol !== PROTOCOL) return refuse('old_version', 'The game was updated. Reload the page.');
        if (normalizeCrewCode(String(msg.code ?? '')) !== this.room.crewCode) return refuse('wrong_code', 'That crew code isn’t right.', WRONG_CODE_MS);
        if (typeof msg.key !== 'string' || !KEY_RE.test(msg.key)) return refuse('bad_key', 'This browser could not introduce itself. Reload the page.');
        const id = this.idFor(msg.key);
        // the same browser again: a second tab, or a reload before the old connection was missed
        const before = this.playing.get(id);
        if (before) {
          this.playing.delete(id);
          this.room.onLeave(before.client);
          before.wire.send({ type: 'error', code: 'replaced', message: 'You’re playing in another tab.' });
          before.wire.close();
        }
        const joined = this.room.onJoin(client, id, String(msg.name ?? '').trim() || 'Runner');
        if (!joined.ok) {
          state = 'refused'; // the room said why
          return wire.close();
        }
        playerId = id;
        state = 'in';
        this.playing.set(id, { client, wire });
        const beat = () => {
          if (this.playing.get(id)?.client !== client) return;
          wire.send({ type: 'beat' });
          this.later(beat, BEAT_MS);
        };
        this.later(beat, BEAT_MS);
      },
      gone: () => {
        if (state === 'gone') return;
        state = 'gone';
        this.connections -= 1;
        leave();
      },
    };
  }

  close(): void {
    for (const { wire } of this.playing.values()) wire.close();
    this.playing.clear();
    this.room.onDispose();
  }
}
