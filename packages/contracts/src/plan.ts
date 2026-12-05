import { z } from 'zod';

// The plan model of the Plan Canvas (PRD-plan-canvas §6) and its files (ADR-005). The server, the
// web app and the MCP server share these shapes.

/** The phases a plan can have, in order. */
export const PLAN_PHASES: readonly ['brainstorm', 'options', 'design', 'tasks', 'handoff'] = [
  'brainstorm',
  'options',
  'design',
  'tasks',
  'handoff',
];

export type PlanPhase = (typeof PLAN_PHASES)[number];

export const planPhaseSchema: z.ZodType<PlanPhase> = z.enum(PLAN_PHASES);

export type PlanStatus = 'draft' | 'ready' | 'handed-off';

export const planStatusSchema: z.ZodType<PlanStatus> = z.enum(['draft', 'ready', 'handed-off']);

export type PlanAgent = 'claude' | 'codex';

export const planAgentSchema: z.ZodType<PlanAgent> = z.enum(['claude', 'codex']);

/** The `plan.md` format version this build reads and writes. */
export type PlanFormat = 'plan/1';

export const PLAN_FORMAT: PlanFormat = 'plan/1';

/** The `.layout.json` format version this build reads and writes. */
export type LayoutFormat = 'nautink-layout/1';

export const LAYOUT_FORMAT: LayoutFormat = 'nautink-layout/1';

/** A plan folder name: `docs/plan/<slug>/`. */
export const PLAN_SLUG_PATTERN: RegExp = /^[a-z0-9][a-z0-9-]{0,79}$/;

export const planSlugSchema: z.ZodString = z
  .string()
  .regex(PLAN_SLUG_PATTERN, 'Use lowercase letters, digits and dashes, up to 80 characters.');

/** An item id, unique within its plan (ADR-005). */
export const ITEM_ID_PATTERN: RegExp = /^[a-z][a-z0-9-]{0,31}$/;

export const itemIdSchema: z.ZodString = z
  .string()
  .regex(ITEM_ID_PATTERN, 'Use a lowercase letter, then letters, digits and dashes, up to 32.');

/** The `plan.md` front matter. */
export interface PlanMeta {
  title: string;
  /** A ticket URL, or `idea` for a plan with no ticket. */
  source: string;
  phases: PlanPhase[];
  phase: PlanPhase;
  status: PlanStatus;
  agent: PlanAgent;
}

export const planMetaSchema: z.ZodType<PlanMeta> = z
  .object({
    title: z.string().min(1),
    source: z.string().min(1),
    phases: z.array(planPhaseSchema).min(1),
    phase: planPhaseSchema,
    status: planStatusSchema,
    agent: planAgentSchema,
  })
  .refine((meta) => meta.phases.includes(meta.phase), {
    message: 'The current phase must be one of the plan’s phases.',
    path: ['phase'],
  });

export type NoteTag = 'goal' | 'constraint' | 'risk' | 'finding' | 'idea';

export const NOTE_TAGS: readonly NoteTag[] = ['goal', 'constraint', 'risk', 'finding', 'idea'];

export type OptionStatus = 'open' | 'chosen' | 'rejected';

export type DiagramKind = 'current' | 'target';

/** A part of the plan document: a `##` section of `plan.md`. */
export interface SectionItem {
  kind: 'section';
  id: string;
  heading: string;
  markdown: string;
}

/** A brainstorm note. `source` is a repo path or a URL the note comes from. */
export interface NoteItem {
  kind: 'note';
  id: string;
  tag: NoteTag;
  text: string;
  source: string | null;
}

/** A question for the user; `answer` is `null` while it is open. */
export interface QuestionItem {
  kind: 'question';
  id: string;
  text: string;
  choices: string[];
  answer: string | null;
}

/** One option for a choice the plan makes; `group` is the choice (`# Tenancy`). */
export interface OptionItem {
  kind: 'option';
  id: string;
  group: string | null;
  title: string;
  status: OptionStatus;
  /** The ADR that records a chosen option (`ADR-012`), or `null`. */
  decision: string | null;
  pros: string[];
  cons: string[];
}

