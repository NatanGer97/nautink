import { Button } from '@nautink/ui/components/button';
import { cn } from '@nautink/ui/lib/utils';
import { X } from 'lucide-react';
import { useEffect, useMemo } from 'react';

import { AgentPanel } from './plan-agent-panel.tsx';
import { firstProposal, usePlanAgentStore } from './plan-agent-store.ts';
import { PlanCanvas } from './plan-canvas.tsx';
import { HandoffView } from './plan-handoff.tsx';
import { PhaseBar } from './plan-phase-bar.tsx';
import { PlanReviewBar } from './plan-review-bar.tsx';
import { usePlanStore } from './plan-store.ts';
import { forPlan, usePlanWorkStore } from './plan-work-store.ts';

import type { PlanLoadStatus, PlanViewName } from './plan-store.ts';
import type { PlanProblem } from '@nautink/contracts/plan';
import type { AgentQuestion } from '@nautink/contracts/plan-agent';
import type { PlanReadResponse } from '@nautink/contracts/plan-api';
import type { Proposal } from '@nautink/contracts/plan-proposal';
import type { ReactElement } from 'react';

// The open plan in place of the diagram canvas: a header, the frames, and what is wrong in the files.

function problemCount(problems: readonly PlanProblem[]): string {
  const noun: string = problems.length === 1 ? 'problem' : 'problems';
  return `${String(problems.length)} ${noun}`;
}

function PlanHeader({ result }: { result: PlanReadResponse | null }): ReactElement {
  const slug: string | null = usePlanStore((state) => state.openSlug);
  const closePlan: () => void = usePlanStore((state) => state.closePlan);
  const meta: PlanReadResponse['plan']['meta'] | undefined = result?.plan.meta;
  return (
    <header className="flex shrink-0 flex-col gap-1 border-b border-border-subtle bg-panel px-4 py-2">
      <div className="flex min-w-0 items-center gap-3">
        <h1 className="truncate text-sm font-semibold text-foreground">{meta?.title ?? slug}</h1>
        {meta === undefined ? null : (
          <span className="truncate text-xs text-muted-foreground">
            {meta.status} · {meta.source}
          </span>
        )}
        {result === null || result.problems.length === 0 ? null : (
          <span className="shrink-0 rounded-xs bg-warning-bg px-1.5 text-2xs font-medium text-warning">
            {problemCount(result.problems)}
          </span>
        )}
        <ViewSwitch />
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Close plan"
          className="shrink-0"
          onClick={closePlan}
        >
          <X aria-hidden="true" />
        </Button>
      </div>
      {meta === undefined || slug === null ? null : <PhaseBar slug={slug} meta={meta} />}
    </header>
  );
}

/** "Hand off" on the canvas, "Back to canvas" on the handoff screen. */
function ViewSwitch(): ReactElement {
  const view: PlanViewName = usePlanStore((state) => state.view);
  const showView: (view: PlanViewName) => void = usePlanStore((state) => state.showView);
  const next: PlanViewName = view === 'canvas' ? 'handoff' : 'canvas';
  return (
    <Button
      variant={view === 'canvas' ? 'default' : 'outline'}
      size="xs"
      className="ml-auto shrink-0"
      onClick={() => {
        showView(next);
      }}
    >
      {view === 'canvas' ? 'Hand off' : 'Back to canvas'}
    </Button>
  );
}

function ProblemList({ problems }: { problems: readonly PlanProblem[] }): ReactElement | null {
  if (problems.length === 0) {
    return null;
  }
  return (
    <ul
      aria-label="Plan problems"
      className="flex max-h-32 shrink-0 flex-col gap-0.5 overflow-y-auto border-t border-border-subtle bg-panel px-4 py-2 text-xs"
    >
      {problems.map((problem: PlanProblem) => (
        <li
          key={`${problem.file}:${String(problem.line)}:${problem.message}`}
          className={cn(problem.severity === 'error' ? 'text-destructive' : 'text-warning')}
        >
          <span className="font-mono">
            {problem.file}:{problem.line}
          </span>{' '}
          {problem.message}
        </li>
      ))}
    </ul>
  );
}

interface PlanBodyProps {
  status: PlanLoadStatus;
  result: PlanReadResponse | null;
  error: string | null;
  proposal: Proposal | undefined;
  asked: readonly AgentQuestion[];
}

function PlanBody({ status, result, error, proposal, asked }: PlanBodyProps): ReactElement {
  if (result !== null) {
    return <PlanCanvas plan={result.plan} proposal={proposal} asked={asked} />;
  }
  const message: string =
    status === 'error' ? `Could not read this plan. ${error ?? ''}` : 'Reading the plan…';
  return (
    <div className="grid h-full place-items-center p-6 text-center">
      <p
        role={status === 'error' ? 'alert' : 'status'}
        className={cn(
          'max-w-96',
          status === 'error' ? 'text-destructive' : 'text-muted-foreground',
        )}
      >
        {message}
      </p>
    </div>
  );
}

/** The first proposal waiting for the open plan, read from the server when the plan opens. */
function usePendingProposal(slug: string | null): Proposal | undefined {
  const proposal: Proposal | undefined = usePlanAgentStore((state) =>
    firstProposal(state.proposals, slug),
  );
  useEffect(() => {
    if (slug !== null) {
      void usePlanAgentStore.getState().loadProposals(slug);
      void usePlanWorkStore.getState().loadWork(slug);
    }
  }, [slug]);
  return proposal;
}

/** The agent's questions waiting for the open plan. */
function useAsked(slug: string | null): readonly AgentQuestion[] {
  const questions: readonly AgentQuestion[] = usePlanWorkStore((state) => state.questions);
  return useMemo(() => forPlan(questions, slug), [questions, slug]);
}

/** The canvas and, once the plan is read, the agent panel beside it. */
function PlanWorkspace(props: PlanBodyProps & { slug: string | null }): ReactElement {
  const { result, slug, proposal } = props;
  return (
    <div className="flex min-h-0 flex-1">
      <div className="relative min-w-0 flex-1 bg-[radial-gradient(var(--grid-dot)_1px,transparent_1px)] bg-size-[20px_20px]">
        <PlanBody {...props} />
      </div>
      {result === null || slug === null ? null : (
        <AgentPanel slug={slug} plan={result.plan} proposal={proposal} />
      )}
    </div>
  );
}

/** The open plan: its header, its canvas, the agent's proposal, and the problems in its files. */
export function PlanView(): ReactElement {
  const status: PlanLoadStatus = usePlanStore((state) => state.status);
  const result: PlanReadResponse | null = usePlanStore((state) => state.result);
  const error: string | null = usePlanStore((state) => state.error);
  const slug: string | null = usePlanStore((state) => state.openSlug);
  const proposal: Proposal | undefined = usePendingProposal(slug);
  const asked: readonly AgentQuestion[] = useAsked(slug);
  const view: PlanViewName = usePlanStore((state) => state.view);
  return (
    <main aria-label="Plan" className="flex h-full min-w-0 flex-1 flex-col bg-background">
      <PlanHeader result={result} />
      {view === 'handoff' && result !== null && slug !== null ? (
        <HandoffView slug={slug} plan={result.plan} />
      ) : (
        <PlanWorkspace {...{ status, result, error, proposal, asked, slug }} />
      )}
      {proposal === undefined || result === null ? null : (
        <PlanReviewBar key={proposal.id} proposal={proposal} plan={result.plan} />
      )}
      <ProblemList problems={result?.problems ?? []} />
    </main>
  );
}
