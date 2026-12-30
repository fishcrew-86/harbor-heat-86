import { MAX_CASH_GIFT, type CashRefusal } from '../../../server/types';
import type { EventTone } from '../modes/sandbox';
import type { CareerEconomyState, CashGiftOut } from '../data/types';
import type { CashMessage } from '../net/roomSync';

/** What the prompt offers, smallest first; after these comes everything you have of that cash */
export const GIFT_STEPS = [100, 500, 1000, 5000] as const;
export const GIFT_ALL = GIFT_STEPS.length;
/** Gifts received that are remembered, in case the server offers one again */
const SAVED_GOT = 100;
/** After (re)connecting, the wait before asking about gifts never answered */
const ASK_AGAIN_SEC = 0.5;
/** A gift still unanswered is asked about this often: the line can drop and come back while the game is held in the menu */
const UNANSWERED_SEC = 5;

const usd = (n: number) => `$${n.toLocaleString('en-US')}`;
/** All of it, in whole dollars */
const everything = (have: number) => Math.min(Math.max(0, Math.floor(have)), MAX_CASH_GIFT);
const kindOf = (dirty: boolean) => (dirty ? 'Dirty Cash' : 'Clean Cash');
const WHY: Record<CashRefusal, (name: string) => string> = {
  far: (name) => `${name} wasn't close enough`,
  gone: (name) => `${name} isn't in town`,
  self: () => 'That was you',
};

interface Room {
  readonly peerId: string;
  /** Null when there is no crew server */
  readonly lootLine: 'open' | 'lost' | null;
  /** The crew code of the town we are in; null when there is no crew server */
  readonly crewCode: string | null;
  sendCash(msg: CashMessage): void;
}

export interface CashPrompt {
  friendId: string;
  friendName: string;
  /** Index into GIFT_STEPS, or GIFT_ALL */
  step: number;
  dirty: boolean;
  /** Shown for a capture, with no friend there: it stays up and gives nothing */
  staged?: boolean;
}

export interface CashPromptView extends CashPrompt {
  steps: { amount: number; affordable: boolean; all?: boolean }[];
  clean: number;
  dirtyCash: number;
}

/**
 * Handing a friend cash (#778). [F] beside a friend with an empty hand opens a small prompt; giving takes the cash out of
 * the wallet at once and asks the crew server, which passes it on or sends it back. Clean stays Clean, Dirty stays
 * Dirty. Both sides keep what is in flight in the career save, and each gift has one id, so a message heard twice, a
 * reload or a lost connection never pays a gift twice or loses it.
 */
export class CashGifts {
  prompt: CashPrompt | null = null;
  /** Said only once the save has it: sent at the end of the step */
  private outbox: CashMessage[] = [];
  private line: 'open' | 'lost' | null = null;
  /** Seconds until what the server never answered is asked again: by then it has heard where we are */
  private askAgainIn: number | null = null;
  /** What the server said before the first step: only then is a resumed session (#565) in place */
  private early: CashMessage[] | null = [];
  private count = 0;
  private readonly visit = Math.random().toString(36).slice(2, 8);

  constructor(
    private readonly room: Room,
    private readonly career: () => CareerEconomyState,
    private readonly say: (text: string, tone: EventTone) => void,
    private readonly save: () => void,
  ) {}

  private get book(): { out: CashGiftOut[]; got: string[] } {
    return (this.career().cashGifts ??= { out: [], got: [] });
  }

  /** What [F] does beside a friend with an empty hand */
  hint(friendName: string): string {
    return `[F] Give cash to ${friendName}`;
  }

  /** [F] beside a friend, with nothing in the hand you use */
  open(friend: { peerId: string; name: string }): void {
    const why = this.cantGive(friend.name);
    if (why) return this.say(why, 'info');
    const c = this.career();
    const dirty = c.cleanCash < GIFT_STEPS[0] && c.dirtyCash >= GIFT_STEPS[0];
    this.prompt = { friendId: friend.peerId, friendName: friend.name, step: 0, dirty };
  }

  /** For captures (`cheat cash_prompt=`): the prompt as it looks beside a friend */
  stage(friendName: string, step: number, dirty: boolean): void {
    this.prompt = { friendId: 'staged', friendName, step: 0, dirty, staged: true };
    this.pick(step);
  }

  close(): void {
    this.prompt = null;
  }

  pick(step: number): void {
    if (this.prompt && Number.isInteger(step) && step >= 0 && step <= GIFT_ALL) this.prompt.step = step;
  }

  /** Clean or Dirty */
  setDirty(dirty: boolean): void {
    if (this.prompt) this.prompt.dirty = dirty;
  }

  view(): CashPromptView | null {
    const p = this.prompt;
    if (!p) return null;
    const c = this.career();
    const have = p.dirty ? c.dirtyCash : c.cleanCash, all = everything(have);
    return { ...p, steps: [...GIFT_STEPS.map((amount) => ({ amount, affordable: have >= amount })), { amount: all, affordable: all >= 1, all: true }], clean: c.cleanCash, dirtyCash: c.dirtyCash };
  }

