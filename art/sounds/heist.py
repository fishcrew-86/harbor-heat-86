"""Builds the Gem Exchange robbery sounds in src/assets/sounds/heist (#558).

    python art/sounds/heist.py [<out>]      # needs earshot, numpy, scipy, soundfile and ffmpeg

The parts are earshot's new takes of public-domain recordings, free to use without credit. No synth tones, except the beep.
"""
import json, os, subprocess, sys, tempfile
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfiltfilt, resample_poly

SR = 48000
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '../../src/assets/sounds/heist')
os.makedirs(out, exist_ok=True)
PARTS = {'glass': 'break/glass', 'bag': 'bag/drop', 'keys': 'keys/bunch', 'chain': 'chain/rattle', 'drill': 'drill/electric', 'grinder': 'grinder/angle',
         'trunk': 'car_trunk/slam', 'gate': 'gate/metal', 'creak': 'door/creak', 'latch': 'door/opening', 'snip': 'scissors/snip', 'zip': 'zipper/jacket',
         'bell': 'bell/desk', 'punch': 'punch/body'}
tmp = tempfile.mkdtemp()
with open(os.path.join(tmp, 'spec.json'), 'w') as f:
    json.dump({'sounds': [{'name': n, 'want': s.replace('/', ' '), 'sound': s, 'seed': 4 if n == 'glass' else 0} for n, s in PARTS.items()]}, f)
subprocess.run(['earshot', 'make', '--spec', os.path.join(tmp, 'spec.json'), '-o', tmp], check=True, stdout=subprocess.DEVNULL)


def part(name, frm=0, to=None, semis=0, db=0, fade_in=0.004, fade_out=0.06, low=None):
    """A part from `frm` to `to` s, moved by `semis` as on tape, as loud as `db`, without what is over `low` Hz"""
    x, sr = sf.read(os.path.join(tmp, f'{name}.wav'))
    x = x.mean(axis=1) if x.ndim > 1 else x
    x = x[int(frm * sr):int(to * sr) if to else None]
    x = resample_poly(x, round(SR / sr * 2 ** (-semis / 12) * 200), 200)
    if low:
        x = sosfiltfilt(butter(2, low, 'low', fs=SR, output='sos'), x)
    a, b = int(fade_in * SR), min(len(x), int(fade_out * SR))
    x[:a] *= np.linspace(0, 1, a)
    x[-b:] *= np.cos(np.linspace(0, np.pi / 2, b)) ** 2
    return x / np.abs(x).max() * 10 ** (db / 20)


def write(name, peak, *layers):
    """Each layer is a sound, or (seconds in, sound)"""
    layers = [(0, y) if isinstance(y, np.ndarray) else y for y in layers]
    y = np.zeros(max(int(at * SR) + len(x) for at, x in layers))
    for at, x in layers:
        y[int(at * SR):int(at * SR) + len(x)] += x
    wav = os.path.join(out, f'{name}.wav')
    sf.write(wav, y / np.abs(y).max() * peak, SR)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-c:a', 'libvorbis', '-q:a', '5', '-map_metadata', '-1', wav[:-3] + 'ogg'], check=True)
    os.remove(wav)


def steady(x, sec=2.0, lap=0.3):
    """`sec` + `lap` s that overlap the next take without a dip"""
    x = np.tile(x, int(np.ceil((sec + lap) * SR / len(x))))[:int((sec + lap) * SR)].copy()
    n = int(lap * SR)
    ramp = np.sin(np.linspace(0, np.pi / 2, n))
    x[:n] *= ramp
    x[-n:] *= ramp[::-1]
    return x


write('gem_glass', 0.7, part('glass'))
write('gem_take', 0.35, part('keys', 1.2, 1.75, semis=3, fade_in=0.03, fade_out=0.15))
write('gem_bag', 0.5, part('bag'), (0.12, part('chain', 0.1, 0.6, semis=4, db=-14, fade_in=0.05, fade_out=0.2)))
write('gem_drill', 0.5, steady(part('drill', 0.9, 2.3, semis=-3, fade_in=0.03, fade_out=0.03)))
write('gem_drill_fit', 0.5, part('trunk', semis=5, fade_out=0.2), (0.25, part('snip', semis=-8, db=-8)))
write('gem_drill_jam', 0.6, part('drill', 2.6, semis=-7, db=-4, fade_out=0.3), part('grinder', 5.2, 6.2, semis=-6, db=0, fade_in=0.02, fade_out=0.4), (0.7, part('trunk', semis=3, db=-3)))
write('gem_safe_open', 0.45, part('trunk', semis=2, db=-6), (0.15, part('creak', 0.1, 1.2, semis=-7, low=2500, fade_in=0.08, fade_out=0.4)))
write('gem_safe_shut', 0.6, part('trunk', semis=-7), (0.02, part('gate', semis=-5, db=-5, low=3000, fade_out=0.5)))
write('gem_snip', 0.4, part('snip', semis=-3))
write('gem_tie', 0.35, part('zip', 0.45, 0.85, semis=-2, fade_out=0.05), (0.38, part('snip', semis=2, db=-6)))
# a square wave with its edge taken off, like an alarm panel's buzzer
t = np.arange(int(0.12 * SR)) / SR
beep = np.sign(np.sin(2 * np.pi * 1000 * t)) * np.clip(np.minimum(t / 0.004, (0.12 - t) / 0.008), 0, 1)
write('gem_beep', 0.3, sosfiltfilt(butter(2, 6000, 'low', fs=SR, output='sos'), np.concatenate([beep, np.zeros(int(0.1 * SR))])))
# a clapper on a gong bell: one recorded strike, sixteen times a second
strike = part('bell', semis=-4, fade_out=0.4)[:int(0.9 * SR)]
rng = np.random.default_rng(86)
ring = np.zeros(int(5 * SR))
for k in range(int(3.6 * 16)):
    at = int((k / 16 + rng.normal(0, 0.0015)) * SR) if k else 0
    ring[at:at + len(strike)] += strike * rng.uniform(0.75, 1)
write('gem_bell', 0.5, steady(ring[int(1.0 * SR):int(3.3 * SR)]))
write('gem_hit', 0.6, part('punch', semis=-2))
