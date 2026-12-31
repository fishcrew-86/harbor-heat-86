import type { AgentHarness } from './agentHarness';

/** After an arrest: hands over exactly the bond and pays it, so the test goes on as a free player with the same cash */
export function leaveCell(h: AgentHarness): void {
  const cell = h.sim.career.custody?.cell;
  if (!cell) throw new Error('not in a cell');
  h.sim.career.cleanCash += cell.bond;
  h.wait(1); // the first moment takes no key
  h.press('interact');
  if (h.sim.career.custody?.cell) throw new Error('should be out on bond');
}
