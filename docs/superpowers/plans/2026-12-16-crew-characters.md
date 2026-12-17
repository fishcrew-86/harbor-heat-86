# Crew Characters Implementation Plan (PR 1, #341)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the boxy crew body with eight Baku-built looks that bend at the elbow and move less stiffly.

**Architecture:** A Baku script exports six `.glb` files of separate parts with their origins on the current rig's joints. `crewMeshes.ts` merges each part into one vertex-coloured mesh and swaps it into the existing `AgentRig`, whose boxes stay as the stand-in. Looks and pose maths live in files with no `.glb` imports, so the Node scenarios can test them.

**Tech Stack:** TypeScript, three.js 0.174, Baku (`%LOCALAPPDATA%\baku\current\bin\ba.exe`), `npm run look`, `npm run record`.

**Spec:** `docs/superpowers/specs/2026-12-16-crew-characters-design.md`. PR 2 (#342) gets its own plan once this lands.

## Global Constraints

- Game coordinates: metres, front **+Z**, the character's left is **+X**, feet on y = 0. Flat low-poly colours, 1980s (ADR-012).
- Joints, in the body's own space before its 0.9 scale: hip (±0.11, 0.86, 0), knee 0.42 below it, shoulder (±0.29, 1.5, 0), elbow 0.335 below it, hand centre 0.66 below the shoulder, head (0, 1.62, 0).
- Per character: at most 36 meshes drawn, 5,000 triangles and 300 KB.
- Height, collision, speed, aiming, camera and everything under `src/game/sim/` don't change.
- Police, gang and freight drivers keep the box body. Don't touch `pedestrianMeshes.ts`.
- No local paths, captures or secrets in commits. The PR stays a draft until Noah approves it.

## Review Focus

1. The model is slow or fails to load: the box body stays and still moves, with one console warning (Task 3).
2. Bay 9 or higher, 0, or not a number: a valid look, never a crash (Task 1).
3. Mask put on before the model has loaded: the new head arrives masked, with no hair showing through (Task 3).
4. Elbows bent while holding the pistol: it stays in the hand, and the aiming pose matches today's (Task 4).
5. The see-through outline after the swap: it fits the new body, with no box-shaped ghost left behind (Task 3).

## Files

| File | Job |
|---|---|
| `art/baku/crew.js` (new) | Builds the six models |
| `src/assets/models/crew_1.glb` to `crew_6.glb` (new) | The models |
| `src/game/render/crewLooks.ts` (new) | Bay to look; colours. No `.glb` imports |
| `src/game/render/crewPose.ts` (new) | Pose maths. No `.glb` imports |
| `src/game/render/crewMeshes.ts` (new) | Loads, colours and fits the parts |
| `src/game/harness/crewScenarios.ts` (new) | Scenarios, added to the list in `scenarios.ts` |
| `src/game/render/entityMeshes.ts` | Torso, hips and head groups; poses; outline fix |
| `src/game/render/gunFx.ts`, `src/game/index.ts` | Gun follows the hand; crew get dressed |
| `src/game/harness/look/modelCatalog.ts`, `viewer.ts` | Crew looks and poses in the viewer |

---

### Task 1: Branch and looks

**Files:** Create `crewLooks.ts`, `crewScenarios.ts`; modify `scenarios.ts`

**Interfaces — Produces:**
- `type CrewModel = 1 | 2 | 3 | 4 | 5 | 6`
- `type CrewPaint = 'skin' | 'hair' | 'top' | 'top_dark' | 'shirt' | 'trousers' | 'shoe' | 'sole' | 'belt' | 'accent' | 'lens' | 'metal' | 'eye' | 'lip' | 'mask'`
- `interface CrewLook { model: CrewModel; paint: Record<CrewPaint, number> }`
- `const CREW_LOOKS: readonly CrewLook[]` (8 entries), `function crewLookIndex(bay: number): number`
- `const CREW_JOINTS: Record<string, [number, number, number]>` (the part names and origins listed in Task 2)
- `const crewScenarios` in `crewScenarios.ts`, the same shape as `Scenario` in `scenarios.ts`

- [ ] **Step 1: Start the issue.** From the main checkout: `npm run work:start -- 341 --worktree ../AGY-crew`, then `npm install` there. If #332 hasn't merged, merge `origin/feat/331-blender-built-guns-remodel-the-9mm-and-a` into the branch and say so in the PR. Cherry-pick the spec and plan commits from `docs/crew-characters-design`.
- [ ] **Step 2: Write the failing scenarios.**

```ts
// 'crew: every starter bay has its own look'
const seen = [1, 2, 3, 4, 5, 6, 7, 8].map((b) => JSON.stringify(CREW_LOOKS[crewLookIndex(b)]));
expect(new Set(seen).size === 8, 'bays 1 to 8 must all look different');
expect(new Set(CREW_LOOKS.slice(0, 6).map((l) => l.model)).size === 6, 'the first six use six bodies');
// 'crew: odd bay numbers still get a look'
expect(crewLookIndex(9) === 0 && crewLookIndex(16) === 7, 'bays past 8 repeat');
for (const bad of [0, -3, NaN, 2.5]) expect(CREW_LOOKS[crewLookIndex(bad)], `bay ${bad} needs a look`);
```

- [ ] **Step 3:** Run `npm run test:scenarios -- crew:`. Expected: fails, module missing.
- [ ] **Step 4: Implement `crewLooks.ts`.** Anything that isn't a whole number of 1 or more gives index 0.

| Bay | Model | Character |
|---|---|---|
| 1 | 1 | Man, medium build: feathered brown hair, moustache, aviators, cream blazer with pushed-up sleeves, teal tee, jeans, white high-tops |
| 2 | 2 | Woman: big auburn perm, hoop earrings, coral jacket with shoulder pads, black tee, high-waisted light jeans, white trainers |
| 3 | 3 | Heavyset man: short dark hair, full beard, teal bowling shirt with a cream panel, bare forearms, tan chinos, boat shoes |
| 4 | 4 | Athletic woman, dark skin: black high ponytail, headband, purple track jacket with mint trim, dark track trousers, trainers |
| 5 | 5 | Lean man, brown skin: flat-top, red leather jacket, white tee, black jeans, black boots |
| 6 | 6 | Woman: blonde bob, denim jacket with the collar up, yellow tee, charcoal trousers, brown boots |
| 7 | 5 | Recolour: light skin, red hair, mustard jacket, navy tee, blue jeans |
| 8 | 2 | Recolour: dark skin, black hair, mint jacket, white tee, dark jeans |

- [ ] **Step 5:** Run `npm run test:scenarios -- crew:` and `npm run typecheck`. Expected: both pass.
- [ ] **Step 6:** Commit: `Crew looks by bay (#341)`.

### Task 2: The six models

**Files:** Create `art/baku/crew.js`, `src/assets/models/crew_1.glb` to `crew_6.glb`; test in `crewScenarios.ts`

**Interfaces**
- Consumes: `CREW_JOINTS`, `CrewPaint`.
- Produces: each file has exactly these top-level objects, unrotated and unscaled, with materials named after `CrewPaint`:

| Parts | Origin |
|---|---|
| `pelvis`, `torso` | (0, 0, 0) |
| `head`, `hair`, `mask` | (0, 1.62, 0) |
| `thigh_l`, `thigh_r` | (±0.11, 0.86, 0) |
| `shin_l`, `shin_r` (with the shoe) | (±0.11, 0.44, 0) |
| `upper_arm_l`, `upper_arm_r` | (±0.29, 1.5, 0) |
| `forearm_l`, `forearm_r` (with the hand) | (±0.29, 1.165, 0) |

- [ ] **Step 1: Write the failing scenario** `crew: model files fit the rig and the limits`. Read each file with `readFileSync`; the JSON is at byte 20, its length is the uint32 at byte 12. For all six, assert:

```ts
expect(bytes.length <= 300 * 1024, `${file} is over 300 KB`);
expect(triangles <= 5000, `${file} has ${triangles} triangles`); // sum of index accessor counts / 3, mask included
expect(names.sort().join() === Object.keys(CREW_JOINTS).sort().join(), `${file} parts: ${names}`);
// every part's translation is within 0.001 of CREW_JOINTS; every material name is a CrewPaint
```

- [ ] **Step 2:** Run `npm run test:scenarios -- crew:`. Expected: fails, files missing.
- [ ] **Step 3: Write `crew.js`,** following `.claude/skills/baku-models/SKILL.md` and the helpers in `guns.js` (`loft` gives tapered limbs). Parameters: `{model: 1..6, out}`. One shared set of body rings, adjusted per character for build, then separate hair and clothes. Build model 1 fully and look at it before starting the others.
  - Overlap parts by at least 0.03 m inside each joint, with rounded ends, so no gap shows at a 90° knee or a 115° elbow.
  - The hand's centre stays at the joint distance above, with a thumb and a closed-finger shape that fits the pistol grip.
  - `mask` is a fitted balaclava with an eye opening that covers the whole head; hair is hidden under it.
  - The soles rest on y = 0.
- [ ] **Step 4: Export all six, then look at each:** `npm run look -- model src/assets/models/crew_1.glb` (and 2 to 6). Check front, side and back against the table in Task 1. Shut down the `ba` session.
- [ ] **Step 5:** Run `npm run test:scenarios -- crew:`. Expected: pass.
- [ ] **Step 6:** Commit the script and models: `Six Baku crew models (#341)`.

### Task 3: Put the models on the rig

**Files:** Create `crewMeshes.ts`; modify `entityMeshes.ts`, `index.ts`, `modelCatalog.ts`, `viewer.ts`

**Interfaces**
- Consumes: `CREW_LOOKS`, `crewLookIndex`, the part names in Task 2.
- Produces:
  - `AgentRig` gains `torso: THREE.Group` (holds the torso, arms and head), `hips: THREE.Group` (holds the pelvis only), `head: THREE.Group`, and `hair?: THREE.Object3D`. The new groups sit at the body's origin, so arm coordinates don't change. `maskMesh` can be replaced.
  - `function setMasked(rig: AgentRig, masked: boolean): void` in `entityMeshes.ts`: shows the mask and hides `hair`. `syncAgentRig` and `poseAtHelm` both use it.
  - `function dressCrew(rig: AgentRig, bay: number): Promise<void>` in `crewMeshes.ts`. It never rejects.
  - `const crewModelsSettled: () => Promise<unknown>`

- [ ] **Step 1: Regroup `createAgentRig`** into `torso`, `hips` and `head` with no visible change. Check `npm run look -- model agent:player held:shotgun` before and after: same pictures.
- [ ] **Step 2: Make `addOccludedSilhouette` safe to call twice.** Mark each outlined mesh instead of the root, and skip outline meshes themselves.
- [ ] **Step 3: Implement `dressCrew`.** Cache the merged geometry per look. For each part, merge its material pieces with `mergeGeometries`, writing the look's paint as vertex colours. All crew share one material (`vertexColors`, `flatShading`, roughness 0.75). Then remove the box meshes from the joint groups, add the new ones with shadows on, set `hair` and `maskMesh` (keeping the mask's current visibility through `setMasked`), and redo the outline if the rig had one. On failure: keep the boxes, clear the cache entry, `console.warn` once.
- [ ] **Step 4: Call it in `index.ts`** right after `createAgentRig`, only when `a.isLocal`: `void dressCrew(rig, snap.career.bayIndex)`.
- [ ] **Step 5: Add viewer models** `crew:1` to `crew:8` and `crew:N+masked`, make `agent:player` show crew 1, and wait for `crewModelsSettled()` in `viewer.ts`.
- [ ] **Step 6: Check by eye.**
  - `npm run look -- model crew:1 crew:2 crew:3 crew:4 crew:5 crew:6 crew:7 crew:8 crew:2+masked crew:4+masked`: no hair through the masks.
  - In the game with `?bay=2`: the outline behind a parked car matches the new body.
  - With the `.glb` request blocked in the browser: the box body walks, with one warning.
