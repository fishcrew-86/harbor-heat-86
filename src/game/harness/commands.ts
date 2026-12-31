import { pretendFriend } from './pretendFriend';
import { ITEM_TEMPLATES } from '../data/itemConfig';
import type { ItemKind, UtilityToolId, VehicleArchetypeId } from '../data/types';
import type { CriticalCause } from '../sim/critical';
import { AgentHarness, type ButtonAction, type GotoOptions, type HoldInput, type MenuAction } from './agentHarness';

/**
 * JSON command protocol shared by the HTTP server, the CLI client, and script files.
 * Every command returns `{ ok, result?, error?, obs }` where `obs` is a fresh observation
 * (only new HUD events since the previous observation are included).
 */
export type HarnessCommand =
  | { cmd: 'help' }
  | { cmd: 'observe'; radius?: number }
  | { cmd: 'pois' }
  | { cmd: 'press'; button: ButtonAction }
  | { cmd: 'hold'; input: HoldInput; seconds: number }
  | { cmd: 'wait'; seconds: number }
  | ({ cmd: 'goto'; target: string } & GotoOptions)
  | { cmd: 'menu'; action: MenuAction }
  | { cmd: 'screen'; action: string; key?: string }
  | { cmd: 'reset'; seed?: number }
  | { cmd: 'friend'; say?: string; ping?: string; bay?: number; ahead?: number; pingAhead?: number; side?: number; chips?: string }
  | { cmd: 'cheat'; teleport?: { x: number; z: number; y?: number; yaw?: number }; clean?: number; dirty?: number; debt?: number; heat?: number; exposure?: number; raidAtSec?: number; crateSeed?: number; frontRaid?: { front: string; safe?: number }; giveItem?: ItemKind; giveTool?: UtilityToolId; giveVehicle?: VehicleArchetypeId; placePreview?: ItemKind; placeCivilian?: { x: number; z: number }; rollCar?: number; downedFriend?: string; injured?: CriticalCause; station?: string; cashPrompt?: string; summon?: 'police' | 'gang' | 'friend_police'; fish?: string; carHealth?: number; car?: string };

export interface CommandResponse {
  ok: boolean;
  cmd: string;
  result?: unknown;
  error?: string;
  obs?: ReturnType<AgentHarness['observe']>;
}

