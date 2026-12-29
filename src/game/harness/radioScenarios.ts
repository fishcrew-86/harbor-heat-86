import { RADIO_DIAL, RADIO_STATIONS, type RadioSetting } from '../data/radioStations';
import type { PeerStatePacket } from '../net/roomSync';
import { radioFrom } from '../audio/radioNearby';
import { HEARD_M, JUMP_SEC, nowPlaying, playRate, turnDial } from '../sim/carRadio';
import { validateClientMessage } from '../../../server/validators';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const LIST = [{ file: 'a', title: 'A', sec: 100 }, { file: 'b', title: 'B', sec: 50.5 }, { file: 'c', title: 'C', sec: 120 }];
const TOTAL = 270.5;

/** Puts the player at the wheel of the first parked car that is (or isn't) their own */
function drive(h: AgentHarness, own: boolean) {
  const car = h.sim.vehicles.find((v) => !v.driverId && v.isPersonalOwned === own && !v.impounded);
  expect(car, `a parked ${own ? 'personal' : 'street'} car should exist`);
  const me = h.sim.getLocalAgent();
  car.driverId = me.id;
  me.vehicleId = car.id;
  me.insideBuildingId = null;
  return car;
}

/** Two players in one room: packets and radio messages reach the other, as over the network */
function crew() {
  const hs = [new AgentHarness(), new AgentHarness()];
  hs.forEach((h, i) => {
    const net = h.sim.roomSync, other = hs[1 - i], name = `runner_${i}`;
    Object.defineProperty(net, 'peerId', { value: name });
    net.broadcastState = (packet) => {
      other.sim.roomSync.peers.set(name, structuredClone({ ...packet, name, peerId: name, ts: Date.now() }) as PeerStatePacket);
    };
    net.sendRadio = (driverId, setting) => { if (driverId === `runner_${1 - i}`) other.sim.carRadio.tunedBy(name, setting); };
  });
  return { driver: hs[0], rider: hs[1], tick: (sec: number) => { for (let t = 0; t < sec; t += 0.05) hs.forEach((h) => h.wait(0.05)); } };
}

