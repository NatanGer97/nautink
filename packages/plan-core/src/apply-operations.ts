import { planItemSchema } from '@nautink/contracts/plan';
import { PLAN_LIMITS } from '@nautink/contracts/plan-proposal';

import { checkItemText } from './item-checks.ts';
import { ID_PREFIXES, nextFreeId } from './item-ids.ts';
import { mermaidTitle } from './mermaid-title.ts';
import { PLAN_FILE } from './plan-markdown.ts';

import type { Plan, PlanItem } from '@nautink/contracts/plan';
import type {
  AddOperation,
  ChangeOperation,
  ItemDraft,
  PlanOperation,
  ProposalOperation,
} from '@nautink/contracts/plan-proposal';
import type { z } from 'zod';

// Applies a proposal's operations to a plan (PRD-plan-canvas §7.3) as a pure function. Every
// operation is checked; the first one that cannot apply throws a `PlanOperationError` naming it.

/** Thrown for an operation that cannot apply. The message names the operation by its number. */
export class PlanOperationError extends Error {
  override name: string = 'PlanOperationError';
}

/** The plan after the operations, and the operations as checked, ready to keep in a proposal. */
export interface AppliedOperations {
  plan: Plan;
  operations: ProposalOperation[];
}

/** The fields an operation may never set. */
const FIXED_FIELDS: readonly string[] = ['kind', 'id', 'file'];

function fail(index: number, message: string): never {
  throw new PlanOperationError(`Operation ${String(index + 1)}: ${message}`);
}

function parsedItem(index: number, raw: unknown): PlanItem {
  const parsed: z.ZodSafeParseResult<PlanItem> = planItemSchema.safeParse(raw);
  if (!parsed.success) {
    const issue: z.core.$ZodIssue | undefined = parsed.error.issues[0];
    const field: string = issue?.path.join('.') ?? '';
    fail(index, `${field === '' ? 'the item' : `"${field}"`}: ${issue?.message ?? 'invalid'}`);
  }
  return parsed.data;
}

/**
 * A diagram's title is not stored apart from its code: it is the code's front matter title, or the
 * file name, as reading the files gives it back.
 */
function withDiagramTitle(item: PlanItem): PlanItem {
  if (item.kind !== 'diagram') {
    return item;
  }
  const fallback: string = item.file === PLAN_FILE ? 'Diagram' : item.file.replace(/\.mmd$/, '');
  return { ...item, title: mermaidTitle(item.code) ?? fallback };
}

function checkedItem(index: number, raw: unknown): PlanItem {
  const item: PlanItem = withDiagramTitle(parsedItem(index, raw));
  const problem: string | null = checkItemText(item);
  if (problem !== null) {
    fail(index, problem);
  }
  return item;
}

function slugOf(title: string): string {
  const slug: string = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug === '' ? 'diagram' : slug.slice(0, MAX_FILE_STEM);
}

const MAX_FILE_STEM: number = 60;
/** The second diagram with the same title is `<title>-2.mmd`. */
const FIRST_COPY: number = 2;

/** A new `.mmd` file name from the diagram's title, unique in the plan. */
function diagramFile(title: string, items: readonly PlanItem[]): string {
  const used: Set<string> = new Set<string>(
    items.flatMap((item: PlanItem) => (item.kind === 'diagram' ? [item.file] : [])),
  );
  const stem: string = slugOf(title);
  let name: string = `${stem}.mmd`;
  for (let counter: number = FIRST_COPY; used.has(name); counter += 1) {
    name = `${stem}-${String(counter)}.mmd`;
  }
  return name;
}

/** Applies operations one at a time, keeping the plan's items so far. */
class OperationRun {
  items: PlanItem[];
  readonly operations: ProposalOperation[] = [];

  constructor(plan: Plan) {
    this.items = [...plan.items];
  }

