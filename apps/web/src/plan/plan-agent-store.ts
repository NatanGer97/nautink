import { create } from 'zustand';

import { fetchProposals, fetchTrust, sendDecision, sendTrust } from './plan-agent-client.ts';
import { showError } from '../lib/notices.ts';

import type { TrustRequest, TrustState } from '@nautink/contracts/plan-events';
import type { Proposal } from '@nautink/contracts/plan-proposal';
import type { StoreApi, UseBoundStore } from 'zustand';

// What agents asked of the user (ADR-006): proposals to review and repos to allow.

export interface PlanAgentState {
  /** Pending proposals, oldest first, for any plan. */
  proposals: readonly Proposal[];
  /** Repos an agent asked to plan in, waiting for the user. */
  trustRequests: readonly TrustRequest[];
  /** A decision is being sent. */
  isDeciding: boolean;
  proposalArrived: (proposal: Proposal) => void;
  /** Another tab, or this one, decided the proposal. */
  proposalDecided: (id: string) => void;
  loadProposals: (slug: string) => Promise<void>;
  decide: (proposal: Proposal, accept: number[]) => Promise<void>;
  loadTrust: () => Promise<void>;
  /** Reads the trust state without a notice; `false` when the server cannot be reached. */
  syncTrust: () => Promise<boolean>;
  answerTrust: (repo: string, isAllowed: boolean) => Promise<void>;
}

type SetAgent = StoreApi<PlanAgentState>['setState'];
type GetAgent = () => PlanAgentState;

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function withProposal(list: readonly Proposal[], proposal: Proposal): Proposal[] {
  return [...list.filter((entry: Proposal) => entry.id !== proposal.id), proposal];
}

function loadProposalsAction(set: SetAgent, get: GetAgent): PlanAgentState['loadProposals'] {
  return async (slug: string): Promise<void> => {
    try {
      const loaded: Proposal[] = await fetchProposals(slug);
      const others: Proposal[] = get().proposals.filter((entry: Proposal) => entry.slug !== slug);
      set({ proposals: [...others, ...loaded] });
    } catch (err) {
      showError(`Could not read the proposals for this plan. ${errorText(err)}`);
    }
  };
}

function decideAction(set: SetAgent, get: GetAgent): PlanAgentState['decide'] {
  return async (proposal: Proposal, accept: number[]): Promise<void> => {
    set({ isDeciding: true });
    try {
      await sendDecision(proposal, { accept });
      get().proposalDecided(proposal.id);
    } catch (err) {
      showError(`Could not save your decision. ${errorText(err)}`);
    } finally {
      set({ isDeciding: false });
    }
  };
}

async function readTrust(set: SetAgent, read: () => Promise<TrustState>): Promise<void> {
  try {
    set({ trustRequests: (await read()).pending });
  } catch (err) {
    showError(`Could not read or save which repos agents may plan in. ${errorText(err)}`);
  }
}

function trustActions(
  set: SetAgent,
): Pick<PlanAgentState, 'loadTrust' | 'syncTrust' | 'answerTrust'> {
  return {
    syncTrust: async (): Promise<boolean> => {
      try {
        set({ trustRequests: (await fetchTrust()).pending });
        return true;
      } catch {
        return false;
      }
    },
    loadTrust: async (): Promise<void> => {
      await readTrust(set, async () => fetchTrust());
    },
    answerTrust: async (repo: string, isAllowed: boolean): Promise<void> => {
      await readTrust(set, async () => sendTrust({ repo, isAllowed }));
    },
  };
}

const INITIAL_AGENT: Pick<PlanAgentState, 'proposals' | 'trustRequests' | 'isDeciding'> = {
  proposals: [],
  trustRequests: [],
  isDeciding: false,
};

/** Agent proposals and trust requests waiting for the user. */
export const usePlanAgentStore: UseBoundStore<StoreApi<PlanAgentState>> = create<PlanAgentState>()(
  (set, get) => ({
    ...INITIAL_AGENT,
    proposalArrived: (proposal: Proposal): void => {
      set({ proposals: withProposal(get().proposals, proposal) });
    },
    proposalDecided: (id: string): void => {
      set({ proposals: get().proposals.filter((entry: Proposal) => entry.id !== id) });
    },
    loadProposals: loadProposalsAction(set, get),
    decide: decideAction(set, get),
    ...trustActions(set),
  }),
);

/** Back to nothing waiting. For tests. */
export function resetPlanAgentState(): void {
  usePlanAgentStore.setState(INITIAL_AGENT);
}

/** The first proposal waiting for the plan, or `undefined`. */
export function firstProposal(
  proposals: readonly Proposal[],
  slug: string | null,
): Proposal | undefined {
  return proposals.find((proposal: Proposal) => proposal.slug === slug);
}
