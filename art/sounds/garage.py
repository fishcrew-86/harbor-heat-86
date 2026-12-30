"""Builds the roll-up garage door sounds in src/assets/sounds/feedback from real recordings (#714).

    <python with numpy, scipy, soundfile> art/sounds/garage.py <recordings> <out> [roller | electric | clanging]

<recordings> holds the Freesound previews named by number (202666.mp3 ...). The game's door takes 1.6 s to open and
2.2 s to shut (sim/doors.ts), so each sound is the start of a real run faded into the end of the same run, with the
door's own clunk landing as it stops. Sources, all CC0 1.0 (public domain), freesound.org/s/<number>:
  202666  "Automatic Garage Roller Door Opening", freesoundjon01     202667  the same door closing
  611828  "Garage Door Open/Close", Spencer_Eisenhauer               593200  "Garage Door Closes", dannydandanshababaloo
  815469  "Garage Door Opening, Creaking, Metal Clanging", EvocativeAudio
  624397  "Garage door closing", Walking.With.Microphones (the thud on the concrete)
"""
import os, sys
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfiltfilt, resample_poly

SR, OPEN, SHUT, FADE = 48000, 1.6, 2.2, 0.25
src, out = sys.argv[1], sys.argv[2]
pick = sys.argv[3] if len(sys.argv) > 3 else 'clanging'


def load(name):
    x, sr = sf.read(os.path.join(src, name + '.mp3'), always_2d=True)
    x = x.mean(axis=1)
    if sr != SR:
        x = resample_poly(x, SR // 100, sr // 100)
    return sosfiltfilt(butter(2, 45, 'high', fs=SR, output='sos'), x)


def hit(x, frm, to):
    """When a clunk starts: the first moment between `frm` and `to` s near the loudest one"""
    part = np.abs(x[int(frm * SR):int(to * SR)])
    return frm + np.argmax(part > 0.5 * part.max()) / SR


def run(x, start, stop, sec, tail, after=None):
    """The run from `start` s, faded into the last of it so the clunk at `stop` s lands at `sec`, then `tail` s more"""
    head = 0.45 * sec
    a = x[int(start * SR):int((start + head + FADE) * SR)].copy()
    b = x[int((stop - sec + head) * SR):int((stop + tail) * SR)].copy()
    n, k = int(FADE * SR), int(head * SR)
    level = np.sqrt((a[-n:] ** 2).mean() / (b[:n] ** 2).mean())
    a *= min(1.5, max(0.67, 1 / level)) ** 0.5  # meet halfway, so the join does not step
    ramp = np.linspace(0, np.pi / 2, n)
    y = np.zeros(k + len(b))
    a[-n:] *= np.cos(ramp)
    b[:n] *= np.sin(ramp)
    y[:len(a)] += a
    y[k:] += b
    y[:int(0.008 * SR)] *= np.linspace(0, 1, int(0.008 * SR))
    return y


def norm(x, frm=0.0, to=None):
    """As loud as the part from `frm` to `to` s says"""
    part = x[int(frm * SR):int(to * SR) if to else None]
    return x / np.sqrt((part ** 2).mean())


def thud(y, at, db, low=2600):
    """The door meeting the concrete at `at` s, `db` over the run"""
    t = load('624397')
    i = int(hit(t, 0.4, 0.9) * SR) - int(0.004 * SR)
    t = t[i:i + int(0.75 * SR)] * np.exp(-np.arange(int(0.75 * SR)) / SR / 0.22)
    t = sosfiltfilt(butter(2, low, 'low', fs=SR, output='sos'), t)
    t = t / np.sqrt((t[:int(0.12 * SR)] ** 2).mean()) * 10 ** (db / 20)
    i = int(at * SR)
    z = np.zeros(max(len(y), i + len(t)))
    z[:len(y)] = y
    z[i:i + len(t)] += t
    return z


def low(x, hz):
    return sosfiltfilt(butter(4, hz, 'low', fs=SR, output='sos'), x)


def clunk(y, at, db):
    """The first door's own stop at the top, laid at `at` s"""
    x = load('202666')
    i = int(hit(x, 11.0, 11.7) * SR) - int(0.003 * SR)
    x = x[i:i + int(0.5 * SR)] * np.exp(-np.arange(int(0.5 * SR)) / SR / 0.12)
    x = x / np.sqrt((x[:int(0.08 * SR)] ** 2).mean()) * 10 ** (db / 20)
    i = int(at * SR)
    y = y.copy()
    n = min(len(x), len(y) - i)
    y[i:i + n] += x[:n]
    return y


def settle(y, at, sec):
    """The motor dies away from `at` s"""
    t = np.arange(len(y)) / SR - at
    return y * np.where(t > 0, np.exp(-np.maximum(t, 0) / sec), 1)


def soften(y, sec, db):
    """The first `sec` s turned down by `db`, easing back to full"""
    n = int(sec * SR)
    y = y.copy()
    y[:n] *= 10 ** (np.linspace(-db, 0, n) / 20)
    return y


def finish(y, lufs_like, tail_fade=0.3):
    n = int(tail_fade * SR)
    y[-n:] *= np.cos(np.linspace(0, np.pi / 2, n)) ** 2
    y = y / np.sqrt((y[:int(1.5 * SR)] ** 2).mean()) * 10 ** (lufs_like / 20)
    return np.tanh(y / 0.85) * 0.85  # rounds off the clunks, never clips


def build(kind):
    if kind == 'roller':
        o, c = load('202666'), load('202667')
        opening = run(o, hit(o, 1.0, 1.6) - 0.02, hit(o, 11.0, 11.7), OPEN, 0.8)
        shutting = low(run(c, 5.35, hit(c, 10.3, 11.7), SHUT, 0.5), 8000)  # its hinges squeal above this
        thump = 9
    elif kind == 'electric':
        o = load('611828')
        opening = run(o, 0.0, hit(o, 11.2, 12.0), OPEN, 0.8)
        shutting = run(o, hit(o, 14.4, 15.1) - 0.02, hit(o, 25.4, 26.1), SHUT, 0.5)
        thump = 11
    else:
        o, c = load('815469'), load('593200')
        # the same door both ways: the other recording's motor whines at 3.9 kHz, so its panels are kept below that here
        opening = soften(norm(run(c, hit(c, 2.3, 3.0) - 0.02, 4.75, OPEN, 0.5)), 0.3, 6)
        opening += 0.5 * norm(low(run(o, 6.0, 12.0, OPEN, 0.5), 2600))[:len(opening)]
        opening = clunk(settle(norm(opening, 0.2, 1.4), OPEN + 0.03, 0.18), OPEN, 11)
        shutting = soften(norm(run(c, hit(c, 2.3, 3.0) - 0.02, 4.75, SHUT, 0.5)), 0.5, 9)
        panels = norm(run(o, 6.0, 12.0, SHUT, 0.5))  # loose panels under the ratchet
        shutting += 0.5 * panels[:len(shutting)]
        thump = 10
    shutting = thud(settle(norm(shutting, 0.2, 1.8), SHUT + 0.03, 0.18), SHUT, thump)
    return finish(norm(opening), -19), finish(shutting, -20)


os.makedirs(out, exist_ok=True)
for name, y in zip(('garage_door_open', 'garage_door_close'), build(pick)):
    sf.write(os.path.join(out, name + '.ogg'), y.astype(np.float32), SR, format='OGG', subtype='VORBIS')
    print(f'{pick} {name}: {len(y) / SR:.2f} s, peak {np.abs(y).max():.2f}')
