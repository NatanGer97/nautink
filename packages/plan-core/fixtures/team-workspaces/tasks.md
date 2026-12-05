## T1 · Add team_id to diagrams <!-- nautink:item t1 -->
- Depends on: none
- Assignee: Codex
- Touches: `migrations/`
- Acceptance: every diagram row has a team_id

## T2 · Workspace service <!-- nautink:item t2 -->
- Depends on: T1
- Assignee: Claude Code
- Touches: architecture.mmd, `src/workspaces/`
- Acceptance: a member of team A cannot read team B's diagrams (e2e test)
