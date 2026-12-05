---
'@nautink/server': minor
'@nautink/contracts': minor
'@nautink/plan-core': minor
---

Plan handoff (PRD-plan-canvas §7.5): a preview with the tasks in dependency order, a coding-agent
prompt per task, what is still missing, and the file checklist; then the handoff itself, which marks the
plan handed off and sends the tasks as prompts, as a `docs/plans/<slug>.md` plan file (Nautink's
format, or the repo's `docs/plans/.nautink-template.md`), or as GitHub issues through the user's `gh`.
New MCP tools `handoff` and `get_handoff` let an agent ask the user to hand off and get the prompts.
