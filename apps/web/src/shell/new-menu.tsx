import { Button } from '@nautink/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@nautink/ui/components/dropdown-menu';
import { cn } from '@nautink/ui/lib/utils';
import { LayoutGrid, Plus, Square, Upload } from 'lucide-react';

import { OUTLINE_BUTTON_CLASS } from './button-styles.ts';
import { finishFirstRun } from '../first-run/first-run-store.ts';
import { isFirstRunShown } from '../first-run/use-first-run.ts';
import { openFiles } from '../import/import-files.ts';
import { useUiStore } from '../state/ui-store.ts';
import { useWorkspaceStore } from '../workspace/use-workspace.ts';

import type { ReactElement } from 'react';

/** The first-run screen already holds an untouched blank diagram, so it opens that one. */
function startBlankDiagram(): void {
  if (isFirstRunShown()) {
    finishFirstRun();
    return;
  }
  void useWorkspaceStore.getState().createDiagram();
}

export interface NewMenuProps {
  /** Icon only, for the collapsed sidebar. */
  isCompact: boolean;
}

/** The sidebar's New button: a blank diagram, a template or a file. */
export function NewMenu({ isCompact }: NewMenuProps): ReactElement {
  const isReady: boolean = useWorkspaceStore((state) => state.status === 'ready');
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size={isCompact ? 'icon-sm' : 'sm'}
          aria-label="New"
          disabled={!isReady}
          className={cn(OUTLINE_BUTTON_CLASS, isCompact ? undefined : 'flex-1 justify-start')}
        >
          <Plus aria-hidden="true" />
          {isCompact ? null : 'New'}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-52">
        <DropdownMenuItem onSelect={startBlankDiagram}>
          <Square aria-hidden="true" />
          Blank diagram
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => {
            useUiStore.getState().setTemplatesOpen(true);
          }}
        >
          <LayoutGrid aria-hidden="true" />
          From a template…
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void openFiles()}>
          <Upload aria-hidden="true" />
          Import a file…
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
