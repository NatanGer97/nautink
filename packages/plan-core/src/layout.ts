import { LAYOUT_FORMAT, PLAN_PHASES, planLayoutFileSchema } from '@nautink/contracts/plan';

import { planWarning } from './parsed.ts';

import type {
  LayoutBox,
  LayoutFormat,
  PlanLayout,
  PlanPhase,
  PlanProblem,
} from '@nautink/contracts/plan';
import type { z } from 'zod';

// `.layout.json` (ADR-005): canvas positions only. Written with sorted keys and one entry per line,
// so moving one card is a one-line diff.

export const LAYOUT_FILE: string = '.layout.json';

/** A layout with nothing placed: every item gets auto layout. */
export function emptyLayout(): PlanLayout {
  return { frames: {}, items: {} };
}

/** The layout file read, or an empty layout and a warning when it cannot be read. */
export interface ReadLayout {
  layout: PlanLayout;
  problems: PlanProblem[];
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** Reads `.layout.json`, or an empty layout when the file is not there. */
export function readLayout(text: string | undefined): ReadLayout {
  if (text === undefined) {
    return { layout: emptyLayout(), problems: [] };
  }
  const parsed: z.ZodSafeParseResult<PlanLayout & { format: LayoutFormat }> =
    planLayoutFileSchema.safeParse(parseJson(text));
  if (!parsed.success) {
    const message: string = `The layout file is not a ${LAYOUT_FORMAT} file, so every item is placed by auto layout. Positions are saved again on the next write.`;
    return {
      layout: emptyLayout(),
      problems: [planWarning({ file: LAYOUT_FILE, line: 1 }, message)],
    };
  }
  return { layout: { frames: parsed.data.frames, items: parsed.data.items }, problems: [] };
}

function boxJson(box: LayoutBox): string {
  const parts: string[] = [`"x": ${String(box.x)}`, `"y": ${String(box.y)}`];
  if (box.w !== undefined) {
    parts.push(`"w": ${String(box.w)}`);
  }
  if (box.h !== undefined) {
    parts.push(`"h": ${String(box.h)}`);
  }
  return `{ ${parts.join(', ')} }`;
}

function mapJson(name: string, entries: readonly (readonly [string, LayoutBox])[]): string {
  if (entries.length === 0) {
    return `  "${name}": {}`;
  }
  const lines: string[] = [...entries]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, box]) => `    ${JSON.stringify(key)}: ${boxJson(box)}`);
  return `  "${name}": {\n${lines.join(',\n')}\n  }`;
}

function rounded(box: LayoutBox): LayoutBox {
  const result: LayoutBox = { x: Math.round(box.x), y: Math.round(box.y) };
  if (box.w !== undefined) {
    result.w = Math.round(box.w);
  }
  if (box.h !== undefined) {
    result.h = Math.round(box.h);
  }
  return result;
}

/** Writes `.layout.json`, keeping only frames of known phases and items in `itemIds`. */
export function writeLayout(layout: PlanLayout, itemIds: ReadonlySet<string>): string {
  const frames: [string, LayoutBox][] = PLAN_PHASES.flatMap((phase: PlanPhase) => {
    const box: LayoutBox | undefined = layout.frames[phase];
    return box === undefined ? [] : [[phase, rounded(box)] as [string, LayoutBox]];
  });
  const items: [string, LayoutBox][] = Object.entries(layout.items)
    .filter(([id]) => itemIds.has(id))
    .map(([id, box]) => [id, rounded(box)]);
  return `{\n  "format": "${LAYOUT_FORMAT}",\n${mapJson('frames', frames)},\n${mapJson('items', items)}\n}\n`;
}
