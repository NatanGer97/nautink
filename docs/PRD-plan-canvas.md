# Nautink Plan Canvas: product spec

| | |
|---|---|
| Status | Draft; every decision and open question in §15 settled |
| Date | 2026-12-05 |
| Builds on | [PRD.md](PRD.md) (v2.0), [ADR-002](adr/002-codex-agent.md) (Codex), [ADR-004](adr/004-project-folder-storage.md) (project folder) |
| Design reference | Mockup canvas: https://claude.ai/artifact/Mk41JJknGnmKNTL9GrX5A3 (3 screens, referenced below as **P1–P3**) |
| Market reference | Eraser (eraser.io): AI architecture canvas with a remote MCP server |

The mockups are a design reference, not code. The example in them (`ACME-214 Team workspaces` in
`~/dev/acme-api`) is made up.

---

## 0. Summary

Nautink today is a canvas for one Mermaid diagram at a time, edited by hand or by a coding agent, with
every agent change shown for review. The Plan Canvas takes that loop to the **planning step** of
software work.

When a developer starts planning a ticket or an idea, Nautink opens one canvas for the whole plan. A
coding agent (Claude Code or Codex, already running in the repo) reads the code and fills the canvas
phase by phase: brainstorm notes, technical options and the decision, architecture and data diagrams,
and a task graph. The developer steers, answers the agent's questions and accepts or rejects each
proposal. At the end, Nautink writes the plan into the repo as plain Markdown and Mermaid files and
hands the tasks to a coding agent or an issue tracker.

---

## 1. Problem

- **Planning with an agent happens in a chat log.** The agent's plan is a long Markdown reply. Options,
  trade-offs and diagrams are mixed into prose. It is hard to see the whole plan, compare options, or
  point at one part and ask for a change.
- **Diagrams are an afterthought.** Architecture and sequence diagrams get drawn after the decision, if
  at all, and they drift from the plan text.
- **Plans do not survive the session.** A plan that lives in a chat or a SaaS whiteboard is not in the
  repo, so the agent that implements the work, and the reviewer of the pull request, never see it.
- **Existing tools are cloud whiteboards.** Eraser and similar tools are strong on the canvas, but they
  keep the design in their cloud, charge per seat and per AI credit, and use their own diagram format.

---

## 2. Users and jobs

**Primary user:** a developer or tech lead who plans a feature or a system change with a coding agent,
in an existing repository.

| Job | Today | With the Plan Canvas |
|---|---|---|
| Turn a ticket into a plan | Ask the agent in chat, read a long reply | The agent fills a canvas; the developer reviews it part by part |
| Compare technical options | Prose, maybe a table | Option cards with trade-offs; one is chosen and becomes an ADR |
| Show the target architecture | Draw it later, by hand | The agent proposes Mermaid diagrams from the real code; changes show as a review |
| Break the work into tasks | A numbered list in chat | A task graph with dependencies and acceptance tests |
| Give the plan to the implementer | Copy and paste | Plan files in the repo; tasks sent to a coding agent or tracker |

**Secondary user:** a reviewer who reads the plan in a pull request on GitHub, without Nautink.

---

## 3. Goals and non-goals

### Goals
1. **One canvas per plan.** Brainstorm, options, decisions, diagrams and tasks sit side by side and link
   to each other.
2. **The agent does the work; the human decides.** Every agent change is a proposal the user accepts or
   rejects, as in PRD §4.2. Questions the agent cannot answer are asked, not guessed.
3. **Works with the agent the user already runs.** Claude Code or Codex, in the user's terminal or IDE,
   drives the canvas through a local MCP server. The built-in chat also works.
4. **The plan lives in the repo.** Plain Markdown and Mermaid files, readable on GitHub and by any coding
   agent, with no Nautink-specific format needed to read them.
5. **A clean handoff.** Tasks leave the canvas with enough context for an agent or a person to start
   work.

