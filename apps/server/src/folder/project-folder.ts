import { watchFolder } from './folder-watch.ts';

import type { FolderWatch } from './folder-watch.ts';
import type { FolderEvent } from '@nautink/contracts/project-files';

type FolderListener = (event: FolderEvent) => void;

/** Thrown when a route needs the project folder and none is chosen. */
export class NoFolderError extends Error {
  override name: string = 'NoFolderError';
}

/**
 * The project folder of ADR-004, kept in memory, and the watch on it. Listeners hear when a file
 * in it changes and when the folder itself is changed or cleared.
 */
export class ProjectFolder {
  private folder: string | null = null;
  private watch: FolderWatch | null = null;
  private readonly listeners: Set<FolderListener> = new Set<FolderListener>();

  get(): string | null {
    return this.folder;
  }

  /** The folder, or a `NoFolderError` when none is chosen. */
  require(): string {
    if (this.folder === null) {
      throw new NoFolderError('No project folder is chosen.');
    }
    return this.folder;
  }

  /** Sets the folder (already resolved and checked), or `null`, and restarts the watch. */
  set(folder: string | null): void {
    this.watch?.close();
    this.watch = null;
    this.folder = folder;
    if (folder !== null && this.listeners.size > 0) {
      this.startWatch(folder);
    }
    this.emit({ type: 'folder', folder });
  }

  /** Adds a listener; the returned function removes it. The watch runs only while someone listens. */
  subscribe(listener: FolderListener): () => void {
    this.listeners.add(listener);
    if (this.watch === null && this.folder !== null) {
      this.startWatch(this.folder);
    }
    return (): void => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) {
        this.watch?.close();
        this.watch = null;
      }
    };
  }

  /** Stops the watch, as on server shutdown. */
  close(): void {
    this.watch?.close();
    this.watch = null;
    this.listeners.clear();
  }

  private startWatch(folder: string): void {
    this.watch = watchFolder(folder, (path: string) => {
      this.emit({ type: 'change', path });
    });
  }

  private emit(event: FolderEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}
