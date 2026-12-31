import { flatCount, needsRepair } from './flatTyres';
import { ESSENTIALS, activeEssential, isEssential, stashRoom } from '../data/essentials';
import { inFenceBackRoom } from '../data/fenceShop';
import { getHideoutFuseBoxWorldPos, getHideoutKeypadWorldPos, getHideoutListing, getHideoutStorageWorldPos, type HideoutListing } from '../data/hideoutCatalog';
import { ITEM_TEMPLATES } from '../data/itemConfig';
import { resolveCityPlacementVec3 } from '../data/sites';
import type { AgentState, FrontBusinessDef, ItemEntity, ItemKind, LockedCrateKind, PrinterKind } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import {
  BANK_WITHDRAWAL, bankFrozen, cleanFunds, FIRST_FRONT_DIRTY_MULTIPLIER, FRONT_REFUSES_AT_HEAT, IMPOUND_FEE, buyFrontBusiness, depositWallet, hiddenCashCap,
  launderAtFront, payImpoundFee, payLoanSharkDebt, saveCareerToStorage, withdrawFromBank,
} from '../modes/economy';
import { flipBreaker, powerLimit, powerNow, poweredItems, raiseBreaker } from '../modes/coolerPower';
import { FRONT_DAILY_LAUNDER_CAP, cashInFrontSafe, launderSecLeft, seizeFrontSafe } from '../modes/frontSafe';
import { baitCounter, baitShopMain, baitShopNote, baitShopView, buyRod, sellCatch, type BaitShopView } from './baitShop';
import { fleetDesk } from './fleetApp';
import { emptyRaidedSafe } from '../modes/frontRaid';
import { cashInCarriedItems } from './itemSystem';
import { boxPen, feedPen, packPen, penById, penMain, penNote, pensInReach, penView, sellRats, type RanchResult, type RatPenView } from './ratRanch';
import { repairCost, type GameSimulation, type PrinterCard } from './simulation';
import { CASINO_BETS, gambleDirtyCash } from '../modes/casinoGamble';

/**
 * Item screens (#542): every usable thing in the world opens its own screen with [E]. [E] again does the screen's
 * main action, Esc closes it, and so does walking away. The game keeps running behind it. Only one is open at a time.
 */
export type StationId =
  | 'laptop' | 'tool_locker' | 'key_rack' | 'corkboard' | 'cash_stash' | 'hidden_safe' | 'bed' | 'fleet_screen' | 'printer' | 'rat_pen' | 'fuse_box'
  | 'front_safe' | 'front' | 'auto_bay' | 'bank' | 'fence' | 'casino' | 'precinct' | 'keypad' | 'loan_shark' | 'trunk' | 'bait_shop' | 'cracker';

export interface Station {
  id: StationId;
  /** Which one: a placed item, a Front, a building */
  ref: string;
  name: string;
  /** Metres away */
  d: number;
  /** 1 = looking straight at it, -1 = back turned */
  aim: number;
  /** In your own hideout */
  home: boolean;
}

export interface ScreenMain {
  action: string;
  key: string;
  label: string;
  /** Why it can't be done right now */
  blocked?: string;
}

export interface ScreenView {
  id: StationId;
  ref: string;
  name: string;
  /** What [E] does while this screen is open */
  main: ScreenMain | null;
  /** 0..1 while resting */
  rest: number | null;
  storageLabel?: string;
  transfer?: { taking: boolean; progress: number };
  front?: {
    def: FrontBusinessDef; owned: boolean; left: number; inSafe: number; secLeft: number; refuses: boolean; raided: boolean; dirtyPrice: number | null;
    /** A Front Raid here (#517): how far the police have got and the time the officer still needs at the safe */
    raid?: { stage: 'coming' | 'inside' | 'at_safe'; secLeft: number; working: boolean; emptied: boolean };
    /** What the police took from this safe in the last raid, until the next drop */
    seized?: number;
  };
  vehicle?: { label: string; archetype: string; health: number; disabled: boolean; flats: number; cost: number; bumper: 'fitted' | 'fits' | 'none'; driving: boolean } | null;
  goods?: { label: string; value: number }[];
  impounded?: { id: string; label: string; archetype: string }[];
  printer?: PrinterCard & { kind: PrinterKind };
  ratPen?: RatPenView;
  baitShop?: BaitShopView;
  listing?: HideoutListing;
  trunk?: {
    vehicleId: string;
    label: string;
    archetype: string;
    capacity: number;
    canHoldBulk: boolean;
    isCargoHold: boolean;
    items: { id: string; kind: ItemKind; label: string; bulk: boolean; illicit: boolean; needsTruck?: boolean }[];
  };
}

