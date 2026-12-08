---
'nautink': minor
'@nautink/server': minor
'@nautink/contracts': minor
'@nautink/web': minor
---

Spike: the plan canvas can message a running Claude Code session. The agent panel has a "Message
Claude" box; the server passes the message to every `nautink mcp` listening in the plan's repo
(`GET /api/plans/agent-inbox`), and `nautink mcp` hands it to Claude Code as a channel event
(`notifications/claude/channel`). Start Claude Code with
`claude --dangerously-load-development-channels server:nautink` to receive them. `NAUTINK_CHANNEL=off`
turns the channel off. The listener never starts Nautink by itself.
