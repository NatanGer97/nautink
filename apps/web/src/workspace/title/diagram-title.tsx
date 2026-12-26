import { cn } from '@nautink/ui/lib/utils';
import { useEffect, useState } from 'react';

import { InlineRenameInput } from './inline-rename-input.tsx';
import { SAVE_STATE_LABELS } from './save-state-label.ts';
import { TitleMenu } from './title-menu.tsx';
import { displayTitle } from '../text.ts';
import { useActiveDiagram, useSaveState, useWorkspaceStore } from '../use-workspace.ts';

import type { SaveState } from '../store/autosave.ts';
import type { Diagram } from '@nautink/storage/records';
import type { ReactElement } from 'react';

/** Opens the rename field when ⌘K "Rename diagram" asks for it. */
function useTitleRenameRequest(isLoaded: boolean, setEditing: (isEditing: boolean) => void): void {
  const isRequested: boolean = useWorkspaceStore((state) => state.isTitleRenameRequested);
  useEffect(() => {
    if (isRequested && isLoaded) {
      setEditing(true);
      useWorkspaceStore.getState().takeTitleRenameRequest();
    }
  }, [isRequested, isLoaded, setEditing]);
}

/**
 * The open diagram's title in the top bar and its menu. Rename (there or in ⌘K) edits it in place. Also names the browser tab.
 */
export function DiagramTitle(): ReactElement {
  const diagram: Diagram | undefined = useActiveDiagram();
  const renameDiagram: (id: string, title: string) => void = useWorkspaceStore(
    (state) => state.renameDiagram,
  );
  const [isEditing, setEditing] = useState<boolean>(false);
  const title: string = diagram === undefined ? '' : displayTitle(diagram.title);
  useEffect(() => {
    document.title = title === '' ? 'Nautink' : `${title} · Nautink`;
  }, [title]);
  useTitleRenameRequest(diagram !== undefined, setEditing);
  if (diagram === undefined) {
    return <span className="truncate text-muted-foreground max-md:hidden">Loading…</span>;
  }
  if (isEditing) {
    return (
      <InlineRenameInput
        initialValue={diagram.title}
        label="Diagram title"
        className="w-56 max-md:w-28"
        onCommit={(next) => {
          renameDiagram(diagram.id, next);
          setEditing(false);
        }}
        onCancel={() => {
          setEditing(false);
        }}
      />
    );
  }
  return (
    <TitleMenu
      diagramId={diagram.id}
      title={title}
      onRename={() => {
        setEditing(true);
      }}
    />
  );
}

/** "Saved", "Saving…" or "Not saved" in the top bar. A phone has room only for "Not saved". */
export function SaveStatus(): ReactElement {
  const saveState: SaveState = useSaveState();
  const isError: boolean = saveState === 'error';
  return (
    <span
      className={cn(
        'shrink-0 text-xs',
        isError ? 'text-destructive' : 'text-muted-foreground max-md:hidden',
      )}
      title="Diagrams are saved in this browser"
    >
      {SAVE_STATE_LABELS[saveState]}
    </span>
  );
}
