import { Button } from '@nautink/ui/components/button';
import { Input } from '@nautink/ui/components/input';
import { useState } from 'react';

import { forPlan, usePlanWorkStore } from './plan-work-store.ts';

import type { OptionItem, Plan, PlanItem } from '@nautink/contracts/plan';
import type { AgentQuestion, PlanActivity } from '@nautink/contracts/plan-agent';
import type { Proposal, ProposalOperation } from '@nautink/contracts/plan-proposal';
import type { ReactElement, ReactNode, SyntheticEvent } from 'react';

// The agent panel beside the plan (PRD-plan-canvas §7.2–7.4): the proposal waiting, the agent's
// questions to answer, the chosen options to record as ADRs, and what happened so far.

/** The most recent lines shown; the server keeps 200. */
const SHOWN_ACTIVITY: number = 50;

function Section({ title, children }: { title: string; children: ReactNode }): ReactElement {
  return (
    <section aria-label={title} className="flex flex-col gap-2 border-b border-border-subtle p-3">
      <h2 className="text-2xs font-semibold tracking-wide text-faint uppercase">{title}</h2>
      {children}
    </section>
  );
}

/** "2 added · 1 removed". */
export function proposalCounts(operations: readonly ProposalOperation[]): string {
  const words: Readonly<Record<ProposalOperation['op'], string>> = {
    add: 'added',
    change: 'changed',
    remove: 'removed',
  };
  const counts: Map<string, number> = new Map<string, number>();
  operations.forEach((operation: ProposalOperation) => {
    counts.set(words[operation.op], (counts.get(words[operation.op]) ?? 0) + 1);
  });
  return [...counts].map(([word, count]) => `${String(count)} ${word}`).join(' · ');
}

function ProposalSummary({ proposal }: { proposal: Proposal }): ReactElement {
  return (
    <Section title="Proposal">
      <p className="text-xs text-foreground">
        <span className="font-medium">{proposal.agent}</span> proposes: {proposal.summary}
      </p>
      <p className="text-xs text-muted-foreground">{proposalCounts(proposal.operations)}</p>
    </Section>
  );
}

function QuestionForm({ question }: { question: AgentQuestion }): ReactElement {
  const [text, setText] = useState<string>('');
  const isSending: boolean = usePlanWorkStore((store) => store.isSending);
  const answer: (question: AgentQuestion, answer: string) => Promise<void> = usePlanWorkStore(
    (store) => store.answer,
  );
  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    void answer(question, text);
  };
  return (
    <li className="flex flex-col gap-1.5 rounded-md border border-warning/50 bg-warning-bg p-2">
      <p className="text-xs text-foreground">
        <span className="font-medium">{question.agent}:</span> {question.text}
      </p>
      <Choices question={question} isSending={isSending} />
      <form onSubmit={submit} className="flex gap-1">
        <Input
          aria-label={`Your answer to: ${question.text}`}
          placeholder="Your answer"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
          }}
          className="h-7 text-xs"
        />
        <Button type="submit" size="xs" disabled={isSending || text.trim() === ''}>
          Answer
        </Button>
      </form>
    </li>
  );
}

function Choices({
  question,
  isSending,
}: {
  question: AgentQuestion;
  isSending: boolean;
}): ReactElement | null {
  const answer: (question: AgentQuestion, answer: string) => Promise<void> = usePlanWorkStore(
    (store) => store.answer,
  );
  if (question.choices.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-wrap gap-1">
      {question.choices.map((choice: string) => (
        <Button
          key={choice}
          variant="outline"
          size="xs"
          disabled={isSending}
          onClick={() => void answer(question, choice)}
        >
          {choice}
        </Button>
      ))}
    </div>
  );
}

function Questions({ questions }: { questions: readonly AgentQuestion[] }): ReactElement | null {
  if (questions.length === 0) {
    return null;
  }
  return (
    <Section title={`Questions (${String(questions.length)})`}>
      <ul className="flex flex-col gap-2">
        {questions.map((question: AgentQuestion) => (
          <QuestionForm key={question.id} question={question} />
        ))}
      </ul>
    </Section>
  );
}

