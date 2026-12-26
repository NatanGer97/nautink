import { create } from 'zustand';

import type { StoreApi, UseBoundStore } from 'zustand';

interface DetailsHostState {
  /** Where the open editor draws its inspector; null while the Details tab is not shown. */
  element: HTMLElement | null;
}

const useDetailsHostStore: UseBoundStore<StoreApi<DetailsHostState>> = create<DetailsHostState>()(
  () => ({ element: null }),
);

export function setDetailsHost(element: HTMLElement | null): void {
  useDetailsHostStore.setState({ element });
}

export function useDetailsHost(): HTMLElement | null {
  return useDetailsHostStore((state) => state.element);
}
