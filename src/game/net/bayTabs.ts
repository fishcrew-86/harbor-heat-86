/**
 * One tab per save (#574). Two tabs on the same bay would overwrite each other's money, so a tab claims the save before
 * it loads it, and hands it over when another tab asks.
 *
 * The browser's Web Locks hold the claim: they let go by themselves when a tab closes, crashes or reloads. They only
 * exist on https and localhost, so elsewhere the tabs ask each other over a BroadcastChannel. Nothing is ever written
 * down about who is playing, so a dead tab can't lock anyone out.
 */
type TabMessage = { from: string; to?: string } & (
  /** Without locks: is anyone playing this save? `since` settles two tabs asking at once */
  | { type: 'who'; since: number }
  | { type: 'here' }
  /** Without locks: I'm playing it now */
  | { type: 'mine' }
  /** Hand it over. After `by` the asker stops waiting, so it's too late to save */
  | { type: 'take'; by: number }
  | { type: 'moved'; save: string | null }
);

/** What the tabs need from the browser; tests bring their own */
export interface TabEnv {
  locks?: Pick<LockManager, 'request'>;
  channel?: Pick<BroadcastChannel, 'postMessage' | 'onmessage'>;
  now: () => number;
  wait: (ms: number) => Promise<void>;
}

/** A reloading tab's old page may need a moment to let go; a live tab answers well within it */
export const CLAIM_MS = 1000;
/** How long to wait for a tab to save and let go before playing without it. Building the town keeps a tab busy for seconds. */
export const HANDOVER_MS = 6000;
const ASK_AGAIN_MS = 500;
/** The lock can arrive just before the message with the save: how long to wait for one, and for a newer one */
const LATE_MS = 1000;
const NEWER_MS = 100;

function browserEnv(name: string): TabEnv {
  return {
    locks: navigator.locks,
    channel: typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel(name),
    now: () => Date.now(),
    wait: (ms) => new Promise((done) => setTimeout(done, ms)),
  };
}

export class BayTab {
  /**
   * What the tab before this one saved as it stopped, or null if it didn't hand over. Load this, not what storage shows:
   * a browser may not show one tab's writes to another right away.
   */
  handed: string | null = null;
  private readonly id = Math.random().toString(36).slice(2);
  private readonly name: string;
  private readonly env: TabEnv;
  private locks: TabEnv['locks'];
  private held = false;
  private lost = false;
  /** When this tab started asking who is playing */
  private askedAt = Infinity;
  private release: (() => void) | undefined;
  private answered = false;
  private onHanded: (() => void) | undefined;
  private stop: ((save: boolean) => string | null) | undefined;

  constructor(profile: string, env?: TabEnv) {
    this.name = `harbor-heat-save-${profile}`;
    this.env = env ?? browserEnv(this.name);
    this.locks = this.env.locks;
    if (this.env.channel) this.env.channel.onmessage = (e: MessageEvent<TabMessage>) => this.hear(e.data);
  }

  /** Claims the save. False: another tab is playing it. */
  async claim(): Promise<boolean> {
    this.handed = null; // anything heard before now is old
    if (this.locks) {
      const got = await this.lockWithin(CLAIM_MS);
      if (this.locks) return got;
    }
    return this.askAround();
  }

  /** Claims the save even if another tab is playing it. That tab saves first (see `handed`). */
  async take(): Promise<void> {
    const { now, wait } = this.env;
    this.handed = null;
    const free = (this.locks && (await this.lock({ ifAvailable: true }))) || (!this.locks && (await this.askAround()));
    if (free) return wait(NEWER_MS);
    const by = now() + HANDOVER_MS;
    const moved = new Promise<void>((done) => { this.onHanded = done; });
    if (this.handed !== null) this.onHanded?.();
    // Asked again until it's ours: the tab may still be starting up, or have just handed over to a third one
    let asking = true;
    void (async () => {
      while (asking && now() < by) {
        this.post({ type: 'take', by });
        await wait(ASK_AGAIN_MS);
      }
    })();
    if (this.locks) {
      const got = await this.lockWithin(HANDOVER_MS + ASK_AGAIN_MS);
      asking = false;
      if (got) {
        await Promise.race([moved, wait(LATE_MS)]);
        await wait(NEWER_MS);
      } else await this.lock({ steal: true });
    } else {
      await Promise.race([moved, wait(HANDOVER_MS + ASK_AGAIN_MS)]);
      asking = false;
      this.held = true;
      this.post({ type: 'mine' });
    }
    this.onHanded = undefined;
  }

