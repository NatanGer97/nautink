import { applyPatch, findDiagram } from '../store/workspace-context.ts';

import type { FieldActions, RequestActions, StoreContext } from '../store/workspace-state.ts';
import type { AgentId } from '@nautink/contracts/agents';
import type { NautinkDb } from '@nautink/storage/db';
import type { ChatMessage, DiagramFileLink, DiagramView } from '@nautink/storage/records';

/** The project file a diagram is linked to (ADR-004). */
function linkActions(ctx: StoreContext): Pick<FieldActions, 'setFileLink'> {
  return {
    setFileLink: (id: string, file: DiagramFileLink | undefined): void => {
      applyPatch(ctx, id, { file });
    },
  };
}

/** Chat messages, session id, draft and view, each saved through autosave. */
export function fieldActions(ctx: StoreContext): FieldActions {
  return {
    updateMessages: (id, update): void => {
      const messages: ChatMessage[] = update(findDiagram(ctx.get(), id).messages);
      applyPatch(ctx, id, { messages });
    },
    setSessionId: (id: string, sessionId: string | null, agent?: AgentId): void => {
      // No session means no owner either.
      applyPatch(ctx, id, { sessionId, sessionAgent: sessionId === null ? undefined : agent });
    },
    setDraft: (id: string, draft: string): void => {
      applyPatch(ctx, id, { draft });
    },
    setView: (id: string, view: DiagramView): void => {
      applyPatch(ctx, id, { view });
    },
    ...linkActions(ctx),
    flushSaves: async (): Promise<void> => ctx.runtime.autosaver.flush(),
    requireDb: (): NautinkDb => ctx.runtime.requireDb(),
  };
}

/** A request flag and the call that takes it back (⌘K asks, a component answers). */
function flagActions(
  ctx: StoreContext,
  flag: 'isSearchFocusRequested' | 'isTitleRenameRequested',
): [() => void, () => void] {
  return [
    (): void => {
      ctx.set({ [flag]: true });
    },
    (): void => {
      ctx.set({ [flag]: false });
    },
  ];
}

/** Panel and top bar requests from ⌘K, and `reset`. */
export function requestActions(ctx: StoreContext, initial: () => void): RequestActions {
  const [requestSearchFocus, takeSearchFocusRequest] = flagActions(ctx, 'isSearchFocusRequested');
  const [requestTitleRename, takeTitleRenameRequest] = flagActions(ctx, 'isTitleRenameRequested');
  return {
    startRename: (id: string): void => {
      ctx.set({ renamingId: findDiagram(ctx.get(), id).id });
    },
    endRename: (): void => {
      ctx.set({ renamingId: null });
    },
    requestSearchFocus,
    takeSearchFocusRequest,
    requestTitleRename,
    takeTitleRenameRequest,
    reset: (): void => {
      ctx.runtime.disconnect();
      initial();
    },
  };
}