/** A second [E] this soon after opening is a double tap, not a decision */
export const OPEN_GUARD_SEC = 0.3;
/** So is a second press this soon after the big button turned into something else: buying a Front mustn't launder too */
export const SETTLE_SEC = 0.5;
const SELLABLE = ['cyber_stash', 'lab_sample'] as const;
const NAMES: Record<StationId, string> = {
  laptop: 'Laptop', tool_locker: 'Tool Locker', key_rack: 'Key Rack', corkboard: 'Corkboard', cash_stash: 'Cash Stash', hidden_safe: 'Hidden Safe', bed: 'Bed',
  fleet_screen: 'Fleet Screen', printer: 'Money Printer', rat_pen: 'Rat Pen', fuse_box: 'Fuse Box', front_safe: 'Back office safe', front: 'Front', auto_bay: 'Quick-Spray Auto Bay', bank: 'Harbor Credit Bank',
  fence: 'Fence', casino: 'Casino Table', precinct: 'Impound window', keypad: 'For Sale Keypad', loan_shark: 'Loan Shark', trunk: 'Vehicle Trunk',
  bait_shop: 'Bait Shop', cracker: 'The Cracker',
};
const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const usd = (n: number) => `$${n.toLocaleString('en-US')}`;

export class ItemScreens {
  /** `carId`: the car the shop worked on, which stays on the panel so a second press can't mean another one */
  public open: { id: StationId; ref: string; atSec: number; carId?: string } | null = null;
  /** You put something away since opening: [E] never takes it straight back out */
  private put = false;
  /** The big button just turned from one thing into another */
  private turned: { from: string; to: string; untilSec: number } | null = null;

  constructor(private sim: GameSimulation) {}

  private transfer?: { taking: boolean; start: number };

  public safeWork() {
    if (this.open?.id !== 'front_safe') return undefined;
    return !this.transfer ? 'open' as const : this.transfer.taking ? 'take' as const : 'stack' as const;
  }

