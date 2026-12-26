import { createEmptyCrewSave, type SaveStore } from './diskStore';
import {
  MAX_CREW_PLAYERS,
  type CrewRoomSave,
  type PeerStateWire,
  type StoreWire,
  type ServerMessage,
} from './types';
import { isValidId, normalizeCrewCode, validateClientMessage } from './validators';

export interface RoomClient {
  readonly sessionId: string;
  send(msg: ServerMessage): void;
}

interface OnlineSession {
  client: RoomClient;
  playerId: string;
  name: string;
  bayIndex: number;
  lastState: PeerStateWire | null;
}

export type JoinResult =
  | { ok: true; bayIndex: number }
  | { ok: false; error: 'invalid_player_id' | 'invalid_name' | 'room_full' };

/**
 * Authoritative small-crew room (<8 friends, 2-3 online at once, ADR-001 / #25 / #227).
 * Mirrors Colyseus Room lifecycle (`onCreate`, `onJoin`, `onMessage`, `onLeave`, `onDispose`)
 * so Queue 1 #6 can mount it directly onto a Colyseus or WebSocket transport with zero rewrite.
 */
export class CrewRoom {
  public readonly crewCode: string;
  private readonly store: SaveStore;
  private readonly now: () => number;
  private saveState: CrewRoomSave;
  private readonly sessions = new Map<string, OnlineSession>();
  /** The newest word on the Gem Exchange robbery (#558). Not saved: a restarted server starts with a fresh store. */
  private robbery: StoreWire | null = null;

  constructor(crewCode: string, store: SaveStore, now: () => number = () => Date.now()) {
    const normalized = normalizeCrewCode(crewCode);
    if (!normalized) throw new Error(`Invalid crewCode: ${crewCode}`);
    this.crewCode = normalized;
    this.store = store;
    this.now = now;
    this.saveState = createEmptyCrewSave(this.crewCode, this.now());
  }

  public onCreate(): void {
    const existing = this.store.load(this.crewCode);
    if (existing) {
      this.saveState = existing;
    } else {
      this.saveState = createEmptyCrewSave(this.crewCode, this.now());
      this.persist();
    }
  }

  public onJoin(client: RoomClient, playerId: string, name: string): JoinResult {
    if (!isValidId(playerId)) return { ok: false, error: 'invalid_player_id' };
    const cleanName = typeof name === 'string' ? name.trim().slice(0, 32) : '';
    if (!cleanName) return { ok: false, error: 'invalid_name' };

    const bayIndex = this.assignOrFindBay(playerId);
    if (bayIndex === null) {
      client.send({ type: 'error', code: 'room_full', message: `All ${MAX_CREW_PLAYERS} crew bays are claimed.` });
      return { ok: false, error: 'room_full' };
    }

    const ts = this.now();
    const existingPlayer = this.saveState.players[playerId];
    this.saveState.players[playerId] = {
      playerId,
      name: cleanName,
      bayIndex,
      lastSeenMs: ts,
      careerJson: existingPlayer?.careerJson ?? null,
    };
    this.saveState.bayOwners[bayIndex] = playerId;

    this.sessions.set(client.sessionId, {
      client,
      playerId,
      name: cleanName,
      bayIndex,
      lastState: null,
    });

    const onlinePeers: PeerStateWire[] = [];
    for (const sess of this.sessions.values()) {
      if (sess.client.sessionId !== client.sessionId && sess.lastState) {
        onlinePeers.push(sess.lastState);
      }
    }

    client.send({
      type: 'welcome',
      crewCode: this.crewCode,
      playerId,
      bayIndex,
      townClockSec: this.saveState.townClockSec,
      dayNumber: this.saveState.dayNumber,
      blockedBridgeIds: [...this.saveState.blockedBridgeIds],
      brokenGlassIds: [...this.saveState.brokenGlassIds],
      store: this.robbery,
      bayOwners: { ...this.saveState.bayOwners },
      hideoutReservations: { ...this.saveState.hideoutReservations },
      onlinePeers,
      careerJson: this.saveState.players[playerId].careerJson,
    });

    this.persist();
    return { ok: true, bayIndex };
  }