export const HELP = {
  about: 'Harbor Heat headless agent harness. Send JSON commands; each response includes a fresh observation (obs).',
  commands: {
    observe: '{cmd:"observe", radius?:45} — what you see: player, vehicle, wallet, heat, job, prompt, new events, nearby vehicles/items/agents/places',
    pois: '{cmd:"pois"} — every named place you can goto (interiors, heists, freight/chop/recycling/taxi, fronts, secret stashes, bridges, bays)',
    goto: '{cmd:"goto", target, timeoutSec?:90, radius?, fast?:false, walkInside?:true} — autopilot along roads. target = POI id | alias (hideout, fence, bank, lab, laundromat, chop_shop, recycling) | job | waypoint | vehicle/item id | "x,z"',
    press: '{cmd:"press", button} — one-tick button: interact(E) hold_interact(hold E) enter_exit drop(G) give(F: what you hold, or cash with an empty hand) toggle_mask(X) fire suppressor(Q) jump(Space) recover(R; on foot: reload) lock(K) radio_prev(,) radio_next(.) shift_up shift_down slot_1..3',
    hold: '{cmd:"hold", input:{throttle?,steer?,strafe?,handbrake?,sprint?,aim?,fire?,interact?,turnDeg?,mouseX?,mouseY?}, seconds} — raw driving/walking. steer>0 turns RIGHT in a vehicle; turnDeg>0 turns right on foot',
    wait: '{cmd:"wait", seconds} — let time pass (heists progress while you stay close, heat cools in Outskirts)',
    menu: '{cmd:"menu", action} — phone buttons: accept_freight freight:<0-5> getaway:<job id> getaway:cancel trial:<downtown|exchange|marsh|slide> (pins the start line) trial:cancel text:accept text:decline (the street order waiting under Texts; then goto waypoint)',
    screen: '{cmd:"screen", action, key?} — a button on the open item screen (press interact at a usable item or counter opens it; interact again presses obs.screen.main; close shuts it). laptop: order <product> | route | place <id|keys> | sell <id> | stow | pack | fleet_hire <vans you have> | fleet_route <van>:<east|pier|rats|fronts|park> | fleet_find <van> | fleet_dismiss <van>. tool_locker: store/take/protect <key> | pack. key_rack: key <vehicle id> | pack. cash_stash: put | take | pack. hidden_safe: hide_item | hide_cash | take_cash | take_item <n>. bed: rest | pack. fleet_screen: job | pack. printer: collect | pick_up. front: buy | launder | repair | bumper. auto_bay: repair | bumper | exit. bank: deposit | withdraw <amount>. fence: sell. bait_shop: buy | sell [mullet|catfish|bass|butterfly] (no kind = all). precinct: pay <vehicle id>. loan_shark: pay [amount]. cracker: open [crate id]. keypad: buy',
    reset: '{cmd:"reset", seed?} — fresh career & world',
    friend: '{cmd:"friend", say?, ping?:here|danger|ride, bay?, ahead?, pingAhead?, side?, chips?:"red:1:4,17:0" (spot:chip:count, in the next seat at your roulette table)} — a pretend friend in front of you says a line or pings a spot (crew chat #760); for captures',
    cheat: '{cmd:"cheat", teleport?:{x,z}, clean?, dirty?, debt?, heat?, exposure?, raidAtSec? (schedule a hideout raid at this day-clock second; 0 = now), crateSeed? (the next locked crate opened rolls this seed), frontRaid?:{front,safe?} (own that Front, put safe$ Dirty in its safe, police raid it now), giveItem?, giveTool?, giveVehicle?:coupe|sedan|van|truck|pickup|muscle|offroad|exotic, placeCivilian?:{x,z}, rollCar?:<m/s> (out of your car, which rolls at you from 12 m behind), station?:<screen id or front id> (go there and open its screen), cashPrompt?:<name>[:<step 0-4>][:dirty] (show the give-cash prompt for a pretend friend, for captures), summon?:police|gang|friend_police (park a police or gang car 10 m ahead; a gang turns hostile; friend_police: the chasing cruiser of a pretend friend), fish?:<id>:<lb> (what takes the line already in the water), carHealth?:0..1 (health of car?:<vehicle id>, or the car you are in; 0 wrecks it)} — test setup only; do not use when judging normal play',
  },
  tips: [
    'Bearings are compass degrees: 0 = North (toward the city core, -Z), 90 = East. dir = ahead/left/right/behind relative to you.',
    'The prompt field shows what [E]/[F] would do right now.',
    'Outskirts (south of the canal) is safe: heat cools there and police cannot bust you.',
    'Heat >= 3 barricades 2 of 3 exit bridges; goto routes around blockedBridges automatically.',
  ],
};

