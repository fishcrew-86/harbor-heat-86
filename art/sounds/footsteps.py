"""Builds the footstep sounds in src/assets/sounds/steps from earshot's public-domain recordings (#593).

    earshot make --spec art/sounds/footsteps.parts.json -o <parts>      # see docs/AGENT_SKILLS.md for earshot
    <earshot's python> art/sounds/footsteps.py <parts> [<out>]

earshot renders new takes of public-domain (CC0) footstep and landing recordings; whatever it renders is free to use,
commercial too, without credit. This cuts every single step out of those takes from its heel strike (and stops a cut
where a second hit would start, so nothing plays a ghost step), gives each surface its own character and room, keeps
only steps that are clearly different from each other, and levels each surface's steps alike.

    pavement   concrete and stone steps with a little gravel grit under them, dry: outdoors, no room
    tile       hard bright clicks with an indoor room tail
    wood       short, dull steps with a hint of a small room
    boardwalk  old floorboards moved lower, ringing like hollow planks over water, with the plank knocking back
    metal      boot steps on steel plate
    grass      soft crunches, the top rolled off
"""
import glob, os, re, sys
import numpy as np, soundfile as sf
from scipy.signal import butter, fftconvolve, resample_poly, sosfiltfilt

SR = 48000
parts = sys.argv[1]
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), '../../src/assets/sounds/steps')
rng = np.random.default_rng(593)
SAME = 0.8  # two steps that correlate more than this sound like the same step: keep one (0.85 is the bar, with room)


def hp(x, f, order=2):
    return sosfiltfilt(butter(order, f, 'high', fs=SR, output='sos'), x)


def lp(x, f, order=2):
    return sosfiltfilt(butter(order, f, 'low', fs=SR, output='sos'), x)


def envelope_db(x, win=0.004):
    n = int(win * SR)
    return 20 * np.log10(np.sqrt(np.convolve(x * x, np.ones(n) / n, mode='same')) + 1e-9)


def steps_in(path, longest):
    """Each single step in a take: from 3 ms before its attack until it has died away, the next one starts, or the
    sound swells again (a toe slap or a second foot) more than 60 ms in"""
    x, sr = sf.read(path, always_2d=True)
    assert sr == SR, path
    x = x.mean(axis=1)
    db = envelope_db(x)
    top = db.max()
    starts, i, hold = [], 0, int(0.12 * SR)
    while i < len(db):
        if db[i] > top - 18 and (i < hold or db[max(0, i - int(0.03 * SR)):i].max() < db[i] - 12):
            starts.append(i)
            i += hold
        else:
            i += 1
    cuts = []
    for k, s in enumerate(starts):
        a = max(0, s - int(0.003 * SR))
        b = min(len(x), a + int(longest * SR), starts[k + 1] - int(0.01 * SR) if k + 1 < len(starts) else len(x))
        seg, env = x[a:b].copy(), db[a:b]
        peak = int(np.argmax(np.abs(seg)))
        if peak > 0.05 * SR or len(seg) < 0.08 * SR:  # a slow swell or a scrap: not a clean heel strike
            continue
        floor = np.minimum.accumulate(env[peak:])
        again = np.nonzero((env[peak:] > floor + 8) & (np.arange(len(floor)) + peak > 0.06 * SR))[0]
        if len(again):
            seg = seg[:max(int(0.06 * SR), peak + again[0] - int(0.005 * SR))]
        cuts.append(seg)
    return cuts


def takes(name, longest):
    files = sorted(glob.glob(os.path.join(parts, f'{name}_[0-9]*.wav')), key=lambda p: int(re.findall(r'_(\d+)\.wav$', p)[0]))
    return [s for f in files for s in steps_in(f, longest)]


def fit(x, sec):
    """Exactly `sec` long: padded with silence or faded out at the end"""
    n = int(sec * SR)
    x = np.concatenate([x, np.zeros(max(0, n - len(x)))])[:n]
    f = int(min(0.05, sec * 0.3) * SR)
    x[-f:] *= np.cos(np.linspace(0, np.pi / 2, f)) ** 2
    return x


def pitch(x, semitones):
    return resample_poly(x, 1000, round(1000 * 2 ** (semitones / 12)))


def layer(x, y, db, at=0.0):
    i = int(at * SR)
    y = y / (np.abs(y).max() + 1e-9) * np.abs(x).max() * 10 ** (db / 20)
    out = np.concatenate([x, np.zeros(max(0, i + len(y) - len(x)))])
    out[i:i + len(y)] += y
    return out


def room(x, rt, wet, tone):
    """A small room: a short pre-delay, then a lowpassed tail dying away over `rt` s"""
    t = np.arange(int(rt * SR)) / SR
    ir = lp(rng.standard_normal(len(t)) * np.exp(-6.9 * t / rt), tone)
    ir = np.concatenate([np.zeros(int(0.007 * SR)), ir / np.sqrt(np.sum(ir * ir))])
    tail = fftconvolve(x, ir)
    return np.concatenate([x, np.zeros(len(tail) - len(x))]) + wet * tail


