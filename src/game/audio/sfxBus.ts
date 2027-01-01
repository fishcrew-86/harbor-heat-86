/** What has to be heard over everything else: alarms and sirens (#805) */
const CRITICAL = new Set(['siren_wail', 'gem_bell', 'gem_beep']);
export const isCritical = (id: string) => CRITICAL.has(id);

/** -4 dB */
export const DUCKED = 10 ** (-4 / 20);
/** A cue this loud, or louder, pushes the rest all the way down; a faint far-off one hardly does */
const FULL_AT = 0.25;
/** Down at once, back gently (s) */
const DOWN = 0.03;
const UP = 0.18;

/** Two ways into `out`: critical cues go straight in, and everything else steps back a little while one sounds */
export class SfxBus {
  readonly critical: GainNode;
  readonly effects: GainNode;
  private until = -Infinity;
  private level = 1;

  constructor(private ctx: BaseAudioContext, out: AudioNode) {
    this.critical = ctx.createGain();
    this.effects = ctx.createGain();
    this.critical.connect(out);
    this.effects.connect(out);
  }

  /** A critical cue of `sec` seconds starts, `volume` loud where the player stands */
  duck(sec: number, volume = 1, time = this.ctx.currentTime): void {
    const level = 1 - (1 - DUCKED) * Math.max(0, Math.min(1, volume / FULL_AT));
    // one on top of another: the deeper and the longer of the two
    if (time >= this.until) this.level = 1;
    this.level = Math.min(this.level, level);
    this.until = Math.max(this.until, time + sec);
    const { gain } = this.effects;
    gain.cancelScheduledValues(time);
    gain.setTargetAtTime(this.level, time, DOWN);
    gain.setTargetAtTime(1, this.until, UP);
  }
}
