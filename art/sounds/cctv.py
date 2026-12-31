"""Builds the sound of a security camera being shot out (#801) from recordings in the Sound Garden (docs/SOUND_GARDEN.md).

    <python with numpy, scipy, soundfile> art/sounds/cctv.py <recordings> <out> [arc | surge | glitch]

<recordings> holds the library's files named by their ID. The lens breaks, the circuits fizzle, and the power dies away.
All from the free Sonniss GDC game audio bundles, whose licence allows edited use inside a game:
  83385c0052353772  Bluezone, Broken Glass: "glass_impact_break_small_014"
  c968e024e9f07a8a  Airborne Sound, Electric-Magnetic: "Electric, Arc, Buzz, Resonant, Fizzle, Surges, Long"
  32632d36382b7c82  PMSFX, Glitchy Circuits: "SPARKLY_SHORT_GLITCH_51"
  19fe7b0ac9efeddc  Hear and Now Sound, High Voltage Electricity: "Arc Weld Electrical Sparks 3"
"""
import os, sys
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfiltfilt, resample_poly

SR, SEC = 48000, 1.7
src, out = sys.argv[1], sys.argv[2]
pick = sys.argv[3] if len(sys.argv) > 3 else 'arc'


def cut(name, frm, to, db, at, die=None):
    """From `frm` to `to` s of a recording, `db` loud, placed at `at` s and dying away over `die` s"""
    x, sr = sf.read(os.path.join(src, name + '.wav'), always_2d=True)
    x = x[int(frm * sr):int(to * sr)].mean(axis=1)
    if sr != SR:
        g = np.gcd(sr, SR)
        x = resample_poly(x, SR // g, sr // g)
    x = sosfiltfilt(butter(2, 90, 'high', fs=SR, output='sos'), x)
    t = np.arange(len(x)) / SR
    x = x / np.sqrt((x[:int(0.4 * SR)] ** 2).mean())
    x *= np.minimum(1, t / 0.002) * np.minimum(1, t[::-1] / 0.06)
    if die:
        x *= np.exp(-t / die)
    y = np.zeros(int(SEC * SR))
    i = int(at * SR)
    y[i:i + len(x)] = x[:len(y) - i] * 10 ** (db / 20)
    return y


glass = cut('83385c0052353772', 0, 0.55, 3, 0)
if pick == 'surge':
    y = glass + cut('c968e024e9f07a8a', 1.55, 2.9, 5, 0.03, 0.6) + cut('32632d36382b7c82', 0, 0.8, 1, 0.12)
elif pick == 'glitch':
    y = glass + cut('32632d36382b7c82', 0, 0.85, 6, 0.03) + cut('c968e024e9f07a8a', 3.2, 3.6, 0, 0.5, 0.25)
else:
    y = glass + cut('19fe7b0ac9efeddc', 0.35, 1.7, 7, 0.03, 0.8) + cut('c968e024e9f07a8a', 1.55, 2.9, 1, 0.06, 0.55)  # the buzz carries the power away
n = int(0.25 * SR)
y[-n:] *= np.linspace(1, 0, n) ** 2
y = np.tanh(y / np.abs(y).max() * 1.3) * 0.7
os.makedirs(out, exist_ok=True)
sf.write(os.path.join(out, 'cctv_break.ogg'), y.astype(np.float32), SR, format='OGG', subtype='VORBIS')
print(f'{pick}: {len(y) / SR:.2f} s, peak {np.abs(y).max():.2f}')
