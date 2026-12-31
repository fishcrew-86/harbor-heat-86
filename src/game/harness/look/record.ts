import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, readdirSync, renameSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer } from 'vite';
import type { CommandResponse, HarnessCommand } from '../commands';
import type { VehicleArchetypeId } from '../../data/types';
import { HARBOR_CITY } from '../../data/harborCity';
import { VEHICLE_ARCHETYPES } from '../../data/vehicleConfig';
import { resolveCityPlacementVec3 } from '../../data/sites';
import { streetLayout } from '../../data/streetLayout';
import { garageLines } from '../garageLines';
import { fishingSpots } from '../../sim/fishing';
import { buildGarageDoors, buildSwingDoors } from '../../sim/doors';

/**
 * Record a video of the AI agent playing a gameplay loop in the real, rendered game.
 *
 *   npm run record -- freight           # -> agent-captures/video/freight.webm
 *   npm run record -- freight --headed
 *   npm run record -- jumps --fps60 --clip --gpu   # the crew sedan off each stunt ramp (jump feel)
 *   npm run record -- camera --fps60 --clip --stills=<dir>   # camera framing beats (#30): pole, wall, pickup, trunk, drive
 *   npm run record -- jumps --fps60 --clip --only=ramp_plaza:chase   # one jump, one view
 *   npm run record -- doors --hour=8   # time of day at the start (the clock keeps running)
 *   npm run record -- freight --stills=agent-captures/stills   # also save PNG frames at the key beats
 *   npm run record -- freight --fps60      # true 60 fps: one rendered frame per 1/60 s of sim time (960x540 low-memory; --full for 1280x720)
 *                                          #   -> agent-captures/review-videos/freight-60fps.webm (needs ffmpeg)
 *
 * The page runs paused (`?paused=1`); this script advances the sim in small slices through the
 * harness `runCommand` API and lets the browser render between slices, so the video shows the
 * same autopilot the scenario tests use. Video is paced by render speed, not wall-clock time.
 */

let SLICE_SEC = 0.15; // sim seconds per rendered slice (1/60 in --fps60 mode)
let W = 1280;
let H = 720;
/** Low-memory capture (default with --fps60): 960x540, JPEG frames, one lean renderer process. */
let LITE = false;
/** --gpu: a visible Edge/Chrome window on the real graphics card (much faster than SwiftShader). */
let GPU = false;
/** --clip: capture 60 fps frames only around each loop's key moments; fast-forward the rest. */
let CLIP = false;
/** --only=ramp_plaza:chase: film one jump from one view, so several can be filmed side by side */
let ONLY = '';

async function launch(headed: boolean): Promise<Browser> {
  const lean = LITE
    ? ['--renderer-process-limit=1', '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-gpu-shader-disk-cache', '--disable-dev-shm-usage']
    : [];
  const angleBackend = process.platform === 'darwin' ? 'metal' : process.platform === 'win32' ? 'd3d11' : 'default';
  const opts = GPU
    ? { headless: !headed, args: [`--use-angle=${angleBackend}`, '--ignore-gpu-blocklist', '--enable-gpu', '--enable-gpu-rasterization', `--window-size=${W},${H + 120}`, ...lean] }
    : { headless: !headed, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', ...lean] };
  for (const channel of (GPU ? [undefined, 'msedge', 'chrome'] : [undefined, 'msedge', 'chrome']) as (string | undefined)[]) {
    try {
      return await chromium.launch(channel ? { ...opts, channel } : opts);
    } catch {
      /* try next */
    }
  }
  throw new Error('No browser could be launched. Run "npx playwright install chromium".');
}

interface VideoPipe {
  proc: ChildProcess;
  file: string;
  done: Promise<void>;
}

class Driver {
  private stillN = 0;
  public frameN = 0;
  /** In --clip mode frames are only captured while this is on (loops switch it with rec()). */
  private capture = !CLIP;
  constructor(public readonly page: Page, private stillsDir: string | null = null, private videoPipe: VideoPipe | null = null) {}

  /** Start/stop capturing frames (only matters with --clip; otherwise every frame is captured). */
  rec(on: boolean): void {
    if (CLIP) this.capture = on;
  }

  /** Sim seconds per step: 1/60 while capturing 60 fps frames, coarse while fast-forwarding. */
  get slice(): number {
    return this.videoPipe && !this.capture ? 0.25 : SLICE_SEC;
  }

  /**
   * Show the current sim state. --fps60 draws it at once and pipes it into ffmpeg; otherwise wait two display
   * frames, because Playwright records the screen in real time and needs that pacing.
   */
  async frame(): Promise<void> {
    if (this.videoPipe && !this.capture) return; // fast-forwarding between clips: nothing to draw or save
    if (!this.videoPipe) {
      await this.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null)))));
      return;
    }
    await this.page.evaluate(() => window.__HARBOR_HEAT_DEBUG__!.renderNow());
    const buf = await this.page.screenshot(LITE ? { type: 'jpeg', quality: 90 } : undefined);
    this.frameN++;
    if (!this.videoPipe.proc.stdin!.write(buf)) {
      await new Promise<void>((r) => this.videoPipe!.proc.stdin!.once('drain', r));
    }
  }

  /** Save the current rendered frame as a PNG (only with --stills=<dir>). */
  async still(name: string): Promise<void> {
    if (!this.stillsDir) return;
    this.stillN++;
    await this.page.screenshot({ path: path.join(this.stillsDir, `${String(this.stillN).padStart(2, '0')}_${name}.png`) });
  }

  async run(cmd: HarnessCommand): Promise<CommandResponse> {
    const res = (await this.page.evaluate((c) => window.__HARBOR_HEAT_DEBUG__!.runCommand(c), cmd)) as CommandResponse;
    if (!res.ok) throw new Error(`${cmd.cmd} failed: ${res.error}`);
    return res;
  }

  async caption(text: string): Promise<void> {
    await this.page.evaluate((t) => {
      let el = document.getElementById('agent-caption');
      if (!el) {
        el = document.createElement('div');
        el.id = 'agent-caption';
        // A small chapter chip under the compass, its alerts and the bridge banner
        el.style.cssText =
          'position:fixed;left:50%;top:130px;transform:translateX(-50%);z-index:99;background:rgba(12,8,20,.6);color:rgba(253,230,138,.85);font:700 11px monospace;letter-spacing:.08em;text-transform:uppercase;padding:3px 10px;border-radius:3px;pointer-events:none';
        document.body.appendChild(el);
      }
      el.textContent = t;
      el.style.display = t ? '' : 'none';
    }, text);
  }

  /** Autopilot toward a target in short slices so every slice gets rendered into the video. */
  async goto(
    target: string,
    opts: { fast?: boolean; radius?: number; maxSec?: number; onSlice?: (elapsedSec: number, obs: NonNullable<CommandResponse['obs']>) => Promise<void> } = {}
  ): Promise<string> {
    let elapsed = 0;
    const maxSec = opts.maxSec ?? 240;
    while (elapsed < maxSec) {
      const step = this.slice;
      const res = await this.run({ cmd: 'goto', target, timeoutSec: step, fast: opts.fast, radius: opts.radius });
      const status = (res.result as { status: string }).status;
      elapsed += step;
      if (status !== 'timeout') return status;
      await this.frame();
      if (opts.onSlice && res.obs) await opts.onSlice(elapsed, res.obs);
    }
    return 'timeout';
  }

  /** Hold driving/walking input in short slices so every slice gets rendered into the video. */
  async hold(input: Extract<HarnessCommand, { cmd: 'hold' }>['input'], seconds: number): Promise<void> {
    for (let t = 0; t < seconds; ) {
      const step = this.slice;
      await this.run({ cmd: 'hold', input, seconds: step });
      await this.frame();
      t += step;
    }
  }

  /** Fixed free camera [x,y,z,lookX,lookY,lookZ], or null to hand the view back to the chase camera. */
  async freeCam(pose: number[] | null): Promise<void> {
    await this.page.evaluate((p) => window.__HARBOR_HEAT_DEBUG__!.setFreePose(p), pose);
  }

  /** A real key press, for what the harness has no button for ([C] changes the camera) */
  async key(key: string): Promise<void> {
    await this.page.keyboard.press(key);
  }

  async hud(visible: boolean): Promise<void> {
    await this.page.evaluate((v) => window.__HARBOR_HEAT_DEBUG__!.setHudVisible(v), visible);
  }

  /** Put the player's car at a spot, facing `yaw`, at rest (debug hook). */
  async placeCar(x: number, y: number, z: number, yaw: number): Promise<void> {
    await this.page.evaluate(([px, py, pz, pyaw]) => window.__HARBOR_HEAT_DEBUG__!.teleportLocalCar(px, py, pz, pyaw), [x, y, z, yaw]);
  }

  async wait(seconds: number): Promise<void> {
    for (let t = 0; t < seconds; ) {
      const step = this.slice;
      await this.run({ cmd: 'wait', seconds: step });
      await this.frame();
      t += step;
    }
  }
}

async function freight(d: Driver): Promise<string[]> {
  const log: string[] = [];
  const must = (status: string, what: string) => {
    log.push(`${what}: ${status}`);
    if (status !== 'arrived') throw new Error(`${what} -> ${status}`);
  };
  const press = (button: 'interact' | 'enter_exit') => d.run({ cmd: 'press', button });
  const obs = async () => (await d.run({ cmd: 'observe' })).obs!;
  // The autopilot doesn't avoid traffic, and bumping a cruiser would end the job in an arrest (#474): this shows freight, not a chase
  const go: Driver['goto'] = (target, opts = {}) => d.goto(target, { ...opts, onSlice: async (sec, ob) => {
    if (ob.heat > 0) await d.run({ cmd: 'cheat', heat: 0 });
    await opts.onSlice?.(sec, ob);
  } });

  await d.caption('Sedans cannot haul bulk freight: get the cargo van');
  await press('enter_exit');
  const vanId = ((await d.run({ cmd: 'cheat', giveVehicle: 'van' })).result as string[])[0].replace('vehicle:', '');
  must(await go(vanId, { radius: 3 }), 'walk to van');
  await press('enter_exit');

  await d.caption('Accept a freight pallet job');
  let o = (await d.run({ cmd: 'menu', action: 'accept_freight' })).obs!;
  log.push(`job: ${JSON.stringify(o.job)}`);
  await d.wait(1.5);

  await d.caption('Driving the van to the pallet pickup');
  must(await go('job', { fast: true }), 'drive to pickup');
  await press('enter_exit');

  await d.caption('Grab the pallet');
  o = await obs();
  const pallet = o.nearby.items.find((i) => i.kind === 'freight_pallet');
  if (!pallet) throw new Error('pallet not found at pickup');
  must(await go(pallet.id, { radius: 2 }), 'walk to pallet');
  d.rec(true); // clip 1: grab, carry to the rear doors, load
  await press('interact');
  await d.wait(0.3);
  await d.still('pickup');
  await d.wait(0.3);

  await d.caption('Load it into the van trunk');
  must(await go(`rear:${vanId}`, { radius: 1.2 }), 'walk to rear bumper');
  await press('interact');
  await d.wait(0.5);
  await d.still('load_preview');
  await press('interact');
  await d.caption('Pallet loaded');
  await d.wait(0.6);
  await d.still('loading');
  await d.wait(0.2);

  d.rec(false);
  await d.caption('Back in the van: deliver to the docks');
  // Agents are pushed out of car bodies, so a van's centre is ~3 m from where you can stand at its side.
  must(await go(vanId, { radius: 3.6 }), 'walk back to van');
  await press('enter_exit');
  await d.wait(0.5);
  const before = (await obs()).wallet.clean;
  d.rec(true); // clip 2: pulling away with the load
  let lastFast = -99;
  let fastShots = 0;
  // the job target disappears the moment the pallet is delivered, so "unknown_target" here means done
  const drive = await go('job', {
    fast: true,
    maxSec: 300,
    onSlice: async (sec, ob) => {
      if (sec > 4) d.rec(false);
      // a few frames at speed for the speed-feel check
      const kmh = ob.vehicle?.speedKmh ?? 0;
      if (kmh >= 60 && sec - lastFast > 5 && fastShots < 4) {
        lastFast = sec;
        fastShots++;
        await d.still(`fast_${kmh}kmh`);
      }
    },
  });
  log.push(`drive to dropoff: ${drive}`);
  d.rec(true); // clip 3: arrival, unload, payout
  if (drive !== 'arrived' && drive !== 'unknown_target') throw new Error(`drive to dropoff -> ${drive}`);
  // the load comes out once the van has stopped in the bay
  for (let i = 0; i < 60 && (await obs()).wallet.clean <= before; i++) await d.wait(0.1);
  await d.caption('Delivered at the docks');
  await d.wait(0.8);
  await d.still('unloading'); // the load comes out of the hold; the payout fires as it touches down
  await d.wait(1.15);
  await d.still('payout_burst');
  await d.wait(0.6);
  await d.still('payout');
  await d.wait(0.6);
  await d.still('payout_settled');
  await d.wait(0.9);
  await d.still('wallet_landed');
  const paid = (await obs()).wallet.clean - before;
  log.push(`paid: +$${paid}`);
  if (paid <= 0) throw new Error('no payout');
  await d.wait(0.9);
  return log;
}

