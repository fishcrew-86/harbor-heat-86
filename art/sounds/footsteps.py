"""Builds the footstep sounds in src/assets/sounds/steps from earshot's public-domain recordings (#593).

    earshot make --spec art/sounds/footsteps.parts.json -o <parts>      # see docs/AGENT_SKILLS.md for earshot
    <earshot's python> art/sounds/footsteps.py <parts> [<out>]

earshot renders new takes of public-domain (CC0) footstep and landing recordings; whatever it renders is free to use,
commercial too, without credit. A take can hold more than one step, or start late: this cuts every single step out of
them, from its heel strike, drops the takes that are the same step again, and levels each surface's steps alike, so the
game can start one on the frame the foot comes down.
"""
import glob, os, re, sys
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfiltfilt

SR = 48000
parts = sys.argv[1]
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), '../../src/assets/sounds/steps')

# name: (takes to keep, longest cut s, level: dBFS RMS of the loudest 100 ms, weighted roughly as the ear does). The surfaces are levelled against each
# other by ear-ish rules: grass is softer than pavement, metal rings a little over it.
# A surface can draw on more than one recording (`SOURCES`), for more different steps.
SOURCES = {'pavement': ['pavement', 'stone'], 'grass': ['grass', 'dry_grass']}
KINDS = {
    'pavement': (6, 0.30, -17), 'wood': (6, 0.30, -17), 'boardwalk': (6, 0.38, -17), 'tile': (6, 0.32, -17),
    'metal': (6, 0.36, -16), 'grass': (6, 0.34, -18.5),
    'land_hard': (3, 0.45, -14), 'land_wood': (3, 0.5, -14), 'land_grass': (3, 0.45, -16),
}


def envelope(x, win=0.004):
    n = int(win * SR)
    return np.sqrt(np.convolve(x * x, np.ones(n) / n, mode='same')) + 1e-9


def events(x, longest):
    """Each step in a take: from 3 ms before its attack to where it has died away or the next one starts"""
    db = 20 * np.log10(envelope(x))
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
        seg = x[a:b].copy()
        peak = np.argmax(np.abs(seg))
        if peak > 0.12 * SR or len(seg) < 0.08 * SR:  # a slow swell or a scrap: not a clean heel strike
            continue
        cuts.append(seg)
    return cuts


def same(a, b):
    """The same take again (earshot's new takes of one recording differ a little, which is variation worth keeping)"""
    n = min(len(a), len(b), int(0.06 * SR))
    a, b = a[:n], b[:n]
    c = np.correlate(a, b, 'full')
    return c.max() / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-9) > 0.995


def finish(seg, level):
    seg = sosfiltfilt(butter(2, 55, 'high', fs=SR, output='sos'), seg)
    f = int(min(0.06, len(seg) / SR * 0.4) * SR)
    seg[-f:] *= np.cos(np.linspace(0, np.pi / 2, f)) ** 2
    seg[:int(0.001 * SR)] *= np.linspace(0, 1, int(0.001 * SR))
    # every take of a surface as loud as the others: the loudest 100 ms, without the rumble and a little brighter,
    # about as a loudness meter weighs it
    heard = sosfiltfilt(butter(2, 120, 'high', fs=SR, output='sos'), seg)
    heard = heard + 0.4 * sosfiltfilt(butter(2, 2000, 'high', fs=SR, output='sos'), seg)
    n = int(0.1 * SR)
    loudest = np.sqrt(np.convolve(heard * heard, np.ones(n) / n, mode='valid').max())
    seg = seg * 10 ** (level / 20) / (loudest + 1e-9)
    return seg / max(1, np.abs(seg).max() / 0.89)  # never over -1 dBFS


os.makedirs(out, exist_ok=True)
for old in glob.glob(os.path.join(out, '*.ogg')):
    os.remove(old)
for name, (keep, longest, level) in KINDS.items():
    takes = lambda src: sorted(glob.glob(os.path.join(parts, f'{src}_[0-9]*.wav')), key=lambda p: int(re.findall(r'_(\d+)\.wav$', p)[0]))
    files = [f for row in zip(*map(takes, SOURCES.get(name, [name]))) for f in row]  # alternating the recordings
    picked = []
    for path in files:
        x, sr = sf.read(path, always_2d=True)
        assert sr == SR, path
        for seg in events(x.mean(axis=1), longest):
            if len(picked) < keep and not any(same(seg, p) for p in picked):
                picked.append(seg)
    if len(picked) < keep:
        print(f'{name}: only {len(picked)} different steps in {len(files)} takes')
    for k, seg in enumerate(picked, 1):
        sf.write(os.path.join(out, f'{name}_{k}.ogg'), finish(seg, level), SR, format='OGG', subtype='VORBIS')
    print(name, len(picked), [round(len(s) / SR, 2) for s in picked])
