import { mountHarborHeatGame } from './game';
import { loadArtModels } from './game/render/artModels';

const container = document.getElementById('app');
if (container) {
  // the city is built from these, so they come first; any that won't load in time show their code-built shape instead
  const line = document.createElement('div');
  line.setAttribute('role', 'status');
  line.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;color:#ffd9a0;font:600 20px system-ui,sans-serif;letter-spacing:.04em';
  const show = (done: number, total: number) => { line.textContent = `Loading Harbor City… ${Math.round((done / total) * 100)}%`; };
  show(0, 1);
  document.body.append(line);
  void loadArtModels(show).then(() => {
    line.remove();
    mountHarborHeatGame(container);
  });
}
