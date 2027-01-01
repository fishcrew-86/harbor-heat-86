import { isPart } from '../data/benchParts';
import { FISH } from '../data/fishConfig';
import { FREIGHT_JOBS, WEEK_DAYS } from '../data/economyConfig';
import { FLEET_ROUTES } from '../data/fleetConfig';
import { GUNS, accessoryOf, fittingParts } from '../data/gunConfig';
import { ITEM_TEMPLATES, UTILITY_TOOL_SHOP } from '../data/itemConfig';
import { MAX_CASH_GIFT } from '../../../server/types';
import { DEAD_DROP_NAMES, DEAD_DROPS } from '../data/placements';
import type { CareerEconomyState, GunItemKind, ItemEntity } from '../data/types';
import { mendBench } from './bench';
import { readStreetOrderInbox } from '../sim/streetOrders';

/**
 * What a save may hold. Every load goes through here, so the rest of the game can trust what it reads: a damaged value is
 * mended or left out on its own, never the whole save. Things only another version of the game knows (a crew member tried
 * a branch and went back) wait in `career.kept`, and are back where they were once a version that knows them loads the save.
 */

/** The value, mended if need be; undefined when nothing can be made of it */
type Check = (value: unknown, key: string) => unknown;
type Plain = Record<string, unknown>;

/** More than anybody earns, and still a whole number the game can add to */
export const MOST = 1e9;
const isPlain = (v: unknown): v is Plain => typeof v === 'object' && v !== null && !Array.isArray(v);
const has = (table: object, key: unknown): boolean => typeof key === 'string' && Object.hasOwn(table, key);

/** Money and counts: nothing when damaged, so a damaged number never makes anybody rich */
const amount: Check = (v) => (typeof v === 'number' && v > 0 && v <= MOST ? v : 0);
const between = (min: number, max: number): Check => (v) => (typeof v === 'number' && v >= min && v <= max ? v : undefined);
const whole = (min: number, max: number): Check => (v) => (Number.isInteger(between(min, max)(v, '')) ? v : undefined);
const place = between(-1e4, 1e4);
const text: Check = (v) => (typeof v === 'string' ? v : undefined);
const flag: Check = (v) => v === true;
const oneOf = (table: object): Check => (v) => (has(table, v) ? v : undefined);
/** May be missing or null; damaged counts as null */
const maybe = (check: Check): Check => (v, key) => (v === undefined ? null : check(v, key) ?? null);
const list = (check: Check): Check => (v) => (Array.isArray(v) ? v.map((x, i) => check(x, String(i))).filter((x) => x !== undefined) : []);
const table = (check: Check): Check => (v) => (isPlain(v)
  ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, check(x, k)]).filter(([, x]) => x !== undefined)) : {});
/** Other fields stay as they are: a newer version may need them */
const shape = (fields: Record<string, Check>): Check => (v) => {
  if (!isPlain(v)) return undefined;
  const out = { ...v };
  for (const [key, check] of Object.entries(fields)) {
    const mended = check(v[key], key);
    if (mended === undefined) return undefined;
    if (mended !== null || key in v) out[key] = mended;
    if (out[key] === null && v[key] !== null) delete out[key];
  }
  return out;
};

const vec = shape({ x: place, y: place, z: place });
const printer = maybe(shape({ stored: amount, printedToday: amount, status: text }));
const gun: Check = (v, key) => {
  const out = shape({ kind: oneOf(GUNS), ammo: amount, spareAmmo: amount })(v, key) as Plain | undefined;
  // unknown parts fall off, the gun stays
  if (out && 'gunParts' in out) out.gunParts = fittingParts(out.kind as GunItemKind, out.gunParts);
  return out;
};
const thing = { kind: oneOf(ITEM_TEMPLATES), value: amount, printer };
const cargo = shape({ ...thing, id: text, label: text, category: text, pos: vec, vel: vec, yaw: place });
const stowed = shape({ ...thing, id: text });

/** Where goods from another version's session wait in `kept` */
const GOODS = 'goods';

/** Takes the waiting goods that this version knows out of the save, to be put back into the world */
export function takeKnownGoods(career: CareerEconomyState): ItemEntity[] {
  const waiting = career.kept?.[GOODS] ?? [];
  const isKnown = (x: unknown) => isPlain(x) && has(ITEM_TEMPLATES, x.kind);
  if (!waiting.some(isKnown)) return [];
  const { [GOODS]: _taken, ...others } = career.kept!;
  const unknown = waiting.filter((x) => !isKnown(x));
  career.kept = unknown.length ? { ...others, [GOODS]: unknown } : others;
  return list(cargo)(waiting.filter(isKnown), GOODS) as ItemEntity[];
}

