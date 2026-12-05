import '@xyflow/react/dist/style.css';
import '../edit/canvas/react-flow-theme.css';
import { ReactFlow, ReactFlowProvider } from '@xyflow/react';
import { useMemo, useState } from 'react';

import { planFlow } from './plan-layout.ts';
import { PLAN_NODE_TYPES } from './plan-nodes.tsx';
import { markFlow, reviewedPlan } from './plan-review.ts';
import { FlowZoomControls } from '../edit/canvas/flow-zoom-controls.tsx';
import { useIsDarkTheme } from '../lib/use-is-dark-theme.ts';

import type { PlanFlow, PlanFlowNode } from './plan-layout.ts';
import type { ReviewedPlan } from './plan-review.ts';
import type { Plan } from '@nautink/contracts/plan';
import type { AgentQuestion } from '@nautink/contracts/plan-agent';
import type { Proposal } from '@nautink/contracts/plan-proposal';
import type { FitViewOptions } from '@xyflow/react';
import type { ReactElement } from 'react';

const MIN_ZOOM: number = 0.1;
const MAX_ZOOM: number = 2;
const NO_QUESTIONS: readonly AgentQuestion[] = [];
const FIT: FitViewOptions = { padding: 0.08, maxZoom: 1 };

/**
 * The plan's frames and items, read-only: edits go through the files or an agent's proposal
 * (PRD-plan-canvas §8). A pending proposal shows on top of the plan.
 */
export function PlanCanvas({
  plan,
  proposal,
  asked = NO_QUESTIONS,
}: {
  plan: Plan;
  /** A proposal to show on the plan while the user reviews it. */
  proposal?: Proposal | undefined;
  /** The agent's questions waiting for the user. */
  asked?: readonly AgentQuestion[];
}): ReactElement {
  const isDark: boolean = useIsDarkTheme();
  const flow: PlanFlow = useMemo(() => {
    const reviewed: ReviewedPlan = reviewedPlan(plan, proposal, asked);
    return markFlow(planFlow(reviewed.plan), reviewed.marks);
  }, [plan, proposal, asked]);
  // The theme hides the canvas until it is fitted (react-flow-theme.css); `fitView` fits on init.
  const [isFitted, setIsFitted] = useState<boolean>(false);
  return (
    <div data-fitted={isFitted ? '' : undefined} className="nautink-flow absolute inset-0">
      <ReactFlowProvider>
        <ReactFlow<PlanFlowNode>
          nodes={flow.nodes}
          edges={flow.edges}
          nodeTypes={PLAN_NODE_TYPES}
          colorMode={isDark ? 'dark' : 'light'}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          deleteKeyCode={null}
          zoomOnDoubleClick={false}
          minZoom={MIN_ZOOM}
          maxZoom={MAX_ZOOM}
          fitView
          fitViewOptions={FIT}
          onInit={() => {
            setIsFitted(true);
          }}
          proOptions={{ hideAttribution: true }}
        >
          {/* Above React Flow's pane (z-index 4), so the zoom bar takes clicks. */}
          <div className="pointer-events-none absolute inset-0 z-10 *:pointer-events-auto">
            <FlowZoomControls />
          </div>
        </ReactFlow>
      </ReactFlowProvider>
    </div>
  );
}
