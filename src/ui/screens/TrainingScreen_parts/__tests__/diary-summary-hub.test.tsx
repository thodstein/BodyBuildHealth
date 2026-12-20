import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DiarySummaryHub } from '../DiarySummaryHub';
import { DiaryHubContext, type DiaryHubCtx } from '../diary-hub-context';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';
import { periodRange } from '../../../../engines/body-map.engine';
import type { StrengthLogEntry, WorkoutLog } from '../../../../core/types';

function makeHub(overrides: Partial<DiaryHubCtx> = {}): DiaryHubCtx {
  return {
    historyWorkouts: [],
    daysPerWeek: 0,
    level: 'intermediate',
    linked: null,
    trainingOutput: null,
    onGoRecord: undefined,
    onRefresh: () => {},
    ...overrides,
  } as unknown as DiaryHubCtx;
}

function renderHub(hub: DiaryHubCtx, props: { onOpenReport?: () => void } = {}) {
  return render(
    <DiaryHubContext.Provider value={hub}>
      <DiarySummaryHub {...props} />
    </DiaryHubContext.Provider>,
  );
}

function ssrHub(hub: DiaryHubCtx, props: { onOpenReport?: () => void } = {}): string {
  return renderToStaticMarkup(
    <DiaryHubContext.Provider value={hub}>
      <DiarySummaryHub {...props} />
    </DiaryHubContext.Provider>,
  );
}

function mkWorkout(
  date: string,
  opts: { id?: string; duration?: number; bench?: number; squat?: boolean } = {},
): WorkoutLog {
  const exercises: StrengthLogEntry[] = [];
  const benchW = opts.bench ?? 80;
  if (benchW > 0) {
    exercises.push({
      id: `${opts.id || date}_bench`,
      date,
      exerciseId: 'bench_press',
      exerciseName: 'Жим штанги лёжа',
      sets: [
        { weight: benchW, reps: 8, rir: 2 },
        { weight: benchW, reps: 8, rir: 2 },
        { weight: benchW, reps: 7, rir: 1 },
      ],
      totalVolume: benchW * 23,
      estimated1RM: Math.round(benchW * 1.2667),
      isCompound: true,
    });
  }
  if (opts.squat) {
    exercises.push({
      id: `${opts.id || date}_squat`,
      date,
      exerciseId: 'squat',
      exerciseName: 'Приседания',
      sets: [
        { weight: 100, reps: 5, rir: 2 },
        { weight: 100, reps: 5, rir: 2 },
      ],
      totalVolume: 1000,
      estimated1RM: 117,
      isCompound: true,
    });
  }
  return {
    id: opts.id || `w_${date}`,
    date,
    duration: opts.duration ?? 0,
    exercises,
    overallRPE: 8,
    recoveryBefore: 5,
    split: 'Upper',
  };
}

const TODAY = localIsoDate();
const WEEK = periodRange('week', TODAY);
const OLD_DATE = shiftIsoDate(TODAY, -70);

function currentWeekWorkouts(): WorkoutLog[] {
  const secondDate = TODAY === WEEK.from ? WEEK.to : TODAY;
  return [
    mkWorkout(WEEK.from, { id: 'cw1', duration: 60 }),
    mkWorkout(secondDate, { id: 'cw2', duration: 0, squat: true }),
  ];
}

function prevWeekWorkout(): WorkoutLog {
  return mkWorkout(WEEK.prevFrom, { id: 'pw1', duration: 30, bench: 70 });
}

beforeEach(() => {
  localStorage.clear();
  _resetProfileModuleStateForTests();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  _resetProfileModuleStateForTests();
});

