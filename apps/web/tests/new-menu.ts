import { screen, waitFor } from '@testing-library/react';
import { expect } from 'vitest';

import type { UserEvent } from '@testing-library/user-event';

/** Opens New with the keyboard: Radix menus open on a pointer event that jsdom lacks. */
export async function chooseFromNew(user: UserEvent, item: string): Promise<void> {
  const button = await screen.findByRole('button', { name: 'New' });
  await waitFor(() => {
    expect(button.hasAttribute('disabled')).toBe(false);
  });
  button.focus();
  await user.keyboard('{Enter}');
  const menuItem = await screen.findByRole('menuitem', { name: item });
  await user.click(menuItem);
}
