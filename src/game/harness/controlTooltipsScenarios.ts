import { ControlTooltipTracker, pickContextualTooltip, TIP_COOLDOWN_SEC, TIP_DISPLAY_SEC, type ControlTipId } from '../render/controlTooltips';
import type { SimSnapshot } from '../sim/simulation';
import type { AgentHarness } from './agentHarness';

/** First-time contextual tooltips for [H] controls (#678). Auto-discovered by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function baseSnap(h: AgentHarness): SimSnapshot {
  const snap = h.sim.getSnapshot();
  return {
    ...snap,
    screen: null,
    localVehicle: null,
    localAgent: {
      ...snap.localAgent,
      alive: true,
      masked: false,
      aiming: false,
      insideBuildingId: null,
      slots: [null, null, null],
      activeSlot: 0,
    },
    career: {
      ...snap.career,
      activeFreightJob: null,
      pinnedWaypoint: null,
      placeableInventory: [],
    },
    streetOrder: null,
    contextPrompt: null,
  };
}

export const controlTooltipsScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'control tooltips (#678): picks each contextual trigger once and returns null when a screen is open',
    run: (h) => {
      const snap = baseSnap(h);
      const seen = new Set<ControlTipId>();

      // Screen open suppresses tooltips
      expect(pickContextualTooltip({ ...snap, screen: { id: 'laptop', ref: 'x', name: 'Laptop', main: null, rest: null } }, seen, 20) === null, 'screen open must suppress tooltips');

      // Place inside hideout with placeable item
      const placeSnap: SimSnapshot = {
        ...snap,
        localAgent: { ...snap.localAgent, insideBuildingId: snap.career.activeHideoutId },
        career: { ...snap.career, placeableInventory: [{ id: 'p1', kind: 'shoebox', value: 100 }] },
      };
      expect(pickContextualTooltip(placeSnap, seen, 0)?.id === 'place', 'should suggest [B] inside hideout with placeable items');
      seen.add('place');
      expect(pickContextualTooltip(placeSnap, seen, 0) === null, 'already-seen tip must not repeat');

      // Hand slots when carrying 2+ items
      const slotsSnap: SimSnapshot = {
        ...snap,
        localAgent: { ...snap.localAgent, slots: ['a', 'b', null] },
      };
      expect(pickContextualTooltip(slotsSnap, seen, 0)?.id === 'hand_slots', 'should suggest [1-3] with 2+ items');
      seen.add('hand_slots');

      // Driving camera & radio
      const car = h.sim.vehicles[0];
      const driveSnap: SimSnapshot = { ...snap, localVehicle: { ...car, speed: 12 } };
      expect(pickContextualTooltip(driveSnap, seen, 0)?.id === 'drive_camera', 'should suggest [C] in a vehicle');
      seen.add('drive_camera');
      expect(pickContextualTooltip(driveSnap, seen, 0)?.id === 'radio', 'should suggest radio while moving fast');
      seen.add('radio');

      // Map when pinned
      const mapSnap: SimSnapshot = { ...snap, career: { ...snap.career, pinnedWaypoint: { label: 'Pin', x: 0, z: 0 } } };
      expect(pickContextualTooltip(mapSnap, seen, 0)?.id === 'map', 'should suggest [M] when a waypoint is pinned');
      seen.add('map');

      // Phone after 6s with no job
      expect(pickContextualTooltip(snap, seen, 7)?.id === 'phone', 'should suggest [P] after 6s idle');
      seen.add('phone');

      // Mask prompt
      const maskSnap: SimSnapshot = { ...snap, contextPrompt: 'Hold [X] Mask up to start' };
      expect(pickContextualTooltip(maskSnap, seen, 7)?.id === 'mask', 'should suggest [X] when mask prompt appears');
      seen.add('mask');

      // Help after 15s
      expect(pickContextualTooltip(snap, seen, 16)?.id === 'help', 'should suggest [H] after 15s');
    },
  },
  {
    name: 'control tooltips (#678): tracker enforces display duration, cooldown, and immediate dismissal',
    run: (h) => {
      const snap = baseSnap(h);
      const tracker = new ControlTooltipTracker([]);
      const first = tracker.update(snap, 7, false);
      expect(first?.id === 'phone', `expected phone tip at t=7, got ${first?.id}`);
      // Still visible mid-duration
      expect(tracker.update(snap, 7 + TIP_DISPLAY_SEC - 0.5, false)?.id === 'phone', 'tip stays visible during display window');
      // Blocked UI hides display without clearing
      expect(tracker.update(snap, 7 + 1, true) === null, 'blocked UI hides active tooltip');
      // After expiry, cooldown suppresses next tip
      expect(tracker.update(snap, 7 + TIP_DISPLAY_SEC + 0.1, false) === null, 'cooldown prevents immediate back-to-back tips');
      // After cooldown, help tip fires at t>=15
      const second = tracker.update(snap, Math.max(16, 7 + TIP_DISPLAY_SEC + TIP_COOLDOWN_SEC + 0.2), false);
      expect(second?.id === 'help', `expected help tip after cooldown, got ${second?.id}`);
      // markSeen dismisses immediately
      tracker.markSeen('help');
      expect(tracker.getActive() === null, 'markSeen should dismiss active tip immediately');
    },
  },
];
