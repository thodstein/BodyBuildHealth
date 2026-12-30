/**
 * periodization-hub-compliance.test.tsx — L-Pd4: реальные данные в ComplianceCard
 * внутри PeriodizationHub + живое сравнение программ (L-Q3).
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within, act } from '@testing-library/react';
import { PeriodizationHub } from '../PeriodizationHub';
import { localIsoDate, mondayOfIso, shiftIsoDate } from '../../../../core/local-date';
import { notifyPlRuntimeSaved } from '../../../../core/pl-runtime-events';

function makeBbProgram(id: string, title: string, weeksSpec: Array<{ week: number; sessions: number }>) {
  return {
    meta: {
      id,
      title,
      author: 'test',
      goal: 'hypertrophy',
      level: 'intermediate',
      daysPerWeek: weeksSpec[0]?.sessions || 1,
      weeks: weeksSpec.length,
      direction: 'bb',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: 'custom',
    },
    bb: {
      direction: 'bb',
      microcycleTemplate: { daySlots: [] },
      volumeBudget: {},
      progression: { loadStrategy: 'double_progression', deloadProtocol: 'pump', intensityTechniques: ['none'] },
      constraints: { equipment: [] },
      weeks: weeksSpec.map((spec) => ({
        week: spec.week,
        phase: 'accumulation',
        deload: false,
        sessions: Array.from({ length: spec.sessions }, (_, s) => ({
          id: `${id}-w${spec.week}-s${s}`,
          name: `День ${s + 1}`,
          focus: 'Upper',
          blocks: [
            {
              id: `${id}-w${spec.week}-s${s}-b0`,
              type: 'compound',
              exerciseName: 'Жим лёжа',
              muscle: 'chest',
              role: 'primary',
              sets: [
                { reps: 8, rir: 2 },
                { reps: 8, rir: 2 },
              ],
            },
          ],
        })),
      })),
    },
  };
}

function runtimeDays(count: number) {
  return [
    ...Array.from({ length: count }, (_, i) => ({ name: `День ${i + 1}`, exercises: [{}] })),
    { name: 'Пусто', exercises: [] },
  ];
}

function complianceRegion(container: HTMLElement): HTMLElement {
  const region = container.querySelector('.tstudio-period-compliance');
  expect(region, 'ComplianceCard регион').not.toBeNull();
  return region as HTMLElement;
}

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  cleanup();
  delete (window as any).showToast;
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('PeriodizationHub — ComplianceCard на реальных данных (L-Pd4)', () => {
  it('программа + sidecar + дневник: завершённая низкая неделя 50% и текущая 33%; делод — только по завершённым', () => {
    const today = localIsoDate();
    const monday = mondayOfIso(today)!;
    const prevMonday = shiftIsoDate(monday, -7);
    const prevPrevMonday = shiftIsoDate(monday, -14);
    const program = makeBbProgram('p-bb', 'Гипертрофия', [
      { week: 1, sessions: 2 },
      { week: 2, sessions: 2 },
      { week: 3, sessions: 3 },
    ]);
    localStorage.setItem('he_user_programs', JSON.stringify([program]));
    localStorage.setItem(
      'he_pl_runtime',
      JSON.stringify({ days: runtimeDays(3), week: 3, startDate: monday, track: 'bb' }),
    );
    localStorage.setItem(
      'he_pl_runtime_src',
      JSON.stringify({ programId: 'p-bb', week: 3, startDate: monday, enabled: true, token: null }),
    );
    localStorage.setItem(
      'he_workout_log_v2',
      JSON.stringify([
        { date: prevPrevMonday }, // неделя 1 (завершена): 1 из 2 = 50%
        { date: prevMonday }, // неделя 2 (завершена): 2 из 2 = 100%
        { date: shiftIsoDate(prevMonday, 2) },
        { date: today }, // неделя 3 (идёт): 1 из 3 = 33%
      ]),
    );

    const { container } = render(<PeriodizationHub initialMode="designer" />);
    const region = complianceRegion(container);
    expect(within(region).getByRole('heading', { name: 'Соблюдение плана' })).toBeTruthy();
    expect(within(region).queryByText('Нет данных о выполнении')).toBeNull();

    const table = within(region).getByRole('table', { name: 'Выполнение по неделям' });
    const rows = table.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain('50%');
    expect(rows[1].textContent).toContain('100%');
    expect(rows[2].textContent).toContain('33%');
    expect(within(region).getByRole('note').textContent).toContain('ниже 70%');
    // идущая неделя 3 (33%) не тянет среднее вниз: по завершённым (50% и 100%) → 75%, тон ok
    const metrics = within(region).getByRole('group', { name: 'Сводка выполнения плана' });
    const avg = within(metrics).getByText('75%');
    expect(avg.closest('.tstudio-metric-v')?.getAttribute('data-tone')).toBe('ok');
    expect(within(metrics).getByText('Среднее выполнение по завершённым неделям')).not.toBeNull();
    expect(within(metrics).queryByText('61%')).toBeNull();

    const toast = vi.fn();
    (window as any).showToast = toast;
    fireEvent.click(within(region).getByRole('button', { name: 'Предложить делод' }));

    const payload = JSON.parse(localStorage.getItem('he_planner_apply') || 'null');
    expect(payload).toMatchObject({
      kind: 'deload',
      label: 'Делод по приверженности',
      data: { volumeMult: 0.5, rirShift: 2, weeks: [1] }, // текущая неделя 3 (33%) в делод не попадает
    });
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast.mock.calls[0][1]).toBe('info');
  });

  it('только he_pl_runtime: текущая неделя ещё идёт (50%) — карточка честная, но делод не предлагается', () => {
    const today = localIsoDate();
    const monday = mondayOfIso(today)!;
    localStorage.setItem(
      'he_pl_runtime',
      JSON.stringify({ days: runtimeDays(2), week: 1, startDate: monday, track: 'bb' }),
    );
    localStorage.setItem('he_workout_log_v2', JSON.stringify([{ date: today }]));

    const { container } = render(<PeriodizationHub initialMode="designer" />);
    const region = complianceRegion(container);
    const table = within(region).getByRole('table', { name: 'Выполнение по неделям' });
    const rows = table.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('50%');
    // единственная неделя идёт → средний адхеренс честно «—» с подсказкой, не 50% и не warn
    const metrics = within(region).getByRole('group', { name: 'Сводка выполнения плана' });
    expect(within(metrics).getByText('—')).not.toBeNull();
    expect(within(metrics).queryByText('50%')).toBeNull();
    expect(within(metrics).getByText('Нет завершённых недель — идущая неделя не усредняется')).not.toBeNull();
    expect(metrics.querySelector('.tstudio-metric-v[data-tone="warn"]')).toBeNull();
    // неделя не завершена → кнопки делода нет, he_planner_apply не пишется, и заметки «Возможен делод» нет
    expect(within(region).queryByRole('button', { name: 'Предложить делод' })).toBeNull();
    expect(within(region).queryByText(/Возможен делод/)).toBeNull();
    expect(within(region).getByText('идёт')).toBeTruthy();
    expect(localStorage.getItem('he_planner_apply')).toBeNull();
  });

  it('свежий понедельник: идущая неделя 0% не роняет среднее завершённой 100% (тон ok, без warn и делода)', () => {
    const today = localIsoDate();
    const monday = mondayOfIso(today)!;
    const prevMonday = shiftIsoDate(monday, -7);
    const program = makeBbProgram('p-monday', 'Гипертрофия', [
      { week: 1, sessions: 2 },
      { week: 2, sessions: 2 },
    ]);
    localStorage.setItem('he_user_programs', JSON.stringify([program]));
    localStorage.setItem(
      'he_pl_runtime',
      JSON.stringify({ days: runtimeDays(2), week: 2, startDate: monday, track: 'bb' }),
    );
    localStorage.setItem(
      'he_pl_runtime_src',
      JSON.stringify({ programId: 'p-monday', week: 2, startDate: monday, enabled: true, token: null }),
    );
    localStorage.setItem(
      'he_workout_log_v2',
      JSON.stringify([{ date: prevMonday }, { date: shiftIsoDate(prevMonday, 1) }]),
    );

    const { container } = render(<PeriodizationHub initialMode="designer" />);
    const region = complianceRegion(container);
    const table = within(region).getByRole('table', { name: 'Выполнение по неделям' });
    const rows = table.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('100%');
    expect(rows[1].textContent).toContain('0%');
    expect(rows[1].textContent).toContain('идёт');

    const metrics = within(region).getByRole('group', { name: 'Сводка выполнения плана' });
    const avg = within(metrics).getByText('100%');
    expect(avg.closest('.tstudio-metric-v')?.getAttribute('data-tone')).toBe('ok');
    expect(metrics.querySelector('.tstudio-metric-v[data-tone="warn"]')).toBeNull();
    expect(within(region).queryByRole('note')).toBeNull();
    expect(within(region).queryByRole('button', { name: 'Предложить делод' })).toBeNull();
  });

  it('только he_pl_runtime: завершённая неделя с якорем в прошлом (50%) → делод предлагается', () => {
    const today = localIsoDate();
    const monday = mondayOfIso(today)!;
    const prevMonday = shiftIsoDate(monday, -7);
    localStorage.setItem(
      'he_pl_runtime',
      JSON.stringify({ days: runtimeDays(2), week: 1, startDate: prevMonday, track: 'bb' }),
    );
    localStorage.setItem('he_workout_log_v2', JSON.stringify([{ date: prevMonday }]));

    const { container } = render(<PeriodizationHub initialMode="designer" />);
    const region = complianceRegion(container);
    const table = within(region).getByRole('table', { name: 'Выполнение по неделям' });
    const rows = table.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('50%');

    fireEvent.click(within(region).getByRole('button', { name: 'Предложить делод' }));
    const payload = JSON.parse(localStorage.getItem('he_planner_apply') || 'null');
    expect(payload?.kind).toBe('deload');
    expect(payload?.data?.weeks).toEqual([1]);
  });

  it('PL-программа из шаблона цикла (sourceCycleId без customWeeks): недели синтезируются для приверженности', () => {
    const today = localIsoDate();
    const monday = mondayOfIso(today)!;
    const lastMonday = shiftIsoDate(monday, -7);
    const plProgram = {
      meta: {
        id: 'p-pl-cycle',
        title: 'ПЛ из шаблона',
        author: 'test',
        goal: 'powerlifting',
        level: 'intermediate',
        daysPerWeek: 3,
        weeks: 12,
        direction: 'pl',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        source: 'cloned_cycle',
      },
      pl: { direction: 'pl', sourceCycleId: 'cycle-01', schedule: [], weakPoints: [], notes: '', workMax: {} },
    };
    localStorage.setItem('he_user_programs', JSON.stringify([plProgram]));
    // he_pl_runtime нет: без синтеза недель из шаблона карточка осталась бы пустой
    localStorage.setItem(
      'he_pl_runtime_src',
      JSON.stringify({ programId: 'p-pl-cycle', week: 2, startDate: monday, enabled: true, token: null }),
    );
    localStorage.setItem(
      'he_workout_log_v2',
      JSON.stringify([{ date: lastMonday }, { date: shiftIsoDate(lastMonday, 2) }, { date: today }]),
    );

    const { container } = render(<PeriodizationHub initialMode="designer" />);
    const region = complianceRegion(container);
    expect(within(region).queryByText('Нет данных о выполнении')).toBeNull();
    const table = within(region).getByRole('table', { name: 'Выполнение по неделям' });
    const rows = table.querySelectorAll('tbody tr');
    // шаблон cycle-01: 12 недель × 3 дня с упражнениями; окно вокруг текущей недели 2 → недели 1 и 2
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('3');
    expect(rows[0].textContent).toContain('67%'); // неделя 1 (завершена): 2 из 3
    expect(rows[1].textContent).toContain('33%'); // неделя 2 (идёт): 1 из 3

    fireEvent.click(within(region).getByRole('button', { name: 'Предложить делод' }));
    const payload = JSON.parse(localStorage.getItem('he_planner_apply') || 'null');
    expect(payload?.kind).toBe('deload');
    expect(payload?.data?.weeks).toEqual([1]);
  });

  it('без плана: EmptyState «Нет данных о выполнении», таблицы и кнопки делода нет', () => {
    const { container } = render(<PeriodizationHub initialMode="designer" />);
    const region = complianceRegion(container);
    expect(within(region).getByText('Нет данных о выполнении')).toBeTruthy();
    expect(within(region).queryByRole('table', { name: 'Выполнение по неделям' })).toBeNull();
    expect(within(region).queryByRole('button', { name: 'Предложить делод' })).toBeNull();
  });

  it('перечитывает данные по сигналу he_pl_runtime (страница не перемонтируется)', () => {
    const today = localIsoDate();
    const monday = mondayOfIso(today)!;
    const { container } = render(<PeriodizationHub initialMode="designer" />);
    expect(within(complianceRegion(container)).getByText('Нет данных о выполнении')).toBeTruthy();

    localStorage.setItem(
      'he_pl_runtime',
      JSON.stringify({ days: runtimeDays(2), week: 1, startDate: monday, track: 'bb' }),
    );
    localStorage.setItem('he_workout_log_v2', JSON.stringify([{ date: today }]));
    act(() => {
      notifyPlRuntimeSaved();
    });

    const table = within(complianceRegion(container)).getByRole('table', { name: 'Выполнение по неделям' });
    const rows = table.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('50%');
  });
});

describe('PeriodizationHub — сравнение программ A/B (L-Q3)', () => {
  it('показывает две сохранённые программы в таблице, меняет A/B и не даёт выбрать одну программу с двух сторон', () => {
    localStorage.setItem(
      'he_user_programs',
      JSON.stringify([
        makeBbProgram('p-alpha', 'Альфа', [{ week: 1, sessions: 1 }]),
        makeBbProgram('p-beta', 'Бета', [{ week: 1, sessions: 1 }]),
        makeBbProgram('p-gamma', 'Гамма', [{ week: 1, sessions: 1 }]),
      ]),
    );
    const { container } = render(<PeriodizationHub initialMode="designer" />);
    expect(container.querySelector('.tstudio-quality-compare')).not.toBeNull();

    let table = screen.getByRole('table', { name: 'Сравнение программ A и B' });
    expect(within(table).getByRole('columnheader', { name: 'A · Альфа' })).toBeTruthy();
    expect(within(table).getByRole('columnheader', { name: 'B · Бета' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Сравнение программ' })).toBeTruthy();

    // выбор третьей программы в B — стороны остаются разными
    fireEvent.click(screen.getByRole('button', { name: /Программа B/ }));
    let dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /Гамма/ }));
    table = screen.getByRole('table', { name: 'Сравнение программ A и B' });
    expect(within(table).getByRole('columnheader', { name: 'A · Альфа' })).toBeTruthy();
    expect(within(table).getByRole('columnheader', { name: 'B · Гамма' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Поменять A/B' }));
    table = screen.getByRole('table', { name: 'Сравнение программ A и B' });
    expect(within(table).getByRole('columnheader', { name: 'A · Гамма' })).toBeTruthy();
    expect(within(table).getByRole('columnheader', { name: 'B · Альфа' })).toBeTruthy();

    // выбор в B программы, которая сейчас в A, → авто-своп: B получает выбранную, A — прежнюю B
    fireEvent.click(screen.getByRole('button', { name: /Программа B/ }));
    dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /Гамма/ }));
    table = screen.getByRole('table', { name: 'Сравнение программ A и B' });
    expect(within(table).getByRole('columnheader', { name: 'A · Альфа' })).toBeTruthy();
    expect(within(table).getByRole('columnheader', { name: 'B · Гамма' })).toBeTruthy();
    expect(within(table).queryByRole('columnheader', { name: 'A · Гамма' })).toBeNull();
    expect(within(table).queryByRole('columnheader', { name: 'B · Альфа' })).toBeNull();

    // выбор в A программы, которая сейчас в B, → тоже своп (стороны не дублируются)
    fireEvent.click(screen.getByRole('button', { name: /Программа A/ }));
    dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /Гамма/ }));
    table = screen.getByRole('table', { name: 'Сравнение программ A и B' });
    expect(within(table).getByRole('columnheader', { name: 'A · Гамма' })).toBeTruthy();
    expect(within(table).getByRole('columnheader', { name: 'B · Альфа' })).toBeTruthy();
  });

  it('одной программы недостаточно: EmptyState вместо таблицы', () => {
    localStorage.setItem(
      'he_user_programs',
      JSON.stringify([makeBbProgram('p-one', 'Одна', [{ week: 1, sessions: 1 }])]),
    );
    render(<PeriodizationHub initialMode="designer" />);
    expect(screen.getByText('Нужно минимум две программы')).toBeTruthy();
    expect(screen.queryByRole('table', { name: 'Сравнение программ A и B' })).toBeNull();
  });
});