  /**
   * `stop` runs once, when another tab takes the save: stop playing and never write it again. With `save` true, write it
   * one last time first and return it. Until this is set, the tab doesn't hand over.
   */
  whenMoved(stop: (save: boolean) => string | null): void {
    this.stop = stop;
    if (this.lost) stop(false);
  }

  private leave(save: boolean): string | null {
    this.held = false;
    this.lost = true;
    return this.stop?.(save) ?? null;
  }

  private hear(msg: TabMessage): void {
    if (msg.type === 'moved') {
      // With locks, whoever is next in line plays, not whoever this was meant for
      if (!this.locks && msg.to !== this.id) return;
      this.handed = msg.save;
      this.onHanded?.();
      return;
    }
    if (msg.to && msg.to !== this.id) return;
    if (msg.type === 'who') {
      const first = this.askedAt < msg.since || (this.askedAt === msg.since && this.id < msg.from);
      if (this.held || first) this.post({ type: 'here', to: msg.from });
      else if (this.askedAt !== Infinity) this.answered = true; // it was first, and may have missed that we asked
    } else if (msg.type === 'mine') {
      if (this.held) this.leave(false);
    } else if (msg.type === 'take') {
      if (!this.held || !this.stop || this.env.now() >= msg.by) return;
      this.post({ type: 'moved', to: msg.from, save: this.leave(true) });
      this.release?.();
    } else this.answered = true;
  }

  private post(msg: TabMessage extends infer M ? (M extends TabMessage ? Omit<M, 'from'> : never) : never): void {
    this.env.channel?.postMessage({ ...msg, from: this.id });
  }

  private lockWithin(ms: number): Promise<boolean> {
    const giveUp = new AbortController();
    void this.env.wait(ms).then(() => giveUp.abort());
    return this.lock({ signal: giveUp.signal });
  }

  private lock(options: LockOptions): Promise<boolean> {
    return new Promise((done) => {
      const hold = (lock: Lock | null) => new Promise<void>((free) => {
        if (!lock) {
          free();
          done(false);
          return;
        }
        this.held = true;
        this.release = free;
        done(true);
      });
      this.locks!.request(this.name, options, hold).catch((err: unknown) => {
        // AbortError: gave up waiting, or another tab took the lock from us. Anything else: locks don't work here.
        if ((err as Error)?.name !== 'AbortError') this.locks = undefined;
        if (this.held) this.leave(false);
        done(false);
      });
    });
  }

  private async askAround(): Promise<boolean> {
    this.answered = false;
    this.askedAt = this.env.now();
    this.post({ type: 'who', since: this.askedAt });
    if (this.env.channel) await this.env.wait(CLAIM_MS);
    this.askedAt = Infinity;
    if (this.answered) return false;
    this.held = true;
    this.post({ type: 'mine' }); // a tab too busy to answer stops when it hears this
    return true;
  }
}

const TAKE_KEY = 'hh-take-bay';

/** Reloads this tab and takes the save back as it starts */
export function reloadAndTake(): void {
  try {
    sessionStorage.setItem(TAKE_KEY, '1');
  } catch {
    // it will ask again after the reload
  }
  window.location.reload();
}

/** Whether this page load is that reload; true only once */
export function reloadedToTake(): boolean {
  try {
    const take = sessionStorage.getItem(TAKE_KEY) !== null;
    sessionStorage.removeItem(TAKE_KEY);
    return take;
  } catch {
    return false;
  }
}
