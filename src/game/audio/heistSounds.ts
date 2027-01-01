import type { SfxDef } from './sfxBank';
import { drillTone, type DrillTake } from './drillSound';
import { DrillSounds } from './drillVoice';

/** Gem Exchange robbery sounds (#558), made with earshot from public-domain recordings: art/sounds/heist.py builds them */
const FILES = import.meta.glob<string>('../../assets/sounds/heist/*.ogg', { eager: true, query: '?url', import: 'default' });

const SOUNDS: Record<string, [description: string, durationSec: number]> = {
  gem_glass: ['A glass display case smashed, shards scattering', 1.2],
  gem_take: ['Jewelry swept into a pocket', 0.7],
  gem_bag: ['A loaded bag dropped or filled', 0.7],
  gem_drill: ['The drill running: overlapping takes make it continuous', 2.3],
  gem_drill_fit: ['The drill clamped onto the safe', 0.8],
  gem_drill_jam: ['The drill seizing up', 1.2],
  gem_safe_open: ["The safe's heavy door swinging open", 1.6],
  gem_safe_shut: ["The safe's door pushed shut", 1.2],
  gem_snip: ['Wire cutters closing on a wire', 0.4],
  gem_tie: ['A cable tie pulled tight', 0.5],
  gem_beep: ['One beep of the alarm counting down', 0.3],
  gem_bell: ['The alarm bell: overlapping takes make it continuous', 2.3],
  gem_hit: ['A bullet striking you', 0.4],
};

const takes: Partial<Record<DrillTake, AudioBuffer>> = {};
/** The drill's recording, once it has loaded: the stock one's, or a Tier 3 part's own (#24) */
export const drillRecording = (which: DrillTake) => takes[which];
const PART_TAKES = import.meta.glob<string>('../../assets/sounds/bench/drill_{purr,air}.ogg', { eager: true, query: '?url', import: 'default' });

const EFFECTS: Record<string, SfxDef> = Object.fromEntries(Object.entries(SOUNDS).map(([id, [description, durationSec]]): [string, SfxDef] => {
  const url = FILES[`../../assets/sounds/heist/${id}.ogg`];
  const steady = id === 'gem_drill' || id === 'gem_bell' || id === 'gem_beep';
  let buffer: AudioBuffer | undefined;
  return [id, {
    description,
    durationSec,
    load: async (ctx) => {
      if (url) buffer = await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
      if (id !== 'gem_drill') return;
      takes.stock = buffer;
      for (const which of ['purr', 'air'] as const) takes[which] = await ctx.decodeAudioData(await (await fetch(PART_TAKES[`../../assets/sounds/bench/drill_${which}.ogg`])).arrayBuffer());
    },
    render: (ctx, out, t0) => {
      if (!buffer) return; // still loading: silent rather than late
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      if (!steady) src.playbackRate.value = 0.96 + Math.random() * 0.08;
      src.connect(out);
      src.start(t0);
    },
  }];
}));

/** A drill left alone for 2 s, pushed to its limit by 8 s and held there, then let go of at 10 s: only to listen to */
const pushed: SfxDef = {
  description: 'The drill: 2 s alone, pushed from there to its limit at 8 s, let go at 10 s and cool by 14 s',
  durationSec: 15,
  load: EFFECTS.gem_drill.load,
  render: (ctx, out, t0) => {
    const voice = new DrillSounds(ctx, out, drillRecording);
    for (let t = 0; t < 15; t += 1 / 30) {
      const heat = t < 2 ? 0 : t < 10 ? Math.min(1, (t - 2) / 6) : Math.max(0, 1 - (t - 10) / 4);
      voice.step(t < 14.7 ? drillTone({ heat }) : null, 0.8, t0 + t);
    }
  },
};
export const HEIST_SFX: Record<string, SfxDef> = { ...EFFECTS, drill_pushed: pushed };