describe('DiarySummaryHub — SSR smoke', () => {
  it('пустая история → empty state без NaN/undefined', () => {
    const html = ssrHub(makeHub({ historyWorkouts: [] }));
    expect(html).toContain('Итоги');
    expect(html).toContain('Пока нет тренировок — запишите первую');
    expect(html).not.toContain('NaN');
    expect(html).not.toContain('undefined');
    expect(html).not.toContain('Infinity');
    expect(html).not.toContain('Полный отчёт');
    expect(html).not.toContain('Поделиться PNG');
  });

  it('с историей → заголовок, переключатель периодов, карта с легендой, без NaN/undefined', () => {
    const html = ssrHub(
      makeHub({
        historyWorkouts: [...currentWeekWorkouts(), mkWorkout(OLD_DATE, { id: 'old', bench: 70 })],
        daysPerWeek: 4,
      }),
    );
    expect(html).toContain('Итоги');
    expect(html).toContain('Неделя');
    expect(html).toContain('Месяц');
    expect(html).toContain('Год');
    expect(html).toContain('Всё');
    expect(html).toContain('Карта мышц');
    expect(html).toContain('Грудь');
    expect(html).toContain('подх/нед');
    expect(html).toContain('Рекорды периода');
    expect(html).toContain('Жим штанги лёжа');
    expect(html).toContain('Топ упражнений');
    expect(html).toContain('Следующая сессия');
    expect(html).toContain('Регулярность');
    expect(html).toContain('нет базы для сравнения');
    expect(html).toContain('Поделиться PNG');
    expect(html).not.toContain('NaN');
    expect(html).not.toContain('undefined');
    expect(html).not.toContain('Infinity');
  });
});

describe('DiarySummaryHub — пустые состояния и CTA', () => {
  it('пустая история: CTA «Записать тренировку» вызывает onGoRecord; без него кнопки нет', () => {
    const onGoRecord = vi.fn();
    const first = renderHub(makeHub({ historyWorkouts: [], onGoRecord }));
    fireEvent.click(first.getByRole('button', { name: 'Записать тренировку' }));
    expect(onGoRecord).toHaveBeenCalledTimes(1);
    first.unmount();

    const second = renderHub(makeHub({ historyWorkouts: [] }));
    expect(second.queryByRole('button', { name: 'Записать тренировку' })).toBeNull();
  });

  it('история вне выбранной недели → честное пустое состояние периода и переход «Показать всё время»', () => {
    const { getByRole, getByText, container, queryByText } = renderHub(
      makeHub({ historyWorkouts: [mkWorkout(OLD_DATE, { id: 'old', bench: 70 })] }),
    );
    expect(getByText('За этот период тренировок нет')).toBeInTheDocument();
    expect(container.textContent || '').not.toContain('0 подх');
    expect(container.textContent || '').not.toContain('NaN');

    fireEvent.click(getByRole('button', { name: 'Показать всё время' }));
    expect(getByRole('button', { name: 'Всё' })).toHaveAttribute('aria-pressed', 'true');
    expect(getByText('Карта мышц')).toBeInTheDocument();
    expect(getByText(/Всё время/)).toBeInTheDocument();
    expect(queryByText('За этот период тренировок нет')).toBeNull();
    expect(container.textContent || '').not.toContain('NaN');
  });
});

describe('DiarySummaryHub — периоды и стрелки', () => {
  it('переключение периода и листание ‹ › по локальному календарю', () => {
    const { getByRole, queryByRole, container } = renderHub(makeHub({ historyWorkouts: currentWeekWorkouts() }));
    const weekBtn = getByRole('button', { name: 'Неделя' });
    expect(weekBtn).toHaveAttribute('aria-pressed', 'true');
    expect(getByRole('button', { name: 'Месяц' })).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(getByRole('button', { name: 'Месяц' }));
    expect(getByRole('button', { name: 'Месяц' })).toHaveAttribute('aria-pressed', 'true');
    expect(weekBtn).toHaveAttribute('aria-pressed', 'false');
    expect(container.textContent).toContain(periodRange('month', TODAY).label);

    fireEvent.click(getByRole('button', { name: 'Год' }));
    expect(container.textContent).toContain(periodRange('year', TODAY).label);

    fireEvent.click(getByRole('button', { name: 'Всё' }));
    expect(getByRole('button', { name: 'Всё' })).toHaveAttribute('aria-pressed', 'true');
    expect(container.textContent).toContain('Всё время');
    expect(queryByRole('button', { name: 'Предыдущий период' })).toBeNull();
    expect(queryByRole('button', { name: 'Следующий период' })).toBeNull();

    fireEvent.click(getByRole('button', { name: 'Неделя' }));
    expect(container.textContent).toContain(WEEK.label);
    expect(getByRole('button', { name: 'Следующий период' })).toBeDisabled();

    fireEvent.click(getByRole('button', { name: 'Предыдущий период' }));
    const prevWeek = periodRange('week', WEEK.prevAnchor);
    expect(container.textContent).toContain(prevWeek.label);
    expect(getByRole('button', { name: 'Следующий период' })).not.toBeDisabled();

    fireEvent.click(getByRole('button', { name: 'Следующий период' }));
    expect(container.textContent).toContain(WEEK.label);
    expect(getByRole('button', { name: 'Следующий период' })).toBeDisabled();
  });
});

