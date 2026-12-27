---
name: autonomous-playtest
description: Run an autonomous recorded playtest tour and dispatch a fresh-context blind reviewer to log visual, lighting, HUD, clipping, and AI issues into a QA report.
---

# Autonomous Recorded Playtest

Run a scripted gameplay tour in the real rendered game, then let a fresh-context blind reviewer inspect the stills and write a structured findings table without seeing any source code or diffs.

## Workflow

1. **Record a tour:**
   ```bash
   npm run qa:playtest -- --list
   npm run qa:playtest -- night_checkpoint --out agent-captures/qa-night
   ```
   This invokes `npm run record` with `--stills` and writes:
   - `<out>/stills/*.png` — key-beat captures from the real rendered game
   - `<out>/manifest.json` — tour metadata, video path, logs, and page errors
   - `<out>/blind-review-prompt.md` — clean prompt ready for a fresh-context reviewer

2. **Run a fresh-context blind review:**
   Invoke a read-only subagent with the exact contents of `<out>/blind-review-prompt.md`. Do not include source code, diffs, or implementation notes in the prompt.

3. **Save and triage findings:**
   Combine the manifest and reviewer notes into `<out>/qa-report.md` (using `formatQaReport` if scripting), reproduce any valid P0–P2 findings on `origin/main`, and file GitHub issues for the ones worth fixing. Never commit `agent-captures/`.
