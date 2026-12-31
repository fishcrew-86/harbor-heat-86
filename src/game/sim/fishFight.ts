/**
 * The fight with a hooked fish (#556). Pure and deterministic: the random source is passed in, and the renderer, the
 * sounds and the prompt all read the same state, so what the player sees is what the rules use.
 *
 * Tension is a share of the line's strength: above 1 the line wears and snaps, near 0 the hook works loose. Drag caps
 * how hard the fish can pull before line slips off the reel. Reeling adds load the drag can't take away.
 */
export type FishMove = 'run' | 'turn' | 'wrap' | 'dive' | 'headShake';
export type FightEnd = 'landed' | 'snapped' | 'threw' | 'spooled' | 'snagged';

export interface FightFish {
  /** How hard it pulls, as a share of the line's strength */
  power: number;
  /** Seconds of solid pressure it takes to tire it out */
  stamina: number;
  moves: readonly FishMove[];
  /** 1 = normal; higher tears off the hook sooner */
  softMouth: number;
}

export interface FightInput {
  reel: boolean;
  /** Change in rod angle this step (-1 = full left, 1 = full right) */
  swing: number;
  /** Change in drag this step (0 loose to 1 locked) */
  drag: number;
  /** Metres walked along the dock since the fight began, to the player's right */
  walked: number;
  /** The dock ends this way: -1 left, 1 right */
  blocked?: number;
}

/** Every move is announced this long before it bites */
export const TELL_SEC = 0.7;
export const SPOOL_M = 60;
const LAND_M = 1.6;
const REEL_LOAD = 0.3;
const REEL_SPEED = 3.4;
/** How far along the dock clears a line caught on a post */
export const WRAP_CLEAR_M = 1.6;
/** How far along the dock you can follow a fish, either way */
export const ROAM_M = 7;
const MOVE_SEC: Record<FishMove, number> = { run: 2.4, turn: 2.6, wrap: 5, dive: 3, headShake: 1.7 };

export class FishFight {
  tension = 0.2;
  drag = 0.5;
  /** -1 left to 1 right, as the player sees it */
  rod = 0;
  lineOut: number;
  /** 1 = fresh, 0 = beaten */
  stamina = 1;
  /** 1 = sound line, 0 = snapped */
  line = 1;
  /** 1 = firmly hooked, 0 = off */
  hook = 1;
  /** How deep a dive has got, 1 = into the rocks */
  depth = 0;
  age = 0;
  reeling = false;
  /** Line is slipping off the reel */
  slipping = false;
  /** side: which way it goes, -1 left or 1 right. from: where the player stood when it started */
  move: { kind: FishMove; age: number; side: number; from: number } | null = null;
  end: FightEnd | null = null;
  private rest = 0.8;
  /** Seconds left of dashing away from the dock */
  private bolt = 0;
  private idle = 0;

  /** `reel`: how fast this rod brings line in, next to the Harbor Rod */
  constructor(readonly fish: FightFish, distance: number, private roll: () => number, private readonly reel = 1) {
    this.lineOut = Math.max(LAND_M + 1, distance);
  }

  /** The move being made, once its warning is over */
  get active(): FishMove | null {
    return this.move && this.move.age >= TELL_SEC ? this.move.kind : null;
  }

  /** The player is giving the right answer to the current move */
  answered(input: Pick<FightInput, 'reel' | 'walked' | 'blocked'>): boolean {
    const m = this.move;
    if (!m) return true;
    if (m.kind === 'run') return !input.reel;
    if (m.kind === 'turn') return this.rod * m.side < -0.35;
    if (m.kind === 'wrap') return (input.walked - m.from) * m.side >= WRAP_CLEAR_M || input.blocked === m.side;
    if (m.kind === 'dive') return input.reel && this.drag >= 0.55;
    return !input.reel;
  }

