"""Builds the footstep sounds in src/assets/sounds/steps from earshot's public-domain recordings (#593).

    earshot make --spec art/sounds/footsteps.parts.json -o <parts>      # see docs/AGENT_SKILLS.md for earshot
    <earshot's python> art/sounds/footsteps.py <parts> [<out>]

earshot renders new takes of public-domain (CC0) footstep and landing recordings; whatever it renders is free to use,
commercial too, without credit. This cuts every single step out of those takes from its heel strike (and stops a cut
where a second hit would start, so nothing plays a ghost step), gives each surface its own character and room, keeps
only steps that are clearly different from each other, and levels each surface's steps alike.

    pavement   concrete and stone steps with gritty gravel scuff and crunch (1.5-6.5 kHz), fully dry, tails dying away
    tile       hard bright clicks in a hard room: clear first reflections and a tail of about 0.6 s
    wood       low, dull steps indoors, in a small room you can hear: close first reflections and a 0.25 s tail
    boardwalk  a dry, bright, hollow wooden tock outdoors: loud pitched plank tones (480-1010 Hz), no room
    metal      boot steps on steel plate, each with a short pitched ring (about 640 Hz and its bell-like partials)
    grass      a soft swish and rustle of grass and leaves (2-8 kHz), little low thud

Every tail dies away on its own or over a fade of 50 ms or more: nothing stops dead.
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
    """Each single step in a take: from 3 ms before its attack until it has died away, the next one starts, or another
    footfall begins. The toe coming down 60-150 ms after the heel is part of the same step and stays: cutting it off
    is what stops a tail short."""
    x, sr = sf.read(path, always_2d=True)
    assert sr == SR, path
    x = x.mean(axis=1)
    db = envelope_db(x)
    smooth = envelope_db(x, 0.015)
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
        seg, env = x[a:b].copy(), smooth[a:b]
        peak = int(np.argmax(np.abs(seg)))
        if peak > 0.05 * SR or len(seg) < 0.08 * SR:  # a slow swell or a scrap: not a clean heel strike
            continue
        # another footfall: the (15 ms) level climbing 10 dB back up, to within 15 dB of the step's own peak, after the
        # heel and toe are done
        floor = np.minimum.accumulate(env[peak:])
        again = np.nonzero((env[peak:] > floor + 10) & (env[peak:] > env.max() - 15) & (np.arange(len(floor)) + peak > 0.16 * SR))[0]
        if len(again):
            quiet = peak + int(np.argmin(env[peak:peak + again[0]]))  # the lull before the next footfall rises
            seg = die_away(seg[:quiet], 0.08)
        cuts.append(fade_out(seg, 0.05))
    return cuts


def fade_out(x, sec):
    """Let the tail die away over `sec` (at most half the sound), never a hard stop"""
    x = x.copy()
    f = int(min(sec, len(x) / SR * 0.5) * SR)
    x[-f:] *= np.cos(np.linspace(0, np.pi / 2, f)) ** 2
    return x


def takes(name, longest):
    """Every usable step of `name`'s takes, and of its second batch (`<name>_b`, more seeds) when there is one"""
    def batch(n):
        return sorted(glob.glob(os.path.join(parts, f'{n}_[0-9]*.wav')), key=lambda p: int(re.findall(r'_(\d+)\.wav$', p)[0]))
    return [s for f in batch(name) + batch(f'{name}_b') for s in steps_in(f, longest)]


def scuff(sec=0.09):
    """Grit under a shoe: a crunch of 1.5-6 kHz noise dying away over about `sec`"""
    t = np.arange(int(sec * 3 * SR)) / SR
    return bp(rng.standard_normal(len(t)), 1500, 6000) * np.exp(-t / (sec / 2.5))


def die_away(x, sec):
    """A rustle has no clean end of its own: make its last `sec` die away smoothly, 45 dB down to the end"""
    x = x.copy()
    n = int(min(sec, len(x) / SR * 0.6) * SR)
    x[-n:] *= np.exp(np.linspace(0, np.log(10 ** (-45 / 20)), n))
    return x


def fit(x, sec):
    """At most `sec` long, the last 60 ms faded out if it has to be shortened"""
    n = int(sec * SR)
    return fade_out(x[:n], 0.06) if len(x) > n else x


