import { PLANS_FOLDER } from '@nautink/contracts/plan-api';
import { create } from 'zustand';

import { fetchPlan, fetchPlanList } from './plan-client.ts';

import type { PlanListEntry, PlanReadResponse } from '@nautink/contracts/plan-api';
import type { StoreApi, UseBoundStore } from 'zustand';

/** What the open plan shows: its canvas, or the handoff screen. */
export type PlanViewName = 'canvas' | 'handoff';

/** Where reading the open plan stands. */
export type PlanLoadStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface PlanState {
  plans: readonly PlanListEntry[];
  listError: string | null;
  /** The plan shown in place of the diagram canvas, or `null`. */
  openSlug: string | null;
  status: PlanLoadStatus;
  view: PlanViewName;
  result: PlanReadResponse | null;
  error: string | null;
  loadPlans: () => Promise<void>;
  openPlan: (slug: string) => Promise<void>;
  closePlan: () => void;
  showView: (view: PlanViewName) => void;
  /** A project file changed on disk: re-reads the plan list, and the open plan when it is its file. */
  fileChanged: (path: string) => Promise<void>;
}

type SetPlan = StoreApi<PlanState>['setState'];
type GetPlan = () => PlanState;

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function readOpenPlan(set: SetPlan, get: GetPlan, slug: string): Promise<void> {
  try {
    const result: PlanReadResponse = await fetchPlan(slug);
    if (get().openSlug === slug) {
      set({ result, status: 'ready', error: null });
    }
  } catch (err) {
    if (get().openSlug === slug) {
      set({ status: 'error', error: errorText(err) });
    }
  }
}

function loadPlansAction(set: SetPlan): PlanState['loadPlans'] {
  return async (): Promise<void> => {
    try {
      set({ plans: (await fetchPlanList()).plans, listError: null });
    } catch (err) {
      set({ listError: errorText(err) });
    }
  };
}

function fileChangedAction(set: SetPlan, get: GetPlan): PlanState['fileChanged'] {
  return async (path: string): Promise<void> => {
    if (!path.startsWith(`${PLANS_FOLDER}/`)) {
      return;
    }
    const { openSlug } = get();
    const reads: Promise<void>[] =
      openSlug !== null && path.startsWith(`${PLANS_FOLDER}/${openSlug}/`)
        ? [readOpenPlan(set, get, openSlug)]
        : [];
    await Promise.all([get().loadPlans(), ...reads]);
  };
}

const INITIAL_PLAN: Pick<
  PlanState,
  'plans' | 'listError' | 'openSlug' | 'status' | 'view' | 'result' | 'error'
> = {
  plans: [],
  listError: null,
  openSlug: null,
  status: 'idle',
  view: 'canvas',
  result: null,
  error: null,
};

/** The project's plans and the one open on the canvas (PRD-plan-canvas §8). */
export const usePlanStore: UseBoundStore<StoreApi<PlanState>> = create<PlanState>()((set, get) => ({
  ...INITIAL_PLAN,
  loadPlans: loadPlansAction(set),
  openPlan: async (slug: string): Promise<void> => {
    set({ openSlug: slug, status: 'loading', view: 'canvas', result: null, error: null });
    await readOpenPlan(set, get, slug);
  },
  closePlan: (): void => {
    set({ openSlug: null, status: 'idle', view: 'canvas', result: null, error: null });
  },
  showView: (view: PlanViewName): void => {
    set({ view });
  },
  fileChanged: fileChangedAction(set, get),
}));

/** Back to nothing loaded. For tests, and when the project folder changes. */
export function resetPlanState(): void {
  usePlanStore.setState(INITIAL_PLAN);
}
