import { PULL_SEC, SNIP_SEC, panelLayout } from '../sim/wirePanel';
import type { AgentHarness } from './agentHarness';

/** What every robbery with an alarm box keeps: enough to know which wire is the telephone's */
interface Boxed { state: { seed: number } }
export const phoneWire = (store: Boxed): number => panelLayout(store.state.seed).phone;
export const cutPhone = (store: Boxed) => ({ do: 'snip' as const, i: phoneWire(store) });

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
