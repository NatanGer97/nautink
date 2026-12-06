import { PLAN_PHASES } from '@nautink/contracts/plan';
import { createPlanRequestSchema } from '@nautink/contracts/plan-events';
import { API_ROUTES } from '@nautink/contracts/routes';
import { Button } from '@nautink/ui/components/button';
import {
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@nautink/ui/components/dialog';
import { Input } from '@nautink/ui/components/input';
import { useState } from 'react';
import { z } from 'zod';

import { FRAME_LABELS } from './plan-layout.ts';
import { usePlanStore } from './plan-store.ts';
import { JSON_HEADERS, readJson } from '../lib/api-json.ts';

import type { PlanAgent, PlanPhase } from '@nautink/contracts/plan';
import type { CreatePlanRequest } from '@nautink/contracts/plan-events';
import type { ReactElement, SyntheticEvent } from 'react';

// Start a plan from the app (PRD-plan-canvas §7.1): a ticket link or an idea, the agent, and the
// phases. The plan folder is made in the project folder and opens on the canvas.

const MAX_SLUG: number = 60;

/** A plan name from its title: `Invite links!` → `invite-links`. */
export function slugFrom(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SLUG)
    .replace(/-+$/, '');
}

const AGENTS: readonly { value: PlanAgent; label: string }[] = [
  { value: 'claude', label: 'Claude Code' },
  { value: 'codex', label: 'Codex' },
];

interface Draft {
  title: string;
  slug: string;
  isSlugEdited: boolean;
  source: string;
  agent: PlanAgent;
  phases: PlanPhase[];
}

const EMPTY: Draft = {
  title: '',
  slug: '',
  isSlugEdited: false,
  source: '',
  agent: 'claude',
  phases: [...PLAN_PHASES],
};

/** The form's label for each request field, so an error names what to fix. */
const FIELD_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['title', 'Title'],
  ['source', 'Ticket link'],
  ['slug', 'Folder name'],
  ['agent', 'Agent'],
  ['phases', 'Phases'],
]);

function requestOf(draft: Draft): CreatePlanRequest {
  const request: unknown = {
    slug: draft.slug,
    title: draft.title.trim(),
    source: draft.source.trim() === '' ? 'idea' : draft.source.trim(),
    agent: draft.agent,
    phases: PLAN_PHASES.filter((phase: PlanPhase) => draft.phases.includes(phase)),
  };
  const parsed: z.ZodSafeParseResult<CreatePlanRequest> =
    createPlanRequestSchema.safeParse(request);
  if (!parsed.success) {
    const issue: z.core.$ZodIssue | undefined = parsed.error.issues[0];
    const field: string = String(issue?.path[0] ?? '');
    throw new Error(`${FIELD_LABELS.get(field) ?? 'Plan'}: ${issue?.message ?? 'not valid'}`);
  }
  return parsed.data;
}

async function createPlan(request: CreatePlanRequest): Promise<void> {
  const response: Response = await fetch(API_ROUTES.plans, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify(request),
  });
  await readJson(response, API_ROUTES.plans, z.object({ slug: z.string() }));
}

function PhaseChoices({
  draft,
  onChange,
}: {
  draft: Draft;
  onChange: (phases: PlanPhase[]) => void;
}): ReactElement {
  return (
    <fieldset className="flex flex-wrap gap-x-3 gap-y-1">
      <legend className="mb-1 text-xs font-medium text-foreground">Phases</legend>
      {PLAN_PHASES.map((phase: PlanPhase) => (
        <label key={phase} className="flex items-center gap-1.5 text-xs">
          <input
            type="checkbox"
            checked={draft.phases.includes(phase)}
            onChange={(event) => {
              const rest: PlanPhase[] = draft.phases.filter((entry: PlanPhase) => entry !== phase);
              onChange(event.target.checked ? [...rest, phase] : rest);
            }}
          />
          {FRAME_LABELS[phase]}
        </label>
      ))}
    </fieldset>
  );
}

function AgentChoices({
  draft,
  onChange,
}: {
  draft: Draft;
  onChange: (agent: PlanAgent) => void;
}): ReactElement {
  return (
    <fieldset className="flex gap-3">
      <legend className="mb-1 text-xs font-medium text-foreground">Agent</legend>
      {AGENTS.map((agent) => (
        <label key={agent.value} className="flex items-center gap-1.5 text-xs">
          <input
            type="radio"
            name="new-plan-agent"
            checked={draft.agent === agent.value}
            onChange={() => {
              onChange(agent.value);
            }}
          />
          {agent.label}
        </label>
      ))}
    </fieldset>
  );
}

function TextField({
  label,
  value,
  placeholder,
  onChange,
}: {
  label: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
}): ReactElement {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-foreground">
      {label}
      <Input
        value={value}
        placeholder={placeholder}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    </label>
  );
}

function DraftFields({
  draft,
  update,
}: {
  draft: Draft;
  update: (patch: Partial<Draft>) => void;
}): ReactElement {
  return (
    <div className="flex flex-col gap-3">
      <TextField
        label="Title"
        value={draft.title}
        placeholder="Team workspaces"
        onChange={(title: string) => {
          update(draft.isSlugEdited ? { title } : { title, slug: slugFrom(title) });
        }}
      />
      <TextField
        label="Ticket link"
        value={draft.source}
        placeholder="Leave empty to start from an idea"
        onChange={(source: string) => {
          update({ source });
        }}
      />
      <TextField
        label="Folder name"
        value={draft.slug}
        placeholder="team-workspaces"
        onChange={(slug: string) => {
          update({ slug, isSlugEdited: true });
        }}
      />
      <AgentChoices
        draft={draft}
        onChange={(agent: PlanAgent) => {
          update({ agent });
        }}
      />
      <PhaseChoices
        draft={draft}
        onChange={(phases: PlanPhase[]) => {
          update({ phases });
        }}
      />
    </div>
  );
}

/**
 * The New plan dialog's content, inside the `Dialog` its trigger owns (so focus goes back to the
 * trigger on close); `onClose` runs once the plan is made and opened.
 */
export function NewPlanDialog({ onClose }: { onClose: () => void }): ReactElement {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState<boolean>(false);
  const submit = async (event: SyntheticEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setIsSending(true);
    try {
      const request: CreatePlanRequest = requestOf(draft);
      await createPlan(request);
      await Promise.all([
        usePlanStore.getState().loadPlans(),
        usePlanStore.getState().openPlan(request.slug),
      ]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSending(false);
    }
  };
  return (
    <DialogContent>
      <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
        <DialogHeader>
          <DialogTitle>New plan</DialogTitle>
          <DialogDescription>
            A plan folder in docs/plan/ of the project. Your coding agent fills it in, phase by
            phase.
          </DialogDescription>
        </DialogHeader>
        <DraftFields
          draft={draft}
          update={(patch: Partial<Draft>) => {
            setDraft({ ...draft, ...patch });
          }}
        />
        {error === null ? null : (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button type="submit" disabled={isSending || draft.title.trim() === ''}>
            Open plan canvas
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
