import '@xyflow/react/dist/style.css';
import '../edit/canvas/react-flow-theme.css';
import { ReactFlow, ReactFlowProvider } from '@xyflow/react';
import { useMemo, useState } from 'react';

import { planFlow } from './plan-layout.ts';
import { PLAN_NODE_TYPES } from './plan-nodes.tsx';
import { FlowZoomControls } from '../edit/canvas/flow-zoom-controls.tsx';
import { useIsDarkTheme } from '../lib/use-is-dark-theme.ts';

import type { PlanFlow, PlanFlowNode } from './plan-layout.ts';
import type { Plan } from '@nautink/contracts/plan';
import type { FitViewOptions } from '@xyflow/react';
import type { ReactElement } from 'react';

const MIN_ZOOM: number = 0.1;
const MAX_ZOOM: number = 2;
const FIT: FitViewOptions = { padding: 0.08, maxZoom: 1 };

/** The plan's frames and items, read-only for now: edits go through the files (PRD-plan-canvas §8). */
export function PlanCanvas({ plan }: { plan: Plan }): ReactElement {
  const isDark: boolean = useIsDarkTheme();
  const flow: PlanFlow = useMemo(() => planFlow(plan), [plan]);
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
