import { describe, expect, it } from 'vitest';

import { MarkdownLinkError, relinkMarkdown } from './markdown-links.ts';

const FROM: string = 'docs/plan/team-workspaces/';

describe('relinkMarkdown', () => {
  it('points relative links at the same files from another folder', () => {
    const text: string = [
      'See [the ADR](decisions/001-pick.md) and ![flow](./flow.mmd "Flow").',
      'Also [docs](../../adr/002-x.md#why) and [here](<./plan.md>).',
      '[ref]: tasks.md?raw=1 "Tasks"',
    ].join('\n');
    expect(relinkMarkdown(text, FROM, 'docs/plans/')).toBe(
      [
        'See [the ADR](../plan/team-workspaces/decisions/001-pick.md) and ![flow](../plan/team-workspaces/flow.mmd "Flow").',
        'Also [docs](../adr/002-x.md#why) and [here](<../plan/team-workspaces/plan.md>).',
        '[ref]: ../plan/team-workspaces/tasks.md?raw=1 "Tasks"',
      ].join('\n'),
    );
  });

  it('writes repo paths for the repo root and URLs for a URL base', () => {
    const text: string = '[a](decisions/001.md) [b](./) [c](../team-workspaces/)';
    expect(relinkMarkdown(text, FROM, '')).toBe(
      '[a](docs/plan/team-workspaces/decisions/001.md) [b](docs/plan/team-workspaces/) [c](docs/plan/team-workspaces/)',
    );
    expect(
      relinkMarkdown('[a](decisions/001.md)', FROM, 'https://github.com/acme/app/blob/HEAD/'),
    ).toBe('[a](https://github.com/acme/app/blob/HEAD/docs/plan/team-workspaces/decisions/001.md)');
    expect(relinkMarkdown('[same](./)', FROM, FROM)).toBe('[same](./)');
  });

  it('leaves absolute links, anchors and code alone', () => {
    const text: string = [
      '[web](https://x.test/a) [mail](mailto:a@x.test) [top](#problem) [root](/docs/a.md) [none]()',
      'Inline `[a](b.md)` stays, [c](c.md) moves.',
      '```md',
      '[a](b.md)',
      '````',
      '```',
      '~~~',
      '[a](b.md)',
      '~~~',
    ].join('\n');
    expect(relinkMarkdown(text, FROM, '')).toBe(text.replace('[c](c.md)', `[c](${FROM}c.md)`));
  });

  it('refuses a link that leaves the repo', () => {
    expect(() => relinkMarkdown('[x](../../../../etc/passwd)', FROM, '')).toThrow(
      new MarkdownLinkError(
        'The link ../../../../etc/passwd in docs/plan/team-workspaces/ points outside the repo.',
      ),
    );
  });
});
