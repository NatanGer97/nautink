import { Dialog, DialogTrigger } from '@nautink/ui/components/dialog';
import { cn } from '@nautink/ui/lib/utils';
import { LayoutDashboard, Plus } from 'lucide-react';
import { Suspense, lazy, useEffect, useState } from 'react';

import { FRAME_LABELS } from './plan-layout.ts';
import { usePlanStore } from './plan-store.ts';

import type { PlanListEntry } from '@nautink/contracts/plan-api';
import type { ComponentType, ReactElement } from 'react';

const LazyNewPlanDialog: ComponentType<{ onClose: () => void }> = lazy(async () => ({
  default: (await import('./plan-new-dialog.tsx')).NewPlanDialog,
}));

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

/** "New plan", which opens the dialog; its form loads on demand. */
function NewPlanButton(): ReactElement {
  const [isOpen, setIsOpen] = useState<boolean>(false);
  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="flex items-center gap-1 rounded-track px-2 py-0.5 text-2xs text-muted-foreground hover:bg-muted/60 hover:text-foreground"
        >
          <Plus aria-hidden="true" className="size-3" />
          New plan
        </button>
      </DialogTrigger>
      {isOpen ? (
        <Suspense fallback={null}>
          <LazyNewPlanDialog
            onClose={() => {
              setIsOpen(false);
            }}
          />
        </Suspense>
      ) : null}
    </Dialog>
  );
}

/** The plans in the project folder, and "New plan"; loads them when the folder changes. */
export function PlanList({ folder }: { folder: string }): ReactElement {
  const plans: readonly PlanListEntry[] = usePlanStore((state) => state.plans);
  const listError: string | null = usePlanStore((state) => state.listError);
  const loadPlans: () => Promise<void> = usePlanStore((state) => state.loadPlans);
  useEffect(() => {
    void loadPlans();
  }, [folder, loadPlans]);
  return (
    <div className="flex flex-col">
      <NewPlanButton />
      {listError === null ? null : <p className="px-2 text-xs text-destructive">{listError}</p>}
      {plans.length === 0 ? null : (
        <ul aria-label="Plans" className="flex max-h-32 flex-col overflow-y-auto text-xs">
          {plans.map((plan: PlanListEntry) => (
            <PlanButton key={plan.slug} plan={plan} />
          ))}
        </ul>
      )}
    </div>
  );
}
