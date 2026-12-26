import { IconButton } from '@nautink/ui/icon-button';
import { ArrowLeft, PanelRightClose } from 'lucide-react';

import { useUiStore } from '../../state/ui-store.ts';

import type { ReactElement, ReactNode } from 'react';

export interface PanelHeaderProps {
  title: string;
  /** A second line under the title, such as a count. */
  subtitle?: string;
  /** Buttons shown before the close button. */
  actions?: ReactNode;
  /** Shows a Back button that returns to the agent. */
  hasBack?: boolean;
}

function BackButton(): ReactElement {
  return (
    <IconButton
      data-back=""
      label="Back to agent"
      icon={<ArrowLeft />}
      onClick={() => {
        useUiStore.getState().setRightPanel('agent');
      }}
    />
  );
}

/** The 44 px header every right panel shares, ending in the close button. */
export function PanelHeader({
  title,
  subtitle,
  actions,
  hasBack = false,
}: PanelHeaderProps): ReactElement {
  const setRightPanel: (panel: null) => void = useUiStore((state) => state.setRightPanel);
  return (
    <div className="flex min-h-11 shrink-0 items-center justify-between gap-2 border-b border-border-subtle py-1.5 pr-2 pl-4 has-[[data-back]]:pl-2">
      {hasBack ? <BackButton /> : null}
      <div className="flex min-w-0 flex-1 flex-col">
        <h2 className="truncate font-semibold">{title}</h2>
        {subtitle === undefined ? null : (
          <span className="truncate text-xs text-muted-foreground">{subtitle}</span>
        )}
      </div>
      <div className="flex items-center gap-1">
        {actions}
        <IconButton
          label="Close panel"
          icon={<PanelRightClose />}
          onClick={() => {
            setRightPanel(null);
          }}
        />
      </div>
    </div>
  );
}
