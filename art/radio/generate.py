"""Generates radio track candidates with ACE-Step 1.5 (ADR-031). Never runs in the game or its build.

Run with ACE-Step's own Python, from anywhere:
  <ACE-Step>/venv_rocm/Scripts/python.exe art/radio/generate.py --ace <ACE-Step> --out <folder> [--only id,id] [--seconds 120]
Each entry of tracks.json becomes <out>/<id>.flac. Tracks that already exist are skipped, so a stopped run can be resumed.
"""
import argparse, json, os, shutil, sys, time, types
from pathlib import Path

ap = argparse.ArgumentParser()
ap.add_argument('--ace', required=True)
ap.add_argument('--out', required=True)
ap.add_argument('--only', default='')
ap.add_argument('--seconds', type=float, default=0)
a = ap.parse_args()
spec = json.loads((Path(__file__).parent / 'tracks.json').read_text(encoding='utf8'))
out = Path(a.out).resolve()
out.mkdir(parents=True, exist_ok=True)

# What ACE-Step's own AMD launcher sets (start_api_server_rocm.bat); harmless on other cards
os.environ.setdefault('ACESTEP_LM_BACKEND', 'pt')
os.environ.setdefault('TORCH_COMPILE_BACKEND', 'eager')
os.environ.setdefault('MIOPEN_FIND_MODE', 'FAST')
os.environ.setdefault('TOKENIZERS_PARALLELISM', 'false')
os.chdir(a.ace)
sys.path.insert(0, a.ace)
import torch

# AMD's Windows build of PyTorch has no multi-GPU support, but vector_quantize_pytorch imports its module by name. One card never calls it.
if not torch.distributed.is_available():
    torch.distributed.nn = sys.modules['torch.distributed.nn'] = types.ModuleType('torch.distributed.nn')
from acestep.handler import AceStepHandler
from acestep.inference import GenerationConfig, GenerationParams, generate_music
from acestep.llm_inference import LLMHandler

dit, llm = AceStepHandler(), LLMHandler()
for status, ok in (
    dit.initialize_service(project_root=a.ace, config_path=spec['model']['dit'], device='cuda', offload_to_cpu=True),
    llm.initialize(checkpoint_dir=str(Path(a.ace) / 'checkpoints'), lm_model_path=spec['model']['lm'], backend='pt', device='cuda', offload_to_cpu=True),
):
    print(status, flush=True)
    if not ok:
        sys.exit('A model did not load')

by_id = {t['id']: t for t in spec['tracks']}
for t in [by_id[i] for i in a.only.split(',')] if a.only else spec['tracks']:
    dest = out / f"{t['id']}.flac"
    if dest.exists():
        continue
    began = time.time()
    params = GenerationParams(caption=f"{t['prompt']}, {t.get('style') or spec['styles'][t['station']]}",
                              lyrics=t.get('lyrics', '[Instrumental]'), instrumental='lyrics' not in t, vocal_language='en' if 'lyrics' in t else 'unknown',
                              bpm=t['bpm'], keyscale=t['key'], timesignature='4', duration=a.seconds or spec['seconds'],
                              inference_steps=spec['model']['steps'], seed=t['seed'], thinking=True)
    r = generate_music(dit, llm, params, GenerationConfig(batch_size=1, use_random_seed=False, seeds=[t['seed']], audio_format='flac'), save_dir=str(out / 'raw'))
    if not r.success:
        print('FAILED', t['id'], r.error, flush=True)
        continue
    shutil.move(r.audios[0]['path'], dest)
    print(f"OK {t['id']} {time.time() - began:.0f}s", flush=True)