def pitch(x, semitones):
    return resample_poly(x, 1000, round(1000 * 2 ** (semitones / 12)))


def layer(x, y, db, at=0.0):
    i = int(at * SR)
    y = y / (np.abs(y).max() + 1e-9) * np.abs(x).max() * 10 ** (db / 20)
    out = np.concatenate([x, np.zeros(max(0, i + len(y) - len(x)))])
    out[i:i + len(y)] += y
    return out


def room(x, rt, wet, tone, early=()):
    """A room: the walls' first reflections (`early`: delay ms, level), then a lowpassed tail dying away over `rt` s"""
    t = np.arange(int(rt * SR)) / SR
    ir = lp(rng.standard_normal(len(t)) * np.exp(-6.9 * t / rt), tone)
    ir = np.concatenate([np.zeros(int(0.007 * SR)), ir / np.sqrt(np.sum(ir * ir))])
    for ms, g in early:
        ir[int(ms / 1000 * SR)] += g
    tail = fftconvolve(x, ir)
    return np.concatenate([x, np.zeros(len(tail) - len(x))]) + wet * tail


def modes(x, freqs, decay, wet):
    """A body ringing after the hit: planks, a steel deck"""
    t = np.arange(int(decay * 7 * SR)) / SR  # long enough to die away (-60 dB) on its own
    ir = sum(np.sin(2 * np.pi * f * (1 + rng.uniform(-0.04, 0.04)) * t) * np.exp(-t / (decay * (1 - 0.15 * k))) for k, f in enumerate(freqs))
    ir /= np.sqrt(np.sum(ir * ir))
    body = fftconvolve(x, ir)
    body *= np.abs(x).max() / (np.abs(body).max() + 1e-9)
    return np.concatenate([x, np.zeros(len(body) - len(x))]) + wet * body


def planks(x):
    """Hollow boards over water, outdoors: a dry, bright wooden tock. The board's noise dies away smoothly under loud,
    clearly pitched plank tones (480-1010 Hz). No low boom (that reads as earth), no second strike, no room."""
    # the plank is struck once: the shoe's own noise fades out over 30-90 ms (before any toe-down), the plank rings on
    return modes(die_away(hp(x, 260)[:int(0.09 * SR)], 0.06), [482, 721, 1013], 0.065, 1.1)


def bp(x, lo, hi):
    return sosfiltfilt(butter(2, [lo, hi], 'band', fs=SR, output='sos'), x)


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


def ungate(x):
    """Some recordings were gated: their tail falls off a cliff into silence. Carry each such tail on down with a
    breath of matching noise dying away to -60 dB, so it ends the way a real one does."""
    x = x.copy()
    n = int(0.002 * SR)
    env = envelope_db(x, 0.002)
    top = env.max()
    peak = int(np.argmax(env))
    for i in range(peak, len(x) - 2 * n, n):
        if env[i] < top - 25 and env[i + 2 * n] < env[i] - 15 and env[i + 2 * n:i + 30 * n].max() < env[i] - 12:
            t = np.arange(int(0.1 * SR)) / SR
            rms = np.sqrt(np.mean(x[i - 4 * n:i] ** 2))
            tail = bp(rng.standard_normal(len(t)), 400, 5000)
            tail *= rms / np.sqrt(np.mean(tail[:4 * n] ** 2)) * np.exp(-t / 0.014)
            end = min(len(x), i + len(t))
            x = np.concatenate([x, np.zeros(max(0, i + len(t) - len(x)))])
            x[i:i + len(t)] += tail
            break
    return x


def level(seg, db):
    """Every step of a surface as loud as the others: the loudest 100 ms, without the rumble and a little brighter,
    about as a loudness meter weighs it. Never over -1 dBFS."""
    seg = hp(ungate(seg), 45)
    walked = lp(seg, 6500)  # as a walk plays it (footstepSounds.ts), so every surface walks at one level
    heard = hp(walked, 120) + 0.4 * hp(walked, 2000)
    n = int(0.1 * SR)
    loudest = np.sqrt(np.convolve(heard * heard, np.ones(n) / n, mode='valid').max())
    seg = seg * 10 ** (db / 20) / (loudest + 1e-9)
    seg[:int(0.001 * SR)] *= np.linspace(0, 1, int(0.001 * SR))
    seg = np.trim_zeros(seg, 'b')
    seg = fade_out(seg, 0.03)  # what is left of the tail by now is far down: this only keeps the very end clean
    return seg / max(1, np.abs(seg).max() / 0.89)