/** Playwright's bundled ffmpeg (png in, VP9 out) or one on PATH. */
function findFfmpeg(): string {
  // prefer a full ffmpeg on PATH: Playwright's bundled build can't read image sequences
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return 'ffmpeg';
  } catch {
    /* fall back to Playwright's */
  }
  const root = path.join(os.homedir(), 'AppData', 'Local', 'ms-playwright');
  try {
    for (const d of readdirSync(root)) {
      if (!d.startsWith('ffmpeg')) continue;
      for (const exe of ['ffmpeg-win64.exe', 'ffmpeg-linux', 'ffmpeg-mac']) {
        const f = path.join(root, d, exe);
        try {
          execFileSync(f, ['-version'], { stdio: 'ignore' });
          return f;
        } catch {
          /* next */
        }
      }
    }
  } catch {
    /* no playwright cache */
  }
  return 'ffmpeg';
}

/** Vehicle showcase (#32): walk up to each archetype, then drive it a short way under the chase camera. */
async function vehicles(d: Driver): Promise<string[]> {
  const log: string[] = [];
  const press = (button: 'interact' | 'enter_exit') => d.run({ cmd: 'press', button });
  const inVehicle = async () => Boolean((await d.run({ cmd: 'observe' })).obs!.vehicle);
  const lineup: [VehicleArchetypeId, string, string][] = [
    ['coupe', 'Getaway coupe: low wedge, pop-up lamps, rear wing', 'fence'],
    ['sedan', 'Crew sedan: three-box, chrome bumpers, quad lamps', 'bank'],
    ['police', 'Police cruiser: black-and-white, lightbar, push bar', 'laundromat'],
    ['van', 'Cargo van: Harbor Freight livery, barn doors', 'hideout'],
    ['truck', 'Box truck: tall freight box, dual rear wheels', 'recycling'],
  ];
  for (const [arch, label, dest] of lineup) {
    if (await inVehicle()) {
      await press('enter_exit');
      await d.wait(0.6);
    }
    const id = ((await d.run({ cmd: 'cheat', giveVehicle: arch })).result as string[])[0].replace('vehicle:', '');
    await d.caption(label);
    d.rec(false);
    const walk = await d.goto(id, { radius: 3.6, maxSec: 20 });
    log.push(`${arch} walk: ${walk}`);
    d.rec(true); // clip: the parked car, getting in, pulling away
    await d.wait(0.8);
    await d.still(`${arch}_parked`);
    await press('enter_exit');
    await d.wait(0.6);
    const entered = (await d.run({ cmd: 'observe' })).obs!.vehicle?.id;
    if (entered !== id) log.push(`${arch}: entered ${entered ?? 'nothing'} instead of ${id}`);
    const drive = await d.goto(dest, { fast: true, maxSec: CLIP ? 3.5 : 7 });
    log.push(`${arch} drive: ${drive}`);
    await d.still(`${arch}_driving`);
    d.rec(false);
  }
  return log;
}

async function streets(d: Driver): Promise<string[]> {
  const log: string[] = [];
  if ((await d.run({ cmd: 'observe' })).obs!.vehicle) {
    await d.run({ cmd: 'press', button: 'enter_exit' });
    await d.wait(0.6);
  }
  // each stop: get there (fast-forwarded in --clip mode), then a short recorded walk along the sidewalk
  const stops: [string, string, string][] = [
    ['11,-100', '11,-86', 'Chrome Blvd sidewalk: kerbs and street furniture'],
    ['11,-74', '11,-60', 'Shopfronts: entrances, awnings, lit windows'],
    ['-34,-33', '-20,-33', 'Midtown Cross St'],
    ['-60,58', '-72,58', 'Waterfront Cargo Apron: pallets, drums, bollards'],
  ];
  for (const [i, [from, to, label]] of stops.entries()) {
    d.rec(false);
    const st = await d.goto(from, { radius: 1.5, maxSec: 60, fast: true });
    log.push(`${from}: ${st}`);
    await d.caption(label);
    d.rec(true);
    await d.wait(0.5);
    const walk = await d.goto(to, { radius: 1.2, maxSec: 9, fast: true });
    log.push(`${to}: ${walk}`);
    await d.still(`street_${i + 1}`);
    await d.wait(0.4);
  }
  d.rec(false);
  return log;
}

/** Chase camera through the multi-level parking garage: up to the roof, back down and out the far side (#30, #642). */
async function garage(d: Driver): Promise<string[]> {
  const log: string[] = [];
  d.rec(false);
  const start = resolveCityPlacementVec3(HARBOR_CITY, 'garage_drive_in');
  await d.run({ cmd: 'cheat', teleport: { x: start.x, z: start.z } });
  await d.wait(0.5);
  d.rec(true);
  const floor = (y: number) => (y < 1 ? 'Ground floor' : y < 5 ? 'First floor' : 'Roof');
  // the sharp ends of the line are bends: every other point is plenty for the autopilot
  const line = garageLines(HARBOR_CITY).central.filter((_, i, all) => i % 2 === 0 || i === all.length - 1);
  for (const [i, [x, y, z]] of line.entries()) {
    await d.caption(floor(y));
    const st = await d.goto(`${x.toFixed(1)},${z.toFixed(1)}`, { radius: 3, maxSec: 12 });
    log.push(`${x.toFixed(1)},${z.toFixed(1)}: ${st}`);
    if (i % 4 === 0) await d.still(`garage_${i}`);
  }
  await d.wait(0.8);
  d.rec(false);
  return log;
}

/** Chase camera driving along a kerb through the street lamps and furniture: light props get knocked flat (prop library). */
async function props(d: Driver): Promise<string[]> {
  const log: string[] = [];
  d.rec(false);
  // the first lamp on a long north-south road: drive north to south along its kerb line, over the lamps
  const lamp = streetLayout(HARBOR_CITY).props.find(
    (p) => p.asset === 'street_lamp' && HARBOR_CITY.roads.some((r) => r.orientation === 'ns' && Math.abs(Math.abs(p.x - r.x) - (r.width / 2 + 0.7)) < 0.01 && Math.abs(p.z - r.z) < r.depth / 2 - 25)
  )!;
  const road = HARBOR_CITY.roads.find((r) => r.orientation === 'ns' && Math.abs(Math.abs(lamp.x - r.x) - (r.width / 2 + 0.7)) < 0.01)!;
  await d.run({ cmd: 'cheat', teleport: { x: lamp.x + Math.sign(road.x - lamp.x) * 0.9, z: lamp.z + 16 } });
  await d.wait(0.6);
  d.rec(true);
  await d.caption('Driving along the kerb: lamps and street furniture get knocked flat');
  await d.hold({ throttle: 1 }, 4.5);
  await d.still('props_after');
  await d.hold({ throttle: 0, handbrake: true }, 1.2);
  d.rec(false);
  log.push(`started at ${lamp.id}`);
  return log;
}

/**
 * The crew sedan off each stunt ramp at full throttle (#135): W held up the run-up and released at take-off, so the
 * flight shows the car's natural arc. Same inputs on any build, for before/after reviews of jump feel.
 */
async function jumps(d: Driver): Promise<string[]> {
  const log: string[] = [];
  // run-up (m)
  const runs: [string, string, number][] = [
    ['ramp_rooftop_sky', 'Rooftop sky ramp', 15],
    ['ramp_canal_stunt', 'Canal crossing', 48],
    ['ramp_plaza', 'Plaza ramp', 44],
    ['ramp_midtown_gap', 'Midtown gap ramp', 42],
    ['ring_street_works_kicker', 'Ring Street kicker', 39.5],
  ];
  await d.hud(false); // judge the car, not the HUD
  // the player starts on foot in the hideout: put the sedan on the first run-up, stand beside it and get in
  const first = HARBOR_CITY.ramps.find((ramp) => ramp.id === 'ramp_plaza')!;
  const from = { x: first.x - first.dirX * 40, z: first.z - first.dirZ * 40 };
  await d.placeCar(from.x, first.baseY, from.z, Math.atan2(first.dirX, first.dirZ));
  await d.run({ cmd: 'cheat', teleport: { x: from.x + first.dirZ * 2.2, z: from.z - first.dirX * 2.2, y: first.baseY } });
  if (!(await d.run({ cmd: 'press', button: 'enter_exit' })).obs?.vehicle) throw new Error('could not get into the sedan');
  for (const [id, label, runUp] of runs) {
    const r = HARBOR_CITY.ramps.find((ramp) => ramp.id === id)!;
    const back = r.length / 2 + runUp;
    // each jump twice: as the player sees it (chase, then the stunt camera), then from the side. The side camera runs alongside the car at a
    // fixed height (it follows along the run, not up and down), so the rise, hang and drop read against the skyline.
    const sideCam = (p: { x: number; z: number }, y: number) => [p.x + r.dirZ * 16, r.topY + 1.5, p.z - r.dirX * 16, p.x + r.dirX * 2, y, p.z + r.dirZ * 2];
    for (const view of ['chase', 'side'] as const) {
      if (ONLY && ONLY !== `${id}:${view}`) continue;
      d.rec(false);
      const sx = r.x - r.dirX * back;
      const sz = r.z - r.dirZ * back;
      await d.freeCam(view === 'side' ? sideCam({ x: sx, z: sz }, r.baseY) : null);
      await d.placeCar(sx, r.baseY, sz, Math.atan2(r.dirX, r.dirZ));
      await d.wait(0.4);
      await d.caption(ONLY ? '' : `${label} (${view})`);
      d.rec(true);
      let past = 0; // seconds since the car went over the lip
      for (let t = 0; t < 9 && past < 4; t += d.slice) {
        const res = await d.run({ cmd: 'hold', input: { throttle: past ? 0 : 1 }, seconds: d.slice });
        const p = res.obs?.player.pos;
        if (past || (p && (p.x - r.x) * r.dirX + (p.z - r.z) * r.dirZ > r.length / 2)) past += d.slice;
        if (view === 'side' && p) await d.freeCam(sideCam(p, p.y + 0.6));
        await d.frame();
      }
      await d.still(`jump_${id}_${view}`);
      d.rec(false);
      log.push(`${id} ${view}: ${JSON.stringify((await d.run({ cmd: 'observe' })).obs!.vehicle)}`);
    }
    await d.freeCam(null);
  }
  await d.hud(true);
  return log;
}

