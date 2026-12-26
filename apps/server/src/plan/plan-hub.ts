import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

import { PendingStore } from './pending-store.ts';
import { nautinkDir, newToken, writePrivateFile } from '../server-file.ts';

import type {
  AgentQuestion,
  AskQuestionRequest,
  PlanActivity,
} from '@nautink/contracts/plan-agent';
import type { AgentMessage } from '@nautink/contracts/plan-channel';
import type { PlanEvent, TrustRequest, TrustState } from '@nautink/contracts/plan-events';
import type { HandoffAsk, HandoffResult } from '@nautink/contracts/plan-handoff';
import type {
  Proposal,
  ProposalOperation,
  ProposalStatus,
  ProposeRequest,
} from '@nautink/contracts/plan-proposal';

// The server's plan state that is not in the files (ADR-006): the token, the repos agents may plan
// in, the proposals waiting for the user, and the browser tabs listening for plan events.

type PlanListener = (event: PlanEvent) => void;

/** The browser tabs listening on `GET /api/plans/events`. */
export class PlanEvents {
  private readonly listeners: Set<PlanListener> = new Set<PlanListener>();

  get viewers(): number {
    return this.listeners.size;
  }

  subscribe(listener: PlanListener): () => void {
    this.listeners.add(listener);
    return (): void => {
      this.listeners.delete(listener);
    };
  }

  emit(event: PlanEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}

const JSON_INDENT: number = 2;

const trustFileSchema: z.ZodType<{ repos: string[] }> = z.object({ repos: z.array(z.string()) });

/** The repos the user allowed agents to plan in, kept in `~/.nautink/trusted-repos.json`. */
export class RepoTrust {
  private readonly file: string;
  private readonly trusted: Set<string>;
  private readonly pending: Map<string, TrustRequest> = new Map<string, TrustRequest>();
  private readonly events: PlanEvents;

  constructor(homeDir: string, events: PlanEvents) {
    this.file = path.join(nautinkDir(homeDir), 'trusted-repos.json');
    this.trusted = new Set<string>(readTrusted(this.file));
    this.events = events;
  }

  isTrusted(repo: string): boolean {
    return this.trusted.has(repo);
  }

  state(): TrustState {
    return { trusted: [...this.trusted].sort(), pending: [...this.pending.values()] };
  }

  /** Asks the user once per repo; later calls while it waits change nothing. */
  request(repo: string, agent: string): void {
    if (this.pending.has(repo)) {
      return;
    }
    const request: TrustRequest = { repo, agent, requestedAt: Date.now() };
    this.pending.set(repo, request);
    this.events.emit({ type: 'trust-request', request });
  }

  decide(repo: string, isAllowed: boolean): void {
    this.pending.delete(repo);
    if (isAllowed) {
      this.trusted.add(repo);
    } else {
      this.trusted.delete(repo);
    }
    const body: string = JSON.stringify({ repos: [...this.trusted].sort() }, null, JSON_INDENT);
    writePrivateFile(this.file, `${body}\n`);
    this.events.emit({ type: 'trust-decided', repo, isAllowed });
  }
}

function readTrusted(file: string): string[] {
  try {
    return trustFileSchema.parse(JSON.parse(readFileSync(file, 'utf8'))).repos;
  } catch {
    return [];
  }
}

/** Proposals: an agent proposes, the user decides, the agent may wait for that. */
export class ProposalStore extends PendingStore<Proposal> {
  private readonly events: PlanEvents;

  constructor(events: PlanEvents) {
    super('proposal');
    this.events = events;
  }

  create(slug: string, request: ProposeRequest, operations: ProposalOperation[]): Proposal {
    const proposal: Proposal = this.add({
      id: randomUUID(),
      slug,
      agent: request.agent,
      summary: request.summary,
      operations,
      status: 'pending',
      acceptedIds: [],
      createdAt: Date.now(),
    });
    this.events.emit({ type: 'proposal', proposal });
    return proposal;
  }

  decide(id: string, status: ProposalStatus, acceptedIds: string[]): Proposal {
    const proposal: Proposal = this.settle(id, { status, acceptedIds });
    this.events.emit({ type: 'proposal-decided', proposal });
    return proposal;
  }
}

/** Questions an agent asks; the user answers in the app. */
export class QuestionStore extends PendingStore<AgentQuestion> {
  private readonly events: PlanEvents;

