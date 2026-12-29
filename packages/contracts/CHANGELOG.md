# @nautink/contracts

## 0.2.1

No changes in this release.

## 0.2.0

### Minor Changes

- 3b1e58e: Take the Plan Canvas and its MCP server out of the app until they are tested in real use: the
  `nautink mcp` and `nautink skill` commands, the `/api/plans/*` routes, `~/.nautink/server.json`, and
  the plans in the diagrams panel. The code is kept on the `experimental/plan-canvas` branch (ADR-007).
  Plan folders already written to a repo are plain files and stay as they are.

## 0.1.0

### Minor Changes

- ab08618: Add the Zod schemas for the server API (chat request, info, health, repo) and the chat SSE events, with an encoder and a streaming decoder.
- f07f71c: `ChatSelection` gets an optional `kinds` list (`node`, `link`, `class` …) beside `ids` and `labels`, so the server can say what each selected item is. Requests without it stay valid.
- df6a68d: Add the plan model of the Plan Canvas and read plan folders (ADR-005). The contracts gain the plan
  item kinds, front matter and layout schemas. The new `@nautink/plan-core` package reads `plan.md`,
  `brainstorm.md`, `options.md`, `tasks.md`, `.mmd` diagrams and `.layout.json` into one plan, gives
  hand-written items new ids, and reports every problem with its file and line: repeated ids and task
  cycles are errors, anything it reads past is a warning. It also writes `.layout.json`, one entry per
  line, so a moved card is a one-line diff.
- b9428e0: Apply proposals and write plans back to their files. The contracts gain proposal operations (add,
  change, remove), proposals and their limits (ADR-006). `@nautink/plan-core` applies operations as a
  pure function and checks each item can be written and read back, and writes a changed plan by
  patching only the lines of the items that changed, so hand-written text stays as it was. New items
  go under their heading or group, and a new diagram gets its own `.mmd` file. A section in `plan.md`
  now ends at a diagram item's id comment, and a `.mmd` file's last newline is no longer part of its
  code.
- 9b17976: Add Codex CLI as a second agent (ADR-002). `POST /api/chat` takes an `agent` field (`claude` or `codex`, Claude when left out) and runs `codex exec` read-only for Codex, streaming the same SSE events; `done.costUsd` is `null` for Codex. `GET /api/health` reports both CLIs, `GET /api/models` lists each agent's models (Codex's from the installed CLI), and `CODEX_BIN` sets the Codex command. A `sessionId` must not start with `-`, so it can never be read as a CLI flag.
- fb68406: Plan handoff (PRD-plan-canvas §7.5): a preview with the tasks in dependency order, a coding-agent
  prompt per task, what is still missing, and the file checklist; then the handoff itself, which marks the
  plan handed off and sends the tasks as prompts, as a `docs/plans/<slug>.md` plan file (Nautink's
  format, or the repo's `docs/plans/.nautink-template.md`), or as GitHub issues through the user's `gh`.
  New MCP tools `handoff` and `get_handoff` let an agent ask the user to hand off and get the prompts.
- b9428e0: Plan routes for agents (ADR-006): `~/.nautink/server.json` with a per-start token, repo trust,
  `POST /api/plans`, `/open`, proposals that wait for the user's decision and then write the plan's
  files, `POST /api/diagrams/check`, and a plan events stream for the web app.
- d7c2347: Phases, questions and decisions (PRD-plan-canvas §7.2–7.4): routes to move a plan to a phase, ask the
  user a question and wait for the answer, report steps, read the agent panel's activity, and record a
  chosen option as an ADR in the repo's ADR folder or the plan's `decisions/`. Options keep the ADR
  they point at (`Status: chosen, see ADR-012`). New MCP tools: `set_phase`, `ask_question`,
  `get_answer`, `report_step`.
- 026f465: Add the plan routes of the Plan Canvas. `GET /api/plans` lists the plan folders in the project
  folder's `docs/plan/` with their title, phase and status, or the reason a `plan.md` cannot be read.
  `GET /api/plans/<slug>` reads one plan folder with `@nautink/plan-core` and answers the plan, where
  each item is in its files, the ids given to new items, and every problem found. A missing plan is a
  404, a bad slug or no project folder a 400, and a `plan.md` that cannot be read a 422 with its file
  and line. The contracts gain the plan list and plan read answers and their schemas.
- 7b9e0ee: Add the project folder routes of ADR-004: choose a folder inside your home folder, list its `.md` and
  `.mmd` files, read and write them (a write names the hash it was made from, and a file changed on disk
  answers 409), and stream file changes over SSE. The new routes refuse requests that browsers send from
  other sites.

### Patch Changes

- 23a1c74: Declare the MIT license in every package.
