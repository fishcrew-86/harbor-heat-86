import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { HARBOR_CITY } from '../data/harborCity';
import { loadSettings, saveSettings } from '../modes/settings';
import { GameSimulation } from '../sim/simulation';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const feedbackPolishScenarios: { name: string; run: () => void }[] = [
  {
    name: 'feedback-polish: live feedback SFX bank entries are registered with valid durations',
    run: () => {
      // Read source directly because sfxBank transitively imports .ogg assets handled by Vite.
      const src = readFileSync(resolve(process.cwd(), 'src/game/audio/sfxBank.ts'), 'utf8');
      for (const id of ['glass_rattle', 'cargo_thud', 'smooth_chime', 'taxi_jolt', 'taxi_smooth_fare', 'order_handoff'] as const) {
        const match = src.match(new RegExp(`${id}:\\s*\\{[\\s\\S]*?durationSec:\\s*([0-9.]+)`));
        expect(match, `Missing SFX entry: ${id}`);
        const dur = Number(match[1]);
        expect(dur > 0 && dur <= 1.5, `Unexpected durationSec for ${id}: ${dur}`);
      }
    },
  },
  {
    name: 'feedback-polish: screenShake setting defaults to 1, persists, and clamps invalid values',
    run: () => {
      const store = new Map<string, string>();
      const prev = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => { store.set(k, v); },
          removeItem: (k: string) => { store.delete(k); },
        },
      });
      try {
        expect(loadSettings().screenShake === 1, 'screenShake should default to 1');
        saveSettings({ ...loadSettings(), screenShake: 0.4 });
        expect(Math.abs(loadSettings().screenShake - 0.4) < 1e-6, 'screenShake should persist 0.4');
        store.set('hh-settings', JSON.stringify({ screenShake: 2.5 }));
        expect(loadSettings().screenShake === 1, 'screenShake above 1 should clamp to 1');
        store.set('hh-settings', JSON.stringify({ screenShake: -0.3 }));
        expect(loadSettings().screenShake === 0, 'screenShake below 0 should clamp to 0');
        store.set('hh-settings', JSON.stringify({ screenShake: 'bad' }));
        expect(loadSettings().screenShake === 1, 'non-numeric screenShake should fall back to 1');
      } finally {
        if (prev) Object.defineProperty(globalThis, 'localStorage', prev);
        else delete (globalThis as { localStorage?: unknown }).localStorage;
      }
    },
  },
  {
    name: 'feedback-polish: drainSfx returns queued ids and clears the queue',
    run: () => {
      const sim = new GameSimulation('feedback-polish', undefined, HARBOR_CITY, 'feedback-polish', 1);
      expect(sim.drainSfx().length === 0, 'queue should start empty');
      const queue = (sim as unknown as { pendingSfx: string[] }).pendingSfx;
      queue.push('glass_rattle', 'smooth_chime');
      const drained = sim.drainSfx();
      expect(drained.length === 2 && drained[0] === 'glass_rattle' && drained[1] === 'smooth_chime', `unexpected drained SFX: ${drained.join(',')}`);
      expect(sim.drainSfx().length === 0, 'queue should be empty after drainSfx()');
    },
  },
];
