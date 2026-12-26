import { typeName } from '@nautink/storage/diagram-type';

import { DetailsHost } from '../../edit/canvas/details-host.tsx';
import { useCanvasSelection } from '../../edit/selection/canvas-selection.ts';
import { useVersionCount } from '../../history/versions-store.ts';
import { useViewedVersion } from '../../history/viewed-version.ts';
import { usePreviewStatus } from '../../preview/preview-status.ts';
import { lineCount } from '../../workspace/text.ts';
import { useActiveDiagram } from '../../workspace/use-workspace.ts';

import type { CanvasSelection } from '../../edit/selection/canvas-selection.ts';
import type { PreviewStatus } from '../../preview/preview-status.ts';
import type { Diagram, Version } from '@nautink/storage/records';
import type { ReactElement } from 'react';

function Fact({ name, value }: { name: string; value: string }): ReactElement {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground">{name}</dt>
      <dd className="min-w-0 truncate">{value}</dd>
    </div>
  );
}

function renderTime(renderMs: number | null): string {
  return renderMs === null ? 'Not rendered yet' : `${String(renderMs)} ms`;
}

/** The open diagram's type, lines, versions and render time. */
function DiagramFacts({ diagram }: { diagram: Diagram }): ReactElement {
  const viewed: Version | null = useViewedVersion();
  const versionCount: number | null = useVersionCount();
  const preview: PreviewStatus = usePreviewStatus();
  const code: string = viewed?.code ?? diagram.code;
  return (
    <section role="group" aria-label="Diagram" className="flex flex-col gap-3.5 p-4">
      <h2 className="font-semibold">Diagram</h2>
      <dl className="flex flex-col gap-2">
        <Fact name="Type" value={typeName(code)} />
        <Fact name="Lines" value={String(lineCount(code))} />
        {versionCount === null ? null : <Fact name="Versions" value={String(versionCount)} />}
        <Fact name="Render time" value={renderTime(preview.renderMs)} />
      </dl>
      <p className="text-xs text-muted-foreground">
        Select a shape in Edit or Split to change it here.
      </p>
    </section>
  );
}

/** The Details tab: the selected shape's fields, or facts about the diagram when none is selected. */
export function DetailsPanel(): ReactElement {
  const diagram: Diagram | undefined = useActiveDiagram();
  const selection: CanvasSelection = useCanvasSelection();
  const hasSelection: boolean = selection.items.length > 0 && selection.diagramId === diagram?.id;
  return (
    <div className="h-full overflow-y-auto">
      <DetailsHost />
      {hasSelection || diagram === undefined ? null : <DiagramFacts diagram={diagram} />}
    </div>
  );
}
