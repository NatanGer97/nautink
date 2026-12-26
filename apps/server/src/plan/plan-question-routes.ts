import { answerRequestSchema, askQuestionRequestSchema } from '@nautink/contracts/plan-agent';
import { operationItemId } from '@nautink/contracts/plan-proposal';
import { applyOperations } from '@nautink/plan-core/apply-operations';

import { readPlanFolder } from './plan-files.ts';
import { CONFLICT, bodyOf, slugOf, waitMs } from './plan-route-kit.ts';
import { changePlan } from './plan-writes.ts';
import { NOT_FOUND, sendError } from '../http/http-errors.ts';

import type { PlanHandler, PlanRouteOptions } from './plan-route-kit.ts';
import type { Plan } from '@nautink/contracts/plan';
import type {
  AgentQuestion,
  AnswerRequest,
  AskQuestionRequest,
  QuestionListResponse,
} from '@nautink/contracts/plan-agent';
import type { AppliedOperations } from '@nautink/plan-core/apply-operations';
import type { Request, Response } from 'express';

// Questions (PRD-plan-canvas §7.3): the agent asks and may wait; the user answers in the app, and the
// question is written to the plan with its answer, so the plan keeps it.

/** `POST /api/plans/<slug>/questions?wait=<seconds>`: the agent asks the user. */
export function askHandler(options: PlanRouteOptions): PlanHandler {
  return async (req: Request, res: Response): Promise<void> => {
    const request: AskQuestionRequest | null = bodyOf(req, res, askQuestionRequestSchema);
    if (request === null) {
      return;
    }
    const wait: number = waitMs(req);
    await readPlanFolder(options.projectFolder.require(), slugOf(req));
    const question: AgentQuestion = options.hub.questions.ask(slugOf(req), request);
    options.hub.activity.add(question.slug, {
      actor: request.agent,
      kind: 'question',
      text: request.text,
    });
    res.json(await options.hub.questions.wait(question.id, wait));
  };
}

/** `GET /api/plans/<slug>/questions`: the questions still waiting for the user. */
export function listQuestionsHandler(options: PlanRouteOptions): PlanHandler {
  return async (req: Request, res: Response): Promise<void> => {
    const body: QuestionListResponse = { questions: options.hub.questions.pending(slugOf(req)) };
    res.json(body);
    await Promise.resolve();
  };
}

function findQuestion(
  options: PlanRouteOptions,
  req: Request,
  res: Response,
): AgentQuestion | null {
  const question: AgentQuestion | null = options.hub.questions.get(
    slugOf(req),
    String(req.params.id),
  );
  if (question === null) {
    sendError(res, NOT_FOUND, `No question ${String(req.params.id)} for this plan.`);
  }
  return question;
}

/** `GET /api/plans/<slug>/questions/<id>?wait=<seconds>`: the agent comes back for the answer. */
export function getQuestionHandler(options: PlanRouteOptions): PlanHandler {
  return async (req: Request, res: Response): Promise<void> => {
    const wait: number = waitMs(req);
    const question: AgentQuestion | null = findQuestion(options, req, res);
    if (question !== null) {
      res.json(await options.hub.questions.wait(question.id, wait));
    }
  };
}

/** Adds the answered question to the plan; returns the new item's id. */
async function writeAnswer(
  options: PlanRouteOptions,
  question: AgentQuestion,
  answer: string,
): Promise<string> {
  let itemId: string = '';
  await changePlan(options.projectFolder.require(), question.slug, (plan: Plan) => {
    const item: { kind: 'question'; text: string; choices: string[]; answer: string } = {
      kind: 'question',
      text: question.text,
      choices: question.choices,
      answer,
    };
    const applied: AppliedOperations = applyOperations(plan, [{ op: 'add', item }]);
    itemId = applied.operations.map(operationItemId).join('');
    return applied.plan;
  });
  return itemId;
}

/** `POST /api/plans/<slug>/questions/<id>/answer`: the user answers in the app. */
export function answerHandler(options: PlanRouteOptions): PlanHandler {
  return async (req: Request, res: Response): Promise<void> => {
    const request: AnswerRequest | null = bodyOf(req, res, answerRequestSchema);
    const question: AgentQuestion | null =
      request === null ? null : findQuestion(options, req, res);
    if (request === null || question === null) {
      return;
    }
    if (question.status !== 'pending') {
      sendError(res, CONFLICT, 'This question is already answered.');
      return;
    }
    const itemId: string = await writeAnswer(options, question, request.answer);
    options.hub.activity.add(question.slug, { actor: 'You', kind: 'answer', text: request.answer });
    res.json(options.hub.questions.answer(question.id, request.answer, itemId));
  };
}
