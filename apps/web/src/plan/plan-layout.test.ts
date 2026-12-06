import { describe, expect, it } from 'vitest';

import { makePlan } from './plan-fixtures.ts';
import { itemPhase, planFlow, shownPhases } from './plan-layout.ts';

import type { FrameNode, PlanFlow, PlanFlowNode } from './plan-layout.ts';

function node(flow: PlanFlow, id: string): PlanFlowNode {
  const found: PlanFlowNode | undefined = flow.nodes.find((entry) => entry.id === id);
  if (found === undefined) {
    throw new Error(`No node ${id}`);
  }
  return found;
}

describe('planFlow', () => {
  it('puts each item in its phase frame, frames left to right before their items', () => {
    const flow: PlanFlow = planFlow(makePlan());
    expect(flow.nodes.filter((entry) => entry.type === 'frame').map((entry) => entry.id)).toEqual([
      'frame-brainstorm',
      'frame-options',
      'frame-design',
      'frame-tasks',
      'frame-handoff',
    ]);
    expect(node(flow, 'n1').parentId).toBe('frame-brainstorm');
    expect(node(flow, 's1').parentId).toBe('frame-handoff');
    const frames: FrameNode[] = flow.nodes.filter(
      (entry): entry is FrameNode => entry.type === 'frame',
    );
    frames.slice(1).forEach((frame: FrameNode, index: number) => {
      const before: FrameNode | undefined = frames[index];
      expect(frame.position.x).toBeGreaterThan((before?.position.x ?? 0) + (before?.width ?? 0));
    });
    expect(flow.nodes.findIndex((entry) => entry.id === 'n1')).toBeGreaterThan(
      flow.nodes.findIndex((entry) => entry.id === 'frame-brainstorm'),
    );
  });

  it('lays brainstorm items two to a row and marks the current phase', () => {
    const flow: PlanFlow = planFlow(makePlan());
    expect(node(flow, 'n1').position).toEqual({ x: 16, y: 44 });
    expect(node(flow, 'n2').position.y).toBe(44);
    expect(node(flow, 'n2').position.x).toBeGreaterThan(16);
    expect(node(flow, 'q1').position.y).toBeGreaterThan(44);
    const design: PlanFlowNode = node(flow, 'frame-design');
    expect(design.data).toMatchObject({ label: 'Design', count: 1, isCurrent: true });
    expect(node(flow, 'frame-handoff').data).toMatchObject({ label: 'Plan document' });
  });

  it('uses saved positions and sizes from .layout.json', () => {
    const flow: PlanFlow = planFlow(
      makePlan({
        layout: {
          frames: { brainstorm: { x: -500, y: 100, w: 900, h: 700 } },
          items: { n1: { x: 300, y: 200 }, d1: { x: 10, y: 60, w: 600, h: 400 } },
        },
      }),
    );
    expect(node(flow, 'frame-brainstorm')).toMatchObject({
      position: { x: -500, y: 100 },
      width: 900,
      height: 700,
    });
    expect(node(flow, 'n1')).toMatchObject({ position: { x: 300, y: 200 }, width: 240 });
    expect(node(flow, 'd1')).toMatchObject({ width: 600, height: 400 });
    expect(node(flow, 'frame-design').width).toBe(626);
    expect(node(flow, 'frame-options').position.x).toBe(480);
    // Items with no saved place go below the saved ones, and a frame grows to hold them.
    expect(node(flow, 'n2').position).toEqual({ x: 16, y: 320 });
    expect(node(flow, 'frame-design').height).toBe(476);
    const small: PlanFlow = planFlow(
      makePlan({ layout: { frames: { brainstorm: { x: 0, y: 0, w: 100, h: 100 } }, items: {} } }),
    );
    expect(node(small, 'frame-brainstorm')).toMatchObject({ width: 528, height: 300 });
  });

  it('draws an edge for each known task dependency', () => {
    expect(planFlow(makePlan()).edges).toEqual([{ id: 'dep-t1-t2', source: 't1', target: 't2' }]);
  });

  it('shows the plan’s phases even when empty, and other phases only when they hold items', () => {
    const plan = makePlan({ items: [] });
    expect(shownPhases(plan)).toEqual(['brainstorm', 'options', 'design', 'tasks']);
    const flow: PlanFlow = planFlow(plan);
    expect(node(flow, 'frame-tasks')).toMatchObject({ width: 280, height: 160 });
    expect(itemPhase({ kind: 'question', id: 'q', text: 'x', choices: [], answer: null })).toBe(
      'brainstorm',
    );
  });
});
