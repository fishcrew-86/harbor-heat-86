"""Turns picked radio candidates into the game's tracks: python art/radio/publish.py <candidates folder> sw01 fk02 rk04 ...

Trims silence, evens out loudness (-16 LUFS), fades the end so songs run into each other cleanly, encodes 48 kbps Opus into
public/radio, and writes each station's playlist with exact lengths into src/game/data/radioStations.ts. Needs ffmpeg.
With --preview <folder> it only encodes there, and leaves the game alone.
"""
import argparse, json, re, subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LUFS, PEAK, FADE, LIMIT_MB = -16, -1.5, 2.5, 20
ap = argparse.ArgumentParser()
ap.add_argument('candidates', type=Path)
ap.add_argument('ids', nargs='+')
ap.add_argument('--preview', type=Path)
a = ap.parse_args()
spec = json.loads((ROOT / 'art/radio/tracks.json').read_text(encoding='utf8'))
tracks = [t for t in spec['tracks'] if t['id'] in a.ids]
assert len(tracks) == len(set(a.ids)), 'unknown id'
out = a.preview or ROOT / 'public/radio'
out.mkdir(parents=True, exist_ok=True)

def run(*cmd):
    return subprocess.run([str(c) for c in cmd], check=True, capture_output=True, text=True, encoding='utf8')

def seconds(path):
    return float(run('ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path).stdout)

def encode(t):
    src, wav, ogg = a.candidates / f"{t['id']}.flac", out / f"{t['id']}.wav", out / f"{t['id']}.ogg"
    edge = 'silenceremove=start_periods=1:start_threshold=-50dB,areverse'
    run('ffmpeg', '-y', '-i', src, '-af', f'{edge},{edge}', '-ar', 48000, wav)
    fade = f'afade=t=out:st={max(0, seconds(wav) - FADE):.3f}:d={FADE}'
    norm = f'loudnorm=I={LUFS}:TP={PEAK}:LRA=11'
    log = run('ffmpeg', '-i', wav, '-af', f'{fade},{norm}:print_format=json', '-f', 'null', '-').stderr
    m = json.loads(log[log.rindex('{'):log.rindex('}') + 1])
    norm += f":measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true"
    run('ffmpeg', '-y', '-i', wav, '-af', f'{fade},{norm}', '-ar', 48000, '-c:a', 'libopus', '-b:a', '48k', '-map_metadata', -1, '-metadata', f"title={t['title']}", ogg)
    wav.unlink()
    return {**t, 'sec': round(seconds(ogg), 3), 'bytes': ogg.stat().st_size}

with ThreadPoolExecutor(4) as pool:
    done = list(pool.map(encode, tracks))
mb = sum(t['bytes'] for t in done) / 1e6
print(f'{len(done)} tracks, {mb:.1f} MB, {sum(t["sec"] for t in done) / 60:.0f} min')
if not a.preview:
    assert mb <= LIMIT_MB, f'over the {LIMIT_MB} MB budget (ADR-031)'
    ts = ROOT / 'src/game/data/radioStations.ts'
    code = ts.read_bytes().decode('utf8')
    for station in dict.fromkeys(t['station'] for t in done):
        rows = ''.join(f"\n      {{ file: '{t['id']}.ogg', title: {json.dumps(t['title'])}, sec: {t['sec']} }}," for t in done if t['station'] == station)
        code, n = re.subn(rf"(  {station}: \{{.*?tracks: )\[.*?\](,? \}})", lambda m: f'{m[1]}[{rows}\n    ]{m[2]}', code, count=1, flags=re.S)
        assert n == 1, station
    ts.write_bytes(code.encode('utf8'))
    keep = {f"{t['id']}.ogg" for t in done}
    print('not in any playlist:', [p.name for p in out.glob('*.ogg') if p.name not in keep])
