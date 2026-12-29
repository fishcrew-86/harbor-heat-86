---
name: grilling
description: Grill the user relentlessly about a plan, decision, or idea. Use when the user wants to stress-test their thinking, or uses any 'grill' trigger phrases.
---

Interview the user relentlessly until you reach a shared understanding. Map this as a **design tree**: every decision branches into the decisions that hang off it.

Work the tree in **rounds**. The **frontier** is every decision whose prerequisites are already settled: the questions you can ask _now_ without guessing at answers you haven't heard yet. Ask the whole frontier in one round: number each question and give your recommended answer. Then wait for the user's answers before the next round.

Format a round like so:

```
❓ **Q1** - **<question title>**: <question body, might be multiple paragraphs, including multiple choices>

➡️ <your recommended answer>

---

❓ **Q2** - **<question title>**: <question body, might be multiple paragraphs, including multiple choices>

➡️ <your recommended answer>
```

Word each question so "yes" accepts your recommended answer.

Each round the user answers reshapes the tree: settled decisions push the frontier outward and unblock questions that depended on them. Recompute the frontier and ask the next round. A question whose answer depends on another question still open in this round belongs to a _later_ round, not this one.

Finding _facts_ is your job, never the user's. When a frontier question needs a fact from the environment (filesystem, tools, etc.), dispatch a sub-agent with a fresh context window to find it; don't ask the user for anything you could look up yourself. The _decisions_ are the user's: put each to them and wait.

## How will this be fun?

For interviews about gameplay loops, co-op, side hustles or game feel, read [Fun Is Not a Feature](../../../docs/research/fun-is-not-a-feature-game-science.md) first. Use its system mapping to propose a feeling for each activity. Check all eight questions below against the plan. Fold relevant unresolved decisions into the usual rounds, phrased so “yes” accepts a concrete recommendation. Skip unrelated branches.

1. **Target feeling.** What should the player feel during this particular action? Challenge a pitch that promises the same adrenaline for a quiet hobby and a getaway.
2. **Autonomy and agency.** What can players choose before they start? Which live input produces a result they can see and attribute to their skill? Watch for cosmetic choices and opaque outcomes.
3. **Shared space.** How can friends act independently, coordinate and help simultaneously in the same scene? Check for a teammate left waiting in a menu.
4. **Failure and recovery.** What funny, recoverable setback can replace an abrupt restart? How quickly can the player try a Plan B?
5. **Feedback.** How does a clean move look and sound different from a near miss? Scale effects with performance and let players reduce shake so cues stay readable.
6. **Frustration.** Can a solo player finish the whole job? Can a less experienced friend meaningfully affect it? Look for forced roles, confusing failure and exclusion.
7. **World memory.** Which unscripted moment might a crew retell? Suggest a brief callback in the world if it helps, and avoid repetitive notifications.
8. **Voluntary return.** What new action or tool makes the next session appealing? Check for streak penalties, chore timers and compulsory detours into another hustle.

Before settling a gameplay branch, propose one observable playtest signal and one result that would challenge the design. For an existing problem, use the guide’s diagnostic matrix to connect the symptom to a mechanical change worth testing.

## Closing any interview

The session is done when the frontier is empty: every branch of the design tree visited, nothing left silently assumed. Do not act on it until the user confirms you have reached a shared understanding.
