import type { SfxDef } from './sfxBank';
import fitUrl from '../../assets/sounds/mask/mask_fit.ogg?url';
import onUrl from '../../assets/sounds/mask/mask_on.ogg?url';
import outUrl from '../../assets/sounds/mask/mask_out.ogg?url';

/** Mask sounds (#545), cut from public-domain cloth recordings by art/sounds/mask.py */
function clip(url: string, description: string, durationSec: number): SfxDef {
  let buffer: AudioBuffer | undefined;
  return {
    description,
    durationSec,
    load: async (ctx) => {
      buffer = await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
    },
    render: (ctx, out, t0) => {
      if (!buffer) return; // still loading: silent rather than late
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = 0.97 + Math.random() * 0.06;
      src.connect(out);
      src.start(t0);
    },
  };
}

export const MASK_SFX: Record<string, SfxDef> = {
  mask_out: clip(outUrl, 'A swish of the jacket as the mask comes out', 0.6),
  mask_on: clip(onUrl, 'Cloth dragged over the head', 0.85),
  mask_fit: clip(fitUrl, 'A light last tug as the mask settles', 0.45),
};
