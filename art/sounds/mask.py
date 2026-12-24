"""Builds the mask sounds in src/assets/sounds/mask from public-domain recordings (#545).

    python art/sounds/mask.py <recordings> [<out>]      # needs numpy, scipy, soundfile and ffmpeg

Put these in <recordings> as <id>.ogg: the high quality previews from freesound.org, all CC0 1.0.
  495390  "Foley_Clothes_Jacket_Whoosh_Sequence_Stereo", Nox_Sound     138062  "sweatshirt_removal", daboy291
  188208  "fabric movement wool", Yuval                                496188  "Whoosh (Clothing Drag)", JonasTisell
"""
import os, subprocess, sys
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfiltfilt

SR = 48000
src = sys.argv[1]
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), '../../src/assets/sounds/mask')


def cut(rec, frm, to, db=0, high=110, low=None, fade_in=0.02, fade_out=0.08):
    """A recording from `frm` to `to` s, without the rumble under `high` Hz or the grit over `low` Hz, as loud as `db`"""
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(src, f'{rec}.ogg'), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'],
                         check=True, capture_output=True).stdout
    x = sosfiltfilt(butter(2, high, 'high', fs=SR, output='sos'), np.frombuffer(raw, np.float32).astype(float))
    if low:
        x = sosfiltfilt(butter(2, low, 'low', fs=SR, output='sos'), x)
    x = x[int(frm * SR):int(to * SR)].copy()
    a, b = int(fade_in * SR), int(fade_out * SR)
    x[:a] *= np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    x[-b:] *= np.cos(np.linspace(0, np.pi / 2, b)) ** 2
    return x / np.abs(x).max() * 10 ** (db / 20)


def write(name, peak, *layers):
    y = np.zeros(max(map(len, layers)))
    for x in layers:
        y[:len(x)] += x
    wav = os.path.join(out, f'{name}.wav')
    sf.write(wav, y / np.abs(y).max() * peak, SR)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-c:a', 'libvorbis', '-q:a', '5', '-map_metadata', '-1', wav[:-3] + 'ogg'], check=True)
    os.remove(wav)


write('mask_out', 0.3, cut(495390, 1.4, 2.0))
write('mask_on', 0.38, cut(138062, 1.27, 2.12, high=130, low=5000, fade_in=0.2, fade_out=0.06),
      cut(188208, 6.5, 7.35, db=-3, high=130, fade_in=0.2, fade_out=0.1))
write('mask_fit', 0.24, cut(496188, 0, 0.45, fade_out=0.2))
