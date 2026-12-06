import { create } from 'zustand';

import type { StoreApi, UseBoundStore } from 'zustand';

/** Why a diagram and its file disagree: both changed, or the file (or its block) is gone. */
export type FileConflictKind = 'changed' | 'deleted';

export interface FileConflict {
  diagramId: string;
  path: string;
  kind: FileConflictKind;
}

export interface ConflictState {
  /** Open conflicts, oldest first. The dialog shows the first. */
  conflicts: readonly FileConflict[];
  add: (conflict: FileConflict) => void;
  remove: (diagramId: string) => void;
  has: (diagramId: string) => boolean;
}

/** Diagrams whose file changed on disk while they had changes of their own (ADR-004). */
export const useConflictStore: UseBoundStore<StoreApi<ConflictState>> = create<ConflictState>()(
  (set, get) => ({
    conflicts: [],
    add: (conflict: FileConflict): void => {
      set((state) => ({
        conflicts: [
          ...state.conflicts.filter((item) => item.diagramId !== conflict.diagramId),
          conflict,
        ],
      }));
    },
    remove: (diagramId: string): void => {
      set((state) => ({
        conflicts: state.conflicts.filter((item) => item.diagramId !== diagramId),
      }));
    },
    has: (diagramId: string): boolean =>
      get().conflicts.some((item) => item.diagramId === diagramId),
  }),
);

/** No open conflicts. For tests. */
export function resetConflictState(): void {
  useConflictStore.setState({ conflicts: [] });
}
