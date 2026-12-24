import { mountHarborHeatGame } from './game';
import { loadArtModels } from './game/render/artModels';

const container = document.getElementById('app');
if (container) {
  // the city is built from these, so they come first; if any won't load, its code-built shape shows instead
  void loadArtModels().then(() => mountHarborHeatGame(container));
}
