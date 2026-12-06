import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

import { nautinkDir, newToken, writePrivateFile } from '../server-file.ts';

import type { PlanEvent, TrustRequest, TrustState } from '@nautink/contracts/plan-events';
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

interface Waiting {
  proposal: Proposal;
  settled: Promise<Proposal>;
  settle: (proposal: Proposal) => void;
}

/** A proposal with a promise that resolves once the user decides it. */
function waitingFor(proposal: Proposal): Waiting {
  const resolvers: ((settled: Proposal) => void)[] = [];
  const settled: Promise<Proposal> = new Promise<Proposal>((resolve) => {
    resolvers.push(resolve);
  });
  return {
    proposal,
    settled,
    settle: (decided: Proposal): void => {
      resolvers.forEach((resolve: (value: Proposal) => void) => {
        resolve(decided);
      });
    },
  };
}

/** Proposals by id. A proposal stays until the user decides; the agent may wait for that. */
export class ProposalStore {
  private readonly proposals: Map<string, Waiting> = new Map<string, Waiting>();
  private readonly events: PlanEvents;

  constructor(events: PlanEvents) {
    this.events = events;
  }

  create(slug: string, request: ProposeRequest, operations: ProposalOperation[]): Proposal {
    const proposal: Proposal = {
      id: randomUUID(),
      slug,
      agent: request.agent,
      summary: request.summary,
      operations,
      status: 'pending',
      acceptedIds: [],
      createdAt: Date.now(),
    };
    this.proposals.set(proposal.id, waitingFor(proposal));
    this.events.emit({ type: 'proposal', proposal });
    return proposal;
  }

  get(slug: string, id: string): Proposal | null {
    const found: Proposal | undefined = this.proposals.get(id)?.proposal;
    return found?.slug === slug ? found : null;
  }

  /** The plan's proposals still waiting for the user, oldest first. */
  pending(slug: string): Proposal[] {
    return [...this.proposals.values()]
      .map((waiting: Waiting) => waiting.proposal)
      .filter((proposal: Proposal) => proposal.slug === slug && proposal.status === 'pending');
  }

  /** The proposal once decided, or as it is after `waitMs`. */
  async wait(id: string, waitMs: number): Promise<Proposal> {
    const waiting: Waiting | undefined = this.proposals.get(id);
    if (waiting === undefined) {
      throw new Error(`No proposal ${id}.`);
    }
    let timer: NodeJS.Timeout | undefined;
    const timeout: Promise<Proposal> = new Promise<Proposal>((resolve) => {
      timer = setTimeout(() => {
        resolve(waiting.proposal);
      }, waitMs);
    });
    const proposal: Proposal = await Promise.race([waiting.settled, timeout]);
    clearTimeout(timer);
    return proposal;
  }

  settle(id: string, status: ProposalStatus, acceptedIds: string[]): Proposal {
    const waiting: Waiting | undefined = this.proposals.get(id);
    if (waiting === undefined) {
      throw new Error(`No proposal ${id}.`);
    }
    waiting.proposal = { ...waiting.proposal, status, acceptedIds };
    waiting.settle(waiting.proposal);
    this.events.emit({ type: 'proposal-decided', proposal: waiting.proposal });
    return waiting.proposal;
  }
}

/** Everything the plan routes share. */
export class PlanHub {
  readonly token: string;
  readonly events: PlanEvents = new PlanEvents();
  readonly trust: RepoTrust;
  readonly proposals: ProposalStore = new ProposalStore(this.events);

  constructor(homeDir: string, token: string = newToken()) {
    this.token = token;
    this.trust = new RepoTrust(homeDir, this.events);
  }
}
