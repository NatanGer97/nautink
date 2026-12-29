# @nautink/server

## 0.2.1

### Patch Changes

- @nautink/contracts@0.2.1

## 0.2.0

### Minor Changes

- 3b1e58e: Take the Plan Canvas and its MCP server out of the app until they are tested in real use: the
  `nautink mcp` and `nautink skill` commands, the `/api/plans/*` routes, `~/.nautink/server.json`, and
  the plans in the diagrams panel. The code is kept on the `experimental/plan-canvas` branch (ADR-007).
  Plan folders already written to a repo are plain files and stay as they are.

### Patch Changes

- 7cdc837: Group source files by domain. The server splits into `agents/`, `chat/`, `info/`, `repo/`,
  `folder/`, `plan/`, `mcp/` and `http/`; the web app's `workspace/` into `store/`, `actions/`, `undo/`, `commands/`
  and `title/`; `@nautink/storage` into `db/`, `diagrams/`, `versions/` and `backup/`; `@nautink/visual-core`
  into `contract/`, `canvas/`, `text/` and `icons/`. Both packages now list their exports explicitly, so
  every import path stays the same. No behavior change.
- Updated dependencies [3b1e58e]
  - @nautink/contracts@0.2.0

## 0.1.0

### Minor Changes

- b9428e0: `nautink mcp`: an MCP server a coding agent starts, with the plan tools `list_plans`, `get_plan`,
  `create_plan`, `open_plan`, `propose`, `get_proposal` and `validate_diagram`. It finds the running
  Nautink through `~/.nautink/server.json` and starts it when none answers.
- 07ead48: A new plan starts from a template that fits its phases: `plan.md` gets empty Problem, Decision,
  Design and Out of scope sections only for the phases the plan has (`starterPlanFiles`).
- 097652a: Add `POST /api/chat`: runs the local Claude Code CLI with v1's lean flags and streams its reply as SSE events (`session`, `delta`, `turn`, `tool`, `done`, `error`). A canvas selection is added to the prompt so Claude limits its change to the selected nodes and their direct links.
- 9b17976: Add Codex CLI as a second agent (ADR-002). `POST /api/chat` takes an `agent` field (`claude` or `codex`, Claude when left out) and runs `codex exec` read-only for Codex, streaming the same SSE events; `done.costUsd` is `null` for Codex. `GET /api/health` reports both CLIs, `GET /api/models` lists each agent's models (Codex's from the installed CLI), and `CODEX_BIN` sets the Codex command. A `sessionId` must not start with `-`, so it can never be read as a CLI flag.
- 471c22b: Refuse requests whose Host header is not localhost, 127.0.0.1 or [::1] (DNS rebinding), run the Claude CLI from an empty folder when no codebase is selected, and bump the system prompt to version 2 (Mermaid 12).
- e458e25: Add the local server: config from the environment, `GET /api/info`, `GET /api/health` (is the Claude Code CLI installed) and `POST /api/repo` (choose the codebase folder Claude may read, restricted to folders inside your home folder).
- bcdc9ce: Run Claude with no settings loaded, so a chosen codebase's `.claude/settings.json` hooks (and its `CLAUDE.md`) never apply, and require `REPO_DIR` to be inside the home folder like a folder chosen in the app.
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
- b6daed7: Clearer selection prompt (PRD §4.1): the selection block names each item's kind when the client sends it, tells Claude to keep every other line byte-identical, and to find editor-only ids (links, messages, notes) by their label. The system prompt (version 3) adds the same rule.
- 4632dcf: Serve the built web app from `apps/web/dist` when `NODE_ENV=production`, with `index.html` for client-side routes.
- ddb9002: `startServer` takes an optional `webDistDir`: the server serves that folder whatever `NODE_ENV` says, and refuses one without an `index.html`. The package exports `./server` and `./logger` for the `nautink` command.

### Patch Changes

- 23a1c74: Declare the MIT license in every package.
- fb68406: Handoff keeps the plan's relative links working where the text lands: the plan file in
  `docs/plans/` links back into the plan folder, task prompts use repo paths, and GitHub issues link to
  the files on the repo's default branch. A link that leaves the repo stops the handoff with a message.
- 2a49c6b: Simplify error handling around `--version`, the JSON body parser and `listen`, and hold the server to full line, statement and function coverage.
- b9428e0: Remove `~/.nautink/server.json` when the server is stopped with Ctrl+C or a kill.
- Updated dependencies [ab08618]
- Updated dependencies [f07f71c]
- Updated dependencies [23a1c74]
- Updated dependencies [07ead48]
- Updated dependencies [df6a68d]
- Updated dependencies [07ead48]
- Updated dependencies [b9428e0]
- Updated dependencies [fb68406]
- Updated dependencies [9b17976]
- Updated dependencies [fb68406]
- Updated dependencies [b9428e0]
- Updated dependencies [d7c2347]
- Updated dependencies [026f465]
- Updated dependencies [7b9e0ee]
  - @nautink/contracts@0.1.0
  - @nautink/plan-core@0.1.0
