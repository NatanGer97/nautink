import { PLAN_PHASES } from '@nautink/contracts/plan';

import type { ReviewMark } from './plan-review.ts';
import type {
  LayoutBox,
  Plan,
  PlanItem,
  PlanItemKind,
  PlanPhase,
  TaskItem,
} from '@nautink/contracts/plan';
import type { Edge, Node } from '@xyflow/react';

// Where each plan item sits on the canvas (PRD-plan-canvas §8): one frame per phase, left to right,
// items in a grid inside their frame. `.layout.json` positions win; the rest is auto layout.
// Item positions are relative to their frame, as React Flow's `parentId` expects.

export const FRAME_LABELS: Readonly<Record<PlanPhase, string>> = {
  brainstorm: 'Brainstorm',
  options: 'Options',
  design: 'Design',
  tasks: 'Tasks',
  handoff: 'Plan document',
};

const ITEM_PHASES: Readonly<Record<PlanItemKind, PlanPhase>> = {
  note: 'brainstorm',
  question: 'brainstorm',
  option: 'options',
  diagram: 'design',
  task: 'tasks',
  section: 'handoff',
};

const ITEM_SIZES: Readonly<Record<PlanItemKind, { w: number; h: number }>> = {
  note: { w: 240, h: 104 },
  question: { w: 240, h: 120 },
  option: { w: 280, h: 184 },
  diagram: { w: 440, h: 300 },
  task: { w: 280, h: 140 },
  section: { w: 380, h: 200 },
};

const COLUMNS: Readonly<Record<PlanPhase, number>> = {
  brainstorm: 2,
  options: 2,
  design: 1,
  tasks: 1,
  handoff: 1,
};

const FRAME_GAP: number = 80;
const FRAME_HEADER: number = 44;
const PADDING: number = 16;
const MIN_FRAME_W: number = 280;
const MIN_FRAME_H: number = 160;

/** The phase whose frame holds an item. */
export function itemPhase(item: PlanItem): PlanPhase {
  return ITEM_PHASES[item.kind];
}

export interface FrameNodeData extends Record<string, unknown> {
  phase: PlanPhase;
  label: string;
  count: number;
  isCurrent: boolean;
}

export interface ItemNodeData extends Record<string, unknown> {
  item: PlanItem;
  /** What a pending proposal does to the item, while the user reviews it. */
  review?: ReviewMark | undefined;
}

export type FrameNode = Node<FrameNodeData, 'frame'>;
export type ItemNode = Node<ItemNodeData, PlanItemKind>;
export type PlanFlowNode = FrameNode | ItemNode;

/** The frame's nodes, with their React Flow sizes. */
export interface PlanFlow {
  nodes: PlanFlowNode[];
  edges: Edge[];
}

interface Placed {
  item: PlanItem;
  box: Required<LayoutBox>;
}

/** The frames a plan shows: its phases, and any other phase that holds items, in phase order. */
export function shownPhases(plan: Plan): PlanPhase[] {
  const used: Set<PlanPhase> = new Set<PlanPhase>(plan.items.map(itemPhase));
  return PLAN_PHASES.filter(
    (phase: PlanPhase) => plan.meta.phases.includes(phase) || used.has(phase),
  );
}

function rowHeights(items: readonly PlanItem[], columns: number): number[] {
  const heights: number[] = [];
  items.forEach((item: PlanItem, index: number) => {
    const row: number = Math.floor(index / columns);
    heights[row] = Math.max(heights[row] ?? 0, ITEM_SIZES[item.kind].h);
  });
  return heights;
}

/** Grid places for items with no saved position, from `top` down. */
function autoPlace(items: readonly PlanItem[], phase: PlanPhase, top: number): Placed[] {
  const columns: number = COLUMNS[phase];
  const cellWidth: number = Math.max(0, ...items.map((item: PlanItem) => ITEM_SIZES[item.kind].w));
  const heights: number[] = rowHeights(items, columns);
  return items.map((item: PlanItem, index: number) => {
    const row: number = Math.floor(index / columns);
    const above: number = heights
      .slice(0, row)
      .reduce((sum: number, h: number) => sum + h + PADDING, 0);
    const size: { w: number; h: number } = ITEM_SIZES[item.kind];
    const x: number = PADDING + (index % columns) * (cellWidth + PADDING);
    return { item, box: { x, y: top + above, w: size.w, h: size.h } };
  });
}

