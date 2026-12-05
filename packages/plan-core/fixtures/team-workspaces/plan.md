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

## Notes

Kept as written: this heading has no id.

<!-- nautink:item d3 -->
```mermaid
flowchart LR
  user --> team
```
