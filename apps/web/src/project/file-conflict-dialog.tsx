import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@nautink/ui/components/alert-dialog';

import { useConflictStore } from './conflict-store.ts';
import { projectSync } from './project-runtime.ts';
import { OUTLINE_BUTTON_CLASS } from '../shell/button-styles.ts';

import type { FileConflict } from './conflict-store.ts';
import type { ReactElement } from 'react';

interface ConflictText {
  title: string;
  description: string;
  keep: string;
  use: string;
}

/** What the dialog says for each kind of conflict. */
export function conflictText(conflict: FileConflict): ConflictText {
  if (conflict.kind === 'deleted') {
    return {
      title: `${conflict.path} is gone`,
      description:
        'The file, or this diagram’s block in it, was deleted outside Nautink. Write the diagram back, or keep it in this browser only.',
      keep: 'Write it back',
      use: 'Keep in browser only',
    };
  }
  return {
    title: `${conflict.path} changed on disk`,
    description:
      'The file changed outside Nautink while this diagram had changes of its own. Keep yours to write over the file, or use the file’s version.',
    keep: 'Keep mine',
    use: 'Use the file',
  };
}

/** Asks what to do when a diagram and its project file both changed (ADR-004). */
export function FileConflictDialog(): ReactElement | null {
  const conflict: FileConflict | undefined = useConflictStore((state) => state.conflicts[0]);
  if (conflict === undefined) {
    return null;
  }
  const text: ConflictText = conflictText(conflict);
  return (
    <AlertDialog open>
      <AlertDialogContent size="sm" className="rounded-[14px] bg-panel">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-lg break-all">{text.title}</AlertDialogTitle>
          <AlertDialogDescription>{text.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel
            size="sm"
            className={OUTLINE_BUTTON_CLASS}
            onClick={() => void projectSync.useFile(conflict.diagramId)}
          >
            {text.use}
          </AlertDialogCancel>
          <AlertDialogAction
            size="sm"
            onClick={() => void projectSync.keepDiagram(conflict.diagramId)}
          >
            {text.keep}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
