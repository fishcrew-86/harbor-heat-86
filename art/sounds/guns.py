"""Builds the gun sounds in src/assets/sounds/guns from earshot's public-domain recordings (#369).

    earshot make --spec art/sounds/guns.parts.json -o <parts>      # see docs/AGENT_SKILLS.md for earshot
    <earshot's python> art/sounds/guns.py <parts> [<out>]

Each sound is a few cuts of real recordings laid over each other. Every gun's shot starts from the same rifle:
pitched up it is a lighter gun, pitched down a heavier one. Sources (all CC0 1.0):
  rifle    "Shot of Winchester Magnum XTR", BigSoundBank s0397     reload  "Pistol, cocking #2" s1985, "Gun, loading #4" s1991
  near     "Small Explosion", lorenzgillner, freesound 271979      cap     "Firecracker gun" #1 #4 #6, BigSoundBank s1997 s2000 s2002
  latch    "metalLatch", Kenney RPG Audio                          chain   "Medium chain" #1 #2, "Small chain #3", BigSoundBank
  key      "Interior door lock", BigSoundBank s0037               spray   "Deodorant bomb" s0162, "Short spray" s0044
"""
import os, subprocess, sys, tempfile
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, sosfiltfilt, resample_poly

SR = 48000
parts = sys.argv[1]
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), '../../src/assets/sounds/guns')


def cut(name, frm, to, st=0, die=None, low=None, high=None, db=0, at=0):
    """A recording from `frm` to `to` s, moved `st` semitones, dying over `die` s, as loud as `db`, starting at `at` s"""
    x, sr = sf.read(os.path.join(parts, name + '.wav'), always_2d=True)
    assert sr == SR
    x = x[int(frm * SR):int(to * SR)]
    if st:
        x = resample_poly(x, 1000, round(1000 * 2 ** (st / 12)), axis=0)
    if low:
        x = sosfilt(butter(3, low, 'low', fs=SR, output='sos'), x, axis=0)
    if high:
        x = sosfilt(butter(2, high, 'high', fs=SR, output='sos'), x, axis=0)
    t = np.arange(len(x))[:, None] / SR
    if die:
        x = x * np.exp(-t / die)
    x = x * np.minimum(1, t / 0.0008) * np.minimum(1, t[::-1] / 0.02)
    return x / np.abs(x).max() * 10 ** (db / 20), at


def mix(layers, sec, peak, drive=0, fade=0.05):
    y = np.zeros((int(sec * SR), 2))
    for x, at in layers:
        i = int(at * SR)
        x = x[:len(y) - i]
        y[i:i + len(x)] += x
    if drive:  # a shot overloads the microphone: the body comes up against the crack
        y = np.tanh(y / np.abs(y).max() * drive)
    t = np.arange(len(y))[::-1, None] / SR
    y = y * np.minimum(1, t / fade)
    return y / np.abs(y).max() * peak


BANG = 0.292  # where the shot starts in the rifle recordings


def rifle(n, sec, **k):
    return cut(f'rifle_{n % 6 + 1}', BANG, BANG + sec, **k)


def near(n, sec, **k):
    return cut(f'near_{n % 4 + 1}', 0, sec, **k)


def cap(n, **k):
    return cut(f'cap_{n % 3 + 1}', 0.006, 0.17, **k)


# Single catches out of the two reload recordings
def catch(n, which, **k):
    odd, frm, to = {'a': (1, 0.155, 0.29), 'b': (1, 0.365, 0.62), 'lift': (2, 0, 0.2), 'drop': (2, 0.243, 0.45)}[which]
    return cut(f'reload_{odd + 2 * (n % 4)}', frm, to, **k)


def key(n, **k):
    return cut(f'key_{n + 1}', 0.15, 0.42, **k)


def latch(n, **k):
    return cut(f'latch_{n % 4 + 1}', 0.03, 0.28, **k)


# A suppressed shot is not a muffled one: it keeps its crisp top, has a short push in the lows, loses its echo, and
# the action slamming shut is heard as a second hit. Loudness (dB) of each band over time:
MS = [0, 5, 10, 20, 30, 45, 60, 75, 90, 105, 120, 150, 200, 300]
BANDS = [(40, 150), (150, 500), (500, 1500), (1500, 4000), (4000, 9000), (9000, 18000)]
QUIET_PISTOL = [
    [-28, -18, -12, -8, -5, -7, -18, -32, -34, -26, -32, -42, -50, -60],
    [-18, -12, -7, -10, -15, -24, -32, -36, -34, -24, -31, -42, -50, -60],
    [-12, -8, -6, -9, -16, -25, -32, -34, -24, -16, -25, -40, -50, -60],
    [-9, -6, -6, -8, -15, -24, -30, -32, -19, -11, -20, -36, -50, -60],
    [-8, -5, -7, -8, -14, -24, -30, -32, -17, -9, -18, -36, -50, -60],
    [-11, -8, -10, -10, -17, -28, -34, -36, -20, -12, -21, -40, -55, -60]]
