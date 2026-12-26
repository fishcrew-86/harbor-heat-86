import { wantsJoinScreen } from './game/modes/joining';
import { BayTab, reloadedToTake } from './game/net/bayTabs';
import { JoinScreen } from './game/render/joinScreen';

/** Two frames on, the join screen has been drawn. A hidden tab draws nothing, so don't wait for it. */
const drawn = () => new Promise<void>((done) => {
  requestAnimationFrame(() => requestAnimationFrame(() => done()));
  setTimeout(done, 200);
});

async function boot(container: HTMLElement): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  let join = wantsJoinScreen(params, navigator.webdriver) ? new JoinScreen(document.body) : undefined;
  try {
    const takeBack = reloadedToTake();
    if (takeBack) join?.start();
    if (join) await drawn(); // building the town blocks the page for a while
    const { careerProfile, mountHarborHeatGame, receiveCareer } = await import('./game');
    // The town is built from these. Any that won't load in time show their code-built shape instead.
    const { loadArtModels } = await import('./game/render/artModels');
    const models = loadArtModels((done, total) => join?.loading(done / total));
    // One tab per save (#574): nothing reads or writes it until it's ours
    const profile = careerProfile(params);
    const bay = new BayTab(profile);
    if (takeBack || !(await bay.claim())) {
      if (!takeBack) {
        join ??= new JoinScreen(document.body);
        await join.ask('taken');
      }
      await models; // the other tab plays on until this one is nearly ready
      await bay.take();
    }
    await models;
    if (join) await drawn();
    receiveCareer(profile, bay.handed);
    mountHarborHeatGame(container, join, bay);
  } catch (err) {
    join?.fail();
    throw err;
  }
}

const container = document.getElementById('app');
if (container) void boot(container);
