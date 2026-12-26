import { planError, planWarning } from './parsed.ts';

import type { ParsedItem } from './parsed.ts';
import type { PlanProblem, TaskItem } from '@nautink/contracts/plan';

// Checks the tasks' `Depends on:` lines (ADR-005): keys must be unique and known, and the
// dependencies must not form a cycle.

interface KeyedTask {
  task: TaskItem;
  parsed: ParsedItem;
}

function keyedTasks(parsed: readonly ParsedItem[]): KeyedTask[] {
  return parsed.flatMap((entry: ParsedItem) =>
    entry.item.kind === 'task' && entry.item.key !== ''
      ? [{ task: entry.item, parsed: entry }]
      : [],
  );
}

function duplicateKeys(tasks: readonly KeyedTask[]): PlanProblem[] {
  const seen: Map<string, KeyedTask> = new Map<string, KeyedTask>();
  return tasks.flatMap((entry: KeyedTask) => {
    const first: KeyedTask | undefined = seen.get(entry.task.key);
    seen.set(entry.task.key, first ?? entry);
    if (first === undefined) {
      return [];
    }
    const message: string = `Task key ${entry.task.key} is used twice (also on line ${String(first.parsed.location.line)}).`;
    return [planError(entry.parsed.location, message)];
  });
}

function unknownDependencies(tasks: readonly KeyedTask[]): PlanProblem[] {
  const keys: Set<string> = new Set<string>(tasks.map((entry: KeyedTask) => entry.task.key));
  return tasks.flatMap((entry: KeyedTask) =>
    entry.task.dependsOn
      .filter((key: string) => !keys.has(key))
      .map((key: string) =>
        planWarning(
          entry.parsed.location,
          `${entry.task.key} depends on ${key}, which is not a task.`,
        ),
      ),
  );
}

/** Walks the dependencies depth first and returns the first cycle as a list of keys, or `null`. */
function findCycle(edges: ReadonlyMap<string, readonly string[]>): string[] | null {
  const done: Set<string> = new Set<string>();
  const visit = (key: string, path: readonly string[]): string[] | null => {
    if (path.includes(key)) {
      return [...path.slice(path.indexOf(key)), key];
    }
    if (done.has(key)) {
      return null;
    }
    done.add(key);
    for (const next of edges.get(key) ?? []) {
      const cycle: string[] | null = visit(next, [...path, key]);
      if (cycle !== null) {
        return cycle;
      }
    }
    return null;
  };
  return [...edges.keys()].reduce<string[] | null>((found, key) => found ?? visit(key, []), null);
}

function cycleProblem(tasks: readonly KeyedTask[]): PlanProblem[] {
  const edges: Map<string, readonly string[]> = new Map<string, readonly string[]>(
    tasks.map((entry: KeyedTask) => [entry.task.key, entry.task.dependsOn]),
  );
  const cycle: string[] | null = findCycle(edges);
  const start: KeyedTask | undefined = tasks.find(
    (entry: KeyedTask) => entry.task.key === cycle?.[0],
  );
  if (cycle === null || start === undefined) {
    return [];
  }
  return [
    planError(
      start.parsed.location,
      `The tasks depend on each other in a circle: ${cycle.join(' → ')}.`,
    ),
  ];
}

/** Problems with the tasks' keys and dependencies. */
export function checkTaskGraph(parsed: readonly ParsedItem[]): PlanProblem[] {
  const tasks: KeyedTask[] = keyedTasks(parsed);
  return [...duplicateKeys(tasks), ...unknownDependencies(tasks), ...cycleProblem(tasks)];
}
