import { PULL_SEC, SNIP_SEC, panelLayout, type Site } from '../sim/wirePanel';
import type { AgentHarness } from './agentHarness';

/** What every robbery with an alarm box keeps: enough to know which wires to cut. The Gem Exchange has no `def`. */
interface Boxed { state: { seed: number }; def?: { id: Site } }
export const wiresToCut = (store: Boxed): number[] => panelLayout(store.state.seed, store.def?.id ?? 'gem').targets;
/** Asks for all three, in order */
export const cutWires = (store: Boxed, ask: (act: { do: 'snip'; i: number }) => void): void => {
  for (const i of wiresToCut(store)) ask({ do: 'snip', i });
};
/** All three by key and mouse */
export const disarmBox = (h: AgentHarness, store: Boxed): void => {
  for (const place of wiresToCut(store)) workBox(h, place);
};

/** Standing at an alarm box: opens it, moves the cutters to a place along the bottom and cuts there, all by key and mouse */
export function workBox(h: AgentHarness, place: number): void {
  const { wires } = h.sim;
  if (!wires.box) h.wait(1 / 60, { interact: true });
  h.wait(0.1);
  for (let i = 0; i < 200 && wires.box && Math.abs(wires.hand - place) > 0.1; i++) h.wait(1 / 60, { lookDeltaX: Math.sign(place - wires.hand) * 6 });
  const byHand = wires.box?.byHand;
  h.wait(1 / 60, { fireSidearm: true, fireHeld: true });
  h.wait((byHand ? PULL_SEC : SNIP_SEC) + 0.1, { fireHeld: byHand });
  if (h.sim.wires.box?.alarm().cut) h.wait(1); // you watch it go dead, then step back
}
