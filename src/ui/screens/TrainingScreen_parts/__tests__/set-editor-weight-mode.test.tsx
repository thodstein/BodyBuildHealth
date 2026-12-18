/**
 * Редактор подходов на телефоне и режим веса.
 *
 * Регрессы, которые держит тест:
 *  - режим `%1RM` определяется по сохранённому сета (а не всегда `кг`), иначе
 *    сохранённый процент прятался;
 *  - строка подхода несёт `data-weight-mode`, а поле процента — `.bb-set-field--pct`
 *    с `data-label`: на мобильной сетке CSS ставит его в третью колонку второй строки
 *    (авто-размещение клало поле в 28px-колонку индекса).
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { SetEditor } from '../ProgramEditorComponents';
import type { UserSet } from '../../../../engines/user-program/user-program.types';

function renderSets(sets: UserSet[]) {
  return render(<SetEditor sets={sets} onChange={() => undefined} muscle="chest" workMax={{ chest: 100 }} />);
}

describe('SetEditor — режим веса', () => {
  it('сохранённый %1RM открывается в режиме процентов с подписью', () => {
    const sets: UserSet[] = [{ reps: 5, rir: 2, weightMode: 'pct', pctOf1RM: 0.75 }];
    const { container } = renderSets(sets);

    const row = container.querySelector('.bb-set-row');
    expect(row?.getAttribute('data-weight-mode')).toBe('pct');

    const pct = container.querySelector('.bb-set-field--pct');
    expect(pct).toBeTruthy();
    expect(pct?.getAttribute('data-label')).toBe('%1RM');
    expect(pct?.querySelector('input')?.getAttribute('aria-label')).toContain('Процент от 1ПМ');
  });

  it('без weightMode режим выводится из pctOf1RM (старые блоки)', () => {
    const sets = [{ reps: 5, rir: 2, pctOf1RM: 0.7 }] as UserSet[];
    const { container } = renderSets(sets);

    expect(container.querySelector('.bb-set-row')?.getAttribute('data-weight-mode')).toBe('pct');
  });

  it('обычные сеты остаются в килограммах, поля процента нет', () => {
    const sets: UserSet[] = [{ reps: 8, rir: 2, weight: 80, weightMode: 'kg' }];
    const { container } = renderSets(sets);

    expect(container.querySelector('.bb-set-row')?.getAttribute('data-weight-mode')).toBe('kg');
    expect(container.querySelector('.bb-set-field--pct')).toBeNull();
  });

  it('сохранённый 72.5% показывается как 72.5 и вводится без округления к целому', () => {
    const sets = [{ reps: 5, rir: 2, weightMode: 'pct', pctOf1RM: 0.725 }] as UserSet[];
    const onChange = vi.fn();
    render(<SetEditor sets={sets} onChange={onChange} muscle="chest" workMax={{ chest: 100 }} />);
    const input = screen.getByLabelText('Процент от 1ПМ подхода 1') as HTMLInputElement;
    expect(input.value).toBe('72.5');
    fireEvent.change(input, { target: { value: '80' } });
    const last = onChange.mock.calls.at(-1)?.[0] as UserSet[];
    expect(last[0].pctOf1RM).toBe(0.8);
  });

  it('undo/смена сета с legacy-режимом (без weightMode) пересчитывает видимый режим', () => {
    const pctLegacy = [{ reps: 5, rir: 2, pctOf1RM: 0.75 }] as UserSet[];
    const { container, rerender } = render(
      <SetEditor sets={pctLegacy} onChange={() => undefined} muscle="chest" workMax={{ chest: 100 }} />,
    );
    expect(container.querySelector('.bb-set-row')?.getAttribute('data-weight-mode')).toBe('pct');
    // Undo вернул обычный kg-сет без weightMode/pctOf1RM — UI должен стать kg.
    rerender(
      <SetEditor
        sets={[{ reps: 8, rir: 2, weight: 80 }] as UserSet[]}
        onChange={() => undefined}
        muscle="chest"
        workMax={{ chest: 100 }}
      />,
    );
    expect(container.querySelector('.bb-set-row')?.getAttribute('data-weight-mode')).toBe('kg');
  });

  it('после шаблона видимый режим следует за созданными сетами, даже если переключатель его менял', () => {
    const { container } = renderSets([{ reps: 8, rir: 2, weight: 80, weightMode: 'kg' }]);
    // Ручное переключение на %1RM (в модель kg ещё не записано переключение).
    fireEvent.click(screen.getByRole('button', { name: /кг · сменить/ }));
    expect(container.querySelector('.bb-set-row')?.getAttribute('data-weight-mode')).toBe('pct');
    // Шаблон копирует kg-модель → UI обязан вернуться в кг.
    fireEvent.click(screen.getByRole('button', { name: /3×8/ }));
    expect(container.querySelector('.bb-set-row')?.getAttribute('data-weight-mode')).toBe('kg');
  });

  it('🧮 (расчёт веса из %1RM) переводит видимый режим в кг', () => {
    const { container } = renderSets([{ reps: 8, rir: 2, weight: 80, weightMode: 'kg' }]);
    fireEvent.click(screen.getByRole('button', { name: /кг · сменить/ }));
    expect(container.querySelector('.bb-set-row')?.getAttribute('data-weight-mode')).toBe('pct');
    fireEvent.click(screen.getByLabelText('calc'));
    expect(container.querySelector('.bb-set-row')?.getAttribute('data-weight-mode')).toBe('kg');
  });
});
