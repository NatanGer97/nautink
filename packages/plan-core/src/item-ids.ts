import { ITEM_ID_PATTERN } from '@nautink/contracts/plan';

import { planError, planWarning } from './parsed.ts';

import type { ParsedItem } from './parsed.ts';
import type { ItemLocation, PlanItem, PlanItemKind, PlanProblem } from '@nautink/contracts/plan';

// Item ids across a plan (ADR-005): each must be unique. An item with no id, or with one that is not
// valid, is new and gets the next free id of its kind. Two items with the same id are an error; the
// second gets a new id so the canvas can still show both, and the plan is not written until it is fixed.

/** The prefix Nautink gives a new item's id, per kind. */
export const ID_PREFIXES: Readonly<Record<PlanItemKind, string>> = {
  section: 's',
  note: 'n',
  question: 'q',
  option: 'o',
  diagram: 'd',
  task: 't',
};

/** The items with their ids, and what was wrong with the ids in the files. */
export interface ResolvedIds {
  items: PlanItem[];
  locations: Record<string, ItemLocation>;
  /** Ids given to items that had none (or a bad or repeated one) in the files. */
  newIds: string[];
  problems: PlanProblem[];
}

function where(location: ItemLocation): string {
  return `${location.file}:${String(location.line)}`;
}

/** The smallest `<prefix><n>` not in `used`. */
export function nextFreeId(prefix: string, used: ReadonlySet<string>): string {
  let counter: number = 1;
  while (used.has(`${prefix}${String(counter)}`)) {
    counter += 1;
  }
  return `${prefix}${String(counter)}`;
}

/** Gives every parsed item its id, in file order. */
class IdResolver {
  readonly result: ResolvedIds = { items: [], locations: {}, newIds: [], problems: [] };
  private readonly used: Set<string>;

  constructor(parsed: readonly ParsedItem[]) {
    this.used = new Set<string>(
      parsed.flatMap((entry: ParsedItem) =>
        entry.id !== null && ITEM_ID_PATTERN.test(entry.id) ? [entry.id] : [],
      ),
    );
  }

  add(entry: ParsedItem): void {
    const id: string = this.idFor(entry);
    this.result.items.push({ ...entry.item, id });
    this.result.locations[id] = entry.location;
  }

  private idFor(entry: ParsedItem): string {
    const { id } = entry;
    if (id === null) {
      return this.newId(entry, 'New item');
    }
    if (!ITEM_ID_PATTERN.test(id)) {
      return this.newId(entry, `"${id}" is not a valid item id, so this is a new item`);
    }
    const first: ItemLocation | undefined = this.result.locations[id];
    if (first === undefined) {
      return id;
    }
    const message: string = `The id ${id} is used twice: ${where(first)} and ${where(entry.location)}. Give one of them another id; Nautink will not write this plan until then.`;
    this.result.problems.push(planError(entry.location, message));
    return this.newId(entry, null);
  }

  /** A fresh id; `reason` says why in a warning, or `null` when an error already does. */
  private newId(entry: ParsedItem, reason: string | null): string {
    const id: string = nextFreeId(ID_PREFIXES[entry.item.kind], this.used);
    this.used.add(id);
    this.result.newIds.push(id);
    if (reason !== null) {
      const message: string = `${reason}: it gets the id ${id} on the next write.`;
      this.result.problems.push(planWarning(entry.location, message));
    }
    return id;
  }
}

/** Checks the ids of every parsed item and fills in the missing ones. */
export function resolveIds(parsed: readonly ParsedItem[]): ResolvedIds {
  const resolver: IdResolver = new IdResolver(parsed);
  parsed.forEach((entry: ParsedItem) => {
    resolver.add(entry);
  });
  return resolver.result;
}
