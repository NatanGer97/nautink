issue: none

# App shell redesign

## Context

The design review found the shell is the weak part, not the brand: unlabelled rail icons, a header that
overflows at 390 px, two message boxes at once, and floating cards that cover the diagram. The maintainer
chose to keep the colors, logo and font, and change only the shell.

Design: [shell mockup](../design/mockups/shell/README.md).

_Untracked — no issue. Progress lives in this file's checkboxes. `/new-issue docs/plans/app-shell-redesign.md` adopts it later._

## Target

The app frame becomes a labelled left sidebar, one top bar, and one right panel with Agent and Details,
from phone to desktop, with no feature lost.

## Out of scope

- Plan Canvas parts of the mockup (ADR-007).
- Brand, palette, fonts. Darker node outlines and links get their own plan: they also touch the Mermaid theme.
- Making Edit's layout match the Mermaid render.
- First-run content, parse-error wording, the marketing site.
- Changes to stored diagrams, versions or backups.

## Rules for every task

| Topic | Rule |
|---|---|
| Sidebar | 224 px open, 52 px collapsed, remembered. Under 768 px it is a sheet. |
| Right panel | 320 px default, resizable. Views: Agent, Details, History. Under 1180 px it is a sheet, closed on load. |
| History | Opens from the title menu, in the right panel, with a Back button to Agent. Not a third tab. |
| Code | Stays the drawer that opens beside any view. Split stays Edit next to the real render. |
| Undo, Redo | Stay in the top bar: they also undo code and agent changes. |
| Naming | "Preview" is shown as "View". The stored value stays `preview`. "Chat" is shown as "Agent". |
| Components | Use `@nautink/ui` (Button, Sheet, DropdownMenu, ToggleGroup, Tooltip). Existing tokens only. |

## Tasks

Unit tests: `pnpm --filter @nautink/web test`. Browser tests: `pnpm --filter @nautink/web test:e2e`.
Each task also updates the existing tests and e2e locators it breaks. It never skips one.

- [x] **T1 — Saved layout survives the change**
  - context - one unknown value in saved UI prefs resets them all, theme and agent included
  - Files: `apps/web/src/state/ui-prefs.ts`, `apps/web/src/state/ui-store.ts`, their tests
  - Red: saved prefs from today load with theme, agent and model kept; old `chat` and `history` give `rightPanel: 'agent'`; old `diagrams` gives an open sidebar and `rightPanel: 'agent'`; old `null` stays `null`. Fails because the new fields do not exist
  - Green: add `isSidebarOpen` (default `true`) and `rightPanel: 'agent' | 'history' | null` with actions; map old saves on load. `activePanel` stays until T3. T5 adds `'details'`, when the panel exists
  - Verify: `pnpm --filter @nautink/web test`
  - Acceptance: an existing user keeps their theme, agent and model

- [x] **T2 — Left sidebar**
  - context - replaces the rail's Diagrams, Templates and Settings buttons and the Diagrams panel
  - Files: `apps/web/src/shell/sidebar.tsx` and `new-menu.tsx` (new, with tests), `shell/panels/diagrams-panel.tsx`, `shell/rail.tsx`, `shell/app-shell.tsx`, `workspace/panel/diagram-row.tsx`, `workspace/commands/diagram-commands.ts`, `e2e/{shell,workspace,templates,import,a11y}.spec.ts`
  - Red: navigation "Main" shows New, the diagram list, search, type filters, project files and Settings with visible labels; New offers Blank, From a template and Import; collapsing leaves named icon buttons and survives a reload; ⌘K "Search diagrams" opens the sidebar and focuses search; a diagram with a waiting proposal has a dot and says so to screen readers
  - Green: move the panel body into the sidebar; keep the rail with only Chat and History for now
  - Verify: `pnpm --filter @nautink/web test`, then the listed specs
  - Acceptance: every Diagrams panel action still works; nothing is clipped at 224 px; focus mode hides the sidebar

- [x] **T3 — Right panel, and the rail goes away**
  - context - chat moves from left to right
  - Files: `apps/web/src/shell/right-panel.tsx` (new, with test), `shell/workspace.tsx`, `shell/top-bar.tsx`, `shell/panels/*`, `shell/prompt-bar-inset.ts`, `commands/shell-commands.ts`, `chat/chat-deps.ts`, `chat/new-chat-button.tsx`, `first-run/first-run-screen.tsx`, `e2e/{shell,chat,working,a11y}.spec.ts`; delete `shell/rail.tsx`, `shell/side-panel.tsx`
  - Red: the Agent panel is right of the canvas; a top bar button hides and shows it; ⌘/ opens it and focuses the message box; ⌘K "Show history" shows History with Back; closing History returns to the current version
  - Green: `RightPanel` reads `rightPanel`; every `activePanel` use moves over, then the field and its actions are deleted
  - Verify: `pnpm --filter @nautink/web test`, then the listed specs
  - Acceptance: `activePanel` is only left in the T1 migration; opening the panel still leaves the first-run screen

