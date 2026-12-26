# ADR-007: Keep the Plan Canvas and its MCP server off main for now
- **Status:** Accepted
- **Date:** 2026-12-26

## Context
The Plan Canvas ([PRD-plan-canvas.md](../PRD-plan-canvas.md)) and the MCP server that fills it
([ADR-006](006-plan-mcp-server.md)) were merged and are in `v0.1.0`. They pass the automated tests, but
the maintainer has not tested and verified them in real use. An agent fills a plan through the MCP
server, so one is of little use without the other.

## Decision
- Remove the Plan Canvas, `packages/plan-core`, `nautink mcp` and `nautink skill` from `main`.
- Keep the code on the branch `experimental/plan-canvas`, and mark the last commit of `main` that had it
  with the tag `plan-canvas-parked`.
- The Claude Code channel spike stays unmerged and belongs with that branch.
- ADR-005 and ADR-006 stay accepted: they describe the design to use when the work comes back.

## Consequences
- `main` ships the diagram editor, the chat and project folder mode only.
- The `experimental/plan-canvas` branch drifts from `main` and must be updated before it is merged back.
- To bring it back, revert the commit that removed it, or merge the updated branch, after testing it with
  a real agent.