  /** Everything usable from where you stand, best first */
  public stations(me: AgentState): Station[] {
    const { sim } = this;
    if (!me.alive || sim.placementPreview?.active) return [];
    const found: Station[] = [];
    const add = (id: StationId, ref: string, at: { x: number; z: number }, home: boolean, name = NAMES[id]) => {
      const dx = at.x - me.pos.x, dz = at.z - me.pos.z, d = Math.hypot(dx, dz);
      // what you stand on has no direction: it gives way to anything you face
      const aim = d < 0.5 ? 0.4 : (dx * Math.sin(me.yaw) + dz * Math.cos(me.yaw)) / d;
      found.push({ id, ref, name, d, aim, home });
    };
    const car = sim.getLocalVehicle();
    const c = sim.career;
    if (car) {
      const bay = sim.city.frontBusinesses.find((f) => f.kind === 'auto_respray');
      const work = needsRepair(car) || (sim.takesBumper(car) && !car.hasRamBumper);
      // once open it stays until you drive off or close it, so you see the job is done
      if (bay && (work || this.open?.id === 'auto_bay') && flat(car.pos, bay) < 7) add('auto_bay', bay.id, bay, false, bay.name);
      return found;
    }
    if (me.vehicleId) return found; // riding in a friend's car (#238)

    const building = sim.currentHideoutBuilding(me);
    if (building && sim.isOwnedHideout(building.id)) {
      const desk = sim.laptopStatus();
      if (desk.near) add('laptop', desk.placed!.id, desk.placed!, true);
      const locker = sim.lockerStatus();
      if (locker.near) add('tool_locker', locker.placed!.id, locker.placed!, true);
      const rack = c.placedHideoutItems.find((p) => p.kind === 'key_rack' && p.hideoutId === building.id);
      if (rack && sim.rackStatus().near) add('key_rack', rack.id, rack, true);
      const cork = c.placedHideoutItems.find((p) => p.kind === 'corkboard' && p.hideoutId === building.id);
      if (cork && flat(me.pos, cork) < 2.6 && Math.abs(me.pos.y - building.baseY) < 1.5 && sim.sameRoom(me, cork)) add('corkboard', cork.id, cork, true);
      const fleet = sim.dispatchStatus();
      if (fleet.near) add('fleet_screen', fleet.panel!.id, fleet.panel!, true);
      for (const bed of [true, false]) {
        const item = activeEssential(c, bed);
        if (item && isEssential(item.kind) && sim.nearEssential(bed)) add(bed ? 'bed' : 'cash_stash', item.id, item, true, ESSENTIALS[item.kind].label);
      }
      const printer = sim.printerInSight(me);
      if (printer) add('printer', printer.id, printer.pos, true, ITEM_TEMPLATES[printer.kind].shortLabel ?? NAMES.printer);
      for (const pen of pensInReach(c, me)) if (sim.sameRoom(me, pen)) add('rat_pen', pen.id, pen, true);
      const fuses = getHideoutFuseBoxWorldPos(building);
      if (flat(me.pos, fuses) < 1.9 && Math.abs(me.pos.y - building.baseY) < 1.5) add('fuse_box', building.id, fuses, true);
      if (sim.nearHideoutHiddenStorage(me, building)) {
        add('hidden_safe', building.id, getHideoutStorageWorldPos(building), true, getHideoutListing(building)?.storageLabel);
      }
    } else if (building && sim.nearHideoutKeypad(me, building) && getHideoutListing(building)) {
      add('keypad', building.id, getHideoutKeypadWorldPos(building), false);
    }

    const safe = sim.nearFrontSafe(me);
    if (safe) found.push(safe);
    const front = sim.city.frontBusinesses.find((f) => flat(me.pos, f) < 4 && Math.abs(me.pos.y - f.baseY) < 3);
    if (front) add('front', front.id, front, false, front.name);
    const { impound_counter: impound, bank_counter: bank, loan_shark: shark } = sim.city.placements;
    if (impound) {
      const at = resolveCityPlacementVec3(sim.city, 'impound_counter');
      if (flat(me.pos, at) < 3.5 && Math.abs(me.pos.y - at.y) < 2) add('precinct', 'precinct', at, false);
      else if (me.insideBuildingId === impound.siteId) {
        const desk = sim.city.sites.find((s) => s.id === impound.siteId)?.nodes.booking_desk;
        if (desk && flat(me.pos, desk) < 3.5 && Math.abs(me.pos.y - desk.baseY) < 2) {
          add('precinct', 'precinct', { x: desk.x, z: desk.z }, false);
        }
      }
    }
    if (bank) {
      const at = resolveCityPlacementVec3(sim.city, 'bank_counter');
      if (flat(me.pos, at) < 3.5 && Math.abs(me.pos.y - at.y) < 2) add('bank', 'bank', at, false);
    }
    if (shark && me.insideBuildingId === shark.siteId) {
      const at = resolveCityPlacementVec3(sim.city, 'loan_shark');
      if (flat(me.pos, at) < 2.5) add('loan_shark', 'loan_shark', at, false);
    }
    const bait = baitCounter(sim, me);
    if (bait) add('bait_shop', bait.id, bait, false, bait.name);
    if (inFenceBackRoom(sim.city, me.insideBuildingId, me.pos.x)) {
      const fenceDesk = sim.city.props.find((p) => p.id === 'fnc_desk');
      if (!fenceDesk) add('fence', 'fence', me.pos, false);
      else if (flat(me.pos, fenceDesk) <= 4.6) add('fence', 'fence', { x: fenceDesk.x, z: fenceDesk.z }, false);
    }
    if (sim.city.placements.tunnel_truck) {
      const at = resolveCityPlacementVec3(sim.city, 'tunnel_truck');
      if (flat(me.pos, at) < 4.2 && Math.abs(me.pos.y - at.y) < 2.5) {
        add('fence', 'tunnel_truck', at, false, 'Tunnel Fence Truck');
      }
    }
    if (sim.lockedCrates.atBench(me) && sim.lockedCrates.benchPrompt(me)) add('cracker', 'cracker', resolveCityPlacementVec3(sim.city, 'cracker'), false);
    if (sim.city.placements.casino_counter) {
      const at = resolveCityPlacementVec3(sim.city, 'casino_counter');
      if (me.insideBuildingId === sim.city.placements.casino_counter.siteId && flat(me.pos, at) < 4.5 && Math.abs(me.pos.y - at.y) < 2.5) {
        add('casino', 'casino', at, false, 'Pierlight Casino Table');
      }
    }
    const score = (s: Station) => s.aim * 1.5 - s.d / 3;
    return found.sort((a, b) => score(b) - score(a));
  }

  public openStation(s: Station): void {
    if (s.id === 'cracker') return this.sim.lockedCrates.use(this.sim.getLocalAgent()); // no screen: the reel floats over his bench (#15)
    this.transfer = undefined;
    this.open = { id: s.id, ref: s.ref, atSec: this.sim.elapsedSec };
    this.put = false;
    this.turned = null;
  }

  public workedOn(car: { id: string }): void {
    if (this.open) this.open.carId = car.id;
  }

  public openTrunk(vehicle: { id: string; label: string }): void {
    this.open = { id: 'trunk', ref: vehicle.id, atSec: this.sim.elapsedSec };
    this.put = false;
  }

  public close(): void {
    this.transfer = undefined;
    this.open = null;
  }

