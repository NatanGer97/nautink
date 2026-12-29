# @nautink/storage

## 0.2.1

### Patch Changes

- @nautink/contracts@0.2.1

## 0.2.0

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

- b1e3cb9: A reply whose proposal was still waiting when the page reloaded now says "Not applied" (it used to say "Diagram updated") and offers Review again, which rebuilds the proposal from the reply. Replies store a `pending` review outcome while their proposal waits.
- e02b55e: Add JSON backup: `exportAll` writes a `nautink-backup` (version 1) with diagrams, versions and positions; `validateBackup` and `importAll` also accept Mermaid Chat (v1) backups and merge like v1, giving clashing ids new ids.
- 9235eb5: Add the `nautink` IndexedDB database with typed diagram, version and position records, and the canvas positions store per diagram and editor.
- 12529f1: Add the diagram repository: create, get, list (pinned first, then most recent), put, update, duplicate, and delete with a restore for undo.
- 16fd23c: Add the optional `review` field to a chat message: whether the user accepted or rejected the change the reply proposed, and how many changes it had.
- 7b9e0ee: Add `findMermaidBlocks` and `replaceMermaidBlock`, which edit one Mermaid block inside a Markdown file and
  keep the rest of the file byte for byte (ADR-004), and an optional `file` link on a diagram for one
  opened from the project folder.
- 360e66e: Add `putVersion`, which saves a version record as it is (used to undo a version delete).
- ffb6cc1: `updateDiagram` now sets `updatedAt` when the code, chat or title changes, and auto titles also read the `title` of journey, timeline, xychart and quadrant charts.
- 26dd3ca: Add version history per diagram: add (skips unchanged code, keeps 50 and prunes the oldest unnamed first), list newest first, count, rename and delete.
- 5c94ab1: Add the workspace helpers: auto titles (now also from `pie title` and gantt `title` lines), diagram type names, list order, title and content search, and reading `.mmd`/`.md` files into diagram drafts.
- 9b17976: Choose Claude or Codex in Settings (ADR-002). The connection row, the model select, the model chip and the ⌘K model commands follow the chosen agent, and the UI names it ("Ask Codex to fix", "Codex proposes 3 changes"). Each diagram's session belongs to one agent, so switching agents starts a new session. Replies, agent versions and sessions remember which agent wrote them; older records count as Claude's.

### Patch Changes

- 23a1c74: Declare the MIT license in every package.
- Updated dependencies [ab08618]
- Updated dependencies [f07f71c]
- Updated dependencies [23a1c74]
- Updated dependencies [df6a68d]
- Updated dependencies [b9428e0]
- Updated dependencies [9b17976]
- Updated dependencies [fb68406]
- Updated dependencies [b9428e0]
- Updated dependencies [d7c2347]
- Updated dependencies [026f465]
- Updated dependencies [7b9e0ee]
  - @nautink/contracts@0.1.0
