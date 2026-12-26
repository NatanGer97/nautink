// The `/plan` skill for Claude Code (PRD-plan-canvas §7.1, §10.3), printed by `nautink skill`:
//   mkdir -p ~/.claude/skills/plan && npx nautink skill > ~/.claude/skills/plan/SKILL.md

export const PLAN_SKILL: string = `---
name: plan
description: Plan a ticket or an idea on the Nautink plan canvas, phase by phase, while the user reviews every change in the browser. Use when the user runs /plan <ticket link or idea>, or asks to plan a feature visually with Nautink.
---

# Plan on the Nautink canvas

This needs the \`nautink\` MCP server. If its tools (\`create_plan\`, \`propose\`, ...) are missing, tell the
user to run \`claude mcp add nautink -- npx nautink mcp\` and stop.

## Start

1. Read the source yourself. A ticket link: read it with your own tools (\`gh\`, a Jira or Linear MCP
   server). An idea: use the user's words. Nautink does not fetch tickets.
2. Call \`list_plans\`. If no plan matches, call \`create_plan\` with a slug (lowercase words and dashes,
   from the ticket id or the idea), the title, the source (the ticket URL, or \`idea\`), the phases
   (all five unless the user says otherwise) and the agent (\`claude\`).
3. Call \`open_plan\` so the user sees the canvas.

## Work one phase at a time

Call \`set_phase\` when a phase starts, and \`report_step\` with one line for each thing you do.

- **Brainstorm:** notes tagged goal, constraint, risk, finding or idea. Ground every finding in a file
  or link you read, with it as the note's \`source\`. When you would guess, call \`ask_question\` instead.
- **Options:** two or three options per choice, with pros and cons. Ask the user to choose; they record
  the decision as an ADR in the app.
- **Design:** diagrams of the current and the target state. Check each with \`validate_diagram\` before
  you propose it.
- **Tasks:** small tasks (T1, T2, ...), each one test-first block, with \`dependsOn\`, \`touches\` and an
  observable \`acceptance\`. Follow the repo's AGENTS.md or CLAUDE.md rules for plans.
- **Handoff:** call \`handoff\`. The user checks what is missing and chooses where the tasks go; you get
  a prompt per task. Start the first one only when the user asks.

## Rules

- Change the plan only with \`propose\`, after reading it with \`get_plan\`. Keep each proposal small
  (about ten operations or fewer) so it is easy to review.
- When \`propose\`, \`ask_question\` or \`handoff\` answers \`pending\`, carry on and check back later with
  \`get_proposal\`, \`get_answer\` or \`get_handoff\`. Never send the same proposal twice.
- Never edit the plan's files directly.
`;
