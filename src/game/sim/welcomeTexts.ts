import { FREIGHT_JOBS } from '../data/economyConfig';
import type { AgentState, CareerEconomyState, CityConfig, VehicleState } from '../data/types';
import { deliveryPay } from '../data/curfew';
import { saveCareerToStorage } from '../modes/economy';
import type { SimFeatureModule } from './featureModule';
import type { GameSimulation } from './simulation';
import { MEDALLION_PRICE } from './taxi';

/**
 * Five texts from the freight office that lead a new player to their first paid job (#563). Which one is due is worked
 * out from the career itself, so doing things early, cancelling or reloading never leaves the texts stuck. They only
 * ever talk: nothing waits for them, and a career without `welcome` gets none.
 */
export type TextStage = 0 | 1 | 2 | 3 | 4 | 5;
export type TextButton = 'open-jobly' | 'truck' | 'job-pin';
export interface PhoneText {
  body: string;
  /** Small print under the buttons: something else they could do */
  note?: string;
  buttons: { action: TextButton; label: string }[];
}

export const TEXT_SENDER = 'Sal · Bayline Freight';
export const TRUCK_PIN = 'Bayline box truck';
export const FREIGHT_TRUCK_ID = 'spawn_freight_truck';

const paidJobs = (c: CareerEconomyState) => c.freightCompleted + (c.taxiFares ?? 0);

/** 1 open the phone, 2 take a job, 3 get to the pickup, 4 deliver, 5 paid. 0: no texts. */
export function textStage(c: CareerEconomyState): TextStage {
  if (!c.welcome) return 0;
  if (paidJobs(c) > 0) return 5;
  if (c.activeFreightJob) return c.activeFreightJob.pickedUp ? 4 : 3;
  return c.welcome.opened ? 2 : 1;
}

/** Still on the way to that first paid job. The last text only says well done, so by then other people may text too. */
export const leadingTexts = (c: CareerEconomyState) => !!c.welcome && textStage(c) < 5;

export const hasNewText = (c: CareerEconomyState) => !!c.welcome && textStage(c) > c.welcome.read;

/** Only for a career that has just begun */
export function startWelcomeTexts(c: CareerEconomyState): void {
  c.welcome = { opened: false, read: 0 };
}

/** The Texts app was looked at. Opening the phone is itself the first step. */
export function readTexts(c: CareerEconomyState): void {
  if (!c.welcome) return;
  c.welcome.opened = true;
  c.welcome.read = textStage(c);
  saveCareerToStorage(c);
}

export function stopTexts(c: CareerEconomyState): void {
  delete c.welcome;
  saveCareerToStorage(c);
}

function textFor(stage: TextStage, c: CareerEconomyState, city: CityConfig, hour: number, hauling: boolean): PhoneText {
  const job = c.activeFreightJob;
  const place = (id?: string) => city.freightNodes.find((n) => n.id === id)?.name ?? 'the marker';
  const cab = job?.kind === 'taxi';
  switch (stage) {
    case 1:
      return { body: 'Sal here, Bayline Freight. Welcome to Harbor City. I have paid work for you. Press P to pick up your phone.', buttons: [] };
    case 2: {
      const [first] = FREIGHT_JOBS;
      return {
        body: `Your first job is called “${first.title.replace('->', '→')}”. It pays $${deliveryPay(first.payoutClean, hour).toLocaleString('en-US')}. Open Jobly, the jobs app, and take it.`,
        buttons: [{ action: 'open-jobly', label: 'Open Jobly' }],
        note: `Rather drive a cab? The Taxi app sells the cab license, called a medallion, for $${MEDALLION_PRICE}.`,
      };
    }
    case 3:
      return cab
        ? { body: `Your rider is at ${place(job?.pickupNodeId)}. Follow the pink marker and stop right next to them.`, buttons: [{ action: 'job-pin', label: 'Show the rider' }] }
        : {
            body: `Borrow our truck for free: follow the arrow. Drive to ${place(job?.pickupNodeId)}, get out, press E at the pallet. I'll text you where it goes. You get $${deliveryPay(job?.payoutClean ?? 0, hour).toLocaleString('en-US')} on delivery.`,
            buttons: [hauling ? { action: 'job-pin', label: 'Show the pickup' } : { action: 'truck', label: 'Show the truck' }],
          };
    case 4:
      return cab
        ? { body: `Now take them to ${place(job?.dropoffNodeId)} and stop there. A smooth ride gets you a tip.`, buttons: [{ action: 'job-pin', label: 'Show the drop-off' }] }
        : {
            body: `Load it with E at the back doors. Drive to ${place(job?.dropoffNodeId)} and stop on the dock. You get paid on the spot.`,
            buttons: [{ action: 'job-pin', label: 'Show the drop-off' }],
          };
    default:
      return { body: 'Good work. The money is in your wallet. Jobly always has more, and there are plenty of other ways to earn in this town. What you do next is up to you.', buttons: [] };
  }
}

