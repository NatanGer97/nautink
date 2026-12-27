import { useUiStore } from '../state/ui-store.ts';

/** True while the canvas shows the floating prompt bar (M3, M7): no tab of the right panel shows the message box. */
export function useIsPromptBarShown(): boolean {
  return useUiStore((state) => state.rightPanel === null || state.rightPanel === 'history');
}