  /** Gives what the prompt says, or `amount` when given. True when the cash left your wallet. */
  give(amount?: number): boolean {
    const p = this.prompt;
    if (!p || p.staged) return false;
    const c = this.career();
    const have = p.dirty ? c.dirtyCash : c.cleanCash;
    const sum = amount ?? (p.step === GIFT_ALL ? everything(have) : GIFT_STEPS[p.step]);
    const why = this.cantGive(p.friendName) ?? (Number.isInteger(sum) && sum >= 1 && sum <= MAX_CASH_GIFT ? null
      : p.step === GIFT_ALL && amount === undefined ? `You have no ${kindOf(p.dirty)} to give.` : 'You can only give whole dollars.');
    if (why) {
      this.say(why, 'info');
      return false;
    }
    if (have < sum) {
      this.say(`Not enough ${kindOf(p.dirty)} on you: you have ${usd(Math.floor(have))}.`, 'info');
      return false;
    }
    if (p.dirty) c.dirtyCash -= sum;
    else c.cleanCash -= sum;
    const gift: CashGiftOut = { id: `${this.room.peerId}-${this.visit}-${++this.count}`, to: p.friendId, toName: p.friendName, amount: sum, dirty: p.dirty, town: this.room.crewCode! };
    this.book.out.push(gift);
    this.prompt = null;
    this.save();
    this.outbox.push(ask(gift));
    return true;
  }

  private cantGive(name: string): string | null {
    if (this.room.lootLine === 'open') return null;
    return this.room.lootLine ? 'No connection to the crew server. Try again when you are back.'
      : `Friends can only give each other cash in a crew server's town. ${name} keeps theirs, you keep yours.`;
  }

  /** Every step: the prompt shuts when the friend is gone, and what the server never answered is asked again on reconnect */
  step(friendNear: (peerId: string) => boolean, dt: number): void {
    const early = this.early ?? [];
    this.early = null;
    for (const msg of early) this.hear(msg);
    if (this.prompt && !this.prompt.staged && (!friendNear(this.prompt.friendId) || this.room.lootLine !== 'open')) this.prompt = null;
    const line = this.room.lootLine;
    if (line !== 'open') this.askAgainIn = null;
    else if (this.line !== 'open') this.askAgainIn = ASK_AGAIN_SEC;
    else if (this.askAgainIn === null && this.unanswered.length) this.askAgainIn = UNANSWERED_SEC;
    this.line = line;
    if (this.askAgainIn === null || (this.askAgainIn -= dt) > 0) return;
    this.askAgainIn = null;
    for (const gift of this.unanswered) this.outbox.push(ask(gift));
  }

  /** Asked in this town. Another town's server never heard of a gift and would send back cash the friend may already have. */
  private get unanswered(): CashGiftOut[] {
    return this.book.out.filter((g) => g.town === this.room.crewCode);
  }

  hear(msg: CashMessage): void {
    if (this.early) return void this.early.push(msg);
    const book = this.book;
    switch (msg.type) {
      case 'cash_sent': {
        const gift = book.out.find((g) => g.id === msg.id);
        if (!gift) return;
        book.out.splice(book.out.indexOf(gift), 1);
        this.save();
        this.say(`You gave ${gift.toName} ${usd(gift.amount)} ${kindOf(gift.dirty)}.`, 'gold');
        return;
      }
      case 'cash_refused': {
        const gift = book.out.find((g) => g.id === msg.id);
        if (!gift) return;
        book.out.splice(book.out.indexOf(gift), 1);
        const c = this.career();
        if (gift.dirty) c.dirtyCash += gift.amount;
        else c.cleanCash += gift.amount;
        this.save();
        this.say(`${WHY[msg.reason]?.(gift.toName) ?? 'It didn\'t go through'}: your ${usd(gift.amount)} ${kindOf(gift.dirty)} is back in your wallet.`, 'info');
        return;
      }
      case 'cash_gift': {
        const { gift } = msg;
        if (!book.got.includes(gift.id)) {
          const c = this.career();
          if (gift.dirty) c.dirtyCash += gift.amount;
          else c.cleanCash += gift.amount;
          book.got.push(gift.id);
          if (book.got.length > SAVED_GOT) book.got.shift();
          this.save();
          this.say(`${gift.fromName} gave you ${usd(gift.amount)} ${kindOf(gift.dirty)}.`, 'gold');
        }
        this.outbox.push({ type: 'cash_got', id: gift.id });
        return;
      }
    }
  }

  /** At the end of a step, after any save: only now may the server hear of it */
  confirm(): void {
    for (const msg of this.outbox.splice(0)) this.room.sendCash(msg);
  }

  /** Out of your wallet, not yet in theirs */
  get inFlight(): number {
    return this.book.out.reduce((sum, g) => sum + g.amount, 0);
  }
}

const ask = ({ id, to, amount, dirty }: CashGiftOut): CashMessage => ({ type: 'cash_give', gift: { id, to, amount, dirty } });
