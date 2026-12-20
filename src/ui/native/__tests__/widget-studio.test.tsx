/**
 * widget-studio.test.tsx — «Студия виджетов» (WidgetsSetupCard):
 * 12 карточек с живыми превью из collectSummary/collectTraining/collectCompliance
 * и рутины дня, переключение подсказки «Настроить» с aria-expanded, реальные
 * закрепление и общее обновление данных, честные «нет данных» без коллекторов,
 * пересчёт тоннажа/e1RM в единицах профиля (metric/imperial).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { WidgetsSetupCard } from '../WidgetsSetupCard';
import { buildWidgetPreviewContent, localizeSummarySetText, type WidgetPreviewData } from '../WidgetStudioPreview';
import { _resetProfileModuleStateForTests } from '../../../core/profile-manager';
import { formatWeight } from '../../../core/profile-units';
import { localIsoDate } from '../../../core/local-date';

const mocks = vi.hoisted(() => ({
  syncAllWidgets: vi.fn(),
  collectSummary: vi.fn(),
  collectTraining: vi.fn(),
  collectCompliance: vi.fn(),
  requestPinWidget: vi.fn(),
  setWidgetOpacity: vi.fn(),
  widgetOpacity: vi.fn(),
}));

vi.mock('../widget-sync', () => ({
  syncAllWidgets: mocks.syncAllWidgets,
  collectSummary: mocks.collectSummary,
  collectTraining: mocks.collectTraining,
  collectCompliance: mocks.collectCompliance,
}));

vi.mock('../../../core/widget-bridge', () => ({
  requestPinWidget: mocks.requestPinWidget,
  setWidgetOpacity: mocks.setWidgetOpacity,
  widgetOpacity: mocks.widgetOpacity,
  WIDGET_OPACITIES: [70, 85, 100],
}));

function baseResult(overrides: Record<string, unknown> = {}) {
  return {
    drainedWaterMl: 0,
    drainedWaterRemovedMl: 0,
    drainedFoods: 0,
    drainedFoodsRemoved: 0,
    tasksToggled: 0,
    tasksAdded: 0,
    notesAdded: 0,
    setsAdded: 0,
    workoutsStarted: 0,
    workoutsFinished: 0,
    setsPending: 0,
    trainingOk: true,
    workoutOk: true,
    complianceOk: true,
    nutritionOk: true,
    calendarOk: true,
    notesOk: true,
    ...overrides,
  };
}

function makeSummary(volumeKg = 12400, units: 'metric' | 'imperial' = 'metric') {
  const bestSet = units === 'imperial' ? '220.5×5' : '100×5';
  return {
    version: 1,
    updatedAt: 1,
    units,
    goalSessionsPerWeek: 4,
    streakWeeks: 2,
    restDaysThisWeek: 1,
    weeks: [{ start: '2026-12-14', sessions: 3, sets: 42, volumeKg, durationMin: 120 }],
    days: [],
    prs: [],
    weekPr: null,
    exerciseOrder: ['Жим штанги лёжа'],
    exercises: {
      'Жим штанги лёжа': {
        bestE1rm: 112.5,
        bestWeight: 100,
        bestSet,
        lastDate: '2026-12-20',
        lastSet: bestSet,
        delta4wKg: 2.5,
      },
    },
  };
}

function makeTraining() {
  return {
    title: 'Верх A',
    subtitle: '5 упр. · 18 подх.',
    live: false,
    progress: 0,
    weekProgress: 75,
    meta: '',
    actionLabel: '',
    actionTarget: '',
    nextExercise: '',
    lastSessionDate: '',
    lastSessionVolume: 0,
    dayLabel: 'Верх A',
    dayIndex: 0,
    planDays: 4,
  };
}

function seedRealSummaryFixture(units: 'metric' | 'imperial') {
  localStorage.clear();
  _resetProfileModuleStateForTests();
  localStorage.setItem(
    'he_profile_v2',
    JSON.stringify({
      name: '',
      id: '',
      settings: { system: { preferredUnits: units }, training: { daysPerWeek: 4 } },
    }),
  );
  const today = localIsoDate();
  const sessions = [
    {
      sessionId: 's_real_1',
      date: today,
      startTime: '10:00',
      endTime: '11:00',
      durationMin: 60,
      focus: 'Верх',
      exercises: [
        {
          exerciseId: 'bench_press',
          exerciseName: 'Жим штанги лёжа',
          pattern: 'horizontal_push',
          muscleGroup: 'chest',
          order: 1,
          sets: [
            { setNumber: 1, weightKg: 100, reps: 5, rpe: 8, rir: 2, isPR: true, notes: '' },
            { setNumber: 2, weightKg: 90, reps: 8, rpe: 8, rir: 2, isPR: false, notes: '' },
          ],
          totalVolume: 1220,
          best1RM: 116.7,
          avgRPE: 8,
        },
        {
          exerciseId: 'pullup',
          exerciseName: 'Подтягивания',
          pattern: 'vertical_pull',
          muscleGroup: 'back',
          order: 2,
          sets: [{ setNumber: 1, weightKg: 0, reps: 10, rpe: 8, rir: 2, isPR: false, notes: '' }],
          totalVolume: 0,
          best1RM: 0,
          avgRPE: 8,
        },
      ],
      totalVolume: 1220,
      totalSets: 3,
      totalReps: 23,
      avgIntensity: 0.8,
      prCount: 1,
      notes: '',
      mesocycleWeek: 1,
    },
  ];
  localStorage.setItem('he_workout_log_v2', JSON.stringify(sessions));
}

beforeEach(() => {
  localStorage.clear();
  _resetProfileModuleStateForTests();
  mocks.syncAllWidgets.mockReset().mockResolvedValue(baseResult());
  mocks.collectSummary.mockReset().mockReturnValue(makeSummary());
  mocks.collectTraining.mockReset().mockReturnValue(makeTraining());
  mocks.collectCompliance.mockReset().mockReturnValue({ pct: 75, label: 'Тренировки недели', detail: '3 из 4' });
  mocks.requestPinWidget.mockReset().mockResolvedValue({ requested: true });
  mocks.setWidgetOpacity.mockReset().mockImplementation(async (v: number) => v);
  mocks.widgetOpacity.mockReset().mockResolvedValue(100);
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  _resetProfileModuleStateForTests();
});

describe('WidgetsSetupCard — студия виджетов', () => {
  it('12 карточек с превью и живыми данными текущей недели', () => {
    render(<WidgetsSetupCard />);
    expect(screen.getByTestId('widgets-setup-card')).toBeTruthy();
    expect(document.querySelectorAll('[data-testid^="widget-preview-"]').length).toBe(12);

    const summary = within(screen.getByTestId('widget-preview-summary'));
    expect(summary.getByText('3 трен. · 42 подх.')).toBeTruthy();
    expect(summary.getAllByText('12.4 т').length).toBeGreaterThan(0);
    expect(summary.getByText('Цель: 4 трен./нед')).toBeTruthy();

    const streak = within(screen.getByTestId('widget-preview-streak'));
    expect(streak.getByText('Серия: 2 нед.')).toBeTruthy();
    expect(streak.getByText('Дней отдыха: 1')).toBeTruthy();

    const record = within(screen.getByTestId('widget-preview-record'));
    expect(record.getByText('Жим штанги лёжа')).toBeTruthy();
    expect(record.getByText('e1RM 112.5 кг · 100×5')).toBeTruthy();
    expect(record.getByText('Δ 4 нед: +2.5 кг')).toBeTruthy();

    const training = within(screen.getByTestId('widget-preview-training'));
    expect(training.getByText('Верх A')).toBeTruthy();
    expect(training.getByText('Неделя: 75%')).toBeTruthy();

    const compliance = within(screen.getByTestId('widget-preview-compliance'));
    expect(compliance.getByText('75%')).toBeTruthy();

    // Виджеты без лёгкого локального счётчика — честный описательный снимок.
    expect(screen.getByTestId('widget-preview-timer').textContent).toContain('Пресеты 0:30–3:00');
    expect(screen.getByTestId('widget-preview-nutrition').textContent).toContain('КБЖУ дня и вода');
  });

  it('империал: снапшот уже в lb — тоннаж/e1RM пересчитаны, bestSet не удваивается', () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({ name: '', id: '', settings: { system: { preferredUnits: 'imperial' } } }),
    );
    _resetProfileModuleStateForTests();
    mocks.collectSummary.mockReturnValue(makeSummary(12400, 'imperial'));
    render(<WidgetsSetupCard />);
    const summary = screen.getByTestId('widget-preview-summary');
    expect(summary.textContent).toContain('27 337 lb');
    expect(summary.textContent).not.toContain('12.4 т');
    const record = screen.getByTestId('widget-preview-record');
    expect(record.textContent).toContain('e1RM 248 lb · 220.5×5');
    expect(record.textContent).not.toContain('486.1');
    expect(record.textContent).toContain('+5.5 lb');
  });

  it('смена единиц профиля на лету (focus) пересобирает превью в новых единицах', () => {
    mocks.collectSummary.mockImplementation(() => {
      let units: 'metric' | 'imperial' = 'metric';
      try {
        const p = JSON.parse(localStorage.getItem('he_profile_v2') || 'null');
        if (p?.settings?.system?.preferredUnits === 'imperial') units = 'imperial';
      } catch {
        /* ignore */
      }
      return makeSummary(12400, units);
    });
    render(<WidgetsSetupCard />);
    expect(screen.getByTestId('widget-preview-summary').textContent).toContain('12.4 т');
    expect(screen.getByTestId('widget-preview-record').textContent).toContain('100×5');

    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({ name: '', id: '', settings: { system: { preferredUnits: 'imperial' } } }),
    );
    _resetProfileModuleStateForTests();
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(screen.getByTestId('widget-preview-summary').textContent).toContain('27 337 lb');
    expect(screen.getByTestId('widget-preview-record').textContent).toContain('220.5×5');
    expect(screen.getByTestId('widget-preview-record').textContent).not.toContain('486.1');
  });

  it('localizeSummarySetText: совпавшие единицы — как есть, свой вес не конвертируется, kg↔lb через кг', () => {
    expect(localizeSummarySetText('220.5×5', 'imperial', 'imperial')).toBe('220.5×5');
    expect(localizeSummarySetText('100×5', 'imperial', 'metric')).toBe('220.5×5');
    expect(localizeSummarySetText('220.5×5', 'metric', 'imperial')).toBe('100×5');
    expect(localizeSummarySetText('свой вес × 10', 'imperial', 'metric')).toBe('свой вес × 10');
    expect(localizeSummarySetText('80 кг', 'imperial', 'metric')).toBe('176.4 lb');
    expect(localizeSummarySetText('176.4 lb', 'metric', 'imperial')).toBe('80 кг');
  });

  it('реальный collectSummary() в imperial: bestSet/e1RM как в снапшоте, без 486.1; свой вес сохранён', async () => {
    seedRealSummaryFixture('imperial');
    const actual = await vi.importActual<typeof import('../widget-sync')>('../widget-sync');
    const snap = actual.collectSummary();
    expect(snap.units).toBe('imperial');
    const bench = snap.exercises['Жим штанги лёжа'];
    expect(bench).toBeTruthy();
    expect(bench.bestSet).toBe('220.5×5');
    expect(snap.exercises['Подтягивания'].bestSet).toBe('свой вес × 10');

    const data: WidgetPreviewData = {
      todayIso: snap.days[snap.days.length - 1]?.date || localIsoDate(),
      summary: snap,
      training: null,
      compliance: null,
      routine: null,
    };
    const record = buildWidgetPreviewContent('record', data, 'imperial', 'ru');
    expect(record.lines[0]).toBe('Жим штанги лёжа');
    expect(record.lines[1]).toBe(`e1RM ${formatWeight(bench.bestE1rm, 'imperial')} · 220.5×5`);
    expect(record.lines[1]).toContain('220.5×5');
    expect(record.lines[1]).not.toContain('486.1');
    expect(record.lines.join(' · ')).not.toContain('486.1');
    expect(record.accessible).not.toContain('486.1');

    const bw = buildWidgetPreviewContent(
      'record',
      { ...data, summary: { ...snap, exerciseOrder: ['Подтягивания'] } },
      'imperial',
      'ru',
    );
    expect(bw.lines[1]).toBe('e1RM нет данных · свой вес × 10');

    // metric-путь не меняется: строки уже в кг и остаются как есть.
    seedRealSummaryFixture('metric');
    const snapMetric = actual.collectSummary();
    expect(snapMetric.units).toBe('metric');
    expect(snapMetric.exercises['Жим штанги лёжа'].bestSet).toBe('100×5');
    const metric = buildWidgetPreviewContent('record', { ...data, summary: snapMetric }, 'metric', 'ru');
    const benchMetric = snapMetric.exercises['Жим штанги лёжа'];
    expect(metric.lines[1]).toBe(`e1RM ${formatWeight(benchMetric.bestE1rm, 'metric')} · 100×5`);
    expect(metric.lines[1]).toContain('100×5');
    expect(metric.lines[1]).not.toContain('220.5');
  });

  it('«Настроить» переключает честную подсказку и aria-expanded', () => {
    render(<WidgetsSetupCard />);
    const hint = screen.getByTestId('widget-hint-summary');
    expect(hint.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('widget-hint-body-summary')).toBeNull();

    fireEvent.click(hint);
    expect(hint.getAttribute('aria-expanded')).toBe('true');
    const body = screen.getByTestId('widget-hint-body-summary');
    expect(body.textContent).toContain('Настройка экземпляра — на рабочем столе');
    expect(body.textContent).toContain('шестерёнка/Настроить');

    fireEvent.click(hint);
    expect(hint.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('widget-hint-body-summary')).toBeNull();
  });

  it('pin и обновление данных вызывают реальные мосты, превью собирается заново', async () => {
    render(<WidgetsSetupCard />);
    expect(mocks.collectSummary).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('widget-pin-summary'));
    await waitFor(() => expect(mocks.requestPinWidget).toHaveBeenCalledWith('summary'));
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toContain('Системный диалог открыт — подтвердите добавление'),
    );

    fireEvent.click(screen.getByRole('button', { name: /Обновить данные виджетов/ }));
    await waitFor(() => expect(mocks.syncAllWidgets).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('✅ Данные отправлены на виджеты'));
    expect(mocks.collectSummary.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('без коллекторов карточки честно пишут «нет данных»', () => {
    mocks.collectSummary.mockReturnValue(null);
    mocks.collectTraining.mockReturnValue(null);
    mocks.collectCompliance.mockReturnValue(null);
    render(<WidgetsSetupCard />);
    expect(screen.getByTestId('widget-preview-summary').textContent).toContain('нет данных');
    expect(screen.getByTestId('widget-preview-record').textContent).toContain('нет данных');
    expect(screen.getByTestId('widget-preview-training').textContent).toContain('нет данных');
    expect(screen.getByTestId('widget-preview-compliance').textContent).toContain('нет данных');
  });
});