/** What the Texts app shows, newest last: the text before stays up so the thread makes sense. `hauling`: in a van or truck */
export function textThread(c: CareerEconomyState, city: CityConfig, hour: number, hauling = false): PhoneText[] {
  const stage = textStage(c);
  if (stage === 0) return [];
  const newest = textFor(stage, c, city, hour, hauling);
  return stage === 1 || stage === 5 ? [newest] : [textFor((stage - 1) as TextStage, c, city, hour, hauling), newest];
}

/** Where the job on hand wants you now */
export function jobPin(c: CareerEconomyState, city: CityConfig): { label: string; x: number; z: number } | null {
  const job = c.activeFreightJob;
  const node = job && city.freightNodes.find((n) => n.id === (job.pickedUp ? job.dropoffNodeId : job.pickupNodeId));
  return node ? { label: `${job.pickedUp ? 'DELIVER' : 'PICKUP'}: ${node.name}`, x: node.x, z: node.z } : null;
}

/** A new player starts in a closed garage, facing a wall: where its door is, while they stand in there */
export function wayOut(c: CareerEconomyState, city: CityConfig, me: Pick<AgentState, 'insideBuildingId' | 'vehicleId'>): { x: number; z: number } | null {
  if (!c.welcome || me.vehicleId || !me.insideBuildingId || me.insideBuildingId !== c.activeHideoutId) return null;
  if (city.buildings.find((b) => b.id === me.insideBuildingId)?.garageBayNumber === undefined) return null;
  return city.sites.find((s) => s.id === me.insideBuildingId)?.nodes.front_entry ?? null;
}

/**
 * Where the objective card and the arrows point: the pin, except that a new player still in the garage is sent to its
 * door before the truck. Until a job is taken there is nothing to walk to, so nothing competes with the texts.
 */
export function guidePoint(c: CareerEconomyState, city: CityConfig, me: Pick<AgentState, 'insideBuildingId' | 'vehicleId'>): { label: string; x: number; z: number; exit?: true } | null {
  const pin = c.pinnedWaypoint;
  const door = pin?.label === TRUCK_PIN ? wayOut(c, city, me) : null;
  return door ? { label: 'Garage door', x: door.x, z: door.z, exit: true } : pin ?? null;
}

/** Can carry a pallet away */
export const hauls = (v: VehicleState) => (v.archetype === 'van' || v.archetype === 'truck') && !v.impounded && !v.disabled;

export function createWelcomeModule(sim: GameSimulation): SimFeatureModule {
  /** The job whose pin was already moved to the truck. Once only: after that the player's own pins stand. */
  let guided = '';

  /** Truck first, then the pallet. Also puts the pin back when the texts stop, the job goes or the truck is lost. */
  const guideToTruck = (c: CareerEconomyState) => {
    const job = c.activeFreightJob;
    const truck = sim.vehicles.find((v) => v.id === FREIGHT_TRUCK_ID && hauls(v));
    const car = sim.getLocalVehicle();
    const onTruck = c.pinnedWaypoint?.label === TRUCK_PIN;
    if (textStage(c) !== 3 || job?.kind !== 'pallet' || !truck || (car && hauls(car))) {
      if (onTruck) sim.setPinnedWaypoint(jobPin(c, sim.city));
      return;
    }
    if (guided === job.id) return;
    guided = job.id;
    const ownsOne = sim.vehicles.some((v) => v !== truck && v.isPersonalOwned && hauls(v) && !v.id.startsWith('fleet_van_'));
    if (!ownsOne && !onTruck) sim.setPinnedWaypoint({ label: TRUCK_PIN, x: truck.pos.x, z: truck.pos.z });
  };

  return {
    id: 'welcome_texts',
    tick() {
      const c = sim.career;
      guideToTruck(c);
      if (!c.welcome) return;
      // two paid jobs in, nobody needs these any more
      if (paidJobs(c) > 1) return stopTexts(c);
      const stage = textStage(c);
      if (stage < c.welcome.read) c.welcome.read = stage; // a cancelled job: the next one is news again
    },
  };
}
