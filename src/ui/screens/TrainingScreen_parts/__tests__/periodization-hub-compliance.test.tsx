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

describe('PeriodizationHub — ротации и гибкое расписание (L-Pd3)', () => {
  it('без программы карточка показывает честное «Выберите программу…»', () => {
    const { container } = render(<PeriodizationHub initialMode="designer" />);
    const region = container.querySelector('.tstudio-period-rotation') as HTMLElement;
    expect(region).not.toBeNull();
    expect(within(region).getByRole('heading', { name: 'Ротации и гибкое расписание' })).toBeTruthy();
    expect(within(region).getByText('Выберите программу…')).toBeTruthy();
    expect(within(region).queryByRole('group', { name: 'Режим расписания' })).toBeNull();
  });

  it('выбранная программа: следующая сессия, режимы и дни недели сохраняются в he_studio_rotation_v1', () => {
    localStorage.setItem(
      'he_user_programs',
      JSON.stringify([makeBbProgram('p-rot', 'Ротация', [{ week: 1, sessions: 2 }])]),
    );
    const { container } = render(<PeriodizationHub initialMode="designer" />);
    const region = container.querySelector('.tstudio-period-rotation') as HTMLElement;
    expect(within(region).queryByText('Выберите программу…')).toBeNull();

    const nextText = within(region).getByText(/Следующая:/).textContent || '';
    expect(nextText).toContain('Следующая:');
    expect(nextText).toMatch(/День [12]/);
    expect(nextText).toMatch(/\d{4}-\d{2}-\d{2}/);

    fireEvent.click(within(region).getByRole('button', { name: 'Ротация A/B/C' }));
    expect(within(region).getByRole('button', { name: 'Ротация A/B/C' }).getAttribute('aria-pressed')).toBe('true');
    expect(JSON.parse(localStorage.getItem('he_studio_rotation_v1') || 'null')).toMatchObject({
      version: 1,
      mode: 'rotation',
    });

    fireEvent.click(within(region).getByRole('button', { name: 'Дни недели' }));
    expect(JSON.parse(localStorage.getItem('he_studio_rotation_v1') || 'null').mode).toBe('weekdays');

    const day1 = within(region).getByRole('group', { name: /День 1:/ });
    fireEvent.click(within(day1).getByRole('button', { name: 'Сб' }));
    const stored = JSON.parse(localStorage.getItem('he_studio_rotation_v1') || 'null');
    expect(stored.weekdays[0]).toBe(5);
    expect(within(day1).getByRole('button', { name: 'Сб' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('перенос следующей сессии: toast «Сессия перенесена на …», история сохранена, видна в списке', () => {
    localStorage.setItem(
      'he_user_programs',
      JSON.stringify([makeBbProgram('p-move', 'Перенос', [{ week: 1, sessions: 2 }])]),
    );
    const toast = vi.fn();
    (window as any).showToast = toast;
    const today = localIsoDate();
    const target = shiftIsoDate(today, 5);
    const { container } = render(<PeriodizationHub initialMode="designer" />);
    const region = container.querySelector('.tstudio-period-rotation') as HTMLElement;
    fireEvent.click(within(region).getByRole('button', { name: 'Ротация A/B/C' }));

    const input = within(region).getByLabelText('Перенести на…') as HTMLInputElement;
    fireEvent.change(input, { target: { value: target } });
    fireEvent.click(within(region).getByRole('button', { name: 'Перенести' }));

    expect(toast).toHaveBeenCalledWith(`Сессия перенесена на ${target}`, 'success');
    const stored = JSON.parse(localStorage.getItem('he_studio_rotation_v1') || 'null');
    expect(stored.moved).toHaveLength(1);
    expect(stored.moved[0]).toMatchObject({ date: target, movedFrom: today, dayIndex: 0 });
    // Исходная запись не удалена: оригинал с movedTo + перенесённая запись с movedFrom.
    const original = stored.log.find((e: any) => e.movedTo === target);
    expect(original).toMatchObject({ date: today, dayIndex: 0, status: 'moved', movedTo: target });
    const moved = stored.log.find((e: any) => e.movedFrom === today);
    expect(moved).toMatchObject({ date: target, dayIndex: 0, status: 'moved', movedFrom: today });

    // Следующая сессия показывает перенесённую дату, история — в UI.
    expect(within(region).getByText(/Следующая:/).textContent).toContain(target);
    const history = within(region).getByRole('list', { name: 'Последние переносы и пропуски' });
    expect(history.textContent).toContain('Перенос:');
    expect(history.textContent).toContain(target);
  });

  it('отклонённый перенос (нереальная дата 2026-02-31) без ложного успеха и без записи в историю', () => {
    localStorage.setItem(
      'he_user_programs',
      JSON.stringify([makeBbProgram('p-bad-date', 'Плохая дата', [{ week: 1, sessions: 2 }])]),
    );
    const toast = vi.fn();
    (window as any).showToast = toast;
    const { container } = render(<PeriodizationHub initialMode="designer" />);
    const region = container.querySelector('.tstudio-period-rotation') as HTMLElement;
    fireEvent.click(within(region).getByRole('button', { name: 'Ротация A/B/C' }));
    const input = within(region).getByLabelText('Перенести на…') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '2026-02-31' } });
    fireEvent.click(within(region).getByRole('button', { name: 'Перенести' }));

    expect(toast).not.toHaveBeenCalledWith(expect.stringContaining('Сессия перенесена'), expect.anything());
    const stored = JSON.parse(localStorage.getItem('he_studio_rotation_v1') || 'null');
    expect(stored?.moved ?? []).toHaveLength(0);
    expect(within(region).queryByText(/Сессия перенесена/)).toBeNull();
  });

  it('пропуск сессии пишется в журнал (missed) и ротация продолжается со следующего дня', () => {
    localStorage.setItem(
      'he_user_programs',
      JSON.stringify([makeBbProgram('p-skip', 'Пропуск', [{ week: 1, sessions: 3 }])]),
    );
    const { container } = render(<PeriodizationHub initialMode="designer" />);
    const region = container.querySelector('.tstudio-period-rotation') as HTMLElement;
    fireEvent.click(within(region).getByRole('button', { name: 'Ротация A/B/C' }));
    expect(within(region).getByText(/Следующая:/).textContent).toContain('День 1');

    fireEvent.click(within(region).getByRole('button', { name: 'Пропустить' }));
    const stored = JSON.parse(localStorage.getItem('he_studio_rotation_v1') || 'null');
    expect(stored.log.some((e: any) => e.status === 'missed' && e.dayIndex === 0)).toBe(true);
    expect(within(region).getByText(/Следующая:/).textContent).toContain('День 2');
    expect(within(region).getByRole('list', { name: 'Последние переносы и пропуски' }).textContent).toContain(
      'Пропуск:',
    );
  });
});

describe('PeriodizationHub — библиотека v2: GZCLP/nSuns/PPL/U/L/RP (L-Pd2)', () => {
  it('фильтр источника показывает v2-шаблоны; «Применить» шлёт split в планировщик тем же путём', () => {
    const { container } = render(<PeriodizationHub initialMode="designer" />);
    const library = container.querySelector('.tstudio-period-library') as HTMLElement;
    const sourceGroup = within(library).getByRole('group', { name: 'Источник программ' });
    fireEvent.click(within(sourceGroup).getByRole('button', { name: 'v2: GZCLP · nSuns · PPL · U/L · RP' }));

    const table = within(library).getByRole('table', { name: 'Библиотека программ' });
    const gzclpRow = within(table).getByText('GZCLP — T1/T2/T3 (4 дня)').closest('tr') as HTMLTableRowElement;
    expect(within(gzclpRow).getByText(/Шаблон по мотивам GZCLP/)).not.toBeNull();

    fireEvent.click(within(gzclpRow).getByRole('button', { name: 'Применить' }));
    const payload = JSON.parse(localStorage.getItem('he_planner_apply') || 'null');
    expect(payload).toMatchObject({ kind: 'split', label: 'Программа: GZCLP — T1/T2/T3 (4 дня)' });
    expect(payload.data.name).toBe('GZCLP — T1/T2/T3 (4 дня)');
    expect(payload.data.cycle[0]).toEqual(expect.arrayContaining(['Приседания со штангой']));
  });

  it('«Клонировать и редактировать» создаёт копию в he_user_programs и выбирает её в хабе', () => {
    const toast = vi.fn();
    (window as any).showToast = toast;
    const { container } = render(<PeriodizationHub initialMode="designer" />);
    const library = container.querySelector('.tstudio-period-library') as HTMLElement;
    const sourceGroup = within(library).getByRole('group', { name: 'Источник программ' });
    fireEvent.click(within(sourceGroup).getByRole('button', { name: 'v2: GZCLP · nSuns · PPL · U/L · RP' }));
    const table = within(library).getByRole('table', { name: 'Библиотека программ' });
    const rpRow = within(table)
      .getByText('RP-стиль гипертрофия — 4 дня, 5 недель')
      .closest('tr') as HTMLTableRowElement;
    fireEvent.click(within(rpRow).getByRole('button', { name: 'Клонировать и редактировать' }));

    const stored = JSON.parse(localStorage.getItem('he_user_programs') || '[]');
    expect(stored).toHaveLength(1);
    expect(stored[0].meta.parentId).toBe('lib2_rp_hypertrophy');
    expect(stored[0].meta.source).toBe('cloned_library');
    expect(stored[0].meta.title).toContain('RP-стиль гипертрофия');
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('Копия сохранена'), 'success');
    // Выбрана в хабе: показана как текущая программа экспорта и статус клонирования.
    expect(container.querySelector('[data-export="program-current"]')?.textContent).toContain('RP-стиль гипертрофия');
    expect(container.querySelector('[data-export="program-transfer-status"]')?.textContent).toContain('Клонировано');
  });

  it('квота хранилища при клонировании: честная ошибка без ложного «сохранено»', () => {
    const toast = vi.fn();
    (window as any).showToast = toast;
    const { container } = render(<PeriodizationHub initialMode="designer" />);
    const library = container.querySelector('.tstudio-period-library') as HTMLElement;
    const sourceGroup = within(library).getByRole('group', { name: 'Источник программ' });
    fireEvent.click(within(sourceGroup).getByRole('button', { name: 'v2: GZCLP · nSuns · PPL · U/L · RP' }));
    const table = within(library).getByRole('table', { name: 'Библиотека программ' });
    const gzclpRow = within(table).getByText('GZCLP — T1/T2/T3 (4 дня)').closest('tr') as HTMLTableRowElement;

    const setItemSpy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string) => {
      if (key === 'he_user_programs') throw new Error('QuotaExceededError');
    });
    try {
      fireEvent.click(within(gzclpRow).getByRole('button', { name: 'Клонировать и редактировать' }));
    } finally {
      setItemSpy.mockRestore();
    }
    expect(localStorage.getItem('he_user_programs')).toBeNull();
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('Копия не сохранена'), 'error');
    expect(container.querySelector('[data-export="program-transfer-status"]')?.textContent).toContain(
      'Копия не сохранена',
    );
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

describe('PeriodizationHub — сводка активного зала (X-09)', () => {
  it('в режиме «Дизайнер» рядом с экспортом смонтирована карточка «Зал и инвентарь»', () => {
    const { container } = render(<PeriodizationHub initialMode="designer" />);
    expect(container.querySelector('[data-gym="summary"]')?.textContent).toContain('Зал');
    expect(screen.getByRole('button', { name: 'Зал и инвентарь' })).not.toBeNull();
  });
});
