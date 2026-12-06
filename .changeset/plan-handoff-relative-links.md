---
'@nautink/plan-core': patch
'@nautink/server': patch
---

Handoff keeps the plan's relative links working where the text lands: the plan file in
`docs/plans/` links back into the plan folder, task prompts use repo paths, and GitHub issues link to
the files on the repo's default branch. A link that leaves the repo stops the handoff with a message.
