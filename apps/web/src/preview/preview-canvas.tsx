import { Button } from '@nautink/ui/components/button';

import { useFocusModeEscape } from './focus-mode.ts';
import { hitFromElement, locateLine } from './locate.ts';
import { ParseErrorNotice, parseErrorAnnouncement } from './parse-error-notice.tsx';
import { usePreviewCommands } from './preview-commands.ts';
import { usePreviewStatus } from './preview-status.ts';
import { useShapeHighlight } from './shape-highlight.ts';
import { useDiagramRender } from './use-diagram-render.ts';
import { STAGE_ATTRIBUTE, usePanZoom } from './use-pan-zoom.ts';
import { viewTransformCss } from './view-math.ts';
import { ViewedVersionBar } from './viewed-version-bar.tsx';
import { ZoomControls } from './zoom-controls.tsx';
import { useChatStore } from '../chat/chat-store.ts';
import { revealLineInCode } from '../code/code-reveal.ts';
import { useViewedVersion } from '../history/viewed-version.ts';
import { useIsDarkTheme } from '../lib/use-is-dark-theme.ts';
import { useIsTopBarShown } from '../review/canvas-bars.ts';
import { useLiveFade } from '../review/live-fade.ts';
import { REVIEW_STAGE_CLASS, usePreviewReviewMarks } from '../review/preview-marks.ts';
import { useIsReviewing, useShownCode, useStructuralReview } from '../review/use-review.ts';
import { useIsPromptBarShown } from '../shell/use-prompt-bar-shown.ts';
import { useUiStore } from '../state/ui-store.ts';
import { useActiveDiagram } from '../workspace/use-workspace.ts';

import type { PreviewStatus } from './preview-status.ts';
import type { PanZoom, PointerHandlers } from './use-pan-zoom.ts';
import type { ViewController } from './view-controller.ts';
import type { ViewTransform } from './view-math.ts';
import type { PreviewReview } from '../review/preview-marks.ts';
import type { Diagram, Version } from '@nautink/storage/records';
import type { ReactElement } from 'react';

export interface PreviewCanvasProps {
  /** A click (not a drag) on something inside the rendered diagram. Default: select its code line. */
  onShapeClick?: (target: Element) => void;
  /** Diagram ids to mark as selected on the render (Split mirrors the editor's selection). */
  selectedIds?: readonly string[];
}

interface PreviewSurfaceProps extends PreviewCanvasProps {
  diagramId: string;
  code: string;
  /** Claude's proposal to mark on the render (PRD §4.2), or null. */
  review?: PreviewReview | null;
  /** Claude's reply streams into the diagram: new shapes fade in (PRD §4.3). */
  isLive?: boolean;
}

/** Shown while the diagram has no code: an invitation to start one. */
function EmptyPreview(): ReactElement {
  const setCodeDrawerOpen: (isOpen: boolean) => void = useUiStore(
    (state) => state.setCodeDrawerOpen,
  );
  return (
    <div className="grid h-full place-items-center p-6 text-center">
      <div className="flex max-w-72 flex-col items-center gap-3">
        <p className="text-muted-foreground">
          Describe a diagram in chat, or write Mermaid in the code drawer.
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setCodeDrawerOpen(true);
          }}
        >
          Open code
        </Button>
      </div>
    </div>
  );
}

interface StageProps {
  viewportRef: PanZoom['viewportRef'];
  stageRef: PanZoom['stageRef'];
  view: ViewTransform;
  controller: ViewController;
  handlers: PointerHandlers;
  svg: string;
}

/** The stage: clickable shapes, and an accent outline on shapes selected in the editor (Split). */
const STAGE_CLASS: string = [
  'absolute top-0 left-0 origin-top-left [&_.edgeLabel]:cursor-pointer [&_.node]:cursor-pointer',
  // Important: Mermaid styles its shapes with id selectors, which a class cannot outweigh.
  '[&_[data-canvas-selected]_:is(rect,polygon,circle,ellipse,path)]:stroke-accent-ink!',
  '[&_[data-canvas-selected]_:is(rect,polygon,circle,ellipse,path)]:[stroke-width:2.5px]!',
  REVIEW_STAGE_CLASS,
].join(' ');

/** The pan surface and the rendered SVG, placed by the current view. */
function Stage({
  viewportRef,
  stageRef,
  view,
  controller,
  handlers,
  svg,
}: StageProps): ReactElement {
  return (
    <div
      ref={viewportRef}
      role="group"
      aria-label="Diagram preview"
      className="absolute inset-0 cursor-grab touch-none overflow-hidden select-none active:cursor-grabbing"
      onDoubleClick={controller.fit}
      {...handlers}
    >
      <div
        ref={stageRef}
        {...{ [STAGE_ATTRIBUTE]: '' }}
        className={STAGE_CLASS}
        style={{ transform: viewTransformCss(view) }}
        // Mermaid's own output, sanitized by Mermaid under `securityLevel: 'strict'`.
        dangerouslySetInnerHTML={{ __html: svg }}
      />
    </div>
  );
}

