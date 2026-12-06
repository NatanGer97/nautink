import { cn } from '@nautink/ui/lib/utils';
import { LayoutDashboard } from 'lucide-react';
import { useEffect } from 'react';

import { FRAME_LABELS } from './plan-layout.ts';
import { usePlanStore } from './plan-store.ts';

import type { PlanListEntry } from '@nautink/contracts/plan-api';
import type { ReactElement } from 'react';

// The project's plans (`docs/plan/<slug>/`) in the diagrams panel; a click opens one on the canvas.

function PlanButton({ plan }: { plan: PlanListEntry }): ReactElement {
  const openSlug: string | null = usePlanStore((state) => state.openSlug);
  const openPlan: (slug: string) => Promise<void> = usePlanStore((state) => state.openPlan);
  const detail: string =
    plan.error ?? (plan.phase === null ? '' : `${FRAME_LABELS[plan.phase]} · ${plan.status ?? ''}`);
  return (
    <li>
      <button
        type="button"
        title={plan.error ?? plan.slug}
        aria-current={openSlug === plan.slug ? 'true' : undefined}
        className="flex w-full items-center gap-2 rounded-track px-2 py-1 text-left hover:bg-muted/60 aria-[current=true]:bg-accent-wash"
        onClick={() => void openPlan(plan.slug)}
      >
        <LayoutDashboard aria-hidden="true" className="size-3.5 shrink-0 text-faint" />
        <span className="truncate">{plan.title ?? plan.slug}</span>
        <span
          className={cn(
            'ml-auto min-w-0 truncate text-2xs',
            plan.error === null ? 'text-faint' : 'text-destructive',
          )}
        >
          {detail}
        </span>
      </button>
    </li>
  );
}

/** The plans in the project folder; loads them when the folder changes. Hidden when there are none. */
export function PlanList({ folder }: { folder: string }): ReactElement | null {
  const plans: readonly PlanListEntry[] = usePlanStore((state) => state.plans);
  const listError: string | null = usePlanStore((state) => state.listError);
  const loadPlans: () => Promise<void> = usePlanStore((state) => state.loadPlans);
  useEffect(() => {
    void loadPlans();
  }, [folder, loadPlans]);
  if (listError !== null) {
    return <p className="px-2 text-xs text-destructive">{listError}</p>;
  }
  if (plans.length === 0) {
    return null;
  }
  return (
    <ul aria-label="Plans" className="flex max-h-32 flex-col overflow-y-auto text-xs">
      {plans.map((plan: PlanListEntry) => (
        <PlanButton key={plan.slug} plan={plan} />
      ))}
    </ul>
  );
}
