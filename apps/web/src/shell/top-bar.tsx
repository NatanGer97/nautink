import { Button } from '@nautink/ui/components/button';
import { Kbd } from '@nautink/ui/components/kbd';
import { Separator } from '@nautink/ui/components/separator';
import { IconButton } from '@nautink/ui/icon-button';
import { cn } from '@nautink/ui/lib/utils';
import { Code, PanelRight, Search } from 'lucide-react';

import { OUTLINE_BUTTON_CLASS } from './button-styles.ts';
import { CanvasModeToggle } from './canvas-mode-toggle.tsx';
import { LogoMark } from './logo-mark.tsx';
import { ValidityBadge } from './validity-badge.tsx';
import { useCanvasSelectionStore } from '../edit/selection/canvas-selection.ts';
import { ExportMenu } from '../export/export-menu.tsx';
import { SHORTCUTS, shortcutLabel } from '../lib/shortcuts.ts';
import { RepoBadge } from '../settings/repo-badge.tsx';
import { useUiStore } from '../state/ui-store.ts';
import { DiagramTitle, SaveStatus } from '../workspace/title/diagram-title.tsx';
import { UndoRedoControls } from '../workspace/undo/undo-redo-controls.tsx';

import type { ReactElement } from 'react';

function PaletteButton(): ReactElement {
  const setPaletteOpen: (isOpen: boolean) => void = useUiStore((state) => state.setPaletteOpen);
  const shortcut: string = shortcutLabel(SHORTCUTS.palette);
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className={cn(OUTLINE_BUTTON_CLASS, 'w-[200px] justify-between font-normal max-lg:hidden')}
        onClick={() => {
          setPaletteOpen(true);
        }}
      >
        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
          <Search aria-hidden="true" />
          Search or run…
        </span>
        <Kbd className="bg-transparent font-mono text-2xs">{shortcut}</Kbd>
      </Button>
      <IconButton
        label="Search or run a command"
        shortcut={shortcut}
        icon={<Search />}
        className="lg:hidden"
        onClick={() => {
          setPaletteOpen(true);
        }}
      />
    </>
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

/** The 48 px top bar: title, canvas mode, code, undo, palette, right panel, export. Under `md` the canvas mode gets its own row. */
export function TopBar(): ReactElement {
  const isCodeDrawerOpen: boolean = useUiStore((state) => state.isCodeDrawerOpen);
  const toggleCodeDrawer: () => void = useUiStore((state) => state.toggleCodeDrawer);
  return (
    <header className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-2 border-b bg-panel px-3 md:h-12 md:flex-nowrap">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <LogoMark />
        <span className="text-base font-semibold max-md:sr-only">Nautink</span>
        <span aria-hidden="true" className="text-faint max-md:hidden">
          /
        </span>
        <DiagramTitle />
        <SaveStatus />
        <ValidityBadge />
        <RepoBadge />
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
