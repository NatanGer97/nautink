import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  DecisionError,
  adrFileName,
  adrLabel,
  decisionAdr,
  nextAdrNumber,
  renderAdr,
} from './adr.ts';
import { applyOperations } from './apply-operations.ts';
import { readPlan } from './read-plan.ts';
import { writePlanChanges } from './write-plan.ts';

import type { AdrContent } from './adr.ts';
import type { Plan } from '@nautink/contracts/plan';

const FIXTURE: string = path.join(import.meta.dirname, '..', 'fixtures', 'team-workspaces');

function fixtureFiles(): Map<string, string> {
  return new Map(
    readdirSync(FIXTURE).map((name: string) => [
      name,
      readFileSync(path.join(FIXTURE, name), 'utf8'),
    ]),
  );
}

const WHERE = { number: 13, date: '2026-12-05', planPath: '../plan/team-workspaces/plan.md' };

describe('decisions as ADRs', () => {
  it('numbers and names an ADR', () => {
    expect(nextAdrNumber(['000-template.md', '004-folders.md', 'README.md', '012-x.md'])).toBe(13);
    expect(nextAdrNumber([])).toBe(1);
    expect(adrLabel(7)).toBe('ADR-007');
    expect(adrFileName(13, 'B · Schema per team!')).toBe('013-b-schema-per-team.md');
    expect(adrFileName(2, '···')).toBe('002-decision.md');
  });

  it('writes the default ADR for a chosen option, with the plan as its context', () => {
    const plan: Plan = readPlan('team-workspaces', fixtureFiles()).plan;
    const content: AdrContent = decisionAdr(plan, 'o2', WHERE);
    const text: string = renderAdr(content, null);
    expect(text.split('\n').slice(0, 3)).toEqual([
      '# ADR-013: B · Schema per team <!-- nautink:item dec-o2 -->',
      '- **Status:** Proposed',
      '- **Date:** 2026-12-05',
    ]);
    expect(text).toContain('From the plan [Team workspaces](../plan/team-workspaces/plan.md)');
    expect(text).toContain('Options considered:\n- A · Row-level tenancy');
    expect(text).toContain('## Decision\nChosen: B · Schema per team.');
  });

  it('fills the repo template, keeping sections it does not know', () => {
    const template: string = [
      '# ADR-XXX: Title',
      '- **Status:** Proposed | Accepted',
      '- **Date:** YYYY-MM-DD',
      '',
      '## Context',
      'Why.',
      '## Decision',
      '## Alternatives',
      'Keep this.',
      '## Consequences',
    ].join('\n');
    const content: AdrContent = {
      number: 1,
      id: 'dec-o1',
      title: 'Pick A',
      date: '2026-01-02',
      context: 'Ctx',
      decision: 'Dec',
      consequences: 'Con',
    };
    expect(renderAdr(content, template)).toBe(
      [
        '# ADR-001: Pick A <!-- nautink:item dec-o1 -->',
        '- **Status:** Proposed',
        '- **Date:** 2026-01-02',
        '',
        '## Context',
        'Ctx',
        '',
        '## Decision',
        'Dec',
        '',
        '## Alternatives',
        'Keep this.',
        '## Consequences',
        'Con',
        '',
      ].join('\n'),
    );
  });

  it('refuses an item that is not an option, or an option already decided', () => {
    const plan: Plan = readPlan('team-workspaces', fixtureFiles()).plan;
    expect(() => decisionAdr(plan, 't1', WHERE)).toThrow(DecisionError);
    expect(() => decisionAdr(plan, 'o1', WHERE)).toThrow(
      'A · Row-level tenancy is already recorded in ADR-012.',
    );
    const bare: Plan = applyOperations(plan, [
      {
        op: 'add',
        item: { kind: 'option', group: null, title: 'Lone', status: 'open', pros: [], cons: [] },
      },
    ]).plan;
    const lone = bare.items.find((item) => item.kind === 'option' && item.title === 'Lone');
    const noProblem: Plan = {
      ...bare,
      items: bare.items.filter((item) => item.id !== 's-problem'),
    };
    const text: string = renderAdr(decisionAdr(noProblem, String(lone?.id), WHERE), null);
    expect(text).toContain('## Consequences\nNone written yet.');
    expect(text).not.toContain('Options considered');
  });

  it('writes the chosen status and its ADR back to options.md', () => {
    const files: Map<string, string> = fixtureFiles();
    const read = readPlan('team-workspaces', files);
    const after: Plan = applyOperations(read.plan, [
      { op: 'change', id: 'o2', set: { status: 'chosen', decision: 'ADR-013' } },
    ]).plan;
    const options: string | null | undefined = writePlanChanges(files, read, after).get(
      'options.md',
    );
    expect(options).toContain('Status: chosen, see ADR-013');
  });
});
