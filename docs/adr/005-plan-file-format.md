# ADR-005: Plan file format
- **Status:** Accepted
- **Date:** 2026-12-05

## Context
The Plan Canvas ([PRD-plan-canvas.md](../PRD-plan-canvas.md)) keeps each plan as a folder of files in
the user's repository (PRD-plan-canvas §9, decision D3). Those files have three readers:

- people, on GitHub and in pull requests, with no Nautink installed;
- coding agents that implement the plan and read it as plain text;
- Nautink, which must load every canvas item back with a stable id, so that proposals, links between
  items and the canvas layout keep pointing at the right thing after a reload or a hand edit.

ADR-004 already sets the ground rules for Mermaid in a project folder: one `.mmd` file is one diagram,
and a Mermaid block inside Markdown is edited in place with the rest of the file kept byte for byte.
This ADR sets the rest of the plan's files. The user settled the open choices on 2026-12-05: the
default folder is `docs/plan/<slug>/` (Q7), item ids live in HTML comments (Q3), and the layout file is
committed (Q2).

## Decision

### Folder
- A plan is the folder `docs/plan/<slug>/` in the repository. The parent folder (`docs/plan/`) is a
  per-repo setting.
- `<slug>` matches `[a-z0-9][a-z0-9-]{0,79}`. Nautink makes it from the ticket key and title
  (`acme-214-team-workspaces`) or from the idea's first words. An existing folder is never reused for a
  new plan; Nautink adds `-2`, `-3`.

```
docs/plan/<slug>/
  plan.md          front matter and the plan document
  brainstorm.md    notes and questions
  options.md       options, with pros, cons and status
  <name>.mmd       one file per diagram item
  tasks.md         tasks
  .layout.json     canvas layout, committed
```

A file for a phase the plan does not use is not created. Decisions are written to the repo's ADR
folder (below), not to the plan folder.

### Item ids
- Every item has an id matching `[a-z][a-z0-9-]{0,31}`, unique within the plan. Nautink makes ids from
  a kind prefix and a counter: `s` section, `n` note, `q` question, `o` option, `dec` decision, `d`
  diagram, `t` task (`n3`, `t12`).
- In Markdown the id is an HTML comment at the end of the item's line:
  `<!-- nautink:item n3 -->`. GitHub does not show it, and it survives most hand edits.
- In a `.mmd` file the id is a Mermaid comment on the first line: `%% nautink:item d1`.
- A line or heading with no id comment is a new item made by hand. Nautink gives it the next free id
  on its next write and says so in the agent panel.
- Two items with the same id are an error. Nautink shows the error with both locations and does not
  write the plan until it is fixed; it never picks one silently.
- Fields a person needs to read (status, dependencies, answers) are visible text, not comment
  attributes. The comment holds the id only.

### `plan.md`
YAML front matter, then the document.

```markdown
---
nautink: plan/1
title: Team workspaces
source: https://acme.atlassian.net/browse/ACME-214
phases: [brainstorm, options, design, tasks, handoff]
phase: design
status: draft
agent: claude
---

# Team workspaces

## Problem <!-- nautink:item s-problem -->
Teams share diagrams through `shared_links`, which copies rows.

## Decision <!-- nautink:item s-decision -->
Row-level tenancy. See [ADR-012](../../adr/012-row-level-tenancy.md).
```

- `nautink` is the format version. A major version Nautink does not know is an explicit error; it
  never guesses.
- `source` is a URL, or `idea` for a plan with no ticket. `status` is `draft`, `ready` or
  `handed-off`. `agent` is `claude` or `codex`.
- Each `##` heading with an id is a `section` item. Text under it up to the next `##` is its body.
  Headings with no id, and any text Nautink does not model, are kept exactly as they are.

### `brainstorm.md`
One `##` heading per tag (`Goals`, `Constraints`, `Risks`, `Findings`, `Ideas`, `Questions`); one list
item per note.

