import { splitIdComment } from './id-comment.ts';
import { headingText, listItemText, scanLines } from './lines.ts';
import { group, planWarning, splitList, unquoteCode } from './parsed.ts';

import type { IdSplit } from './id-comment.ts';
import type { SourceLine } from './lines.ts';
import type { ParsedFile, ParsedItem } from './parsed.ts';
import type { PlanProblem, TaskItem } from '@nautink/contracts/plan';

// `tasks.md` (ADR-005): a `## T2 · Title` heading per task, then `- Depends on:`, `- Assignee:`,
// `- Touches:` and `- Acceptance:` list items. Dependencies are checked in `task-graph.ts`.

export const TASKS_FILE: string = 'tasks.md';

const TASK_LEVEL: number = 2;
const KEYED_TITLE: RegExp = /^(T\d+)\s*·\s*(.+)$/;
const FIELD: RegExp = /^(Depends on|Assignee|Touches|Acceptance):\s*(.*)$/i;
/** The capture group that holds the value after the label. */
const VALUE_GROUP: number = 2;

function dependencies(value: string): string[] {
  return value.trim().toLowerCase() === 'none' ? [] : splitList(value);
}

/** What one `- Field: value` line sets on a task. */
function fieldPatch(field: string, value: string): Partial<TaskItem> {
  switch (field.toLowerCase()) {
    case 'depends on':
      return { dependsOn: dependencies(value) };
    case 'assignee':
      return { assignee: value.trim() === '' ? null : value.trim() };
    case 'touches':
      return { touches: splitList(value) };
    default:
      return { acceptance: unquoteCode(value) };
  }
}

/** Reads the file line by line, filling in the task the lines are under. */
class TasksReader {
  readonly items: ParsedItem[] = [];
  readonly problems: PlanProblem[] = [];
  private task: TaskItem | null = null;

  read(source: SourceLine): void {
    const heading: string | null = headingText(source, TASK_LEVEL);
    if (heading !== null) {
      this.startTask(splitIdComment(heading), source.line);
      return;
    }
    const field: RegExpExecArray | null = FIELD.exec(listItemText(source) ?? '');
    const task: TaskItem | null = this.task;
    if (field !== null && task !== null) {
      Object.assign(task, fieldPatch(group(field, 1), group(field, VALUE_GROUP)));
    }
  }

  private startTask(split: IdSplit, line: number): void {
    const keyed: RegExpExecArray | null = KEYED_TITLE.exec(split.text);
    if (keyed === null) {
      const message: string = `"${split.text}" has no task key. Start the heading with one, as in "T1 · ${split.text}".`;
      this.problems.push(planWarning({ file: TASKS_FILE, line }, message));
    }
    const task: TaskItem = {
      kind: 'task',
      id: '',
      key: keyed?.[1] ?? '',
      title: keyed?.[2]?.trim() ?? split.text,
      dependsOn: [],
      assignee: null,
      touches: [],
      acceptance: '',
    };
    this.task = task;
    this.items.push({ item: task, id: split.id, location: { file: TASKS_FILE, line } });
  }
}

/** Reads `tasks.md`. */
export function readTasks(text: string): ParsedFile {
  const reader: TasksReader = new TasksReader();
  scanLines(text).forEach((source: SourceLine) => {
    reader.read(source);
  });
  return { items: reader.items, problems: reader.problems };
}