/** The loft ramp's boom (#229): shut across the ramp, it swings up as a car pulls up the ramp and drops behind it */
async function boom(d: Driver): Promise<string[]> {
  const log: string[] = [];
  const r = HARBOR_CITY.ramps.find((ramp) => ramp.id === 'rooftop_loft_ramp')!;
  const back = r.length / 2 + 12;
  const sx = r.x - r.dirX * back;
  const sz = r.z - r.dirZ * back;
  // from the kerb beside the ramp foot, side-on to the boom
  const foot = { x: r.x - r.dirX * (r.length / 2), z: r.z - r.dirZ * (r.length / 2) };
  await d.hud(false);
  d.rec(false);
  await d.freeCam([foot.x + r.dirZ * 14 - r.dirX * 9, 3.2, foot.z - r.dirX * 14 - r.dirZ * 9, foot.x, 1.2, foot.z]);
  await d.placeCar(sx, 0, sz, Math.atan2(r.dirX, r.dirZ));
  if (!(await d.run({ cmd: 'observe' })).obs!.vehicle) {
    // get in: walk up beside the car, then put it back on the ramp's line
    await d.run({ cmd: 'cheat', teleport: { x: sx + r.dirZ * 2.4, z: sz - r.dirX * 2.4 } });
    await d.wait(0.4);
    await d.run({ cmd: 'press', button: 'enter_exit' });
    await d.wait(0.8);
    await d.placeCar(sx, 0, sz, Math.atan2(r.dirX, r.dirZ));
  }
  await d.wait(1);
  await d.caption('Loft ramp boom: shut, opens for the car, shuts behind it');
  d.rec(true);
  await d.wait(1.5);
  await d.still('boom_shut');
  let shot = false;
  for (let t = 0; t < 7; t += d.slice) {
    const res = await d.run({ cmd: 'hold', input: { throttle: 0.45 }, seconds: d.slice });
    await d.frame();
    const p = res.obs?.player.pos;
    // the still as the car reaches the foot of the ramp, under the raised arm
    if (!shot && p && Math.hypot(p.x - foot.x, p.z - foot.z) < 3) {
      shot = true;
      await d.still('boom_open');
    }
  }
  await d.wait(3);
  await d.still('boom_shut_again');
  d.rec(false);
  log.push(JSON.stringify((await d.run({ cmd: 'observe' })).obs!.vehicle));
  await d.freeCam(null);
  await d.hud(true);
  return log;
}

/** Working doors (#273): the owner's door opens by itself, another bay's and a hangar's on [E], each from two views */
async function doors(d: Driver): Promise<string[]> {
  const defs = buildGarageDoors(HARBOR_CITY);
  const clips: [string, string, number, boolean][] = [
    ['bldg_hideout_bay1_door', 'Your own bay: opens as you arrive', 26, false],
    ['bldg_hideout_bay3_door', 'Another bay: [E] from the car', 9, true],
    ['private_hangar_1_door', 'Hangar: [E] from the car', 9, true],
  ];
  for (const [id, label, back, press] of clips) {
    const door = defs.find((def) => def.id === id)!;
    const at = (out: number, along: number, y: number) => [door.x + door.nx * out - door.nz * along, y, door.z + door.nz * out + door.nx * along];
    const stop = door.kind === 'slide' ? 1.5 : -3.5; // a hangar has a plane parked just inside
    const side = door.kind === 'slide' ? 1 : -1;
    for (const view of ['chase', 'front', 'inside'] as const) {
      d.rec(false);
      // wait out of reach until the door has shut again, but near enough (95 m) to keep the sun's shadows on the building
      const [wx, wy, wz] = door.kind === 'slide' ? at(45, 0, door.baseY) : [0, 0, 60]; // 45 m out from the bays is the canal
      await d.placeCar(wx, wy, wz, 0);
      await d.wait(14);
      const [x, y, z] = at(back, 0, door.baseY);
      await d.freeCam(view === 'chase' ? null : view === 'front'
        ? [...at(door.width * 0.6 + 6, side * door.width * 0.5, 2.6), ...at(0, 0, 2)]
        : [...at(-door.width * 0.4 - 6, door.width * -0.4 * side, 2.6), ...at(0, 0, 2)]);
      await d.placeCar(x, y, z, Math.atan2(-door.nx, -door.nz));
      await d.caption(`${label} (${view})`);
      await d.hud(view === 'chase');
      await d.wait(0.5);
      d.rec(true);
      await d.wait(0.5);
      if (press) {
        await d.run({ cmd: 'press', button: 'interact' });
        await d.wait(0.9);
        await d.still(`${id}_${view}_opening`);
        await d.wait(door.kind === 'slide' ? 1.8 : 0.5);
      }
      for (let t = 0; t < 4; t += d.slice) { // roll in at walking-the-car pace and stop inside
        const { obs } = await d.run({ cmd: 'observe' });
        const out = (obs!.player.pos.x - door.x) * door.nx + (obs!.player.pos.z - door.z) * door.nz;
        const speed = (obs!.vehicle?.speedKmh ?? 0) / 3.6;
        await d.run({ cmd: 'hold', input: { throttle: out < stop ? (speed > 0.5 ? -1 : 0) : speed < 8 ? 0.6 : 0 }, seconds: d.slice });
        await d.frame();
      }
      await d.still(`${id}_${view}_in`);
      await d.wait(view === 'chase' ? 1 : 4);
      await d.still(`${id}_${view}_end`);
    }
  }
  await d.freeCam(null);
  await d.hud(true);
  return [];
}

/** Push-through doors (#280): walk in off the street and back out again, seen from behind, outside and inside */
async function shopdoors(d: Driver): Promise<string[]> {
  const defs = buildSwingDoors(HARBOR_CITY);
  if ((await d.run({ cmd: 'observe' })).obs!.vehicle) await d.run({ cmd: 'press', button: 'enter_exit' });
  await d.wait(1);
  for (const [id, label] of [['exchange_diner_door_south', 'Sunrise Diner'], ['bldg_police_hq_door_east', 'Metro Police HQ'], ['bldg_harbor_prison_door_south', 'Harbor Prison']]) {
    const door = defs.find((def) => def.id === id)!;
    const at = (out: number, along: number, y: number) => [door.x + door.nx * out - door.nz * along, y, door.z + door.nz * out + door.nx * along];
    for (const view of ['walking', 'outside', 'inside'] as const) {
      for (const from of [1, -1]) { // in, then out
        const [x, , z] = at(4.5 * from, 0, 0);
        d.rec(false);
        await d.run({ cmd: 'cheat', teleport: { x, z, yaw: Math.atan2(-door.nx * from, -door.nz * from) } });
        await d.freeCam(view === 'walking' ? null : view === 'outside' ? [...at(5.5, 2, 2), ...at(0, 0, 1.3)] : [...at(-5, 2.6, 2), ...at(0, 0, 1.3)]);
        await d.caption(`${label}: ${from > 0 ? 'going in' : 'coming out'} (${view})`);
        await d.hud(view === 'walking');
        await d.wait(1);
        d.rec(true);
        await d.hold({ throttle: 1 }, from > 0 ? 1.7 : 2.8); // on out into the street, taking the camera clear of the doors
        await d.wait(1.6);
      }
    }
  }
  await d.freeCam(null);
  await d.hud(true);
  return [];
}

/** Cars meeting people (#336): knocked down and up again, killed, and nudged aside, each from three views. Long: record one part at a time with civilians-down, -killed or -nudged. */
async function civilians(d: Driver, only?: number): Promise<string[]> {
  const log: string[] = [];
  const road = HARBOR_CITY.roads.find((r) => r.id === 'road_central_blvd_n')!;
  const x = road.x + 4, hitZ = road.z + 18; // past the gantry, beside a street lamp so the night takes can be judged
  await d.hud(false);
  for (const [label, pace, after] of [['Knocked down at 12 m/s', 12, 9], ['Hit at 20 m/s', 20, 4.5], ['Nudged at 2 m/s', 2, 3]] as const) {
    if (only && pace !== only) continue;
    const slide = (pace * pace) / 20; // about how far they end up
    const runUp = Math.max(3, pace * 1.2); // short, so no other car gets in the way
    for (const view of ['chase', 'side', 'low'] as const) {
      d.rec(false);
      await d.run({ cmd: 'cheat', heat: 0 });
      await d.freeCam(view === 'chase' ? null : view === 'side' ? [x - 5 - pace * 0.4, 1.6, hitZ + slide * 0.5, x, 0.7, hitZ + slide * 0.5] : [x - 3.2, 0.45, hitZ + slide * 1.2 + 3, x, 0.6, hitZ + slide * 0.4]);
      await d.placeCar(x, 0, hitZ - runUp - 3, 0);
      await d.wait(0.5);
      await d.run({ cmd: 'cheat', placeCivilian: { x: x + 0.3, z: hitZ } });
      await d.caption(`${label} (${view})`);
      let met = -1;
      for (let t = 0; met < 0 ? t < 14 : t < met + after; t += d.slice) {
        const { obs } = await d.run({ cmd: 'observe' });
        const speed = (obs!.vehicle?.speedKmh ?? 0) / 3.6, left = hitZ - obs!.player.pos.z;
        if (left < pace * 1.2 + 4 || pace < 5) d.rec(true); // the long steps in between are too coarse to hold a crawl
        if (met < 0 && left < 2.6) {
          if (Math.abs(speed - pace) > 1.5) throw new Error(`${label} ${view}: hit at ${speed.toFixed(1)} m/s`);
          met = t;
          log.push(`${label} ${view}: ${speed.toFixed(1)} m/s at the hit`);
        }
        await d.run({ cmd: 'hold', input: met >= 0 ? { throttle: speed > 0.4 ? -1 : 0 } : { throttle: speed < pace ? 1 : 0 }, seconds: d.slice });
        await d.frame();
        if (met >= 0 && Math.abs(t - met - 0.35) < d.slice / 2) await d.still(`${pace}_${view}_hit`);
      }
      await d.still(`${pace}_${view}_after`);
    }
  }
  await d.freeCam(null);
  await d.hud(true);
  return log;
}