- [x] **T4 — Title menu with History**
  - context - History has no button after T3
  - Files: `apps/web/src/workspace/title/title-menu.tsx` (new, with test), `workspace/title/diagram-title.tsx`, `e2e/{history,edit,edit-state,export}.spec.ts`
  - Red: the title opens a menu with Rename, the last 3 versions, All versions, Save version, Duplicate and Delete; picking a version shows it read-only; All versions opens History; Rename still edits in place, on small screens too
  - Green: `DropdownMenu` over the existing diagram and version actions
  - Verify: `pnpm --filter @nautink/web test`, then the listed specs
  - Moved here from T9: under 768 px the views get their own row, because T3's panel button was off screen on phones (`e2e/shell-narrow.spec.ts`)
  - Acceptance: History is reachable by mouse, keyboard and ⌘K

- [x] **T5 — Details tab replaces the floating inspector**
  - context - all inspectors share `InspectorCard`, so one change moves them all
  - Files: `apps/web/src/shell/panels/details-panel.tsx` (new, with test), `edit/canvas/inspector-card.tsx`, `edit/canvas/details-host.ts` (new), `e2e/{edit,edit-class,edit-er,edit-sequence,edit-state}.spec.ts`
  - Red: selecting a shape in Edit shows its fields in Details, not over the canvas, for all five editors; typing in a field keeps focus; with no selection, Details shows type, lines, versions and render time
  - Green: add `'details'` to `rightPanel`, and the Agent and Details tabs. `InspectorCard` renders through a portal into the Details host. A selection switches an open panel to Details. It never opens a closed panel and never moves focus
  - Verify: `pnpm --filter @nautink/web test`, then the listed specs
  - Decided while building: selecting a shape leaves an open History alone, because it may show an old version; the top bar button opens a closed panel on Details while a shape is selected
  - Acceptance: no inspector covers the diagram; undo and read-only mode work as before

- [x] **T6 — One message box**
  - context - a selection today shows a second prompt on the canvas
  - Files: `apps/web/src/shell/right-panel.tsx`, `chat/chat-composer.tsx`, `chat/model-chip.tsx`, `edit/edit-canvas.tsx`, the five editors, `e2e/selection.spec.ts`; delete `edit/selection-prompt/`
  - Red: with the panel open there is exactly one message box, under both Agent and Details, with the selection chip and the model picker; with the panel closed only the canvas prompt bar shows; Details offers Group for a selection in flowcharts, class and state diagrams, as the prompt does today
  - Green: lift the composer below the tabs; move Group into Details; then remove the selection prompt and its hooks
  - Verify: `pnpm --filter @nautink/web test`, then `selection.spec.ts`
  - Decided while building: sending from Details shows the Agent tab, where the reply appears; the inspectors already had Group, and a single class uses "New namespace…" in its Namespace field
  - Acceptance: never two message boxes; the draft is kept when switching tabs or closing the panel

- [x] **T7 — No status bar**
  - context - its facts move first, then it goes
  - Files: `apps/web/src/shell/app-shell.tsx`, `shell/top-bar.tsx`, `shell/validity-badge.tsx` (new, with test), `app.test.tsx`, `workspace/workspace-ui.test.tsx`, `history/history-panel.test.tsx`, `e2e/{workspace,preview,export,review}.spec.ts`; delete `shell/status-bar.tsx`
  - Red: no `contentinfo` landmark; invalid code shows "Invalid" next to the save state in the top bar; "Not saved" is still shown; an older version still says it is read-only
  - Green: add the badge for invalid code only; delete the bar
  - Verify: `pnpm --filter @nautink/web test`, then the listed specs
  - Acceptance: every fact from the old bar has a new home: top bar, Details, or the message box

