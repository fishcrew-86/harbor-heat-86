# Crew characters built in Baku

**Status:** approved by Noah on 2026-12-16

## Why
Crew characters are made of plain boxes, move stiffly, and all look the same: every player has the same two colours, and hair and skin are picked from those colours. Friends on foot are drawn as a car. Players should recognise each other at a glance, and the characters should match the Baku guns and printers.

## Goals
1. Shaped low-poly bodies made of flat, angled faces like the cars and boats: slightly large heads and hands, bold faces, loose 1980s clothes, flat colours (ADR-012).
2. Eight different-looking crew members, one for each starter bay.
3. Less stiff walk, run, idle and carry poses.
4. Friends on foot appear as their own character.

## Not included
- Street pedestrians (being changed by #337 and #339).
- Police, gang and freight drivers. They almost never appear on foot, so they keep the current body.
- Choosing or buying a character or clothes; crew ragdolls.
- Any change to height, collision, speed, damage, aiming or the camera.

## It fails if
- The frame rate drops noticeably.
- Hands miss the gun, the pallet or the boat's wheel.
- The characters look out of place beside the Baku guns and printers.

## Approaches considered
- **Jointed parts (chosen by Noah).** Shaped pieces pivot at today's joints. Existing poses mostly carry over, and looks are easy to vary. Cost: faint seams at the joints up close.
- **One skinned body.** Smoother joints, but the poses, gun grip and see-through outline need rework, and every outfit has to be fitted to the skeleton.

## Decided by Noah
- Crew first, then friends on foot. Police and gang models later.
- Smooth, shaped low-poly look. (A blocky, Shadows of Doubt-like set was also built. Noah compared both on 2026-12-17 and chose smooth.)
- Characters are assigned automatically by bay number. No menu.

## PR 1: crew bodies
**Models.** `art/baku/crew.js` builds six characters, three women and three men, exported as `src/assets/models/crew_1.glb` to `crew_6.glb`. Each has its own build, hair and outfit. Bays 7 and 8 reuse two of the bodies with different hair, skin and clothes colours, so all eight starter bays differ. Bays 9 and up repeat the list.

**Parts.** Each file holds separate objects with their origins on the joint: `pelvis`, `torso`, `head`, and left and right `thigh`, `shin` (with the shoe), `upper_arm` and `forearm` (with the hand). Joint positions stay exactly where they are on the #332 rig, because the gun, pallet and boat poses depend on them. Bodies differ in shape around those joints.

**Loading.** A new `src/game/render/crewMeshes.ts` loads the files and fills the existing `AgentRig`. Today's box body stays as the stand-in until the file loads, and as the body for everyone who isn't crew. The see-through outline has to be added after the new parts arrive. The ski mask must cover every hairstyle.

**Movement** (drawing only, in `syncAgentRig`):
- Elbows bend in the walk, run and carry poses. Carry poses place the hands with #332's `reachWithArm`.
- The hips and shoulders twist slightly against each other while walking.
- A slight breath when standing still.
- The gun follows the hand instead of the shoulder, so it stays in the grip when the elbow bends. The aiming pose looks the same as now.

**Cost limits.** No more draw calls per character than the current body (about 36 meshes), at most 5,000 triangles each, and at most 300 KB per file.

## PR 2: friends on foot
- When a friend's `inVehicle` is false, draw their crew character instead of a car, and swap back when they drive. `bayIndex`, `inVehicle`, position, direction and speed are already sent.
- Work out their walk from the distance they move, and smooth the movement between updates.
- Also send whether they're masked, aiming or carrying something bulky, so those poses show. Older clients that don't send it just show the normal walk.
- Their held item isn't drawn in their hands; that's a follow-up.

## Order and dependencies
PR 1 builds on #332 (elbows and `reachWithArm`), so #332 lands first. PR 2 builds on PR 1. Each gets its own issue.

## How we check it
- The four gates, plus scenarios: bays 1 to 8 give eight different looks, and a friend switches between car and character.
- `npm run look` for every character: front, side, back, and the walk, run, carry, aim, masked and boat poses.
- Blind review (AGENTS.md rule 7) of before and after, by day and night, from the chase camera and close up, with a recording for movement.
- A frame-rate comparison before and after with eight characters on screen.

## Left to the builder
The exact outfits, hairstyles and colours, the amount of twist and breath, and how parts are merged to meet the cost limits.

## Calls made without asking Noah
Six bodies plus two recolours; three women and three men; the twist and idle breath; the cost limits; keeping the box body as the stand-in; not drawing a friend's held item yet.
