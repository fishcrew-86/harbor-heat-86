import type { DrillTake, DrillTone, DrillVoice } from './drillSound';

/** How much of the recording is played before the next take starts under its tail */
const TAKE = 2;

/**
 * The drill at work, one overlapping take after another as before, but with its pitch and loudness following how hard it is
 * pushed from moment to moment (#798). Near its limit it starts to shudder.
 */
export class DrillSounds {
  private readonly out: GainNode;
  private readonly tone: BiquadFilterNode;
  private readonly shake: OscillatorNode;
  private readonly shudder: GainNode;
  private readonly live = new Set<AudioBufferSourceNode>();
  /** Seconds of the recording the current take has played, and when that was counted */
  private played = Infinity;
  private at = 0;
  private pace = 1;

  constructor(private readonly ctx: BaseAudioContext, to: AudioNode, private readonly take: (which: DrillTake) => AudioBuffer | undefined) {
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    const tremble = ctx.createGain();
    this.shake = ctx.createOscillator();
    this.shake.frequency.value = 13;
    this.shudder = ctx.createGain();
    this.shudder.gain.value = 0;
    this.shake.connect(this.shudder).connect(tremble.gain);
    this.shake.start();
    this.tone.connect(tremble).connect(this.out).connect(to);
  }

  /** `now` is given when it is drawn ahead of time, for a preview */
  readonly set: DrillVoice = (tone, loud) => this.step(tone, loud, this.ctx.currentTime);

  step(tone: DrillTone | null, loud: number, now: number): void {
    const on = tone !== null && loud > 0.001;
    this.out.gain.setTargetAtTime(on ? loud * tone.gain : 0, now, 0.05);
    if (!on) {
      this.played = Infinity;
      for (const src of this.live) src.stop(now + 0.3);
      this.live.clear();
      return;
    }
    this.played += (now - this.at) * this.pace;
    this.at = now;
    this.pace = tone.pace;
    this.tone.frequency.setTargetAtTime(Math.min(18000, tone.low), now, 0.05);
    this.shudder.gain.setTargetAtTime(tone.strain * 0.45, now, 0.1);
    for (const src of this.live) src.playbackRate.setTargetAtTime(tone.pace, now, 0.05);
    const buffer = this.take(tone.take);
    if (!buffer || this.played < TAKE) return;
    this.played = 0;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = tone.pace;
    src.connect(this.tone);
    src.onended = () => { this.live.delete(src); src.disconnect(); };
    this.live.add(src);
    src.start(now);
  }
}