/** Checks a loaded career field by field against what a new career looks like. */
export function mendCareer(raw: Plain, fresh: object): Plain {
  const kept = { ...(table(list((x) => x ?? undefined))(raw.kept, '') as Record<string, unknown[]>) };
  /** A list of owned things. The ones this version doesn't know wait in kept[name]. */
  const owned = (check: Check, known: (entry: Plain) => boolean, name?: string): Check => (v, key) => {
    const at = name ?? key;
    const all = [...(Array.isArray(v) ? v : []), ...(kept[at] ?? [])].filter(isPlain);
    kept[at] = all.filter((x) => !known(x));
    return list(check)(all.filter(known), at);
  };
  // damaged beyond recognition isn't worth keeping: that has no kind at all
  const isKnown = (x: Plain) => typeof x.kind !== 'string' || has(ITEM_TEMPLATES, x.kind);
  const isKnownGear = (x: Plain) => (isPlain(x.gun) ? typeof x.gun.kind !== 'string' || has(GUNS, x.gun.kind) : typeof x.tool !== 'string' || has(UTILITY_TOOL_SHOP, x.tool));
  const gear = owned((v, key) => (isPlain(v) && v.gun !== undefined ? shape({ gun }) : shape({ tool: oneOf(UTILITY_TOOL_SHOP) }))(v, key), isKnownGear, 'storedGear');
  const orderKnown = (o: Plain) => typeof o.product !== 'string' || has(UTILITY_TOOL_SHOP, o.product) || isPart(o.product) || has(ITEM_TEMPLATES, accessoryOf(o.product)?.kind ?? o.product);
  const orders = owned(shape({ product: text, label: text, price: maybe(amount), remaining: amount, carrier: maybe(text), drop: (v) => (DEAD_DROPS.includes(v as never) ? v : DEAD_DROPS[0]) }), orderKnown);

  const fields: Record<string, Check> = {
    schemaVersion: (v) => v,
    bayIndex: (v) => v,
    nextIdSeq: whole(0, 1e12),
    week: whole(1, 1e6),
    day: whole(1, WEEK_DAYS),
    dayLengthSec: between(1, 1e6),
    realEstateTier: whole(1, 3),
    aiFleetCount: whole(0, 5),
    exposure: whole(0, 10),
    // an unpaid debt really can grow past any amount: it stops there, a reload doesn't pay it off
    loanSharkDebt: (v, key) => amount(typeof v === 'number' ? Math.min(v, MOST) : v, key),
    restedTier: whole(0, 3),
    townClock: shape({ timeSec: between(0, 1e6), day: whole(1, 1e7) }),
    moving: list(shape({ origin: text, kind: oneOf({ moving_box: 1, moving_crate: 1 }), cash: amount, gear,
      furniture: owned(stowed, isKnown, 'placeableInventory'), hidden: owned(shape(thing), isKnown, 'hiddenItems') })),
    placedHideoutItems: owned(shape({ ...thing, id: text, hideoutId: text, x: place, y: place, z: place, yaw: place }), isKnown),
    placeableInventory: owned(stowed, isKnown),
    hiddenItems: owned(shape(thing), isKnown),
    loosePrinters: owned(shape(thing), isKnown),
    storedGear: gear,
    bench: (v) => (v === undefined ? undefined : mendBench(v)),
    guns: (v, key) => {
      const guns = owned(gun, (x) => typeof x.kind !== 'string' || has(GUNS, x.kind))(v, key) as unknown[];
      return v === null && !guns.length ? null : guns; // null: a new career, which still gets its 9mm
    },
    fish: shape({ mullet: amount, bass: amount, butterfly: amount }),
    catches: list(shape({ fish: oneOf(FISH), lb: amount })),
    fishRecords: table(amount),
    notoriety: shape({ bestJumpM: amount, highestHeatEscaped: amount, biggestScore: amount, seq: amount, dispatches: list(shape({ id: amount, text, day: amount })),
      cleanGemTake: maybe(amount), cleanBankTake: maybe(amount), returnStreak: maybe(amount), bestReturnStreak: maybe(amount) }),
    launderedTodayByFront: table(amount),
    frontSafes: table(shape({ dirty: amount, loadSec: amount, paid: amount })),
    storedRoadCars: table((v, car) => owned(cargo, isKnown, `cargo:${car}`)(v, car)),
    vehicleCondition: table(shape({ health: between(0, 1e5), hasRamBumper: flag, flats: maybe(whole(1, 15)) })),
    fleetContracts: list(shape({ assignment: oneOf({ ...FLEET_ROUTES, park: 1 }), slot: (v) => (v === undefined ? null : whole(1, 5)(v, '') ?? null), deliveries: amount, earnings: amount, expenses: amount })),
    labVisit: shape({ day: amount, taken: list(text), badge: flag }),
    taxiStanding: whole(0, 5),
    welcome: shape({ opened: flag, read: amount }),
    cashGifts: shape({ out: list(shape({ id: text, to: text, toName: text, amount: whole(1, MAX_CASH_GIFT), dirty: flag, town: text })), got: list(text) }),
    scoopedLitter: shape({ week: amount, day: amount, ids: list(text) }),
    custody: shape({ cell: maybe(shape({ n: whole(1, 3), bond: amount, caughtAt: vec })), service: maybe(shape({ picked: whole(0, 100) })) }),
    crimeCarIds: list(text),
    emptiedBins: shape({ week: amount, day: amount, ids: list(text) }),
    // the first jobs had no kind, and called their pay something else
    activeFreightJob: maybe(shape({ id: text, kind: (v) => (v === 'taxi' ? v : 'pallet'), title: text, pickupNodeId: text, dropoffNodeId: text,
      payoutClean: (v) => (v === undefined ? FREIGHT_JOBS[0].payoutClean : amount(v, '')),
      traveled: maybe(amount), transitSec: maybe(amount) })),
    activeSmuggleRun: maybe(shape({ dropSiteId: text, dropName: text, crates: amount, delivered: amount, payPerCrate: amount })),
    getaway: shape({ night: amount, taken: list(text),
      run: maybe(shape({ id: text, carId: text, stage: oneOf({ pickup: 1, drive: 1 }), leftSec: between(-1, 1e4), seen: amount, damage: between(0, 1e3) })) }),
    trials: table(shape({ best: (v) => (v === undefined ? null : between(0, 1e6)(v, '') ?? null), splits: list(between(0, 1e6)),
      medal: (v) => oneOf({ gold: 1, silver: 1, bronze: 1 })(v, '') ?? null, day: amount, paid: amount })),
    racerText: oneOf({ new: 1, read: 1, gone: 1 }),
    activeRaid: maybe(shape({ frontId: text, frontName: text, x: place, z: place, timeRemainingSec: between(0, 1e4), active: flag,
      toSafeSec: (v) => between(0, 1e4)(v, '') ?? null, officersLeft: (v) => whole(1, 2)(v, '') ?? null })),
    streetOrders: (v) => {
      const inbox = readStreetOrderInbox(v, DEAD_DROPS.map((id) => ({ id, label: DEAD_DROP_NAMES[id] })));
      return { ...inbox, offers: list(shape({ basePayDirty: between(1, 1e4), deadlineSec: between(1, 1e4), remainingSec: between(0, 1e4) }))(inbox.offers, '') };
    },
    pinnedWaypoint: maybe(shape({ label: text, x: place, z: place })),
    hideoutRaidAtSec: maybe(between(0, 1e6)),
    lastWeekSummary: maybe(text),
    activeHideoutId: maybe(text),
    roadKey: maybe(text),
    racks: list(shape({ kind: text, outputReady: (v) => (v === undefined ? 0 : between(0, 10)(v, '') ?? 0) })),
  };
  for (const key of ['ownedFrontIds', 'ownedHideoutIds', 'impoundedVehicleIds', 'blockedBridgeIds', 'paidSecretIds', 'foundShortcutIds', 'takenSecretCrateIds', 'phoneApps']) fields[key] = list(text);

  // furniture whose spot got lost is still yours: it goes back to the inventory
  const spotless: Plain[] = (Array.isArray(raw.placedHideoutItems) ? raw.placedHideoutItems : []).filter((x) =>
    isPlain(x) && stowed(x, '') && ![x.x, x.y, x.z, x.yaw].every((n) => place(n, '') !== undefined));
  const source: Plain = { ...raw };
  if (spotless.length) source.placeableInventory = [...(Array.isArray(raw.placeableInventory) ? raw.placeableInventory : []),
    ...spotless.map(({ x, y, z, yaw, hideoutId, ...item }) => item)];
  // a tool on the belt that this version has never heard of
  const belt = isPlain(raw.utilityBelt) ? raw.utilityBelt : {};
  const strange = Object.keys(belt).filter((tool) => belt[tool] === true && !has(UTILITY_TOOL_SHOP, tool));
  if (strange.length) source.storedGear = [...(Array.isArray(raw.storedGear) ? raw.storedGear : []), ...strange.map((tool) => ({ tool }))];

  const defaults = fresh as Plain;
  const out: Plain = { ...source };
  for (const key of new Set([...Object.keys(source), ...Object.keys(defaults), ...Object.keys(kept).filter((k) => fields[k])])) {
    if (key === 'kept' || key === 'order' || (source[key] === undefined && !kept[key]?.length)) continue;
    const standard = defaults[key];
    const check: Check | undefined = fields[key] ?? (typeof standard === 'number' ? amount : typeof standard === 'boolean' ? flag : undefined);
    if (!check) continue;
    const mended = check(source[key], key);
    if (mended === undefined) delete out[key];
    else out[key] = mended;
  }
  const [order] = orders(raw.order === undefined ? [] : [raw.order], 'order') as unknown[];
  if (order) out.order = order;
  else delete out.order;
  // What you carried, loaded or put down is in the session (sim/savedSession.ts), which this version is about to write anew.
  // Left out is what comes back another way: job cargo, crates nobody has found yet, and guns and printers, which the career lists too.
  const listed = new Set([...(kept.guns ?? []), ...(kept.loosePrinters ?? [])].map((x) => (x as Plain).kind));
  const lying = isPlain(raw.session) && Array.isArray(raw.session.items) ? raw.session.items.filter(isPlain) : [];
  kept[GOODS] = [...(kept[GOODS] ?? []), ...lying.filter((x) => !isKnown(x) && !listed.has(x.kind) && !x.consumed && !x.freightJobId && !x.movingOrigin && !x.secretStashId)];
  for (const key of Object.keys(kept)) if (!kept[key].length) delete kept[key];
  if (Object.keys(kept).length) out.kept = kept;
  else delete out.kept;
  return out;
}

