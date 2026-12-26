import { cn } from '@nautink/ui/lib/utils';

import { LogoMark } from './logo-mark.tsx';

import type { ReactElement } from 'react';

export interface AppNameProps {
  /** The mark only, for the collapsed sidebar. */
  isCompact: boolean;
}

/** The logo and the app's name at the top of the sidebar, as tall as the top bar beside it. */
export function AppName({ isCompact }: AppNameProps): ReactElement {
  return (
    <div className={cn('flex h-12 shrink-0 items-center gap-2', isCompact ? undefined : 'flex-1')}>
      <LogoMark />
      <span className={isCompact ? 'sr-only' : 'text-base font-semibold'}>Nautink</span>
    </div>
  );
}
