import { readFileSync } from 'node:fs';
import { CONTROL_GROUPS, FIRST_CONTROLS } from '../data/controls';
import { careerProfileForBay, hasSavedCareer } from '../modes/economy';
import { cleanName, hasPlayed, NAME_MAX, wantsJoinScreen } from '../modes/joining';
import { loadSettings, saveSettings } from '../modes/settings';
import { GameSimulation } from '../sim/simulation';
import { FREIGHT_TRUCK_ID, guidePoint, hasNewText, jobPin, readTexts, startWelcomeTexts, stopTexts, textStage, textThread, TRUCK_PIN, wayOut } from '../sim/welcomeTexts';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';

interface FirstSessionScenario {
  name: string;
  run: (h: AgentHarness) => void;
}

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const newest = (h: AgentHarness) => textThread(h.sim.career, h.sim.city, 12).at(-1)!;

export const firstSessionScenarios: FirstSessionScenario[] = [
  {
    name: 'first session (#563): the texts lead from the bed to a paid freight job with the borrowed truck',
    run: (h) => {
      const c = h.sim.career;
      startWelcomeTexts(c);
      h.sim.wakeAtBed();
      h.wait(0.5);
      expect(textStage(c) === 1 && hasNewText(c), 'the first text should be waiting');
      const guide = () => guidePoint(c, h.sim.city, h.sim.getLocalAgent())?.label;
      expect(h.sim.getLocalAgent().insideBuildingId && !guide(), `nothing competes with the first text: ${guide()}`);
      readTexts(c); // [P] opens the phone on the text
      expect(textStage(c) === 2 && !hasNewText(c), 'opening the phone brings the job text, already on screen');
      expect(newest(h).buttons[0].action === 'open-jobly', 'the job text opens Jobly');
      expect(!guide(), `take the job before being sent out: ${guide()}`);

      h.menu('accept_freight');
      expect(textStage(c) === 3 && hasNewText(c), 'taking the job sends the next text');
      const truck = h.sim.vehicles.find((v) => v.id === FREIGHT_TRUCK_ID)!;
      h.wait(0.1);
      const pin = c.pinnedWaypoint;
      expect(pin?.label === TRUCK_PIN && pin.x === truck.pos.x && pin.z === truck.pos.z, `without a truck, the way to the truck comes first: ${pin?.label}`);
      expect(guide() === 'Garage door', `the arrow must not point through the wall: ${guide()}`);
      const buttons = (hauling: boolean) => textThread(c, h.sim.city, 12, hauling).at(-1)!.buttons.map((b) => b.action).join();
      expect(buttons(false) === 'truck' && buttons(true) === 'job-pin', 'the pickup is offered once you can carry the pallet');
      expect(newest(h).body.includes('$700'), `the text says what the job pays: ${newest(h).body}`);
      const go = (target: string, radius?: number) => {
        const res = h.goto(target, { radius, timeoutSec: 240 });
        expect(res.status === 'arrived', `${target}: ${res.status}, ${res.distanceRemaining} m left (${res.note ?? ''})`);
      };
      if (h.sim.getLocalAgent().vehicleId) h.press('enter_exit');
      go(FREIGHT_TRUCK_ID, 3.6);
      expect(guide() === TRUCK_PIN, `outside, on to the truck: ${guide()}`);
      h.press('enter_exit');
      expect(h.sim.getLocalVehicle()?.id === FREIGHT_TRUCK_ID, 'the free truck should let a new player in');
      expect(c.pinnedWaypoint?.label.startsWith('PICKUP'), `in the truck the pin goes back to the pallet: ${c.pinnedWaypoint?.label}`);

      go('job');
      h.press('enter_exit');
      const pallet = h.sim.items.find((i) => i.kind === 'freight_pallet' && !i.consumed)!;
      go(pallet.id, 2);
      h.press('interact');
      h.wait(0.3);
      expect(textStage(c) === 4 && hasNewText(c), 'picking the pallet up sends the delivery text');
      go(`rear:${FREIGHT_TRUCK_ID}`, 1.2);
      h.press('interact');
      h.wait(0.5);
      if (pallet.inVehicleTrunkId !== FREIGHT_TRUCK_ID) h.press('interact');
      h.wait(0.5);
      expect(pallet.inVehicleTrunkId === FREIGHT_TRUCK_ID, 'E at the back doors loads it, as the text says');
      go(FREIGHT_TRUCK_ID, 3.6);
      h.press('enter_exit');
      const before = c.cleanCash;
      h.goto('job', { timeoutSec: 300 });
      h.wait(3);
      expect(c.freightCompleted === 1 && c.cleanCash > before, `stopping on the dock should pay: ${h.observe().events.slice(0, 3).join(' / ')}`);
      expect(textStage(c) === 5 && hasNewText(c), 'the last text says it is done');
      c.freightCompleted = 2;
      h.wait(0.1);
      expect(!c.welcome, 'after a second job the texts are gone');
    },
  },
  {
    name: 'first session (#563): the way to the truck gives way to your own pins, a van, a skip or a lost truck',
    run: (h) => {
      const c = h.sim.career;
      const pin = () => c.pinnedWaypoint?.label ?? 'none';
      const take = () => {
        if (c.activeFreightJob) h.sim.cancelJob('freight');
        h.wait(0.1);
        h.menu('accept_freight');
        h.wait(0.1);
      };
      take();
      expect(pin().startsWith('PICKUP'), `without the texts a job points at its pickup: ${pin()}`);
      startWelcomeTexts(c);
      take();
      expect(pin() === TRUCK_PIN, `with them, at the truck: ${pin()}`);
      h.sim.cancelJob('freight');
      h.wait(0.1);
      expect(pin() !== TRUCK_PIN, 'no job, no truck');

      take();
      h.sim.setPinnedWaypoint(jobPin(c, h.sim.city)); // the player pins the pickup
      h.wait(1);
      expect(pin().startsWith('PICKUP'), `the player's pin wins and stays: ${pin()}`);

      take();
      stopTexts(c);
      h.wait(0.1);
      expect(pin().startsWith('PICKUP'), `skipping the texts leaves an ordinary job: ${pin()}`);

      startWelcomeTexts(c);
      take();
      const truck = h.sim.vehicles.find((v) => v.id === FREIGHT_TRUCK_ID)!;
      truck.disabled = true;
      h.wait(0.1);
      expect(pin().startsWith('PICKUP'), `a wrecked truck is no use: ${pin()}`);
      truck.disabled = false;

      const me = h.sim.getLocalAgent(); // the van stands clear of the sedan
      if (me.vehicleId) h.press('enter_exit');
      const van = h.sim.spawnPlayerVehicle('van', { x: me.pos.x + 12, z: me.pos.z });
      take();
      expect(pin().startsWith('PICKUP'), `someone with a van of their own needs no truck: ${pin()}`);
      van.isPersonalOwned = false;
      take();
      expect(pin() === TRUCK_PIN, `a van that isn't yours doesn't count until you are in it: ${pin()}`);
      const near = h.goto(van.id, { radius: 3, timeoutSec: 30 });
      h.press('enter_exit');
      h.wait(0.1);
      expect(h.sim.getLocalVehicle()?.id === van.id, `could not get in the van: ${near.status}`);
      expect(pin().startsWith('PICKUP'), `in any van, on to the pallet: ${pin()}`);
    },
  },
  {
    name: 'first session (#563): in every starter garage a new player is shown the door, and only there',
    run: (h) => {
      const { city, career: c } = h.sim;
      const bays = city.buildings.filter((b) => b.garageBayNumber !== undefined);
      expect(bays.length === 8, `${bays.length} garages`);
      startWelcomeTexts(c);
      for (const bay of bays) {
        c.activeHideoutId = bay.id;
        const inside = { insideBuildingId: bay.id, vehicleId: null };
        const door = wayOut(c, city, inside);
        const opening = h.sim.doors.find((d) => d.def.buildingId === bay.id)?.def;
        expect(door && opening && Math.hypot(door.x - opening.x, door.z - opening.z) < 1.5, `${bay.name}: ${JSON.stringify(door)}`);
        expect(!wayOut(c, city, { ...inside, insideBuildingId: null }), 'outside there is nothing to leave');
      }
      stopTexts(c);
      expect(!wayOut(c, city, { insideBuildingId: c.activeHideoutId!, vehicleId: null }), 'only while the texts run');
    },
  },
  {
    name: 'first session (#563): a cab fare counts as the first job, and its texts talk about the rider',
    run: (h) => {
      const c = h.sim.career;
      startWelcomeTexts(c);
      if (!h.sim.getLocalVehicle()) h.press('enter_exit');
      h.sim.taxiAction('buy');
      h.sim.taxiAction('start');
      expect(c.activeFreightJob?.kind === 'taxi', `no fare: ${h.observe().events[0]}`);
      // the phone was never opened: taking a job another way skips ahead instead of waiting for it
      expect(textStage(c) === 3 && newest(h).body.includes('rider'), newest(h).body);
      const pin = jobPin(c, h.sim.city)!;
      expect(pin.x === h.sim.taxi!.pickup.x && pin.z === h.sim.taxi!.pickup.z, 'the button should show the rider');
      c.activeFreightJob.pickedUp = true;
      expect(textStage(c) === 4 && newest(h).body.includes(h.sim.taxi!.destination.name), newest(h).body);
      c.activeFreightJob = null;
      c.taxiFares = 1;
      expect(textStage(c) === 5, 'a paid fare finishes the texts');
    },
  },
  {
    name: 'first session (#563): cancelling steps the texts back, skipping ends them, and other play is never blocked',
    run: (h) => {
      const c = h.sim.career;
      startWelcomeTexts(c);
      h.wait(20);
      expect(textStage(c) === 1 && c.activeFreightJob === null, 'ignored texts just wait');
      readTexts(c);
      h.menu('accept_freight');
      readTexts(c);
      h.sim.cancelJob('freight');
      h.wait(0.1);
      expect(textStage(c) === 2 && !hasNewText(c), 'back to picking a job, without a new alert');
      h.menu('accept_freight');
      expect(hasNewText(c), 'the next job is news again');
      stopTexts(c);
      h.wait(0.1);
      expect(textStage(c) === 0 && !hasNewText(c) && textThread(c, h.sim.city, 12).length === 0, 'skipped texts are gone');
      expect(c.activeFreightJob !== null, 'skipping the texts keeps the job');
    },
  },
  {
    name: 'first session (#563): a reload keeps the place in the texts; an existing save never gets them',
    run: () => withSavedCareer(() => {
      const profile = careerProfileForBay('north-exchange', undefined, []);
      expect(!hasSavedCareer(profile), 'nothing saved yet');
      let sim = new GameSimulation('first', undefined, undefined, profile);
      startWelcomeTexts(sim.career);
      sim.wakeAtBed();
      expect(hasSavedCareer(profile), 'the career is saved from the first moment');
      readTexts(sim.career);
      sim.hideoutAcceptFreightJob(0);
      sim.dispose();
      sim = new GameSimulation('first', undefined, undefined, profile);
      expect(textStage(sim.career) === 3, `after a reload: text ${textStage(sim.career)}`);
      stopTexts(sim.career);
      sim.dispose();
      sim = new GameSimulation('first', undefined, undefined, profile);
      sim.wakeAtBed();
      expect(!sim.career.welcome, 'texts must not come back');
      sim.dispose();
    }),
  },
  {
    name: 'first session (#563): the join screen is for people, and automated pages skip it',
    run: () => {
      const join = (query: string, automated = false) => wantsJoinScreen(new URLSearchParams(query), automated);
      expect(join('') && join('room=x&bay=2') && join('ws=ws://host'), 'players see it');
      expect(!join('', true) && !join('paused=1') && !join('hideHud=1') && !join('verifyTarget=car') && !join('join=0'), 'captures do not');
      expect(join('paused=1&join=1', true), '?join=1 shows it to a capture that asks');
    },
  },
  {
    name: 'first session (#563): the name friends see is one short line, and survives a world reset',
    run: (h) => {
      expect(cleanName('  Ry\nan \u0000 W ') === 'Ry an W', JSON.stringify(cleanName('  Ry\nan \u0000 W ')));
      expect(cleanName('   ') === '' && Array.from(cleanName('x'.repeat(99))).length === NAME_MAX, 'blank and long names');
      const own = h.sim.getLocalAgent().name;
      h.sim.setPlayerName('');
      expect(h.sim.getLocalAgent().name === own, 'no name keeps the default');
      h.sim.setPlayerName('Dana');
      h.sim.resetWorld();
      expect(h.sim.getLocalAgent().name === 'Dana', h.sim.getLocalAgent().name);
    },
  },
  {
    name: 'first session (#563): settings are remembered, and a broken save falls back to the defaults',
    run: () => withSavedCareer(() => {
      expect(!hasPlayed(), 'nobody has played here');
      const s = loadSettings();
      expect(s.volume === 1 && !s.muted && s.mouseSpeed === 1 && !s.invertY && s.screenShake === 1, 'defaults are how the game always was');
      expect(s.interfaceSize === 1 && s.menuSounds && s.menuMotion, 'the interface starts at its normal size, with menu sounds and motion on');
      const mine = { volume: 0.3, muted: true, mouseSpeed: 1.6, invertY: true, screenShake: 0.6, interfaceSize: 1.2, menuSounds: false, menuMotion: false };
      saveSettings(mine);
      expect(JSON.stringify(loadSettings()) === JSON.stringify(mine), 'kept');
      for (const bad of ['', '{', 'null', '[]', '{"volume":"loud","mouseSpeed":null}']) {
        localStorage.setItem('hh-settings', bad);
        expect(loadSettings().volume === 1 && loadSettings().mouseSpeed === 1, `broken save: ${bad}`);
      }
      localStorage.setItem('hh-settings', '{"volume":9,"mouseSpeed":0}');
      expect(loadSettings().volume === 1 && loadSettings().mouseSpeed > 0, 'out of range values are pulled in');
    }),
  },
  {
    name: 'first session (#563): the Controls page lists every key the game listens to',
    run: () => {
      const listed = new Set(CONTROL_GROUPS.flatMap((g) => g.rows.flatMap((r) => r.codes ?? [])));
      const source = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
      const used = new Set(Array.from(source.matchAll(/'((?:Key[A-Z]|Digit\d|Bracket\w+|Arrow\w+|Shift\w+|Alt\w+|Space|Tab|Escape|F11|Comma|Period))'/g), (m) => m[1]));
      used.delete('KeyV'); // debug only
      used.delete('KeyZ'); // shift down: the gearbox is automatic, so it changes nothing
      const missing = [...used].filter((k) => !listed.has(k));
      const gone = [...listed].filter((k) => !used.has(k));
      expect(used.size > 20 && !missing.length && !gone.length, `missing: ${missing}; no longer used: ${gone}`);
      const everywhere = new Set(CONTROL_GROUPS.flatMap((g) => g.rows.flatMap((r) => r.keys)));
      expect(FIRST_CONTROLS.every((r) => r.keys.every((k) => everywhere.has(k))), 'the join screen only shows real controls');
    },
  },
];
