import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useProjectStore } from './project-store.ts';

let folder: string | null = null;
let isListBroken: boolean = false;

function serve(input: string, init?: RequestInit): Response {
  if (input === '/api/folder' && init?.method === 'POST') {
    const { path } = JSON.parse(init.body as string) as { path: string | null };
    if (path === '/missing') {
      return new Response(JSON.stringify({ error: 'Folder not found: /missing' }), { status: 400 });
    }
    folder = path;
  }
  if (input === '/api/folder') {
    return new Response(JSON.stringify({ folder }));
  }
  if (input === '/api/files' && !isListBroken) {
    const files = [{ path: 'a.md', size: 1, modifiedAt: 1 }];
    return new Response(JSON.stringify({ folder, files }));
  }
  return new Response(JSON.stringify({ error: 'Broken' }), { status: 500 });
}

beforeEach(() => {
  folder = null;
  isListBroken = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => Promise.resolve(serve(input, init))),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('project store', () => {
  it('loads no folder and no files', async () => {
    await useProjectStore.getState().load();
    expect(useProjectStore.getState()).toMatchObject({ folder: null, status: 'ready', files: [] });
  });

  it('saves a folder and lists its files, then clears it', async () => {
    expect(await useProjectStore.getState().save('/p')).toBe(true);
    expect(useProjectStore.getState().folder).toBe('/p');
    expect(useProjectStore.getState().files.map((file) => file.path)).toEqual(['a.md']);
    expect(await useProjectStore.getState().save(null)).toBe(true);
    expect(useProjectStore.getState().files).toEqual([]);
  });

  it('keeps the save error for the form, until cleared', async () => {
    expect(await useProjectStore.getState().save('/missing')).toBe(false);
    expect(useProjectStore.getState().saveError).toBe('Folder not found: /missing');
    useProjectStore.getState().clearSaveError();
    expect(useProjectStore.getState().saveError).toBeNull();
  });

  it('shows why the files could not be listed', async () => {
    folder = '/p';
    isListBroken = true;
    await useProjectStore.getState().load();
    expect(useProjectStore.getState().filesError).toBe('Broken');
  });

  it('marks the setting unreadable when the server is down', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))),
    );
    await useProjectStore.getState().load();
    expect(useProjectStore.getState().status).toBe('error');
  });

  it('follows a folder chosen elsewhere', async () => {
    folder = '/elsewhere';
    useProjectStore.getState().folderChanged('/elsewhere');
    await vi.waitFor(() => {
      expect(useProjectStore.getState().files).toHaveLength(1);
    });
    useProjectStore.getState().folderChanged('/elsewhere');
    expect(useProjectStore.getState().folder).toBe('/elsewhere');
  });
});