export const SCENARIOS: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'radio: the clock alone decides the song, and the playlist wraps round (#404)',
    run: () => {
      const at = (sec: number) => { const p = nowPlaying(LIST, sec)!; return `${p.track.file}@${p.offsetSec}`; };
      expect(at(0) === 'a@0' && at(99.5) === 'a@99.5' && at(100) === 'b@0' && at(150.5) === 'c@0', 'songs should follow each other');
      expect(at(TOTAL) === 'a@0' && at(TOTAL * 40 + 110) === 'b@10', 'the playlist should start again after its last song');
      expect(at(270) === 'c@119.5', 'the last half second should still be the last song');
      expect(nowPlaying([], 10) === null, 'a station with no songs plays nothing');
    },
  },
  {
    name: 'radio: a slow game slows the song a little instead of skipping back (#404)',
    run: () => {
      for (const speed of [1, 0.9, 0.75]) { // 0.75: the clock at 15 frames a second
        let ahead = -0.6; // a slow start while the song loads
        for (let t = 0; t < 120; t += 0.05) {
          ahead += (playRate(ahead) - speed) * 0.05;
          expect(Math.abs(ahead) < JUMP_SEC, `at ${speed} speed the song jumped after ${t.toFixed(0)} s`);
        }
        if (speed === 1) expect(Math.abs(ahead) < 0.3 && playRate(ahead) === 1, `at full speed the song settled ${ahead.toFixed(2)} s off`);
      }
    },
  },
  {
    name: 'radio: every station has songs with distinct files and real lengths (#404)',
    run: () => {
      const all = Object.values(RADIO_STATIONS).flatMap((s) => s.tracks);
      for (const s of Object.values(RADIO_STATIONS)) expect(s.tracks.length >= 6, `${s.name} has ${s.tracks.length} songs, not 6 or more`);
      expect(new Set(all.map((t) => t.file)).size === all.length, 'no file should be used twice');
      expect(all.every((t) => t.sec > 30 && t.title), 'every song needs a title and a length');
    },
  },
  {
    name: 'radio: the dial steps both ways through every station and off (#404)',
    run: (h) => {
      const car = drive(h, false);
      const first = h.sim.carRadio.now()!.setting;
      expect(first !== 'off', 'a car nobody has tuned should be on a station');
      const heard = RADIO_DIAL.map(() => { h.press('radio_next'); return h.sim.carRadio.now()!.setting; });
      expect(new Set(heard).size === RADIO_DIAL.length && heard.at(-1) === first, `one turn went ${heard.join(', ')}`);
      h.press('radio_prev');
      expect(car.radio === turnDial(first, -1), 'back should undo forward');
      const me = h.sim.getLocalAgent();
      car.driverId = null;
      me.vehicleId = null;
      expect(h.sim.carRadio.now() === null, 'there is no radio on foot');
      h.press('radio_next');
      expect(car.radio === turnDial(first, -1), 'the dial should do nothing on foot');
    },
  },
  {
    name: 'radio: your own car keeps its station through a reload, off included (#404)',
    run: () => withSavedCareer(() => {
      const h = new AgentHarness({ seed: 7 });
      const car = drive(h, true);
      while (h.sim.carRadio.now()!.setting !== 'off') h.press('radio_next');
      h.sim.resetWorld();
      const after = drive(h, true);
      expect(after.id === car.id && after !== car, 'the same car should be back, freshly spawned');
      expect(h.sim.carRadio.now()!.setting === 'off', `the radio came back on ${h.sim.carRadio.now()!.setting}`);
      h.dispose();
    }),
  },
  {
    name: "radio: a passenger hears the driver's station and moment, and can change it for both (#404)",
    run: () => {
      const { driver, rider, tick } = crew();
      const car = drive(driver, false);
      rider.sim.townClock.timeSec = 200; // each player's own clock may differ: the driver's counts
      const me = rider.sim.getLocalAgent();
      me.pos = { x: car.pos.x + 1.8, y: car.pos.y, z: car.pos.z };
      const own = rider.sim.getLocalVehicle();
      if (own) own.driverId = null;
      me.vehicleId = null;
      me.insideBuildingId = null;
      for (const v of rider.sim.vehicles) if (!v.driverId) v.pos = { ...v.pos, x: v.pos.x + 60 };
      tick(0.2);
      expect(rider.sim.carRadio.now() === null, 'the radio should not be heard outside');
      rider.press('interact');
      tick(0.3);
      expect(rider.sim.rideAlong.ride, 'the friend should be riding');
      const both = () => [driver, rider].map((h) => h.sim.carRadio.now()!);
      let [a, b] = both();
      expect(a.setting === b.setting && Math.abs(a.sec - b.sec) < 0.5, `driver ${a.setting}@${a.sec}, passenger ${b.setting}@${b.sec}`);
      const next = turnDial(a.setting, 1);
      rider.press('radio_next');
      expect(rider.sim.carRadio.now()!.setting === next, 'the passenger should hear the change at once');
      tick(2);
      [a, b] = both();
      expect(a.setting === next && b.setting === next, `after the passenger tuned: driver ${a.setting}, passenger ${b.setting}`);
      const heard = rider.sim.roomSync.peers.get('runner_0')!;
      rider.sim.roomSync.peers.set('runner_0', { ...heard, radio: { setting: 'polka' as RadioSetting, sec: 1 } });
      expect(rider.sim.carRadio.now() === null, "a station this version doesn't have should be silent, not break");
      driver.sim.carRadio.tunedBy('stranger', 'off');
      driver.sim.carRadio.tunedBy('runner_1', 'polka' as RadioSetting);
      expect(driver.sim.carRadio.now()!.setting === next, 'only someone aboard may tune it, and only to a real station');
      driver.dispose();
      rider.dispose();
    },
  },
  {
    name: 'radio: step out and it plays on from the car, however far you walk, until the car is off (#659, #757)',
    run: (h) => {
      const car = drive(h, false);
      const aboard = h.sim.carRadio.now()!;
      expect(h.sim.carRadio.outside() === null, 'aboard, it is heard from inside only');
      const me = h.sim.getLocalAgent();
      const stand = (m: number) => { me.pos = { ...car.pos, x: car.pos.x + m }; return h.sim.carRadio.outside(); };
      car.driverId = null;
      me.vehicleId = null;
      const out = stand(2)!;
      expect(out && out.from === car.id && out.setting === aboard.setting && Math.abs(out.sec - aboard.sec) < 0.1, 'the same song should go on where it was');
      car.radio = 'off';
      expect(stand(2) === null, 'a radio that is off stays off');
      car.radio = aboard.setting;
      expect(stand(HEARD_M - 1), 'it should carry down the street');
      expect(stand(HEARD_M + 1) === null, 'out of earshot it is lost in the street');
      expect(stand(100) === null && stand(2)?.from === car.id, 'walking away does not turn it off: back by the car it still plays');
      car.disabled = true;
      expect(stand(2) === null, 'a wrecked car is off, and so is its radio');
      car.disabled = false;
      expect(stand(2) === null, 'and it stays off');
    },
  },
  {
    name: 'radio: outside it is fainter and duller with distance, and on the side the car is (#659)',
    run: () => {
      const from = (x: number, walled = false) => radioFrom({ x, y: 0, z: 0 }, { position: { x: 0, y: 0, z: 0 }, rightX: 1, rightZ: 0, walled });
      const [near, mid, far] = [from(2), from(10), from(HEARD_M)];
      expect(near.level < 1 && near.level > mid.level && mid.level > 0 && far.level === 0, `levels ${near.level}, ${mid.level}, ${far.level}`);
      expect(near.cutoff > mid.cutoff && mid.cutoff < 20000, 'the bodywork and the distance take the treble');
      expect(from(10).pan > 0.5 && from(-10).pan < -0.5, 'it should come from where the car is');
      expect(from(5, true).level < from(5).level && from(5, true).cutoff < from(5).cutoff, 'a wall between takes more');
    },
  },
  {
    name: "radio: on foot you hear a friend's car go by, and your own dial leaves it alone (#659)",
    run: () => {
      const { driver, rider, tick } = crew();
      const car = drive(driver, false);
      const me = rider.sim.getLocalAgent();
      const own = rider.sim.getLocalVehicle();
      if (own) own.driverId = null;
      me.vehicleId = null;
      me.insideBuildingId = null;
      me.pos = { ...car.pos, x: car.pos.x + 6 };
      tick(0.2);
      const heard = rider.sim.carRadio.outside();
      expect(heard?.from === 'runner_0' && heard.setting === car.radio, `heard ${heard?.from} on ${heard?.setting}`);
      rider.press('radio_next');
      tick(0.2);
      expect(rider.sim.carRadio.outside()?.setting === car.radio && driver.sim.carRadio.now()!.setting === heard.setting, 'the dial does nothing from the pavement');
      me.pos = { ...me.pos, x: me.pos.x + HEARD_M };
      expect(rider.sim.carRadio.outside() === null, 'and it is gone once they are');
      driver.dispose();
      rider.dispose();
    },
  },
  {
    name: 'radio: the game server passes on the station and refuses a broken message (#404)',
    run: () => {
      const good = validateClientMessage({ type: 'radio', driverId: 'runner_0', setting: 'rock' });
      expect(good.ok && good.msg.type === 'radio' && good.msg.setting === 'rock', 'a turn of the dial should pass');
      expect(!validateClientMessage({ type: 'radio', driverId: 'runner_0', setting: '<b>' }).ok, 'a broken setting should be refused');
    },
  },
];