```markdown
## Findings
- `shared_links` copies rows instead of pointing at them. Source: `src/links/share.ts` <!-- nautink:item n5 -->

## Questions
- [ ] Invite teammates by email or by link? Choices: email, link, both <!-- nautink:item q1 -->
- [x] Keep Postgres? Answer: yes, stay on Postgres 16 <!-- nautink:item q2 -->
```

- `Source:` is a repo-relative path or an `http(s)` URL.
- A question is a task-list item: `[ ]` open, `[x]` answered, with `Answer:` on the same line.

### `options.md`
One `##` heading per option, grouped under a `#` heading per question being decided.

```markdown
# Tenancy

## A · Row-level tenancy <!-- nautink:item o1 -->
Status: chosen, see ADR-012
- Pro: one schema, cheap to run
- Con: every query needs `team_id`
```

`Status:` is `open`, `chosen` or `rejected`.

### Diagrams
- One `.mmd` file per diagram item, named from its title (`architecture.mmd`). The first line is the id
  comment. A Mermaid front matter `title` holds the title. `kind` (current or target) goes in the same
  comment line as a second word only when it is not `target`: `%% nautink:item d2 current`.
- A diagram may also be a Mermaid block inside `plan.md`; ADR-004's in-place rule applies, and the id
  comment goes on the line before the block.

### `tasks.md`
One `##` heading per task. The visible task key (`T1`) is the order users talk about; the id is for
Nautink.

```markdown
## T2 · Workspace service <!-- nautink:item t2 -->
- Depends on: T1
- Assignee: Claude Code
- Touches: architecture.mmd, `src/workspaces/`
- Acceptance: a member of team A cannot read team B's diagrams (e2e test)
```

`Depends on:` lists task keys or `none`. A cycle is an error shown on the canvas.

### Decisions
- A `decision` item is written as an ADR in the repo's ADR folder. Nautink finds it from a
  `docs/adr/000-template.md`, then any `docs/adr/NNN-*.md`; with neither, it uses
  `docs/plan/<slug>/decisions/`.
- The ADR follows the repo's template when there is one, else Context, Decision, Consequences. It
  starts at `Proposed`. Its number is the next free one. The id comment follows its title line.
- After the ADR is accepted in the repo, Nautink treats it as read-only, as AGENTS.md requires. A
  change becomes a new decision that supersedes it.

### `.layout.json`
```json
{
  "format": "nautink-layout/1",
  "frames": { "brainstorm": { "x": 0, "y": 0, "w": 460, "h": 240 } },
  "items": { "n1": { "x": 16, "y": 44 }, "d1": { "x": 0, "y": 0, "w": 600, "h": 260 } }
}
```

- Positions only: integer pixels, keys sorted, two-space indent, one item per line, so a moved card is
  a one-line diff. No viewport, zoom or selection; those stay in the browser.
- An item with no layout entry is placed by auto layout. An entry with no item is dropped on the next
  write.

### What stays out of the files
Undo history, versions, chat, agent steps and pending proposals stay in IndexedDB (ADR-001). Only
accepted content reaches the files.

### Reading and writing
- Reading is tolerant: hand edits load, unknown text is kept, and every problem is reported with its
  file and line.
- Writing changes only the lines of items that changed. Everything else in the file stays byte for
  byte, with the same round-trip tests ADR-004 asks for.
- Parsing and writing live in `packages/plan-core` as pure functions.

## Consequences
- A plan reads well on GitHub and in any editor. An agent needs no Nautink tool to read it.
- Ids in comments can be lost when someone rewrites a line by hand. Nautink then treats the line as a
  new item; links and layout for the old id are dropped, and the agent panel says so.
- Six small files per plan instead of one. Each phase's diff stays readable in a pull request.
- The format has a version (`plan/1`, `nautink-layout/1`), so it can change later with a migration
  instead of a silent reinterpretation.
- Writing ADRs into the repo's own folder ties Plan to the repo's ADR habits. Repos without ADRs get
  them inside the plan folder.
- This ADR builds on ADR-004. It does not replace it.
