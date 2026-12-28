import { HARBOR_CITY } from '../data/harborCity';
import {
  InteriorFogMap,
  layerOpacities,
  shouldShowPlace,
  shouldShowPlaceLabel,
} from '../render/mapLayers';
import type { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const mapOverhaulScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'map overhaul (#677): layer opacities separate surface, tunnels, and interior',
    run: () => {
      const surface = layerOpacities('surface');
      expect(surface.surface === 1 && surface.tunnels > 0 && surface.tunnels < 0.3 && surface.interior === 0,
        `unexpected surface opacities: ${JSON.stringify(surface)}`);
      const tunnels = layerOpacities('tunnels');
      expect(tunnels.tunnels === 1 && tunnels.surface > 0 && tunnels.surface < 0.35 && tunnels.interior === 0,
        `unexpected tunnels opacities: ${JSON.stringify(tunnels)}`);
      const interior = layerOpacities('interior');
      expect(interior.interior === 1 && interior.tunnels === 0 && interior.surface < 0.3,
        `unexpected interior opacities: ${JSON.stringify(interior)}`);
    },
  },
  {
    name: 'map overhaul (#677): overview zoom declutters markers and labels while preserving pins and zoom reveal',
    run: () => {
      // Overview zoom on surface hides secondary clutter & tunnel entrances
      expect(!shouldShowPlace('stunt', 1, 'surface', false), 'stunt jumps should be hidden at overview zoom');
      expect(!shouldShowPlace('fishing', 1, 'surface', false), 'fishing spots should be hidden at overview zoom');
      expect(!shouldShowPlace('tunnel', 1, 'surface', false), 'tunnel entrances should be hidden on surface overview');
      expect(shouldShowPlace('heist', 1, 'surface', false), 'heist targets should remain visible on surface overview');
      expect(shouldShowPlace('front', 1, 'surface', false), 'front businesses should remain visible on surface overview');
      // Pinned waypoints are always visible & labeled regardless of layer or zoom
      expect(shouldShowPlace('stunt', 1, 'surface', true) && shouldShowPlaceLabel('stunt', 1, 'surface', true),
        'pinned stunt jump should stay visible and labeled');
      expect(shouldShowPlace('fishing', 1, 'tunnels', true) && shouldShowPlaceLabel('fishing', 1, 'tunnels', true),
        'pinned fishing spot should stay visible and labeled even on tunnels layer');
      // Overview labels only show major landmarks to prevent text overlap
      expect(shouldShowPlaceLabel('heist', 1, 'surface', false), 'heist label should show at overview zoom');
      expect(shouldShowPlaceLabel('loan_shark', 1, 'surface', false), 'loan shark label should show at overview zoom');
      expect(!shouldShowPlaceLabel('front', 1, 'surface', false), 'front business label should defer until zoom-in');
      expect(!shouldShowPlaceLabel('freight', 1, 'surface', false), 'freight label should defer until zoom-in');
      // Zooming in reveals secondary places & labels
      expect(shouldShowPlace('stunt', 2, 'surface', false) && shouldShowPlaceLabel('stunt', 2, 'surface', false),
        'stunt jumps should appear and label when zoomed in');
      expect(shouldShowPlace('fishing', 2, 'surface', false) && shouldShowPlaceLabel('fishing', 2, 'surface', false),
        'fishing spots should appear and label when zoomed in');
      expect(shouldShowPlace('tunnel', 2.5, 'surface', false), 'tunnel entrances should appear on surface when zoomed close');
      // Tunnels layer isolates tunnel entrances
      expect(shouldShowPlace('tunnel', 1, 'tunnels', false) && shouldShowPlaceLabel('tunnel', 1, 'tunnels', false),
        'tunnel entrances should show and label on tunnels layer');
      expect(!shouldShowPlace('heist', 1, 'tunnels', false), 'heist targets should be hidden on tunnels layer');
      for (const kind of ['stunt', 'fishing', 'tunnel'] as const) {
        expect(shouldShowPlace(kind, 1, 'surface', false, true), 'matching ' + kind + ' should show at overview zoom');
      }
      expect(!shouldShowPlace('tunnel', 1, 'tunnels', false, false), 'exclude nonmatching tunnel entrances');
      expect(shouldShowPlace('tunnel', 1, 'tunnels', false, true), 'show matching entrances');
      expect(!shouldShowPlace('stunt', 1, 'tunnels', false, true), 'keep surface results off the tunnel layer');
      expect(shouldShowPlace('heist', 1, 'surface', true, false), 'a filter must not hide a pin');
      // Interior layer hides all city POIs
      expect(!shouldShowPlace('heist', 2, 'interior', false), 'city POIs should be hidden on interior layer');
    },
  },
  {
    name: 'map overhaul (#677): interior fog-of-war reveals rooms as the player explores',
    run: () => {
      const building = HARBOR_CITY.buildings.find((b) => b.interior && b.width >= 20 && b.depth >= 20);
      expect(Boolean(building), 'expected a large walkable building in HARBOR_CITY');
      const b = building!;
      const fog = new InteriorFogMap({ persist: false });
      expect(fog.exploredFraction(b) === 0, 'fresh building should start at 0% explored');

      const westCornerX = b.x - b.width * 0.42;
      const northCornerZ = b.z - b.depth * 0.42;
      const eastCornerX = b.x + b.width * 0.42;
      const southCornerZ = b.z + b.depth * 0.42;

      expect(fog.reveal(b, westCornerX, northCornerZ), 'first reveal inside building should mark new cells');
      const firstFraction = fog.exploredFraction(b);
      expect(firstFraction > 0 && firstFraction < 1, `expected partial exploration after entering, got ${firstFraction}`);
      expect(fog.isWorldPointRevealed(b, westCornerX, northCornerZ), 'player corner should be revealed');
      expect(!fog.isWorldPointRevealed(b, eastCornerX, southCornerZ), 'opposite corner should remain shrouded in fog');

      // Repeating the same spot adds no new cells
      expect(!fog.reveal(b, westCornerX, northCornerZ), 're-visiting identical position should not change fog');

      // Exploring the opposite corner increases exploredFraction and reveals it
      expect(fog.reveal(b, eastCornerX, southCornerZ), 'walking to far corner should reveal new cells');
      expect(fog.exploredFraction(b) > firstFraction, 'explored fraction should grow after moving to a new wing');
      expect(fog.isWorldPointRevealed(b, eastCornerX, southCornerZ), 'far corner should now be revealed');

      fog.clear(b.id);
      expect(fog.exploredFraction(b) === 0, 'clearing building fog should reset exploration to 0%');
    },
  },
];