/** The default click on a shape: select the line that defines it in the code drawer (v1's `locate.js`). */
export function revealShapeInCode(diagramId: string, code: string, target: Element): void {
  const stage: Element | null = target.closest(`[${STAGE_ATTRIBUTE}]`);
  const line: number | null =
    stage === null ? null : locateLine(code, hitFromElement(target, stage));
  if (line !== null) {
    revealLineInCode({ diagramId, line });
  }
}

/** Which bars float over the canvas now. */
function useBarsKey(): string {
  const isTopBarShown: boolean = useIsTopBarShown();
  const isPromptBarShown: boolean = useIsPromptBarShown();
  return `${String(isTopBarShown)}:${String(isPromptBarShown)}`;
}

function PreviewSurface({
  diagramId,
  code,
  onShapeClick,
  selectedIds = [],
  review = null,
  isLive = false,
}: PreviewSurfaceProps): ReactElement {
  const isDark: boolean = useIsDarkTheme();
  useDiagramRender({ diagramId, code, isDark });
  const status: PreviewStatus = usePreviewStatus();
  const isCurrent: boolean = status.diagramId === diagramId;
  const svg: string = isCurrent ? status.svg : '';
  const { viewportRef, stageRef, view, controller, handlers } = usePanZoom({
    svg,
    fitKey: diagramId,
    barsKey: useBarsKey(),
    onShapeClick:
      onShapeClick ??
      ((target: Element): void => {
        revealShapeInCode(diagramId, code, target);
      }),
  });
  useShapeHighlight(stageRef, svg, selectedIds);
  usePreviewReviewMarks(stageRef, svg, review);
  useLiveFade(stageRef, isLive);
  usePreviewCommands(controller);
  useFocusModeEscape();
  const error: PreviewStatus['error'] = isCurrent ? status.error : null;
  return (
    <div className="@container absolute inset-0">
      {code.trim() === '' ? (
        <EmptyPreview />
      ) : (
        <Stage {...{ viewportRef, stageRef, view, controller, handlers, svg }} />
      )}
      {error === null ? null : <ParseErrorNotice error={error} hasLastRender={svg !== ''} />}
      <p className="sr-only" aria-live="polite">
        {parseErrorAnnouncement(error)}
      </p>
      <ZoomControls controller={controller} zoom={view.k} />
    </div>
  );
}

function ignoreClick(): void {
  // An older version or Claude's proposal is on view: its lines are not in the code drawer's model.
}

/** The open diagram, or the proposal Claude made to it (PRD §4.2, §4.3), read-only while reviewed. */
function DiagramSurface({
  diagram,
  onShapeClick,
  selectedIds,
}: PreviewCanvasProps & { diagram: Diagram }): ReactElement {
  const code: string = useShownCode(diagram);
  const review: PreviewReview | null = useStructuralReview(diagram.id);
  const isReviewing: boolean = useIsReviewing(diagram.id);
  const isLive: boolean = useChatStore((state) => state.busyDiagramId === diagram.id);
  const click: ((target: Element) => void) | undefined = isReviewing ? ignoreClick : onShapeClick;
  return (
    <PreviewSurface
      diagramId={diagram.id}
      code={code}
      review={review}
      isLive={isLive}
      {...(click ? { onShapeClick: click } : {})}
      {...(selectedIds ? { selectedIds } : {})}
    />
  );
}

/**
 * The canvas in Preview mode: the open diagram rendered by Mermaid, with pan, zoom and fit. While
 * the history panel views an older version, that version is shown instead, read-only (M5).
 */
export function PreviewCanvas({ onShapeClick, selectedIds }: PreviewCanvasProps): ReactElement {
  const diagram: Diagram | undefined = useActiveDiagram();
  const viewed: Version | null = useViewedVersion();
  if (diagram === undefined) {
    return (
      <div className="grid h-full place-items-center p-6 text-muted-foreground">
        Opening your diagrams…
      </div>
    );
  }
  if (viewed !== null) {
    return (
      <>
        <PreviewSurface
          diagramId={`version:${viewed.id}`}
          code={viewed.code}
          onShapeClick={ignoreClick}
        />
        <ViewedVersionBar version={viewed} currentCode={diagram.code} />
      </>
    );
  }
  return (
    <DiagramSurface
      diagram={diagram}
      {...(onShapeClick ? { onShapeClick } : {})}
      {...(selectedIds ? { selectedIds } : {})}
    />
  );
}
