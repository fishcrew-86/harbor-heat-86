"""Builds the alarm jammer's and the Cyber Bench's sounds in src/assets/sounds/bench (#24).

    python art/sounds/bench.py [<out>]      # needs earshot, numpy, scipy, soundfile and ffmpeg

Made like heist.py: earshot's new takes of public-domain recordings, free to use without credit. No synth tones.
"""
import json, os, subprocess, sys, tempfile
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfiltfilt, resample_poly

SR = 48000
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '../../src/assets/sounds/bench')
os.makedirs(out, exist_ok=True)
PARTS = {'hum': 'microwave/run', 'panel': 'switch/panel', 'rocker': 'toggle/rocker_on', 'small': 'switch/electronic', 'ratchet': 'ratchet/wrench', 'deny': 'buzzer/deny'}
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


def steady(x, sec=2.0, lap=0.3):
    """`sec` + `lap` s that overlap the next take without a dip"""
    x, n = x[:int((sec + lap) * SR)].copy(), int(lap * SR)
    x[:n] *= np.sin(np.linspace(0, np.pi / 2, n))
    x[-n:] *= np.cos(np.linspace(0, np.pi / 2, n))
    return x


write('jam_hum', 0.5, steady(part('hum', 1.2, 4.2, semis=-5, low=2600)))
write('jam_on', 0.75, part('panel'), (0.16, part('hum', 1.2, 2.2, semis=-3, db=-8, low=3500, fade=0.5)))
write('jam_off', 0.6, part('rocker', semis=-4), (0.05, part('hum', 1.2, 1.7, semis=-9, db=-10, low=1500, fade=0.35)))
write('jam_dead', 0.6, part('small'), (0.12, part('deny', semis=-10, db=-6, low=1800)))
write('bench_work', 0.55, part('ratchet', 0, 1.9, semis=-3, low=3800, fade=0.1))
