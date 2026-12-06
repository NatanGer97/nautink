import { useEffect } from 'react';

import { useProjectStore } from './project-store.ts';

async function startProjectSync(signal: AbortSignal): Promise<void> {
  const { runProjectSync } = await import('./project-runtime.ts');
  runProjectSync(signal);
}

/**
 * Project folder mode (ADR-004): loads the folder setting, and while a folder is chosen keeps open
 * diagrams in step with their files and follows changes made on disk.
 */
export function useProjectFolder(): void {
  const folder: string | null = useProjectStore((state) => state.folder);
  useEffect(() => {
    void useProjectStore.getState().load();
  }, []);
  useEffect(() => {
    if (folder === null) {
      return undefined;
    }
    const controller: AbortController = new AbortController();
    void startProjectSync(controller.signal);
    return (): void => {
      controller.abort();
    };
  }, [folder]);
}
