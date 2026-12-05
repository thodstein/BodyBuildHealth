/**
 * meso-heatmap-a11y.test.tsx — теплокарта доступна с клавиатуры.
 *
 * Ячейка SVG — интерактивный элемент (клик показывает toast). Для клавиатуры
 * и скринридера: role="button", aria-label; один tab-стоп на сетку и стрелки
 * (иначе 52 недели × 6 мышц = 312 остановок). Enter/Space повторяют клик.
 */
import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { fireEvent, render } from '@testing-library/react';
import { createBlank } from '../../../../engines/user-program/program-store';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';
import { MesoHeatmap } from '../MesoHeatmap';

function programWithSets(): UserProgram {
  const program = createBlank('bb');
  program.bb!.weeks[0].sessions[0].blocks = [
    {
      id: 'b1',
      type: 'compound',
      exerciseName: 'Жим лёжа',
      muscle: 'chest',
      role: 'primary',
      sets: [{ reps: 8, rir: 2 }],
    },
    {
      id: 'b2',
      type: 'accessory',
      exerciseName: 'Тяга',
      muscle: 'back',
      role: 'accessory',
      sets: [{ reps: 10, rir: 3 }],
    },
  ];
  return program;
}

describe('MesoHeatmap — клавиатура', () => {
  it('ячейки с подходами — role=button, tabIndex=0 и aria-label', () => {
    const { container } = render(<MesoHeatmap program={programWithSets()} dir="bb" />);
    const cells = Array.from(container.querySelectorAll('rect[role="button"]'));
    expect(cells.length).toBeGreaterThan(0);
    const chest = cells.find((cell) => (cell.getAttribute('aria-label') || '').startsWith('Грудь'));
    expect(chest).toBeTruthy();
    expect(chest!.getAttribute('tabindex')).toBe('0');
    expect(chest!.getAttribute('aria-label')).toContain('нед 1');
  });

  it('один tab-стоп на сетку: остальные ячейки вне Tab-порядка', () => {
    const { container } = render(<MesoHeatmap program={programWithSets()} dir="bb" />);
    const tabbable = container.querySelectorAll('rect[role="button"][tabindex="0"]');
    expect(tabbable).toHaveLength(1);
    expect(tabbable[0].getAttribute('aria-label')).toContain('Грудь');
    expect(tabbable[0].getAttribute('data-cell-m')).toBe('0');
    expect(tabbable[0].getAttribute('data-cell-w')).toBe('0');
  });

  it('Enter и Space повторяют клик (toast с деталями)', () => {
    const onToast = vi.fn();
    const { container } = render(<MesoHeatmap program={programWithSets()} dir="bb" onToast={onToast} />);
    const cell = container.querySelector('rect[role="button"]')!;

    fireEvent.keyDown(cell, { key: 'Enter' });
    fireEvent.keyDown(cell, { key: ' ' });
    expect(onToast).toHaveBeenCalledTimes(2);
    expect(onToast.mock.calls[0][0]).toContain('нед 1');
  });
});