function DecisionRow({ slug, option }: { slug: string; option: OptionItem }): ReactElement {
  const isSending: boolean = usePlanWorkStore((store) => store.isSending);
  const recordDecision: (slug: string, optionId: string) => Promise<void> = usePlanWorkStore(
    (store) => store.recordDecision,
  );
  return (
    <li className="flex items-center gap-2 text-xs">
      <span className="min-w-0 flex-1 truncate text-foreground">{option.title}</span>
      {option.decision === null ? (
        <Button
          variant="outline"
          size="xs"
          disabled={isSending}
          aria-label={`Write an ADR for ${option.title}`}
          onClick={() => void recordDecision(slug, option.id)}
        >
          Write ADR
        </Button>
      ) : (
        <span className="shrink-0 font-mono text-2xs text-primary">{option.decision}</span>
      )}
    </li>
  );
}

function Decisions({ slug, plan }: { slug: string; plan: Plan }): ReactElement | null {
  const chosen: OptionItem[] = plan.items.filter(
    (item: PlanItem): item is OptionItem => item.kind === 'option' && item.status === 'chosen',
  );
  if (chosen.length === 0) {
    return null;
  }
  return (
    <Section title="Decisions">
      <ul className="flex flex-col gap-1.5">
        {chosen.map((option: OptionItem) => (
          <DecisionRow key={option.id} slug={slug} option={option} />
        ))}
      </ul>
    </Section>
  );
}

function MessageForm({ slug }: { slug: string }): ReactElement {
  const [text, setText] = useState<string>('');
  const isSending: boolean = usePlanWorkStore((store) => store.isSending);
  const sendMessage: (slug: string, text: string) => Promise<boolean> = usePlanWorkStore(
    (store) => store.sendMessage,
  );
  const submit = async (event: SyntheticEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (await sendMessage(slug, text)) {
      setText('');
    }
  };
  return (
    <Section title="Message Claude">
      <form onSubmit={(event) => void submit(event)} className="flex gap-1">
        <Input
          aria-label="Message to Claude Code"
          placeholder="Ask Claude about this plan"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
          }}
          className="h-7 text-xs"
        />
        <Button type="submit" size="xs" disabled={isSending || text.trim() === ''}>
          Send
        </Button>
      </form>
    </Section>
  );
}

function Activity({ lines }: { lines: readonly PlanActivity[] }): ReactElement {
  return (
    <Section title="Activity">
      {lines.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Nothing yet. Agents report their steps here.
        </p>
      ) : (
        <ol aria-live="polite" className="flex flex-col gap-1 text-xs">
          {lines.slice(-SHOWN_ACTIVITY).map((line: PlanActivity) => (
            <li key={line.id} data-kind={line.kind} className="text-muted-foreground">
              <span className="font-medium text-foreground">{line.actor}</span> {line.text}
            </li>
          ))}
        </ol>
      )}
    </Section>
  );
}

interface AgentPanelProps {
  slug: string;
  plan: Plan;
  proposal: Proposal | undefined;
}

/** The agent panel for the open plan. */
export function AgentPanel({ slug, plan, proposal }: AgentPanelProps): ReactElement {
  const questions: readonly AgentQuestion[] = usePlanWorkStore((store) => store.questions);
  const activity: readonly PlanActivity[] = usePlanWorkStore((store) => store.activity);
  return (
    <aside
      aria-label="Agent panel"
      className="flex w-72 shrink-0 flex-col overflow-y-auto border-l border-border-subtle bg-panel"
    >
      {proposal === undefined ? null : <ProposalSummary proposal={proposal} />}
      <Questions questions={forPlan(questions, slug)} />
      <Decisions slug={slug} plan={plan} />
      <MessageForm slug={slug} />
      <Activity lines={forPlan(activity, slug)} />
    </aside>
  );
}
