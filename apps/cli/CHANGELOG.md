# nautink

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

- b9428e0: `nautink mcp`: an MCP server a coding agent starts, with the plan tools `list_plans`, `get_plan`,
  `create_plan`, `open_plan`, `propose`, `get_proposal` and `validate_diagram`. It finds the running
  Nautink through `~/.nautink/server.json` and starts it when none answers.
- ddb9002: Add the `nautink` command: `npx nautink` starts the local server with the built web app on 127.0.0.1 and opens it in the browser. Options: `--port`, `--no-open`, `--help`, `--version`.
- 07ead48: `nautink skill` prints the `/plan` Claude Code skill (PRD-plan-canvas §13, Phase 5): start or open a
  plan, work one phase at a time, ask the user instead of guessing, and hand off at the end.

### Patch Changes

- b9428e0: Remove `~/.nautink/server.json` when the server is stopped with Ctrl+C or a kill.
