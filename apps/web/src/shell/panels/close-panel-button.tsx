import { IconButton } from '@nautink/ui/icon-button';
import { PanelRightClose } from 'lucide-react';

import { useUiStore } from '../../state/ui-store.ts';

import type { ReactElement } from 'react';

/** Closes the right panel. */
export function ClosePanelButton(): ReactElement {
  return (
    <IconButton
      label="Close panel"
      icon={<PanelRightClose />}
      onClick={() => {
        useUiStore.getState().setRightPanel(null);
      }}
    />
  );
}
