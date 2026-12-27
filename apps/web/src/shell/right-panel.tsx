import { Tabs, TabsContent, TabsList, TabsTrigger } from '@nautink/ui/components/tabs';

import { ChatPanel } from './panels/chat-panel.tsx';
import { ClosePanelButton } from './panels/close-panel-button.tsx';
import { DetailsPanel } from './panels/details-panel.tsx';
import { HistoryPanel } from './panels/history-panel.tsx';
import { PanelComposer } from './panels/panel-composer.tsx';
import { useDetailsOnSelection } from './use-details-on-selection.ts';
import { NewChatButton } from '../chat/new-chat-button.tsx';
import { PANEL_LABELS } from '../commands/shell-commands.ts';
import { useUiStore } from '../state/ui-store.ts';

import type { RightPanelId } from '../state/ui-prefs.ts';
import type { ReactElement } from 'react';

type TabId = Exclude<RightPanelId, 'history'>;

function showTab(value: string): void {
  useUiStore.getState().setRightPanel(value === 'details' ? 'details' : 'agent');
}

/** The Agent and Details tabs, over one message box. */
function PanelTabs({ tab }: { tab: TabId }): ReactElement {
  return (
    <Tabs value={tab} onValueChange={showTab} className="min-h-0 flex-1">
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border-subtle pr-2 pl-2">
        <TabsList aria-label="Right panel" className="h-full">
          <TabsTrigger value="agent">{PANEL_LABELS.agent}</TabsTrigger>
          <TabsTrigger value="details">{PANEL_LABELS.details}</TabsTrigger>
        </TabsList>
        <div className="flex items-center gap-1">
          {tab === 'agent' ? <NewChatButton /> : null}
          <ClosePanelButton />
        </div>
      </div>
      <TabsContent value="agent" className="flex min-h-0 flex-col">
        <ChatPanel />
      </TabsContent>
      <TabsContent value="details" className="min-h-0">
        <DetailsPanel />
      </TabsContent>
      <PanelComposer isAgentTab={tab === 'agent'} />
    </Tabs>
  );
}

export interface RightPanelProps {
  panel: RightPanelId;
}

/** The panel on the right of the canvas, as an `aside` landmark named after what it shows. */
export function RightPanel({ panel }: RightPanelProps): ReactElement {
  useDetailsOnSelection();
  return (
    <aside aria-label={PANEL_LABELS[panel]} className="flex h-full flex-col bg-panel">
      {panel === 'history' ? <HistoryPanel /> : <PanelTabs tab={panel} />}
    </aside>
  );
}