### Non-goals (first release)
- Hosting, accounts, or real-time multi-user editing. Nautink stays local-first (PRD §1).
- Nautink running its own LLM or holding API keys. Thinking is done by the user's own agent CLI.
- Implementing the tasks. Nautink hands them off; it does not execute code.
- Cloud infrastructure import (AWS, GCP), CMDB or BPMN, which Eraser targets.
- A free-form whiteboard (pen, shapes). Canvas items are typed (§6).

---

## 4. Principles

These add to PRD §2.

- **Agent proposes, human decides.** The agent never writes to the canvas or the repo directly. It sends
  proposals; the user accepts them.
- **The repo is the source of truth.** A plan is a folder of files. Nautink adds layout and a UI on top.
- **Plain files first.** If Nautink disappears, the plan still reads well on GitHub.
- **Any agent.** The contract is MCP and files, not one vendor's API.
- **Ask, don't guess.** An open question is a first-class item, shown until the user answers it.
- **Same look as Nautink.** Tokens, voice and layout follow PRD §5–§6. No new visual language.

---

## 5. Positioning

| | Eraser | Nautink Plan Canvas |
|---|---|---|
| Where it runs | Cloud | Local app, local server bound to `127.0.0.1` |
| Where the plan lives | Eraser's cloud; export to get it out | Files in the user's repo, in git |
| Who thinks | Eraser's AI (credits) or an agent through Eraser's MCP | The user's own Claude Code or Codex |
| Diagram format | Eraser DSL | Mermaid (renders on GitHub) |
| Agent changes | Applied | Proposed, then accepted or rejected |
| Price | Per seat, plus AI credits | Free, open source (MIT) |
| Focus | Enterprise architecture, cloud diagrams | Planning one change in one repo |

---

## 6. Concepts

| Term | Meaning |
|---|---|
| **Plan** | One planning effort for one target (a ticket or an idea). A folder in the repo (§9). |
| **Phase** | A stage of the plan: Brainstorm, Options, Design, Tasks, Handoff. The user picks which phases a plan has (P1). |
| **Frame** | A labelled area on the canvas that holds one phase's items. |
| **Item** | A typed thing on the canvas, with a stable id. Kinds below. |
| **Proposal** | A set of item changes from the agent (add, change, remove), reviewed as one unit. |
| **Question** | An item the agent raises when it needs the user's call. It blocks nothing, but stays visible until answered. |
| **Handoff** | Writing the plan files and sending tasks to a destination (§7.5). |

**Item kinds:**

| Kind | Fields | Shown as |
|---|---|---|
| `note` | `tag` (goal, constraint, risk, finding, idea), `text`, optional `source` (file path or link) | Small colored card |
| `question` | `text`, `choices?`, `answer?` | Amber card; also in the agent panel |
| `option` | `title`, `pros[]`, `cons[]`, `status` (open, chosen, rejected) | Option card |
| `decision` | `title`, `context`, `decision`, `consequences`, `optionIds[]` | Card linked to its options; written as an ADR |
| `diagram` | `title`, `code` (Mermaid), `kind` (current or target) | The existing Nautink diagram view, inline |
| `task` | `title`, `dependsOn[]`, `acceptance`, `assignee?`, `touches[]` (diagram or file refs) | Node in the task graph |
| `section` | `heading`, `markdown` | Part of the plan document (P3) |

Items link by id. A `@mention` of an item in chat or in a task points the agent at it, as selection-aware
prompts do today (PRD §4.1).

---

## 7. User flows

### 7.1 Start a plan (P1)
- From the app: **New plan** → start from a ticket link, an idea, or an existing plan folder → pick the
  repo, the agent and the phases → **Open plan canvas**.
- From the terminal: the user's agent runs a `/plan <ticket or idea>` command (a skill that ships with
  Nautink). It calls the MCP server, which creates the plan and opens the canvas in the browser.
- Nautink does not fetch tickets itself. The agent reads the ticket with its own tools (`gh`, a Jira or
  Linear MCP server) and puts what it found on the canvas, with the ticket as the `source`.

**Done when:** a plan folder exists, the canvas shows the chosen phases as empty frames, and the agent
panel shows the agent as connected.

### 7.2 Work phase by phase (P2)
- The agent works in the current phase and sends proposals. The phase bar shows done, current and next
  phases. The user can move to any phase at any time; phases guide, they never block (§15 Q4).
