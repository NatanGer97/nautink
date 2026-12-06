import { Button } from '@nautink/ui/components/button';
import { Input } from '@nautink/ui/components/input';
import { useEffect, useRef, useState } from 'react';

import { useProjectStore } from './project-store.ts';

import type { ProjectLoadStatus } from './project-store.ts';
import type { ReactElement, RefObject, SyntheticEvent } from 'react';

interface FolderSummaryProps {
  folder: string | null;
  onChange: () => void;
}

/** The chosen project folder (or None), with Choose folder / Change and Clear. */
function FolderSummary({ folder, onChange }: FolderSummaryProps): ReactElement {
  const isSaving: boolean = useProjectStore((state) => state.isSaving);
  return (
    <div className="flex items-center justify-between gap-2 rounded-track border px-2.5 py-2">
      {folder === null ? (
        <span className="text-faint">None — diagrams live in this browser</span>
      ) : (
        <span
          title={folder}
          className="min-w-0 truncate text-left font-mono text-xs [direction:rtl]"
        >
          <bdi dir="ltr">{folder}</bdi>
        </span>
      )}
      <span className="flex shrink-0 items-center gap-2.5">
        {folder === null ? null : (
          <Button
            variant="link"
            size="xs"
            className="h-auto p-0 text-muted-foreground"
            aria-label="Clear project folder"
            disabled={isSaving}
            onClick={() => void useProjectStore.getState().save(null)}
          >
            Clear
          </Button>
        )}
        <Button
          variant="link"
          size="xs"
          className="h-auto p-0"
          aria-label={folder === null ? 'Choose project folder' : 'Change project folder'}
          onClick={onChange}
        >
          {folder === null ? 'Choose folder' : 'Change'}
        </Button>
      </span>
    </div>
  );
}

interface FolderFormProps {
  initialPath: string;
  onDone: () => void;
}

/** Type or paste a folder path; the server checks it exists and is a folder. */
function FolderForm({ initialPath, onDone }: FolderFormProps): ReactElement {
  const [path, setPath] = useState<string>(initialPath);
  const isSaving: boolean = useProjectStore((state) => state.isSaving);
  const inputRef: RefObject<HTMLInputElement | null> = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.focus();
  }, []);
  const submit = async (event: SyntheticEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (await useProjectStore.getState().save(path)) {
      onDone();
    }
  };
  return (
    <form className="flex flex-col gap-1.5" onSubmit={(event) => void submit(event)}>
      <label htmlFor="settings-project-path" className="sr-only">
        Project folder path
      </label>
      <Input
        id="settings-project-path"
        ref={inputRef}
        value={path}
        placeholder="/Users/you/projects/app"
        autoComplete="off"
        spellCheck={false}
        className="h-8 font-mono text-xs"
        onChange={(event) => {
          setPath(event.target.value);
        }}
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-faint">
          Nautink reads and writes .md and .mmd files here.
        </span>
        <span className="flex gap-1">
          <Button type="button" variant="ghost" size="xs" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" size="xs" disabled={isSaving}>
            {isSaving ? 'Saving…' : 'Save'}
          </Button>
        </span>
      </div>
    </form>
  );
}

/** The project folder (ADR-004): its `.md` and `.mmd` files are the source of truth. */
export function ProjectFolderSetting(): ReactElement {
  const folder: string | null = useProjectStore((state) => state.folder);
  const status: ProjectLoadStatus = useProjectStore((state) => state.status);
  const saveError: string | null = useProjectStore((state) => state.saveError);
  const [isEditing, setEditing] = useState<boolean>(false);
  const stopEditing = (): void => {
    setEditing(false);
    useProjectStore.getState().clearSaveError();
  };
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs text-muted-foreground">Project folder</span>
      {isEditing ? (
        <FolderForm initialPath={folder ?? ''} onDone={stopEditing} />
      ) : (
        <FolderSummary
          folder={folder}
          onChange={() => {
            setEditing(true);
          }}
        />
      )}
      {saveError === null ? null : (
        <p role="alert" className="text-xs text-destructive">
          {saveError}
        </p>
      )}
      {status === 'error' && !isEditing ? (
        <p className="text-xs text-muted-foreground">
          Could not read the project folder from the local server.
        </p>
      ) : null}
    </div>
  );
}
