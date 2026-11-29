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
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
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
});
