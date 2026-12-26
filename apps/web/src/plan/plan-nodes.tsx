import { cn } from '@nautink/ui/lib/utils';
import { Handle, Position } from '@xyflow/react';
import { useEffect, useState } from 'react';

import { useIsDarkTheme } from '../lib/use-is-dark-theme.ts';
import { renderDiagram } from '../preview/render-diagram.ts';

import type { FrameNode, ItemNode } from './plan-layout.ts';
import type { ReviewMark } from './plan-review.ts';
import type { RenderOutcome } from '../preview/render-diagram.ts';
import type {
  DiagramItem,
  NoteItem,
  NoteTag,
  OptionItem,
  PlanItem,
  PlanItemKind,
  QuestionItem,
  SectionItem,
  TaskItem,
} from '@nautink/contracts/plan';
import type { NodeProps, NodeTypes } from '@xyflow/react';
import type { ReactElement, ReactNode } from 'react';

// Read-only cards for each item kind on the plan canvas (PRD-plan-canvas §6, §8).

const TAG_LABELS: Readonly<Record<NoteTag, string>> = {
  goal: 'Goal',
  constraint: 'Constraint',
  risk: 'Risk',
  finding: 'Finding',
  idea: 'Idea',
};

const TAG_CLASSES: Readonly<Record<NoteTag, string>> = {
  goal: 'bg-success-bg text-success',
  constraint: 'bg-muted text-muted-foreground',
  risk: 'bg-destructive/10 text-destructive',
  finding: 'bg-accent-wash text-accent-ink-strong',
  idea: 'bg-warning-bg text-warning',
};

const CARD: string =
  'flex h-full w-full flex-col gap-1.5 overflow-hidden rounded-track border bg-panel p-3 text-xs shadow-xs';

function Card({
  kind,
  children,
  className,
}: {
  kind: PlanItemKind;
  children: ReactNode;
  className?: string | undefined;
}): ReactElement {
  return (
    <article data-kind={kind} className={cn(CARD, className)}>
      {children}
    </article>
  );
}

function Badge({ children, className }: { children: ReactNode; className?: string }): ReactElement {
  return (
    <span className={cn('self-start rounded-xs px-1.5 text-2xs font-medium', className)}>
      {children}
    </span>
  );
}

/** A phase frame: a labelled area behind its items. */
export function FrameNodeView({ data }: NodeProps<FrameNode>): ReactElement {
  return (
    <section
      aria-label={`${data.label} frame`}
      className={cn(
        'h-full w-full rounded-[14px] border border-dashed bg-muted/30 px-4 py-3',
        data.isCurrent && 'border-accent-ink/60 bg-accent-wash/40',
      )}
    >
      <h2 className="flex items-center gap-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {data.label}
        <span className="font-normal text-faint">{data.count}</span>
        {data.isCurrent ? <Badge className="bg-accent-ink text-white">Current phase</Badge> : null}
      </h2>
    </section>
  );
}

function NoteCard({ item }: { item: NoteItem }): ReactElement {
  return (
    <Card kind="note">
      <Badge className={TAG_CLASSES[item.tag]}>{TAG_LABELS[item.tag]}</Badge>
      <p className="line-clamp-3 text-foreground">{item.text}</p>
      {item.source === null ? null : (
        <p className="mt-auto truncate font-mono text-2xs text-faint" title={item.source}>
          {item.source}
        </p>
      )}
    </Card>
  );
}

function QuestionCard({ item }: { item: QuestionItem }): ReactElement {
  const isOpen: boolean = item.answer === null;
  return (
    <Card kind="question" className={isOpen ? 'border-warning/50 bg-warning-bg' : undefined}>
      <Badge className={isOpen ? 'bg-warning text-panel' : 'bg-success-bg text-success'}>
        {isOpen ? 'Open question' : 'Answered'}
      </Badge>
      <p className="line-clamp-2 font-medium text-foreground">{item.text}</p>
      {isOpen ? (
        <p className="truncate text-muted-foreground">{item.choices.join(' · ')}</p>
      ) : (
        <p className="line-clamp-2 text-muted-foreground">{item.answer}</p>
      )}
    </Card>
  );
}

const STATUS_CLASSES: Readonly<Record<OptionItem['status'], string>> = {
  open: 'bg-muted text-muted-foreground',
  chosen: 'bg-success-bg text-success',
  rejected: 'bg-muted text-faint line-through',
};

function OptionCard({ item }: { item: OptionItem }): ReactElement {
  return (
    <Card kind="option" className={item.status === 'chosen' ? 'border-success' : undefined}>
      <span className="flex items-center gap-2">
        <Badge className={STATUS_CLASSES[item.status]}>{item.status}</Badge>
        {item.decision === null ? null : (
          <Badge className="bg-primary/10 text-primary">{item.decision}</Badge>
        )}
        {item.group === null ? null : <span className="truncate text-faint">{item.group}</span>}
      </span>
      <p className="font-medium text-foreground">{item.title}</p>
      <ul className="flex flex-col gap-0.5 text-muted-foreground">
        {item.pros.map((pro: string) => (
          <li key={`pro-${pro}`}>+ {pro}</li>
        ))}
        {item.cons.map((con: string) => (
          <li key={`con-${con}`}>− {con}</li>
        ))}
      </ul>
    </Card>
  );
}

