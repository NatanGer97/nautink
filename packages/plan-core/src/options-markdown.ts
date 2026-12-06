import { splitIdComment } from './id-comment.ts';
import { headingText, listItemText, scanLines } from './lines.ts';
import { group, planWarning } from './parsed.ts';

import type { IdSplit } from './id-comment.ts';
import type { SourceLine } from './lines.ts';
import type { ParsedFile, ParsedItem } from './parsed.ts';
import type { OptionItem, OptionStatus, PlanProblem } from '@nautink/contracts/plan';

// `options.md` (ADR-005): a `#` heading per choice being made, a `##` heading per option, then a
// `Status:` line and `- Pro:` / `- Con:` list items.

export const OPTIONS_FILE: string = 'options.md';

const GROUP_LEVEL: number = 1;
const OPTION_LEVEL: number = 2;
const STATUSES: readonly OptionStatus[] = ['open', 'chosen', 'rejected'];
/** `Status: chosen, see ADR-012`: the status, then the decision that records it. */
const STATUS: RegExp = /^Status:\s*([A-Za-z-]+)(?:\s*,\s*see\s+(.+?))?\s*$/i;
const POINT: RegExp = /^(Pro|Con):\s*(.*)$/i;
/** The capture group that holds the value after the label. */
const VALUE_GROUP: number = 2;

function isStatus(value: string): value is OptionStatus {
  return (STATUSES as readonly string[]).includes(value);
}

/** Reads the file line by line, filling in the option the lines are under. */
class OptionsReader {
  readonly items: ParsedItem[] = [];
  readonly problems: PlanProblem[] = [];
  private group: string | null = null;
  private option: OptionItem | null = null;

  read(source: SourceLine): void {
    const group: string | null = headingText(source, GROUP_LEVEL);
    const title: string | null = headingText(source, OPTION_LEVEL);
    if (group !== null) {
      this.group = group;
      this.option = null;
    } else if (title !== null) {
      this.startOption(splitIdComment(title), source.line);
    } else if (source.fence === 'none') {
      this.readDetail(source);
    }
  }

  private startOption(split: IdSplit, line: number): void {
    const option: OptionItem = {
      kind: 'option',
      id: '',
      group: this.group,
      title: split.text,
      status: 'open',
      decision: null,
      pros: [],
      cons: [],
    };
    this.option = option;
    this.items.push({ item: option, id: split.id, location: { file: OPTIONS_FILE, line } });
  }

  private readDetail(source: SourceLine): void {
    const option: OptionItem | null = this.option;
    if (option === null) {
      return;
    }
    const status: RegExpExecArray | null = STATUS.exec(source.text.trim());
    if (status !== null) {
      option.status = this.checkedStatus(group(status, 1).toLowerCase(), option.title, source.line);
      option.decision = status[VALUE_GROUP] ?? null;
      return;
    }
    const point: RegExpExecArray | null = POINT.exec(listItemText(source) ?? '');
    if (point !== null) {
      const list: string[] = group(point, 1).toLowerCase() === 'pro' ? option.pros : option.cons;
      list.push(group(point, VALUE_GROUP).trim());
    }
  }

  /** The status as written, or `open` with a warning when it is not one. */
  private checkedStatus(status: string, title: string, line: number): OptionStatus {
    if (isStatus(status)) {
      return status;
    }
    const message: string = `"${status}" is not an option status, so "${title}" stays open. Use open, chosen or rejected.`;
    this.problems.push(planWarning({ file: OPTIONS_FILE, line }, message));
    return 'open';
  }
}

/** Reads `options.md`. */
export function readOptions(text: string): ParsedFile {
  const reader: OptionsReader = new OptionsReader();
  scanLines(text).forEach((source: SourceLine) => {
    reader.read(source);
  });
  return { items: reader.items, problems: reader.problems };
}
