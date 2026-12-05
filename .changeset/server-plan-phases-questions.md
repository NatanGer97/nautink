---
'@nautink/server': minor
'@nautink/contracts': minor
'@nautink/plan-core': minor
---

Phases, questions and decisions (PRD-plan-canvas §7.2–7.4): routes to move a plan to a phase, ask the
user a question and wait for the answer, report steps, read the agent panel's activity, and record a
chosen option as an ADR in the repo's ADR folder or the plan's `decisions/`. Options keep the ADR
they point at (`Status: chosen, see ADR-012`). New MCP tools: `set_phase`, `ask_question`,
`get_answer`, `report_step`.
