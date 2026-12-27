import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { useIsTopBarShown } from './canvas-bars.ts';
import { nextProposalId, resetReviewState, useReviewStore } from './review-store.ts';
import { defaultChatDeps } from '../chat/chat-deps.ts';
import { fitOptions } from '../edit/canvas/use-canvas-fit.ts';
import { useUiStore } from '../state/ui-store.ts';
import { useWorkspaceStore } from '../workspace/use-workspace.ts';

import type { Proposal, ProposalReview } from './review-store.ts';

function proposal(diagramId: string, review: ProposalReview | null = null): Proposal {
  return {
    id: nextProposalId(),
    diagramId,
    before: 'flowchart TD',
    after: 'flowchart TD\n  A',
    prompt: 'Add A',
    agent: 'claude',
    label: 'Claude: Add A',
    isValid: true,
    replyIndexes: [1],
    review,
    deps: defaultChatDeps(),
  };
}

afterEach(() => {
  resetReviewState();
  useUiStore.getState().setCodeDrawerOpen(false);
});

describe('useIsTopBarShown', () => {
  it('should follow the proposal bar while it floats over the canvas', async () => {
    await useWorkspaceStore.getState().load();
    const id = useWorkspaceStore.getState().activeId ?? '';
    const { result } = renderHook(() => useIsTopBarShown());
    expect(result.current).toBe(false);
    act(() => {
      useReviewStore.getState().openProposal(proposal(id));
    });
    expect(result.current).toBe(true);
    act(() => {
      useReviewStore
        .getState()
        .openProposal(proposal(id, { kind: 'code', reason: 'x', changes: 1 }));
      useUiStore.getState().setCodeDrawerOpen(true);
    });
    expect(result.current).toBe(false);
  });
});

describe('fitOptions', () => {
  it('should pad a visual editor fit by both insets', () => {
    expect(fitOptions({ top: 70, bottom: 76 }).padding).toEqual({
      top: '94px',
      left: '24px',
      right: '24px',
      bottom: '100px',
    });
  });
});