QUIET_RIFLE = [
    [-40, -26, -17, -14, -8, -9, -19, -24, -28, -31, -33, -37, -42, -50],
    [-32, -22, -14, -11, -4, -12, -24, -28, -33, -36, -38, -40, -43, -52],
    [-20, -13, -12, -9, -9, -16, -21, -25, -28, -31, -32, -34, -33, -44],
    [-15, -9, -9, -7, -10, -14, -17, -20, -23, -25, -27, -29, -28, -40],
    [-15, -8, -8, -6, -12, -15, -19, -22, -25, -29, -31, -35, -35, -46],
    [-18, -7, -6, -8, -14, -20, -23, -27, -30, -35, -36, -42, -46, -58]]
# The SMG is one breath of gas: the same fall in every band, darker at the top, with a short push in the lows
BREATH = [-3, 0, 0, -3, -8, -16, -25, -33, -40, -46, -50, -55, -60, -60]
QUIET_SMG = [[db - 7 for db in [-12, -4, 0, -1, -6, -15, -26, -34, -42, -48, -52, -56, -60, -60]]] + [
    [db + tilt for db in BREATH] for tilt in [-6, -2, -4, -10, -19]]


def centre(layers):
    return [(np.repeat(x.mean(1, keepdims=True), 2, 1), at) for x, at in layers]


def shape(layers, table, sec, peak, drive=0):
    """Layers brought, band by band, to the loudness in `table`; slowly enough to keep each strike's own attack"""
    x = mix(layers, sec, 1, fade=0.01)
    t = np.arange(len(x)) / SR * 1000
    mid = [(a + b) / 2 for a, b in zip(MS, MS[1:] + [400])]
    y = np.zeros_like(x)
    for band, db in zip(BANDS, table):
        b = sosfiltfilt(butter(2, band, 'band', fs=SR, output='sos'), x, axis=0)
        n = int(SR * 0.024)
        level = np.sqrt(np.convolve((b ** 2).mean(1), np.hanning(n) / np.hanning(n).sum(), 'same')) + 3e-4
        y += b * (10 ** (np.interp(t, mid, db) / 20) / level)[:, None]
    y = mix([(y, 0)], sec, 1, 1.2)
    return mix([(y, 0)], sec, peak, drive) if drive else y * peak


