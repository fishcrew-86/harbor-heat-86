import { wantsJoinScreen } from './game/modes/joining';
import { JoinScreen } from './game/render/joinScreen';

/** Two frames on, the join screen has been drawn. A hidden tab draws nothing, so don't wait for it. */
const drawn = () => new Promise<void>((done) => {
  requestAnimationFrame(() => requestAnimationFrame(() => done()));
  setTimeout(done, 200);
});

async function boot(container: HTMLElement): Promise<void> {
  const join = wantsJoinScreen(new URLSearchParams(window.location.search), navigator.webdriver) ? new JoinScreen(document.body) : undefined;
  try {
    if (join) await drawn(); // building the town blocks the page for a while
    const { mountHarborHeatGame } = await import('./game');
    mountHarborHeatGame(container, join);
  } catch (err) {
    join?.fail();
    throw err;
  }
}

const container = document.getElementById('app');
if (container) void boot(container);
