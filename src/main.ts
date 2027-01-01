import { buildIn } from '../server/buildId';
import { crewKey, findCrewServer, knownCode, saveCode, spareCode, wantsJoinScreen } from './game/modes/joining';
import { BayTab, reloadedToTake } from './game/net/bayTabs';
import { CrewLink, JoinError } from './game/net/crewLink';
import { JoinScreen, showEnded } from './game/render/joinScreen';

/** Two frames on, the join screen has been drawn. A hidden tab draws nothing, so don't wait for it. */
const drawn = () => new Promise<void>((done) => {
  requestAnimationFrame(() => requestAnimationFrame(() => done()));
  setTimeout(done, 200);
});

/** Whether this address is a crew server (`npm run crew`), or only the game's files */
async function hasCrewServer(params: URLSearchParams): Promise<boolean> {
  if (['solo', 'ws', 'room'].some((p) => params.has(p))) return false;
  const found = await findCrewServer(() => fetch(new URL('crew', document.baseURI), { signal: AbortSignal.timeout(5000) }));
  // No answer isn't a no: somebody who has the code is asked to try again, not started on a new career alone
  return found ?? knownCode(window.location.hash) !== '';
}

/** The crew code, then the server's welcome. A code that worked is remembered, and leaves the address bar. */
function joinCrew(join: JoinScreen, params: URLSearchParams): Promise<CrewLink> {
  const url = new URL('crew', document.baseURI);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return join.joinCrew(knownCode(window.location.hash), async (code, name) => {
    const enter = async (tried: string) => {
      const link = await CrewLink.join({ url: url.href, code: tried, name, key: crewKey(params.get('bay') ?? ''), build: buildIn(document.head.innerHTML) });
      saveCode(tried);
      return link;
    };
    const link = await enter(code).catch((error) => {
      const spare = error instanceof JoinError && error.code === 'wrong_code' ? spareCode(code, window.location.hash) : null;
      if (!spare) throw error;
      return enter(spare);
    });
    if (window.location.hash) history.replaceState(null, '', window.location.pathname + window.location.search);
    return link;
  });
}

/** Browsers turn 3D graphics off after a driver update or crash, and in some settings. Nothing can be drawn then. */
function canDraw(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  gl?.getExtension('WEBGL_lose_context')?.loseContext(); // browsers allow only a few at a time
  return gl !== null;
}

async function boot(container: HTMLElement): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  let join = wantsJoinScreen(params, navigator.webdriver) ? new JoinScreen(document.body) : undefined;
  try {
    const takeBack = reloadedToTake();
    if (takeBack) join?.start();
    if (join) await drawn(); // building the town blocks the page for a while
    // Before joining: a crew server would give this browser a garage it can't use
    if (join && !canDraw()) {
      join.fail('This browser’s 3D graphics are off. Close every browser window and open it again. If that doesn’t help, turn on hardware acceleration in its settings.');
      return;
    }
    const loading = import('./game');
    loading.catch(() => {}); // reported below; joining may take a while
    // The town is built from these. Any that won't load in time show their code-built shape instead.
    const models = Promise.all([
      import('./game/render/artModels').then(({ loadArtModels }) => loadArtModels((done, total) => join?.loading(done / total))),
      import('./game/render/galleryShell').then(({ loadGalleryModel }) => loadGalleryModel()),
    ]);
    models.catch(() => {});
    const crew = join && await hasCrewServer(params) ? await joinCrew(join, params) : undefined;
    const { careerProfile, mountHarborHeatGame, receiveCareer } = await loading;
    if (crew) {
      await models;
      // The server lets a player in once, so it closes their other tab itself
      await drawn();
      let close = () => {};
      // it may already have ended while the town was being built
      crew.onEnd = (message) => setTimeout(() => {
        close();
        showEnded(document.body, message);
      });
      close = mountHarborHeatGame(container, join, crew);
      return;
    }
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
    mountHarborHeatGame(container, join, undefined, bay);
  } catch (err) {
    join?.fail();
    throw err;
  }
}

const container = document.getElementById('app');
if (container) void boot(container);
