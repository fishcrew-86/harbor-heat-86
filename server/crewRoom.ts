import { createEmptyCrewSave, type SaveStore } from './diskStore';
import {
  MAX_CREW_PLAYERS,
  type CrewRoomSave,
  type PeerStateWire,
  type PropWire,
  type StoreWire,
  type VaultWire,
  type ServerMessage,
} from './types';
import { compareStores } from './storeRank';
import { emptyLoot, TownLoot } from './townLoot';
import { emptyCash, TownCash } from './cashGifts';
import { TownTime } from './townTime';
import { compareVaults } from './vaultRank';
import { isValidId, MAX_BROKEN_GLASS, MAX_KNOCKED_PROPS, normalizeCrewCode, validateClientMessage } from './validators';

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
  /** In the menu, alone in town as far as their game knows */
  paused?: boolean;
}

/** Games forget a silent player after this long too */
const HOST_QUIET_MS = 4000;
/** A town that couldn't be written to disk is tried again this often */
const SAVE_RETRY_MS = 5000;
/** While people play the town is written at least this often, so a crash hardly costs it any time */
const SAVE_EVERY_MS = 60_000;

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
  private loot: TownLoot;
  private cash: TownCash;
  private time: TownTime;
  private readonly sessions = new Map<string, OnlineSession>();
  /** When the last save failed, or null when the disk has everything */
  private saveFailedAt: number | null = null;
  /** The newest word on the Gem Exchange robbery (#558). Not saved: a restarted server starts with a fresh store. */
  private robbery: StoreWire | null = null;
  /** The same for the casino and the precinct, by their id */
  private readonly vaults = new Map<string, VaultWire>();
  /** Street props lying about (#141), and when each is due to stand back up. Not saved: they all stand again after a restart. */
  private readonly knocked = new Map<string, { prop: PropWire; until: number }>();

  constructor(crewCode: string, store: SaveStore, now: () => number = () => Date.now()) {
    const normalized = normalizeCrewCode(crewCode);
    if (!normalized) throw new Error(`Invalid crewCode: ${crewCode}`);
    this.crewCode = normalized;
    this.store = store;
    this.now = now;
    this.saveState = createEmptyCrewSave(this.crewCode, this.now());
    this.loot = new TownLoot(this.saveState.loot ??= emptyLoot(), this.now);
    this.cash = new TownCash(this.saveState.cash ??= emptyCash());
    this.time = new TownTime(this.saveState, this.now);
  }

  public onCreate(): void {
    const existing = this.store.load(this.crewCode);
    if (existing) {
      this.saveState = existing;
    } else {
      this.saveState = createEmptyCrewSave(this.crewCode, this.now());
    }
    this.loot = new TownLoot(this.saveState.loot ??= emptyLoot(), this.now);
    this.cash = new TownCash(this.saveState.cash ??= emptyCash());
    this.time = new TownTime(this.saveState, this.now);
    if (!existing) this.persist();
  }

  public onJoin(client: RoomClient, playerId: string, name: string): JoinResult {
    if (!isValidId(playerId)) return { ok: false, error: 'invalid_player_id' };
    const cleanName = typeof name === 'string' ? name.trim().slice(0, 32) : '';
    if (!cleanName) return { ok: false, error: 'invalid_name' };

    const bayIndex = this.assignOrFindBay(playerId);
    if (bayIndex === null) {
      client.send({ type: 'error', code: 'room_full', message: `All ${MAX_CREW_PLAYERS} garages in this town are taken. Ask the friend who runs it to free one.` });
      return { ok: false, error: 'room_full' };
    }

    this.advanceTime();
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
      knockedProps: [...this.knocked.values()].map(({ prop, until }) => ({ ...prop, remainingSec: Math.max(0, until - this.now()) / 1000 })),
      store: this.robbery,
      vaults: [...this.vaults.values()],
      bayOwners: { ...this.saveState.bayOwners },
      hideoutReservations: { ...this.saveState.hideoutReservations },
      ownerNames: Object.fromEntries(Object.values(this.saveState.hideoutReservations).map((id) => [id, this.saveState.players[id]?.name ?? 'a friend'])),
      onlinePeers,
      loot: [...this.loot.ground],
      careerJson: this.saveState.players[playerId].careerJson,
    });

    for (const item of this.loot.onTheWay(playerId)) client.send({ type: 'loot_taken', id: item.id, by: playerId, item });
    for (const gift of this.cash.onTheWay(playerId)) client.send({ type: 'cash_gift', gift });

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

    this.advanceTime();
    const msg = parsed.msg;
    switch (msg.type) {
      case 'state': {
        const since = this.now() - (this.saveFailedAt ?? this.saveState.updatedAtMs);
        if (since >= (this.saveFailedAt === null ? SAVE_EVERY_MS : SAVE_RETRY_MS)) this.persist();
        const stamped: PeerStateWire = {
          ...msg.payload,
          peerId: session.playerId,
          bayIndex: session.bayIndex,
          ts: this.now(),
        };
        session.lastState = stamped;
        if (stamped.name !== session.name) {
          // an invite link lets them in before they have typed their name
          session.name = stamped.name;
          this.saveState.players[session.playerId].name = stamped.name;
          this.persist();
        }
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
        this.broadcast({ type: 'hideout_updated', hideoutId: msg.hideoutId, ownerId: session.playerId, ownerName: session.name });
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
        this.broadcast({ ...msg, peerId: session.playerId }, client.sessionId);
        break;
      }
      case 'shot':
      case 'car_ram':
      case 'bot_bullet':
      case 'crowd':
      case 'crowd_hit':
      case 'crowd_act':
      case 'cop_hit':
      case 'officer_hit':
      case 'elevators':
      case 'elevator_call':
      case 'traffic':
      case 'traffic_bump':
      case 'till_claim':
      case 'tills': // not only the host's: a newcomer may have just become host, and this tells them what was robbed
      case 'bridge_smashed': {
        this.broadcast({ ...msg, peerId: session.playerId }, client.sessionId);
        break;
      }
      case 'away': {
        session.lastState = null;
        this.broadcast({ type: 'peer_leave', peerId: session.playerId }, client.sessionId);
        break;
      }
      case 'pause': {
        session.paused = msg.on;
        break;
      }
      case 'help_up': {
        this.broadcast({ type: 'help_up', peerId: session.playerId, to: msg.to }, client.sessionId);
        break;
      }
      case 'break_out': {
        this.broadcast({ type: 'break_out', peerId: session.playerId, to: msg.to }, client.sessionId);
        break;
      }
      case 'litter_help': {
        this.broadcast({ type: 'litter_help', peerId: session.playerId, to: msg.to, litter: msg.litter }, client.sessionId);
        break;
      }
      case 'placed': {
        this.broadcast({ type: 'placed', peerId: session.playerId, items: msg.items }, client.sessionId);
        break;
      }
      case 'radio': {
        this.broadcast({ type: 'radio', peerId: session.playerId, driverId: msg.driverId, setting: msg.setting }, client.sessionId);
        break;
      }
      case 'cargo_swap': {
        const passenger = session.lastState;
        const driver = [...this.sessions.values()].find(s => s.playerId === msg.driverId);
        const cargo = driver?.lastState?.car?.cargo;
        if (passenger?.riding?.driverId === msg.driverId && !passenger.inVehicle && driver?.lastState?.inVehicle
          && cargo?.revision === msg.revision && Math.max(msg.from, msg.to) < cargo.labels.length) {
          driver.client.send({ ...msg, peerId: session.playerId });
        }
        break;
      }
      case 'coop_drop': {
        this.broadcast({ type: 'coop_drop', peerId: session.playerId, driverId: msg.driverId }, client.sessionId);
        break;
      }
      case 'coop_payout': {
        this.broadcast({ type: 'coop_payout', peerId: session.playerId, toPeerId: msg.toPeerId, amount: msg.amount, currency: msg.currency, label: msg.label }, client.sessionId);
        break;
      }
      case 'glass': { // anyone's: whoever is first breaks it, and a second time changes nothing
        const seen = new Set(this.saveState.brokenGlassIds);
        const added: string[] = [];
        for (const id of msg.ids) {
          if (!seen.has(id) && seen.size < MAX_BROKEN_GLASS) {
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
      case 'props': { // anyone's: whoever hits one says how it falls
        for (const prop of msg.props) this.knocked.set(prop.id, { prop, until: this.now() + prop.remainingSec * 1000 });
        // made-up ones never stand up: the longest overdue make room
        const spare = this.knocked.size - MAX_KNOCKED_PROPS;
        if (spare > 0) for (const [id] of [...this.knocked].sort(([, a], [, b]) => a.until - b.until).slice(0, spare)) this.knocked.delete(id);
        this.broadcast({ type: 'props', peerId: session.playerId, props: msg.props }, client.sessionId);
        break;
      }
      case 'props_up': {
        if (!this.mayHost(session)) return;
        for (const id of msg.ids) this.knocked.delete(id);
        this.broadcast({ type: 'props_up', peerId: session.playerId, ids: msg.ids }, client.sessionId);
        break;
      }
      case 'store_act': {
        this.broadcast({ type: 'store_act', peerId: session.playerId, act: msg.act }, client.sessionId);
        break;
      }
      case 'store': {
        // with friends in the room, neither an older state nor a newcomer's own robbery replaces the one in progress
        const kept = this.robbery;
        if (kept && this.sessions.size > 1 && compareStores(msg.state, kept) <= 0) break;
        this.robbery = msg.state;
        this.broadcast({ ...msg, peerId: session.playerId }, client.sessionId);
        break;
      }
      case 'vault_act': {
        this.broadcast({ type: 'vault_act', peerId: session.playerId, heist: msg.heist, act: msg.act }, client.sessionId);
        break;
      }
      case 'vault': {
        const kept = this.vaults.get(msg.state.id);
        // a word meant for one player always reaches them: they weigh it against their own
        const stands = !kept || this.sessions.size < 2 || compareVaults(msg.state, kept) > 0;
        if (stands) this.vaults.set(msg.state.id, msg.state);
        else if (msg.forPeer === undefined) break;
        this.broadcast({ ...msg, peerId: session.playerId }, client.sessionId);
        break;
      }
      case 'chat_event': {
        this.broadcast({ type: 'chat_event', peerId: session.playerId, text: msg.text }, client.sessionId);
        break;
      }
      case 'crew_say':
      case 'crew_ping':
        // who said it is the server's to say
        this.broadcast({ ...msg, peerId: session.playerId }, client.sessionId);
        break;
      case 'loot_drop': {
        const { item } = msg;
        const result = this.loot.drop(item);
        if (result === 'full') client.send({ type: 'loot_refused', id: item.id });
        else if (result === 'added') {
          this.persist();
          this.broadcast({ type: 'loot_added', item });
        } else if (this.loot.has(item.id)) client.send({ type: 'loot_added', item: this.loot.live(item) });
        else client.send({ type: 'loot_taken', id: item.id, by: '' });
        break;
      }
      case 'loot_take': {
        const { id, keep } = msg;
        const me = session.playerId;
        const item = this.loot.take(me, id, keep) ?? this.loot.onTheWay(me).find((i) => i.id === id);
        if (!item) {
          client.send({ type: 'loot_taken', id, by: '' });
          return;
        }
        this.persist();
        client.send({ type: 'loot_taken', id, by: keep ? me : '', ...(keep ? { item } : {}) });
        this.broadcast({ type: 'loot_taken', id, by: keep ? me : '' }, client.sessionId);
        break;
      }
      case 'loot_got': {
        this.loot.got(session.playerId, msg.id);
        this.persist();
        break;
      }
      case 'cash_give': {
        const { gift } = msg;
        const friend = [...this.sessions.values()].find((s) => s.playerId === gift.to && s.lastState);
        const result = this.cash.give(session.playerId, session.name, gift, session.lastState, friend?.lastState ?? null);
        this.persist();
        if (result !== 'ok') {
          client.send({ type: 'cash_refused', id: gift.id, reason: result });
          return;
        }
        client.send({ type: 'cash_sent', id: gift.id });
        // still on its way: every game of theirs hears it, and the one that keeps it says so
        const arrival = this.cash.onTheWay(gift.to).find((a) => a.id === gift.id);
        if (arrival) for (const s of this.sessions.values()) if (s.playerId === gift.to) s.client.send({ type: 'cash_gift', gift: arrival });
        break;
      }
      case 'cash_got': {
        this.cash.got(session.playerId, msg.id);
        this.persist();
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
        if (!this.mayHost(session)) return;
        const changed = msg.blockedBridgeIds.join() !== this.saveState.blockedBridgeIds.join();
        this.saveState.blockedBridgeIds = [...msg.blockedBridgeIds];
        if (changed) this.persist();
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
    this.advanceTime();
    this.sessions.delete(client.sessionId);
    // whoever is left plays on without telling the server, so the room's word on these robberies gets old
    if (this.sessions.size < 2) {
      if (this.robbery) this.robbery = { ...this.robbery, shared: false };
      for (const [id, vault] of this.vaults) this.vaults.set(id, { ...vault, shared: false });
    }
    const rec = this.saveState.players[session.playerId];
    if (rec) rec.lastSeenMs = this.now();
    // Bay ownership and hideoutReservations deliberately stay persisted for offline crewmates (#227).
    this.persist();
    this.broadcast({ type: 'peer_leave', peerId: session.playerId });
  }

  /** The last player left: the town tidies up, so nobody comes back to old roadblocks and every window broken */
  public onEmpty(): void {
    this.saveState.brokenGlassIds = [];
    this.saveState.blockedBridgeIds = [];
    this.knocked.clear();
    this.persist();
  }

  /**
   * The host gives a garage back to the town (#716): `playerId` is new here if they return. False when it isn't theirs any
   * more, or while they are playing.
   */
  public freeBay(bay: number, playerId: string): boolean {
    const save = this.saveState;
    if (save.bayOwners[bay] !== playerId || [...this.sessions.values()].some((s) => s.playerId === playerId)) return false;
    delete save.bayOwners[bay];
    delete save.players[playerId];
    for (const [hideoutId, owner] of Object.entries(save.hideoutReservations)) {
      if (owner !== playerId) continue;
      delete save.hideoutReservations[hideoutId];
      this.broadcast({ type: 'hideout_updated', hideoutId, ownerId: null });
    }
    for (const item of this.loot.giveUp(playerId)) this.broadcast({ type: 'loot_added', item: this.loot.live(item) });
    this.persist();
    return true;
  }

  public onDispose(): void {
    this.persist();
    this.sessions.clear();
  }

  public getSnapshot(): Readonly<CrewRoomSave> {
    return this.saveState;
  }

  /**
   * Until the server runs the town itself, one player's game does: the lowest id of everyone heard from lately. The
   * games pick theirs the same way (RoomSyncAdapter.isHost).
   */
  private mayHost(session: OnlineSession): boolean {
    const since = this.now() - HOST_QUIET_MS;
    const ids = [...this.sessions.values()].filter((s) => s === session || (s.lastState?.ts ?? 0) >= since).map((s) => s.playerId);
    return ids.sort()[0] === session.playerId;
  }

  /** Call before anything changes who is in town: the time since the last call went by under the old situation */
  private advanceTime(): void {
    const since = this.now() - HOST_QUIET_MS;
    const all = [...this.sessions.values()];
    // ADR-034: the menu stops the town only for someone alone in it
    this.time.advance(all.some((s) => s.paused) && !all.some((s) => !s.paused && (s.lastState?.ts ?? 0) >= since));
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

  /** A full disk, or a backup or virus scan holding the file, must not end the town for everyone in it */
  private persist(): void {
    this.advanceTime();
    this.saveState.updatedAtMs = this.now();
    try {
      this.store.save(this.saveState);
      if (this.saveFailedAt !== null) console.log('The town is saved again.');
      this.saveFailedAt = null;
    } catch (error) {
      if (this.saveFailedAt === null) console.error('Could not save the town. Everyone can play on; trying again every few seconds.', error);
      this.saveFailedAt = this.now();
    }
  }
}
