import type { FitInsets } from './fit-insets.ts';

/** Marks a bar that floats over the canvas, by the edge it sits at: `data-floating-bar="top"`. */
const TOP_BARS: string = '[data-floating-bar="top"]';
const BOTTOM_BARS: string = '[data-floating-bar="bottom"]';

function isOver(bar: DOMRect, surface: DOMRect): boolean {
  const isBeside: boolean = bar.right <= surface.left || bar.left >= surface.right;
  const isAboveOrBelow: boolean = bar.bottom <= surface.top || bar.top >= surface.bottom;
  return !isBeside && !isAboveOrBelow;
}

function barsOver(surface: HTMLElement, selector: string): DOMRect[] {
  const canvas: HTMLElement = surface.closest('main') ?? surface;
  const surfaceRect: DOMRect = surface.getBoundingClientRect();
  return [...canvas.querySelectorAll(selector)]
    .map((bar) => bar.getBoundingClientRect())
    .filter((bar) => isOver(bar, surfaceRect));
}

/** The room the floating bars take at the top and bottom of `surface` now, for a fit to keep free. */
export function measureFitInsets(surface: HTMLElement): FitInsets {
  const { top, bottom } = surface.getBoundingClientRect();
  const topRooms: number[] = barsOver(surface, TOP_BARS).map((bar) => bar.bottom - top);
  const bottomRooms: number[] = barsOver(surface, BOTTOM_BARS).map((bar) => bottom - bar.top);
  return { top: Math.max(0, ...topRooms), bottom: Math.max(0, ...bottomRooms) };
}
