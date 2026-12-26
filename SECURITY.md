# Security policy

## Reporting a vulnerability

Please do not open a public issue for a security problem.

Report it privately through GitHub's private vulnerability reporting: open the **Security** tab of
this repository and choose **Report a vulnerability**. Only the maintainers can read the report.
Include what you found, how to reproduce it, and what an attacker could do with it.

We aim to acknowledge a report within a week, and to agree on a fix and a disclosure date with you.
We are happy to credit you in the release notes unless you prefer otherwise.

## Supported versions

Nautink has not reached 1.0. Only the latest commit on `main` (and the latest release, once there are
releases) gets security fixes.

| Version         | Supported |
| --------------- | --------- |
| `main` (latest) | Yes       |
| Anything older  | No        |

## Threat model

Nautink is a **local-only** app. There are no accounts, no hosted service and no telemetry. It is
made of two parts that run on your own machine:

- **The web app** runs in your browser and keeps your diagrams, chat history and versions in the
  browser's IndexedDB (database `nautink`). Nothing is uploaded anywhere by Nautink.
- **The local server** (`apps/server`) is a small bridge that runs **your** Claude Code CLI
  (`claude -p`) with your diagram as input and streams the reply back. It uses your existing Claude
  Code login; Nautink never sees or stores your credentials. What Claude Code sends to Anthropic is
  governed by Claude Code and your account settings.

Because the server drives your personal Claude login, the main risk is another website or another
user making it run on your behalf. These defenses are in place:

- **Localhost only.** The server binds to `127.0.0.1` (default port 8791), so other machines on the
  network cannot reach it.
- **Host guard against DNS rebinding.** Every request must be addressed to `localhost`, `127.0.0.1`
  or `[::1]` in its `Host` header, or it is refused with 403. A hostile page whose domain resolves to
  127.0.0.1 still sends its own domain, so it is blocked.
- **No CORS.** The server sends no CORS headers and only accepts JSON bodies
  (`Content-Type: application/json`), so a page on another origin cannot read its replies or send it
  a chat request without a preflight that fails.
- **Validated input.** Every request body is validated with Zod and limited to 2 MB.
- **No shell.** `claude` is spawned directly with an argument list, never through a shell. The run
  is killed when the browser disconnects.
- **Lean, read-only Claude.** Each run loads **no settings at all** (`--setting-sources ""`): no
  user or project settings, so no hooks run, and no `CLAUDE.md` is loaded as instructions. There are
  no MCP servers and no slash commands. With no codebase selected, Claude gets **no tools** and runs
  in an empty temporary folder, so it cannot read your files.
- **Repo-aware mode is opt-in and read-only.** When you choose a codebase folder (in Settings, or with
  the `REPO_DIR` variable at startup), Claude may use only `Read`, `Grep` and `Glob`, and runs in
  that folder. The folder must be inside your home folder, and your home folder itself is refused
  because it holds keys and tokens; `REPO_DIR` gets the same check. The folder's
  `.claude/settings.json` (and so its hooks) and its `CLAUDE.md` are not loaded, so a folder cannot
  run commands or give Claude instructions on its own. Claude can still read those files with its
  tools, like any other file. Choose only folders whose contents you are fine with sending to
  Claude.
- **Project folder mode writes only `.md` and `.mmd` files.** When you choose a project folder
  (ADR-004), the server lists, reads and writes files in it for the web app. The folder must be inside
  your home folder (the same check as the codebase folder). Paths are relative, may not contain `..`,
  and must end in `.md` or `.mmd`; a path that leads outside the folder, including through a symlink,
  is refused, and a symlink itself is never opened. Files are limited to 2 MB. Each write names the
  hash of the text it was made from, so a file changed on disk is never overwritten without asking
  you. The folder and file routes also refuse any request whose `Origin` is not a page on
  this machine (`localhost`, `127.0.0.1` or `[::1]`).
- **Plans are read only from `docs/plan/` in the project folder.** The plan routes read plan folders
  (`docs/plan/<slug>/`, ADR-005) through the same folder checks. A plan name must be lowercase
  letters, digits and dashes, so it cannot climb out of `docs/plan/`. Only the plan folder's own
  `.md`, `.mmd` and `.layout.json` files are read, never a subfolder or a symlink, and each is limited
  to 2 MB.
- **Only the app and the MCP server may call the plan routes (ADR-006).** On start the server writes
  `~/.nautink/server.json` (folder mode `0700`, file mode `0600`) with its pid, port and a random
  token that changes on every start, and removes it on close. The `nautink mcp` wrapper sends the
  token as `Authorization: Bearer`; it is compared in constant time. A request without the token is
  let in only when it comes from a page of this server: the browser sends `Sec-Fetch-Site:
  same-origin` (a page cannot set that header, and same-origin `GET`s carry no `Origin`), or a
  loopback `Origin` (the Vite dev proxy). Anything else gets a 403.
- **An agent plans only in a repo the user allowed.** The repo is the git root of the agent's
  working folder, checked like a codebase folder (inside the home folder, symlinks resolved). The
  first call from a new repo asks the user in the app and answers `not_allowed`. Allowed repos are
  kept in `~/.nautink/trusted-repos.json` (mode `0600`). Deciding a proposal and allowing a repo are
  for the app only; a token caller gets a 403.
- **Agents propose; Nautink writes only after the user accepts.** A proposal is checked (at most 200
  operations and 500 items, 20 KB of text per item, 200 KB of Mermaid per diagram) and kept in
  memory. Only when the user accepts in the app does the server write, and only inside
  `docs/plan/<slug>/`, each path checked by the folder layer, each file written through a temporary
  file and a rename. A plan whose files have errors is not written.
- **An agent may move a plan to a phase and ask questions; only the user answers and records
  decisions.** `set_phase` rewrites the plan's `plan.md`. Answering a question and recording a chosen
  option as an ADR are for the app only. An ADR is the one file written outside `docs/plan/<slug>/`:
  a new file in the repo's `docs/adr/` (when it holds ADRs), through the same folder checks, and
  never over a file that is already there.
- **Handoff is the user's, from the app.** Handing a plan off rewrites the plan's `plan.md` (its status)
  and, for the plan-file destination, writes `docs/plans/<slug>.md` through the same folder checks.
  For GitHub issues the server runs the user's own `gh` CLI (`GH_BIN` to change it) as an argument
  list, never through a shell, in the project folder, with the user's own sign-in. An agent can only
  ask for a handoff; the user confirms it in the app.

Things that are **out of scope**: anything another program running as your user can already do
(it can run `claude` itself), and the behavior of the Claude Code CLI or the Anthropic API.

If you find a way around one of the defenses above, or a way for a web page to make the local server
act for it, please report it.
