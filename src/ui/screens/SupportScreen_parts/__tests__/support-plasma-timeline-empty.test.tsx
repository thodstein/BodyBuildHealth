/**
 * support-plasma-timeline-empty.test.tsx — пустые данные T½:
 * блок плазмы честно сообщает об отсутствии веществ и не рисует график.
 */
import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import React from 'react';

vi.mock('../../../../engines/studios/plasma-timeline.engine', async () => {
  const actual = await vi.importActual<typeof import('../../../../engines/studios/plasma-timeline.engine')>(
    '../../../../engines/studios/plasma-timeline.engine',
  );
  return { ...actual, listPlasmaSubstances: () => [] };
});

import { SupportTimingPlanner } from '../SupportTimingPlanner';

describe('SupportTimingPlanner: плазма при пустых данных', () => {
  it('сообщает об отсутствии веществ с T½ и не показывает чипы/SVG', () => {
    const { container, unmount } = render(<SupportTimingPlanner />);
    const root = container.querySelector('[data-plasma-timeline]');
    expect(root).toBeTruthy();
    const empty = root?.querySelector('[data-plasma-empty]');
    expect(empty?.getAttribute('role')).toBe('status');
    expect(empty?.textContent || '').toContain('нет веществ с периодом полувыведения');
    expect(root?.querySelector('[data-plasma-chip]')).toBeNull();
    expect(root?.querySelector('[data-plasma-svg]')).toBeNull();
    expect(root?.querySelector('[data-plasma-input]')).toBeNull();
    unmount();
  });
});