/** A car hitting you on foot (#719): thrown limp, then back up. View: chase, side, low, close (beside the body all the way) or overview (the same spot for both speeds). */
async function knockdown(d: Driver, view: 'chase' | 'side' | 'low' | 'close' | 'overview'): Promise<string[]> {
  const log: string[] = [];
  const road = HARBOR_CITY.roads.find((r) => r.id === 'road_central_blvd_n')!;
  const x = road.x + 4, hitZ = road.z + 18; // as civilians(), beside a street lamp
  await d.hud(false);
  for (const [label, pace] of [['Knocked down at 12 m/s', 12], ['Knocked out at 22 m/s', 22]] as const) {
    d.rec(false);
    await d.run({ cmd: 'cheat', heat: 0 });
    const slide = (pace * pace) / 20;
    const beside = (at: { x: number; z: number }) => [at.x - 4, 1.1, at.z + 1, at.x, 0.5, at.z];
    await d.freeCam(view === 'chase' ? null : view === 'close' ? beside({ x, z: hitZ }) : view === 'overview' ? [x - 15, 11, hitZ + 12, x, 0, hitZ + 12]
      : view === 'side' ? [x - 6 - pace * 0.4, 1.6, hitZ + slide * 0.5, x, 0.7, hitZ + slide * 0.5] : [x - 3.2, 0.45, hitZ + slide * 1.2 + 3, x, 0.6, hitZ + slide * 0.4]);
    await d.run({ cmd: 'cheat', teleport: { x, z: hitZ, yaw: 0 } });
    await d.wait(0.5);
    const rolled = await d.run({ cmd: 'cheat', rollCar: pace });
    log.push(`${label} ${view}: ${JSON.stringify(rolled.result)} at ${JSON.stringify(rolled.obs?.player.pos)}`);
    if (view !== 'close' && view !== 'overview') await d.caption(`${label} (${view})`); // those go to a blind reviewer
    d.rec(true);
    let hit = -1;
    for (let t = 0; t < 14; t += d.slice) {
      await d.wait(d.slice);
      const { obs } = await d.run({ cmd: 'observe' });
      if (hit < 0 && obs!.player.health < 100) hit = t;
      const since = t - hit;
      if (view === 'close') await d.freeCam(beside(obs!.player.pos));
      if (view === 'close' && hit >= 0 && since < 1.4) await d.still(`${pace}_${view}_${since.toFixed(2)}s`);
      else if (hit >= 0 && [0.15, 0.45, 0.9, 1.5, 2.4, 3.3, 4.5, 5.7].some((m) => Math.abs(since - m) < d.slice / 2)) await d.still(`${pace}_${view}_${since.toFixed(1)}s`);
      if (hit >= 0 && obs!.player.health > 0 && t > hit + 1 && !obs!.player.knockedDown) {
        await d.wait(1.2);
        break;
      }
    }
    log.push(`${label} ${view}: hit at ${hit.toFixed(2)} s`);
    await d.still(`${pace}_${view}_up`);
  }
  await d.freeCam(null);
  await d.hud(true);
  return log;
}

/** Fishing (#556): each fish from bite to photo, answering every move the way a careful player would. View: behind, side or low. */
async function fishing(d: Driver, view: 'behind' | 'side' | 'low', catches: string[]): Promise<string[]> {
  const log: string[] = [];
  const obs = async () => (await d.run({ cmd: 'observe' })).obs!;
  if ((await obs()).vehicle) await d.run({ cmd: 'press', button: 'enter_exit' });
  const spot = fishingSpots(HARBOR_CITY)[0];
  await d.run({ cmd: 'cheat', teleport: { x: spot.x, z: spot.z, y: spot.y, yaw: 0 }, giveTool: 'rod' });
  await d.run({ cmd: 'press', button: 'slot_2' });
  const y = spot.y + 1.5;
  if (view !== 'behind') await d.freeCam(view === 'side' ? [spot.x - 7, y + 0.6, spot.z + 3, spot.x, y - 0.4, spot.z + 3] : [spot.x - 1.6, y - 1.1, spot.z - 2.6, spot.x + 0.2, y, spot.z + 3]);
  await d.wait(0.6);
  for (const fish of catches) {
    await d.caption(`Fishing: ${fish.split(':')[0]}`);
    d.rec(true);
    await d.hold({ interact: true }, 0.55);
    await d.still(`${view}_charge`);
    await d.wait(0.35);
    await d.still(`${view}_cast`);
    await d.run({ cmd: 'cheat', fish });
    await d.wait(1);
    await d.still(`${view}_float`);
    d.rec(false);
    let f = (await obs()).player.fishing;
    while (f?.phase === 'wait' && !f.biting) { await d.wait(1 / 60); f = (await obs()).player.fishing; }
    d.rec(true);
    await d.wait(0.25);
    await d.still(`${view}_take`);
    await d.run({ cmd: 'press', button: 'interact' });
    const seen = new Set<string>();
    let sec = 0, told = 0, walked = 0;
    for (; sec < 90; sec += d.slice) {
      f = (await obs()).player.fishing;
      if (f?.phase !== 'fight') break;
      const m = f.move ?? null;
      told = m ? told + d.slice : 0;
      if (m && told > 0.9 && !seen.has(m)) { seen.add(m); await d.still(`${view}_${m}`); }
      if (!m && f.tension! > 0.4 && !seen.has('reel')) { seen.add('reel'); await d.still(`${view}_reel`); }
      const answer = told > 0.35;
      const want = m === 'run' ? 0.35 : m === 'dive' ? 0.7 : 0.6;
      const strafe = answer && m === 'wrap' ? f.side! : 0;
      walked += Math.abs(strafe);
      await d.run({ cmd: 'hold', seconds: d.slice, input: {
        interact: !(answer && (m === 'run' || m === 'headShake')) && f.tension! < 0.9,
        throttle: Math.abs(want - f.drag!) > 0.06 ? Math.sign(want - f.drag!) : 0, strafe,
        turnDeg: answer && m === 'turn' ? -f.side! * 60 * d.slice : 0,
      } });
      await d.frame();
    }
    await d.wait(0.9);
    await d.still(`${view}_${fish.split(':')[0]}_end`);
    log.push(`${fish}: ${f?.phase ?? 'lost'} after ${sec.toFixed(1)} s, saw ${[...seen].join(', ')}`);
    await d.wait(1.2);
    await d.run({ cmd: 'press', button: 'interact' });
    await d.wait(0.3);
  }
  await d.freeCam(null);
  return log;
}

/** Police and gang drivers step out on foot (#461): a cop arrest at Heat 1, a cop shootout at Heat 3, a gang ambush. */
async function crews(d: Driver): Promise<string[]> {
  const log: string[] = [];
  // Standing on the first police dispatch point; the summoned car parks 10 m ahead. Filmed side-on from the kerb
  const sp = HARBOR_CITY.spawns.find((s) => s.id === 'spawn_police_1')!;
  const yaw = sp.yaw ?? 0;
  const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx;
  const you = { x: sp.x, z: sp.z };
  const mid = { x: you.x + fx * 5, z: you.z + fz * 5 };
  await d.hud(false);
  const takes = [
    ['Heat 1: the cop gets out and arrests you', { summon: 'police', heat: 1 }, 6],
    ['Heat 3: the cop gets out and shoots', { summon: 'police', heat: 3 }, 4],
    ['A hostile gang jumps out and shoots', { summon: 'gang', heat: 0 }, 4],
  ] as const;
  for (const [label, cheat, sec] of takes) {
    d.rec(false);
    await d.run({ cmd: 'reset' });
    await d.run({ cmd: 'press', button: 'enter_exit' });
    await d.run({ cmd: 'wait', seconds: 0.5 });
    await d.run({ cmd: 'cheat', teleport: { x: you.x, z: you.z, y: sp.baseY, yaw: yaw + Math.PI }, dirty: 0 });
    await d.run({ cmd: 'wait', seconds: 0.3 });
    await d.freeCam([mid.x + rx * 7.5 - fx * 1.5, sp.baseY + 1.9, mid.z + rz * 7.5 - fz * 1.5, mid.x, sp.baseY + 1, mid.z]);
    await d.caption(label);
    d.rec(true);
    await d.wait(0.4);
    await d.run({ cmd: 'cheat', summon: cheat.summon, heat: cheat.heat });
    await d.wait(sec);
    await d.still(label.slice(0, 12).replace(/\W+/g, '_'));
    const { obs } = await d.run({ cmd: 'observe' });
    log.push(`${label}: heat ${obs!.heat}`);
  }
  await d.freeCam(null);
  await d.hud(true);
  return log;
}

/** Masking up (#545). Long: record one view at a time with maskup-street, -front, -first, -switch or -home. */
async function maskup(d: Driver, only?: string): Promise<string[]> {
  const STILLS = [1, 2.2, 2.4, 2.55, 2.7, 2.8, 2.9, 3, 3.1, 3.2];
  const pull = async (name: string, throttle = 0, during?: (t: number) => Promise<void>) => {
    d.rec(true);
    await d.wait(0.5);
    let shot = 0;
    for (let t = 0; t < 3.24; t += d.slice) {
      await d.run({ cmd: 'hold', input: { mask: t < 2.1, throttle }, seconds: d.slice });
      await d.frame();
      await during?.(t);
      if (t >= STILLS[shot]) await d.still(`${name}_${STILLS[shot++]}`);
    }
    await d.wait(1);
    await d.still(`${name}_done`);
    d.rec(false);
  };
  if ((await d.run({ cmd: 'observe' })).obs!.vehicle) await d.run({ cmd: 'press', button: 'enter_exit' });
  await d.wait(1);
  const home = (await d.run({ cmd: 'observe' })).obs!.player.pos; // a new game starts in the hideout
  const road = HARBOR_CITY.roads.find((r) => r.id === 'road_central_blvd_n')!;
  const start = { x: road.x + 9, z: road.z + 18 };
  for (const view of ['street', 'front', 'first', 'switch', 'home']) {
    if (only && view !== only) continue;
    await d.freeCam(null);
    await d.run({ cmd: 'cheat', teleport: { x: home.x, z: home.z, yaw: Math.PI } });
    if ((await d.run({ cmd: 'observe' })).obs!.player.masked) await d.run({ cmd: 'press', button: 'toggle_mask' });
    await d.caption(view === 'home' ? 'Mask on, then off, at the hideout' : `Masking up (${view})`);
    if (view === 'home') {
      await d.wait(0.5);
      await pull('home_on');
      await pull('home_off');
      continue;
    }
    await d.run({ cmd: 'cheat', teleport: { x: start.x, z: start.z, yaw: 0 } });
    if (view === 'front') await d.freeCam([start.x + 1.1, 1.75, start.z + 2.6, start.x, 1.35, start.z]);
    if (view === 'first') await d.key('KeyC');
    await d.wait(1);
    let switched = 0;
    await pull(view, view === 'street' ? 0.5 : 0, view !== 'switch' ? undefined : async (t) => {
      if (switched === 0 && t > 2.5) { switched = 1; await d.key('KeyC'); }
      if (switched === 1 && t > 2.95) { switched = 2; await d.key('KeyC'); }
    });
    if (view === 'first') await d.key('KeyC');
    await d.freeCam(null);
  }
  return [];
}

