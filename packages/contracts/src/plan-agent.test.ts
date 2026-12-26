import { describe, expect, it } from 'vitest';

import {
  answerRequestSchema,
  askQuestionRequestSchema,
  planRoute,
  setPhaseRequestSchema,
  stepRequestSchema,
} from './plan-agent.ts';

describe('plan agent requests', () => {
  it('reads one-line questions, answers and steps', () => {
    const ask = { agent: 'claude', text: 'Seats?', choices: ['yes'] };
    expect(askQuestionRequestSchema.parse(ask)).toEqual(ask);
    expect(
      askQuestionRequestSchema.safeParse({ ...ask, text: 'a\nb' }).error?.issues[0]?.message,
    ).toBe('Ask in one line.');
    expect(answerRequestSchema.parse({ answer: ' yes ' })).toEqual({ answer: 'yes' });
    expect(answerRequestSchema.safeParse({ answer: ' ' }).error?.issues[0]?.message).toBe(
      'Write an answer.',
    );
    expect(stepRequestSchema.safeParse({ agent: 'c', text: '' }).success).toBe(false);
    expect(setPhaseRequestSchema.safeParse({ phase: 'later' }).success).toBe(false);
  });

  it("builds a plan's route URLs", () => {
    expect(planRoute('a')).toBe('/api/plans/a');
    expect(planRoute('a', 'questions', 'x y')).toBe('/api/plans/a/questions/x%20y');
  });
});
