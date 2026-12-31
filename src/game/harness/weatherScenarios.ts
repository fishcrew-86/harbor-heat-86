import { readFileSync } from 'node:fs';
import { pedestrianCrossings } from '../data/streetLayout';
import type { Bake } from '../sim/pedestrianNav';
import { createPopulation } from '../sim/pedestrians';
import { navFile } from './bakeNav';
import { canSee } from '../sim/perception';
import type { RayWorld } from '../sim/ballistics';
import { createTownClock } from '../sim/simClock';
import { airAt, forecast, lastStrike, strikes, THUNDER, WEATHER, weatherAt, weatherOn, type WeatherKind } from '../sim/weather';
import type { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const DAY = 360;
const dayWith = (kind: WeatherKind, from = 1): number => {
  for (let d = from; d < 500; d++) if (weatherOn(d) === kind) return d;
  throw new Error(`no ${kind} in 500 days`);
};
const open: RayWorld = { colliders: [], vehicles: [], agents: [], ignoreAgentId: null };
const looking = { pos: { x: 0, y: 0, z: 0 }, yaw: 0 } as Parameters<typeof canSee>[0];
const ahead = (z: number) => ({ x: 0, y: 1.6, z });

export const weatherScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'weather (#864): it comes from the town clock alone, mostly clear, with fog and storms, and none in the first days',
    run: () => {
      const count = { clear: 0, fog: 0, storm: 0 };
      for (let d = 1; d <= 1000; d++) {
        expect(weatherOn(d) === weatherOn(d), 'the same day is the same weather for everyone');
        count[weatherOn(d)]++;
      }
      expect(count.clear > 620 && count.clear < 780, `mostly clear: ${JSON.stringify(count)}`);
      expect(count.fog > 110 && count.storm > 90, `both kinds turn up: ${JSON.stringify(count)}`);
      for (let d = 1; d <= WEATHER.clearDays; d++) expect(weatherOn(d) === 'clear', `day ${d} should be clear`);
      const fog = dayWith('fog');
      expect(weatherAt(createTownClock(DAY, 0, fog)).amount === 0, 'it rolls in after dawn');
      expect(weatherAt(createTownClock(DAY, 180, fog)).amount === 1, 'and is thick by the evening');
      expect(weatherAt(createTownClock(DAY, 359, fog)).amount < 0.1, 'and is gone by the next dawn');
    },
  },
  {
    name: 'weather (#864): fog shortens sight outdoors, but not in a room',
    run: ({ sim }) => {
      const air = airAt(createTownClock(DAY, 100, 1), [], 'fog');
      expect(canSee(looking, ahead(16), 12, open), 'on a clear day they see you at 16 m');
      expect(!canSee(looking, ahead(16), 12, { ...open, air }), 'in fog they should not');
      expect(canSee(looking, ahead(8), 12, { ...open, air }), 'though they do at 8 m');
      const shop = sim.city.buildings[0], inside = airAt(createTownClock(DAY, 100, 1), sim.city.buildings, 'fog')!;
      expect(inside.sight({ x: shop.x, y: shop.baseY + 1, z: shop.z }) === 1, 'fog stays outside');
      expect(airAt(createTownClock(DAY, 100, 1), [], 'clear') === undefined, 'clear days change nothing');
    },
  },
  {
    name: 'weather (#864): lightning lights up the night for whoever is looking, and thunder follows it after the same wait',
    run: () => {
      const at = strikes(9, DAY);
      expect(at.length > 8, `a storm has plenty of strikes, not ${at.length}`);
      expect(at.every((t, i) => !i || t - at[i - 1] >= THUNDER.gapMin), 'and they never run into each other');
      const strike = at.find((t) => t > 200)!;
      const air = (after: number) => airAt(createTownClock(DAY, strike + after, 9), [], 'storm')!;
      expect(lastStrike(createTownClock(DAY, strike + 1, 9), 'storm')!.age === 1, 'one second after the strike');
      expect(!canSee(looking, ahead(16), 23, { ...open, air: air(1) }), 'at night they do not see you at 16 m');
      expect(canSee(looking, ahead(16), 23, { ...open, air: air(0.1) }), 'in the flash they do');
      expect(!air(1).thunder && air(THUNDER.delaySec + 0.1).thunder && !air(THUNDER.delaySec + THUNDER.coverSec + 0.1).thunder, 'the clap comes two seconds later and lasts three');
    },
  },
  {
    name: 'weather (#864): thunder covers a gunshot from people who would have heard it',
    run: (h) => {
      const { sim } = h, nav = JSON.parse(readFileSync(navFile, 'utf8')) as Bake;
      sim.population = createPopulation(nav, pedestrianCrossings(sim.city));
      sim.weatherPick = 'storm';
      const strike = strikes(sim.townClock.day, sim.townClock.dayLengthSec).find((t) => t > 60)!;
      const covered = (after: number): boolean => {
        sim.townClock.timeSec = strike + after;
        h.wait(0.05);
        const { x, y, z } = sim.getLocalAgent().pos;
        h.cheatPlaceCivilian(x, z + 6);
        sim.perception.notice('shot', { x, y, z });
        h.wait(0.05);
        return sim.sandbox.eventLog.some((e) => e.text.includes('thunder covered'));
      };
      expect(!covered(0.8), 'between the flash and the clap a shot is heard as ever');
      expect(covered(THUNDER.delaySec + 0.5), 'under the clap it is not, and the game says so');
    },
  },
  {
    name: 'weather (#864): the car radio tells today\'s weather, and from the afternoon tomorrow\'s',
    run: (h) => {
      let eve = 3;
      while (weatherOn(eve) !== 'clear' || weatherOn(eve + 1) !== 'fog') eve++;
      const at = (hour: number, day: number) => createTownClock(DAY, (((hour - 6 + 24) % 24) / 24) * DAY, day);
      expect(forecast(at(12, eve)) === '', 'at noon on a clear day there is no news');
      expect(forecast(at(18, eve)).includes('tomorrow'), 'by evening the radio knows');
      expect(forecast(at(12, eve + 1)).includes('fog'), 'and next day says what is out there');
      const { sim } = h;
      sim.weatherPick = 'storm';
      sim.townClock.timeSec = 100;
      sim.getLocalVehicle()!.radio = 'off';
      h.wait(0.1);
      expect(sim.getSnapshot().radioSting === null, 'nobody hears it with the radio off');
      sim.carRadio.tune(1);
      h.wait(0.1);
      expect(sim.getSnapshot().radioSting?.includes('Storm'), `the radio should say so: ${sim.getSnapshot().radioSting}`);
    },
  },
];
