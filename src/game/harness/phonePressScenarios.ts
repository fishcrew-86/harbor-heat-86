import { BurnerPhone, UNDO_SEC } from '../render/burnerPhone';
import type { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** Just enough of a page for the phone: it counts how often the buttons are rebuilt */
function withPage(run: (page: { root: HTMLElement; drawn: () => number; html: () => string; fire: (type: string) => void }) => void): void {
  const g = globalThis as unknown as Record<string, unknown>;
  const before = { window: g.window, document: g.document, setTimeout: g.setTimeout };
  const on = new Map<string, () => void>();
  const addEventListener = (type: string, fn: () => void) => { on.set(type, fn); };
  let drawn = 0, html = '';
  const part = { textContent: '', scrollTop: 0, dataset: {}, classList: { contains: () => false }, focus() {} };
  const root = {
    set innerHTML(page: string) { drawn++; html = page; },
    style: { setProperty() {} }, classList: { toggle() {} },
    setAttribute() {}, addEventListener, querySelector: () => part, querySelectorAll: () => [part],
  };
  Object.assign(g, { window: { addEventListener }, document: { activeElement: null }, setTimeout: (fn: () => void) => fn() });
  try {
    run({ root: root as unknown as HTMLElement, drawn: () => drawn, html: () => html, fire: (type) => on.get(type)?.() });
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
  {
    name: 'phone: a cancelled job can be taken back until the time is up or the phone closes',
    run: (h) => withPage(({ root, html }) => {
      const { sim } = h, c = sim.career, nothing = () => {};
      const job = (): { id: string } | null => c.activeFreightJob;
      let clock = 0, closes = 0;
      const phone = new BurnerPhone(root, sim.city, {
        onAcceptFreight: (i: number) => sim.hideoutAcceptFreightJob(i), onCancelJob: (kind: 'freight' | 'smuggle') => sim.cancelJob(kind),
        onPhoneMap: nothing, onTaxi: nothing, onStreetOrder: nothing, onTexts: nothing, onPayDebt: nothing,
      } as unknown as ConstructorParameters<typeof BurnerPhone>[2], () => { closes++; phone.closed(); });
      phone.now = () => clock;
      const press = (action: string) => root.onclick!({ target: { closest: () => ({ dataset: { action } }) } } as unknown as PointerEvent);
      const wait = (sec: number) => { clock += sec; phone.update(sim.getSnapshot()); };
      const start = () => { if (!job()) sim.hideoutAcceptFreightJob(0); phone.open(sim.getSnapshot()); press('Jobly'); return job()!.id; };

      const first = start();
      press('cancel-freight');
      expect(job()?.id === first && html().includes('data-action="undo"') && !closes, 'the job should wait while Undo is offered');
      press('undo');
      wait(UNDO_SEC + 1);
      expect(job()?.id === first && html().includes('cancel-freight'), 'Undo should keep the job, with its Cancel button back');

      press('cancel-freight');
      wait(UNDO_SEC - 1);
      expect(job(), 'there should be a second left');
      wait(1.1);
      expect(!job() && !html().includes('data-action="undo"'), 'the job should go when the time is up');

      start();
      press('cancel-freight');
      press('close');
      expect(!job(), 'closing the phone should make it final');

      const old = start();
      press('cancel-freight');
      press('freight-0');
      expect(job() && job()?.id !== old, 'taking a new run after a cancel should work at the first press');

      start();
      press('cancel-freight');
      sim.cancelJob('freight');
      sim.hideoutAcceptFreightJob(0);
      const next = job()!.id;
      wait(UNDO_SEC + 1);
      expect(job()?.id === next, 'a cancel must never take the job that came after');
    }),
  },
];
