import type { SfxDef } from './sfxBank';

const CLIPS = import.meta.glob('../../assets/sounds/canvas/*.ogg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

/** Cutting a canvas (#859), from recordings by art/sounds/canvas.py. With several takes, never the same one twice running. */
function clip(name: string, description: string, durationSec: number, bend = 0.05): SfxDef {
  const urls = Object.keys(CLIPS).filter((path) => new RegExp(`/${name}(_\\d)?\\.ogg$`).test(path)).sort().map((path) => CLIPS[path]);
  let takes: AudioBuffer[] = [], last = -1;
  return {
    description,
    durationSec,
    load: async (ctx) => {
      takes = await Promise.all(urls.map(async (url) => ctx.decodeAudioData(await (await fetch(url)).arrayBuffer())));
    },
    render: (ctx, out, t0) => {
      if (!takes.length) return; // still loading: silent rather than late
      last = (last + 1 + Math.floor(Math.random() * Math.max(1, takes.length - 1))) % takes.length;
      const src = ctx.createBufferSource();
      src.buffer = takes[last];
      src.playbackRate.value = 1 - bend + Math.random() * 2 * bend;
      src.connect(out);
      src.start(t0);
    },
  };
}

export const CANVAS_SFX: Record<string, SfxDef> = {
  canvas_cut: clip('cut', 'Heavy blades snipping through stiff canvas', 1.1, 0.03),
  canvas_paint: clip('paint', 'The blade off its line, tearing dry threads', 0.55),
  canvas_wood: clip('wood', 'The blade grinding along the wooden frame', 0.5),
  canvas_slash: clip('slash', 'The blade skids across the picture and lays it open', 0.55),
  canvas_strain: clip('strain', 'Canvas creaking on its tacks as someone pulls at it', 1.75),
  canvas_rip: clip('rip', 'A canvas torn out of its frame: loud and unmistakable', 1.4, 0.03),
  canvas_free: clip('free', 'The canvas comes away and flaps loose', 1.15, 0.03),
};
