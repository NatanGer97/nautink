import { Button } from '@nautink/ui/components/button';
import { cn } from '@nautink/ui/lib/utils';
import { useEffect, useState } from 'react';

import { fetchHandoffPreview, sendHandoff } from './plan-handoff-client.ts';
import { ChatMarkdown } from '../chat/chat-markdown-view.tsx';
import { showError, showNotice } from '../lib/notices.ts';

import type { Plan, PlanItem, SectionItem } from '@nautink/contracts/plan';
import type {
  HandoffDestination,
  HandoffFile,
  HandoffPreview,
  HandoffResult,
  HandoffTask,
} from '@nautink/contracts/plan-handoff';
import type { ReactElement, ReactNode } from 'react';

// The handoff screen (PRD-plan-canvas §7.5): the plan document on the left; on the right the files
// Nautink writes, the tasks in order, where they go, and what is still missing.

const DESTINATIONS: readonly { value: HandoffDestination; label: string; hint: string }[] = [
  { value: 'agent', label: 'Coding agent', hint: 'A prompt per task, to start in your agent.' },
  { value: 'plan-file', label: 'Plan file', hint: 'docs/plans/<slug>.md for an SDLC pipeline.' },
  { value: 'github', label: 'GitHub issues', hint: 'One issue per task, through your gh CLI.' },
];

const ACTION_LABELS: Readonly<Record<HandoffFile['action'], string>> = {
  saved: 'saved',
  change: 'changes',
  create: 'creates',
  replace: 'replaces',
};

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function Block({ title, children }: { title: string; children: ReactNode }): ReactElement {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="text-2xs font-semibold tracking-wide text-faint uppercase">{title}</h2>
      {children}
    </section>
  );
}

function PlanDocument({ plan }: { plan: Plan }): ReactElement {
  const sections: SectionItem[] = plan.items.filter(
    (item: PlanItem): item is SectionItem => item.kind === 'section',
  );
  return (
    <article
      aria-label="Plan document"
      className="min-w-0 flex-1 overflow-y-auto px-8 py-6 text-sm"
    >
      <h1 className="mb-4 text-lg font-semibold text-foreground">{plan.meta.title}</h1>
      {sections.length === 0 ? (
        <p className="text-muted-foreground">The plan document has no sections yet.</p>
      ) : null}
      {sections.map((section: SectionItem) => (
        <section key={section.id} className="mb-5 flex flex-col gap-2">
          <h2 className="text-base font-semibold text-foreground">{section.heading}</h2>
          <ChatMarkdown text={section.markdown} />
        </section>
      ))}
    </article>
  );
}

function FileList({ files }: { files: readonly HandoffFile[] }): ReactElement {
  return (
    <ul className="flex flex-col gap-1 text-xs">
      {files.map((file: HandoffFile) => (
        <li key={file.path} className="flex items-center gap-2">
          <span
            className={cn(
              'w-16 shrink-0 rounded-xs px-1 text-center text-2xs',
              file.action === 'saved'
                ? 'bg-muted text-muted-foreground'
                : 'bg-success-bg text-success',
            )}
          >
            {ACTION_LABELS[file.action]}
          </span>
          <span className="truncate font-mono text-foreground">{file.path}</span>
        </li>
      ))}
    </ul>
  );
}

function TaskList({ tasks }: { tasks: readonly HandoffTask[] }): ReactElement {
  if (tasks.length === 0) {
    return <p className="text-xs text-muted-foreground">No tasks yet.</p>;
  }
  return (
    <ol className="flex flex-col gap-1 text-xs">
      {tasks.map((task: HandoffTask) => (
        <li key={task.key} className="flex gap-2">
          <span className="font-mono text-faint">{task.key}</span>
          <span className="min-w-0 flex-1 text-foreground">{task.title}</span>
          <span className="shrink-0 text-muted-foreground">{task.assignee ?? 'anyone'}</span>
        </li>
      ))}
    </ol>
  );
}

interface DestinationPickerProps {
  value: HandoffDestination;
  onChange: (value: HandoffDestination) => void;
}

function DestinationPicker({ value, onChange }: DestinationPickerProps): ReactElement {
  return (
    <div role="radiogroup" aria-label="Send tasks to" className="flex flex-col gap-1.5">
      {DESTINATIONS.map((entry) => (
        <div key={entry.value} className="flex flex-col text-xs">
          <label className="flex cursor-pointer items-center gap-2 font-medium text-foreground">
            <input
              type="radio"
              name="handoff-destination"
              aria-describedby={`handoff-${entry.value}`}
              checked={value === entry.value}
              onChange={() => {
                onChange(entry.value);
              }}
            />
            {entry.label}
          </label>
          <p id={`handoff-${entry.value}`} className="pl-5 text-muted-foreground">
            {entry.hint}
          </p>
        </div>
      ))}
    </div>
  );
}

function Gaps({
  gaps,
  isConfirmed,
  onConfirm,
}: {
  gaps: readonly string[];
  isConfirmed: boolean;
  onConfirm: (isConfirmed: boolean) => void;
}): ReactElement | null {
  if (gaps.length === 0) {
    return null;
  }
  return (
    <Block title="Still missing">
      <ul className="flex list-disc flex-col gap-0.5 pl-4 text-xs text-warning">
        {gaps.map((gap: string) => (
          <li key={gap}>{gap}</li>
        ))}
      </ul>
      <label className="flex items-center gap-2 text-xs text-foreground">
        <input
          type="checkbox"
          checked={isConfirmed}
          onChange={(event) => {
            onConfirm(event.target.checked);
          }}
        />
        Hand off anyway
      </label>
    </Block>
  );
}

