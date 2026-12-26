import { create } from 'zustand';

import {
  fetchActivity,
  fetchQuestions,
  sendAgentMessage,
  sendAnswer,
  sendPhase,
  sendRecordDecision,
} from './plan-work-client.ts';
import { showError, showNotice } from '../lib/notices.ts';

import type { PlanPhase } from '@nautink/contracts/plan';
import type {
  AgentQuestion,
  PlanActivity,
  RecordDecisionResponse,
} from '@nautink/contracts/plan-agent';
import type { StoreApi, UseBoundStore } from 'zustand';

// Working phase by phase with an agent (PRD-plan-canvas §7.2–7.4): the questions waiting for the user,
// the agent panel's lines, and the user's actions on the plan. The plan itself re-reads when its
// files change on disk.

/** The most agent panel lines kept, as on the server. */
const MAX_ACTIVITY: number = 200;

export interface PlanWorkState {
  /** Pending questions, oldest first, for any plan. */
  questions: readonly AgentQuestion[];
  /** The agent panel's lines, oldest first, for any plan. */
  activity: readonly PlanActivity[];
  /** An answer, phase or decision is being sent. */
  isSending: boolean;
  questionAsked: (question: AgentQuestion) => void;
  questionAnswered: (question: AgentQuestion) => void;
  activityAdded: (activity: PlanActivity) => void;
  /** Reads what waits for the plan, when it opens. */
  loadWork: (slug: string) => Promise<void>;
  answer: (question: AgentQuestion, answer: string) => Promise<void>;
  setPhase: (slug: string, phase: PlanPhase) => Promise<void>;
  recordDecision: (slug: string, optionId: string) => Promise<void>;
  /** Sends a message to the agent sessions in the plan's repo; true when one got it. */
  sendMessage: (slug: string, text: string) => Promise<boolean>;
}

type SetWork = StoreApi<PlanWorkState>['setState'];
type GetWork = () => PlanWorkState;

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function otherPlans<T extends { slug: string }>(list: readonly T[], slug: string): T[] {
  return list.filter((entry: T) => entry.slug !== slug);
}

function loadWorkAction(set: SetWork, get: GetWork): PlanWorkState['loadWork'] {
  return async (slug: string): Promise<void> => {
    try {
      const [questions, activity] = await Promise.all([fetchQuestions(slug), fetchActivity(slug)]);
      set({
        questions: [...otherPlans(get().questions, slug), ...questions],
        activity: [...otherPlans(get().activity, slug), ...activity],
      });
    } catch (err) {
      showError(`Could not read the agent's questions for this plan. ${errorText(err)}`);
    }
  };
}

/** Runs one of the user's actions, with `isSending` set and any failure shown. */
async function sending(set: SetWork, failure: string, action: () => Promise<void>): Promise<void> {
  set({ isSending: true });
  try {
    await action();
  } catch (err) {
    showError(`${failure} ${errorText(err)}`);
  } finally {
    set({ isSending: false });
  }
}

function answerAction(set: SetWork, get: GetWork): PlanWorkState['answer'] {
  return async (question: AgentQuestion, answer: string): Promise<void> => {
    await sending(set, 'Could not save your answer.', async () => {
      get().questionAnswered(await sendAnswer(question, answer));
    });
  };
}

function planActions(set: SetWork): Pick<PlanWorkState, 'setPhase' | 'recordDecision'> {
  return {
    setPhase: async (slug: string, phase: PlanPhase): Promise<void> => {
      await sending(set, 'Could not move the plan to that phase.', async () => {
        await sendPhase(slug, phase);
      });
    },
    recordDecision: async (slug: string, optionId: string): Promise<void> => {
      await sending(set, 'Could not write the ADR.', async () => {
        const written: RecordDecisionResponse = await sendRecordDecision(slug, optionId);
        showNotice(`Wrote ${written.label} to ${written.adr}.`);
      });
    },
  };
}

function sendMessageAction(set: SetWork): PlanWorkState['sendMessage'] {
  return async (slug: string, text: string): Promise<boolean> => {
    let isSent: boolean = false;
    await sending(set, 'Could not send your message.', async () => {
      await sendAgentMessage(slug, text);
      isSent = true;
    });
    return isSent;
  };
}

function activityAddedAction(set: SetWork, get: GetWork): PlanWorkState['activityAdded'] {
  return (activity: PlanActivity): void => {
    const isKnown: boolean = get().activity.some((entry: PlanActivity) => entry.id === activity.id);
    if (!isKnown) {
      set({ activity: [...get().activity, activity].slice(-MAX_ACTIVITY) });
    }
  };
}

function questionActions(
  set: SetWork,
  get: GetWork,
): Pick<PlanWorkState, 'questionAsked' | 'questionAnswered'> {
  const without = (id: string): AgentQuestion[] =>
    get().questions.filter((entry: AgentQuestion) => entry.id !== id);
  return {
    questionAsked: (question: AgentQuestion): void => {
      set({ questions: [...without(question.id), question] });
    },
    questionAnswered: (question: AgentQuestion): void => {
      set({ questions: without(question.id) });
    },
  };
}

const INITIAL_WORK: Pick<PlanWorkState, 'questions' | 'activity' | 'isSending'> = {
  questions: [],
  activity: [],
  isSending: false,
};

/** Questions, the agent panel, and the user's actions on the open plan. */
export const usePlanWorkStore: UseBoundStore<StoreApi<PlanWorkState>> = create<PlanWorkState>()(
  (set, get) => ({
    ...INITIAL_WORK,
    ...questionActions(set, get),
    activityAdded: activityAddedAction(set, get),
    loadWork: loadWorkAction(set, get),
    answer: answerAction(set, get),
    sendMessage: sendMessageAction(set),
    ...planActions(set),
  }),
);

/** Back to nothing waiting. For tests. */
export function resetPlanWorkState(): void {
  usePlanWorkStore.setState(INITIAL_WORK);
}

/** The entries for one plan. */
export function forPlan<T extends { slug: string }>(list: readonly T[], slug: string | null): T[] {
  return list.filter((entry: T) => entry.slug === slug);
}
