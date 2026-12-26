import { afterEach, describe, expect, it } from 'vitest';

import { measureFitInsets } from './floating-bars.ts';

function box(element: HTMLElement, [left, top, width, height]: readonly number[]): HTMLElement {
  return Object.assign(element, {
    getBoundingClientRect: (): DOMRect => new DOMRect(left, top, width, height),
  });
}

/** A 400 by 600 canvas at 100, 50 with the given bars: edge, left, top, width, height. */
function canvasWith(bars: readonly [string, ...number[]][]): HTMLElement {
  const main = document.createElement('main');
  const surface = box(document.createElement('div'), [100, 50, 400, 600]);
  main.append(surface);
  for (const [edge, ...rect] of bars) {
    const bar = box(document.createElement('div'), rect);
    bar.dataset.floatingBar = edge;
    main.append(bar);
  }
  document.body.append(main);
  return surface;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('measureFitInsets', () => {
  it('should keep nothing free when no bar floats over the canvas', () => {
    expect(measureFitInsets(canvasWith([]))).toEqual({ top: 0, bottom: 0 });
  });

  it('should reach past the lowest top bar and the highest bottom bar', () => {
    const surface = canvasWith([
      ['top', 116, 66, 200, 38],
      ['top', 200, 114, 200, 46],
      ['bottom', 300, 596, 180, 38],
      ['bottom', 116, 540, 368, 46],
    ]);
    expect(measureFitInsets(surface)).toEqual({ top: 110, bottom: 110 });
  });

  it('should ignore bars over the other half of Split', () => {
    const surface = canvasWith([
      ['top', 516, 66, 200, 38],
      ['bottom', 116, 700, 200, 38],
    ]);
    expect(measureFitInsets(surface)).toEqual({ top: 0, bottom: 0 });
  });
});
