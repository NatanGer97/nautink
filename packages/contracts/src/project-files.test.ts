import { describe, expect, it } from 'vitest';

import {
  folderEventSchema,
  projectFileConflictSchema,
  projectFileContentSchema,
  projectFileListSchema,
  projectFolderRequestSchema,
  projectFolderResponseSchema,
  projectPathSchema,
  writeProjectFileRequestSchema,
  writeProjectFileResponseSchema,
} from './project-files.ts';
import { createSseStreamDecoder, encodeSseEvent } from './sse.ts';

import type { FolderEvent } from './project-files.ts';

describe('projectPathSchema', () => {
  it.each(['a.md', 'docs/plan/acme/architecture.mmd', 'NOTES.MD', 'x.y/z.md'])(
    'accepts %s',
    (path) => {
      expect(projectPathSchema.safeParse(path).success).toBe(true);
    },
  );

  it.each([
    '',
    '/abs.md',
    '../up.md',
    'a/../b.md',
    'a/./b.md',
    'a//b.md',
    'a\\b.md',
    'a\0.md',
    'image.png',
    'notes.md.txt',
    `${'a'.repeat(600)}.md`,
  ])('refuses %j', (path) => {
    expect(projectPathSchema.safeParse(path).success).toBe(false);
  });

  it('says why a path with .. is refused', () => {
    const result = projectPathSchema.safeParse('../x.md');
    expect(result.error?.issues[0]?.message).toBe(
      'Use a path relative to the project folder, without ..',
    );
  });
});

describe('folder request and response', () => {
  it('trims a chosen path and accepts null', () => {
    expect(projectFolderRequestSchema.parse({ path: ' ~/dev/app ' })).toEqual({
      path: '~/dev/app',
    });
    expect(projectFolderRequestSchema.parse({ path: null })).toEqual({ path: null });
    expect(projectFolderRequestSchema.safeParse({ path: '  ' }).success).toBe(false);
    expect(projectFolderResponseSchema.parse({ folder: null })).toEqual({ folder: null });
  });
});

describe('file schemas', () => {
  it('parse the list, content, write and conflict bodies', () => {
    const list = { folder: '/f', files: [{ path: 'a.md', size: 3, modifiedAt: 1 }] };
    expect(projectFileListSchema.parse(list)).toEqual(list);
    const content = { path: 'a.md', text: 'x', hash: 'h' };
    expect(projectFileContentSchema.parse(content)).toEqual(content);
    const write = { path: 'a.md', text: 'x', baseHash: null };
    expect(writeProjectFileRequestSchema.parse(write)).toEqual(write);
    expect(writeProjectFileRequestSchema.safeParse({ ...write, path: '../a.md' }).success).toBe(
      false,
    );
    expect(writeProjectFileResponseSchema.parse({ path: 'a.md', hash: 'h' })).toEqual({
      path: 'a.md',
      hash: 'h',
    });
    const conflict = { error: 'changed', path: 'a.md', currentHash: null };
    expect(projectFileConflictSchema.parse(conflict)).toEqual(conflict);
  });
});

describe('folder events over SSE', () => {
  it('round-trip through frames', () => {
    const events: FolderEvent[] = [
      { type: 'change', path: 'a.md' },
      { type: 'folder', folder: '/f' },
      { type: 'folder', folder: null },
    ];
    const decoder = createSseStreamDecoder(folderEventSchema);
    expect(decoder.push(events.map(encodeSseEvent).join(''))).toEqual(events);
  });

  it('refuses an unknown event', () => {
    const decoder = createSseStreamDecoder(folderEventSchema);
    expect(() => decoder.push('event: other\ndata: {}\n\n')).toThrow();
  });
});
