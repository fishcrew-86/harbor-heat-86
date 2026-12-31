"""Builds the canvas-cutting sounds in src/assets/sounds/canvas from public-domain recordings (#859).

    python art/sounds/canvas.py <recordings> [<out>]      # needs numpy, scipy, soundfile and ffmpeg

Put these in <recordings> as <id>.ogg: the high quality previews from freesound.org, all CC0 1.0.
  625653  "Heavy Scissors Cutting Leather", el_boss             378297  "tearing canvas.wav", 13GPanska_Langerova_Lucie
  844087  "fabric_tear_short_dry", perspektywa_tn               591527  "Cloth Rip Even Long", Rudmer_Rotteveel
  104013  "Wood Plank Scraping Close-Mic Long", RutgerMuller    536187  "Leather Creak / Stretching", IENBA
  870603  "Weird Sheet Rustle", CHallSmith                      138062  "sweatshirt_removal", daboy291
  495390  "Foley_Clothes_Jacket_Whoosh_Sequence_Stereo", Nox_Sound
"""
import os, subprocess, sys
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfiltfilt

SR = 48000
src = sys.argv[1]
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), '../../src/assets/sounds/canvas')
os.makedirs(out, exist_ok=True)


def cut(rec, frm, to, db=0, high=120, low=None, fade_in=0.01, fade_out=0.08, speed=1.0, at=0.0):
    """A recording from `frm` to `to` s, between `high` and `low` Hz, its peak at `db`, slowed or sped like a tape, `at` s in"""
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(src, f'{rec}.ogg'), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'],
                         check=True, capture_output=True).stdout
    x = sosfiltfilt(butter(2, high, 'high', fs=SR, output='sos'), np.frombuffer(raw, np.float32).astype(float))
    if low:
        x = sosfiltfilt(butter(2, low, 'low', fs=SR, output='sos'), x)
    x = x[int(frm * SR):int(to * SR)]
    x = np.interp(np.arange(0, len(x) - 1, speed), np.arange(len(x)), x)
    a, b = int(fade_in * SR), int(fade_out * SR)
    x[:a] *= np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    x[-b:] *= np.cos(np.linspace(0, np.pi / 2, b)) ** 2
    return np.concatenate([np.zeros(int(at * SR)), x / np.abs(x).max() * 10 ** (db / 20)])


def write(name, peak, *layers):
    y = np.zeros(max(map(len, layers)))
    for x in layers:
        y[:len(x)] += x
    wav = os.path.join(out, f'{name}.wav')
    sf.write(wav, y / np.abs(y).max() * peak, SR)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-c:a', 'libvorbis', '-q:a', '7', '-map_metadata', '-1', wav[:-3] + 'ogg'], check=True)
    os.remove(wav)


# Whole snips, blades sliding shut and biting off, so each plays out before the next: chopped shorter they turn to grit
for i, (t, u) in enumerate([(1.7, 2.5), (2.98, 3.96), (5.82, 6.8), (10.76, 11.84)]):
    write(f'cut_{i}', 0.6, cut(625653, t, u, high=140, fade_in=0.03, fade_out=0.14))
for i, (t, u) in enumerate([(0.3, 0.7), (2.72, 3.1), (3.74, 4.26)]):
    write(f'paint_{i}', 0.6, cut(844087, t, u, fade_in=0.006, fade_out=0.08))
for i, (t, speed) in enumerate([(0.18, 1.0), (0.2, 0.88), (0.24, 1.12)]):
    write(f'wood_{i}', 0.6, cut(104013, t, t + 0.42, speed=speed, fade_in=0.02, fade_out=0.12))
write('strain', 0.5, cut(536187, 1.2, 2.84, fade_in=0.04, fade_out=0.25))
write('slash', 0.8, cut(591527, 0, 0.42, fade_in=0.003, fade_out=0.12), cut(378297, 0.38, 0.92, db=-3, fade_in=0.004, fade_out=0.15))
write('rip', 0.95, cut(591527, 0, 1.25, high=80, fade_in=0.003, fade_out=0.35),
      cut(844087, 3.74, 4.26, db=-4, speed=0.8, fade_in=0.004), cut(870603, 1.6, 2.4, db=-6, high=200, fade_in=0.05, fade_out=0.3, at=0.55))
write('free', 0.55, cut(625653, 8.56, 8.84, db=-6, high=140, fade_out=0.1),
      cut(138062, 1.2, 2.2, high=130, fade_in=0.05, fade_out=0.3, at=0.08), cut(495390, 1.4, 2.0, db=-3, fade_out=0.2, at=0.3))