function CopyPrompt({ task }: { task: HandoffTask }): ReactElement {
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(task.prompt);
      showNotice(`Copied the prompt for ${task.key}.`);
    } catch (err) {
      showError(`Could not copy the prompt. ${errorText(err)}`);
    }
  };
  return (
    <li className="flex flex-col gap-1 text-xs">
      <div className="flex items-center gap-2">
        <span className="font-mono text-faint">{task.key}</span>
        <span className="min-w-0 flex-1 truncate text-foreground">{task.title}</span>
        <Button variant="outline" size="xs" onClick={() => void copy()}>
          Copy prompt
        </Button>
      </div>
      <details>
        <summary className="cursor-pointer text-muted-foreground">Show prompt</summary>
        <pre className="mt-1 max-h-64 overflow-auto rounded-md bg-muted p-2 text-2xs whitespace-pre-wrap">
          {task.prompt}
        </pre>
      </details>
    </li>
  );
}

function HandoffDone({ result }: { result: HandoffResult }): ReactElement {
  return (
    <div role="status" className="flex flex-col gap-4">
      <p className="text-sm font-medium text-success">Handed off.</p>
      <Block title="Written">
        <ul className="flex flex-col gap-0.5 font-mono text-xs">
          {result.files.map((file: string) => (
            <li key={file}>{file}</li>
          ))}
        </ul>
      </Block>
      {result.issues.length === 0 ? null : (
        <Block title="GitHub issues">
          <ul className="flex flex-col gap-0.5 text-xs">
            {result.issues.map((issue) => (
              <li key={issue.key}>
                {issue.key}{' '}
                <a
                  href={issue.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary underline"
                >
                  {issue.url}
                </a>
              </li>
            ))}
          </ul>
        </Block>
      )}
      <Block title="Prompts, first task first">
        <ul className="flex flex-col gap-2">
          {result.tasks.map((task: HandoffTask) => (
            <CopyPrompt key={task.key} task={task} />
          ))}
        </ul>
      </Block>
    </div>
  );
}

/** The preview for the plan, read when the screen opens and again after the plan changes. */
function usePreview(
  slug: string,
  plan: Plan,
): { preview: HandoffPreview | null; error: string | null } {
  const [preview, setPreview] = useState<HandoffPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let isCurrent: boolean = true;
    const read = async (): Promise<void> => {
      try {
        const loaded: HandoffPreview = await fetchHandoffPreview(slug);
        if (isCurrent) {
          setPreview(loaded);
          setError(null);
        }
      } catch (err) {
        if (isCurrent) {
          setError(errorText(err));
        }
      }
    };
    void read();
    return (): void => {
      isCurrent = false;
    };
  }, [slug, plan]);
  return { preview, error };
}

interface HandoffFormProps {
  slug: string;
  preview: HandoffPreview;
  onDone: (result: HandoffResult) => void;
}

function HandoffForm({ slug, preview, onDone }: HandoffFormProps): ReactElement {
  const [destination, setDestination] = useState<HandoffDestination>('agent');
  const [isConfirmed, setIsConfirmed] = useState<boolean>(false);
  const [isSending, setIsSending] = useState<boolean>(false);
  const files: HandoffFile[] = preview.files.filter(
    (file: HandoffFile) => file.destination === null || file.destination === destination,
  );
  const handOff = async (): Promise<void> => {
    setIsSending(true);
    try {
      onDone(await sendHandoff(slug, { destination, isConfirmed }));
    } catch (err) {
      showError(`Could not hand the plan off. ${errorText(err)}`);
    } finally {
      setIsSending(false);
    }
  };
  const isBlocked: boolean = preview.gaps.length > 0 && !isConfirmed;
  return (
    <>
      <Block title="Write to the repo">
        <FileList files={files} />
      </Block>
      <Block title="Tasks">
        <TaskList tasks={preview.tasks} />
      </Block>
      <Block title="Send tasks to">
        <DestinationPicker value={destination} onChange={setDestination} />
      </Block>
      <Gaps gaps={preview.gaps} isConfirmed={isConfirmed} onConfirm={setIsConfirmed} />
      <Button disabled={isSending || isBlocked} onClick={() => void handOff()}>
        {isSending ? 'Handing off…' : 'Hand off'}
      </Button>
    </>
  );
}

function HandoffPanel({ slug, plan }: { slug: string; plan: Plan }): ReactElement {
  const { preview, error } = usePreview(slug, plan);
  const [result, setResult] = useState<HandoffResult | null>(null);
  const body: ReactElement =
    result === null && preview !== null ? (
      <HandoffForm slug={slug} preview={preview} onDone={setResult} />
    ) : (
      <p className="text-xs text-muted-foreground">Reading the plan…</p>
    );
  return (
    <aside
      aria-label="Hand off"
      className="flex w-96 shrink-0 flex-col gap-5 overflow-y-auto border-l border-border-subtle bg-panel p-4"
    >
      {error === null ? null : (
        <p role="alert" className="text-xs text-destructive">
          Could not prepare the handoff. {error}
        </p>
      )}
      {result === null ? body : <HandoffDone result={result} />}
    </aside>
  );
}

/** The handoff screen for the open plan. */
export function HandoffView({ slug, plan }: { slug: string; plan: Plan }): ReactElement {
  return (
    <div className="flex min-h-0 flex-1">
      <PlanDocument plan={plan} />
      <HandoffPanel slug={slug} plan={plan} />
    </div>
  );
}
