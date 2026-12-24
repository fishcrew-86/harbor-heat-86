# Masking Up: Design

- **Status:** Awaiting approval
- **Reference:** Payday 2, Jewelry Store solo stealth: about 2 s of holding, then the mask is pulled on.

## Why
Putting on the Mask is the moment a civilian becomes a criminal, but today it is one tap, a text message and no
animation. It should feel like Payday 2: a deliberate choice that you see and hear.

## What the player gets
| Stage | Time | What happens |
|---|---|---|
| Hold [X] | 0 to 2.0 s | A ring fills in the middle of the screen with a countdown and "PREPARING MASK". Walking and looking still work. Letting go cancels it. |
| Pull on | 2.0 to about 3.0 s | Runs by itself; [X] can be released. |
| Done | about 3.0 s | The Mask is on. Guns and heists unlock and Suspicion starts. |

- **First person** (indoors, or outside with [C]): gloved hands raise the mask with its face showing, turn it round and
  pull it over the camera. The view goes dark for a moment, then clears.
- **Third person:** the character takes the mask out, lifts it in both hands and pulls it down over their head. The legs
  keep walking.
- **Switching view partway** continues from the same point in the other view.
- **Friends** see the third-person animation on your character.
- **Sound:** mask taken out, cloth pulled over the head, and a snug fit at the end.
- **Taking it off** (own Hideout only): the same hold, labelled "REMOVING MASK", with the animation reversed. You count as
  masked until it ends.

## Rules
- You count as a civilian until the Mask is fully on.
- A Bust, being downed, or getting into or out of a vehicle cancels it at any stage. So does leaving the Hideout while
  taking the mask off.
- Aiming, firing and reloading are blocked during the pull.
- Every existing "[X] Mask up" hint becomes "Hold [X]".

## Builder's calls (not discussed; correct any of these)
- No permanent "Hold [X]" reminder on screen like Payday's. The existing hints near heists and when you try to aim remain.
- In a vehicle, or with a bulky load in both hands, you get the ring and sounds but no hand animation.
- A light item or gun is hidden during the pull and returns afterwards.
- The mask is the existing balaclava. Hands wear dark gloves.
- Reloading the page partway cancels it.

## Approaches
- **A. Shared timer, two animations (chosen):** one progress value drives separate first- and third-person poses. Views and
  players stay in sync and the hands can be reused for guns. Costs two sets of poses.
- **B. Blender clips:** possibly smoother hands, but needs a second animation system beside the code-posed characters.
- **C. One animation, camera in the head:** least work, but third-person arms look wrong up close.

## How it fits together
- **`sim/maskUp.ts` (new):** the stage and timer, stepped at 60 Hz, with its own tests. `simulation.ts` only calls it and
  sets `masked` and `career.maskOn` when it finishes. Input gains a held [X].
- **`AgentState`:** one optional mask-up value (putting on or taking off, stage, progress). `roomSync` sends it; packets
  without it mean "not masking up".
- **`render/maskUpFx.ts` (new):** first-person hands and mask, the dark moment, the ring and the sound cues.
- **`entityMeshes.ts`:** a small hook for the third-person arm pose and for when the worn mask appears.
- **Models:** first-person gloved hands and a hand-held mask, built in Blender with Baku.
- **Sounds:** made with earshot and registered in `sfxBank.ts`.
- **Agent harness:** `press toggle_mask` performs the full hold, so existing scenarios keep their meaning.

## Not in this PR
Guns or other items in first person (the next PR), new mask designs, and changes to what the Mask does.

## Done when
- Scenarios cover: full hold, early release, still a civilian until the end, cancel on vehicle and Bust, removal only at
  the Hideout, and a friend's packet carrying the progress.
- All four checks pass.
- A blind reviewer accepts recordings of both views, a mid-animation view switch and the removal, by day and night.
- The PR has before/after pictures, a clip that plays on a phone and the sound previews.

## Overlapping work
Open PRs #523 (crew hands) and #530 (first-person driving camera) touch nearby files. This branch starts from `main` and
doesn't depend on either; whichever lands second resolves any conflict.