- [x] **T8 — Top bar**
  - context - the final desktop layout
  - Files: `apps/web/src/shell/top-bar.tsx`, `shell/canvas-mode-toggle.tsx`, `edit/canvas-views.ts`, `edit/view-commands.ts`, `settings/repo-badge.tsx`, `shell/sidebar.tsx`, `e2e/helpers.ts`, `e2e/a11y.spec.ts`
  - Red: the bar holds title and save state, View / Edit / Split with Code beside them, then Undo, Redo, Search, panel toggle and Export; the logo and codebase badge are in the sidebar; no overflow at 768, 1024 and 1440 px with a 60-character title
  - Green: rearrange the existing controls; Search becomes an icon button; the title truncates first
  - Verify: `pnpm --filter @nautink/web test`, then `a11y.spec.ts` and `shell.spec.ts`
  - Decided while building: the sidebar runs the full height, so the bar covers only the canvas and the right panel; ⌘K still finds "Switch to view" by "preview"; Export shows only its icon under 768 px
  - Acceptance: matches the mockup, except the rules above

- [x] **T9 — Phone and tablet**
  - context - the header overflows at 390 px today
  - Files: `apps/web/src/shell/{app-shell,workspace,top-bar,sidebar,right-panel}.tsx`, `lib/use-media-query.ts`, `edit/canvas/editor-toolbar.tsx`, `preview/zoom-controls.tsx`, `review/review-bar.tsx`, `shell/use-fit-insets.ts`, `review/review-bar-room.ts`, `e2e/shell-narrow.spec.ts`
  - Red: at 390, 768 and 1024 px, light and dark: no sideways scroll; the title shows; the views sit on their own row at 390; sidebar and right panel are sheets, Esc closes them and focus returns to their button; floating bars do not overlap each other or a fitted diagram, in Split too
  - Green: two breakpoints (768 and 1180 px); reserve room for the floating bars in the fit insets
  - Verify: `pnpm --filter @nautink/web test`, then `shell-narrow.spec.ts` and `a11y.spec.ts`
  - Acceptance: main phone controls are at least 44 px; no overlay opens by itself
  - Decided while building: fits measure the real floating bars (`lib/floating-bars.ts`) instead of using fixed numbers; on a phone a menu button opens the sidebar and search moves into it, and Split stacks its halves; beside an open sidebar on a tablet the views also get their own row; a closed sheet gives the focus back to its button; the "main phone controls" are the top bar and Send, while the editor toolbar and the zoom bar keep 28 px buttons; layout tests are in `e2e/shell-layout.spec.ts`; also fixed: React Flow covered the zoom bar in Edit, so its buttons ignored clicks (already so on `main`)

- [x] **T10 — Docs match the app**
  - context - PRD §5 still describes the old shell
  - Files: `docs/PRD.md` (§4.1 selection prompt, §5, §6.3, the status bar rows), `docs/screenshots/`, `apps/web/e2e/screenshots/capture.screens.ts`, `.changeset/app-shell-redesign.md`
  - Red: the screenshot run fails on the removed Chat and History buttons
  - Green: update the capture steps, retake the screenshots, rewrite the PRD rows, add the changeset
  - Verify: `pnpm check`, `pnpm format:check`, the full e2e suite
  - Acceptance: no doc describes the rail, the status bar or the selection prompt as current
  - Decided while building: one changeset per task instead of a single `app-shell-redesign.md`; `docs/PRD-plan-canvas.md` still names the rail and the status bar, because the Plan Canvas is parked and out of scope here

## Risks

- **Bundle budget.** The entry script has a fixed gzip budget, and the space left was not measured. Run `pnpm check:bundle-budget` after T2, T3 and T4. Keep menus and Details lazy where they already are; do not raise the budget without asking.
- **Flaky e2e.** `edit.spec.ts` is reported as flaky. Compare a failure with `main` before blaming a task.
- **Old saves.** T1 lands first, because a bad value today resets every preference.

## Definition of done

The items in [`docs/plans/README.md`](README.md), plus this plan's acceptance criteria, plus:

- The full e2e suite is green.
- axe finds nothing new in light or dark.
- The maintainer has compared the running app with the mockup.

## Decisions (2026-12-26)

1. **Code** stays the drawer. It lets you see code and render together, which Gantt and other code-only types need.
2. **Selecting a shape while the right panel is closed** leaves it closed.
3. **Three pull requests:** T1–T4, T5–T7, T8–T10. `main` holds a half-new shell in between.

## Steps

1. T1–T4: saved layout, sidebar, right panel, title menu. Open PR 1.
2. T5–T7: Details, one message box, no status bar. Open PR 2.
3. T8–T10: top bar, phone and tablet, docs. Open PR 3.
4. The maintainer reviews and merges each PR.