  /** Close when you've walked off, died, got in or out of a car, started placing something, or the thing is gone */
  public step(me: AgentState): void {
    const { open } = this;
    if (!open) return;
    if (open.id === 'trunk') {
      if (!me.alive || me.vehicleId || this.sim.placementPreview?.active || !this.sim.nearTrunkVehicle(me, open.ref)) this.close();
      return;
    }
    if (!this.stations(me).some((s) => s.id === open.id && s.ref === open.ref)) return this.close();
    if (open.id === 'front_safe' && this.transfer && this.sim.elapsedSec - this.transfer.start >= 1.2) {
      const { taking } = this.transfer;
      this.transfer = undefined;
      const sim = this.sim, c = sim.career;
      // Commit only at the end. Officers may have seized it during the reach.
      if (taking) {
        if (c.activeRaid?.frontId === open.ref) emptyRaidedSafe(c, (text, tone) => sim.sandbox.pushEvent(text, tone));
        else {
          const taken = seizeFrontSafe(c, open.ref);
          c.dirtyCash += taken;
          sim.sandbox.pushEvent(taken ? 'Retrieved ' + usd(taken) + ' Dirty Cash' : 'Safe is empty', 'info');
        }
        saveCareerToStorage(c);
      } else if (c.activeRaid?.frontId !== open.ref) {
        const res = launderAtFront(c, sim.city, open.ref, () => sim.rng.next());
        if (res.ok) sim.frontRaid.seized.delete(open.ref);
        sim.sandbox.pushEvent(res.ok && !res.raided ? 'Cash stacked. Clean proceeds go to the Bank.' : res.msg, res.raided ? 'alert' : res.ok ? 'success' : 'info');
      }
    }
  }

  /** [E] while a screen is open */
  public pressMain(): void {
    if (!this.open || this.sim.elapsedSec - this.open.atSec < OPEN_GUARD_SEC) return;
    const main = this.view()?.main;
    if (main) this.act(main.action, main.key);
  }

  /** What each prompt says before you open it */
  public prompt(s: Station): string {
    const { sim } = this, c = sim.career, me = sim.getLocalAgent();
    switch (s.id) {
      case 'cash_stash': return `[E] ${s.name} · ${usd(c.hideoutDirtyCash)} inside`;
      case 'hidden_safe': {
        const hide = sim.hideableInHands(me);
        return `[E] ${s.name}${hide ? ` · hide the ${ITEM_TEMPLATES[hide.kind]?.shortLabel ?? hide.label}` : ''}`;
      }
      case 'front_safe': return '[E] Open safe';
      case 'front': return '[E] ' + s.name + (c.ownedFrontIds.includes(s.ref) ? ' - launder at the back safe' : ' - for sale');
      case 'auto_bay': return `[E] ${s.name} · repairs and bumpers`;
      case 'printer': {
        const card = this.printerView(s.ref);
        return `[E] ${s.name}${card ? ` · ${usd(card.stored)} inside` : ''}`;
      }
      case 'rat_pen': {
        const pen = penById(c, s.ref);
        return `[E] ${s.name}${pen ? penNote(pen) : ''}`;
      }
      case 'fuse_box': return `[E] ${s.name} · ${poweredItems(c).used} of ${powerLimit(c)} power used`;
      case 'keypad': {
        const listing = this.listing(s.ref);
        return sim.whyNotForSale(s.ref) ?? `[E] For sale: ${listing?.name} · ${usd(listing?.costClean ?? 0)} Clean`;
      }
      case 'bank': return `[E] ${s.name} · teller`;
      case 'precinct': {
        const car = sim.vehicles.find((v) => v.impounded && v.ownerId === me.id);
        return `[E] ${s.name}${car ? ` · ${usd(IMPOUND_FEE)} for your ${car.label}` : ''}`;
      }
      case 'loan_shark': return `[E] ${s.name}${c.loanSharkDebt > 0 ? ` · you owe ${usd(c.loanSharkDebt)}` : ''}`;
      case 'bait_shop': return `[E] Shop at ${s.name}${baitShopNote(sim, me)}`;
      case 'cracker': return sim.lockedCrates.benchPrompt(me) ?? '';
      case 'fence': return this.goods(me).length ? '[E] Show the Fence your goods' : '[E] Talk to the Fence';
      default: return `[E] ${s.name}`;
    }
  }

