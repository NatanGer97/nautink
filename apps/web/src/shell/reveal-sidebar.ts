import { PHONE_QUERY } from '../lib/use-media-query.ts';

import type { UiActions } from '../state/ui-store.ts';

/** Shows the diagram list: opens the sheet on a phone, or expands the sidebar. */
export function revealSidebar(ui: Pick<UiActions, 'setSidebarOpen' | 'setSidebarSheetOpen'>): void {
  if (window.matchMedia(PHONE_QUERY).matches) {
    ui.setSidebarSheetOpen(true);
    return;
  }
  ui.setSidebarOpen(true);
}