describe('DiarySummaryHub — KPI, время и дельты', () => {
  it('есть прошлый равный период → дельты считаются; без него — «нет базы для сравнения»', () => {
    const withBase = renderHub(makeHub({ historyWorkouts: [...currentWeekWorkouts(), prevWeekWorkout()] }));
    const sessionsDelta = withBase.container.querySelector('[data-kpi-delta="sessions"]')?.textContent || '';
    expect(sessionsDelta).toContain('+1');
    expect(sessionsDelta).not.toContain('нет базы');
    const tonnageDelta = withBase.container.querySelector('[data-kpi-delta="tonnage"]')?.textContent || '';
    expect(tonnageDelta).toContain('+');
    expect(withBase.container.textContent || '').not.toContain('NaN');
    withBase.unmount();

    const noBase = renderHub(makeHub({ historyWorkouts: currentWeekWorkouts() }));
    expect(noBase.container.querySelector('[data-kpi-delta="sessions"]')?.textContent).toBe('нет базы для сравнения');
    expect(noBase.container.querySelector('[data-kpi-delta="sets"]')?.textContent).toBe('нет базы для сравнения');
    noBase.unmount();

    // Период «Всё» — без строк дельты вообще.
    const all = renderHub(makeHub({ historyWorkouts: currentWeekWorkouts() }));
    fireEvent.click(all.getByRole('button', { name: 'Всё' }));
    expect(all.container.querySelector('[data-kpi-delta="sessions"]')).toBeNull();
    expect(all.container.textContent || '').not.toContain('нет базы для сравнения');
  });

  it('время: без измеренной durationMin показывает «нет данных», а не 0 минут', () => {
    const { container } = renderHub(makeHub({ historyWorkouts: [mkWorkout(WEEK.from, { id: 'nodur', duration: 0 })] }));
    const tile = container.querySelector('[data-kpi="time"]');
    expect(tile?.textContent || '').toContain('нет данных');
    expect(tile?.textContent || '').toContain('длительность не записана');
    expect(tile?.textContent || '').not.toContain('0 мин');
    expect(container.textContent || '').not.toContain('NaN');
  });

  it('время: при измеренной durationMin показывает минуты, среднее и плотность', () => {
    const { container } = renderHub(makeHub({ historyWorkouts: [mkWorkout(WEEK.from, { id: 'dur', duration: 60 })] }));
    const tile = container.querySelector('[data-kpi="time"]');
    expect(tile?.textContent || '').toContain('60 мин');
    expect(tile?.textContent || '').toContain('ср. 60 мин');
    expect(tile?.textContent || '').toContain('кг/мин');
  });
});

