import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { PlanEvents, PlanHub, ProposalStore } from './plan-hub.ts';
import { makeTempDir } from '../../tests/test-server.ts';

describe('ProposalStore', () => {
  it('refuses to wait for or settle a proposal it does not have', async () => {
    const store: ProposalStore = new ProposalStore(new PlanEvents());
    await expect(store.wait('nope', 0)).rejects.toThrow('No proposal nope.');
    expect(() => store.settle('nope', { status: 'rejected' })).toThrow('No proposal nope.');
  });

  it('finds a proposal only under its own plan', () => {
    const store: ProposalStore = new ProposalStore(new PlanEvents());
    const created = store.create('a', { agent: 'claude', summary: 's', operations: [] }, []);
    expect(store.get('a', created.id)).toBe(created);
    expect(store.get('b', created.id)).toBeNull();
  });
});

describe('RepoTrust', () => {
  it('reads the trusted repos, ignores a broken file, and revokes a repo', async () => {
    const home: string = await makeTempDir('trust');
    await mkdir(path.join(home, '.nautink'));
    await writeFile(path.join(home, '.nautink', 'trusted-repos.json'), '{"repos":["/r"]}');
    const hub: PlanHub = new PlanHub(home);
    expect(hub.trust.isTrusted('/r')).toBe(true);
    hub.trust.decide('/r', false);
    expect(new PlanHub(home).trust.isTrusted('/r')).toBe(false);
    await writeFile(path.join(home, '.nautink', 'trusted-repos.json'), 'nope');
    expect(new PlanHub(home).trust.state()).toEqual({ trusted: [], pending: [] });
  });
});
