import { watch } from 'node:fs';
import path from 'node:path';

import { isProjectFileName } from './folder-files.ts';

import type { FSWatcher } from 'node:fs';

/** How long changes to the same files gather before one report: editors save in several steps. */
export const WATCH_SETTLE_MS: number = 100;

/** A running watch. `close` stops it. */
export interface FolderWatch {
  close: () => void;
}

function isWatchedPath(relative: string): boolean {
  const parts: string[] = relative.split('/');
  const isHidden: boolean = parts.some((part) => part.startsWith('.') || part === 'node_modules');
  return !isHidden && isProjectFileName(relative);
}

/** Gathers changed paths and reports each once when the settle window ends. */
class ChangeBatcher {
  private readonly paths: Set<string> = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | undefined = undefined;
  private readonly onChange: (relativePath: string) => void;

  constructor(onChange: (relativePath: string) => void) {
    this.onChange = onChange;
  }

  add(relativePath: string): void {
    this.paths.add(relativePath);
    this.timer ??= setTimeout(() => {
      this.report();
    }, WATCH_SETTLE_MS);
  }

  stop(): void {
    clearTimeout(this.timer);
  }

  private report(): void {
    const paths: string[] = [...this.paths].sort();
    this.paths.clear();
    this.timer = undefined;
    paths.forEach(this.onChange);
  }
}

/**
 * Watches the folder and its subfolders for `.md` and `.mmd` changes (ADR-004). `onChange` gets
 * each changed path, relative with `/`, once per settle window.
 */
export function watchFolder(root: string, onChange: (relativePath: string) => void): FolderWatch {
  const batcher: ChangeBatcher = new ChangeBatcher(onChange);
  const watcher: FSWatcher = watch(root, { recursive: true }, (...[, fileName]) => {
    const relative: string = (fileName ?? '').split(path.sep).join('/');
    if (isWatchedPath(relative)) {
      batcher.add(relative);
    }
  });
  return {
    close(): void {
      batcher.stop();
      watcher.close();
    },
  };
}