function savedPlace(item: PlanItem, box: LayoutBox): Placed {
  const size: { w: number; h: number } = ITEM_SIZES[item.kind];
  return { item, box: { x: box.x, y: box.y, w: box.w ?? size.w, h: box.h ?? size.h } };
}

function bottomOf(placed: readonly Placed[]): number {
  return Math.max(0, ...placed.map((entry: Placed) => entry.box.y + entry.box.h));
}

/** Saved items keep their place; the others go in a grid below them, so nothing overlaps. */
function placeItems(plan: Plan, phase: PlanPhase): Placed[] {
  const items: PlanItem[] = plan.items.filter((item: PlanItem) => itemPhase(item) === phase);
  const saved: Placed[] = items.flatMap((item: PlanItem) => {
    const box: LayoutBox | undefined = plan.layout.items[item.id];
    return box === undefined ? [] : [savedPlace(item, box)];
  });
  const unsaved: PlanItem[] = items.filter(
    (item: PlanItem) => plan.layout.items[item.id] === undefined,
  );
  const top: number = saved.length === 0 ? FRAME_HEADER : bottomOf(saved) + PADDING;
  return [...saved, ...autoPlace(unsaved, phase, Math.max(FRAME_HEADER, top))];
}

function frameSize(
  placed: readonly Placed[],
  saved: LayoutBox | undefined,
): { w: number; h: number } {
  const right: number = Math.max(0, ...placed.map((entry: Placed) => entry.box.x + entry.box.w));
  // A saved size is kept unless the items no longer fit in it.
  return {
    w: Math.max(saved?.w ?? 0, MIN_FRAME_W, right + PADDING),
    h: Math.max(saved?.h ?? 0, MIN_FRAME_H, bottomOf(placed) + PADDING),
  };
}

function itemNode(placed: Placed, phase: PlanPhase): ItemNode {
  const { item, box } = placed;
  return {
    id: item.id,
    type: item.kind,
    parentId: `frame-${phase}`,
    position: { x: box.x, y: box.y },
    data: { item },
    width: box.w,
    height: box.h,
  };
}

interface FrameRun {
  x: number;
  nodes: PlanFlowNode[];
}

function frameNode(plan: Plan, phase: PlanPhase, placed: readonly Placed[]): FrameNode {
  const saved: LayoutBox | undefined = plan.layout.frames[phase];
  const size: { w: number; h: number } = frameSize(placed, saved);
  return {
    id: `frame-${phase}`,
    type: 'frame',
    position: { x: saved?.x ?? 0, y: saved?.y ?? 0 },
    data: {
      phase,
      label: FRAME_LABELS[phase],
      count: placed.length,
      isCurrent: plan.meta.phase === phase,
    },
    width: size.w,
    height: size.h,
    selectable: false,
  };
}

/** Adds one frame and its items after the frames so far; a saved frame position wins. */
function addFrame(plan: Plan, run: FrameRun, phase: PlanPhase): FrameRun {
  const placed: Placed[] = placeItems(plan, phase);
  const frame: FrameNode = frameNode(plan, phase, placed);
  if (plan.layout.frames[phase] === undefined) {
    frame.position = { x: run.x, y: 0 };
  }
  const right: number = frame.position.x + (frame.width ?? 0);
  return {
    x: Math.max(run.x, right) + FRAME_GAP,
    nodes: [...run.nodes, frame, ...placed.map((entry: Placed) => itemNode(entry, phase))],
  };
}

/** Task dependency edges: from the task depended on to the task that depends on it. */
function taskEdges(items: readonly PlanItem[]): Edge[] {
  const tasks: TaskItem[] = items.filter(
    (item: PlanItem): item is TaskItem => item.kind === 'task',
  );
  const byKey: Map<string, TaskItem> = new Map<string, TaskItem>(
    tasks.map((task: TaskItem) => [task.key, task]),
  );
  return tasks.flatMap((task: TaskItem) =>
    task.dependsOn.flatMap((key: string) => {
      const from: TaskItem | undefined = byKey.get(key);
      return from === undefined
        ? []
        : [{ id: `dep-${from.id}-${task.id}`, source: from.id, target: task.id }];
    }),
  );
}

/** The React Flow nodes and edges for a plan. Frames come before their items, as React Flow needs. */
export function planFlow(plan: Plan): PlanFlow {
  const run: FrameRun = shownPhases(plan).reduce(
    (sofar: FrameRun, phase: PlanPhase) => addFrame(plan, sofar, phase),
    { x: 0, nodes: [] },
  );
  return { nodes: run.nodes, edges: taskEdges(plan.items) };
}
