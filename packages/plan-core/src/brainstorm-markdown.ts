import { splitIdComment } from './id-comment.ts';
import { headingText, listItemText, scanLines } from './lines.ts';
import { group, planWarning, splitList, unquoteCode } from './parsed.ts';

import type { IdSplit } from './id-comment.ts';
import type { SourceLine } from './lines.ts';
import type { ParsedFile, ParsedItem } from './parsed.ts';
import type { NoteItem, NoteTag, PlanProblem, QuestionItem } from '@nautink/contracts/plan';

// `brainstorm.md` (ADR-005): one `##` heading per tag, one list item per note. Under `## Questions`,
// each item is a question: `- [ ] text Choices: a, b` is open, `- [x] text Answer: …` is answered.

export const BRAINSTORM_FILE: string = 'brainstorm.md';

const SECTION_LEVEL: number = 2;

type Group = NoteTag | 'questions';

const GROUPS: Readonly<Record<string, Group>> = {
  goals: 'goal',
  constraints: 'constraint',
  risks: 'risk',
  findings: 'finding',
  ideas: 'idea',
  questions: 'questions',
};

const SOURCE: RegExp = /\s+Source:\s*(.+)$/;
const CHECKBOX: RegExp = /^\[([ xX])\]\s+(.*)$/;
const ANSWER: RegExp = /\s+Answer:\s*(.*)$/;
const CHOICES: RegExp = /\s+Choices:\s*(.+)$/;

/** Splits `text Label: value` into the text and the value, or `null` when the label is missing. */
function cutLabel(text: string, label: RegExp): [string, string | null] {
  const match: RegExpExecArray | null = label.exec(text);
  return match === null ? [text, null] : [text.slice(0, match.index).trim(), group(match, 1)];
}

function note(text: string, tag: NoteTag): NoteItem {
  const [body, source] = cutLabel(text, SOURCE);
  return {
    kind: 'note',
    id: '',
    tag,
    text: body,
    source: source === null ? null : unquoteCode(source),
  };
}

function question(text: string): QuestionItem {
  const checkbox: RegExpExecArray | null = CHECKBOX.exec(text);
  const isAnswered: boolean = (checkbox?.[1] ?? ' ') !== ' ';
  const [rest, answer] = cutLabel(checkbox?.[2] ?? text, ANSWER);
  const [body, choices] = cutLabel(rest, CHOICES);
  return {
    kind: 'question',
    id: '',
    text: body,
    choices: choices === null ? [] : splitList(choices),
    answer: isAnswered ? (answer ?? '') : null,
  };
}

/** Reads the file line by line, keeping the heading the lines are under. */
class BrainstormReader {
  readonly items: ParsedItem[] = [];
  readonly problems: PlanProblem[] = [];
  private group: Group | null = null;

  read(source: SourceLine): void {
    const heading: string | null = headingText(source, SECTION_LEVEL);
    if (heading !== null) {
      this.startGroup(heading, source.line);
      return;
    }
    const entry: string | null = listItemText(source);
    if (entry !== null && this.group !== null) {
      this.addItem(splitIdComment(entry), source.line, this.group);
    }
  }

  private startGroup(heading: string, line: number): void {
    this.group = GROUPS[heading.toLowerCase()] ?? null;
    if (this.group === null) {
      const message: string = `"## ${heading}" is not a brainstorm heading, so its items are not read. Use Goals, Constraints, Risks, Findings, Ideas or Questions.`;
      this.problems.push(planWarning({ file: BRAINSTORM_FILE, line }, message));
    }
  }

  private addItem(split: IdSplit, line: number, group: Group): void {
    this.items.push({
      item: group === 'questions' ? question(split.text) : note(split.text, group),
      id: split.id,
      location: { file: BRAINSTORM_FILE, line },
    });
  }
}

/** Reads `brainstorm.md`. */
export function readBrainstorm(text: string): ParsedFile {
  const reader: BrainstormReader = new BrainstormReader();
  scanLines(text).forEach((source: SourceLine) => {
    reader.read(source);
  });
  return { items: reader.items, problems: reader.problems };
}
