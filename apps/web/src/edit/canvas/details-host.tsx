import { setDetailsHost } from './details-host-store.ts';

import type { ReactElement } from 'react';

/** The place in the Details tab where the open visual editor draws its inspector. */
export function DetailsHost(): ReactElement {
  return <div ref={setDetailsHost} data-details-host="" />;
}