describe('DiarySummaryHub — секции и действия', () => {
  it('рекорды, топ упражнений и следующая сессия используют реальные данные', () => {
    const { getByText, container } = renderHub(
      makeHub({
        historyWorkouts: [...currentWeekWorkouts(), mkWorkout(OLD_DATE, { id: 'old', bench: 70 })],
      }),
    );
    expect(getByText('Рекорды периода')).toBeInTheDocument();
    expect(getByText('Топ упражнений')).toBeInTheDocument();
    expect(getByText('Следующая сессия')).toBeInTheDocument();
    // PR по жиму: текущий 80×8 против базовых 70×8.
    expect(container.textContent || '').toContain('Жим штанги лёжа');
    expect(container.textContent || '').toContain('e1RM');
    // Двойная прогрессия от лучшего подхода 80×8 → 80×9.
    expect(container.textContent || '').toContain('80×9');
  });

  it('план → факт показывается для текущей недели, если есть trainingOutput.plan', () => {
    const hub = makeHub({
      historyWorkouts: currentWeekWorkouts(),
      trainingOutput: {
        plan: [
          {
            day: 1,
            name: 'День 1',
            duration: 60,
            intensity: 80,
            exercises: [{ id: 'bench_press', name: 'Жим штанги лёжа', group: 'chest', targetMuscle: 'chest', sets: 4 }],
          },
        ],
      } as unknown as DiaryHubCtx['trainingOutput'],
    });
    const { getByText, container } = renderHub(hub);
    expect(getByText('План → факт')).toBeInTheDocument();
    expect(container.textContent || '').toContain('выполнено');
  });

  it('«Полный отчёт →» вызывает onOpenReport; без пропа кнопки нет', () => {
    const onOpenReport = vi.fn();
    const withBtn = renderHub(makeHub({ historyWorkouts: currentWeekWorkouts() }), { onOpenReport });
    fireEvent.click(withBtn.getByRole('button', { name: 'Полный отчёт →' }));
    expect(onOpenReport).toHaveBeenCalledTimes(1);
    withBtn.unmount();

    const without = renderHub(makeHub({ historyWorkouts: currentWeekWorkouts() }));
    expect(without.queryByRole('button', { name: 'Полный отчёт →' })).toBeNull();
  });

  it('пол из профиля передаётся в модель тела', () => {
    const { container } = renderHub(
      makeHub({
        historyWorkouts: currentWeekWorkouts(),
        linked: { profile: { settings: { personal: { sex: 'female' } } } },
      }),
    );
    expect(container.querySelector('[data-muscle-map]')?.getAttribute('data-body-gender')).toBe('female');
  });
});

describe('DiarySummaryHub — единицы профиля (кг/lb)', () => {
  it('империал: KPI-тоннаж и рекорды/топ показывают lb; метрика остаётся кг', () => {
    const today = localIsoDate();
    const base = mkWorkout(shiftIsoDate(today, -30), { id: 'base_imp', bench: 70 });
    const cur = mkWorkout(today, { id: 'cur_imp', bench: 80 });

    // Метрика (по умолчанию) — привычные кг/т и e1RM.
    const metric = renderHub(makeHub({ historyWorkouts: [base, cur] }));
    const metricText = metric.container.textContent || '';
    expect(metric.container.querySelector('[data-kpi="tonnage"]')?.textContent || '').toContain('1.8 т');
    expect(metric.container.querySelector('[data-kpi="tonnage"]')?.textContent || '').not.toContain('lb');
    expect(metricText).toContain('80×8');
    expect(metricText).toContain('e1RM 101 кг');
    expect(metricText).not.toContain('NaN');
    metric.unmount();

    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { system: { preferredUnits: 'imperial' } } }));
    const { container } = renderHub(makeHub({ historyWorkouts: [base, cur] }));
    const tonnageTile = container.querySelector('[data-kpi="tonnage"]');
    expect(tonnageTile?.textContent || '').toContain('lb');
    expect(tonnageTile?.textContent || '').not.toContain(' кг');

    const text = container.textContent || '';
    expect(text).toContain('lb');
    expect(text).toContain('176.4×8');
    expect(text).toContain('e1RM 222.7 lb');
    expect(text).not.toContain('101 кг');
    expect(text).not.toContain('NaN');
    expect(text).not.toContain('undefined');
  });

  it('SSR в империале: lb в разметке, без NaN/undefined и без падения', () => {
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { system: { preferredUnits: 'imperial' } } }));
    const today = localIsoDate();
    const html = ssrHub(
      makeHub({
        historyWorkouts: [
          mkWorkout(shiftIsoDate(today, -30), { id: 'base_ssr', bench: 70 }),
          mkWorkout(today, { id: 'cur_ssr', bench: 80 }),
        ],
      }),
    );
    expect(html).toContain('lb');
    expect(html).not.toContain('NaN');
    expect(html).not.toContain('undefined');
    expect(html).not.toContain('Infinity');
  });
});
