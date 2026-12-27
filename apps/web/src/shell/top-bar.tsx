import { Button } from '@nautink/ui/components/button';
import { Separator } from '@nautink/ui/components/separator';
import { IconButton } from '@nautink/ui/icon-button';
import { cn } from '@nautink/ui/lib/utils';
import { Code, Menu, PanelRight, Search } from 'lucide-react';

import { OUTLINE_BUTTON_CLASS } from './button-styles.ts';
import { CanvasModeToggle } from './canvas-mode-toggle.tsx';
import { ValidityBadge } from './validity-badge.tsx';
import { useCanvasSelectionStore } from '../edit/selection/canvas-selection.ts';
import { ExportMenu } from '../export/export-menu.tsx';
import { SHORTCUTS, shortcutLabel } from '../lib/shortcuts.ts';
import { PHONE_QUERY, useMediaQuery } from '../lib/use-media-query.ts';
import { useIsFocusMode } from '../preview/focus-mode.ts';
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
      className="max-md:size-11"
      isActive={isOpen}
      aria-pressed={isOpen}
      onClick={() => {
        useUiStore.getState().toggleRightPanel(hasSelection ? 'details' : 'agent');
      }}
    />
  );
}

/** On a phone the sidebar is a sheet, opened from here. */
function OpenSidebarButton(): ReactElement {
  return (
    <IconButton
      label="Open sidebar"
      icon={<Menu />}
      className="size-11"
      onClick={() => {
        useUiStore.getState().setSidebarSheetOpen(true);
      }}
    />
  );
}

function CodeButton(): ReactElement {
  const isCodeDrawerOpen: boolean = useUiStore((state) => state.isCodeDrawerOpen);
  const toggleCodeDrawer: () => void = useUiStore((state) => state.toggleCodeDrawer);
  return (
    <Button
      variant="outline"
      size="sm"
      aria-pressed={isCodeDrawerOpen}
      className={cn(
        OUTLINE_BUTTON_CLASS,
        'aria-pressed:border-accent-ink aria-pressed:bg-accent-wash aria-pressed:text-accent-ink-strong max-md:h-11',
      )}
      onClick={toggleCodeDrawer}
    >
      <Code aria-hidden="true" />
      Code
    </Button>
  );
}

/**
 * The 48 px top bar over the canvas and the right panel: title and save state, views and Code, then
 * undo, search, panel and export. The title shrinks first. When the bar itself is narrow, beside an
 * open sidebar or on a phone, the views get their own row.
 */
export function TopBar(): ReactElement {
  const isPhone: boolean = useMediaQuery(PHONE_QUERY);
  const isFocusMode: boolean = useIsFocusMode();
  return (
    <header className="@container shrink-0 border-b bg-panel">
      <div className="flex flex-wrap items-center gap-x-2 px-3 max-md:px-1 @min-[44rem]:flex-nowrap">
        <div className="flex min-w-0 flex-1 items-center gap-2 max-md:gap-1">
          {isPhone && !isFocusMode ? <OpenSidebarButton /> : null}
          <DiagramTitle />
          <SaveStatus />
          <ValidityBadge />
        </div>
        <div className="flex items-center gap-2 @max-[44rem]:order-last @max-[44rem]:w-full @max-[44rem]:justify-center @max-[44rem]:pb-2">
          <CanvasModeToggle />
          <CodeButton />
        </div>
        <div className="flex h-12 items-center justify-end gap-1 max-md:gap-0 @min-[44rem]:flex-1">
          <UndoRedoControls />
          <Separator
            orientation="vertical"
            className="mx-1.5 data-[orientation=vertical]:h-5 max-md:hidden"
          />
          {isPhone ? null : <PaletteButton />}
          <RightPanelToggle />
          <ExportMenu />
        </div>
      </div>
    </header>
  );
}