  public view(): ScreenView | null {
    const { sim, open } = this;
    if (!open) return null;
    const c = sim.career, me = sim.getLocalAgent();
    const name = this.stationName(open.id, open.ref);
    const view: ScreenView = { id: open.id, ref: open.ref, name, main: null, rest: null };
    const main = (action: string, label: string, blocked?: string | false, key = ''): void => {
      view.main = { action, key, label, blocked: blocked || undefined };
    };
    switch (open.id) {
      case 'bed':
        view.rest = sim.restProgress();
        if (view.rest === null) main('rest', 'Rest');
        break;
      case 'key_rack': {
        const { cars } = sim.rackStatus();
        const hang = cars.find((v) => v.id === c.roadKey && !v.impounded && !v.fee);
        const take = (!c.roadKey || c.impoundedVehicleIds.includes(c.roadKey)) && cars.find((v) => v.stored && !v.impounded);
        const car = hang ?? take;
        if (car && !this.put) main('key', hang ? 'Hang the key' : 'Take the key', false, car.id);
        break;
      }
      case 'cash_stash': {
        const onYou = c.dirtyCash + this.heldCash(me);
        const amount = Math.min(onYou, stashRoom(c));
        main('put', amount ? `Put in ${usd(amount)}` : 'Put cash in', !onYou ? 'No Dirty Cash on you' : !amount && 'Cash Stash full');
        break;
      }
      case 'hidden_safe': {
        view.storageLabel = name;
        const hide = sim.hideableInHands(me);
        const last = c.hiddenItems.at(-1);
        const cash = Math.min(c.dirtyCash, this.safeCashRoom());
        if (hide) main('hide_item', `Hide the ${ITEM_TEMPLATES[hide.kind]?.shortLabel ?? hide.label}`, sim.hiddenSlotsFree() <= 0 && 'Every slot is full');
        else if (cash > 0) main('hide_cash', `Hide ${usd(cash)}`);
        else if (last && !this.put) main('take_item', `Take the ${ITEM_TEMPLATES[last.kind]?.shortLabel ?? last.kind}`, false, String(c.hiddenItems.length - 1));
        break;
      }
      case 'fuse_box':
        main('close', 'Done');
        break;
      case 'corkboard':
        main('close', 'Step back');
        break;
      case 'fleet_screen':
        main('job', 'Drive the next job');
        break;
      case 'printer': {
        view.printer = this.printerView(open.ref) ?? undefined;
        const stored = view.printer?.stored ?? 0;
        main('collect', stored ? `Collect ${usd(stored)}` : 'Collect', !stored && 'Nothing to collect yet');
        break;
      }
      case 'rat_pen': {
        const pen = penById(c, open.ref);
        if (!pen) break;
        view.ratPen = penView(pen);
        view.main = penMain(c, pen);
        break;
      }
      case 'front_safe':
      case 'front': {
        const def = sim.city.frontBusinesses.find((f) => f.id === open.ref)!;
        const owned = c.ownedFrontIds.includes(def.id);
        const left = Math.max(0, FRONT_DAILY_LAUNDER_CAP - (c.launderedTodayByFront[def.id] ?? 0));
        const refuses = c.heat >= FRONT_REFUSES_AT_HEAT;
        const amount = Math.min(c.dirtyCash, left);
        const dirtyPrice = null;
        view.front = {
          def, owned, left, refuses, dirtyPrice, inSafe: cashInFrontSafe(c, def.id), secLeft: launderSecLeft(c, def.id),
          raided: c.activeRaid?.frontId === def.id,
        };
        const raid = c.activeRaid?.frontId === def.id ? c.activeRaid : null;
        if (raid) view.front.raid = { stage: raid.stage ?? 'coming', secLeft: raid.timeRemainingSec, working: Boolean(raid.working), emptied: Boolean(raid.emptied) };
        const seized = sim.frontRaid.seized.get(def.id);
        if (seized && !view.front.inSafe) view.front.seized = seized;
        if (def.kind === 'auto_respray') view.vehicle = this.vehicleView();
        if (open.id === 'front_safe') {
          if (this.transfer) view.transfer = { taking: this.transfer.taking, progress: Math.min(1, (sim.elapsedSec - this.transfer.start) / 1.2) };
          else if (view.front.inSafe && (raid || !amount || refuses)) main('empty', 'Grab bundles');
          else main('launder', 'Stack bundles', raid ? 'Raid in progress' : refuses ? 'Too hot' : !left ? 'Full for today' : !amount && 'No Dirty Cash');
        } else if (owned) main('done', 'Use the safe in back');
        else {
          const clean = this.canPayClean(def.costClean);
          main('buy', `Buy · ${usd(def.costClean)} Clean`,
            !clean && 'Not enough Clean Cash — clean Dirty Cash at the Casino first', 'clean');
        }
        break;
      }
      case 'auto_bay': {
        const v = view.vehicle = this.vehicleView();
        if (v && (v.health < 1 || v.disabled)) main('repair', `Repair · ${usd(v.cost)} Clean`, !this.canPayClean(v.cost) && 'Not enough Clean Cash');
        else main('exit', 'Get out');
        break;
      }
      case 'bank':
        if (bankFrozen(c)) main('deposit', 'Account frozen', 'Finish your community service first');
        else if (c.cleanCash > 0) main('deposit', `Deposit ${usd(c.cleanCash)}`);
        else if (!this.put) main('withdraw', `Withdraw ${usd(Math.min(BANK_WITHDRAWAL, c.bankCash))}`, c.bankCash <= 0 && 'Your account is empty', String(BANK_WITHDRAWAL));
        break;
      case 'fence': {
        view.goods = this.goods(me).map((i) => ({ label: i.label, value: i.value }));
        const total = view.goods.reduce((n, g) => n + g.value, 0);
        main('sell', total ? `Sell for ${usd(total)} Clean` : 'Sell', !total && 'Nothing to sell in your hands');
        break;
      }
      case 'bait_shop':
        view.baitShop = baitShopView(sim, me);
        view.main = baitShopMain(view.baitShop);
        break;
      case 'casino': {
        const defaultBet = CASINO_BETS[0];
        main('bet', `Bet ${usd(defaultBet)} Dirty`, c.dirtyCash < defaultBet && `Need ${usd(defaultBet)} Dirty Cash`, String(defaultBet));
        break;
      }
      case 'precinct': {
        view.impounded = sim.vehicles.filter((v) => v.impounded && v.ownerId === me.id).map(({ id, label, archetype }) => ({ id, label, archetype }));
        const car = view.impounded[0];
        if (car) main('pay', `Pay ${usd(IMPOUND_FEE)}`, !this.canPayClean(IMPOUND_FEE) && 'Not enough Clean Cash', car.id);
        break;
      }
      case 'loan_shark': {
        const owed = c.loanSharkDebt, have = cleanFunds(c);
        if (owed > 0) main('pay', have >= owed ? `Pay it all · ${usd(owed)} Clean` : have > 0 ? `Pay ${usd(have)} · all you have` : 'Pay', have <= 0 && 'No Clean Cash');
        break;
      }
      case 'keypad': {
        const listing = view.listing = this.listing(open.ref) ?? undefined;
        if (listing) main('buy', `Buy · ${usd(listing.costClean)} Clean`, sim.whyNotForSale(open.ref) ?? (!this.canPayClean(listing.costClean) && 'Not enough Clean Cash'));
        break;
      }
      case 'trunk': {
        const v = sim.nearTrunkVehicle(me, open.ref);
        if (!v) break;
        const spec = VEHICLE_ARCHETYPES[v.archetype];
        const isCargoHold = Boolean(spec.air || v.archetype === 'boat');
        const trunkItems = v.trunkSlots
          .map((id) => sim.items.find((i) => i.id === id && !i.consumed))
          .filter((i): i is ItemEntity => Boolean(i))
          .map((i) => ({
            id: i.id,
            kind: i.kind,
            label: ITEM_TEMPLATES[i.kind]?.shortLabel ?? i.label,
            bulk: i.category === 'bulk',
            illicit: Boolean(ITEM_TEMPLATES[i.kind]?.illicit),
            needsTruck: i.needsTruck,
          }));
        view.name = v.label;
        view.trunk = {
          vehicleId: v.id,
          label: v.label,
          archetype: v.archetype,
          capacity: spec.trunkCapacity,
          canHoldBulk: Boolean(spec.canHoldBulk),
          isCargoHold,
          items: trunkItems,
        };
        const activeId = me.slots[me.activeSlot];
        const activeItem = activeId ? sim.items.find((i) => i.id === activeId && !i.consumed) : undefined;
        const canLoad = activeItem
          && trunkItems.length < spec.trunkCapacity
          && !(activeItem.needsTruck && v.archetype !== 'truck')
          && !(activeItem.category === 'bulk' && !spec.canHoldBulk);
        if (canLoad) main('load', `Load ${ITEM_TEMPLATES[activeItem.kind]?.shortLabel ?? activeItem.label}`, false, activeItem.id);
        else if (!this.put && trunkItems.length > 0) {
          const last = trunkItems.at(-1)!;
          main('unload', `Take ${last.label}`, !me.slots.includes(null) && 'Hands are full (3/3)', last.id);
        } else {
          main('close', isCargoHold ? 'Close Cargo Hold' : 'Close Trunk');
        }
        break;
      }
    }
    return view;
  }