- [ ] **Step 7:** Run `npm run typecheck` and `npm run build`. Expected: clean. Commit: `Crew wear their Baku bodies (#341)`.

### Task 4: Less stiff movement

**Files:** Create `crewPose.ts`; modify `entityMeshes.ts`, `gunFx.ts`, `index.ts`, `modelCatalog.ts`; test in `crewScenarios.ts`

**Interfaces**
- Consumes: the `torso` and `hips` groups; `reachWithArm(arm, target, pole)` and `arm.userData.elbow` from #332.
- Produces:
  - `interface WalkPose { torsoYaw: number; hipsYaw: number; breath: number; elbowL: number; elbowR: number }` (a negative elbow bends the hand forward)
  - `function walkPose(o: { phase: number; speed: number; time: number; hands: 'free' | 'light' | 'bulk' | 'gun_low' | 'gun_aim' }): WalkPose`
  - `syncAgentRig` gains a last parameter, `time = 0`. `index.ts` passes `sim.elapsedSec`.

- [ ] **Step 1: Write the failing scenarios.**

```ts
// 'crew: elbows bend more in a run than a walk'
const at = (speed: number, hands: Hands = 'free', phase = Math.PI / 2, time = 0) => walkPose({ phase, speed, hands, time });
expect(at(7).elbowR < at(2).elbowR && at(2).elbowR < 0, 'running bends the elbow further forward');
expect(at(7).elbowR >= -2, 'never folds through the upper arm');
// 'crew: shoulders turn against the hips, and stay square with full hands'
expect(at(2).torsoYaw > 0 && at(2).hipsYaw < 0, 'right shoulder leads while the right leg is back');
for (const h of ['light', 'bulk', 'gun_low', 'gun_aim'] as const) expect(at(7, h).torsoYaw === 0, `${h} keeps the torso square`);
for (const h of ['bulk', 'gun_aim'] as const) expect(at(7, h).elbowL === 0 && at(7, h).elbowR === 0, `${h} keeps straight arms`);
// 'crew: breathes only when standing with free hands'
expect(at(0, 'free', 0, 1).breath !== at(0, 'free', 0, 2).breath, 'idle breath moves');
expect(at(7, 'free', 0, 1).breath === 0 && at(0, 'gun_aim', 0, 1).breath === 0, 'no breath while running or aiming');
```

