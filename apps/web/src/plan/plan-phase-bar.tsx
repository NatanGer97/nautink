import { cn } from '@nautink/ui/lib/utils';
import { Check } from 'lucide-react';

import { FRAME_LABELS } from './plan-layout.ts';
import { usePlanWorkStore } from './plan-work-store.ts';

import type { PlanMeta, PlanPhase } from '@nautink/contracts/plan';
import type { ReactElement } from 'react';

// The plan's phases in the header (PRD-plan-canvas §7.2): done, current and next. A click moves the
// plan to that phase; the agent sees it in plan.md.

type PhaseState = 'done' | 'current' | 'next';

const STATE_CLASSES: Readonly<Record<PhaseState, string>> = {
  done: 'text-success hover:bg-accent',
  current: 'bg-primary text-primary-foreground',
  next: 'text-muted-foreground hover:bg-accent hover:text-foreground',
};

function phaseState(index: number, current: number): PhaseState {
  if (index === current) {
    return 'current';
  }
  return index < current ? 'done' : 'next';
}

interface PhaseStepProps {
  slug: string;
  phase: PlanPhase;
  state: PhaseState;
}

function PhaseStep({ slug, phase, state }: PhaseStepProps): ReactElement {
  const isSending: boolean = usePlanWorkStore((store) => store.isSending);
  const setPhase: (slug: string, phase: PlanPhase) => Promise<void> = usePlanWorkStore(
    (store) => store.setPhase,
  );
  return (
    <li>
      <button
        type="button"
        aria-current={state === 'current' ? 'step' : undefined}
        disabled={isSending || state === 'current'}
        onClick={() => void setPhase(slug, phase)}
        className={cn(
          'flex h-6 items-center gap-1 rounded-md px-2 text-xs font-medium disabled:cursor-default',
          STATE_CLASSES[state],
        )}
      >
        {state === 'done' ? <Check aria-hidden="true" className="size-3" /> : null}
        {FRAME_LABELS[phase]}
      </button>
    </li>
  );
}

/** The plan's phases; the current one is marked. */
export function PhaseBar({ slug, meta }: { slug: string; meta: PlanMeta }): ReactElement {
  const current: number = meta.phases.indexOf(meta.phase);
  return (
    <nav aria-label="Phases" className="min-w-0 overflow-x-auto">
      <ol className="flex items-center gap-0.5">
        {meta.phases.map((phase: PlanPhase, index: number) => (
          <PhaseStep key={phase} slug={slug} phase={phase} state={phaseState(index, current)} />
        ))}
      </ol>
    </nav>
  );
}