def modes(x, freqs, decay, wet):
    """A body ringing after the hit: planks, a steel deck"""
    t = np.arange(int(decay * 4 * SR)) / SR
    ir = sum(np.sin(2 * np.pi * f * (1 + rng.uniform(-0.04, 0.04)) * t) * np.exp(-t / (decay * (1 - 0.15 * k))) for k, f in enumerate(freqs))
    ir /= np.sqrt(np.sum(ir * ir))
    body = fftconvolve(x, ir)
    body *= np.abs(x).max() / (np.abs(body).max() + 1e-9)
    return np.concatenate([x, np.zeros(len(body) - len(x))]) + wet * body


def planks(x):
    """Hollow boards over water: lower, a boom of the planks, and the board knocking back a moment later"""
    x = modes(pitch(x, -2), [92, 141, 218, 333], 0.07, 0.35)
    knock = lp(x[:int(0.05 * SR)], 900)
    return layer(x, knock, -9, at=rng.uniform(0.045, 0.075))


def bright(x, amount):
    return x + amount * hp(x, 3000)


def similarity(a, b):
    n = int(0.25 * SR)
    a, b = a[:n], b[:n]
    return fftconvolve(a, b[::-1]).max() / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-9)


def pick(name, candidates, keep):
    """Up to `keep` steps that are all clearly different from each other"""
    picked = []
    for seg in candidates:
        if len(picked) >= keep:
            break
        if all(similarity(seg, p) < SAME for p in picked):
            picked.append(seg)
    print(f'{name}: {len(picked)} different steps from {len(candidates)}' + ('  (fewer than asked)' if len(picked) < keep else ''))
    return picked


def level(seg, db):
    """Every step of a surface as loud as the others: the loudest 100 ms, without the rumble and a little brighter,
    about as a loudness meter weighs it. Never over -1 dBFS."""
    seg = hp(seg, 45)
    heard = hp(seg, 120) + 0.4 * hp(seg, 2000)
    n = int(0.1 * SR)
    loudest = np.sqrt(np.convolve(heard * heard, np.ones(n) / n, mode='valid').max())
    seg = seg * 10 ** (db / 20) / (loudest + 1e-9)
    seg[:int(0.001 * SR)] *= np.linspace(0, 1, int(0.001 * SR))
    return seg / max(1, np.abs(seg).max() / 0.89)


def alternate(*pools):
    """One from each pool in turn, then whatever is left"""
    n = min(map(len, pools))
    return [s for row in zip(*pools) for s in row] + [s for p in pools for s in p[n:]]


grit = takes('gravel', 0.2)
metal_steps = takes('metal', 0.4)
stone_steps = takes('stone', 0.25)
land_concrete = takes('land_concrete', 0.5)

# name: (the candidate steps, how many different ones to keep, level dBFS)
SURFACES = {
    'pavement': (lambda: [fit(layer(hp(s, 90), grit[i % len(grit)], -15, at=0.004), 0.24)
                          for i, s in enumerate(alternate(takes('concrete', 0.24), stone_steps))], 8, -17),
    'tile': (lambda: [fit(room(bright(hp(s, 100), 0.6), 0.55, 0.3, 6500), 0.6) for s in takes('tile', 0.22)], 8, -16.5),
    'wood': (lambda: [fit(room(lp(hp(s, 70), 3200), 0.28, 0.16, 2400), 0.32) for s in takes('wood', 0.16)], 8, -18),
    'boardwalk': (lambda: [fit(lp(planks(hp(s, 50)), 5000), 0.5) for s in takes('floorboard', 0.36)], 8, -17),
    'metal': (lambda: [fit(hp(s, 70), 0.4) for s in metal_steps], 8, -16),
    'grass': (lambda: [fit(lp(hp(s, 80), 5500), 0.3) for s in takes('grass', 0.3)], 8, -19.5),
    'land_pavement': (lambda: [fit(layer(hp(s, 50), stone_steps[i % len(stone_steps)], -6), 0.45)
                               for i, s in enumerate(land_concrete)], 4, -14),
    'land_tile': (lambda: [fit(room(bright(hp(s, 60), 0.5), 0.6, 0.3, 6500), 0.8) for s in land_concrete], 4, -14),
    'land_metal': (lambda: [fit(modes(layer(hp(s, 50), metal_steps[i % len(metal_steps)], 0), [415, 683, 1129, 1871, 2650], 0.12, 0.35), 0.8)
                            for i, s in enumerate(land_concrete)], 4, -13),
    'land_wood': (lambda: [fit(room(lp(hp(s, 50), 3500), 0.3, 0.14, 2400), 0.55) for s in takes('land_wood', 0.5)], 4, -14.5),
    'land_boardwalk': (lambda: [fit(lp(planks(hp(s, 40)), 5000), 0.7) for s in takes('land_wood', 0.5)], 4, -14),
    'land_grass': (lambda: [fit(lp(hp(s, 50), 2800), 0.5) for s in alternate(takes('land_grass', 0.5), takes('land_soft', 0.4))], 4, -18),
}

os.makedirs(out, exist_ok=True)
for old in glob.glob(os.path.join(out, '*.ogg')):
    os.remove(old)
for name, (make, keep, db) in SURFACES.items():
    for k, seg in enumerate(pick(name, make(), keep), 1):
        sf.write(os.path.join(out, f'{name}_{k}.ogg'), level(seg, db), SR, format='OGG', subtype='VORBIS')
