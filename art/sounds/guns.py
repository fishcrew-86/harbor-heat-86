"""Builds the gun sounds in src/assets/sounds/guns from earshot's public-domain recordings (#369).

    earshot make --spec art/sounds/guns.parts.json -o <parts>      # see docs/AGENT_SKILLS.md for earshot
    <earshot's python> art/sounds/guns.py <parts> [<out>]

Each sound is a few cuts of real recordings laid over each other. Every gun's shot starts from the same rifle:
pitched up it is a lighter gun, pitched down a heavier one. Sources (all CC0 1.0):
  rifle    "Shot of Winchester Magnum XTR", BigSoundBank s0397     reload  "Pistol, cocking #2" s1985, "Gun, loading #4" s1991
  near     "Small Explosion", lorenzgillner, freesound 271979      cap     "Firecracker gun" #1 #4 #6, BigSoundBank s1997 s2000 s2002
  latch    "metalLatch", Kenney RPG Audio                          chain   "Medium chain" #1 #2, "Small chain #3", BigSoundBank
  ratchet  "Small ratchet", "Large ratchet", BigSoundBank s0794 s0795
"""
import os, subprocess, sys, tempfile
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, resample_poly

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


def mix(layers, sec, peak, drive=0):
    y = np.zeros((int(sec * SR), 2))
    for x, at in layers:
        i = int(at * SR)
        x = x[:len(y) - i]
        y[i:i + len(x)] += x
    if drive:  # a shot overloads the microphone: the body comes up against the crack
        y = np.tanh(y / np.abs(y).max() * drive)
    t = np.arange(len(y))[::-1, None] / SR
    y = y * np.minimum(1, t / 0.05)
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


def latch(n, **k):
    return cut(f'latch_{n % 4 + 1}', 0.03, 0.28, **k)


v = [0, 0.35, -0.3, 0.15]  # semitones: no two takes quite alike
SOUNDS = {
    # id: (takes, function of the take)
    'shot_sidearm': (4, lambda n: mix([rifle(n, 0.9, st=4 + v[n], die=0.13), cap(n, st=-4, db=-5), near(n, 0.5, st=5, die=0.06, db=-5)], 0.75, 0.74, 2.2)),
    'shot_smg': (4, lambda n: mix([rifle(n, 0.6, st=7 + v[n], die=0.07), cap(n, st=-1, db=-4, die=0.04), near(n, 0.3, st=9, die=0.035, db=-6)], 0.42, 0.6, 2)),
    'shot_bolt_rifle': (3, lambda n: mix([rifle(n, 2.15, st=v[n]), near(n, 0.9, st=-1, die=0.12, db=-5)], 2.1, 0.76, 2.6)),
    'shot_shotgun': (3, lambda n: mix([near(n, 1.3, st=-1 + v[n], die=0.3), rifle(n, 1.6, st=-6 + v[n], die=0.3, db=-2), cap(n, st=-9, db=-8)], 1.5, 0.76, 2.8)),
    'shot_assault_rifle': (4, lambda n: mix([rifle(n, 0.9, st=1.5 + v[n], die=0.12), near(n, 0.5, st=3, die=0.06, db=-4), cap(n, st=-6, db=-8, die=0.05)], 0.75, 0.7, 2.4)),
    'shot_machine_gun': (4, lambda n: mix([rifle(n, 0.9, st=-3 + v[n], die=0.12), near(n, 0.6, st=0, die=0.08, db=-2), cut(f'chain_{[1, 2, 4, 1][n]}', 0.13, 0.25, st=3, die=0.04, db=-17, at=0.02)], 0.8, 0.74, 2.6)),
    'quiet_sidearm': (4, lambda n: mix([rifle(n, 0.5, st=v[n], die=0.07, low=2200, high=250), catch(n, 'a', st=-1, db=-9, at=0.04)], 0.4, 0.2)),
    'quiet_smg': (4, lambda n: mix([rifle(n, 0.3, st=5 + v[n], die=0.035, low=3500), catch(n, 'a', st=3, die=0.03, db=-9, at=0.02)], 0.22, 0.16)),
    'quiet_bolt_rifle': (3, lambda n: mix([rifle(n, 0.8, st=-3 + v[n], die=0.1, low=1800), cap(n, st=-11, low=2400, db=-10)], 0.6, 0.26)),
    'gun_dry': (2, lambda n: mix([catch(n, 'b', st=2, die=0.03)], 0.12, 0.3)),
    'gun_mag_out': (2, lambda n: mix([catch(n, 'a', st=2, db=-3, die=0.04), catch(n, 'lift', st=-2, at=0.09, db=-2)], 0.36, 0.26)),
    'gun_mag_in': (2, lambda n: mix([catch(n, 'lift', st=-1, db=-9), catch(n, 'b', st=-3, at=0.08), latch(n, st=-3, at=0.08, db=-5)], 0.42, 0.34)),
    'gun_slide': (2, lambda n: mix([cut(f'reload_{[2, 6][n]}', 0, 0.45)], 0.45, 0.36)),
    'gun_bolt_open': (2, lambda n: mix([catch(n, 'a', st=-2, db=-3), catch(n, 'lift', st=-3, at=0.1)], 0.4, 0.3)),
    'gun_bolt_close': (2, lambda n: mix([catch(n, 'lift', st=-4, db=-4), catch(n, 'b', st=-2, at=0.17)], 0.45, 0.32)),
    'gun_pump': (2, lambda n: mix([catch(n, 'lift', st=-6, db=-1), catch(n, 'drop', st=-6, at=0.21), latch(n, st=-7, at=0.21, db=-6)], 0.55, 0.42)),
    'gun_round_in': (2, lambda n: mix([catch(n, 'a', st=-1 - n, die=0.05), latch(n, st=1, db=-8, at=0.02)], 0.22, 0.24)),
    'gun_cover': (2, lambda n: mix([latch(n, st=-5), catch(n, 'b', st=-6, db=-4)], 0.4, 0.36)),
    'gun_belt': (2, lambda n: mix([cut(f'chain_{[1, 4][n]}', 0, 0.8, st=-3, low=6000)], 0.65, 0.24)),
    'gun_suppressor_on': (2, lambda n: mix([cut('ratchet_1', 0.41, 0.66, st=-3, low=5000, db=-6), cut('ratchet_3', 0.41, 0.66, st=-2, low=5000, db=-5, at=0.24), catch(n, 'a', st=0, at=0.5)], 0.65, 0.2)),
    'gun_suppressor_off': (2, lambda n: mix([catch(n, 'a', st=1, db=-3), cut('ratchet_3', 0.41, 0.66, st=-2, low=5000, db=-4, at=0.1), cut('ratchet_1', 0.41, 0.66, st=-3, low=5000, db=-5, at=0.34)], 0.6, 0.2)),
}

os.makedirs(out, exist_ok=True)
for name, (takes, make) in SOUNDS.items():
    for n in range(takes):
        y = make(n)
        with tempfile.TemporaryDirectory() as tmp:
            wav = os.path.join(tmp, 'x.wav')
            if not name.startswith('shot_'):
                y = y.mean(1) * np.abs(y).max() / np.abs(y.mean(1)).max()
            sf.write(wav, y, SR, subtype='FLOAT')
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-c:a', 'libvorbis', '-q:a', '4', '-map_metadata', '-1', '-bitexact', os.path.join(out, f'{name}_{n + 1}.ogg')], check=True)