- [ ] **Step 2:** Run `npm run test:scenarios -- crew:`. Expected: fails, module missing.
- [ ] **Step 3: Implement `walkPose`.** Starting values, to tune by eye within the tests: `moving = clamp((speed - 0.2) / 2, 0, 1)`, `run = min(1, speed / 7) ** 2`, elbow `-(0.12 + moving * (0.2 + run))` plus up to -0.25 on the arm swinging forward, torso yaw `0.09 * sin(phase) * moving`, hips yaw `-0.06 * sin(phase) * moving`, breath `0.004 * sin(1.6 * time) * (1 - moving)` metres. With `gun_low`, the right elbow is 0 and the left moves as when free.
- [ ] **Step 4: Use it in `syncAgentRig`.** Set every elbow on every call, so no bend is left over from the last pose. `poseAtHelm` resets the torso, hips and elbows before posing.
  - **Light item:** it is drawn 0.42 m right, 0.92 m up and 0.28 m in front of the player. Put the right hand there, 0.05 m higher, with `reachWithArm` (convert the point through the body's matrix so bob and lean are included; pole (-0.5, -1, -0.5)). The left arm swings as when free.
  - **Bulk and aiming:** keep today's arm angles exactly.
- [ ] **Step 5: Make the gun follow the hand.** In `gunFx.ts`, use the right elbow's matrix and move `GUN_IN_HAND` up by the shoulder-to-elbow distance: `(0, -0.398, 0.03)`. With a straight arm this is the same place as today.
- [ ] **Step 6:** Run the scenarios. Expected: pass.
- [ ] **Step 7: Add viewer poses** `crew:N+walk`, `+run`, `+light`, `+bulk`, `+aim` and `+helm`, then look at crew 1, 2 and 3 in each. Hands touch the item, pallet and wheel, and no joint shows a gap. Record a walk, a run and a carry, and check several frames in a row.
- [ ] **Step 8:** Commit: `Crew bend their elbows, twist and breathe (#341)`.

### Task 5: Prove it and show Noah

**Files:** PR description only, plus fixes the review turns up. Edit `docs/AGENT_PLAYTEST.md` to list the new `crew:` viewer models.

- [ ] **Step 1: Cost.** Extend the viewer's printed stats with the number of meshes drawn; every `crew:N` is at most 36. Compare frame time with `--gpu` for eight crew and eight old bodies in an uncommitted test page. Expected: no slower beyond run-to-run noise.
- [ ] **Step 2: Gates.** `npm run typecheck`, `npm run verify:spatial`, `npm run build`, `npm run test:scenarios`. Expected: all pass.
- [ ] **Step 3: Captures** with `--gpu`, before (`main` plus #332) and after, same angles, day and night: chase camera, side, low near the feet, overview, close up, boat, pistol aimed and lowered, pallet, light item, masked; plus recordings of walk and run.
- [ ] **Step 4: Blind review** (AGENTS.md rule 7): a fresh reviewer, shuffled X/Y labels, no code. Ask which looks less boxy, which moves less stiffly, whether the eight looks can be told apart at chase distance, whether hands hold things properly, and whether anything nearby got worse. Pass at 90% or more; stop after 5 rounds.
- [ ] **Step 5: Fill in the PR** with captures, the review table and a note that it needs #332 first. Show Noah and leave it a draft. Run `npm run work:ready` only once Noah approves and #332 has merged.