  apply(operation: PlanOperation, index: number): void {
    if (operation.op === 'add') {
      this.add(operation, index);
    } else if (operation.op === 'change') {
      this.change(operation, index);
    } else {
      this.find(operation.id, index);
      this.items = this.items.filter((item: PlanItem) => item.id !== operation.id);
      this.operations.push(operation);
    }
  }

  private add(operation: AddOperation, index: number): void {
    const draft: ItemDraft = operation.item;
    const id: string = this.newId(draft, index);
    const title: string = typeof draft.title === 'string' ? draft.title : 'Diagram';
    const file: Record<string, string> =
      draft.kind === 'diagram' ? { file: diagramFile(title, this.items) } : {};
    const item: PlanItem = checkedItem(index, { title, ...draft, id, ...file });
    this.items.push(item);
    if (this.items.length > PLAN_LIMITS.items) {
      fail(index, `a plan holds at most ${String(PLAN_LIMITS.items)} items.`);
    }
    this.operations.push({ op: 'add', item });
  }

  private newId(draft: ItemDraft, index: number): string {
    const used: Set<string> = new Set<string>(this.items.map((item: PlanItem) => item.id));
    if (draft.id === undefined) {
      return nextFreeId(ID_PREFIXES[draft.kind], used);
    }
    if (used.has(draft.id)) {
      fail(index, `the id ${draft.id} is already used.`);
    }
    return draft.id;
  }

  private change(operation: ChangeOperation, index: number): void {
    const before: PlanItem = this.find(operation.id, index);
    const fixed: string | undefined = FIXED_FIELDS.find((field: string) => field in operation.set);
    if (fixed !== undefined) {
      fail(index, `"${fixed}" cannot be changed.`);
    }
    const item: PlanItem = checkedItem(index, { ...before, ...operation.set });
    this.items = this.items.map((entry: PlanItem) => (entry === before ? item : entry));
    this.operations.push({ op: 'change', item });
  }

  private find(id: string, index: number): PlanItem {
    const found: PlanItem | undefined = this.items.find((item: PlanItem) => item.id === id);
    if (found === undefined) {
      fail(index, `there is no item ${id}.`);
    }
    return found;
  }
}

/** Applies `operations` in order. Throws `PlanOperationError` for the first that cannot apply. */
export function applyOperations(
  plan: Plan,
  operations: readonly PlanOperation[],
): AppliedOperations {
  if (operations.length > PLAN_LIMITS.operations) {
    throw new PlanOperationError(
      `A proposal holds at most ${String(PLAN_LIMITS.operations)} operations.`,
    );
  }
  const run: OperationRun = new OperationRun(plan);
  operations.forEach((operation: PlanOperation, index: number) => {
    run.apply(operation, index);
  });
  return { plan: { ...plan, items: run.items }, operations: run.operations };
}

/**
 * Applies checked operations, as kept in a proposal, to the plan as it is now. An added item whose id
 * was taken since gets a new one; a change or removal of an item that is gone is skipped. Returns the
 * plan and the ids the operations ended up touching.
 */
export function applyProposalOperations(
  plan: Plan,
  operations: readonly ProposalOperation[],
): { plan: Plan; touchedIds: string[] } {
  const items: PlanItem[] = [...plan.items];
  const touchedIds: string[] = operations.flatMap((operation: ProposalOperation) =>
    applyOne(items, operation),
  );
  return { plan: { ...plan, items }, touchedIds };
}

function applyOne(items: PlanItem[], operation: ProposalOperation): string[] {
  if (operation.op === 'add') {
    const used: Set<string> = new Set<string>(items.map((item: PlanItem) => item.id));
    const id: string = used.has(operation.item.id)
      ? nextFreeId(ID_PREFIXES[operation.item.kind], used)
      : operation.item.id;
    items.push({ ...operation.item, id });
    return [id];
  }
  const id: string = operation.op === 'remove' ? operation.id : operation.item.id;
  const at: number = items.findIndex((item: PlanItem) => item.id === id);
  if (at === -1) {
    return [];
  }
  items.splice(at, 1, ...(operation.op === 'change' ? [operation.item] : []));
  return [id];
}