- The agent panel shows what the agent did as short steps ("Scanned 41 files in `src/`"), its replies,
  open questions, and the pending proposal.
- The user can edit any item by hand, as in Nautink today, or select items and ask the agent about them.

**Done when:** each phase can be filled by the agent, edited by hand, and moved through in any order.

### 7.3 Review a proposal (P2)
- A proposal shows on the canvas with Nautink's review styles: added items dashed in green, changed items
  outlined, removed items struck through. Inside a diagram the existing diagram review applies.
- One review bar: **Accept** (Enter) and **Reject** (Esc), plus accept or reject per item.
- Accepting is one undo step and one saved version of the plan.

**Done when:** no agent change reaches the canvas or the files without an accept, and reject leaves no
trace except a line in the agent panel.

### 7.4 Answer a question (P2)
- The agent calls `ask_question` with optional choices. The question appears on the canvas and in the
  agent panel with buttons for the choices and a free-text answer.
- The answer goes back to the agent as a tool result (MCP) or the next chat turn (built-in chat).

**Done when:** an unanswered question is counted in the status bar and listed at handoff.

### 7.5 Hand off (P3)
- The plan document on the left, generated from the plan's sections and linked to its items.
- **Write to the repo:** a checklist of the files Nautink will write or change (§9). Nothing is written
  before this step, except layout.