def alternate(*pools):
    """One from each pool in turn, then whatever is left"""
    n = min(map(len, pools))
    return [s for row in zip(*pools) for s in row] + [s for p in pools for s in p[n:]]


grit = takes('gravel', 0.2)
metal_steps = takes('metal', 0.4)
stone_steps = takes('stone', 0.25)
leaves = takes('leaves', 0.7)
# first reflections (ms, level): a small room's close walls, and a tiled hall's harder, farther ones
SMALL_ROOM = [(5, 0.55), (9, 0.45), (14, 0.35), (21, 0.3), (29, 0.2)]
TILE_WALLS = [(8, 0.5), (15, 0.45), (24, 0.35), (37, 0.3), (52, 0.2)]
land_concrete = takes('land_concrete', 0.5)

# name: (the candidate steps, how many different ones to keep, level dBFS). The step levels are matched so every
# surface walks equally loud in the game (measured on a walk route), pavement leading.
SURFACES = {
    'pavement': (lambda: [die_away(layer(layer(hp(s, 150), bp(grit[i % len(grit)], 2800, 6500), -3, at=0.003), scuff(), -8, at=0.004), 0.2)
                          for i, s in enumerate(alternate(takes('concrete', 0.3), takes('stone', 0.3)))], 12, -17),
    'tile': (lambda: [room(bright(hp(s, 160), 1.3), 0.6, 0.9, 8000, TILE_WALLS) for s in takes('tile', 0.22)], 10, -19),
    'wood': (lambda: [room(die_away(lp(hp(s, 60), 2200), 0.1), 0.25, 0.75, 2000, SMALL_ROOM) for s in takes('wood', 0.2)], 12, -19),
    'boardwalk': (lambda: [lp(planks(s), 9000) for s in takes('floorboard', 0.3)], 12, -16),
    'metal': (lambda: [modes(hp(s, 90), [640, 1766, 3010], 0.085, 0.45) for s in metal_steps], 12, -18.5),
    'grass': (lambda: [die_away(layer(hp(s, 320), hp(leaves[i % len(leaves)], 1800), -4, at=0.005), 0.3)
                       for i, s in enumerate(takes('grass', 0.7))], 12, -20),
    'land_pavement': (lambda: [layer(hp(s, 60), stone_steps[i % len(stone_steps)], -6) for i, s in enumerate(land_concrete)], 4, -14),
    'land_tile': (lambda: [room(bright(hp(s, 70), 0.8), 0.6, 0.8, 8000, TILE_WALLS) for s in land_concrete], 4, -14),
    'land_metal': (lambda: [modes(layer(hp(s, 60), metal_steps[i % len(metal_steps)], 0), [415, 683, 1129, 1871, 2650], 0.12, 0.35)
                            for i, s in enumerate(land_concrete)], 4, -13),
    'land_wood': (lambda: [room(lp(hp(s, 60), 2400), 0.25, 0.6, 2000, SMALL_ROOM) for s in takes('land_wood', 0.5)], 4, -14.5),
    'land_boardwalk': (lambda: [lp(planks(s), 9000) for s in takes('land_wood', 0.5)], 4, -14),
    'land_grass': (lambda: [die_away(layer(lp(hp(s, 60), 4000), hp(leaves[i % len(leaves)], 1500), -5, at=0.01), 0.25)
                            for i, s in enumerate(alternate(takes('land_grass', 0.5), takes('land_soft', 0.4)))], 4, -17),
}

os.makedirs(out, exist_ok=True)
for old in glob.glob(os.path.join(out, '*.ogg')):
    os.remove(old)
for name, (make, keep, db) in SURFACES.items():
    for k, seg in enumerate(pick(name, make(), keep), 1):
        sf.write(os.path.join(out, f'{name}_{k}.ogg'), level(seg, db), SR, format='OGG', subtype='VORBIS')
