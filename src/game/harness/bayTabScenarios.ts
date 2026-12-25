import { HARBOR_CITY } from '../data/harborCity';
import { handOverCareer, receiveCareer, saveCareerToStorage, saveTownClock } from '../modes/economy';
import { BayTab, CLAIM_MS, HANDOVER_MS, type TabEnv } from '../net/bayTabs';
import { GameSimulation } from '../sim/simulation';
import { withSavedCareer } from './saveFixture';

/** One tab per save (#574), played by pretend tabs in a pretend browser with its own clock. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const flush = () => new Promise<void>((done) => setImmediate(done));

class Browser {
  now = 0;
  private timers: { at: number; run: () => void }[] = [];
  private tabs: Tab[] = [];
  private holder: { tab: Tab; lose: () => void } | null = null;
  private queue: { tab: Tab; grant: () => void }[] = [];

  constructor(readonly locks: 'work' | 'missing' | 'refuse') {}

  open(): Tab {
    const tab = new Tab(this);
    this.tabs.push(tab);
    return tab;
  }

  /** Closed or crashed: the page is told nothing, and the browser frees its lock */
  close(tab: Tab): void {
    this.tabs = this.tabs.filter((t) => t !== tab);
    this.queue = this.queue.filter((q) => q.tab !== tab);
    if (this.holder?.tab === tab) this.free();
  }

  at(ms: number, run: () => void): void {
    this.timers.push({ at: this.now + ms, run });
  }

  async run(ms: number): Promise<void> {
    const end = this.now + ms;
    await flush();
    for (;;) {
      this.timers.sort((a, b) => a.at - b.at);
      if (!this.timers.length || this.timers[0].at > end) break;
      const timer = this.timers.shift()!;
      this.now = timer.at;
      timer.run();
      await flush();
    }
    this.now = end;
  }

  send(from: Tab, data: unknown): void {
    for (const tab of this.tabs) if (tab !== from) tab.receive(() => tab.channel.onmessage?.call(tab.channel as BroadcastChannel, { data } as MessageEvent));
  }

  private free(): void {
    this.holder = null;
    this.queue.shift()?.grant();
  }

  request(tab: Tab, options: LockOptions, hold: LockGrantedCallback<void>): Promise<void> {
    if (this.locks === 'refuse') return Promise.reject(new DOMException('no', 'SecurityError'));
    return new Promise((done, fail) => {
      const abort = () => fail(new DOMException('gone', 'AbortError'));
      const grant = () => {
        const mine = { tab, lose: () => tab.receive(abort) };
        this.holder = mine;
        void Promise.resolve(hold({ name: '', mode: 'exclusive' })).then(() => {
          done();
          if (this.holder === mine) this.free();
        });
      };
      if (options.steal) {
        this.holder?.lose();
        grant();
      } else if (!this.holder) grant();
      else if (options.ifAvailable) void Promise.resolve(hold(null)).then(() => done());
      else {
        const waiting = { tab, grant };
        this.queue.push(waiting);
        options.signal?.addEventListener('abort', () => {
          if (!this.queue.includes(waiting)) return;
          this.queue = this.queue.filter((q) => q !== waiting);
          abort();
        });
      }
    });
  }
}

class Tab {
  readonly channel: NonNullable<TabEnv['channel']>;
  readonly bay: BayTab;
  playing = false;
  /** What happened to it: 'saved' or 'stopped' */
  ended = '';
  got: string | null | undefined;
  private asleep: (() => void)[] | null = null;

  constructor(private readonly browser: Browser) {
    this.channel = { onmessage: null, postMessage: (data: unknown) => browser.send(this, structuredClone(data)) };
    this.bay = new BayTab('test', {
      locks: browser.locks === 'missing' ? undefined : { request: ((_: string, options: LockOptions, hold: LockGrantedCallback<void>) => browser.request(this, options, hold)) as LockManager['request'] },
      channel: this.channel,
      now: () => browser.now,
      wait: (ms) => new Promise((done) => browser.at(ms, done)),
    });
  }

  receive(run: () => void): void {
    if (this.asleep) this.asleep.push(run);
    else run();
  }

  sleep(): void {
    this.asleep = [];
  }

  wake(): void {
    const missed = this.asleep ?? [];
    this.asleep = null;
    for (const run of missed) run();
  }

  /** What the page does once the save is its own */
  play(money = ''): void {
    this.playing = true;
    this.bay.whenMoved((save) => {
      expect(this.playing, 'a tab was stopped twice');
      this.playing = false;
      this.ended = save ? 'saved' : 'stopped';
      return save ? money : null;
    });
  }

  async claim(): Promise<boolean> {
    const pending = this.bay.claim();
    await this.browser.run(CLAIM_MS);
    return pending;
  }
}

/** The same rules with and without the browser's locks */
const both = (name: string, run: (browser: () => Browser) => Promise<void>) =>
  (['work', 'missing', 'refuse'] as const).map((locks) => ({
    name: `one tab per bay (#574): ${name} [locks ${locks}]`,
    run: () => run(() => new Browser(locks)),
  }));

