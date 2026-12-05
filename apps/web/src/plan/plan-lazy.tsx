import { Suspense, lazy } from 'react';

import { usePlanStore } from './plan-store.ts';

import type { ComponentType, ReactElement, ReactNode } from 'react';

// The plan view loads on demand, with React Flow, so the first load stays small (PRD §9).

const LazyPlanView: ComponentType = lazy(async () => ({
  default: (await import('./plan-view.tsx')).PlanView,
}));

const LazyPlanAgentHost: ComponentType = lazy(async () => ({
  default: (await import('./plan-agent-host.tsx')).PlanAgentHost,
}));

/** Listens for coding agents (ADR-006); its chunk loads after the first paint. */
export function PlanAgentHostLazy(): ReactElement {
  return (
    <Suspense fallback={null}>
      <LazyPlanAgentHost />
    </Suspense>
  );
}

/** The open plan in place of `children` (the diagram canvas); `children` while no plan is open. */
export function PlanViewHost({ children }: { children: ReactNode }): ReactNode {
  const isPlanOpen: boolean = usePlanStore((state) => state.openSlug !== null);
  return isPlanOpen ? <PlanViewSuspense /> : children;
}

function PlanViewSuspense(): ReactElement {
  return (
    <Suspense fallback={null}>
      <LazyPlanView />
    </Suspense>
  );
}
