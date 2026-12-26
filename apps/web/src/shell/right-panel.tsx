import { ChatPanel } from './panels/chat-panel.tsx';
import { HistoryPanel } from './panels/history-panel.tsx';
import { PANEL_LABELS } from '../commands/shell-commands.ts';

import type { RightPanelId } from '../state/ui-prefs.ts';
import type { ReactElement } from 'react';

const PANEL_CONTENT: Readonly<Record<RightPanelId, () => ReactElement>> = {
  agent: ChatPanel,
  history: HistoryPanel,
};

export interface RightPanelProps {
  panel: RightPanelId;
}

/** The panel on the right of the canvas, as an `aside` landmark named after what it shows. */
export function RightPanel({ panel }: RightPanelProps): ReactElement {
  const Content: () => ReactElement = PANEL_CONTENT[panel];
  return (
    <aside aria-label={PANEL_LABELS[panel]} className="flex h-full flex-col bg-panel">
      <Content />
    </aside>
  );
}
