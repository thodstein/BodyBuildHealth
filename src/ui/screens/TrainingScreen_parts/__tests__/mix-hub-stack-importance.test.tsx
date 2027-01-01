/** mix-hub-stack-importance.test.tsx — блок «Важность в стеке» в MixHub: 1–5, aria-pressed, rankStack. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { MixHub, StackImportancePanel } from '../MixHub';
import { STACK_IMPORTANCE_KEY } from '../../../../engines/studios/supplement-timeline.engine';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => cleanup());

describe('MixHub — важность стека БАД', () => {
  it('показывает добавки последнего микса и сохраняет важность 1–5 кнопками', () => {
    localStorage.setItem(
      'he_training_mixes',
      JSON.stringify([
        {
          id: 'm1',
          title: 'Микс',
          kind: 'mix',
          goal: 'pump',
          substances: [
            { id: 'creatine', name: 'Креатин', dose: '5', unit: 'г', mg: 5000 },
            { id: 'caffeine', name: 'Кофеин', dose: '200', unit: 'мг', mg: 200 },
          ],
          recommendations: null,
          date: '2026-09-01',
          ts: 1,
        },
      ]),
    );
    const { container } = render(<MixHub />);
    const block = container.querySelector('[data-stack-importance="true"]') as HTMLElement;
    expect(block).toBeTruthy();
    const rows = Array.from(block.querySelectorAll('[data-stack-importance-item]')) as HTMLElement[];
    expect(rows.map((r) => r.getAttribute('data-stack-importance-item'))).toEqual(['creatine', 'caffeine']);

    const btn = block.querySelector(
      '[data-stack-importance-item="creatine"] [data-stack-importance-btn="4"]',
    ) as HTMLButtonElement;
    expect(btn).toBeTruthy();
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    expect(btn.style.minHeight).toBe('44px');
    expect(btn.style.minWidth).toBe('44px');

    fireEvent.click(btn);
    expect(JSON.parse(localStorage.getItem(STACK_IMPORTANCE_KEY)!)).toEqual({ creatine: 4 });

    const pressed = container.querySelector(
      '[data-stack-importance-item="creatine"] [data-stack-importance-btn="4"]',
    ) as HTMLButtonElement;
    expect(pressed.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-stack-importance-summary="true"]')?.textContent).toContain('1 из 2');
    expect(block.querySelector('select, input[type="checkbox"]')).toBeNull();
  });

  it('ранжирует по важности (выше — раньше), пустой стек — подсказка', () => {
    const { container, rerender } = render(
      <StackImportancePanel
        items={[
          { id: 'creatine', name: 'Креатин' },
          { id: 'caffeine', name: 'Кофеин' },
        ]}
      />,
    );
    const rowIds = () =>
      Array.from(container.querySelectorAll('[data-stack-importance-item]')).map((el) =>
        el.getAttribute('data-stack-importance-item'),
      );
    expect(rowIds()).toEqual(['creatine', 'caffeine']);

    fireEvent.click(
      container.querySelector('[data-stack-importance-item="caffeine"] [data-stack-importance-btn="5"]') as HTMLElement,
    );
    expect(rowIds()).toEqual(['caffeine', 'creatine']);
    expect(JSON.parse(localStorage.getItem(STACK_IMPORTANCE_KEY)!)).toEqual({ caffeine: 5 });

    rerender(<StackImportancePanel items={[]} />);
    expect(container.querySelector('[data-stack-importance-empty="true"]')?.textContent).toContain('Сохраните микс');
    expect(container.querySelectorAll('[data-stack-importance-btn]').length).toBe(0);
  });

  it('битое хранилище: панель работает, оценки пустые', () => {
    localStorage.setItem(STACK_IMPORTANCE_KEY, '{oops');
    const { container } = render(<StackImportancePanel items={[{ id: 'creatine', name: 'Креатин' }]} />);
    const btn3 = container.querySelector('[data-stack-importance-btn="3"]') as HTMLButtonElement;
    expect(btn3.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(btn3);
    expect(btn3.getAttribute('aria-pressed')).toBe('true');
    expect(JSON.parse(localStorage.getItem(STACK_IMPORTANCE_KEY)!)).toEqual({ creatine: 3 });
  });
});
