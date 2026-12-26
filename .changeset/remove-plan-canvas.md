---
'nautink': minor
'@nautink/server': minor
'@nautink/web': minor
'@nautink/contracts': minor
---

Take the Plan Canvas and its MCP server out of the app until they are tested in real use: the
`nautink mcp` and `nautink skill` commands, the `/api/plans/*` routes, `~/.nautink/server.json`, and
the plans in the diagrams panel. The code is kept on the `experimental/plan-canvas` branch (ADR-007).
Plan folders already written to a repo are plain files and stay as they are.
