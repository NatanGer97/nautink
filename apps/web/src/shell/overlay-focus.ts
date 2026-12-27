import { useRef } from 'react';

import { focusOverlayContainer } from './focus-overlay.ts';

import type { RefObject } from 'react';

const OPEN_DIALOG: string = '[role="dialog"][data-state="open"]';

export interface OverlayFocus {
  onOpenAutoFocus: (event: Event) => void;
  onCloseAutoFocus: (event: Event) => void;
}

/**
 * Focus for a sheet opened by a button outside it: the sheet itself gets the focus, and closing it
 * gives the focus back to what had it, unless another dialog took over.
 */
export function useOverlayFocus(): OverlayFocus {
  const openerRef: RefObject<Element | null> = useRef<Element | null>(null);
  return {
    onOpenAutoFocus: (event: Event): void => {
      openerRef.current = document.activeElement;
      focusOverlayContainer(event);
    },
    onCloseAutoFocus: (event: Event): void => {
      event.preventDefault();
      const opener: Element | null = openerRef.current;
      const isReplaced: boolean = document.querySelector(OPEN_DIALOG) !== null;
      if (!isReplaced && opener instanceof HTMLElement) {
        opener.focus();
      }
    },
  };
}
