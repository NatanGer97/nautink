import { encodeSseEvent } from '@nautink/contracts/sse';
import { describe, expect, it, vi } from 'vitest';

import {
  fetchProjectFolder,
  followFolderEvents,
  listProjectFiles,
  readProjectFile,
  saveProjectFolder,
  writeProjectFile,
} from './project-client.ts';

import type { FetchLike } from './project-client.ts';
import type { FolderEvent } from '@nautink/contracts/project-files';

function answer(body: unknown, status: number = 200): FetchLike {
  return vi.fn<FetchLike>(async () =>
    Promise.resolve(new Response(JSON.stringify(body), { status })),
  );
}

describe('folder setting', () => {
  it('reads and saves the folder', async () => {
    expect(await fetchProjectFolder(answer({ folder: '/p' }))).toBe('/p');
    const save = answer({ folder: '/q' });
    expect(await saveProjectFolder(' /q ', save)).toBe('/q');
    expect(vi.mocked(save).mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ path: '/q' }));
    expect(await saveProjectFolder(null, answer({ folder: null }))).toBeNull();
  });

  it('refuses an empty path and shows the server’s error', async () => {
    await expect(saveProjectFolder('  ', answer({}))).rejects.toThrow(
      'Enter the path of a folder.',
    );
    await expect(
      saveProjectFolder('/x', answer({ error: 'Folder not found: /x' }, 400)),
    ).rejects.toThrow('Folder not found: /x');
    await expect(fetchProjectFolder(answer('oops', 500))).rejects.toThrow(
      'The server answered 500 for /api/folder.',
    );
    const notJson: FetchLike = async () => Promise.resolve(new Response('<html>', { status: 502 }));
    await expect(fetchProjectFolder(notJson)).rejects.toThrow('The server answered 502');
  });
});

describe('files', () => {
  it('lists, reads and treats a missing file as null', async () => {
    const list = { folder: '/p', files: [{ path: 'a.md', size: 1, modifiedAt: 2 }] };
    expect((await listProjectFiles(answer(list))).files).toHaveLength(1);
    const read = answer({ path: 'a b.md', text: 'x', hash: 'h' });
    expect((await readProjectFile('a b.md', read))?.text).toBe('x');
    expect(vi.mocked(read).mock.calls[0]?.[0]).toBe('/api/files/content?path=a%20b.md');
    expect(await readProjectFile('gone.md', answer({ error: 'File not found' }, 404))).toBeNull();
  });

  it('writes, or reports a conflict', async () => {
    const request = { path: 'a.md', text: 'x', baseHash: null };
    expect(await writeProjectFile(request, answer({ path: 'a.md', hash: 'h2' }))).toEqual({
      kind: 'written',
      hash: 'h2',
    });
    const conflict = { error: 'a.md changed', path: 'a.md', currentHash: 'h3' };
    expect(await writeProjectFile(request, answer(conflict, 409))).toEqual({
      kind: 'conflict',
      currentHash: 'h3',
    });
  });
});

describe('followFolderEvents', () => {
  it('passes each event on until the stream ends', async () => {
    const sent: FolderEvent[] = [
      { type: 'change', path: 'a.md' },
      { type: 'folder', folder: null },
    ];
    const body: string = sent.map((event) => encodeSseEvent(event)).join('');
    const events: FolderEvent[] = [];
    await followFolderEvents(
      new AbortController().signal,
      (event) => {
        events.push(event);
      },
      async () => Promise.resolve(new Response(body)),
    );
    expect(events).toEqual([
      { type: 'change', path: 'a.md' },
      { type: 'folder', folder: null },
    ]);
  });

  it('throws on a failed request, and ends quietly when aborted', async () => {
    const onEvent = vi.fn();
    await expect(
      followFolderEvents(
        new AbortController().signal,
        onEvent,
        answer({ error: 'No folder' }, 400),
      ),
    ).rejects.toThrow('No folder');
    const controller: AbortController = new AbortController();
    controller.abort();
    await followFolderEvents(controller.signal, onEvent, async () =>
      Promise.reject(new DOMException('Aborted', 'AbortError')),
    );
    expect(onEvent).not.toHaveBeenCalled();
  });
});
