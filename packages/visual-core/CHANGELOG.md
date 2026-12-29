# @nautink/visual-core

## 0.2.1

No changes in this release.

## 0.2.0

### Patch Changes

- 7cdc837: Group source files by domain. The server splits into `agents/`, `chat/`, `info/`, `repo/`,
  `folder/`, `plan/`, `mcp/` and `http/`; the web app's `workspace/` into `store/`, `actions/`, `undo/`, `commands/`
  and `title/`; `@nautink/storage` into `db/`, `diagrams/`, `versions/` and `backup/`; `@nautink/visual-core`
  into `contract/`, `canvas/`, `text/` and `icons/`. Both packages now list their exports explicitly, so
  every import path stays the same. No behavior change.

## 0.1.0

### Minor Changes

- d44d6a6: Add the visual editor contract as TypeScript types, diagram type detection, the commit label helpers, text helpers (`decodeText`, `quoteLabel`, `clip`), the positions store interface, shared canvas geometry, a text measurer type, and the icon pack metadata and lookup helpers.

### Patch Changes

- 54d65e8: Add the flowchart editor's pure logic: the 53-shape library, node sizes, the Mermaid model (parse and serialize), the graph edit operations and the dagre layout with neighbour placement. Visual-core now requires full line coverage.
- 23a1c74: Declare the MIT license in every package.