export const bayTabScenarios: { name: string; run: () => void | Promise<void> }[] = [
  ...both('a second tab is refused until the first is gone', async (make) => {
    const browser = make();
    const a = browser.open();
    expect(await a.claim(), 'the first tab should play');
    a.play();
    const b = browser.open();
    expect(!(await b.claim()), 'the second tab started a second game on the save');
    expect(a.playing, 'asking must not stop the first tab');
    browser.close(a); // closed, crashed or reloaded: it never says goodbye
    expect(await browser.open().claim(), 'a dead tab locked the player out');
  }),
  ...both('two tabs opened at the same moment: exactly one plays', async (make) => {
    for (let i = 0; i < 30; i++) { // the tabs' random ids settle it, so try many orders
      const browser = make();
      const claims = [browser.open(), browser.open(), browser.open()].map((t) => t.bay.claim());
      await browser.run(3000);
      const playing = (await Promise.all(claims)).filter(Boolean).length;
      expect(playing === 1, `exactly one tab should play, not ${playing}`);
    }
  }),
  ...both('taking over: the old tab saves and stops before the new one starts, both ways', async (make) => {
    const browser = make();
    const a = browser.open();
    await a.claim();
    a.play('$3,200');
    const b = browser.open();
    await b.claim();
    const take = b.bay.take().then(() => {
      expect(!a.playing && a.ended === 'saved', 'the new tab started before the old one had saved');
      b.got = b.bay.handed;
      b.play('$5,000');
    });
    await browser.run(3000);
    await take;
    expect(b.got === '$3,200', `the new tab should get what the old one saved: ${b.got}`);
    browser.close(a); // "Bring it back here" reloads the page
    const again = browser.open();
    const back = again.bay.take();
    await browser.run(3000);
    expect((await back, again.bay.handed) === '$5,000' && b.ended === 'saved', 'the first tab could not take the game back');
  }),
  ...both('taking over a tab that was closed meanwhile is quick', async (make) => {
    const browser = make();
    const a = browser.open();
    await a.claim();
    a.play();
    const b = browser.open();
    await b.claim();
    browser.close(a);
    let done = false;
    void b.bay.take().then(() => { done = b.bay.handed === null; });
    await browser.run(CLAIM_MS + 200);
    expect(done, 'the button hung on a tab that is gone');
  }),
  ...both('a tab that never answers is stopped, and may not save when it wakes', async (make) => {
    const browser = make();
    const a = browser.open();
    await a.claim();
    a.play('old money');
    const b = browser.open();
    await b.claim();
    a.sleep();
    const take = b.bay.take();
    await browser.run(HANDOVER_MS - 500);
    let settled = false;
    void take.then(() => { settled = true; });
    await flush();
    // Without locks a silent tab looks like a closed one, so there's nothing to wait for
    expect(!settled || browser.locks !== 'work', 'it gave up on the old tab too early');
    await browser.run(3000);
    await take;
    expect(b.bay.handed === null, 'nothing was handed over');
    b.play();
    a.wake();
    await browser.run(100);
    expect(!a.playing && a.ended === 'stopped', `the woken tab must stop without saving: ${a.ended || 'still playing'}`);
    expect(b.playing, 'the woken tab stopped the new one');
  }),
  ...both('taking the game back as the page loads works when the other tab is gone', async (make) => {
    const browser = make();
    const a = browser.open();
    const take = a.bay.take().then(() => a.play());
    await browser.run(CLAIM_MS + 200);
    expect(a.playing, 'nobody else is playing, so it should start');
    await take;
  }),
  ...both('a tab still building the town hands over once it is ready', async (make) => {
    const browser = make();
    const a = browser.open();
    await a.claim();
    const b = browser.open();
    await b.claim();
    const take = b.bay.take();
    await browser.run(2000);
    a.play('ready');
    await browser.run(2500);
    await take;
    expect(b.bay.handed === 'ready' && a.ended === 'saved', 'the starting tab never handed over');
  }),
  ...both('two tabs press the button together: one plays, with the latest save', async (make) => {
    const browser = make();
    const a = browser.open();
    await a.claim();
    a.play('1');
    const others = [browser.open(), browser.open()];
    for (const t of others) await t.claim();
    for (const t of others) void t.bay.take().then(() => { t.got = t.bay.handed; t.play(`${t.got}+`); });
    await browser.run(HANDOVER_MS * 2);
    const playing = others.filter((t) => t.playing);
    expect(!a.playing && playing.length === 1, `${playing.length} tabs are playing`);
    expect(playing[0].got === '1+', `the last tab should carry on from the one before it: ${playing[0].got}`);
  }),
  {
    name: 'one tab per bay (#574): a browser with neither locks nor channels just plays',
    run: async () => {
      const bay = new BayTab('test', { now: () => 0, wait: () => Promise.resolve() });
      expect(await bay.claim(), 'nothing to ask, so it should play');
    },
  },
  {
    name: 'one tab per bay (#574): the money moves with the game, and the old tab can never save again',
    run: () => withSavedCareer(() => {
      const open = () => new GameSimulation('bay-tab', undefined, HARBOR_CITY, 'bay-tab', 1);
      const a = open();
      saveCareerToStorage(a.career);
      const before = localStorage.getItem('harbor_heat_save_v1:bay-tab')!;
      a.career.cleanCash += 3200;
      const cash = a.career.cleanCash;
      const save = handOverCareer(a.career);
      localStorage.setItem('harbor_heat_save_v1:bay-tab', before); // a browser may show the new tab an old copy
      receiveCareer('bay-tab', save);
      const b = open();
      expect(b.career.cleanCash === cash, `the $3,200 is gone: ${b.career.cleanCash}`);
      b.career.cleanCash += 50;
      saveCareerToStorage(b.career);
      a.career.cleanCash = 1;
      saveCareerToStorage(a.career);
      a.career.townClock = { timeSec: 1, day: 99 } as never;
      saveTownClock(a.career);
      const after = open().career;
      expect(after.cleanCash === cash + 50 && after.townClock?.day !== 99, 'the old tab wrote over the save');
      receiveCareer('bay-tab', null);
      expect(open().career.cleanCash === cash + 50, 'nothing handed over must leave the save alone');
    }),
  },
];
