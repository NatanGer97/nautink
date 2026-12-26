import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@nautink/ui/components/dropdown-menu';
import { ChevronDown } from 'lucide-react';
import { useRef } from 'react';

import { openSaveVersionDialog } from '../../history/save-version-dialog-store.ts';
import { clockTime, versionText } from '../../history/version-text.ts';
import { useVersionsStore } from '../../history/versions-store.ts';
import { viewVersion } from '../../history/viewed-version.ts';
import { SHORTCUTS, shortcutLabel } from '../../lib/shortcuts.ts';
import { useUiStore } from '../../state/ui-store.ts';
import { useWorkspaceStore } from '../use-workspace.ts';

import type { WorkspaceState } from '../store/workspace-state.ts';
import type { Version } from '@nautink/storage/records';
import type { ReactElement, RefObject } from 'react';

const RECENT_VERSIONS: number = 3;
const HISTORY_LABEL_ID: string = 'title-menu-history';

function openHistory(): void {
  useUiStore.getState().setRightPanel('history');
}

function VersionItem({ version }: { version: Version }): ReactElement {
  return (
    <DropdownMenuItem
      onSelect={() => {
        openHistory();
        viewVersion(version);
      }}
    >
      <span className="truncate">{versionText(version)}</span>
      <DropdownMenuShortcut className="tracking-normal">
        {clockTime(version.createdAt)}
      </DropdownMenuShortcut>
    </DropdownMenuItem>
  );
}

function HistoryItems(): ReactElement {
  const versions: readonly Version[] | null = useVersionsStore((state) => state.versions);
  const recent: readonly Version[] = versions?.slice(0, RECENT_VERSIONS) ?? [];
  return (
    <DropdownMenuGroup aria-labelledby={HISTORY_LABEL_ID}>
      <DropdownMenuLabel
        id={HISTORY_LABEL_ID}
        className="text-xs font-normal text-muted-foreground"
      >
        History
      </DropdownMenuLabel>
      {recent.map((version) => (
        <VersionItem key={version.id} version={version} />
      ))}
      <DropdownMenuItem onSelect={openHistory}>All versions</DropdownMenuItem>
      <DropdownMenuItem onSelect={openSaveVersionDialog}>
        Save version
        <DropdownMenuShortcut className="font-mono tracking-normal">
          {shortcutLabel(SHORTCUTS.saveVersion)}
        </DropdownMenuShortcut>
      </DropdownMenuItem>
    </DropdownMenuGroup>
  );
}

export interface TitleMenuProps {
  diagramId: string;
  title: string;
  onRename: () => void;
}

/** The open diagram's title in the top bar, with its menu: rename, history, duplicate, delete. */
export function TitleMenu({ diagramId, title, onRename }: TitleMenuProps): ReactElement {
  const actions: WorkspaceState = useWorkspaceStore.getState();
  // The rename field takes focus, which the open menu would pull back; so it starts on close.
  const isRenamePendingRef: RefObject<boolean> = useRef<boolean>(false);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex h-7 min-w-0 items-center gap-1 rounded-control px-1.5 font-medium hover:bg-muted max-md:max-w-24">
        <span className="truncate">{title}</span>
        <ChevronDown aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="w-64"
        onCloseAutoFocus={(event) => {
          if (isRenamePendingRef.current) {
            isRenamePendingRef.current = false;
            event.preventDefault();
            onRename();
          }
        }}
      >
        <DropdownMenuItem
          onSelect={() => {
            isRenamePendingRef.current = true;
          }}
        >
          Rename
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <HistoryItems />
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void actions.duplicateDiagram(diagramId)}>
          Duplicate
        </DropdownMenuItem>
        <DropdownMenuItem
          variant="destructive"
          onSelect={() => void actions.deleteDiagram(diagramId)}
        >
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
