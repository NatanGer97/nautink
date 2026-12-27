import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { ValidityBadge } from './validity-badge.tsx';
import { usePreviewStatusStore } from '../preview/preview-status.ts';

import type { PreviewEvent } from '../preview/preview-status.ts';

const BROKEN: PreviewEvent = {
  kind: 'failed',
  diagramId: 'd1',
  error: { message: 'Parse error on line 3', line: 3 },
};

function report(event: PreviewEvent): void {
  act(() => {
    usePreviewStatusStore.getState().report(event);
  });
}

afterEach(() => {
  usePreviewStatusStore.getState().reset();
});

describe('ValidityBadge', () => {
  it('should say Invalid when the code does not parse', () => {
    render(<ValidityBadge />);
    report(BROKEN);
    expect(screen.getByText('Invalid')).toBeTruthy();
  });

  it('should show nothing when the code is valid or empty', () => {
    const { container } = render(<ValidityBadge />);
    report({ kind: 'empty', diagramId: 'd1' });
    expect(container.textContent).toBe('');
    report(BROKEN);
    report({ kind: 'rendered', diagramId: 'd1', svg: '<svg/>', renderMs: 12 });
    expect(container.textContent).toBe('');
  });
});
