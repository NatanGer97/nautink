---
'@nautink/contracts': minor
'@nautink/server': minor
---

Add the plan routes of the Plan Canvas. `GET /api/plans` lists the plan folders in the project
folder's `docs/plan/` with their title, phase and status, or the reason a `plan.md` cannot be read.
`GET /api/plans/<slug>` reads one plan folder with `@nautink/plan-core` and answers the plan, where
each item is in its files, the ids given to new items, and every problem found. A missing plan is a
404, a bad slug or no project folder a 400, and a `plan.md` that cannot be read a 422 with its file
and line. The contracts gain the plan list and plan read answers and their schemas.