/** The first-person gun (#650): each gun drawn, carried, walked, aimed, fired and reloaded, then indoors against a wall */
async function fpsgun(d: Driver, only?: string): Promise<string[]> {
  if ((await d.run({ cmd: 'observe' })).obs!.vehicle) await d.run({ cmd: 'press', button: 'enter_exit' });
  await d.wait(1);
  // the public airstrip: open ground in the Outskirts, where the police make no arrests to take the guns away
  const strip = HARBOR_CITY.roads.find((r) => r.id === 'public_airstrip')!;
  const start = { x: strip.x + 14, z: strip.z - 30 };
  await d.run({ cmd: 'cheat', teleport: { x: start.x, z: start.z, yaw: 0 }, dirty: 50_000 });
  for (let t = 0; t < 2.6; t += d.slice) await d.run({ cmd: 'hold', input: { mask: true }, seconds: d.slice });
  await d.wait(0.5);
  await d.key('KeyC');
  d.rec(true);
  // the machine gun is filmed only on its own (fpsgun-machine_gun), to keep the full loop short
  const guns = ['sidearm', 'smg', 'shotgun', 'bolt_rifle', 'machine_gun'] as const;
  for (const [i, gun] of guns.entries()) {
    if (gun === 'machine_gun' && only !== gun) continue;
    if (only && only !== gun && only !== 'indoors') continue;
    if (only === 'indoors' && gun !== 'sidearm') continue;
    if (i > 0 && !only) await d.run({ cmd: 'press', button: 'drop' }); // one gun at a time, in the first slot
    await d.run({ cmd: 'cheat', giveItem: gun });
    // the gun just given is the one to hold: the first slot, or the next one when a single gun is recorded
    const hands = ((await d.run({ cmd: 'observe' })).obs!.player as unknown as { hands: string[] }).hands;
    const slot = Math.max(0, hands.filter((h) => !h.endsWith('empty')).length - 1);
    await d.run({ cmd: 'press', button: (['slot_1', 'slot_2', 'slot_3'] as const)[slot] });
    if (only === 'indoors') break;
    await d.run({ cmd: 'cheat', heat: 0 }); // shots in town draw the police, who would take the guns
    await d.caption(`${gun}: drawn`);
    await d.wait(0.1);
    await d.still(`${gun}_drawing`);
    await d.wait(0.8);
    await d.still(`${gun}_idle`);
    await d.caption(`${gun}: walk, sprint, look round`);
    await d.hold({ throttle: 1 }, 1.2);
    await d.still(`${gun}_walk`);
    await d.hold({ throttle: 1, sprint: true }, 1.2);
    await d.still(`${gun}_sprint`);
    await d.hold({ turnDeg: 6 }, 0.5);
    await d.still(`${gun}_turning`);
    await d.wait(0.6);
    await d.caption(`${gun}: aim down the sights and fire`);
    await d.hold({ aim: true }, 0.6);
    await d.still(`${gun}_aim`);
    for (let n = 0; n < 3; n++) {
      await d.run({ cmd: 'hold', input: { aim: true, click: true }, seconds: 1 / 60 });
      await d.frame();
      await d.still(`${gun}_shot${n + 1}`);
      await d.hold({ aim: true }, gun === 'bolt_rifle' ? 1.4 : gun === 'shotgun' ? 1 : 0.35);
    }
    await d.run({ cmd: 'cheat', heat: 0 });
    await d.caption(`${gun}: hip fire, then reload`);
    await d.run({ cmd: 'press', button: 'fire' });
    await d.frame();
    await d.still(`${gun}_hipshot`);
    await d.wait(0.5);
    await d.run({ cmd: 'press', button: 'recover' });
    for (const at of [0.25, 0.45, 0.65, 0.9]) {
      await d.wait(at * 0.6);
      await d.still(`${gun}_reload`);
    }
    await d.run({ cmd: 'cheat', heat: 0 });
    await d.wait(2.5);
  }
  if (!only || only === 'indoors') {
    // the laundromat's back office: a small room, walked into each wall with the gun out
    await d.caption('Indoors, face to the wall');
    const counter = HARBOR_CITY.sites.find((st) => st.id === 'bldg_front_laundromat')!.nodes.counter;
    const office = { x: counter.x + 1.4, z: counter.z + 1.8 };
    await d.run({ cmd: 'cheat', teleport: { ...office, yaw: Math.PI }, heat: 0 });
    await d.wait(1.5);
    await d.still('indoors');
    for (const yaw of [0, Math.PI / 2, -Math.PI / 2]) {
      await d.run({ cmd: 'cheat', teleport: { ...office, yaw }, heat: 0 });
      await d.hold({ throttle: 1 }, 1.5);
      await d.still('indoors_wall');
      await d.hold({ aim: true }, 0.5);
      await d.still('indoors_wall_aim');
    }
  }
  d.rec(false);
  return [];
}

async function nightCheckpoint(d: Driver): Promise<string[]> {
  const log: string[] = [];
  const bridge = HARBOR_CITY.bridges.find((b) => b.id === 'bridge_exit_central') ?? HARBOR_CITY.bridges[0]!;
  const approachZ = bridge.z - bridge.widthZ * 0.5 - 16;
  const stopZ = bridge.z - bridge.widthZ * 0.5 - 5;

  await d.run({ cmd: 'reset', seed: 42 });
  await d.hud(true);
  await d.freeCam(null);
  await d.caption('Night checkpoint: approaching exit gantry under Heat 2');
  await d.run({ cmd: 'cheat', teleport: { x: bridge.x, z: approachZ, y: bridge.groundY, yaw: 0 }, heat: 2 });
  await d.wait(0.6);
  await d.still('approach_gantry');
  const s1 = (await d.run({ cmd: 'observe' })).obs!;
  log.push(`approach_gantry: heat=${s1.heat} dist=${Math.round(Math.hypot(s1.player.pos.x - bridge.x, s1.player.pos.z - bridge.z))}m`);

  await d.caption('Night checkpoint: stopped at gantry with police cruiser');
  await d.run({ cmd: 'cheat', teleport: { x: bridge.x, z: stopZ, y: bridge.groundY, yaw: 0 }, heat: 2 });
  await d.run({ cmd: 'cheat', summon: 'police' });
  await d.wait(1.0);
  await d.still('checkpoint_stop');
  const s2 = (await d.run({ cmd: 'observe' })).obs!;
  log.push(`checkpoint_stop: heat=${s2.heat} vehicles=${s2.nearby.vehicles.length}`);

  await d.caption('Night checkpoint: stepping out as officer dismounts');
  await d.run({ cmd: 'press', button: 'enter_exit' });
  await d.wait(2.2);
  await d.still('police_dismount');
  const s3 = (await d.run({ cmd: 'observe' })).obs!;
  log.push(`police_dismount: mode=${s3.player.mode} agents=${s3.nearby.agents.length}`);

  await d.caption('Night checkpoint: elevated overview of bridge and skyline');
  await d.freeCam([bridge.x + 26, bridge.topY + 14, bridge.z - bridge.widthZ * 0.5 - 24, bridge.x, bridge.topY + 1.5, bridge.z]);
  await d.wait(0.6);
  await d.still('night_city_overview');
  await d.freeCam(null);
  log.push('night_city_overview: captured');
  return log;
}

/** Locked Smuggled Crates (#15): the Cracker opens a Dockside Crate, then a Vault Crate (staged rolls), in the tunnels */
async function crates(d: Driver): Promise<string[]> {
  if ((await d.run({ cmd: 'observe' })).obs!.vehicle) await d.run({ cmd: 'press', button: 'enter_exit' });
  const log: string[] = [];
  for (const [crate, seed, label] of [['crate_dockside', 4, 'Dockside Crate'], ['crate_vault', 43, 'Black-Market Vault Crate']] as const) {
    d.rec(false);
    await d.run({ cmd: 'cheat', station: 'cracker', crateSeed: seed, clean: 5000 });
    await d.run({ cmd: 'cheat', giveItem: crate });
    await d.caption(`The Cracker opens a ${label} for $1,000`);
    await d.wait(0.5);
    d.rec(true);
    await d.wait(1);
    await d.still(`cracker_${crate}`);
    await d.run({ cmd: 'press', button: 'interact' });
    await d.wait(5.8);
    await d.still(`prize_${crate}`);
    await d.wait(2.4); // the rest of the reel
    log.push((await d.run({ cmd: 'observe' })).obs!.events.at(-1) ?? '');
  }
  return log;
}

/**
 * The police heat ladder (#47), one take per Heat level: Heat 1 a cop walks up to detain you; Heat 2 a blockade
 * goes up across the boulevard ahead; Heat 3 a spike strip; Heat 4 the helicopter flies in and holds you in its
 * searchlight; Heat 5 citywide lockdown with the helicopter overhead. Only harness commands, so the same loop
 * records a "before" on a branch without the ladder. Run it with --hour=13 and --hour=22.
 */
async function heat(d: Driver): Promise<string[]> {
  const log: string[] = [];
  const road = HARBOR_CITY.roads.find((r) => r.id === 'road_central_blvd_n')!;
  const lane = road.x + road.width / 4;
  const south = road.z - road.depth / 2 + 8;
  const sp = HARBOR_CITY.spawns.find((s) => s.id === 'spawn_police_1')!;
  const yaw = sp.yaw ?? 0;
  const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx;
  const drive = async (sec: number) => {
    for (let t = 0; t < sec; t += d.slice) {
      await d.run({ cmd: 'hold', input: { throttle: 1 }, seconds: d.slice });
      await d.frame();
    }
  };
  const fresh = async () => {
    d.rec(false);
    await d.run({ cmd: 'reset' });
    await d.run({ cmd: 'wait', seconds: 0.5 });
  };
  await d.hud(false);

  // Heat 1: on foot by the precinct's dispatch point, a cruiser parks ahead and the cop walks up to detain you
  await fresh();
  await d.run({ cmd: 'press', button: 'enter_exit' });
  await d.run({ cmd: 'cheat', teleport: { x: sp.x, z: sp.z, y: sp.baseY, yaw: yaw + Math.PI }, dirty: 0 });
  const mid = { x: sp.x + fx * 5, z: sp.z + fz * 5 };
  await d.freeCam([mid.x + rx * 7.5 - fx * 1.5, sp.baseY + 1.9, mid.z + rz * 7.5 - fz * 1.5, mid.x, sp.baseY + 1, mid.z]);
  await d.caption('Heat 1: officers detain you');
  d.rec(true);
  try {
    await d.run({ cmd: 'cheat', summon: 'police', heat: 1 });
  } catch {
    await d.run({ cmd: 'cheat', heat: 1 });
  }
  await d.wait(5);
  await d.still('heat1_detain');
  log.push(`Heat 1: ${(await d.run({ cmd: 'observe' })).obs!.heat}`);

  // Heat 2 and 3: driving up the boulevard, a blockade (2) or a spike strip (3) goes down ahead
  // (the blockade goes up about 80 m ahead, the spike strip about 55 m)
  for (const [level, label, cam] of [
    [2, 'Heat 2: a blockade goes up ahead', [lane + 7, 5, south + 48, lane, 0.5, south + 82]],
    [3, 'Heat 3: a spike strip ahead', [lane - 5, 3.5, south + 38, lane, 0, south + 58]],
  ] as const) {
    await fresh();
    await d.run({ cmd: 'cheat', teleport: { x: lane, z: south, y: 0, yaw: 0 } });
    await d.run({ cmd: 'cheat', heat: level });
    await d.freeCam([...cam]);
    await d.caption(label);
    d.rec(true);
    await drive(3.6);
    await d.still(`heat${level}_road_a`);
    await drive(5);
    await d.still(`heat${level}_road_b`);
    log.push(`${label}: heat ${(await d.run({ cmd: 'observe' })).obs!.heat}`);
  }

  // Heat 4 and 5: on the scrapyard garage roof, out of the cruisers' reach; the helicopter comes from the precinct
  const roof = HARBOR_CITY.sites.find((s) => s.id === 'garage_rooftop')!.nodes.stash;
  for (const [level, label] of [[4, 'Heat 4: bridges lock, the helicopter tracks you'], [5, 'Heat 5: citywide lockdown']] as const) {
    await fresh();
    await d.run({ cmd: 'press', button: 'enter_exit' });
    await d.run({ cmd: 'cheat', teleport: { x: roof.x, z: roof.z, y: roof.baseY, yaw: 0 } });
    await d.run({ cmd: 'cheat', heat: level });
    // it lifts off the precinct roof and flies over (fast-forwarded with --clip)
    await d.run({ cmd: 'wait', seconds: 13 });
    await d.freeCam([roof.x - 44, roof.baseY + 4, roof.z - 44, roof.x, roof.baseY + 27, roof.z]);
    await d.caption(label);
    d.rec(true);
    await d.wait(6);
    await d.still(`heat${level}_sky`);
    log.push(`${label}: heat ${(await d.run({ cmd: 'observe' })).obs!.heat}`);
  }
  await d.freeCam(null);
  await d.hud(true);
  return log;
}

/**
 * Critically injured (#47): run over by a car with nobody to help; a friend lying there; and an officer walking over
 * with the cuffs. The first two run on a build without the state as well, for a "before". Run it with --hour=13 and --hour=22.
 */
