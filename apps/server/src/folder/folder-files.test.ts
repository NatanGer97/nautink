import { mkdir, readFile, readdir, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  MAX_LISTED_FILES,
  MAX_PROJECT_FILE_BYTES,
  ProjectFileConflictError,
  ProjectFileNotFoundError,
  hashText,
  listProjectFiles,
  readProjectFile,
  writeProjectFile,
} from './folder-files.ts';
import { ProjectPathError, resolveInsideFolder } from './folder-paths.ts';
import { makeTempDir } from '../../tests/test-server.ts';

let root: string;
let outside: string;

beforeEach(async () => {
  root = await makeTempDir('folder');
  outside = await makeTempDir('outside');
});

async function put(relative: string, text: string): Promise<void> {
  await mkdir(path.dirname(path.join(root, relative)), { recursive: true });
  await writeFile(path.join(root, relative), text);
}

describe('listProjectFiles', () => {
  it('lists .md and .mmd files in subfolders, sorted, and skips the rest', async () => {
    await put('b.mmd', 'flowchart TD');
    await put('docs/a.md', '# A');
    await put('docs/image.png', 'x');
    await put('.git/c.md', 'hidden');
    await put('node_modules/pkg/readme.md', 'dep');
    await symlink(outside, path.join(root, 'link'));
    const files = await listProjectFiles(root);
    expect(files.map((file) => file.path)).toEqual(['b.mmd', 'docs/a.md']);
    expect(files[0]).toMatchObject({ size: 12 });
    expect(files[0]?.modifiedAt).toBeGreaterThan(0);
  });

  it('stops at the deepest walked folder', async () => {
    await put('1/2/3/4/5/6/7/8/9/deep.md', 'x');
    await put('1/2/3/4/5/6/7/8/ok.md', 'x');
    expect((await listProjectFiles(root)).map((file) => file.path)).toEqual([
      '1/2/3/4/5/6/7/8/ok.md',
    ]);
  });

  it('stops at the most listed files', async () => {
    await Promise.all(
      Array.from({ length: MAX_LISTED_FILES + 2 }, async (...[, index]) =>
        put(`f${String(index)}.md`, ''),
      ),
    );
    expect(await listProjectFiles(root)).toHaveLength(MAX_LISTED_FILES);
  });
});

describe('resolveInsideFolder', () => {
  it('refuses a path that resolves outside', async () => {
    await expect(resolveInsideFolder(root, '../x.md')).rejects.toThrow(ProjectPathError);
  });

  it('refuses a path through a symlinked folder that leads out', async () => {
    await symlink(outside, path.join(root, 'escape'));
    await expect(resolveInsideFolder(root, 'escape/new/x.md')).rejects.toThrow(
      'Path leads outside the project folder: escape/new/x.md',
    );
  });

  it('refuses a symlinked file', async () => {
    await writeFile(path.join(outside, 'secret.md'), 'x');
    await symlink(path.join(outside, 'secret.md'), path.join(root, 'secret.md'));
    await expect(resolveInsideFolder(root, 'secret.md')).rejects.toThrow(
      'Symlinks are not opened: secret.md',
    );
  });

  it('accepts a new file in folders that do not exist yet', async () => {
    expect(await resolveInsideFolder(root, 'a/b/c.md')).toBe(path.join(root, 'a', 'b', 'c.md'));
  });
});

describe('readProjectFile', () => {
  it('returns the text and its hash', async () => {
    await put('a.md', 'hello');
    expect(await readProjectFile(root, 'a.md')).toEqual({
      path: 'a.md',
      text: 'hello',
      hash: hashText('hello'),
    });
  });

  it('throws not found for a missing file', async () => {
    await expect(readProjectFile(root, 'missing.md')).rejects.toThrow(ProjectFileNotFoundError);
  });

  it('refuses a folder with a file name', async () => {
    await mkdir(path.join(root, 'dir.md'));
    await expect(readProjectFile(root, 'dir.md')).rejects.toThrow(/^Not a file: /);
  });

  it('refuses a file over the size limit', async () => {
    await put('big.md', 'x'.repeat(MAX_PROJECT_FILE_BYTES + 1));
    await expect(readProjectFile(root, 'big.md')).rejects.toThrow(/too large/);
  });
});

describe('writeProjectFile', () => {
  it('creates a new file and its folders when baseHash is null', async () => {
    const hash = await writeProjectFile({ root, path: 'plan/x.md', text: 'new', baseHash: null });
    expect(hash).toBe(hashText('new'));
    expect(await readFile(path.join(root, 'plan', 'x.md'), 'utf8')).toBe('new');
    expect(await readdir(path.join(root, 'plan'))).toEqual(['x.md']);
  });

  it('overwrites a file that still has the base text', async () => {
    await put('a.md', 'old');
    await writeProjectFile({ root, path: 'a.md', text: 'new', baseHash: hashText('old') });
    expect(await readFile(path.join(root, 'a.md'), 'utf8')).toBe('new');
  });

  it('refuses to overwrite a file that changed on disk', async () => {
    await put('a.md', 'theirs');
    const write = writeProjectFile({ root, path: 'a.md', text: 'mine', baseHash: hashText('old') });
    await expect(write).rejects.toThrow('a.md changed on disk since you opened it.');
    await expect(write).rejects.toMatchObject({ currentHash: hashText('theirs') });
  });

  it('refuses to create a file that already exists', async () => {
    await put('a.md', 'x');
    await expect(
      writeProjectFile({ root, path: 'a.md', text: 'y', baseHash: null }),
    ).rejects.toThrow(ProjectFileConflictError);
  });

  it('reports a file deleted since it was opened', async () => {
    const write = writeProjectFile({ root, path: 'gone.md', text: 'y', baseHash: hashText('x') });
    await expect(write).rejects.toThrow('gone.md was deleted since you opened it.');
    await expect(write).rejects.toMatchObject({ currentHash: null });
  });
});
