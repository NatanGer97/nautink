---
'@nautink/web': minor
---

Show plans on a canvas (read-only). With a project folder chosen, the diagrams panel lists the plans
in `docs/plan/`. Opening one shows it in place of the diagram canvas: one frame per phase, left to
right, with notes, questions, options, rendered diagrams, tasks with their dependency arrows, and
the plan document's sections. Positions saved in `.layout.json` are used; other items are laid out
in a grid. The header shows the title, phase, status and source, and the problems found in the
plan's files are listed under the canvas. A change to a plan file on disk shows at once.