async function critical(d: Driver): Promise<string[]> {
  const log: string[] = [];
  const road = HARBOR_CITY.roads.find((r) => r.id === 'road_central_blvd_n')!;
  const x = road.x + 4, z = road.z + 18;
  const player = async () => (await d.run({ cmd: 'observe' })).obs!.player;
  const beside = (p: { x: number; z: number }, off: number, y: number) => [p.x - off, y, p.z + off * 0.4, p.x, 0.5, p.z];

  await d.run({ cmd: 'cheat', teleport: { x, z, yaw: 0 }, rollCar: 22 });
  d.rec(true);
  let hit = -1;
  for (let t = 0; t < 12; t += d.slice) {
    await d.wait(d.slice);
    if (hit < 0 && (await player()).health < 100) hit = t;
    if (hit >= 0 && Math.abs(t - hit - 3) < d.slice / 2) await d.still('runover_3s');
    if (hit >= 0 && t - hit > 4) break;
  }
  log.push(`hit at ${hit.toFixed(2)} s`);

  d.rec(false);
  await d.run({ cmd: 'reset' });
  await d.run({ cmd: 'wait', seconds: 0.5 });
  await d.run({ cmd: 'press', button: 'enter_exit' });
  await d.run({ cmd: 'wait', seconds: 0.5 });
  await d.run({ cmd: 'cheat', teleport: { x: x + 9, z, yaw: 0 }, downedFriend: 'Sam' }); // on the pavement
  await d.run({ cmd: 'cheat', teleport: { x: x + 9, z, yaw: 0.8 } }); // so you don't stand in front of them
  d.rec(true);
  await d.wait(1);
  await d.still('friend');
  if ((await player()).critical === undefined) return log; // a build without it

  d.rec(false);
  await d.run({ cmd: 'reset' });
  await d.run({ cmd: 'wait', seconds: 0.5 });
  await d.run({ cmd: 'press', button: 'enter_exit' });
  await d.run({ cmd: 'wait', seconds: 0.5 });
  await d.run({ cmd: 'cheat', teleport: { x: x + 10, z: z + 14, yaw: 0 }, summon: 'police', heat: 3 }); // off the road: traffic shoves an officer aside
  await d.run({ cmd: 'cheat', injured: 'police' });
  d.rec(true);
  await d.wait(1.5);
  await d.still('police_coming');
  for (let t = 0; t < 20 && !(await player()).critical?.cuffs; t += d.slice) await d.wait(d.slice);
  const at = (await player()).pos;
  await d.wait(1.5);
  await d.still('cuffing_hud');
  await d.hud(false);
  for (const [view, off, y] of [['side', 3.2, 1.3], ['far', -3.2, 1.3], ['low', 2.6, 0.4], ['above', 4.5, 4.5]] as const) {
    await d.freeCam(beside(at, off, y));
    await d.wait(0.05);
    await d.still(`cuffing_${view}`);
  }
  log.push(`cuffs ${JSON.stringify((await player()).critical)}`);
  await d.freeCam(null);
  await d.hud(true);
  await d.wait(5);
  await d.still('after_cuffs');
  return log;
}

/**
 * A Front Raid at the laundromat (#517): the cruiser pulls up, two officers walk in through the door, one works on the
 * safe in the back office, and when the clock runs out they take the cash and leave. Ends on the register showing it.
 */
async function raid(d: Driver): Promise<string[]> {
  const log: string[] = [];
  const site = HARBOR_CITY.sites.find((s) => s.id === 'bldg_front_laundromat')!;
  const { raid_curb: curb, front_entry: door, raid_safe: safe, back_office: office } = site.nodes;
  const obs = async () => (await d.run({ cmd: 'observe' })).obs!;
  const forecourt = [curb.x + 10, 5, curb.z - 12, (curb.x + door.x) / 2, 1.2, (curb.z + door.z) / 2];
  const inside = [office.x, 2.5, office.z + 1.5, safe.x, 0.9, safe.z - 0.6];
  if ((await obs()).vehicle) await d.run({ cmd: 'press', button: 'enter_exit' });
  // the player waits round the corner, out of the shot, so the police drive up to an empty forecourt
  await d.run({ cmd: 'cheat', teleport: { x: curb.x + 16, z: curb.z - 18, yaw: Math.PI } });
  await d.freeCam(forecourt);
  await d.wait(1);
  await d.caption('Front Raid: police drive up to the laundromat');
  await d.run({ cmd: 'cheat', frontRaid: { front: 'front_laundromat', safe: 5000 } });
  let arrived = -1;
  let atDoor = -1;
  const near = (o: { x: number; z: number }, p: { x: number; z: number }, m: number) => Math.hypot(o.x - p.x, o.z - p.z) < m;
  for (let t = 0; t < 70; t += d.slice) {
    await d.wait(d.slice);
    const o = await obs();
    if (arrived < 0 && o.raid?.stage !== 'coming') {
      arrived = t;
      log.push(`cruiser parked after ${t.toFixed(1)} s`);
      await d.still('parked');
    }
    // the first officer stepping through the open door, then both inside
    if (arrived >= 0 && atDoor < 0 && o.raidTeam?.officers.some((a) => !a.inCar && near(a, door, 1.2))) {
      atDoor = t;
      await d.still('walking_in');
    }
    if (atDoor >= 0 && Math.abs(t - atDoor - 1.5) < d.slice / 2) await d.still('walking_in');
    if (atDoor >= 0 && t > atDoor + 5) break;
  }
  await d.freeCam(inside);
  await d.caption('An officer works on the safe in the back office');
  for (let t = 0; t < 14; t += d.slice) {
    await d.wait(d.slice);
    if ((await obs()).raid?.working && t > 3) break;
  }
  await d.wait(4);
  await d.still('at_safe');
  const left = (await obs()).raid?.secondsLeft ?? 0;
  log.push(`officer at the safe, ${left} s left`);
  await d.run({ cmd: 'wait', seconds: Math.max(0, left - 4) }); // skip ahead, unrecorded, to the last seconds
  await d.caption('Nobody stopped them: the safe is seized');
  // the still once both officers have walked out of the office, so the emptied desk and safe are in plain view
  let over = -1;
  for (let t = 0; t < 20; t += d.slice) {
    await d.wait(d.slice);
    const o = await obs();
    if (over < 0 && !o.raid) over = t;
    const gone = (o.raidTeam?.officers ?? []).every((a) => a.inCar || !near(a, safe, 9));
    if (over >= 0 && (gone || t > over + 8)) {
      await d.still('seized');
      break;
    }
  }
  await d.freeCam(forecourt);
  await d.caption('The officers walk out and drive off');
  // closing in on the cruiser, the camera moves round to its front quarter on the street side, with the lit shop
  // windows and the headlights on them; the still is both officers at its doors, about to get in
  let shot = false, close = false;
  for (let t = 0; t < 30; t += d.slice) {
    await d.wait(d.slice);
    const team = (await obs()).raidTeam;
    const car = team?.car;
    const walking = team?.officers.filter((a) => !a.inCar) ?? [];
    if (!close && car && walking.some((a) => near(a, car, 6))) {
      close = true;
      await d.freeCam([car.x + 3.5, 3.4, car.z + 7, car.x - 0.4, 0.9, car.z - 0.3]);
    }
    const boarding = walking.length === 2 && walking.every((a) => near(a, car!, 2.2)) && walking.some((a) => near(a, car!, 1.8));
    if (!shot && car && Math.abs(car.speed) < 0.5 && (boarding || (walking.length === 1 && near(walking[0], car, 1.8)))) {
      shot = true;
      await d.still('leaving');
    }
    if (!car || (shot && Math.abs(car.speed) > 3 && t > 6)) break;
  }
  if (!shot) await d.still('leaving');
  await d.wait(2);
  await d.freeCam(null);
  const front = HARBOR_CITY.frontBusinesses.find((f) => f.id === 'front_laundromat')!;
  await d.run({ cmd: 'cheat', teleport: { x: front.x + 1.2, z: front.z, yaw: -Math.PI / 2 } });
  await d.caption('The register shows what was taken');
  await d.wait(1);
  await d.run({ cmd: 'press', button: 'interact' });
  await d.wait(3);
  await d.still('register');
  log.push((await obs()).events.filter((e) => /RAID|POLICE|OFFICER/.test(e)).join(' / '));
  return log;
}

/**
 * Camera framing (#30), each beat staged the same way on any build so before/after captures match. pole: a
 * street lamp on the lens-to-player line, standing and walking past it; wall: walking along a building face;
 * pickup: walking up to a freight pallet and lifting it; trunk: loading it into the van's open doors; drive: the
 * van from rest to speed down the longest straight road. Every spot comes from map data.
 */