  /** One button on the open screen. Ignored when it isn't that screen's button. */
  public act(action: string, key = ''): void {
    const { sim, open } = this;
    const me = sim.getLocalAgent();
    this.step(me);
    if (!open || !this.open) return;
    if (action === 'close') return this.close();
    if (action === 'main') return this.pressMain();
    const button = () => { const m = this.view()?.main; return m ? `${m.action}|${m.key}` : ''; };
    const pressed = `${action}|${key}`, before = button(), { turned } = this;
    if (turned && sim.elapsedSec < turned.untilSec && pressed === (pressed === before ? turned.to : turned.from)) return;
    this.run(action, key);
    const after = button();
    if (after && after !== before) this.turned = { from: pressed, to: after, untilSec: sim.elapsedSec + SETTLE_SEC };
  }

  private run(action: string, key: string): void {
    const { sim } = this, open = this.open!;
    const me = sim.getLocalAgent();
    const c = sim.career;
    const say = (res: { ok: boolean; msg: string }, good: 'success' | 'gold' = 'success') => sim.sandbox.pushEvent(res.msg, res.ok ? good : 'info');
    switch (`${open.id}:${action}`) {
      case 'laptop:order': return sim.placeOrder(key);
      case 'laptop:route': return sim.routeOrder();
      case 'laptop:pack': return sim.packLaptop();
      case 'laptop:place': return void sim.hideoutStartPlacementFromInventory(key);
      case 'laptop:sell': return sim.essentialAction('sell', key);
      case 'laptop:sell_rats': return this.ranch(sellRats(c, key));
      case 'laptop:fleet_hire':
      case 'laptop:fleet_route':
      case 'laptop:fleet_find':
      case 'laptop:fleet_dismiss': return fleetDesk(sim, action, key);
      case 'laptop:stow': return void sim.hideoutStowHeldItem();

      case 'tool_locker:store':
      case 'tool_locker:take':
      case 'tool_locker:protect':
      case 'tool_locker:pack': return sim.lockerAction(action as 'store', key);
      case 'tool_locker:bat': return sim.takeSpareBat(me);

      case 'key_rack:key': this.put = true; return sim.rackAction(key);
      case 'key_rack:pack': return sim.rackAction('pack');

      case 'corkboard:pack': return sim.packCorkboard(open.ref);

      case 'bed:rest': return sim.essentialAction('sleep', '');
      case 'bed:pack':
      case 'cash_stash:pack': return sim.essentialAction('pack', open.ref);
      case 'cash_stash:put': return sim.stashCashOnYou();
      case 'cash_stash:take': return sim.hideoutTakeStash();

      case 'hidden_safe:hide_item': this.put = sim.hideHeldItem(key || undefined) || this.put; return;
      case 'hidden_safe:hide_cash': this.put = true; return sim.essentialAction('hide', '');
      case 'hidden_safe:take_cash': return sim.essentialAction('recover', '');
      case 'hidden_safe:take_item': return sim.hideoutTakeHidden(Number(key));

      case 'fleet_screen:job': {
        const had = c.activeFreightJob?.id;
        sim.dispatchAction('job');
        if (c.activeFreightJob?.id !== had) this.close(); // otherwise it asks for a second press, or says why not
        return;
      }
      case 'fleet_screen:pack': return sim.dispatchAction('pack');

      case 'printer:collect':
      case 'printer:pick_up': {
        const item = sim.items.find((i) => i.id === open.ref);
        if (!item?.printer) return;
        if (action === 'collect') sim.collectFromPrinter(item);
        else sim.pickUpPrinter(me, item);
        return;
      }

      case 'rat_pen:feed':
      case 'rat_pen:box':
      case 'rat_pen:pack': {
        const pen = penById(c, open.ref);
        if (!pen) return;
        if (action === 'pack') sim.items = sim.items.filter((i) => i.placedHideoutItemId !== pen.id);
        return this.ranch(action === 'feed' ? feedPen(c, pen, key) : action === 'box' ? boxPen(pen) : packPen(c, pen));
      }

      case 'fuse_box:flip':
      case 'fuse_box:up':
      case 'fuse_box:power':
        if ((action === 'flip' ? flipBreaker : action === 'up' ? raiseBreaker : powerNow)(c, key)) saveCareerToStorage(c);
        return;

      case 'front:done': return this.close();
      case 'front:buy': return say(buyFrontBusiness(c, sim.city, open.ref, key === 'dirty' ? 'dirty' : key === 'clean' ? 'clean' : undefined));
      case 'front_safe:empty':
      case 'front_safe:launder': {
        if (this.transfer) return;
        const taking = action === 'empty';
        const v = this.view();
        if (taking ? !v?.front?.inSafe : v?.main?.action !== 'launder' || v.main.blocked) return;
        this.transfer = { taking, start: sim.elapsedSec };
        return;
      }
      case 'front:repair':
      case 'auto_bay:repair': return sim.hideoutRepairAndRespray();
      case 'front:bumper':
      case 'auto_bay:bumper': return sim.hideoutEquipRamBumper();
      case 'auto_bay:exit': this.close(); return sim.toggleLocalEnterExit(me);

      case 'bank:deposit': this.put = true; return say(depositWallet(c, key ? Number(key) : undefined));
      case 'bank:withdraw': return say(withdrawFromBank(c, Number(key)));

      case 'fence:sell': {
        if (key) {
          const idx = me.slots.indexOf(key);
          const item = idx >= 0 ? sim.items.find((i) => i.id === key && !i.consumed && (SELLABLE as readonly string[]).includes(i.kind)) : undefined;
          if (!item) return sim.sandbox.pushEvent('The Fence buys Tech Crates and Sample Cases. Bring some.', 'info');
          me.slots[idx] = null;
          item.holderId = null;
          item.consumed = true;
          c.cleanCash += item.value;
          saveCareerToStorage(c);
          return sim.sandbox.pushEvent(`FENCE PAID: Sold ${ITEM_TEMPLATES[item.kind]?.shortLabel ?? item.label} for +${usd(item.value)} Clean Cash`, 'success');
        }
        const res = cashInCarriedItems(me, sim.items, [...SELLABLE]);
        if (!res.total) return sim.sandbox.pushEvent('The Fence buys Tech Crates and Sample Cases. Bring some.', 'info');
        c.cleanCash += res.total;
        saveCareerToStorage(c);
        return sim.sandbox.pushEvent(`FENCE PAID: Sold ${res.cashedIn.length} item(s) for +${usd(res.total)} Clean Cash`, 'success');
      }
      case 'bait_shop:buy': return buyRod(sim, me);
      case 'bait_shop:sell': return sellCatch(sim, key);
      case 'casino:bet': {
        const res = gambleDirtyCash(c, Number(key));
        return sim.sandbox.pushEvent(res.msg, !res.ok ? 'alert' : res.won ? 'gold' : 'info');
      }

      case 'trunk:load': this.put = true; return sim.transferTrunkItem(open.ref, 'load', key);
      case 'trunk:unload': return sim.transferTrunkItem(open.ref, 'unload', key);

      case 'precinct:pay': {
        const car = sim.vehicles.find((v) => v.id === key && v.impounded && v.ownerId === me.id);
        if (!car) return;
        const res = payImpoundFee(c, car);
        if (res.ok) {
          car.impounded = false;
          sim.floatReleasedBoat(car);
          if (!sim.vehicles.some((v) => v.impounded && v.ownerId === me.id) && c.pinnedWaypoint?.label.startsWith('IMPOUND ·')) {
            c.pinnedWaypoint = null;
          }
        }
        return sim.sandbox.pushEvent(res.msg, res.ok ? 'success' : 'alert');
      }

      case 'loan_shark:pay': return say(payLoanSharkDebt(c, key ? Number(key) : undefined));

      case 'keypad:buy': return sim.buyHideoutHere(open.ref);
    }
  }

