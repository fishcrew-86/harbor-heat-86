import {
  IDLE_OBJ_HIDE_SEC,
  formatBannerHeadline,
  formatMinimalPrompt,
  formatRentFooter,
  formatSlotLabel,
  shouldShowCornerMinimap,
  shouldShowIdleObjective,
  shouldShowOnFootHealth,
} from '../render/hudMinimal';
import type { AgentHarness } from './agentHarness';

class AssertionFailed extends Error {}
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new AssertionFailed(msg);
}

export const minimalHudScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'minimal-hud: idle objective collapses after boot window and immediately for returning players',
    run: () => {
      expect(IDLE_OBJ_HIDE_SEC === 8, `expected IDLE_OBJ_HIDE_SEC=8, got ${IDLE_OBJ_HIDE_SEC}`);
      expect(shouldShowIdleObjective(0) === true, 'first-time player sees idle hint at t=0');
      expect(shouldShowIdleObjective(7.9) === true, 'first-time player sees idle hint before 8s');
      expect(shouldShowIdleObjective(8) === false, 'idle hint hides at 8s');
      expect(shouldShowIdleObjective(0, 2) === false, 'returning player hides idle hint immediately');
    },
  },
  {
    name: 'minimal-hud: on-foot health bar hides when safe and full, reappears on damage, heat or mask',
    run: () => {
      expect(shouldShowOnFootHealth(100, 0, false) === false, 'full safe HP hides bar');
      expect(shouldShowOnFootHealth(99, 0, false) === true, 'damaged HP shows bar');
      expect(shouldShowOnFootHealth(100, 1, false) === true, 'active heat shows bar');
      expect(shouldShowOnFootHealth(100, 0, true) === true, 'masked player shows bar');
    },
  },
  {
    name: 'minimal-hud: corner minimap hides indoors except for fleet screen, and hides during placement or full map',
    run: () => {
      const base = {
        overlaysVisible: true,
        insideHideout: false,
        fleetScreenOpen: false,
        placementActive: false,
        fullMapOpen: false,
      };
      expect(shouldShowCornerMinimap(base) === true, 'visible outside in normal play');
      expect(shouldShowCornerMinimap({ ...base, overlaysVisible: false }) === false, 'hidden when overlays off');
      expect(shouldShowCornerMinimap({ ...base, insideHideout: true }) === false, 'hidden inside hideout');
      expect(shouldShowCornerMinimap({ ...base, insideHideout: true, fleetScreenOpen: true }) === true, 'stays visible for Fleet Screen inside hideout');
      expect(shouldShowCornerMinimap({ ...base, placementActive: true }) === false, 'hidden during placement mode');
      expect(shouldShowCornerMinimap({ ...base, fullMapOpen: true }) === false, 'hidden while full map open');
    },
  },
  {
    name: 'minimal-hud: banner, prompt, rent footer and slot formatting remove duplicate/contradictory text',
    run: () => {
      expect(formatBannerHeadline('BRIDGES LOCKED 2/3') === '2 BRIDGES CLOSED', 'bridge banner rewritten cleanly');
      expect(formatBannerHeadline('RAID ON Laundromat') === 'RAID ON Laundromat', 'other banners unchanged');

      expect(
        formatMinimalPrompt('[E] Small Printer · $23 inside', true) === '[E] Small Printer',
        'printer prompt strips duplicate $ when floating card is shown',
      );
      expect(
        formatMinimalPrompt('[E] Small Printer · $1,250 inside', false) === '[E] Small Printer · $1,250 inside',
        'printer prompt keeps $ when card is hidden',
      );
      expect(
        formatMinimalPrompt('Fishing · Wait for the bite…', false) === 'Fishing · Wait for the bite… · [E] Reel · Move Cancel',
        'fishing prompt adds reel and cancel cue',
      );
      expect(
        formatMinimalPrompt('[E] Cast · Harbor Rod', false) === '[E] Cast · Harbor Rod',
        'fishing cast prompt with [E] is unchanged',
      );

      expect(formatRentFooter(3000, true, true) === 'RENT PAUSED', 'paused wallet never also shows daily rent');
      expect(formatRentFooter(3000, true, false) === 'RENT PAUSED', 'paused compact wallet shows RENT PAUSED');
      expect(formatRentFooter(3000, false, true) === 'RENT $3,000/DAY', 'expanded active wallet shows daily rent');
      expect(formatRentFooter(3000, false, false) === null, 'compact active wallet omits daily rent');

      expect(formatSlotLabel('Hidden · Hold [X]') === 'Concealed', 'unmasked gun slot avoids cryptic Hidden · Hold [X]');
      expect(formatSlotLabel('12/36 · Pistol') === '12/36 · Pistol', 'visible weapon slot unchanged');
    },
  },
];