async function camera(d: Driver): Promise<string[]> {
  const log: string[] = [];
  const press = (button: 'interact' | 'enter_exit') => d.run({ cmd: 'press', button });
  const obs = async () => (await d.run({ cmd: 'observe' })).obs!;
  const tp = (x: number, z: number, yaw: number) => d.run({ cmd: 'cheat', teleport: { x, z, yaw } });
  const city = HARBOR_CITY;
  const road = city.roads.filter((r) => r.orientation === 'ns' && !r.surface && !r.shape).sort((a, b) => b.depth - a.depth)[0];
  const kerbLamp = (p: { asset: string; x: number; z: number }) => p.asset === 'street_lamp' && Math.abs(Math.abs(p.x - road.x) - road.width / 2) < 2 && Math.abs(p.z - road.z) < road.depth / 2 - 30;
  const lamp = streetLayout(city).props.find(kerbLamp)!;
  const side = Math.sign(lamp.x - road.x); // the sidewalk side of the road
  const walk = side > 0 ? 0 : Math.PI; // walking this way the lens rides over the shoulder on the lamp's side
  const dirZ = Math.cos(walk);
  if ((await obs()).vehicle) await press('enter_exit');
  await d.wait(0.5);

  // pole: standing just past the lamp (the pole on the sight line), then walking past it
  await d.caption('Thin props: a lamp pole on the sight line');
  await tp(lamp.x + side * 0.55, lamp.z + dirZ * 2.3, walk);
  await d.wait(1.6);
  d.rec(true);
  await d.wait(0.5);
  await d.still('pole_static');
  d.rec(false);
  await tp(lamp.x + side * 0.55, lamp.z - dirZ * 3.5, walk);
  await d.wait(1.6);
  d.rec(true);
  await d.hold({ throttle: 1 }, 1.9);
  await d.still('pole_walk');
  await d.hold({ throttle: 1 }, 1.6);
  d.rec(false);
  log.push(`pole: ${lamp.id}`);

  // wall: the nearest long building face on the lamp's side of the road, the player 0.8 m from it, walking along it
  const faceX = (b: (typeof city.buildings)[number]) => b.x - side * b.width / 2;
  const wall = city.buildings
    .filter((b) => b.depth > 16 && b.baseY < 0.5 && (faceX(b) - lamp.x) * side > 1.5)
    .sort((a, b) => Math.abs(faceX(a) - lamp.x) + Math.abs(a.z - lamp.z) * 0.2 - Math.abs(faceX(b) - lamp.x) - Math.abs(b.z - lamp.z) * 0.2)[0];
  if (wall) {
    await d.caption('Walking along a wall');
    await tp(faceX(wall) - side * 0.8, wall.z - dirZ * (wall.depth / 2 - 3), walk);
    await d.wait(1.6);
    d.rec(true);
    await d.wait(0.5);
    await d.still('wall_static');
    await d.hold({ throttle: 1 }, 2.5);
    await d.still('wall_walk');
    d.rec(false);
    log.push(`wall: ${wall.id}`);
  } else log.push('wall: none found');

  // the van for the pickup and the drive: spawned on the open road, boarded there
  await tp(road.x - side * 2, road.z, walk);
  await d.wait(0.5);
  const vanId = ((await d.run({ cmd: 'cheat', giveVehicle: 'van' })).result as string[])[0].replace('vehicle:', '');
  const boarded = await d.goto(vanId, { radius: 3.6, maxSec: 20 });
  await press('enter_exit');
  await d.wait(0.6);
  if ((await obs()).vehicle?.id !== vanId) throw new Error(`could not board the van (${boarded})`);

  // pickup: the van parked 7 m from the pallet with its rear doors toward it, the player 4.5 m from the pallet
  await d.run({ cmd: 'menu', action: 'accept_freight' });
  const jobNext = (await obs()).job?.next;
  const pickup = city.freightNodes.find((n) => n.id === jobNext);
  if (pickup) {
    const clear = (x: number, z: number) => !city.buildings.some((b) => Math.abs(x - b.x) < b.width / 2 + 2 && Math.abs(z - b.z) < b.depth / 2 + 2);
    const dirs: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const [vx, vz] = dirs.find(([x, z]) => [4, 7, 10].every((k) => clear(pickup.x + x * k, pickup.z + z * k))) ?? dirs[0];
    await d.placeCar(pickup.x + vx * 7.5, pickup.baseY, pickup.z + vz * 7.5, Math.atan2(vx, vz));
    await d.wait(0.6);
    await press('enter_exit');
    await d.wait(0.4);
    const [px, pz] = clear(pickup.x - vz * 4.5, pickup.z + vx * 4.5) ? [-vz, vx] : [vz, -vx];
    await tp(pickup.x + px * 4.5, pickup.z + pz * 4.5, Math.atan2(-px, -pz));
    await d.caption('Walking up to the pallet');
    await d.wait(1.6);
    d.rec(true);
    await d.wait(0.4);
    await d.still('pickup_approach');
    const pallet = (await obs()).nearby.items.find((i) => i.kind === 'freight_pallet');
    if (!pallet) throw new Error('pallet not found at pickup');
    log.push(`walk to pallet: ${await d.goto(pallet.id, { radius: 1.3, maxSec: 10 })}`);
    await d.still('pickup_reach');
    await press('interact');
    await d.wait(0.5);
    await d.still('pickup_grab');
    await d.wait(0.4);
    d.rec(false);

    // trunk: walk to the rear doors, open/preview, load
    await d.caption('Loading the van');
    log.push(`walk to rear: ${await d.goto(`rear:${vanId}`, { radius: 1.2, maxSec: 15 })}`);
    d.rec(true);
    await press('interact');
    await d.wait(0.8);
    await d.still('trunk_preview');
    await press('interact');
    await d.wait(1.0);
    await d.still('trunk_loaded');
    d.rec(false);
    log.push(`walk back to van: ${await d.goto(vanId, { radius: 3.6, maxSec: 15 })}`);
    await press('enter_exit');
    await d.wait(0.6);
  } else log.push('pickup: no freight job');

  // drive: from rest to speed down the longest straight road
  const startZ = road.z - dirZ * (road.depth / 2 - 12);
  await d.placeCar(road.x - side * 2, 0, startZ, walk);
  await d.caption('Driving at speed');
  await d.wait(1.2);
  d.rec(true);
  const kmh = async () => `${(await obs()).vehicle?.speedKmh ?? 0} km/h`;
  await d.hold({ throttle: 0.3 }, 2.5); // an ordinary cruise first
  await d.still('drive_slow');
  log.push(`drive slow: ${await kmh()}`);
  await d.hold({ throttle: 1 }, 2.6);
  await d.still('drive_fast_1');
  log.push(`drive fast 1: ${await kmh()}`);
  await d.hold({ throttle: 1 }, 1.0);
  await d.still('drive_fast_2');
  log.push(`drive fast 2: ${await kmh()}`);
  d.rec(false);
  return log;
}

/**
 * Night patrols (#435): can a curfew cruiser be seen popping in at its post or vanishing at dawn? The player's
 * sedan sits on the straight East Avenue 95 m short of the police post. The night shift starts with the car
 * facing the post, then facing away while the chase camera is swung back to the post (Alt free-look, rebuilt
 * here as a fixed pose where the chase boom puts it), then with the camera behind the car again. At dawn the
 * sedan is put about 106 m behind the patrol, facing away from it, with the camera swung back onto it.
 */
async function curfew(d: Driver): Promise<string[]> {
  const log: string[] = [];
  const post = HARBOR_CITY.spawns.find((s) => s.kind === 'police_cruiser' && s.id === 'spawn_police_2')!;
  const spec = VEHICLE_ARCHETYPES.sedan;
  const roadAt = (x: number, z: number) => HARBOR_CITY.roads.find((r) => Math.abs(x - r.x) < r.width / 2 - 2 && Math.abs(z - r.z) < r.depth / 2 - 2);
  const hour = (h: number) => d.page.evaluate((v) => window.__HARBOR_HEAT_DEBUG__!.setHour(v), h);
  type Cop = { id: string; x: number; z: number; yaw: number };
  const cops = async () => ((await d.page.evaluate(() => window.__HARBOR_HEAT_DEBUG__!.getStateSummary())) as { police?: Cop[] }).police ?? [];
  const patrol = async () => (await cops()).find((c) => c.id === `curfew_${post.id}`) ?? null;
  const note = async (what: string) => {
    const p = await patrol();
    const me = (await d.run({ cmd: 'observe' })).obs!.player;
    const at = `player ${me.mode} at ${me.pos.x.toFixed(0)},${me.pos.z.toFixed(0)}`;
    log.push(`${what}: ${p ? `patrol ${Math.hypot(p.x - me.pos.x, p.z - me.pos.z).toFixed(0)} m away` : 'no patrol'} (${at})`);
  };
  const car = { x: post.x, z: post.z, yaw: 0 };
  /** The chase camera with Alt free-look swung all the way round (cameraRig: boom 3.6 + 0.95 L back, H + 1.95 + 0.2 L up). */
  const lookBack = () => {
    const fx = -Math.sin(car.yaw), fz = -Math.cos(car.yaw);
    const back = 3.6 + spec.length * 0.95, up = spec.height + 1.95 + spec.length * 0.2, ahead = (12 + spec.length * 0.6) * 0.25;
    return [car.x - fx * back, post.baseY + up, car.z - fz * back, car.x + fx * ahead, post.baseY - 0.5, car.z + fz * ahead];
  };
  const park = async (x: number, z: number, yaw: number) => {
    Object.assign(car, { x, z, yaw });
    await d.placeCar(x, post.baseY, z, yaw);
  };
  // straight up the avenue from the post, 95 m out (patrols spawn beyond 85 m)
  const along = { x: -Math.sin(post.yaw ?? 0), z: -Math.cos(post.yaw ?? 0) };
  const start = { x: post.x - along.x * 95, z: post.z - along.z * 95 };
  const toPost = Math.atan2(post.x - start.x, post.z - start.z);
  await d.hud(false);
  await hour(13);
  await park(start.x, start.z, toPost);
  if (!(await d.run({ cmd: 'observe' })).obs!.vehicle) {
    // the game opens on foot in the hideout: walk up to the parked sedan and get in
    await d.run({ cmd: 'cheat', teleport: { x: start.x + 2.4 * Math.cos(toPost), z: start.z - 2.4 * Math.sin(toPost), yaw: toPost } });
    await d.run({ cmd: 'press', button: 'enter_exit' });
    await park(start.x, start.z, toPost);
  }
  await d.wait(6); // the day cruiser drives off its post
  await note('0 parked');
  await d.caption('1 night falls: facing the post, 95 m ahead');
  await hour(22.05);
  await d.wait(4);
  await d.still('curfew_1_facing');
  await note('1 facing the post');

  await d.caption('2 facing away, camera swung back onto the post');
  car.yaw = toPost + Math.PI;
  await d.freeCam(lookBack());
  await park(start.x, start.z, toPost + Math.PI);
  await d.wait(1.5);
  await d.still('curfew_2a_lookback');
  await d.wait(3);
  await d.still('curfew_2b_lookback');
  await note('2 camera on the post, car facing away');

  await d.caption('3 camera back behind the car (post out of shot)');
  await d.freeCam(null);
  await d.wait(3);
  await note('3 camera away from the post');
  await d.caption('3 swing back to the post');
  await d.freeCam(lookBack());
  await d.wait(2);
  await d.still('curfew_3_lookback_again');

  // wait for the patrol to drive a straight stretch, then put dawn and the sedan behind it
  await d.freeCam(null);
  await d.caption('4 waiting for the patrol');
  let p: Cop | null = null;
  for (let t = 0; t < 45; t += d.slice) {
    await d.wait(d.slice);
    const c = await patrol();
    // driving straight down a road, with the same road running on 106 m behind it (open sight line, room for the sedan)
    if (c && (Math.abs(Math.sin(c.yaw)) > 0.998 || Math.abs(Math.cos(c.yaw)) > 0.998)) {
      const road = roadAt(c.x, c.z);
      const ns = Math.abs(Math.cos(c.yaw)) > 0.998;
      if (road && road.orientation === (ns ? 'ns' : 'ew') && roadAt(c.x - Math.sin(c.yaw) * 106, c.z - Math.cos(c.yaw) * 106) === road) { p = c; break; }
    }
  }
  if (!p) {
    log.push('4 patrol never reached a straight stretch');
    await d.hud(true);
    return log;
  }
  log.push(`4 patrol on ${roadAt(p.x, p.z)!.id} at ${p.x.toFixed(0)},${p.z.toFixed(0)}`);
  const fwd = { x: Math.sin(p.yaw), z: Math.cos(p.yaw) };
  await d.caption('4 dawn: patrol about 106 m away, camera swung back onto it');
  car.yaw = p.yaw + Math.PI;
  Object.assign(car, { x: p.x - fwd.x * 106, z: p.z - fwd.z * 106 });
  await d.freeCam(lookBack());
  await park(car.x, car.z, car.yaw);
  await hour(5.02);
  await d.wait(1.5);
  await d.still('curfew_4a_dawn_lookback');
  await d.wait(2.5);
  await d.still('curfew_4b_dawn_lookback');
  await note('4 dawn, camera on the patrol');
  await d.caption('5 camera back behind the car (patrol out of shot)');
  await d.freeCam(null);
  await d.wait(3);
  await note('5 dawn, camera away from the patrol');
  await d.hud(true);
  return log;
}

/** A friend's chasing cruiser (#763), pretend in one game: the player's car drives into it, from behind and from the side */
async function friendcops(d: Driver): Promise<string[]> {
  const log: string[] = [];
  const at = HARBOR_CITY.spawns.find((s) => s.id === 'spawn_player_sedan')!;
  // out in the street, heading away from the garage bay
  const sx = at.x;
  const sz = at.z - 20;
  await d.hud(false);
  d.rec(false);
  await d.placeCar(sx, 0, sz, Math.PI);
  if (!(await d.run({ cmd: 'observe' })).obs!.vehicle) {
    await d.run({ cmd: 'cheat', teleport: { x: sx + 2.4, z: sz } });
    await d.wait(0.4);
    await d.run({ cmd: 'press', button: 'enter_exit' });
    await d.wait(0.8);
    await d.placeCar(sx, 0, sz, Math.PI);
  }
  await d.wait(0.5);
  const cop = (await d.run({ cmd: 'cheat', summon: 'friend_police' })).result;
  log.push(JSON.stringify(cop));
  for (const [view, cam] of [['chase', null], ['above', [sx - 9, 8, sz - 4, sx, 0.6, sz - 9]]] as const) {
    await d.placeCar(sx, 0, sz + 16, Math.PI);
    await d.freeCam(cam ? [...cam] : null);
    await d.wait(0.8);
    d.rec(true);
    await d.caption(`Friend's cruiser: ${view}`);
    for (let t = 0; t < 3.6; t += d.slice) {
      await d.run({ cmd: 'hold', input: { throttle: 1 }, seconds: d.slice });
      await d.frame();
    }
    await d.wait(1);
    await d.still(`friendcops_${view}`);
    d.rec(false);
    const obs = (await d.run({ cmd: 'observe' })).obs!;
    log.push(`${view}: car ${(sz - obs.player.pos.z).toFixed(2)} m past the start spot (the cruiser stands 10 m past it)`);
  }
  await d.freeCam(null);
  await d.hud(true);
  return log;
}

