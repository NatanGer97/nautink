import { ChatComposer } from '../../chat/chat-composer.tsx';
import { QuickActionChips } from '../../chat/quick-action-chips.tsx';
import { useActiveDiagram } from '../../workspace/use-workspace.ts';

import type { Diagram } from '@nautink/storage/records';
import type { ReactElement } from 'react';

/** With no Claude reply to sit under yet, the quick actions sit above the empty composer. */
function hasComposerChips(diagram: Diagram): boolean {
  const hasReply: boolean = diagram.messages.some((message) => message.role === 'assistant');
  return !hasReply && diagram.draft.trim() === '';
}

export interface PanelComposerProps {
  /** The quick actions belong to the conversation, so only the Agent tab shows them. */
  isAgentTab: boolean;
}

/** The one message box, under both tabs of the right panel. */
export function PanelComposer({ isAgentTab }: PanelComposerProps): ReactElement {
  const diagram: Diagram | undefined = useActiveDiagram();
  const chips: ReactElement | null =
    isAgentTab && diagram !== undefined && hasComposerChips(diagram) ? (
      <QuickActionChips diagramId={diagram.id} code={diagram.code} />
    ) : null;
  return <ChatComposer diagram={diagram} above={chips} />;
}
