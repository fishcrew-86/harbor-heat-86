import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { HARBOR_CITY } from '../data/harborCity';
import { loadSettings, saveSettings } from '../modes/settings';
import { GameSimulation } from '../sim/simulation';
import { interfaceScale, INTERFACE_SIZES } from '../render/interfaceScale';
import { costMoney, menuClosed, menuOpened, purseMoves, setMenuFeel } from '../render/menuFeel';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const feedbackPolishScenarios: { name: string; run: () => void }[] = [
  {
    name: 'menu feel: every menu sound is in the bank and short',
    run: () => {
      const src = readFileSync(resolve(process.cwd(), 'src/game/audio/sfxBank.ts'), 'utf8');
      for (const id of ['ui_open', 'ui_close', 'ui_tap', 'ui_deny', 'ui_paid']) {
        const dur = Number(src.match(new RegExp(`${id}:\\s*\\{[\\s\\S]*?durationSec:\\s*([0-9.]+)`))?.[1]);
        expect(dur > 0 && dur <= 0.3, `${id} should be a short sound: ${dur}`);
      }
    },
  },
  {
    name: 'menu feel: menu sounds stay quiet when they are switched off',
    run: () => {
      const heard: string[] = [];
      setMenuFeel({ sounds: true, play: (id) => heard.push(id) });
      try {
        menuClosed();
        menuOpened(); // straight from one menu to the next is one sound
        expect(heard.join() === 'ui_open', `one menu to the next: ${heard.join()}`);
        setMenuFeel({ sounds: false });
        menuOpened();
        expect(heard.length === 1, 'switched off, nothing sounds');
      } finally {
        setMenuFeel({ sounds: true, play: () => {} });
      }
    },
  },
  {
    name: 'menu feel: only the money that moved is marked, and which way it went',
    run: () => {
      const before = { clean: 500, dirty: 200, bank: 0 };
      expect(purseMoves(before, before).length === 0, 'nothing moved');
      expect(JSON.stringify(purseMoves(before, { clean: 0, dirty: 200, bank: 500 })) === '[["clean","down"],["bank","up"]]', 'a deposit moves two');
      expect(!costMoney(before, { clean: 0, dirty: 200, bank: 500 }), 'a deposit costs nothing');
      expect(costMoney(before, { clean: 400, dirty: 200, bank: 0 }), 'buying something does');
    },
  },
  {
    name: 'interface size: 720p keeps the compact HUD, bigger windows scale it, and the panels keep their room',
    run: () => {
      expect(interfaceScale(1280, 720) === 1, '720p is the design size');
      expect(interfaceScale(1920, 1080) === 1.2, `1080p: ${interfaceScale(1920, 1080)}`);
      expect(interfaceScale(2560, 1440) === 1.6, `1440p: ${interfaceScale(2560, 1440)}`);
      expect(interfaceScale(3440, 1080) === 1.2, 'an ultrawide goes by its height');
      expect(interfaceScale(800, 600, 1.4) === 1, 'no room to grow in a small window');
      for (const { value } of INTERFACE_SIZES) for (const [w, h] of [[1024, 768], [1280, 720], [1920, 1080], [3840, 2160]]) {
        const scale = interfaceScale(w, h, Number(value));
        expect(scale > 0 && scale <= 2.4 && (scale <= 1 || w / scale >= 913), `${w}x${h} at ${value}: ${scale}`);
      }
    },
  },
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
