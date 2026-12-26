// Entries an agent waits on until the user acts (ADR-006): proposals and questions. An entry stays
// until the user settles it; the agent may wait for that, or come back later.

/** What the store needs of an entry. */
export interface PendingEntry {
  id: string;
  slug: string;
  status: string;
}

interface Waiting<Entry> {
  entry: Entry;
  settled: Promise<Entry>;
  settle: (entry: Entry) => void;
}

/** An entry with a promise that resolves once the user settles it. */
function waitingFor<Entry>(entry: Entry): Waiting<Entry> {
  const resolvers: ((settled: Entry) => void)[] = [];
  const settled: Promise<Entry> = new Promise<Entry>((resolve) => {
    resolvers.push(resolve);
  });
  return {
    entry,
    settled,
    settle: (done: Entry): void => {
      resolvers.forEach((resolve: (value: Entry) => void) => {
        resolve(done);
      });
    },
  };
}

/** Entries by id. */
export class PendingStore<Entry extends PendingEntry> {
  private readonly entries: Map<string, Waiting<Entry>> = new Map<string, Waiting<Entry>>();
  private readonly noun: string;

  /** `noun` names an entry in errors: `proposal`, `question`. */
  constructor(noun: string) {
    this.noun = noun;
  }

  add(entry: Entry): Entry {
    this.entries.set(entry.id, waitingFor(entry));
    return entry;
  }

  get(slug: string, id: string): Entry | null {
    const found: Entry | undefined = this.entries.get(id)?.entry;
    return found?.slug === slug ? found : null;
  }

  /** The plan's entries still waiting for the user, oldest first. */
  pending(slug: string): Entry[] {
    return [...this.entries.values()]
      .map((waiting: Waiting<Entry>) => waiting.entry)
      .filter((entry: Entry) => entry.slug === slug && entry.status === 'pending');
  }

  /** The entry once settled, or as it is after `waitMs`. */
  async wait(id: string, waitMs: number): Promise<Entry> {
    const waiting: Waiting<Entry> = this.require(id);
    let timer: NodeJS.Timeout | undefined;
    const timeout: Promise<Entry> = new Promise<Entry>((resolve) => {
      timer = setTimeout(() => {
        resolve(waiting.entry);
      }, waitMs);
    });
    const entry: Entry = await Promise.race([waiting.settled, timeout]);
    clearTimeout(timer);
    return entry;
  }

  /** Updates the entry and wakes everyone waiting on it. */
  settle(id: string, update: Partial<Entry>): Entry {
    const waiting: Waiting<Entry> = this.require(id);
    waiting.entry = { ...waiting.entry, ...update };
    waiting.settle(waiting.entry);
    return waiting.entry;
  }

  private require(id: string): Waiting<Entry> {
    const waiting: Waiting<Entry> | undefined = this.entries.get(id);
    if (waiting === undefined) {
      throw new Error(`No ${this.noun} ${id}.`);
    }
    return waiting;
  }
}
