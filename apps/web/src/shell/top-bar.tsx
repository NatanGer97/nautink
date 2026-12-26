import { Button } from '@nautink/ui/components/button';
import { Separator } from '@nautink/ui/components/separator';
import { IconButton } from '@nautink/ui/icon-button';
import { cn } from '@nautink/ui/lib/utils';
import { Code, PanelRight, Search } from 'lucide-react';

import { OUTLINE_BUTTON_CLASS } from './button-styles.ts';
import { CanvasModeToggle } from './canvas-mode-toggle.tsx';
import { ValidityBadge } from './validity-badge.tsx';
import { useCanvasSelectionStore } from '../edit/selection/canvas-selection.ts';
import { ExportMenu } from '../export/export-menu.tsx';
import { SHORTCUTS, shortcutLabel } from '../lib/shortcuts.ts';
import { useUiStore } from '../state/ui-store.ts';
import { DiagramTitle, SaveStatus } from '../workspace/title/diagram-title.tsx';
import { UndoRedoControls } from '../workspace/undo/undo-redo-controls.tsx';

import type { ReactElement } from 'react';

function PaletteButton(): ReactElement {
  return (
    <IconButton
      label="Search or run a command"
      shortcut={shortcutLabel(SHORTCUTS.palette)}
      icon={<Search />}
      onClick={() => {
        useUiStore.getState().setPaletteOpen(true);
      }}
    />
  );
}

function RightPanelToggle(): ReactElement {
  const isOpen: boolean = useUiStore((state) => state.rightPanel !== null);
  const hasSelection: boolean = useCanvasSelectionStore((state) => state.items.length > 0);
  return (
    <IconButton
      label="Agent panel"
      icon={<PanelRight />}
      isActive={isOpen}
      aria-pressed={isOpen}
      onClick={() => {
        useUiStore.getState().toggleRightPanel(hasSelection ? 'details' : 'agent');
      }}
    />
  );
}

/**
 * The 48 px top bar over the canvas and the right panel: title and save state, views and Code, then
 * undo, search, panel and export. The title shrinks first. Under `md` the views get their own row.
 */
export function TopBar(): ReactElement {
  const isCodeDrawerOpen: boolean = useUiStore((state) => state.isCodeDrawerOpen);
  const toggleCodeDrawer: () => void = useUiStore((state) => state.toggleCodeDrawer);
  return (
    <header className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-2 border-b bg-panel px-3 md:h-12 md:flex-nowrap">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <DiagramTitle />
        <SaveStatus />
        <ValidityBadge />
      </div>
      <div className="flex items-center gap-2 max-md:order-last max-md:w-full max-md:justify-center max-md:pb-2">
        <CanvasModeToggle />
        <Button
          variant="outline"
          size="sm"
          aria-pressed={isCodeDrawerOpen}
          className={cn(
            OUTLINE_BUTTON_CLASS,
            'aria-pressed:border-accent-ink aria-pressed:bg-accent-wash aria-pressed:text-accent-ink-strong',
          )}
          onClick={toggleCodeDrawer}
        >
          <Code aria-hidden="true" />
          Code
        </Button>
      </div>
      <div className="flex h-12 items-center justify-end gap-1 md:flex-1">
        <UndoRedoControls />
        <Separator
          orientation="vertical"
          className="mx-1.5 data-[orientation=vertical]:h-5 max-md:hidden"
        />
        <PaletteButton />
        <RightPanelToggle />
        <ExportMenu />
      </div>
    </header>
  );
}
