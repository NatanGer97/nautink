import { useEffect } from 'react';

import { useCanvasSelectionStore } from '../edit/selection/canvas-selection.ts';
import { useUiStore } from '../state/ui-store.ts';

import type { CanvasSelection } from '../edit/selection/canvas-selection.ts';
import type { UiState } from '../state/ui-store.ts';

function isSameSelection(a: CanvasSelection, b: CanvasSelection): boolean {
  const isSameLength: boolean = a.items.length === b.items.length;
  const hasSameIds: boolean = a.items.every((item, index) => item.id === b.items[index]?.id);
  return a.diagramId === b.diagramId && isSameLength && hasSameIds;
}

function showDetailsFor(selection: CanvasSelection, previous: CanvasSelection): void {
  const ui: UiState = useUiStore.getState();
  const isNewSelection: boolean =
    selection.items.length > 0 && !isSameSelection(selection, previous);
  if (isNewSelection && ui.rightPanel === 'agent') {
    ui.setRightPanel('details');
  }
}

/** Selecting shapes turns the open Agent tab to Details. The history stays: it may show a version. */
export function useDetailsOnSelection(): void {
  useEffect(() => useCanvasSelectionStore.subscribe(showDetailsFor), []);
}