  private ranch(res: RanchResult | null): void {
    if (!res) return;
    if (res.ok) saveCareerToStorage(this.sim.career);
    this.sim.sandbox.pushEvent(res.msg, res.ok ? 'success' : 'info');
  }

  private stationName(id: StationId, ref: string): string {
    if (id === 'trunk') return this.sim.vehicles.find((v) => v.id === ref)?.label ?? NAMES.trunk;
    return this.stations(this.sim.getLocalAgent()).find((s) => s.id === id && s.ref === ref)?.name ?? NAMES[id];
  }

  private listing(buildingId: string): HideoutListing | null {
    const b = this.sim.city.buildings.find((x) => x.id === buildingId);
    return b ? getHideoutListing(b) : null;
  }

  private canPayClean(amount: number): boolean {
    return cleanFunds(this.sim.career) >= amount;
  }

  private heldCash(me: AgentState): number {
    return this.sim.items.reduce((n, i) => n + (i.kind === 'cash_dirty' && !i.consumed && me.slots.includes(i.id) ? i.value : 0), 0);
  }

  private goods(me: AgentState): ItemEntity[] {
    return this.sim.items.filter((i) => !i.consumed && me.slots.includes(i.id) && (SELLABLE as readonly string[]).includes(i.kind));
  }

  /** Dirty Cash the Hidden Safe can still take, with room kept for cash that is on its way in a move */
  private safeCashRoom(): number {
    const c = this.sim.career;
    return Math.max(0, hiddenCashCap(c) - c.safeDirtyCash - (c.moving ?? []).reduce((n, p) => n + p.cash, 0));
  }

  private printerView(id: string): ScreenView['printer'] | null {
    const item = this.sim.items.find((i) => i.id === id);
    const card = item && this.sim.printerInfo(item);
    return card ? { ...card, kind: item!.kind as PrinterKind } : null;
  }

  private vehicleView(): ScreenView['vehicle'] {
    const { sim } = this;
    const v = sim.shopCar();
    if (!v) return null;
    return {
      label: v.label, archetype: v.archetype, health: Math.max(0, v.health / v.maxHealth), disabled: v.disabled, flats: flatCount(v), cost: repairCost(v),
      bumper: v.hasRamBumper ? 'fitted' : sim.takesBumper(v) ? 'fits' : 'none', driving: sim.getLocalVehicle() === v,
    };
  }
}