/** Renders the diagram's Mermaid code with the app's renderer; shows the error if it fails. */
function useDiagramSvg(code: string): RenderOutcome | null {
  const isDark: boolean = useIsDarkTheme();
  const [outcome, setOutcome] = useState<RenderOutcome | null>(null);
  useEffect(() => {
    const run: { isCurrent: boolean } = { isCurrent: true };
    void (async (): Promise<void> => {
      const rendered: RenderOutcome = await renderDiagram({ code, isDark });
      if (run.isCurrent) {
        setOutcome(rendered);
      }
    })();
    return (): void => {
      run.isCurrent = false;
    };
  }, [code, isDark]);
  return outcome;
}

function DiagramBody({ outcome }: { outcome: RenderOutcome | null }): ReactElement {
  if (outcome === null) {
    return <p className="text-muted-foreground">Rendering…</p>;
  }
  if (outcome.kind === 'failed') {
    return (
      <p className="text-muted-foreground">This diagram has an error: {outcome.error.message}</p>
    );
  }
  return (
    <div
      className="min-h-0 flex-1 [&_svg]:h-full [&_svg]:w-full"
      // Mermaid's own output, sanitized by Mermaid under `securityLevel: 'strict'`.
      dangerouslySetInnerHTML={{ __html: outcome.svg }}
    />
  );
}

function DiagramCard({ item }: { item: DiagramItem }): ReactElement {
  const outcome: RenderOutcome | null = useDiagramSvg(item.code);
  return (
    <Card kind="diagram">
      <span className="flex items-center gap-2">
        <p className="truncate font-medium text-foreground">{item.title}</p>
        {item.diagramKind === 'current' ? (
          <Badge className="bg-muted text-muted-foreground">Current</Badge>
        ) : null}
        <span className="ml-auto truncate font-mono text-2xs text-faint">{item.file}</span>
      </span>
      <DiagramBody outcome={outcome} />
    </Card>
  );
}

function TaskCard({ item }: { item: TaskItem }): ReactElement {
  return (
    <Card kind="task">
      <Handle type="target" position={Position.Left} isConnectable={false} className="opacity-0" />
      <span className="flex items-center gap-2">
        <Badge className="bg-accent-wash font-mono text-accent-ink-strong">{item.key || '—'}</Badge>
        <p className="truncate font-medium text-foreground">{item.title}</p>
      </span>
      {item.acceptance === '' ? null : (
        <p className="line-clamp-2 text-muted-foreground">{item.acceptance}</p>
      )}
      <p className="mt-auto truncate text-faint">
        {item.assignee ?? 'Unassigned'}
        {item.touches.length === 0 ? '' : ` · ${item.touches.join(', ')}`}
      </p>
      <Handle type="source" position={Position.Right} isConnectable={false} className="opacity-0" />
    </Card>
  );
}

function SectionCard({ item }: { item: SectionItem }): ReactElement {
  return (
    <Card kind="section">
      <p className="font-semibold text-foreground">{item.heading}</p>
      <p className="line-clamp-6 whitespace-pre-wrap text-muted-foreground">{item.markdown}</p>
    </Card>
  );
}

/** One item card, picked by kind. */
export function ItemCard({ item }: { item: PlanItem }): ReactElement {
  switch (item.kind) {
    case 'note':
      return <NoteCard item={item} />;
    case 'question':
      return <QuestionCard item={item} />;
    case 'option':
      return <OptionCard item={item} />;
    case 'diagram':
      return <DiagramCard item={item} />;
    case 'task':
      return <TaskCard item={item} />;
    default:
      return <SectionCard item={item} />;
  }
}

const REVIEW_CLASSES: Readonly<Record<ReviewMark, string>> = {
  added: 'outline-2 outline-offset-2 outline-success outline-dashed',
  changed: 'outline-2 outline-offset-2 outline-warning',
  removed: 'opacity-55 [&_p]:line-through',
  asked: 'outline-2 outline-offset-2 outline-warning outline-dashed',
};

const REVIEW_LABELS: Readonly<Record<ReviewMark, string>> = {
  added: 'Proposed',
  changed: 'Changed',
  removed: 'Removed',
  asked: 'Asked',
};

const REVIEW_BADGES: Readonly<Record<ReviewMark, string>> = {
  added: 'bg-success text-panel',
  changed: 'bg-warning text-panel',
  removed: 'bg-destructive text-panel',
  asked: 'bg-warning text-panel',
};

function ItemNodeView({ data }: NodeProps<ItemNode>): ReactElement {
  const { review } = data;
  if (review === undefined) {
    return <ItemCard item={data.item} />;
  }
  return (
    <div
      data-review={review}
      className={cn('relative h-full w-full rounded-track', REVIEW_CLASSES[review])}
    >
      <ItemCard item={data.item} />
      <span
        className={cn(
          'absolute -top-2 right-2 rounded-xs px-1.5 text-2xs font-semibold',
          REVIEW_BADGES[review],
        )}
      >
        {REVIEW_LABELS[review]}
      </span>
    </div>
  );
}

/** React Flow node types for the plan canvas. */
export const PLAN_NODE_TYPES: NodeTypes = {
  frame: FrameNodeView,
  note: ItemNodeView,
  question: ItemNodeView,
  option: ItemNodeView,
  diagram: ItemNodeView,
  task: ItemNodeView,
  section: ItemNodeView,
};