  public onMessage(client: RoomClient, raw: unknown): void {
    const session = this.sessions.get(client.sessionId);
    if (!session) return;

    const parsed = validateClientMessage(raw);
    if (!parsed.ok) {
      client.send({ type: 'error', code: 'invalid_message', message: parsed.error });
      return;
    }

    const msg = parsed.msg;
    switch (msg.type) {
      case 'state': {
        const stamped: PeerStateWire = {
          ...msg.payload,
          peerId: session.playerId,
          bayIndex: session.bayIndex,
          ts: this.now(),
        };
        session.lastState = stamped;
        this.broadcast({ type: 'peer_state', payload: stamped }, client.sessionId);
        break;
      }
      case 'claim_hideout': {
        const currentOwner = this.saveState.hideoutReservations[msg.hideoutId];
        if (currentOwner && currentOwner !== session.playerId) {
          client.send({
            type: 'error',
            code: 'hideout_already_owned',
            message: `Hideout ${msg.hideoutId} is already reserved by another crew member.`,
          });
          return;
        }
        this.saveState.hideoutReservations[msg.hideoutId] = session.playerId;
        this.persist();
        this.broadcast({ type: 'hideout_updated', hideoutId: msg.hideoutId, ownerId: session.playerId });
        break;
      }
      case 'release_hideout': {
        const currentOwner = this.saveState.hideoutReservations[msg.hideoutId];
        if (currentOwner !== session.playerId) {
          client.send({
            type: 'error',
            code: 'not_hideout_owner',
            message: `You do not own hideout ${msg.hideoutId}.`,
          });
          return;
        }
        delete this.saveState.hideoutReservations[msg.hideoutId];
        this.persist();
        this.broadcast({ type: 'hideout_updated', hideoutId: msg.hideoutId, ownerId: null });
        break;
      }
      case 'door': {
        this.broadcast({ type: 'door', peerId: session.playerId, doorId: msg.doorId }, client.sessionId);
        break;
      }
      case 'radio': {
        this.broadcast({ type: 'radio', peerId: session.playerId, driverId: msg.driverId, setting: msg.setting }, client.sessionId);
        break;
      }
      case 'glass': {
        const seen = new Set(this.saveState.brokenGlassIds);
        const added: string[] = [];
        for (const id of msg.ids) {
          if (!seen.has(id)) {
            seen.add(id);
            this.saveState.brokenGlassIds.push(id);
            added.push(id);
          }
        }
        if (added.length > 0) {
          this.persist();
          this.broadcast({ type: 'glass', peerId: session.playerId, ids: added }, client.sessionId);
        }
        break;
      }
      case 'store_act': {
        this.broadcast({ type: 'store_act', peerId: session.playerId, act: msg.act }, client.sessionId);
        break;
      }
      case 'store': {
        // with friends in the room, neither an older state nor a newcomer's own robbery replaces the one in progress
        const kept = this.robbery;
        if (kept && this.sessions.size > 1 && (msg.state.epoch !== kept.epoch || msg.state.rev <= kept.rev)) break;
        this.robbery = msg.state;
        this.broadcast({ ...msg, peerId: session.playerId }, client.sessionId);
        break;
      }
      case 'chat_event': {
        this.broadcast({ type: 'chat_event', peerId: session.playerId, text: msg.text }, client.sessionId);
        break;
      }
      case 'save_career': {
        const rec = this.saveState.players[session.playerId];
        if (rec) {
          rec.careerJson = msg.careerJson;
          rec.lastSeenMs = this.now();
          this.persist();
        }
        break;
      }
      case 'set_blocked_bridges': {
        this.saveState.blockedBridgeIds = [...msg.blockedBridgeIds];
        this.persist();
        this.broadcast({
          type: 'world_sync',
          townClockSec: this.saveState.townClockSec,
          dayNumber: this.saveState.dayNumber,
          blockedBridgeIds: [...this.saveState.blockedBridgeIds],
        });
        break;
      }
    }
  }

  public onLeave(client: RoomClient): void {
    const session = this.sessions.get(client.sessionId);
    if (!session) return;
    this.sessions.delete(client.sessionId);
    const rec = this.saveState.players[session.playerId];
    if (rec) rec.lastSeenMs = this.now();
    // Bay ownership and hideoutReservations deliberately stay persisted for offline crewmates (#227).
    this.persist();
    this.broadcast({ type: 'peer_leave', peerId: session.playerId });
  }

  public onDispose(): void {
    this.persist();
    this.sessions.clear();
  }

  public getSnapshot(): Readonly<CrewRoomSave> {
    return this.saveState;
  }

  private assignOrFindBay(playerId: string): number | null {
    for (let bay = 1; bay <= MAX_CREW_PLAYERS; bay++) {
      if (this.saveState.bayOwners[bay] === playerId) return bay;
    }
    for (let bay = 1; bay <= MAX_CREW_PLAYERS; bay++) {
      if (!this.saveState.bayOwners[bay]) return bay;
    }
    return null;
  }

  private broadcast(msg: ServerMessage, excludeSessionId?: string): void {
    for (const sess of this.sessions.values()) {
      if (excludeSessionId && sess.client.sessionId === excludeSessionId) continue;
      sess.client.send(msg);
    }
  }

  private persist(): void {
    this.saveState.updatedAtMs = this.now();
    this.store.save(this.saveState);
  }
}
