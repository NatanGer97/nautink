import { followPlanEvents } from './plan-agent-client.ts';
import { usePlanAgentStore } from './plan-agent-store.ts';
import { usePlanStore } from './plan-store.ts';
import { usePlanWorkStore } from './plan-work-store.ts';
import { showNotice } from '../lib/notices.ts';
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

type AgentEvent = Exclude<
  PlanEvent,
  { type: 'question' | 'question-answered' | 'activity' | 'handoff-requested' }
>;

/** An agent asks the user to hand the plan off: shows the handoff screen. */
async function handoffRequested(slug: string, agent: string): Promise<void> {
  showNotice(`${agent} asks you to hand off the plan ${slug}.`);
  if (usePlanStore.getState().openSlug !== slug) {
    await showPlan(slug);
  }
  usePlanStore.getState().showView('handoff');
}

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
    case 'handoff-requested':
      void handoffRequested(event.slug, event.agent);
      return;
    default:
      handleAgentEvent(event);
  }
}

/** The first wait before following the stream again; it doubles up to `MAX_RETRY_MS`. */
const FIRST_RETRY_MS: number = 1000;
const MAX_RETRY_MS: number = 30_000;
const RETRY_FACTOR: number = 2;

/** Waits `ms`, or less when `signal` aborts. */
async function pause(ms: number, signal: AbortSignal): Promise<void> {
  await new Promise<void>((resolve) => {
    const timer: ReturnType<typeof setTimeout> = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

/** Reads what already waits, then follows the stream until it ends; `false` when no server answered. */
async function followOnce(signal: AbortSignal): Promise<boolean> {
  if (!(await usePlanAgentStore.getState().syncTrust())) {
    return false;
  }
  try {
    await followPlanEvents(signal, handlePlanEvent);
  } catch {
    // The server went away mid-stream; follow it again once it is back.
  }
  return true;
}

/**
 * Follows plan events until `signal` aborts. When the server cannot be reached, or the stream ends,
 * it tries again quietly, waiting longer each time: the app also runs without the server.
 */
export async function runPlanEvents(
  signal: AbortSignal,
  wait: (ms: number, signal: AbortSignal) => Promise<void> = pause,
): Promise<void> {
  let retryMs: number = FIRST_RETRY_MS;
  while (!signal.aborted) {
    const isConnected: boolean = await followOnce(signal);
    retryMs = isConnected ? FIRST_RETRY_MS : Math.min(retryMs * RETRY_FACTOR, MAX_RETRY_MS);
    await wait(retryMs, signal);
  }
}