/**
 * Damaged-car smoke (#771): a pickup, a van, a sedan and a box truck, each parked hurt on East Avenue and seen from
 * the chase camera, the side, low beside it, a friend's eye height at the front corner and from above. Then three sedans side by side,
 * lightly hurt, badly hurt and wrecked, and a short drive in the badly hurt pickup. Pass --hour=13 or --hour=22.
 */
async function smoke(d: Driver): Promise<string[]> {
  const log: string[] = [];
  const post = HARBOR_CITY.spawns.find((s) => s.kind === 'police_cruiser' && s.id === 'spawn_police_2')!;
  const along = { x: -Math.sin(post.yaw ?? 0), z: -Math.cos(post.yaw ?? 0) };
  const at = (m: number) => ({ x: post.x - along.x * m, z: post.z - along.z * m });
  const yaw = Math.atan2(along.x, along.z) + Math.PI; // facing the post
  const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = fz, rz = -fx;
  const y = post.baseY;
  await d.hud(false);
  await d.caption('');
  const getIn = async (arch: VehicleArchetypeId, spot: { x: number; z: number }, share: number) => {
    if ((await d.run({ cmd: 'observe' })).obs!.vehicle) {
      await d.run({ cmd: 'press', button: 'enter_exit' });
      await d.wait(0.4);
    }
    const id = ((await d.run({ cmd: 'cheat', giveVehicle: arch })).result as string[])[0].replace('vehicle:', '');
    await d.goto(id, { radius: 3.6, maxSec: 20, fast: true });
    await d.run({ cmd: 'press', button: 'enter_exit' });
    await d.wait(0.3);
    await d.placeCar(spot.x, y, spot.z, yaw);
    await d.run({ cmd: 'cheat', carHealth: share });
    return id;
  };
  const shoot = async (name: string, pose: number[] | null) => {
    await d.freeCam(pose);
    await d.wait(pose ? 0.5 : 1.5);
    await d.still(name);
  };
  const lineup: [VehicleArchetypeId, number, number][] = [['pickup', 0.3, 40], ['van', 0.3, 70], ['sedan', 0.1, 100], ['truck', 0.1, 130], ['garbage_truck', 0.1, 145]];
  for (const [arch, share, m] of lineup) {
    if (ONLY && ONLY !== arch) continue;
    const c = at(m);
    await getIn(arch, c, share);
    const L = VEHICLE_ARCHETYPES[arch].length;
    await shoot(`${arch}_chase`, null);
    await shoot(`${arch}_side`, [c.x + rx * (L + 5), y + 1.7, c.z + rz * (L + 5), c.x, y + 1.6, c.z]);
    await shoot(`${arch}_low`, [c.x + rx * (L + 3), y + 0.4, c.z + rz * (L + 3), c.x, y + 1.9, c.z]);
    await shoot(`${arch}_friend`, [c.x + fx * (L + 3) + rx * 3.5, y + 1.65, c.z + fz * (L + 3) + rz * 3.5, c.x, y + 1.7, c.z]);
    await shoot(`${arch}_elevated`, [c.x - fx * 12 + rx * 10, y + 13, c.z - fz * 12 + rz * 10, c.x, y + 1, c.z]);
    // close beside the nose: where the smoke starts, against the cab
    const nose = L / 2 - 0.6;
    for (const side of [1, -1]) await shoot(`${arch}_nose_${side > 0 ? 'right' : 'left'}`, [c.x + fx * nose + rx * 5 * side, y + 2, c.z + fz * nose + rz * 5 * side, c.x + fx * nose, y + 2, c.z + fz * nose]);
    log.push(`${arch} at ${Math.round(share * 100)}%`);
  }
  if (!ONLY || ONLY === 'ladder') {
    const shares = [0.4, 0.15, 0];
    for (const [i, share] of shares.entries()) {
      const c = at(160);
      await getIn('sedan', { x: c.x + rx * (i - 1) * 5, z: c.z + rz * (i - 1) * 5 }, share);
    }
    const c = at(160);
    await shoot('ladder_front', [c.x + fx * 16, y + 3, c.z + fz * 16, c.x, y + 2, c.z]);
    await shoot('ladder_close', [c.x + fx * 7 + rx * 5, y + 2, c.z + fz * 7 + rz * 5, c.x + rx * 5, y + 2.5, c.z + rz * 5]);
    log.push('ladder: 40%, 15%, wrecked');
  }
  if (ONLY === 'film') {
    // the same sedan low from the side, hurt, badly hurt and wrecked, then the badly hurt one driving off under the chase camera
    const c = at(100);
    const id = await getIn('sedan', c, 0.4);
    await d.freeCam([c.x + rx * 9, y + 0.8, c.z + rz * 9, c.x, y + 2.1, c.z]);
    for (const share of [0.4, 0.15, 0]) {
      await d.run({ cmd: 'cheat', carHealth: share });
      await d.wait(3);
      d.rec(true);
      await d.wait(4);
      d.rec(false);
    }
    await d.freeCam(null);
    await d.placeCar(at(40).x, y, at(40).z, yaw);
    await d.run({ cmd: 'cheat', carHealth: 0.15 });
    await d.wait(3);
    d.rec(true);
    await d.wait(1);
    await d.hold({ throttle: 0.6 }, 4);
    d.rec(false);
    log.push(`film: ${id}`);
  }
  if (!ONLY || ONLY === 'drive') {
    await getIn('pickup', at(40), 0.15);
    await d.freeCam(null);
    await d.caption('');
    await d.hold({ throttle: 0.6 }, 2);
    for (let f = 1; f <= 6; f++) {
      await d.hold({ throttle: 0.6 }, 0.3);
      await d.still(`pickup_driving_${f}`);
    }
    log.push('drive: done');
  }
  return log;
}

const LOOPS: Record<string, (d: Driver) => Promise<string[]>> = { crates, critical, heat, raid, friendcops, camera, curfew, smoke, freight, vehicles, streets, garage, props, jumps, doors, shopdoors, civilians, boom, crews, night_checkpoint: nightCheckpoint,
  'civilians-down': (d) => civilians(d, 12), 'civilians-killed': (d) => civilians(d, 20), 'civilians-nudged': (d) => civilians(d, 2),
  ...Object.fromEntries((['chase', 'side', 'low', 'close', 'overview'] as const).map((v) => [`knockdown-${v}`, (d: Driver) => knockdown(d, v)])),
  fishing: (d) => fishing(d, 'behind', ['bass:20', 'catfish:24', 'butterfly:0.8']), 'fishing-side': (d) => fishing(d, 'side', ['bass:14']), 'fishing-low': (d) => fishing(d, 'low', ['catfish:16']),
  maskup, fpsgun, ...Object.fromEntries(['sidearm', 'smg', 'shotgun', 'bolt_rifle', 'machine_gun', 'indoors'].map((g) => [`fpsgun-${g}`, (d: Driver) => fpsgun(d, g)])), ...Object.fromEntries(['street', 'front', 'first', 'switch', 'home'].map((view) => [`maskup-${view}`, (d: Driver) => maskup(d, view)])) };

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const name = argv.find((a) => !a.startsWith('--')) ?? 'freight';
  const headed = argv.includes('--headed');
  const hourArg = argv.find((a) => a.startsWith('--hour='));
  const stillsArg = argv.find((a) => a.startsWith('--stills='));
  const stillsDir = stillsArg ? path.resolve(stillsArg.slice('--stills='.length)) : null;
  const fps60 = argv.includes('--fps60');
  const defaultGpu = !process.env.CI && (process.platform === 'win32' || process.platform === 'darwin');
  GPU = argv.includes('--swiftshader') ? false : argv.includes('--gpu') || defaultGpu;
  CLIP = fps60 && argv.includes('--clip');
  ONLY = argv.find((a) => a.startsWith('--only='))?.slice('--only='.length) ?? '';
  LITE = argv.includes('--lite') || (fps60 && !argv.includes('--full'));
  if (LITE) {
    W = 960;
    H = 540;
  }
  let videoPipe: VideoPipe | null = null;
  if (fps60) {
    SLICE_SEC = 1 / 60;
    const reviewDir = path.resolve('agent-captures', 'review-videos');
    mkdirSync(reviewDir, { recursive: true });
    const file = path.join(reviewDir, `${name}${ONLY && `-${ONLY.replace(':', '-')}`}-60fps.webm`);
    const proc = spawn(
      findFfmpeg(),
      ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-vcodec', LITE ? 'mjpeg' : 'png', '-framerate', '60', '-i', '-', '-c:v', 'libvpx-vp9', '-b:v', '4M', '-deadline', 'realtime', '-cpu-used', '6', '-pix_fmt', 'yuv420p', file],
      { stdio: ['pipe', 'ignore', 'inherit'] }
    );
    const done = new Promise<void>((resolve, reject) => {
      proc.on('error', reject);
      proc.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited with code ${code}`))));
    });
    videoPipe = { proc, file, done };
  }
  if (stillsDir) mkdirSync(stillsDir, { recursive: true });
  const loop = LOOPS[name];
  if (!loop) throw new Error(`unknown loop "${name}". Available: ${Object.keys(LOOPS).join(', ')}`);

  const outDir = path.resolve('agent-captures', 'video');
  mkdirSync(outDir, { recursive: true });
  const server = await createServer({ root: process.cwd(), logLevel: 'error', server: { port: 5290, strictPort: false, host: '127.0.0.1', hmr: false, watch: null } }); // no reloads if sources change mid-recording
  await server.listen();
  const base = (server.resolvedUrls?.local[0] ?? 'http://127.0.0.1:5290/').replace(/\/$/, '');
  const browser = await launch(headed);
  try {
    const ctx = await browser.newContext(
      fps60 ? { viewport: { width: W, height: H } } : { viewport: { width: W, height: H }, recordVideo: { dir: outDir, size: { width: W, height: H } } }
    );
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.error('pageerror:', e.message));
    // (a cold dev server can take well over 30 s to serve the first load on a busy machine)
    await page.goto(`${base}/?paused=1&room=rec-${Date.now()}${hourArg ? `&hour=${Number(hourArg.slice('--hour='.length))}` : ''}`, { timeout: 120_000 });
    await page.waitForFunction(() => Boolean(window.__HARBOR_HEAT_DEBUG__), null, { timeout: 60_000 });
    await page.evaluate(() => window.__HARBOR_HEAT_DEBUG__!.renderNow());
    const d = new Driver(page, stillsDir, videoPipe);
    await d.caption(`AI agent plays: ${name}`);
    await d.wait(1.5);
    const log = await loop(d);
    const video = page.video();
    await ctx.close();
    console.log(log.join('\n'));
    if (videoPipe) {
      videoPipe.proc.stdin!.end();
      await videoPipe.done;
      console.log(`video (60 fps, ${d.frameN} frames, ${(d.frameN / 60).toFixed(1)} s): ${videoPipe.file}`);
    } else {
      const file = path.join(outDir, `${name}.webm`);
      if (video) renameSync(await video.path(), file);
      console.log(`video: ${file}`);
    }
  } finally {
    await browser.close();
    await server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
