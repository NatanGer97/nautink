# @nautink/plan-core

## 0.1.0

### Minor Changes

- df6a68d: Add the plan model of the Plan Canvas and read plan folders (ADR-005). The contracts gain the plan
  item kinds, front matter and layout schemas. The new `@nautink/plan-core` package reads `plan.md`,
  `brainstorm.md`, `options.md`, `tasks.md`, `.mmd` diagrams and `.layout.json` into one plan, gives
  hand-written items new ids, and reports every problem with its file and line: repeated ids and task
  cycles are errors, anything it reads past is a warning. It also writes `.layout.json`, one entry per
  line, so a moved card is a one-line diff.
- 07ead48: A new plan starts from a template that fits its phases: `plan.md` gets empty Problem, Decision,
  Design and Out of scope sections only for the phases the plan has (`starterPlanFiles`).
- b9428e0: Apply proposals and write plans back to their files. The contracts gain proposal operations (add,
  change, remove), proposals and their limits (ADR-006). `@nautink/plan-core` applies operations as a
  pure function and checks each item can be written and read back, and writes a changed plan by
  patching only the lines of the items that changed, so hand-written text stays as it was. New items
  go under their heading or group, and a new diagram gets its own `.mmd` file. A section in `plan.md`
  now ends at a diagram item's id comment, and a `.mmd` file's last newline is no longer part of its
  code.
- fb68406: Plan handoff (PRD-plan-canvas §7.5): a preview with the tasks in dependency order, a coding-agent
  prompt per task, what is still missing, and the file checklist; then the handoff itself, which marks the
  plan handed off and sends the tasks as prompts, as a `docs/plans/<slug>.md` plan file (Nautink's
  format, or the repo's `docs/plans/.nautink-template.md`), or as GitHub issues through the user's `gh`.
  New MCP tools `handoff` and `get_handoff` let an agent ask the user to hand off and get the prompts.
- d7c2347: Phases, questions and decisions (PRD-plan-canvas §7.2–7.4): routes to move a plan to a phase, ask the
  user a question and wait for the answer, report steps, read the agent panel's activity, and record a
  chosen option as an ADR in the repo's ADR folder or the plan's `decisions/`. Options keep the ADR
  they point at (`Status: chosen, see ADR-012`). New MCP tools: `set_phase`, `ask_question`,
  `get_answer`, `report_step`.

### Patch Changes

- 07ead48: `plan.md` front matter keeps any title or source as typed: a value that would not read back plain,
  such as `[WIP]`, `a: b`, `Invites #2` or one with a quote or space at either end, is written
  double-quoted. Double-quoted values are read with their escapes (`\"`, `\\`, `\n`), single-quoted
  ones with `''` for a quote, and a broken double-quoted value is an explicit error.
- fb68406: Handoff keeps the plan's relative links working where the text lands: the plan file in
  `docs/plans/` links back into the plan folder, task prompts use repo paths, and GitHub issues link to
  the files on the repo's default branch. A link that leaves the repo stops the handoff with a message.
- Updated dependencies [ab08618]
- Updated dependencies [f07f71c]
- Updated dependencies [23a1c74]
- Updated dependencies [df6a68d]
- Updated dependencies [b9428e0]
- Updated dependencies [9b17976]
- Updated dependencies [fb68406]
- Updated dependencies [b9428e0]
- Updated dependencies [d7c2347]
- Updated dependencies [026f465]
- Updated dependencies [7b9e0ee]
  - @nautink/contracts@0.1.0
