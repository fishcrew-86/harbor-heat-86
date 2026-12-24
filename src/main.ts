import { crewKey, knownCode, saveCode, wantsJoinScreen } from './game/modes/joining';
import { CrewLink } from './game/net/crewLink';
import { JoinScreen, showEnded } from './game/render/joinScreen';

/** Two frames on, the join screen has been drawn. A hidden tab draws nothing, so don't wait for it. */
const drawn = () => new Promise<void>((done) => {
  requestAnimationFrame(() => requestAnimationFrame(() => done()));
  setTimeout(done, 200);
});

/** Whether this address is a crew server (`npm run crew`), or only the game's files */
async function hasCrewServer(params: URLSearchParams): Promise<boolean> {
  if (['solo', 'ws', 'room'].some((p) => params.has(p))) return false;
  try {
    const answer = await fetch(new URL('crew', document.baseURI), { signal: AbortSignal.timeout(5000) });
    return answer.ok && Number((await answer.json()).crew) > 0;
  } catch {
    return false;
  }
}

/** The crew code, then the server's welcome. A code that worked is remembered, and leaves the address bar. */
function joinCrew(join: JoinScreen, params: URLSearchParams): Promise<CrewLink> {
  const url = new URL('crew', document.baseURI);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return join.joinCrew(knownCode(window.location.hash), async (code, name) => {
    const link = await CrewLink.join({ url: url.href, code, name, key: crewKey(params.get('bay') ?? '') });
    saveCode(code);
    if (window.location.hash) history.replaceState(null, '', window.location.pathname + window.location.search);
    return link;
  });
}

async function boot(container: HTMLElement): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const join = wantsJoinScreen(params, navigator.webdriver) ? new JoinScreen(document.body) : undefined;
  try {
    if (join) await drawn(); // building the town blocks the page for a while
    const loading = import('./game');
    loading.catch(() => {}); // reported below; joining may take a while
    const crew = join && await hasCrewServer(params) ? await joinCrew(join, params) : undefined;
    const { mountHarborHeatGame } = await loading;
    if (crew) await drawn();
    let close = () => {};
    if (crew) {
      // it may already have ended while the town was being built
      crew.onEnd = (message) => setTimeout(() => {
        close();
        showEnded(document.body, message);
      });
    }
    close = mountHarborHeatGame(container, join, crew);
  } catch (err) {
    join?.fail();
    throw err;
  }
}

const container = document.getElementById('app');
if (container) void boot(container);
