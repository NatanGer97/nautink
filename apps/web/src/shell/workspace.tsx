import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from '@nautink/ui/components/resizable';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@nautink/ui/components/sheet';
import { cn } from '@nautink/ui/lib/utils';
import { useEffect } from 'react';

import { CanvasArea } from './canvas-area.tsx';
import { CodeDrawer } from './code-drawer.tsx';
import { useOverlayFocus } from './overlay-focus.ts';
import { RightPanel } from './right-panel.tsx';
import { PANEL_LABELS } from '../commands/shell-commands.ts';
import { CanvasView } from '../edit/canvas-view.tsx';
import { useIsFocusMode } from '../preview/focus-mode.ts';
import { useUiStore } from '../state/ui-store.ts';

import type { OverlayFocus } from './overlay-focus.ts';
import type { RightPanelId } from '../state/ui-prefs.ts';
import type { ReactElement } from 'react';

/** The mockup's width, in px. */
const RIGHT_PANEL_WIDTH: number = 320;

const SHEET_MOTION: string =
  'gap-0 p-0 outline-none data-[state=closed]:duration-150 data-[state=open]:duration-200';

/** Wide windows: canvas, code drawer and right panel side by side, with draggable dividers. */
export function WideWorkspace(): ReactElement {
  const isFocusMode: boolean = useIsFocusMode();
  const openPanel: RightPanelId | null = useUiStore((state) => state.rightPanel);
  const isDrawerOpen: boolean = useUiStore((state) => state.isCodeDrawerOpen);
  const rightPanel: RightPanelId | null = isFocusMode ? null : openPanel;
  const isCodeDrawerOpen: boolean = isDrawerOpen && !isFocusMode;
  return (
    <ResizablePanelGroup orientation="horizontal" className="min-w-0 flex-1">
      <ResizablePanel id="canvas" minSize={320}>
        <CanvasArea>
          <CanvasView />
        </CanvasArea>
      </ResizablePanel>
      {isCodeDrawerOpen ? (
        <>
          <ResizableHandle aria-label="Resize code" />
          <ResizablePanel id="code" defaultSize={420} minSize={320} maxSize={720}>
            <CodeDrawer />
          </ResizablePanel>
        </>
      ) : null}
      {rightPanel === null ? null : (
        <>
          <ResizableHandle aria-label="Resize right panel" />
          <ResizablePanel
            id="right-panel"
            defaultSize={RIGHT_PANEL_WIDTH}
            minSize={280}
            maxSize={560}
          >
            <RightPanel panel={rightPanel} />
          </ResizablePanel>
        </>
      )}
    </ResizablePanelGroup>
  );
}

/**
 * Narrow windows (under 1180 px): the right panel and the code drawer become sheets over the canvas.
 * Both start closed, because an overlay should never open by itself on load or on resize.
 */
export function NarrowWorkspace(): ReactElement {
  const rightPanel: RightPanelId | null = useUiStore((state) => state.rightPanel);
  const setRightPanel: (panel: RightPanelId | null) => void = useUiStore(
    (state) => state.setRightPanel,
  );
  const isCodeDrawerOpen: boolean = useUiStore((state) => state.isCodeDrawerOpen);
  const setCodeDrawerOpen: (isOpen: boolean) => void = useUiStore(
    (state) => state.setCodeDrawerOpen,
  );
  const panelFocus: OverlayFocus = useOverlayFocus();
  const codeFocus: OverlayFocus = useOverlayFocus();
  useEffect(() => {
    setRightPanel(null);
    setCodeDrawerOpen(false);
  }, [setRightPanel, setCodeDrawerOpen]);
  return (
    <div className="flex min-w-0 flex-1">
      <CanvasArea>
        <CanvasView />
      </CanvasArea>
      <Sheet
        open={rightPanel !== null}
        onOpenChange={(isOpen: boolean) => {
          if (!isOpen) {
            setRightPanel(null);
          }
        }}
      >
        <SheetContent
          side="right"
          showCloseButton={false}
          {...panelFocus}
          className={cn('w-[360px] max-w-[85vw] bg-panel sm:max-w-[85vw]', SHEET_MOTION)}
        >
          <SheetTitle className="sr-only">
            {rightPanel === null ? 'Panel' : PANEL_LABELS[rightPanel]}
          </SheetTitle>
          <SheetDescription className="sr-only">Right panel</SheetDescription>
          {rightPanel === null ? null : <RightPanel panel={rightPanel} />}
        </SheetContent>
      </Sheet>
      <Sheet open={isCodeDrawerOpen} onOpenChange={setCodeDrawerOpen}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          {...codeFocus}
          className={`h-[60vh] ${SHEET_MOTION}`}
        >
          <SheetTitle className="sr-only">Code</SheetTitle>
          <SheetDescription className="sr-only">The diagram's Mermaid code</SheetDescription>
          <CodeDrawer />
        </SheetContent>
      </Sheet>
    </div>
  );
}
