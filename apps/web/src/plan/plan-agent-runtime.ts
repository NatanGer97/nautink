import { followPlanEvents } from './plan-agent-client.ts';
import { usePlanAgentStore } from './plan-agent-store.ts';
import { usePlanStore } from './plan-store.ts';
import { usePlanWorkStore } from './plan-work-store.ts';
import { showError, showNotice } from '../lib/notices.ts';
import { useProjectStore } from '../project/project-store.ts';

import type { AgentQuestion } from '@nautink/contracts/plan-agent';
import type { PlanEvent } from '@nautink/contracts/plan-events';
import type { Proposal } from '@nautink/contracts/plan-proposal';

// Plan events from the server (ADR-006): agents' proposals, trust requests, and plans to show.

/** Shows a plan an agent opened, after reading the project folder the agent's repo made current. */
async function showPlan(slug: string): Promise<void> {
  await useProjectStore.getState().load();
  await usePlanStore.getState().openPlan(slug);
}

function proposalArrived(proposal: Proposal): void {
  usePlanAgentStore.getState().proposalArrived(proposal);
  if (usePlanStore.getState().openSlug !== proposal.slug) {
    showNotice(`${proposal.agent} proposed changes to the plan ${proposal.slug}.`, {
      label: 'Review',
      run: (): void => void showPlan(proposal.slug),
    });
  }
}

function questionAsked(question: AgentQuestion): void {
  usePlanWorkStore.getState().questionAsked(question);
  if (usePlanStore.getState().openSlug !== question.slug) {
    showNotice(`${question.agent} asks about the plan ${question.slug}: ${question.text}`, {
      label: 'Answer',
      run: (): void => void showPlan(question.slug),
    });
  }
}

function trustDecided(isAllowed: boolean): void {
  void usePlanAgentStore.getState().loadTrust();
  if (isAllowed) {
    void useProjectStore.getState().load();
  }
}

type AgentEvent = Exclude<PlanEvent, { type: 'question' | 'question-answered' | 'activity' }>;

/** Applies a proposal, trust or open-plan event. */
function handleAgentEvent(event: AgentEvent): void {
  switch (event.type) {
    case 'proposal':
      proposalArrived(event.proposal);
      return;
    case 'proposal-decided':
      usePlanAgentStore.getState().proposalDecided(event.proposal.id);
      return;
    case 'trust-request':
      void usePlanAgentStore.getState().loadTrust();
      return;
    case 'trust-decided':
      trustDecided(event.isAllowed);
      return;
    default:
      void showPlan(event.slug);
  }
}

/** Applies one plan event. */
export function handlePlanEvent(event: PlanEvent): void {
  switch (event.type) {
    case 'question':
      questionAsked(event.question);
      return;
    case 'question-answered':
      usePlanWorkStore.getState().questionAnswered(event.question);
      return;
    case 'activity':
      usePlanWorkStore.getState().activityAdded(event.activity);
      return;
    default:
      handleAgentEvent(event);
  }
}

/** Follows plan events until `signal` aborts, after reading what already waits. */
export async function runPlanEvents(signal: AbortSignal): Promise<void> {
  void usePlanAgentStore.getState().loadTrust();
  try {
    await followPlanEvents(signal, handlePlanEvent);
  } catch (err) {
    const message: string = err instanceof Error ? err.message : String(err);
    showError(`Stopped listening for coding agents. ${message}`);
  }
}
