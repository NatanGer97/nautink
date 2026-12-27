import { screen, within } from '@testing-library/react';

import type { UserEvent } from '@testing-library/user-event';

/** Opens the title menu with the keyboard: Radix menus open on a pointer event jsdom lacks. */
export async function openTitleMenu(user: UserEvent, title: string | RegExp): Promise<HTMLElement> {
  const banner = screen.getByRole('banner');
  within(banner).getByRole('button', { name: title }).focus();
  await user.keyboard('{Enter}');
  return screen.findByRole('menu');
}

/** Picks an entry of the open diagram's title menu. */
export async function chooseFromTitle(
  user: UserEvent,
  { title, item }: { title: string | RegExp; item: string | RegExp },
): Promise<void> {
  const menu = await openTitleMenu(user, title);
  await user.click(within(menu).getByRole('menuitem', { name: item }));
}
