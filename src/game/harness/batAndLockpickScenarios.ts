import { ITEM_TEMPLATES } from '../data/itemConfig';
import { BAT_RANGE, inBatCone, isBat } from '../sim/meleeBat';
import { CAR_ALARM_SEC, startCarLockpick, stepCarLockpick, strikeCarLockpick } from '../sim/carLockpick';
import type { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const batAndLockpickScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'baseball bat (#726): non-illicit fallback weapon, free locker spare, melee cone hit',
    run: (h) => {
      const tpl = ITEM_TEMPLATES.bat;
      expect(Boolean(tpl && !tpl.illicit && tpl.value === 50), 'bat should be non-illicit and priced at $50');
      expect(isBat('bat') && !isBat('cash_dirty'), 'isBat should identify bat items only');
      const me = h.sim.getLocalAgent();
      const ahead = { x: me.pos.x, y: me.pos.y, z: me.pos.z + 1.8 };
      const behind = { x: me.pos.x, y: me.pos.y, z: me.pos.z - 1.8 };
      expect(inBatCone(me.pos, 0, ahead, BAT_RANGE), 'target directly ahead should be in bat cone');
      expect(!inBatCone(me.pos, 0, behind, BAT_RANGE), 'target behind should not be in bat cone');

      h.sim.takeSpareBat(me);
      expect(me.slots.some((sid) => sid && h.sim.items.find((i) => i.id === sid)?.kind === 'bat'),
        'Hideout Tool Locker should grant a free spare Baseball Bat');
    },
  },
  {
    name: 'locked parked cars (#723): street cars spawn locked, 3-tumbler lockpick unlocks silently, miss triggers 30s alarm',
    run: (h) => {
      const streetCar = h.sim.vehicles.find((v) => v.id.startsWith('parked_'));
      expect(Boolean(streetCar && streetCar.locked), 'parked street cars should spawn locked');

      // 3 consecutive sweet-spot strikes unlock silently
      const lp = startCarLockpick(streetCar!);
      for (let i = 0; i < 3; i++) {
        lp.cursor = lp.targetCenter;
        const result = strikeCarLockpick(lp);
        expect(result === (i === 2 ? 'unlocked' : 'hit'), `expected ${i === 2 ? 'unlocked' : 'hit'} on tumbler ${i + 1}, got ${result}`);
      }

      // Missing the sweet spot triggers alarm
      const lpMiss = startCarLockpick(streetCar!);
      lpMiss.cursor = 0.01;
      expect(strikeCarLockpick(lpMiss) === 'alarm', 'missing sweet spot should trigger car alarm');

      // Oscillator stays bounded in [0, 1]
      stepCarLockpick(lpMiss, 2.0);
      expect(lpMiss.cursor >= 0 && lpMiss.cursor <= 1, `cursor out of bounds: ${lpMiss.cursor}`);
      expect(CAR_ALARM_SEC === 30, 'car alarm duration should be 30 seconds');
    },
  },
];
