<!-- Tick every box, or delete the lines that don't apply: `npm run work:ready` refuses unticked boxes. -->

## Summary
<!-- What does this PR change and why? -->

## Milestone & Design Alignment
- **Milestone:** <!-- Milestone 1 / Milestone 2 / Milestone 3 / Bugfix / Docs -->
- **Related ADR(s) in `docs/DESIGN_DECISIONS.md`:** <!-- e.g., ADR-007, ADR-008 -->
- **Aligned with "Play Your Way" (zero FOMO / no forced hustle dependencies):** Yes / N/A

## Verification Checklist
- [ ] `npm run typecheck` passes (0 errors)
- [ ] `npm run verify:spatial` passes (0 errors)
- [ ] `npm run build` succeeds
- [ ] Scenarios for this change pass locally, and all of them pass on GitHub (add or update a scenario when you change a gameplay loop)
- [ ] Scoped to **one issue** (`Closes #N` above); follow-ups go in a new PR
- [ ] The developer saw the result and approved it (or moved on without tweaks) before this was marked ready
- [ ] Player-facing change (visuals, HUD, motion, sound, feel, map): **blind reviewer** picked it, ≥90% confidence, no regressions (table below), or N/A for pure logic
- [ ] In-game screenshots attached below for anything visible added/changed (before/after where applicable), and playable audio file(s) attached/linked for anything audible added/changed, or N/A for pure logic
- [ ] Navigation changes follow ADR-011 (corner GPS minimap replaces `[M]` map + 3D waypoint beam)
- [ ] No secrets or local machine paths (`C:\Users\...`) committed

## Screenshots & Audio Previews
<!-- Attach/link in-game screenshots (before/after for visual edits, key angles for new additions) and playable audio files (e.g. .wav from `npm run look -- sound ...`, before/after for sound edits) so approvers can see and listen directly. Add clips and sounds with `node scripts/pr-media.mjs attach --pr <n> --dir <dir> --body-file <md>` so they play on this page. Write "N/A: logic only" if neither applies. Never commit capture files or paste local paths. -->

## Blind Review
<!-- | Question | Picked ours? | Confidence | Rounds | — or "N/A: logic only, covered by scenario <name>" -->

## Notes for Reviewers / Other Agents
<!-- Any new files, state fields, or follow-ups other agents should know about -->
