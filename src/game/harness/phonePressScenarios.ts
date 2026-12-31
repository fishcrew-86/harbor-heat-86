import { BurnerPhone } from '../render/burnerPhone';
import type { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** Just enough of a page for the phone: it counts how often the buttons are rebuilt */
function withPage(run: (page: { root: HTMLElement; drawn: () => number; fire: (type: string) => void }) => void): void {
  const g = globalThis as unknown as Record<string, unknown>;
  const before = { window: g.window, document: g.document, setTimeout: g.setTimeout };
  const on = new Map<string, () => void>();
  const addEventListener = (type: string, fn: () => void) => { on.set(type, fn); };
  let drawn = 0;
  const part = { textContent: '', scrollTop: 0, dataset: {}, classList: { contains: () => false }, focus() {} };
  const root = {
    set innerHTML(_: string) { drawn++; },
    style: { setProperty() {} }, classList: { toggle() {} },
    setAttribute() {}, addEventListener, querySelector: () => part, querySelectorAll: () => [part],
  };
  Object.assign(g, { window: { addEventListener }, document: { activeElement: null }, setTimeout: (fn: () => void) => fn() });
  try {
    run({ root: root as unknown as HTMLElement, drawn: () => drawn, fire: (type) => on.get(type)?.() });
  } finally {
    for (const [key, value] of Object.entries(before)) if (value === undefined) delete g[key]; else g[key] = value;
  }
}

export const SCENARIOS: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'phone: a running raid timer never swaps the button under a pressed mouse',
    run: (h) => withPage(({ root, drawn, fire }) => {
      const nothing = () => {};
      const phone = new BurnerPhone(root, h.sim.city, { onAcceptFreight: nothing, onPayDebt: nothing, onPhoneMap: nothing, onTaxi: nothing, onCancelJob: nothing } as unknown as ConstructorParameters<typeof BurnerPhone>[2], nothing);
      const front = h.sim.city.frontBusinesses[0];
      h.sim.career.activeRaid = { frontId: front.id, frontName: front.name, x: front.x, z: front.z, timeRemainingSec: 50, active: true, stage: 'at_safe', working: true }; // the timer runs while police work the safe (#517)
      phone.open(h.sim.getSnapshot());
      const tick = () => { h.sim.career.activeRaid!.timeRemainingSec -= 1; phone.update(h.sim.getSnapshot()); };
      const opened = drawn();
      tick();
      expect(drawn() === opened + 1, 'the timer should count down on screen');
      for (const release of ['pointerup', 'pointercancel']) {
        const start = drawn();
        fire('pointerdown');
        tick();
        expect(drawn() === start, 'the buttons were rebuilt between press and release: the click is lost');
        fire(release);
        tick();
        expect(drawn() === start + 1, `the phone should update again after ${release}`);
      }
    }),
  },
];