  constructor(events: PlanEvents) {
    super('question');
    this.events = events;
  }

  ask(slug: string, request: AskQuestionRequest): AgentQuestion {
    const question: AgentQuestion = this.add({
      id: randomUUID(),
      slug,
      agent: request.agent,
      text: request.text,
      choices: request.choices,
      status: 'pending',
      answer: null,
      itemId: null,
      createdAt: Date.now(),
    });
    this.events.emit({ type: 'question', question });
    return question;
  }

  answer(id: string, answer: string, itemId: string): AgentQuestion {
    const question: AgentQuestion = this.settle(id, { status: 'answered', answer, itemId });
    this.events.emit({ type: 'question-answered', question });
    return question;
  }
}

/** An agent's asks that the user hands a plan off; each settles when the user does. */
export class HandoffAskStore extends PendingStore<HandoffAsk> {
  private readonly events: PlanEvents;

  constructor(events: PlanEvents) {
    super('handoff request');
    this.events = events;
  }

  ask(slug: string, agent: string): HandoffAsk {
    const ask: HandoffAsk = this.add({ id: randomUUID(), slug, status: 'pending', result: null });
    this.events.emit({ type: 'handoff-requested', slug, agent });
    return ask;
  }

  /** Settles every ask for the plan with the handoff's result. */
  handedOff(slug: string, result: HandoffResult): void {
    this.pending(slug).forEach((ask: HandoffAsk) => {
      this.settle(ask.id, { status: 'done', result });
    });
  }
}

/** The most lines kept per plan in the agent panel. */
const MAX_ACTIVITY: number = 200;

/** What happened in each plan, for the agent panel. Kept in memory; a restart clears it. */
export class ActivityLog {
  private readonly lines: Map<string, PlanActivity[]> = new Map<string, PlanActivity[]>();
  private readonly events: PlanEvents;

  constructor(events: PlanEvents) {
    this.events = events;
  }

  add(slug: string, entry: Pick<PlanActivity, 'actor' | 'kind' | 'text'>): PlanActivity {
    const activity: PlanActivity = { id: randomUUID(), slug, ...entry, at: Date.now() };
    const lines: PlanActivity[] = [...this.list(slug), activity].slice(-MAX_ACTIVITY);
    this.lines.set(slug, lines);
    this.events.emit({ type: 'activity', activity });
    return activity;
  }

  list(slug: string): PlanActivity[] {
    return this.lines.get(slug) ?? [];
  }
}

type InboxListener = (message: AgentMessage) => void;

/** The agent sessions (`nautink mcp`) listening for the user's messages, by repo. */
export class AgentInbox {
  private readonly listeners: Map<string, Set<InboxListener>> = new Map<
    string,
    Set<InboxListener>
  >();

  listen(repo: string, listener: InboxListener): () => void {
    const set: Set<InboxListener> = this.listeners.get(repo) ?? new Set<InboxListener>();
    set.add(listener);
    this.listeners.set(repo, set);
    return (): void => {
      set.delete(listener);
      if (set.size === 0) {
        this.listeners.delete(repo);
      }
    };
  }

  /** Gives the message to every session listening in `repo`; returns how many got it. */
  send(repo: string, message: AgentMessage): number {
    const set: Set<InboxListener> = this.listeners.get(repo) ?? new Set<InboxListener>();
    set.forEach((listener: InboxListener) => {
      listener(message);
    });
    return set.size;
  }
}

/** Everything the plan routes share. */
export class PlanHub {
  readonly token: string;
  readonly events: PlanEvents = new PlanEvents();
  readonly trust: RepoTrust;
  readonly proposals: ProposalStore = new ProposalStore(this.events);
  readonly questions: QuestionStore = new QuestionStore(this.events);
  readonly activity: ActivityLog = new ActivityLog(this.events);
  readonly handoffs: HandoffAskStore = new HandoffAskStore(this.events);
  readonly inbox: AgentInbox = new AgentInbox();

  constructor(homeDir: string, token: string = newToken()) {
    this.token = token;
    this.trust = new RepoTrust(homeDir, this.events);
  }
}
