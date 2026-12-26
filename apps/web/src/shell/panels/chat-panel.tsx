import { EmptyState } from './empty-state.tsx';
import { MessageList } from '../../chat/message-list.tsx';
import { QuickActionChips } from '../../chat/quick-action-chips.tsx';
import { useActiveDiagram } from '../../workspace/use-workspace.ts';

import type { Diagram } from '@nautink/storage/records';
import type { ReactElement } from 'react';

/** The Agent tab (M1): the open diagram's conversation. */
export function ChatPanel(): ReactElement {
  const diagram: Diagram | undefined = useActiveDiagram();
  if (diagram === undefined) {
    return <EmptyState title="Opening your diagrams…">This takes a moment.</EmptyState>;
  }
  return (
    <MessageList
      diagram={diagram}
      latestReplyFooter={<QuickActionChips diagramId={diagram.id} code={diagram.code} />}
    />
  );
}
