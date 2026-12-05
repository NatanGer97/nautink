---
'@nautink/contracts': minor
'@nautink/plan-core': minor
---

Add the plan model of the Plan Canvas and read plan folders (ADR-005). The contracts gain the plan
item kinds, front matter and layout schemas. The new `@nautink/plan-core` package reads `plan.md`,
`brainstorm.md`, `options.md`, `tasks.md`, `.mmd` diagrams and `.layout.json` into one plan, gives
hand-written items new ids, and reports every problem with its file and line: repeated ids and task
cycles are errors, anything it reads past is a warning. It also writes `.layout.json`, one entry per
line, so a moved card is a one-line diff.
