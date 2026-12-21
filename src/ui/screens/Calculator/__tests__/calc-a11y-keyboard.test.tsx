/**
 * calc-a11y-keyboard.test.tsx — H7: заголовки-переключатели калькулятора
 * работают с клавиатуры (role=button, Enter/Space, aria-expanded), а ключевые
 * предупреждения читаются (шрифт ≥9px, не 6–7px).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react';
import { AutoCalculator } from '../AutoCalculator';
import { SafetyDepletion, SafetyProtocolWarnings } from '../CalcSafetyLayer';

describe('H7: клавиатурные заголовки CalcMapperCard', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('заголовок «Предупреждения о курсе» переключается Enter/Space и отдаёт aria-expanded', async () => {
    const { container } = render(
      React.createElement(AutoCalculator, {
        embedded: true,
        courseWeek: 6,
        onApply: () => {},
        courseLinked: [
          {
            id: '1',
            substanceId: 'bold_undec',
            doseValue: 400,
            doseUnit: 'mg',
            frequency: '2/wk',
            startWeek: 1,
            endWeek: 12,
          },
        ] as any,
      }),
    );
    const header = await waitFor(() => {
      const el = Array.from(container.querySelectorAll('[data-toggle-a11y]')).find((n) =>
        (n.textContent || '').includes('Предупреждения о курсе'),
      ) as HTMLElement;
      expect(el).toBeTruthy();
      return el;
    });
    expect(header.getAttribute('role')).toBe('button');
    expect(header.getAttribute('tabindex')).toBe('0');
    expect(header.getAttribute('aria-expanded')).toBe('true');

    fireEvent.keyDown(header, { key: 'Enter' });
    await waitFor(() => expect(header.getAttribute('aria-expanded')).toBe('false'));
    fireEvent.keyDown(header, { key: ' ' });
    await waitFor(() => expect(header.getAttribute('aria-expanded')).toBe('true'));
    expect(container.querySelectorAll('[data-toggle-a11y]').length).toBeGreaterThanOrEqual(8);
  });
});

describe('H7: читаемость предупреждений (≥9px)', () => {
  it('SafetyProtocolWarnings и SafetyDepletion не используют 6–7px для текста', () => {
    const w = render(
      React.createElement(SafetyProtocolWarnings, {
        rec: { protocolWarnings: ['⚠ ТЕСТ-ПРЕДУПРЕЖДЕНИЕ КУРСА'] } as any,
      }),
    );
    const warnText = Array.from(w.container.querySelectorAll('div')).find(
      (d) => (d.textContent || '').trim() === '⚠ ТЕСТ-ПРЕДУПРЕЖДЕНИЕ КУРСА',
    ) as HTMLElement;
    expect(warnText).toBeTruthy();
    expect(parseFloat(warnText.style.fontSize)).toBeGreaterThanOrEqual(9);

    const dep = render(
      React.createElement(SafetyDepletion, {
        planResult: {
          depletionWarnings: [
            {
              depleterName: 'Цинк',
              depletedName: 'Медь',
              severity: 'medium',
              mechanism: 'конкуренция за всасывание',
              recommendation: 'проверить медь',
            },
          ],
        } as any,
      }),
    );
    const mech = Array.from(dep.container.querySelectorAll('div')).find(
      (d) => (d.textContent || '').trim() === 'конкуренция за всасывание',
    ) as HTMLElement;
    expect(mech).toBeTruthy();
    expect(parseFloat(mech.style.fontSize)).toBeGreaterThanOrEqual(9);
  });
});
