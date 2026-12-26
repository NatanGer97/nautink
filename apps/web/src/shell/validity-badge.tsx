import { CircleAlert } from 'lucide-react';

import { usePreviewStatusStore } from '../preview/preview-status.ts';

import type { ReactElement } from 'react';

/** "Invalid" in the top bar while the code does not parse; valid code needs no badge. */
export function ValidityBadge(): ReactElement | null {
  const isInvalid: boolean = usePreviewStatusStore((state) => state.validity === 'invalid');
  if (!isInvalid) {
    return null;
  }
  return (
    <span className="shrink-0 text-xs text-destructive">
      <span className="max-md:hidden">Invalid</span>
      <CircleAlert role="img" aria-label="Invalid" className="size-3.5 md:hidden" />
    </span>
  );
}
