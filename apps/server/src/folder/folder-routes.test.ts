import {
  folderEventSchema,
  projectFileConflictSchema,
  projectFileContentSchema,
  projectFileListSchema,
} from '@nautink/contracts/project-files';
import { createSseStreamDecoder } from '@nautink/contracts/sse';
import { mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { hashText } from './folder-files.ts';
import { makeTempDir, postJson, readError, startTestServer } from '../../tests/test-server.ts';

import type { TestServer } from '../../tests/test-server.ts';
import type { FolderEvent } from '@nautink/contracts/project-files';

let home: string;
let project: string;
let server: TestServer;

beforeEach(async () => {
  home = await makeTempDir('home');
  project = path.join(home, 'dev', 'app', 'docs');
  await mkdir(project, { recursive: true });
  server = await startTestServer({ homeDir: home });
});

afterEach(async () => {
  await server.close();
});

async function chooseProject(): Promise<void> {
  const response = await postJson(`${server.url}/api/folder`, { path: project });
  expect(await response.json()).toEqual({ folder: project });
}

async function put(body: unknown, headers: Record<string, string> = {}): Promise<Response> {
  return fetch(`${server.url}/api/files/content`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

describe('/api/folder', () => {
  it('starts with no folder, then keeps the chosen one', async () => {
    expect(await (await fetch(`${server.url}/api/folder`)).json()).toEqual({ folder: null });
    await chooseProject();
    expect(await (await fetch(`${server.url}/api/folder`)).json()).toEqual({ folder: project });
  });

  it('clears the folder with null', async () => {
    await chooseProject();
    const response = await postJson(`${server.url}/api/folder`, { path: null });
    expect(await response.json()).toEqual({ folder: null });
  });

  it('refuses a folder outside home and a bad body', async () => {
    const outside = await postJson(`${server.url}/api/folder`, { path: '/' });
    expect(outside.status).toBe(400);
    expect(await readError(outside)).toMatch(/inside your home folder/);
    const bad = await postJson(`${server.url}/api/folder`, { path: 3 });
    expect(bad.status).toBe(400);
    expect(await readError(bad)).toMatch(/^Invalid request body: path:/);
  });

  it('refuses a request a browser sent from another site', async () => {
    const response = await fetch(`${server.url}/api/folder`, {
      headers: { Origin: 'https://evil.example' },
    });
    expect(response.status).toBe(403);
    const malformed = await fetch(`${server.url}/api/folder`, { headers: { Origin: 'null' } });
    expect(malformed.status).toBe(403);
  });

  it('accepts a request from its own origin, and from the dev server on another local port', async () => {
    const response = await fetch(`${server.url}/api/folder`, { headers: { Origin: server.url } });
    expect(response.status).toBe(200);
    const dev = await fetch(`${server.url}/api/folder`, {
      headers: { Origin: 'http://localhost:5190' },
    });
    expect(dev.status).toBe(200);
  });
});

describe('/api/files', () => {
  it('needs a folder first', async () => {
    const response = await fetch(`${server.url}/api/files`);
    expect(response.status).toBe(400);
    expect(await readError(response)).toBe('No project folder is chosen.');
  });

  it('answers 500 when the folder went away', async () => {
    await chooseProject();
    await rm(project, { recursive: true });
    const response = await fetch(`${server.url}/api/files`);
    expect(response.status).toBe(500);
  });

  it('lists the folder files', async () => {
    await writeFile(path.join(project, 'a.mmd'), 'flowchart TD');
    await chooseProject();
    const list = projectFileListSchema.parse(await (await fetch(`${server.url}/api/files`)).json());
    expect(list.folder).toBe(project);
    expect(list.files.map((file) => file.path)).toEqual(['a.mmd']);
  });
});

describe('/api/files/content', () => {
  it('reads a file', async () => {
    await writeFile(path.join(project, 'a.md'), '# A');
    await chooseProject();
    const response = await fetch(`${server.url}/api/files/content?path=a.md`);
    expect(projectFileContentSchema.parse(await response.json())).toEqual({
      path: 'a.md',
      text: '# A',
      hash: hashText('# A'),
    });
  });

  it('answers 404 for a missing file and 400 for a bad path', async () => {
    await chooseProject();
    const missing = await fetch(`${server.url}/api/files/content?path=nope.md`);
    expect(missing.status).toBe(404);
    expect(await readError(missing)).toBe('File not found: nope.md');
    const bad = await fetch(`${server.url}/api/files/content?path=../x.md`);
    expect(bad.status).toBe(400);
    expect(await readError(bad)).toBe(
      'Invalid path: Use a path relative to the project folder, without ..',
    );
    const none = await fetch(`${server.url}/api/files/content`);
    expect(none.status).toBe(400);
  });

  it('writes a file and answers with its new hash', async () => {
    await chooseProject();
    const response = await put({ path: 'plan/x.mmd', text: 'flowchart LR', baseHash: null });
    expect(await response.json()).toEqual({ path: 'plan/x.mmd', hash: hashText('flowchart LR') });
    expect(await readFile(path.join(project, 'plan', 'x.mmd'), 'utf8')).toBe('flowchart LR');
  });

  it('answers 409 with the current hash when the file changed', async () => {
    await writeFile(path.join(project, 'a.md'), 'theirs');
    await chooseProject();
    const response = await put({ path: 'a.md', text: 'mine', baseHash: hashText('old') });
    expect(response.status).toBe(409);
    expect(projectFileConflictSchema.parse(await response.json())).toEqual({
      error: 'a.md changed on disk since you opened it.',
      path: 'a.md',
      currentHash: hashText('theirs'),
    });
  });

  it('refuses a write through a symlink that leads out', async () => {
    const outside = await makeTempDir('outside');
    await symlink(outside, path.join(project, 'escape'));
    await chooseProject();
    const response = await put({ path: 'escape/x.md', text: '', baseHash: null });
    expect(response.status).toBe(400);
    expect(await readError(response)).toBe('Path leads outside the project folder: escape/x.md');
  });

  it('refuses a bad write body and a write with no folder', async () => {
    const noFolder = await put({ path: 'a.md', text: '', baseHash: null });
    expect(noFolder.status).toBe(400);
    await chooseProject();
    const bad = await put({ path: '../a.md', text: '', baseHash: null });
    expect(bad.status).toBe(400);
    expect(await readError(bad)).toMatch(/^Invalid request body: path:/);
  });
});

async function readUntilChange(response: Response): Promise<FolderEvent[]> {
  const decoder = createSseStreamDecoder(folderEventSchema);
  const text = new TextDecoder();
  const events: FolderEvent[] = [];
  for await (const chunk of response.body as AsyncIterable<Uint8Array>) {
    events.push(...decoder.push(text.decode(chunk, { stream: true })));
    if (events.some((event) => event.type === 'change')) {
      break;
    }
  }
  return events;
}

describe('/api/files/events', () => {
  it('streams file changes', async () => {
    await chooseProject();
    const controller = new AbortController();
    const response = await fetch(`${server.url}/api/files/events`, { signal: controller.signal });
    expect(response.headers.get('content-type')).toBe('text/event-stream');
    await writeFile(path.join(project, 'live.md'), 'x');
    expect(await readUntilChange(response)).toContainEqual({ type: 'change', path: 'live.md' });
    controller.abort();
  });
});
