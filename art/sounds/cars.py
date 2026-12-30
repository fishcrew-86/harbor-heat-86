"""Builds the car sounds in src/assets/sounds/cars from Sound Garden recordings (#782): the horn, tyres sliding, hard crashes and a light knock.

    python art/sounds/cars.py [<out>]      # needs numpy, scipy, soundfile, soxr, curl and ffmpeg

The recordings come from the crew's Sound Garden (docs/SOUND_GARDEN.md) and are not in this repo: they belong to their
makers. Only the short edited clips made here are in the game, used under the Sonniss GDC bundle licence: see
src/assets/sounds/cars/LICENSE.md.
"""
import io, os, subprocess, sys, tempfile
import numpy as np, soundfile as sf, soxr
from scipy.signal import butter, sosfilt, sosfiltfilt

GARDEN = 'https://sound.dudeltron14.win/api/audio/'
RECORDINGS = {
    'horn': '2a87fd5ee887edd3',      # Pole Position - Dodge Ram 1500 HEMI SUV 2014: Dodge_Ram_t11_Var_SFX_Horn_Honk_Various_Exhaust_Right_RE50.wav
    'skid': '82cd37a55a6eec96',      # Pole Position - Skids & Screeches Tarmac: Skids_Tarmac_t3_exterior_skidding_wet_tires_CSS5_handheld.wav
    'chassis': 'c4548dc5477de3ff',   # Pole Position - Car Destruction: Car_Destruction_Chassis_Impact_t36_Ext_Drop_on_Ground_Metal_Crash_Bounce_Various_MKH8060.wav
    'smash': '3d6d58c655c801d9',     # Coll Anderson - Car Destruction: EFX EXT Metal Impact Smash Move 07 B.M.wav
    'glass': '9938e3a8b15715e8',     # Coll Anderson - Car Destruction: EFX EXT Shattered Glass Impact 10 A.wav
    'scrape': '07a35010350bb8a6',    # Coll Anderson - Car Destruction: EFX EXT Car Impacts and Scrapes 19 A.wav
}
SR = 48000
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '../../src/assets/sounds/cars')
tmp = tempfile.mkdtemp()
os.makedirs(out, exist_ok=True)
heard = {}


def cut(name, start, end):
    """Seconds `start` to `end` of a recording, in mono"""
    if name not in heard:
        got = subprocess.run(['curl', '-sSf', '-m', '300', GARDEN + RECORDINGS[name]], check=True, capture_output=True).stdout
        x, sr = sf.read(io.BytesIO(got))
        heard[name] = soxr.resample(x.mean(1) if x.ndim > 1 else x, sr, SR)
    return heard[name][int(start * SR):int(end * SR)].copy()


def hit(name, start, end, fade, db=0, at=0):
    """One impact, from just before it lands, dying away over `fade` seconds; `at` seconds in"""
    x = cut(name, start, end)
    x = x[max(0, int(np.argmax(np.abs(x) > 0.15 * np.abs(x).max())) - int(0.004 * SR)):]
    n = min(len(x), int(fade * SR))
    x[-n:] *= np.linspace(1, 0, n) ** 2
    return np.concatenate([np.zeros(int(at * SR)), x / np.abs(x).max() * 10 ** (db / 20)])


def mix(*parts):
    y = np.zeros(max(map(len, parts)))
    for x in parts:
        y[:len(x)] += x
    return y


def loop(x, fade):
    """Its end laid over its start, so it repeats without a seam"""
    f = int(fade * SR)
    t = np.linspace(0, np.pi / 2, f)
    y = x[:-f].copy()
    y[:f] = x[-f:] * np.cos(t) + x[:f] * np.sin(t)
    return y


def tone_loop(x, seconds, fade=0.08):
    """A held note as a loop of about `seconds`, cut where its end lines up best with its start: a horn's two notes would tick at any other seam"""
    x = sosfiltfilt(butter(4, 300, 'highpass', fs=SR, output='sos'), x)  # the engine idling under it
    x = x / np.sqrt(np.maximum(sosfiltfilt(butter(1, 3, fs=SR, output='sos'), np.pad(x ** 2, SR // 2, mode='reflect'))[SR // 2:-SR // 2], 1e-9))
    f, near = int(fade * SR), range(int((seconds - 0.05) * SR), int((seconds + 0.05) * SR))
    n = max(near, key=lambda i: x[:f] @ x[i:i + f] / np.linalg.norm(x[i:i + f]))
    t = np.linspace(0, 1, f)
    y = x[:n].copy()
    y[:f] = x[n:n + f] * (1 - t) + x[:f] * t
    return y


def level(x):
    """Evens out a held sound, so its loop doesn't throb"""
    env = np.sqrt(np.maximum(sosfilt(butter(1, 4, fs=SR, output='sos'), np.pad(x, (SR // 4, 0), mode='reflect') ** 2)[SR // 4:], 1e-9))
    return x / env ** 0.7


def ogg(name, x, peak):
    wav = os.path.join(tmp, f'{name}.wav')
    sf.write(wav, x / np.abs(x).max() * peak, SR)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-ac', '1', '-c:a', 'libvorbis', '-q:a', '5', '-map_metadata', '-1', os.path.join(out, f'{name}.ogg')], check=True)


for i, (start, end) in enumerate([(2.95, 4.4), (11.3, 12.9), (23.1, 24.7)], 1):
    ogg(f'car_crash_{i}', mix(hit('chassis', start, end, 0.6), hit('smash', 0.75, 1.9, 0.5, -5), hit('glass', 0, 1.5, 0.6, -12, 0.05)), 0.62)
ogg('car_knock', mix(hit('chassis', 23.1, 24, 0.5, -3), hit('smash', 0.75, 1.6, 0.4, -6), hit('scrape', 1.7, 2.6, 0.5, -20, 0.1)), 0.97)
ogg('car_skid', loop(level(cut('skid', 17.6, 20.4)), 0.4), 0.68)
# the horn held: the steady middle of one long honk
ogg('car_horn', tone_loop(cut('horn', 18, 24), 2), 0.94)
