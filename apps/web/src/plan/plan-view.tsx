import { Button } from '@nautink/ui/components/button';
import { cn } from '@nautink/ui/lib/utils';
import { X } from 'lucide-react';

import { PlanCanvas } from './plan-canvas.tsx';
import { FRAME_LABELS } from './plan-layout.ts';
import { usePlanStore } from './plan-store.ts';

import type { PlanLoadStatus } from './plan-store.ts';
import type { PlanProblem } from '@nautink/contracts/plan';
import type { PlanReadResponse } from '@nautink/contracts/plan-api';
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
    <header className="flex shrink-0 items-center gap-3 border-b border-border-subtle bg-panel px-4 py-2">
      <h1 className="truncate text-sm font-semibold text-foreground">{meta?.title ?? slug}</h1>
      {meta === undefined ? null : (
        <span className="truncate text-xs text-muted-foreground">
          {FRAME_LABELS[meta.phase]} · {meta.status} · {meta.source}
        </span>
      )}
      {result === null || result.problems.length === 0 ? null : (
        <span className="shrink-0 rounded-xs bg-warning-bg px-1.5 text-2xs font-medium text-warning">
          {problemCount(result.problems)}
        </span>
      )}
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Close plan"
        className="ml-auto"
        onClick={closePlan}
      >
        <X aria-hidden="true" />
      </Button>
    </header>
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

function PlanBody({
  status,
  result,
  error,
}: {
  status: PlanLoadStatus;
  result: PlanReadResponse | null;
  error: string | null;
}): ReactElement {
  if (result !== null) {
    return <PlanCanvas plan={result.plan} />;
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

/** The open plan: its header, its canvas, and the problems found in its files. */
export function PlanView(): ReactElement {
  const status: PlanLoadStatus = usePlanStore((state) => state.status);
  const result: PlanReadResponse | null = usePlanStore((state) => state.result);
  const error: string | null = usePlanStore((state) => state.error);
  return (
    <main aria-label="Plan" className="flex h-full min-w-0 flex-1 flex-col bg-background">
      <PlanHeader result={result} />
      <div className="relative min-h-0 flex-1 bg-[radial-gradient(var(--grid-dot)_1px,transparent_1px)] bg-size-[20px_20px]">
        <PlanBody status={status} result={result} error={error} />
      </div>
      <ProblemList problems={result?.problems ?? []} />
    </main>
  );
}
