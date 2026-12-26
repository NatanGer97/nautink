import { Button } from '@nautink/ui/components/button';
import { Kbd } from '@nautink/ui/components/kbd';
import { useEffect, useState } from 'react';

import { usePlanAgentStore } from './plan-agent-store.ts';
import { describeOperation } from './plan-review.ts';

import type { Plan } from '@nautink/contracts/plan';
import type { Proposal, ProposalOperation } from '@nautink/contracts/plan-proposal';
import type { ReactElement } from 'react';

// The review bar under the plan (PRD-plan-canvas §7.3): what the agent proposes, each change with a
// checkbox, and Accept (Enter) or Reject (Esc). Nothing is written until the user accepts.

/** Keys typed into a field or a menu are not review shortcuts. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (target instanceof HTMLInputElement) {
    return !['checkbox', 'radio'].includes(target.type);
  }
  return target.isContentEditable || ['TEXTAREA', 'SELECT'].includes(target.tagName);
}

function useReviewKeys(accept: () => void, reject: () => void): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (isTypingTarget(event.target) || document.querySelector('[role="alertdialog"]') !== null) {
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        accept();
      } else if (event.key === 'Escape') {
        reject();
      }
    };
    window.addEventListener('keydown', onKey);
    return (): void => {
      window.removeEventListener('keydown', onKey);
    };
  }, [accept, reject]);
}

function changeCount(count: number): string {
  return `${String(count)} ${count === 1 ? 'change' : 'changes'}`;
}

interface OperationListProps {
  proposal: Proposal;
  plan: Plan;
  skipped: ReadonlySet<number>;
  onToggle: (index: number) => void;
}

function OperationList({ proposal, plan, skipped, onToggle }: OperationListProps): ReactElement {
  return (
    <ul className="flex max-h-28 flex-col gap-0.5 overflow-y-auto text-xs">
      {proposal.operations.map((operation: ProposalOperation, index: number) => {
        const label: string = describeOperation(operation, plan);
        return (
          <li key={`${String(index)}-${label}`}>
            <label className="flex items-center gap-2 text-foreground">
              <input
                type="checkbox"
                checked={!skipped.has(index)}
                onChange={() => {
                  onToggle(index);
                }}
              />
              <span className="truncate">{label}</span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}

/** The pending proposal for the open plan, with its decision. */
export function PlanReviewBar({
  proposal,
  plan,
}: {
  proposal: Proposal;
  plan: Plan;
}): ReactElement {
  const decide: (proposal: Proposal, accept: number[]) => Promise<void> = usePlanAgentStore(
    (state) => state.decide,
  );
  const isDeciding: boolean = usePlanAgentStore((state) => state.isDeciding);
  const [skipped, setSkipped] = useState<ReadonlySet<number>>(new Set<number>());
  const accepted: number[] = proposal.operations
    .map((...[, index]: [ProposalOperation, number]) => index)
    .filter((index: number) => !skipped.has(index));
  const accept = (): void => void decide(proposal, accepted);
  const reject = (): void => void decide(proposal, []);
  useReviewKeys(accept, reject);
  const toggle = (index: number): void => {
    const next: Set<number> = new Set<number>(skipped);
    if (!next.delete(index)) {
      next.add(index);
    }
    setSkipped(next);
  };
  return (
    <section
      aria-label="Proposed changes"
      className="flex shrink-0 flex-col gap-2 border-t border-border-subtle bg-panel px-4 py-2"
    >
      <div className="flex items-center gap-3">
        <p className="min-w-0 flex-1 truncate text-sm text-foreground">
          <span className="font-semibold">{proposal.agent}</span> proposes{' '}
          {changeCount(proposal.operations.length)}: {proposal.summary}
        </p>
        <Button variant="outline" size="sm" disabled={isDeciding} onClick={reject}>
          Reject <Kbd>Esc</Kbd>
        </Button>
        <Button size="sm" disabled={isDeciding || accepted.length === 0} onClick={accept}>
          Accept{' '}
          {accepted.length === proposal.operations.length ? 'all' : changeCount(accepted.length)}{' '}
          <Kbd>Enter</Kbd>
        </Button>
      </div>
      <OperationList proposal={proposal} plan={plan} skipped={skipped} onToggle={toggle} />
    </section>
  );
}
