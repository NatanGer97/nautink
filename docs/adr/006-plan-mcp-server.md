# ADR-006: MCP server for the Plan Canvas, and its trust model
- **Status:** Accepted
- **Date:** 2026-12-05

## Context
In the Plan Canvas ([PRD-plan-canvas.md](../PRD-plan-canvas.md)), the main way in is the user's own
coding agent: Claude Code or Codex, already running in the repo, drives the canvas through MCP (D2). The
user settled on 2026-12-05 that the transport is a stdio wrapper started by `npx nautink mcp` (Q1), and
that the built-in chat must pass the plan server to the CLI explicitly (Q5), because today it loads no
MCP servers: Claude runs with `--strict-mcp-config --mcp-config '{"mcpServers":{}}'` and
`--setting-sources ""`, and Codex with `--ignore-user-config` (ADR-002).

Today the local server's only protection is binding to `127.0.0.1` and the host guard, which blocks DNS
rebinding. It does not check `Origin`, so any web page open in the browser can send a simple
cross-site `POST` to it. That is acceptable for routes that only stream a chat reply back to the page,
but the plan routes change what the user sees and, after an accept, what is written to the repo.

Three things are new here: a second client (the MCP wrapper) next to the web app, agent-written text on
the canvas, and file writes in the user's repo.

## Decision

### The wrapper
- `nautink mcp` is a subcommand of `apps/cli`. It speaks MCP over stdio with the official TypeScript SDK
  (`@modelcontextprotocol/sdk`, which must pass the license gate) and forwards each tool call to the
  local server over HTTP on `127.0.0.1`. It keeps no plan state of its own.
- Setup is one line per agent, for example `claude mcp add nautink -- npx nautink mcp`, or the
  `[mcp_servers.nautink]` table in Codex's config. Nautink never edits an agent's config by itself.
- There is no HTTP MCP endpoint for now.

### Finding and starting the server
- When the local server starts, it writes `~/.nautink/server.json` with `{ pid, port, token, version }`,
  file mode `0600`, folder mode `0700`, and deletes it on exit.
- The wrapper reads that file. If it is missing or its `pid` is not running, the wrapper starts the
  server as `npx nautink` does, without opening the browser, and waits for the file. The browser opens
  when a plan is opened (`create_plan`, `open_plan`), not before.
- A `version` the wrapper does not support is an explicit error telling the user to update one side.

### Who may call the plan routes
- The new `/api/plans/*` routes accept a request only if one of these holds:
  - it carries `Authorization: Bearer <token>`, the token from `server.json` (the wrapper);
  - its `Origin` header is the server's own origin (the web app, served by the same server).
- Anything else gets a 403. The token is 32 random bytes, new on every server start, never logged and
  never sent to the browser.
- Adding the same `Origin` check to the existing routes is worth doing, but it is a separate change.

### Which repo a plan belongs to
- The wrapper sends its working directory with each call. The server takes that folder's git root as
  the plan's repo, under the existing rule that it must be inside the user's home folder.
- The first time an agent opens a plan in a repo, the web app asks: "Claude Code in `~/dev/acme-api`
  wants to plan here. Allow?" Until the user allows it, tool calls for that repo return `not_allowed`.
  The answer is remembered per repo and can be revoked in Settings.

### Tools
Inputs and outputs are Zod schemas in `packages/contracts`. Each result has a short text summary and the
same data as `structuredContent`.

| Tool | Waits for the user | Notes |
|---|---|---|
| `list_plans`, `get_plan`, `get_selection` | No | Read only |
| `create_plan`, `open_plan` | No | Opens the plan in the browser |
| `set_phase` | No | Phases never block (PRD Q4) |
| `validate_diagram` | No | Parses Mermaid on the server; returns errors with line numbers |
| `propose` | Yes | A list of add, change and remove operations. Returns `accepted`, `rejected` or `partly`, with the accepted ids |
| `ask_question` | Yes | Returns the answer |
| `get_proposal` | No | Status of a proposal that returned `pending` |
| `handoff` | Yes | Opens the Hand off screen; returns the files written and the destination |

- A waiting call waits up to `NAUTINK_MCP_WAIT_SECONDS` (default 300), then returns `pending` with the
  proposal or question id. The agent checks back with `get_proposal` or `get_plan`. A proposal stays
  open in the browser until the user decides; a newer proposal from the same agent does not replace it.
- Only the wrapper's agent and the built-in chat can propose. Nothing an agent sends is applied without
  the user's accept.

### The built-in chat in a plan
- For a turn in a plan, the server swaps the empty MCP config for one that holds only the plan server,
  started from the same Nautink install by absolute path (no `npx` download):
  - Claude: `--strict-mcp-config --mcp-config '{"mcpServers":{"nautink":{…}}}'`, `--allowedTools` with
    the repo tools (`Read,Grep,Glob`) plus `mcp__nautink__*`. `--setting-sources ""` stays.
  - Codex: `-c mcp_servers.nautink.command=…` and `-c mcp_servers.nautink.args=[…]`.
    `--ignore-user-config`, `--ignore-rules` and the read-only sandbox stay.
- The server gives that wrapper the token through an environment variable, not on the command line.

### Writes and limits
- The server writes only inside the plan's repo, and only to the plan folder and the ADR folder
  (ADR-005), only after an accept, a **Save to repo**, or a handoff. Each path is resolved and must
  stay inside those folders; symlinks that lead out are refused.
- Limits, each an explicit 400 error: 200 operations per proposal, 20 KB of text per item, 200 KB of
  Mermaid per diagram, 500 items per plan.

### Agent text is data
- Text from an agent, a ticket or the code is shown as text. Markdown is rendered with raw HTML off,
  links show their full URL, and nothing in it is run or fetched.
- `source` must be a repo-relative path that exists or an `http(s)` URL; anything else is refused.
- The canvas shows which agent wrote each item and its source, so the user can check a claim.

## Consequences
- Any MCP client can drive the canvas with one line of setup, and the agent keeps its own tools and
  permissions for reading the repo.
- The local server gains a second client and file writes in the user's repo. SECURITY.md's threat model
  must add the token file, the repo trust prompt and the write scope.
- Waiting tool calls make the agent pause while the user reviews. Clients with a shorter tool timeout
  get `pending` and must poll; the `/plan` skill tells them how.
- The first `Origin` check lands on the new routes only; the old routes stay as they are until a
  separate change.
- The built-in chat needs two argument builders per agent (plain and plan). Both get unit tests like
  `claude-args.test.ts`.
- ADR-002's lean flags stay the default. This ADR adds one exception, for plan turns only.
