import { useCallback, useSyncExternalStore } from 'react';

/** Whether a CSS media query matches, kept in sync as the window changes. */
export function useMediaQuery(query: string): boolean {
  const subscribe: (onChange: () => void) => () => void = useCallback(
    (onChange: () => void): (() => void) => {
      const list: MediaQueryList = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => {
        list.removeEventListener('change', onChange);
      };
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}

/** Under 1180 px the right panel and the code drawer are sheets over the canvas. */
export const NARROW_QUERY: string = '(max-width: 1179.98px)';

/** Under 768 px (Tailwind's `md`) the sidebar is a sheet too. */
export const PHONE_QUERY: string = '(max-width: 767.98px)';