- **Tasks:** listed in dependency order, each with an assignee (Claude Code, Codex, or a person).
- **Send tasks to:**
  - *Coding agent:* each task becomes a prompt with its slice of the plan, the diagrams it touches and
    its acceptance test. The first ready task can start on a new branch in the user's agent.
  - *Plan file for an SDLC pipeline:* a `docs/plans/<slug>.md` in the repo's own plan format, set by a
    template (Nautink's own `/execute-plan` format is the first template).
  - *GitHub issues:* through the user's `gh` CLI, one issue per task, with dependencies as task lists.
  - *Jira, Linear:* later (§13).
- Handoff with open questions, or with options but no chosen decision, asks for confirmation and lists
  what is missing.

**Done when:** after handoff, a fresh agent session that reads only the plan folder can start task T1
without asking what to build.

---

## 8. Screens

| Screen | Mockup | Built from |
|---|---|---|
| Start a plan | P1 | New dialog; agent and repo pickers from Settings |
| Plan canvas | P2 | Shell from PRD §5 (top bar, rail, chat panel, status bar), new phase bar, new canvas host |
| Hand off | P3 | New screen; plan document view; file checklist |

Plan canvas details:
- **Top bar:** ticket id, plan title, "Plan" badge, phase bar, agent status pill (`Claude Code · <repo> ·
  MCP`), **Plan doc**, **Hand off**.
- **Agent panel** (replaces the chat panel in a plan): steps, replies, the proposal summary
  (`2 added · 2 changed · 1 removed`), open questions, and an input with `@` mentions.
- **Canvas:** an infinite, pannable canvas with one frame per phase. Diagrams inside frames keep every
  Nautink feature (Preview, Edit, code drawer) when opened.
- **Status bar:** current phase, frame count, open questions, plan folder path, files to write, version.
- Light and dark themes, keyboard access and axe checks as in PRD §9.

---

## 9. Plan files

A plan is a folder, by default `docs/plan/<slug>/`, set per repo. All files are readable without
Nautink.

```
docs/plan/acme-214/
  plan.md             front matter + the plan document (problem, decision, design, out of scope)
  brainstorm.md       notes and questions, grouped by tag
  options.md          options with pros and cons, and which was chosen
  architecture.mmd    one file per diagram item
  data-model.mmd
  tasks.md            tasks with ids, dependencies, assignee and acceptance
  .layout.json        canvas positions and frame sizes only
docs/adr/012-row-level-tenancy.md   one ADR per decision, in the repo's ADR format
```

ADR-005 gives the exact format of each file.

Rules:
- `plan.md` front matter: format version, `title`, `source` (ticket link or `idea`), `phases`, current
  `phase`, `status` (`draft`, `ready`, `handed-off`), `agent`.
- Every item has a stable id, kept in an HTML comment (`<!-- nautink:item t1 -->`) next to it, so the
  files read cleanly on GitHub and survive hand edits.
- Diagrams follow ADR-004: one `.mmd` per diagram; a Mermaid block inside `plan.md` is edited in place.
- `.layout.json` is the only Nautink-specific file. It is committed with the plan, so teammates see the
  same layout. Deleting it loses positions, not content.
- Before handoff, the plan is saved in the browser (IndexedDB) and to `.layout.json` only; the content
  files are written at handoff, or earlier with an explicit **Save to repo**.
- Changes made outside Nautink (an agent or an editor editing the files) are picked up, as ADR-004
  requires, with the same keep-which-side prompt.

---

## 10. Agent integration

### 10.1 Two ways in
1. **External agent through MCP (main path).** The user's Claude Code or Codex, already running in the
   repo, connects to Nautink's MCP server. The agent does the reading and thinking with its own tools
   and permissions; Nautink is the canvas and the review.
2. **Built-in agent panel.** The panel can also send turns through the existing `POST /api/chat`, with
   the plan tools given to the CLI through `--mcp-config`. This is for users who start from the app.

### 10.2 MCP server
- Started by `npx nautink mcp` (stdio). It talks to the running local server over HTTP on
  `127.0.0.1`, and starts it if it is not running. The browser opens when a plan is opened. Discovery,
  the token and the repo trust prompt are in ADR-006.
- Setup is one line per agent, for example `claude mcp add nautink -- npx nautink mcp`.
- Draft tools (inputs and outputs are Zod schemas in `packages/contracts`):

| Tool | What it does |
|---|---|
| `list_plans`, `create_plan`, `open_plan` | Find, start, or open a plan; `open_plan` shows it in the browser |
| `get_plan` | The plan's phases, items, open questions and the user's selection |
| `set_phase` | Move the plan to a phase |
| `propose` | Send a proposal: a list of add, change and remove operations on items. Returns `accepted`, `rejected` or `partly` with the accepted ids, after the user decides |
| `ask_question` | Add a question; returns the user's answer |
| `validate_diagram` | Parse Mermaid code and return errors, before proposing it |
| `render_diagram` | Return an SVG or PNG of a diagram, so the agent can check what it drew (later) |
| `get_proposal` | The status of a proposal that returned `pending` |
| `get_selection` | The items the user selected on the canvas |
| `handoff` | Ask the user to start handoff; returns the files written and the task destination |

- `propose` and `ask_question` wait for the user. They return early with `pending` after a timeout
  (300 seconds by default), and the agent checks back with `get_proposal` or `get_plan`.
- Prompts shipped with the server: "plan this ticket", "draw the current architecture", "compare options
  for …", "break the design into tasks".

### 10.3 Agent instructions
- The `/plan` command and the MCP server description tell the agent how to work: one phase at a time,
  ground every note and diagram in files it read (with `source`), ask instead of guessing, and keep
  proposals small enough to review.
- The plan is shaped for this repo's rules where they exist: the plan-file template reads the repo's
  `AGENTS.md` conventions (for example, Nautink's "one plan = one target" and TDD task blocks).

---

## 11. Architecture

- **`packages/plan-core` (new):** item types, plan operations (pure functions), proposal diffing,
  parsing and writing the plan files (§9) with round-trip tests.
- **`packages/contracts`:** Zod schemas for items, proposals, questions, MCP tool inputs and outputs,
  and the new routes.
- **`apps/server`:** plan routes (`/api/plans/*`) for read, propose, answer, save and handoff; an SSE
  stream of plan events to the web app; file access through ADR-004's folder layer, limited to the plan
  folder and the ADR folder.
- **`apps/cli`:** a `mcp` subcommand that runs the stdio MCP server.
- **`apps/web`:** a Plan workspace: phase bar, agent panel, canvas host on @xyflow/react with custom
  nodes per item kind (diagram nodes reuse the existing Mermaid render and editors), the review overlay,
  and the handoff screen.
- **`packages/storage`:** plan records, plan versions and layout in IndexedDB.

ADRs: [ADR-005](adr/005-plan-file-format.md) sets the plan file format (§9), and
[ADR-006](adr/006-plan-mcp-server.md) the MCP server and its trust model (§10, §12). Both are Accepted.
ADR-004's folder mode must be built first; it is accepted but not implemented yet.

---

## 12. Security and trust

- The server stays bound to `127.0.0.1` with the host guard; the MCP server is local stdio only.
- Nautink writes only inside the chosen repo, only to the plan folder and the ADR folder, and only after
  an accept or a handoff confirmation.
- The agent cannot write files through Nautink; it can only propose. Its own file writes happen under
  its own permissions, outside Nautink.
- Ticket text, code comments and other read content are data. Nautink shows the `source` of every item
  so the user can check where a claim came from.
- Exports to GitHub run the user's own `gh`; Nautink stores no tokens.
- SECURITY.md's threat model gains the MCP server and plan writes.

---

## 13. Delivery plan

| Phase | Scope | Exit criteria |
|---|---|---|
| 0. Groundwork | ADR-005, ADR-006; build ADR-004 folder mode | Folder mode passes its round-trip and conflict tests |
| 1. Plan model | `plan-core`, plan files, IndexedDB records; read-only plan canvas with frames and item nodes | A hand-written plan folder opens and renders on the canvas |
| 2. MCP and review | `nautink mcp`, `get_plan`, `propose`, `validate_diagram`, review overlay for items | Claude Code fills a plan through MCP; every change is reviewed |
| 3. Phases and questions | Phase bar, `ask_question`, `set_phase`, decisions written as ADRs, agent panel | Flows 7.2–7.4 pass end to end, with Claude and Codex |
| 4. Handoff | Hand off screen, file writes, coding-agent prompts, plan-file template, GitHub issues | Flow 7.5 done criterion met on a sample repo |
| 5. Start and polish | P1 dialog, `/plan` skill, templates per phase, a11y and performance pass | P1–P3 match the mockups in light and dark |
| Later | Jira and Linear export, `render_diagram`, plan diff in pull requests | — |

---

## 14. Success measures

Nautink sends no telemetry, so these are checked by hand on sample repos and with early users:

- A ticket becomes an accepted plan, with diagrams and tasks, in one sitting.
- Most agent proposals are accepted whole or in part; a rejected proposal is easy to redo.
- An agent given only the plan folder can start the first task without follow-up questions.
- Plan files read well on GitHub with no Nautink installed.

---

## 15. Decisions and open questions

| # | Topic | Status |
|---|---|---|
All rows were settled on 2026-12-05.

| # | Topic | Status |
|---|---|---|
| D1 | Build inside Nautink as a Plan workspace, not a new app | Decided |
| D2 | External agent through MCP is the main path; built-in panel second | Decided |
| D3 | Plans are plain files in the repo; only layout is Nautink-specific | Decided |
| D4 | Agent changes are always proposals | Decided |
| Q1 | MCP transport | Decided: a stdio wrapper, `npx nautink mcp` (§10.2). No HTTP MCP endpoint for now |
| Q2 | Is `.layout.json` committed? | Decided: yes, so teammates open the same layout |
| Q3 | Item id format in files | Decided: HTML comments, `<!-- nautink:item <id> -->` |
| Q4 | Should phases ever block? | Decided: never. Handoff warns about open questions and a missing decision |
| Q5 | Codex runs with `--ignore-user-config` (ADR-002), so it sees no user MCP servers | Decided: the built-in path passes the plan MCP server explicitly, `--mcp-config` with `--strict-mcp-config` for Claude and `-c mcp_servers.nautink…` for Codex. Covered in ADR-006 |
| Q6 | One plan per canvas, or several? | Decided: one plan per canvas; switch plans from the rail |
| Q7 | Default plan folder | Decided: `docs/plan/<slug>/`, set per repo. Kept apart from SDLC execution plans in `docs/plans/` |
| Q8 | Product name | Decided: stays Nautink; the feature is called Plan, and its canvas the Plan Canvas |
