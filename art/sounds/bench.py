"""Builds the alarm jammer's and the Cyber Bench's sounds in src/assets/sounds/bench (#24).

    python art/sounds/bench.py [<out>]      # needs earshot, numpy, scipy, soundfile and ffmpeg

Made like heist.py: earshot's new takes of public-domain recordings, free to use without credit. No synth tones: the jammer's chatter is a buzzer at several pitches, chopped up, with radio static. Only a blocked call has a telephone in it.
"""
import json, os, subprocess, sys, tempfile
import numpy as np, soundfile as sf
from scipy.signal import butter, resample_poly, sosfiltfilt

SR = 48000
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '../../src/assets/sounds/bench')
os.makedirs(out, exist_ok=True)
PARTS = {'hum': 'microwave/run', 'panel': 'switch/panel', 'rocker': 'toggle/rocker_on', 'small': 'switch/electronic', 'ratchet': 'ratchet/wrench', 'deny': 'buzzer/deny', 'ring': 'phone/ring', 'air': 'vacuum/cleaner'}
tmp = tempfile.mkdtemp()
with open(os.path.join(tmp, 'spec.json'), 'w') as f:
    json.dump({'sounds': [{'name': n, 'want': s.replace('/', ' '), 'sound': s} for n, s in PARTS.items()]}, f)
subprocess.run(['earshot', 'make', '--spec', os.path.join(tmp, 'spec.json'), '-o', tmp], check=True, stdout=subprocess.DEVNULL)


def part(name, frm=0, to=None, semis=0, db=0, low=None, fade=0.05):
    x, sr = sf.read(os.path.join(tmp, f'{name}.wav'))
    x = x.mean(axis=1) if x.ndim > 1 else x
    x = x[int(frm * sr):int(to * sr) if to else None]
    x = resample_poly(x, round(SR / sr * 2 ** (-semis / 12) * 200), 200)
    if low:
        x = sosfiltfilt(butter(2, low, 'low', fs=SR, output='sos'), x)
    n = min(len(x) // 2, int(fade * SR))
    x[-n:] *= np.cos(np.linspace(0, np.pi / 2, n)) ** 2
    return x / np.abs(x).max() * 10 ** (db / 20)


def write(name, peak, *layers):
    layers = [(0, y) if isinstance(y, np.ndarray) else y for y in layers]
    y = np.zeros(max(int(at * SR) + len(x) for at, x in layers))
    for at, x in layers:
        y[int(at * SR):int(at * SR) + len(x)] += x
    wav = os.path.join(out, f'{name}.wav')
    sf.write(wav, y / np.abs(y).max() * peak, SR)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-c:a', 'libvorbis', '-q:a', '5', '-map_metadata', '-1', wav[:-3] + 'ogg'], check=True)
    os.remove(wav)


def radio(x, lo=280, hi=3600):
    """Only what a small radio speaker lets through"""
    return sosfiltfilt(butter(3, [lo, hi], 'band', fs=SR, output='sos'), x)


def chatter(seed, sec=2.0):
    """Scrambled talk on a jammed channel: bits of buzz, high and low, and bursts of static in random order. Silent at both ends, so takes join without a seam."""
    n, rng = int(sec * SR), np.random.default_rng(seed)
    level = lambda x: x / np.sqrt((x ** 2).mean())
    static = level(radio(rng.standard_normal(n), 900, 3400))
    bits = [level(radio(np.resize(part('deny', 0.06, 0.26, semis=s, fade=0.005), n), 300, 3200)) for s in (-7, -3, 0, 4, 9)] + [static]
    t, y, at = np.arange(n) / SR, 0.08 * static, 0.02
    while at < sec - 0.1:
        end = min(at + rng.uniform(0.04, 0.13), sec - 0.05)
        y += bits[rng.integers(len(bits))] * rng.uniform(0.6, 1) * np.clip(np.minimum((t - at) / 0.004, (end + 0.01 - t) / 0.01), 0, 1)
        at = end + rng.uniform(0.015, 0.06)
    return radio(np.tanh(1.3 * level(y))) * np.clip(np.minimum(t, sec - t) / 0.02, 0, 1)


write('jam_hum', 0.2, chatter(86))
write('jam_hum_2', 0.2, chatter(87))
write('jam_on', 0.75, part('panel'), (0.16, part('hum', 1.2, 2.2, semis=-3, db=-8, low=3500, fade=0.5)))
write('jam_off', 0.6, part('rocker', semis=-4), (0.05, part('hum', 1.2, 1.7, semis=-9, db=-10, low=1500, fade=0.35)))
# a telephone rings once, tears up and is gone
ring = part('ring', 0.02, 1.15, fade=0.01)
at = np.arange(len(ring)) / SR
ring *= np.where(at < 0.85, 1, (at * 22 % 1) < 0.5)
write('jam_dead', 0.6, ring, (0.9, part('deny', semis=-3, db=-9, low=2600)), (1.15, part('small', db=-4)))
# the alarm's hum sinks and is gone, and a switch falls: nothing bright in it
n = int(0.95 * SR)
hum = part('hum', 1.0, 3.2, low=700)
hum = np.interp(np.cumsum(np.interp(np.arange(n) / n, [0, 0.3, 1], [1, 0.9, 0.3])), np.arange(len(hum)), hum)
hum *= np.interp(np.arange(n) / n, [0, 0.06, 0.45, 1], [0, 0.5, 0.45, 0])
write('jam_wipe', 0.4, hum, (0.82, part('rocker', semis=-5, db=-3, low=2600)))
# a hand crank: the workbench's ratchet, softer, over a low whirr that rises with it
whirr = part('air', 0.5, 1.8, semis=-9, db=-11, low=600, fade=0.7)
write('jam_charge', 0.42, part('ratchet', 0, 1.9, semis=1, low=2600, fade=0.25), whirr * np.interp(np.arange(len(whirr)) / len(whirr), [0, 0.5, 1], [0, 1, 0.4]))


def running(x, sec=2.3, over=0.3):
    """A piece of a steady sound that is played every 2 s: its ends fade so that two of them overlap evenly"""
    x = x[:int(sec * SR)]
    t = np.arange(len(x)) / SR
    return x * np.sin(np.clip(np.minimum(t, sec - t) / over, 0, 1) * np.pi / 2)


# the two best drills have a voice of their own: rushing air, and a gearbox purring in oil
write('drill_air', 0.32, running(part('air', 0.5, 3.6, semis=-4, low=1500)), running(part('hum', 1, 4, semis=5, db=-9, low=900)))
write('drill_purr', 0.3, running(part('hum', 1, 4, semis=3, low=750)))
write('bench_work', 0.55, part('ratchet', 0, 1.9, semis=-3, low=3800, fade=0.1))
