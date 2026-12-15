---
name: grill-with-docs
description: A relentless interview to sharpen a plan or design, which also creates docs (ADR's and glossary) as we go.
disable-model-invocation: true
---

Call the Skill tool twice, for "grilling" and "domain-modeling".

Always present each round's frontier questions as **multiple choice** using the `ask_question` tool (putting the recommended option first, prefixed with `(Recommended)`). If `ask_question` is unavailable, fall back to lettered `A / B / C` multiple-choice options in plain text so the user can reply with short codes like `1A 2B`.
