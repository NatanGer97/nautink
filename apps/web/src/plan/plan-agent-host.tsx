import { Button } from '@nautink/ui/components/button';
import { useEffect } from 'react';

import { runPlanEvents } from './plan-agent-runtime.ts';
import { usePlanAgentStore } from './plan-agent-store.ts';
import { OUTLINE_BUTTON_CLASS } from '../shell/button-styles.ts';

import type { TrustRequest } from '@nautink/contracts/plan-events';
import type { ReactElement } from 'react';

// Loaded after the first paint: listens for coding agents and asks before one plans in a new repo.

/**
 * Asks whether an agent may plan in a repo (ADR-006). A card in the corner, not a modal: the user
 * can finish what they are doing first, and the agent waits.
 */
export function TrustDialog(): ReactElement | null {
  const request: TrustRequest | undefined = usePlanAgentStore((state) => state.trustRequests[0]);
  const answerTrust: (repo: string, isAllowed: boolean) => Promise<void> = usePlanAgentStore(
    (state) => state.answerTrust,
  );
  if (request === undefined) {
    return null;
  }
  return (
    <section
      role="alertdialog"
      aria-labelledby="trust-title"
      aria-describedby="trust-text"
      className="fixed right-4 bottom-4 z-50 flex w-96 max-w-[calc(100vw-2rem)] flex-col gap-3 rounded-[14px] border border-border-subtle bg-panel p-4 shadow-lg"
    >
      <h2 id="trust-title" className="text-base font-semibold text-foreground">
        Let {request.agent} plan here?
      </h2>
      <p id="trust-text" className="text-sm text-muted-foreground">
        {request.agent} wants to read and propose plans in{' '}
        <span className="font-mono break-all text-foreground">{request.repo}</span>. Nautink opens
        this repo as the project folder. Nothing is written until you accept a change.
      </p>
      <div className="flex justify-end gap-2">
        <Button
          variant="outline"
          size="sm"
          className={OUTLINE_BUTTON_CLASS}
          onClick={() => void answerTrust(request.repo, false)}
        >
          Don’t allow
        </Button>
        <Button size="sm" onClick={() => void answerTrust(request.repo, true)}>
          Allow
        </Button>
      </div>
    </section>
  );
}

/** Follows plan events while the app is open, and shows the trust prompt. */
export function PlanAgentHost(): ReactElement {
  useEffect(() => {
    const controller: AbortController = new AbortController();
    void runPlanEvents(controller.signal);
    return (): void => {
      controller.abort();
    };
  }, []);
  return <TrustDialog />;
}
