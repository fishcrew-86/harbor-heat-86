"""Builds the car sounds in src/assets/sounds/cars with earshot (#782): tyres sliding, and crashes hard and light.

    python art/sounds/cars.py [<out>]      # needs earshot (github.com/Leonxlnx/earshot), numpy, soundfile and ffmpeg

earshot renders new takes of its public-domain recordings: free to use, without credit. The crashes are a car door
slammed lower, sheet metal scraping, a thud and a little glass; the skid is its tyre screech, made into a loop here.
"""
import os, subprocess, sys, tempfile
import numpy as np, soundfile as sf
from earshot import api

out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '../../src/assets/sounds/cars')
tmp = tempfile.mkdtemp()


def crash(seed):
    return {'name': 'car_crash', 'says': 'a car crashing into a wall', 'space': 'dry', 'dur': 1.5, 'layers': [
        {'sound': 'car_door/slam', 'pitch': -3, 'seed': seed},
        {'sound': 'gate/metal', 'stretch': 0.83, 'gain': -11.5, 'seed': seed, 'cut': [0, 1.2], 'fade_out': 0.3},
        {'sound': 'dart/hit', 'dur': 1.2, 'gain': -8, 'seed': seed, 'fade_out': 0.4},
        {'sound': 'glass/break', 'at': 0.05, 'gain': -14, 'seed': seed}]}


def bump(seed):
    return {'name': 'car_bump', 'says': 'a car bumping into a wall', 'space': 'dry', 'dur': 0.8, 'layers': [
        {'sound': 'car_door/slam', 'pitch': -2, 'seed': seed},
        {'sound': 'gate/metal', 'stretch': 0.83, 'gain': -18, 'seed': seed, 'cut': [0, 0.5], 'fade_out': 0.2}]}


def ogg(name, x, sr, peak):
    wav = os.path.join(tmp, f'{name}.wav')
    sf.write(wav, x / np.abs(x).max() * peak, sr)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-ac', '1', '-c:a', 'libvorbis', '-q:a', '5', '-map_metadata', '-1', os.path.join(out, f'{name}.ogg')], check=True)


def render(name, **make):
    wav = os.path.join(tmp, f'{name}.wav')
    api.make(out=wav, **make)
    x, sr = sf.read(wav)
    return (x.mean(1) if x.ndim > 1 else x), sr


os.makedirs(out, exist_ok=True)
for i, seed in enumerate([0, 1, 2], 1):
    ogg(f'car_crash_{i}', *render(f'crash{i}', want='a car crashing into a wall', recipe=crash(seed)), 0.9)
for i, seed in enumerate([1, 2], 1):
    ogg(f'car_bump_{i}', *render(f'bump{i}', want='a car bumping into a wall', recipe=bump(seed)), 0.7)

# the screech, its end laid over its start so it repeats without a seam
x, sr = render('skid', want='car tyres screeching', sound='tyres/screech', dur=3, seed=0)
f = int(0.4 * sr)
t = np.linspace(0, np.pi / 2, f)
loop = x[:-f].copy()
loop[:f] = x[-f:] * np.cos(t) + x[:f] * np.sin(t)
ogg('car_skid', loop, sr, 0.8)