def breath(n):
    """Gas from a spray can and the roar behind a rifle's crack, starting softly, with the action far below"""
    frm = [0.215, 0.06][n % 2] + 0.03 * (n // 2)
    y = shape(centre([cut(f'rifle_{n + 1}', BANG + 0.045, BANG + 0.3, st=v[n] - 2), cut(f'spray_{n % 2 + 1}', frm, frm + 0.16, st=v[n] - 3, db=-3), near(n, 0.2, st=3, db=-6)]), QUIET_SMG, 0.22, 1)
    y *= np.minimum(1, np.arange(len(y))[:, None] / SR / 0.004) ** 0.7
    action = centre([catch(n, 'a', st=1, die=0.018, high=700, db=-21, at=0.06), catch(n, 'drop', st=2, die=0.015, high=700, db=-25, at=0.064)])
    return mix([(y, 0)] + action, 0.22, 0.18, 0.8, fade=0.03)


def bolt(n, way):
    """Whole runs of the reload recordings without their lows: unlock, slide, stop; then slide, home, lock"""
    a, b = f'reload_{1 + 2 * n}', f'reload_{2 + 2 * n}'
    if way == 'open':
        return mix([cut(b, 0, 0.2, st=1, high=500, db=-4), cut(a, 0.15, 0.36, st=1, high=500, db=-3, at=0.09), cut(a, 0.36, 0.62, high=450, at=0.2)], 0.5, 0.25, 1.5)
    return mix([cut(a, 0.2, 0.36, st=3, high=600, db=-12), cut(b, 0, 0.45, high=450, at=0.05), cut(a, 0.365, 0.62, st=-1, high=450, db=-3, at=0.24)], 0.5, 0.25, 1.5)


v = [0, 0.35, -0.3, 0.15]  # semitones: no two takes quite alike
SOUNDS = {
    # id: (takes, function of the take)
    'shot_sidearm': (4, lambda n: mix([rifle(n, 0.9, st=4 + v[n], die=0.13), cap(n, st=-4, db=-5), near(n, 0.5, st=5, die=0.06, db=-5)], 0.75, 0.74, 2.2)),
    'shot_smg': (4, lambda n: mix([rifle(n, 0.8, st=5 + v[n], die=0.14)], 0.5, 0.6, 1.3)),
    'shot_bolt_rifle': (3, lambda n: mix([rifle(n, 2.15, st=v[n]), near(n, 0.9, st=-1, die=0.12, db=-5)], 2.1, 0.76, 2.6, fade=0.9)),
    'shot_shotgun': (3, lambda n: mix([near(n, 1.3, st=-1 + v[n], die=0.3), rifle(n, 1.6, st=-6 + v[n], die=0.3, db=-2), cap(n, st=-9, db=-8)], 1.5, 0.76, 2.8)),
    'shot_assault_rifle': (4, lambda n: mix([rifle(n, 0.9, st=2.5 + v[n], die=0.12), near(n, 0.5, st=3, die=0.06, db=-4), cap(n, st=-6, db=-8, die=0.05)], 0.75, 0.7, 2.4)),
    'shot_machine_gun': (4, lambda n: mix([rifle(n, 0.9, st=-4 + v[n], die=0.12), near(n, 0.6, st=0, die=0.08, db=-2), cut(f'chain_{[1, 2, 4, 1][n]}', 0.13, 0.25, st=3, die=0.04, db=-17, at=0.02)], 0.8, 0.74, 2.6)),
    'quiet_sidearm': (4, lambda n: shape([rifle(n, 0.3, st=1 + v[n], die=0.022), near(n, 0.3, st=2, die=0.04, db=-3), catch(n, 'a', st=-1, die=0.03, at=0.092), catch(n, 'drop', st=-2, die=0.03, at=0.096, db=-3)], QUIET_PISTOL, 0.34, 0.28)),
    'quiet_smg': (4, breath),
    'quiet_bolt_rifle': (3, lambda n: shape(centre([rifle(n, 0.9, st=v[n]), near(n, 0.6, st=1), cap(n, st=-4, db=-4)]), QUIET_RIFLE, 0.6, 0.36, 0.8)),
    'gun_dry': (2, lambda n: mix([catch(n, 'b', st=2, die=0.03)], 0.12, 0.3)),
    'gun_mag_out': (2, lambda n: mix([catch(n, 'a', st=2, db=-3, die=0.04), catch(n, 'lift', st=-2, at=0.09, db=-2)], 0.36, 0.26)),
    'gun_mag_in': (2, lambda n: mix([catch(n, 'lift', st=-1, db=-9), catch(n, 'b', st=-3, at=0.08), latch(n, st=-3, at=0.08, db=-5)], 0.42, 0.34)),
    'gun_slide': (2, lambda n: mix([cut(f'reload_{[2, 6][n]}', 0, 0.45)], 0.45, 0.36)),
    'gun_bolt_open': (3, lambda n: bolt(n, 'open')),
    'gun_bolt_close': (3, lambda n: bolt(n, 'close')),
    'gun_pump': (2, lambda n: mix([catch(n, 'lift', st=-6, db=-1), catch(n, 'drop', st=-6, at=0.21), latch(n, st=-7, at=0.21, db=-6)], 0.55, 0.42)),
    'gun_round_in': (2, lambda n: mix([catch(n, 'a', st=-1 - n, die=0.05), latch(n, st=1, db=-8, at=0.02)], 0.22, 0.24)),
    'gun_cover': (2, lambda n: mix([latch(n, st=-5), catch(n, 'b', st=-6, db=-4)], 0.4, 0.36)),
    'gun_belt': (2, lambda n: mix([cut(f'chain_{[1, 4][n]}', 0, 0.8, st=-3, low=6000)], 0.65, 0.24)),
    'gun_suppressor_on': (2, lambda n: mix([catch(n, 'lift', st=-3, db=-5), key(n, st=-2, low=5000, db=-5, at=0.14), catch(n + 1, 'a', st=-2, at=0.46)], 0.65, 0.2)),
    'gun_suppressor_off': (2, lambda n: mix([catch(n, 'a', st=-2, db=-2), key(n, st=-1, low=5000, db=-4, at=0.12), catch(n + 1, 'lift', st=-3, db=-3, at=0.4)], 0.62, 0.2)),
}

os.makedirs(out, exist_ok=True)
for name, (takes, make) in SOUNDS.items():
    for n in range(takes):
        y = make(n)
        with tempfile.TemporaryDirectory() as tmp:
            wav = os.path.join(tmp, 'x.wav')
            if not name.startswith('shot_') and name != 'quiet_sidearm':
                y = y.mean(1) * np.abs(y).max() / np.abs(y.mean(1)).max()
            sf.write(wav, y, SR, subtype='FLOAT')
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-c:a', 'libvorbis', '-q:a', '7', '-map_metadata', '-1', '-bitexact', os.path.join(out, f'{name}_{n + 1}.ogg')], check=True)