/** A Mermaid diagram: a `.mmd` file, or a block in `plan.md`. */
export interface DiagramItem {
  kind: 'diagram';
  id: string;
  title: string;
  code: string;
  diagramKind: DiagramKind;
  /** The file the diagram lives in, relative to the plan folder. */
  file: string;
}

/** A task. `key` is the visible `T1`; `dependsOn` lists other tasks' keys. */
export interface TaskItem {
  kind: 'task';
  id: string;
  key: string;
  title: string;
  dependsOn: string[];
  assignee: string | null;
  touches: string[];
  acceptance: string;
}

/** Every item a plan file holds. A decision is an ADR in the repo, linked from its chosen option. */
export type PlanItem = SectionItem | NoteItem | QuestionItem | OptionItem | DiagramItem | TaskItem;

export type PlanItemKind = PlanItem['kind'];

const noteTagSchema: z.ZodType<NoteTag> = z.enum(['goal', 'constraint', 'risk', 'finding', 'idea']);

export const planItemSchema: z.ZodType<PlanItem> = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('section'),
    id: itemIdSchema,
    heading: z.string(),
    markdown: z.string(),
  }),
  z.object({
    kind: z.literal('note'),
    id: itemIdSchema,
    tag: noteTagSchema,
    text: z.string(),
    source: z.string().nullable(),
  }),
  z.object({
    kind: z.literal('question'),
    id: itemIdSchema,
    text: z.string(),
    choices: z.array(z.string()),
    answer: z.string().nullable(),
  }),
  z.object({
    kind: z.literal('option'),
    id: itemIdSchema,
    group: z.string().nullable(),
    title: z.string(),
    status: z.enum(['open', 'chosen', 'rejected']),
    decision: z.string().nullable().default(null),
    pros: z.array(z.string()),
    cons: z.array(z.string()),
  }),
  z.object({
    kind: z.literal('diagram'),
    id: itemIdSchema,
    title: z.string(),
    code: z.string(),
    diagramKind: z.enum(['current', 'target']),
    file: z.string(),
  }),
  z.object({
    kind: z.literal('task'),
    id: itemIdSchema,
    key: z.string(),
    title: z.string(),
    dependsOn: z.array(z.string()),
    assignee: z.string().nullable(),
    touches: z.array(z.string()),
    acceptance: z.string(),
  }),
]);

/** A frame's or item's place on the canvas, in integer pixels. */
export interface LayoutBox {
  x: number;
  y: number;
  w?: number;
  h?: number;
}

const layoutBoxSchema: z.ZodType<LayoutBox> = z
  .object({
    x: z.int(),
    y: z.int(),
    w: z.int().positive().exactOptional(),
    h: z.int().positive().exactOptional(),
  })
  .strict();

/** `.layout.json`: positions only (ADR-005). */
export interface PlanLayout {
  frames: Partial<Record<PlanPhase, LayoutBox>>;
  items: Record<string, LayoutBox>;
}

const framesSchema: z.ZodType<Partial<Record<PlanPhase, LayoutBox>>> = z.partialRecord(
  planPhaseSchema,
  layoutBoxSchema,
);

const itemBoxesSchema: z.ZodType<Record<string, LayoutBox>> = z.record(
  itemIdSchema,
  layoutBoxSchema,
);

export const planLayoutSchema: z.ZodType<PlanLayout> = z
  .object({ frames: framesSchema, items: itemBoxesSchema })
  .strict();

export const planLayoutFileSchema: z.ZodType<PlanLayout & { format: LayoutFormat }> = z
  .object({ format: z.literal(LAYOUT_FORMAT), frames: framesSchema, items: itemBoxesSchema })
  .strict();

/** Where an item was read from, for problems and for writing it back. */
export interface ItemLocation {
  file: string;
  line: number;
}

/** Something wrong in a plan's files. An `error` stops Nautink from writing the plan. */
export interface PlanProblem {
  severity: 'error' | 'warning';
  file: string;
  line: number;
  message: string;
}

/** A plan as read from its folder. */
export interface Plan {
  slug: string;
  meta: PlanMeta;
  items: PlanItem[];
  layout: PlanLayout;
}