export function runCommand(h: AgentHarness, c: HarnessCommand): CommandResponse {
  try {
    let result: unknown;
    switch (c.cmd) {
      case 'help':
        return { ok: true, cmd: c.cmd, result: HELP };
      case 'observe':
        return { ok: true, cmd: c.cmd, obs: h.observe(c.radius) };
      case 'pois':
        result = h.listPOIs().map((p) => ({ id: p.id, name: p.name, kind: p.kind, x: p.x, z: p.z }));
        break;
      case 'press':
        h.press(c.button);
        break;
      case 'hold':
        h.hold(c.input ?? {}, Number(c.seconds ?? 1));
        break;
      case 'wait':
        h.wait(Number(c.seconds ?? 1));
        break;
      case 'goto': {
        const { cmd: _cmd, target, ...opts } = c;
        result = h.goto(String(target), opts);
        break;
      }
      case 'menu':
        h.menu(c.action);
        break;
      case 'screen':
        h.screen(c.action, c.key);
        break;
      case 'reset':
        h.reset(c.seed);
        break;
      case 'friend':
        result = pretendFriend(h.sim, c);
        break;
      case 'cheat': {
        const done: string[] = [];
        if (c.teleport) {
          h.cheatTeleport(Number(c.teleport.x), Number(c.teleport.z), c.teleport.y, c.teleport.yaw);
          done.push('teleport');
        }
        if (c.clean !== undefined || c.dirty !== undefined) {
          h.cheatCash(c.clean, c.dirty);
          done.push('cash');
        }
        if (c.debt !== undefined) {
          h.sim.career.loanSharkDebt = Number(c.debt);
          done.push('debt');
        }
        if (c.heat !== undefined) {
          h.cheatHeat(Number(c.heat));
          done.push('heat');
        }
        if (c.exposure !== undefined) {
          h.sim.career.exposure = Number(c.exposure);
          done.push('exposure');
        }
        if (c.raidAtSec !== undefined) {
          h.sim.career.hideoutRaidAtSec = Number(c.raidAtSec);
          done.push('raid');
        }
        if (c.frontRaid) done.push(`frontRaid:${h.cheatFrontRaid(String(c.frontRaid.front), Number(c.frontRaid.safe ?? 5000))}`);
        if (c.giveItem) done.push(`item:${h.cheatGiveItem(c.giveItem) ?? 'hands full'}`);
        if (c.giveVehicle) done.push(`vehicle:${h.cheatGiveVehicle(c.giveVehicle)}`);
        if (c.giveTool) {
          h.cheatGiveTool(c.giveTool);
          done.push(`tool:${c.giveTool}`);
        }
        if (c.crateSeed !== undefined) {
          h.sim.lockedCrates.forcedSeed = Number(c.crateSeed);
          done.push(`crateSeed:${c.crateSeed}`);
        }
        if (c.summon) done.push(`summon:${(c.summon === 'friend_police' ? h.cheatFriendPolice() : h.cheatSummonCrew(c.summon)) ?? 'none'}`);
        if (c.downedFriend) done.push(`downedFriend:${h.cheatDownedFriend(c.downedFriend)}`);
        if (c.injured) done.push(`injured:${h.cheatInjured(c.injured)}`);
        if (c.rollCar !== undefined) done.push(`rollCar:${h.cheatRollCarAt(Number(c.rollCar)) ?? 'no car'}`);
        if (c.placeCivilian) done.push(`civilian:${h.cheatPlaceCivilian(Number(c.placeCivilian.x), Number(c.placeCivilian.z))}`);
        if (c.placePreview) {
          const id = `pinv_cheat_${Date.now()}`;
          h.sim.career.placeableInventory.push({ id, kind: c.placePreview, value: ITEM_TEMPLATES[c.placePreview].value });
          const started = h.sim.hideoutStartPlacementFromInventory(id);
          done.push(`placePreview:${started ? c.placePreview : 'blocked'}`);
        }
        if (c.station) {
          h.cheatStation(c.station);
          done.push(`station:${c.station}`);
        }
        if (c.cashPrompt) {
          const [name, step, kind] = c.cashPrompt.split(':');
          h.sim.cashGifts.stage(name, Number(step) || 0, kind === 'dirty');
          done.push(`cashPrompt:${name}`);
        }
        if (c.fish) done.push(`fish:${h.cheatFish(c.fish)}`);
        if (c.carHealth !== undefined) done.push(`carHealth:${h.cheatCarHealth(Number(c.carHealth), c.car) ?? 'no car'}`);
        result = done;
        break;
      }
      default:
        return { ok: false, cmd: String((c as { cmd?: string }).cmd), error: 'Unknown command. Send {"cmd":"help"}.' };
    }
    return { ok: true, cmd: c.cmd, result, obs: h.observe() };
  } catch (err) {
    return { ok: false, cmd: String(c.cmd), error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Parse CLI-style words into a command, e.g.
 *   goto fence --fast           press interact          hold throttle=1 steer=0.3 [pitch=1] for=2
 *   wait 5                      menu accept_freight     screen order drill     cheat dirty=20000 heat=3 give=cyber_stash
 *   reset 42                    observe                 pois
 */
export function parseWords(words: string[]): HarnessCommand {
  const [cmd, ...rest] = words;
  const flags: Record<string, string | boolean> = {};
  const positional: string[] = [];
  for (const w of rest) {
    if (w.startsWith('--')) flags[w.slice(2)] = true;
    else if (w.includes('=')) {
      const [k, v] = w.split('=');
      flags[k] = v;
    } else positional.push(w);
  }
  const num = (v: unknown) => (v === undefined || v === true ? undefined : Number(v));
  const bool = (v: unknown) => v === true || v === 'true' || v === '1';

  switch (cmd) {
    case undefined:
    case 'help':
      return { cmd: 'help' };
    case 'observe':
    case 'obs':
      return { cmd: 'observe', radius: num(flags.radius) };
    case 'pois':
      return { cmd: 'pois' };
    case 'press':
      return { cmd: 'press', button: positional[0] as ButtonAction };
    case 'wait':
      return { cmd: 'wait', seconds: Number(positional[0] ?? flags.for ?? 1) };
    case 'hold':
      return {
        cmd: 'hold',
        seconds: Number(flags.for ?? positional[0] ?? 1),
        input: {
          throttle: num(flags.throttle),
          steer: num(flags.steer),
          pitch: num(flags.pitch),
          strafe: num(flags.strafe),
          turnDeg: num(flags.turn),
          mouseX: num(flags.mousex),
          mouseY: num(flags.mousey),
          handbrake: bool(flags.handbrake),
          sprint: bool(flags.sprint),
          fire: bool(flags.fire),
          interact: bool(flags.interact),
          click: bool(flags.click),
          aim: bool(flags.aim),
          mask: bool(flags.mask),
        },
      };
    case 'goto':
      return {
        cmd: 'goto',
        target: positional.join(' '),
        timeoutSec: num(flags.timeout),
        radius: num(flags.radius),
        fast: bool(flags.fast),
        walkInside: flags['stay-in-car'] ? false : undefined,
      };
    case 'menu':
      return { cmd: 'menu', action: positional[0] as MenuAction };
    case 'screen':
      return { cmd: 'screen', action: positional[0], key: positional[1] };
    case 'reset':
      return { cmd: 'reset', seed: num(positional[0] ?? flags.seed) };
    case 'friend':
      return {
        cmd: 'friend', say: typeof flags.say === 'string' ? flags.say.replace(/_/g, ' ') : undefined, ping: typeof flags.ping === 'string' ? flags.ping : undefined,
        bay: num(flags.bay), ahead: num(flags.ahead), pingAhead: num(flags.ping_ahead), side: num(flags.side), chips: typeof flags.chips === 'string' ? flags.chips : undefined,
      };
    case 'cheat': {
      const civ = typeof flags.civilian === 'string' ? flags.civilian.split(',').map(Number) : null;
      const tp = typeof flags.teleport === 'string' ? flags.teleport.split(',').map(Number) : null;
      return {
        cmd: 'cheat',
        teleport: tp ? { x: tp[0], z: tp[1], ...(tp.length > 2 ? { y: tp[2] } : {}), ...(tp.length > 3 ? { yaw: tp[3] } : {}) } : undefined,
        clean: num(flags.clean),
        dirty: num(flags.dirty),
        debt: num(flags.debt),
        heat: num(flags.heat),
        exposure: num(flags.exposure),
        raidAtSec: num(flags.raid),
        frontRaid: typeof flags.front_raid === 'string' ? { front: flags.front_raid, safe: num(flags.safe) } : undefined,
        giveItem: typeof flags.give === 'string' ? (flags.give as ItemKind) : undefined,
        giveTool: typeof flags.tool === 'string' ? (flags.tool as UtilityToolId) : undefined,
        giveVehicle: typeof flags.vehicle === 'string' ? (flags.vehicle as VehicleArchetypeId) : undefined,
        placeCivilian: civ ? { x: civ[0], z: civ[1] } : undefined,
        rollCar: num(flags.roll_car),
        downedFriend: typeof flags.downed_friend === 'string' ? flags.downed_friend : undefined,
        injured: typeof flags.injured === 'string' ? flags.injured as CriticalCause : undefined,
        fish: typeof flags.fish === 'string' ? flags.fish : undefined,
        carHealth: num(flags.car_health),
        car: typeof flags.car === 'string' ? flags.car : undefined,
        station: typeof flags.station === 'string' ? flags.station : undefined,
        cashPrompt: typeof flags.cash_prompt === 'string' ? flags.cash_prompt : undefined,
        placePreview: typeof flags.place_preview === 'string' ? (flags.place_preview as ItemKind) : undefined,
        crateSeed: num(flags.crateseed),
        summon: flags.summon === 'police' || flags.summon === 'gang' || flags.summon === 'friend_police' ? flags.summon : undefined,
      };
    }
    default:
      return { cmd } as unknown as HarnessCommand;
  }
}