// a car only another version knows is no reason to throw the rest away: it stays behind, and its load lies where it stood
const SESSION = shape({
  me: shape({ pos: vec, yaw: place, pitch: place, health: amount, slots: list(maybe(text)), backpack: maybe(flag), packed: maybe(list(shape({ id: text, space: oneOf({ pockets: 1, backpack: 1, holster: 1 }), cell: whole(0, 19), rotated: flag }))), activeSlot: whole(0, 2), vehicleId: maybe(text) }),
  cars: list(shape({ id: text, archetype: text, label: text, trunkSlots: list(text), health: amount, pos: vec, yaw: place, lastSafePos: vec, lastSafeYaw: place })),
  bots: list(shape({ id: text, pos: vec, yaw: place, health: amount, vehicleId: maybe(text) })),
  items: list(shape({ id: text, kind: text, category: text, label: text, value: amount, pos: vec, vel: vec, printer })),
  airDropped: list(text),
  policeStop: maybe(shape({ carId: maybe(text), anchor: maybe(vec), pullOverSec: amount, progress: amount, rate: amount })),
  heist: maybe(shape({ nodeId: text, label: text, progress: between(0, 1), durationSec: between(0.1, 1e4), jammed: (v) => (typeof v === 'boolean' ? v : undefined) })),
  chopCooldown: amount,
  taxi: maybe(shape({ carId: text, pickup: text, destination: text, rider: oneOf({ Commuter: 1, Rowdy: 1, Rush: 1, VIP: 1, Wanted: 1 }), name: maybe(text), mode: maybe(oneOf({ comfort: 1, urgent: 1, vip: 1 })), hails: amount, patience: between(-60, 1e4), budget: amount, damage: amount, roughness: amount })),
});

/** Whether a session (savedSession.ts) can be resumed as it is. One that needs mending can't be trusted: it may hold things twice. */
export function isSoundSession(session: unknown): boolean {
  return JSON.stringify(SESSION(session, '')) === JSON.stringify(session);
}