  step(input: FightInput, dt: number): void {
    if (this.end) return;
    this.age += dt;
    this.reeling = input.reel;
    this.rod = clamp(this.rod + input.swing, -1, 1);
    this.drag = clamp(this.drag + input.drag, 0, 1);

    this.stepMove(input, dt);
    const move = this.active;
    const right = this.answered(input);
    const { power, stamina, softMouth } = this.fish;
    const vigour = 0.35 + 0.65 * this.stamina;

    let pull = power * 0.45 * vigour;
    if (move === 'run') pull += power * 0.75 * vigour;
    if (move === 'dive') pull += power * 0.4 * vigour;
    if (move === 'turn') pull += power * (right ? 0.1 : 0.45) * vigour;
    if (move === 'wrap') pull += power * 0.15;
    if (move === 'headShake') pull += power * (0.2 + 0.25 * Math.sin(this.age * 28));

    const slipAt = 0.15 + 0.95 * this.drag;
    this.slipping = pull > slipAt;
    const wanted = Math.min(pull, slipAt) + (input.reel ? REEL_LOAD : 0);
    this.tension += (wanted - this.tension) * Math.min(1, dt * 7);

    // line in and out
    const out = this.slipping ? (pull - slipAt) * 9 + (move === 'run' ? 1.5 : 0) : 0;
    const held = move === 'run' && !this.slipping ? 0.6 : 0;
    const gain = input.reel && !this.slipping ? REEL_SPEED * this.reel * clamp(1 - pull * 0.95, 0.12, 1) : 0;
    this.bolt = Math.max(0, this.bolt - dt);
    this.lineOut += this.bolt > 0 ? 5 * dt : (out + held - gain) * dt;

    // tiring: pressure does it, a move left unanswered gives it back
    if (move === 'turn' && !right) this.stamina = Math.min(1, this.stamina + 0.07 * dt);
    else this.stamina = Math.max(0, this.stamina - ((0.35 + this.tension) * (move === 'run' ? 1.5 : 1) * dt) / stamina);

    // too tight
    if (this.tension > 1) this.line -= (this.tension - 1) * 3.2 * dt + 0.12 * dt;
    if (move === 'wrap' && !right) this.line -= (0.1 + 0.16 * this.tension) * dt;
    // too slack, or shaken while under load
    const slack = this.tension < 0.09 + 0.05 * power;
    if (slack && this.age > 1.5) this.hook -= 0.3 * softMouth * dt;
    if (move === 'headShake') this.hook -= (right ? 0.04 : 0.65) * softMouth * dt;
    if (softMouth > 1 && this.tension > 0.55) this.hook -= (this.tension - 0.55) * 0.6 * softMouth * dt;
    // a hook nobody pulls on works itself loose
    this.idle = input.reel ? 0 : this.idle + dt;
    if (this.idle > 5) this.hook -= 0.15 * dt;
    // into the rocks
    if (move === 'dive') this.depth += (right ? -0.35 : 0.42) * dt;
    else this.depth = Math.max(0, this.depth - 0.25 * dt);
    this.depth = Math.max(0, this.depth);

    if (this.line <= 0) this.end = 'snapped';
    else if (this.hook <= 0) this.end = 'threw';
    else if (this.lineOut >= SPOOL_M) this.end = 'spooled';
    else if (this.depth >= 1) this.end = 'snagged';
    else if (this.lineOut <= LAND_M) {
      // a fish with fight left sees the dock and bolts
      if (this.stamina < 0.4 || power < 0.4) this.end = 'landed';
      else {
        this.lineOut = LAND_M + 0.1;
        this.bolt = 0.9;
        if (!this.move) this.startAny(input.walked);
      }
    }
  }

  private start(kind: FishMove, walked: number) {
    let side = this.roll() < 0.5 ? -1 : 1;
    // a post is only fair on a side with dock left to walk
    if (kind === 'wrap' && walked * side > ROAM_M - WRAP_CLEAR_M - 0.4) side = -side;
    this.move = { kind, age: 0, side, from: walked };
  }

  private stepMove(input: FightInput, dt: number) {
    const m = this.move;
    if (m) {
      m.age += dt;
      const over = m.age >= TELL_SEC + MOVE_SEC[m.kind];
      const cleared = m.kind === 'wrap' && m.age > TELL_SEC && this.answered(input);
      if (over || cleared) {
        this.move = null;
        // tired fish rest longer
        this.rest = 0.9 + this.roll() * 1.2 + (1 - this.stamina) * 1.8;
      }
      return;
    }
    this.rest -= dt;
    if (this.rest <= 0 && this.stamina > 0.08) this.startAny(input.walked);
  }

  private startAny(walked: number) {
    const { moves } = this.fish;
    if (moves.length) this.start(moves[Math.min(moves.length - 1, Math.floor(this.roll() * moves.length))], walked);
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
