import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import {
  StrengthForecastCard,
  StrengthHistoryCard,
  StrengthProfileCard,
  buildStrengthScorecardText,
  hasForecastLiftData,
  type StrengthHistoryLike,
  type StrengthProfileLike,
} from '../StudioStrengthExtras';
import { matchForecastLiftKey } from '../StandardForecastCard';
import type { WorkoutLog } from '../../../../core/types';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const baseProfile: StrengthProfileLike = {
  hasData: true,
  score: 78,
  classLabel: 'Продвинутый',
  symmetry: 92.5,
  parts: [
    { exercise: 'Присед', oneRM: 180, percentile: 82, level: 'Продвинутый' },
    { exercise: 'Жим лёжа', oneRM: 120, percentile: 64, level: 'Средний' },
  ],
  patternScores: [
    {
      pattern: 'squat',
      label: 'Присед',
      score: 82,
      lifts: [{ exercise: 'squat', label: 'Присед' }],
      scoredLifts: ['squat'],
      unscoredLifts: [],
      relativeStrength: 2.2,
    },
    {
      pattern: 'push',
      label: 'Жим',
      score: 64,
      lifts: [{ exercise: 'bench', label: 'Жим лёжа' }],
      scoredLifts: ['bench'],
      unscoredLifts: [],
      relativeStrength: 1.46,
    },
    {
      pattern: 'pull',
      label: 'Тяга (pull)',
      score: null,
      lifts: [
        { exercise: 'pullup', label: 'Подтягивания' },
        { exercise: 'row_bar', label: 'Тяга штанги в наклоне' },
      ],
      scoredLifts: [],
      unscoredLifts: ['pullup', 'row_bar'],
      relativeStrength: 1.1,
    },
  ],
  extraLifts: [
    {
      exercise: 'pullup',
      label: 'Подтягивания',
      oneRM: 25,
      pattern: 'pull',
      patternLabel: 'Тяга (pull)',
      hasStandard: false,
      percentile: null,
      level: null,
      relativeStrength: 0.3,
    },
    {
      exercise: 'rdl',
      label: 'Румынская тяга',
      oneRM: 110,
      pattern: 'hinge',
      patternLabel: 'Задняя цепь',
      hasStandard: false,
      percentile: null,
      level: null,
      relativeStrength: 1.34,
    },
  ],
  weakPoints: [
    {
      exercise: 'Жим лёжа',
      reason: 'Отстаёт от приседа и тяги',
      deficitPct: 12.5,
      fixes: ['Добавить объём жимов', 'Тянуть спину в баланс'],
    },
  ],
  ratios: [
    {
      id: 'bench_squat',
      label: 'Жим / присед',
      valuePct: 62,
      targetRange: [70, 80],
      status: 'low',
      note: 'Добрать жим',
    },
    {
      id: 'deadlift_squat',
      label: 'Тяга / присед',
      valuePct: 120,
      targetRange: [105, 125],
      status: 'ok',
      note: 'В норме',
    },
    {
      id: 'ohp_bench',
      label: 'Жим стоя / жим лёжа',
      valuePct: 72,
      targetRange: [55, 70],
      status: 'high',
      note: 'Сильные плечи',
    },
  ],
  total: 480,
  dots: 312.4,
  wilks: 345.6,
  ipfgl: 89.1,
  methodology: 'Оценка строится по 1ПМ и перцентилям относительно весовой категории.',
  sources: ['OpenPowerlifting', 'Методика DOTS / IPF GL'],
  disclaimer: 'Не является медицинской рекомендацией и не заменяет консультацию врача.',
};

const baseHistory: StrengthHistoryLike = {
  exercises: [
    {
      exerciseId: 'squat',
      exerciseName: 'Присед',
      points: [
        { date: '2026-11-01', e1rm: 170, bestSetWeight: 150, bestSetReps: 5, tonnage: 4200 },
        { date: '2026-11-15', e1rm: 175, bestSetWeight: 155, bestSetReps: 5, tonnage: 4380 },
        { date: '2026-12-01', e1rm: 180, bestSetWeight: 160, bestSetReps: 5, tonnage: 4500 },
      ],
      bestE1rm: 180,
      bestDate: '2026-12-01',
      latestE1rm: 180,
      prDeltaKg: 5,
      lastDoneDate: '2026-12-01',
      daysSince: 3,
      totalTonnage: 13080,
      totalSets: 42,
    },
    {
      exerciseId: 'bench',
      exerciseName: 'Жим лёжа',
      points: [
        { date: '2026-11-10', e1rm: 115, bestSetWeight: 100, bestSetReps: 5, tonnage: 2800 },
        { date: '2026-12-02', e1rm: 120, bestSetWeight: 105, bestSetReps: 5, tonnage: 2950 },
      ],
      bestE1rm: 120,
      bestDate: '2026-12-02',
      latestE1rm: 120,
      prDeltaKg: 2.5,
      lastDoneDate: '2026-12-02',
      daysSince: 0,
      totalTonnage: 5750,
      totalSets: 18,
    },
    {
      exerciseId: 'row',
      exerciseName: 'Тяга штанги',
      points: [],
      bestE1rm: null,
      bestDate: null,
      latestE1rm: null,
      prDeltaKg: null,
      lastDoneDate: null,
      daysSince: null,
      totalTonnage: 0,
      totalSets: 0,
    },
  ],
  prs: [
    { exerciseName: 'Присед', date: '2025-01-10', e1rm: 100, previousBest: null },
    { exerciseName: 'Присед', date: '2025-02-10', e1rm: 105, previousBest: 100 },
    { exerciseName: 'Присед', date: '2025-03-10', e1rm: 110, previousBest: 105 },
    { exerciseName: 'Присед', date: '2025-04-10', e1rm: 115, previousBest: 110 },
    { exerciseName: 'Присед', date: '2025-05-10', e1rm: 120, previousBest: 115 },
    { exerciseName: 'Присед', date: '2025-06-10', e1rm: 130, previousBest: 120 },
  ],
  milestones: [
    { id: 'total500', label: 'Тотал 500 кг', achieved: false, value: 480, target: 500 },
    { id: 'squat200', label: 'Присед 200 кг', achieved: false, value: 180, target: 200 },
    { id: 'tonnage', label: 'Тоннаж 20 т', achieved: true, value: 15000, target: 20000 },
    { id: 'norecord', label: 'Пустой рубеж', achieved: false, value: null, target: 100 },
  ],
  lifetimeTonnage: 18830,
  totalSets: 60,
};

describe('StrengthProfileCard — профиль силы', () => {
  it('рендерит заголовок, оценку, класс, симметрию, тотал/DOTS/Wilks/IPF GL и силовые показатели', () => {
    render(<StrengthProfileCard profile={baseProfile} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Профиль силы' })).not.toBeNull();
    expect(screen.getByText(/Ориентационная оценка, не диагноз/)).not.toBeNull();
    expect(screen.getByText('78')).not.toBeNull();
    expect(screen.getAllByText('Продвинутый').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('92,5')).not.toBeNull();
    expect(screen.getByText('480')).not.toBeNull();
    expect(screen.getByText('312,4')).not.toBeNull();
    expect(screen.getByText('345,6')).not.toBeNull();
    expect(screen.getByText('89,1')).not.toBeNull();
    expect(screen.getByText('180')).not.toBeNull();
    expect(screen.getByText('82')).not.toBeNull();
    expect(screen.getByRole('table', { name: 'Силовые показатели по упражнениям' })).not.toBeNull();
  });

  it('показывает слабые точки с причиной, дефицитом и списком исправлений', () => {
    render(<StrengthProfileCard profile={baseProfile} />);
    expect(screen.getAllByText('Жим лёжа').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Отстаёт от приседа и тяги')).not.toBeNull();
    expect(screen.getByText('дефицит 12,5%')).not.toBeNull();
    expect(screen.getByText('Добавить объём жимов')).not.toBeNull();
    expect(screen.getByText('Тянуть спину в баланс')).not.toBeNull();
  });

  it('рендерит структурные соотношения со статусом текстом и тоном', () => {
    render(<StrengthProfileCard profile={baseProfile} />);
    const ratioTable = screen.getByRole('table', { name: 'Структурные соотношения' });
    expect(within(ratioTable).getByText('Жим / присед')).not.toBeNull();
    expect(within(ratioTable).getByText('62%')).not.toBeNull();
    expect(within(ratioTable).getByText('70–80%')).not.toBeNull();
    expect(within(ratioTable).getByText('ниже нормы')).not.toBeNull();
    expect(within(ratioTable).getByText('норма')).not.toBeNull();
    expect(within(ratioTable).getByText('выше нормы')).not.toBeNull();
    expect(within(ratioTable).getByText('Добрать жим')).not.toBeNull();
    const tags = Array.from(ratioTable.querySelectorAll('.tstudio-status-tag'));
    expect(tags.map((t) => t.getAttribute('data-tone'))).toEqual(['warn', 'ok', 'danger']);
    expect(tags.map((t) => t.textContent)).toEqual(['ниже нормы', 'норма', 'выше нормы']);
  });

  it('прячет методику, источники и дисклеймер в collapsible details с summary 44px', () => {
    const { container } = render(<StrengthProfileCard profile={baseProfile} />);
    const details = container.querySelector('details.tstudio-strength-method') as HTMLDetailsElement | null;
    expect(details).not.toBeNull();
    expect(details?.querySelector('summary')?.textContent).toBe('Методика и источники');
    expect(details?.open).toBe(false);
    expect(screen.getByText(baseProfile.methodology)).not.toBeNull();
    expect(screen.getByText('OpenPowerlifting')).not.toBeNull();
    expect(screen.getByText(baseProfile.disclaimer)).not.toBeNull();
  });

  it('кнопки «Как считается» и «Карточка тренеру» вызывают колбэки, без onShare вторая скрыта', () => {
    const onExplain = vi.fn();
    const onShare = vi.fn();
    const { rerender } = render(<StrengthProfileCard profile={baseProfile} onExplain={onExplain} onShare={onShare} />);
    fireEvent.click(screen.getByRole('button', { name: 'Как считается' }));
    expect(onExplain).toHaveBeenCalledWith('strength_score');
    fireEvent.click(screen.getByRole('button', { name: 'Карточка тренеру' }));
    expect(onShare).toHaveBeenCalledTimes(1);
    rerender(<StrengthProfileCard profile={baseProfile} onExplain={onExplain} />);
    expect(screen.queryByRole('button', { name: 'Карточка тренеру' })).toBeNull();
  });

  it('без слабых точек пишет «Слабых точек по порогам нет», без данных — EmptyState и «—»', () => {
    const { rerender } = render(<StrengthProfileCard profile={{ ...baseProfile, weakPoints: [] }} />);
    expect(screen.getByText('Слабых точек по порогам нет')).not.toBeNull();
    rerender(
      <StrengthProfileCard
        profile={{
          ...baseProfile,
          hasData: false,
          score: null,
          symmetry: null,
          parts: [],
          weakPoints: [],
          ratios: [],
          total: 0,
          dots: 0,
          wilks: 0,
          ipfgl: 0,
        }}
      />,
    );
    expect(screen.getByText('Нет данных для профиля')).not.toBeNull();
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Нет данных по упражнениям')).not.toBeNull();
    expect(screen.getByText('Соотношений пока нет')).not.toBeNull();
  });

  it('buildStrengthScorecardText собирает детерминированный текст со всеми значениями', () => {
    const text = buildStrengthScorecardText(baseProfile);
    expect(text).toContain('Профиль силы');
    expect(text).toContain('Оценка: 78 / 100 · Класс: Продвинутый');
    expect(text).toContain('Симметрия: 92,5%');
    expect(text).toContain('Тотал: 480 кг');
    expect(text).toContain('DOTS: 312,4');
    expect(text).toContain('Wilks: 345,6');
    expect(text).toContain('IPF GL: 89,1');
    expect(text).toContain('• Присед: 1ПМ 180 кг, перцентиль 82, уровень: Продвинутый');
    expect(text).toContain('• Жим лёжа: Отстаёт от приседа и тяги (дефицит 12,5%)');
    expect(text).toContain('Исправления: Добавить объём жимов; Тянуть спину в баланс');
    expect(text).toContain('• Жим / присед: 62% (цель 70–80%) — ниже нормы. Добрать жим');
    expect(text).toContain('• Тяга / присед: 120% (цель 105–125%) — норма. В норме');
    expect(text).toContain('• OpenPowerlifting');
    expect(text).toContain('Дисклеймер: Не является медицинской рекомендацией');
    expect(text).toContain('Методика: Оценка строится по 1ПМ');
    expect(text).toContain('• Присед: 82 / 100 (Присед, 2,2×BW)');
    expect(text).toContain(
      '• Тяга (pull): нет норматива — не входит в счёт (Подтягивания, Тяга штанги в наклоне, 1,1×BW)',
    );
    expect(text).toContain('• Подтягивания: 1ПМ 25 кг, нет норматива — не входит в счёт');
    expect(buildStrengthScorecardText(baseProfile)).toBe(text);

    expect(buildStrengthScorecardText({ ...baseProfile, weakPoints: [] })).toContain('Слабых точек по порогам нет');
    const noData = buildStrengthScorecardText({
      ...baseProfile,
      hasData: false,
      score: null,
      symmetry: null,
      weakPoints: [],
      parts: [],
      ratios: [],
    });
    expect(noData).toContain('Оценка: — / 100');
    expect(noData).toContain('Симметрия: —');
    expect(noData).toContain('Нет данных для профиля');
  });
});

describe('StrengthProfileCard — паттерны и доп. лифты (L-S1, до 14)', () => {
  it('рисует полосы паттернов с aria и таблицу значений; без норматива — «нет норматива — не входит в счёт»', () => {
    render(<StrengthProfileCard profile={baseProfile} />);

    const bars = screen.getByRole('group', { name: 'Паттерны силы' });
    expect(within(bars).getByText('Присед')).not.toBeNull();
    expect(within(bars).getByText('82 / 100')).not.toBeNull();
    expect(within(bars).getByText('64 / 100')).not.toBeNull();
    expect(within(bars).getAllByText('нет норматива — не входит в счёт').length).toBe(1);

    const squatBar = screen.getByRole('img', { name: /Присед: 82 из 100\. Движения: Присед\. 2,2×BW/ });
    expect(squatBar.querySelector('.tstudio-strength-pattern-fill')).not.toBeNull();
    expect((squatBar.querySelector('.tstudio-strength-pattern-fill') as HTMLElement).style.width).toBe('82%');
    const pullBar = screen.getByRole('img', {
      name: /Тяга \(pull\): нет норматива — не входит в счёт\. Движения: Подтягивания, Тяга штанги в наклоне\. 1,1×BW/,
    });
    expect((pullBar.querySelector('.tstudio-strength-pattern-fill') as HTMLElement).style.width).toBe('0%');

    const table = screen.getByRole('table', { name: 'Паттерны силы — таблица значений' });
    expect(within(table).getAllByText('Присед').length).toBe(2);
    expect(within(table).getByText('82 / 100')).not.toBeNull();
    expect(within(table).getByText('64 / 100')).not.toBeNull();
    expect(within(table).getByText('Подтягивания, Тяга штанги в наклоне')).not.toBeNull();
    expect(within(table).getByText('нет норматива — не входит в счёт')).not.toBeNull();
    expect(within(table).getByText('2,2×BW')).not.toBeNull();
    expect(within(table).getByText('1,46×BW')).not.toBeNull();
    expect(within(table).getByText('1,1×BW')).not.toBeNull();
  });

  it('список доп. лифтов: 1ПМ, паттерн, ×BW и честный статус без норматива', () => {
    render(<StrengthProfileCard profile={baseProfile} />);
    const table = screen.getByRole('table', { name: 'Дополнительные лифты' });
    expect(within(table).getByText('Подтягивания')).not.toBeNull();
    expect(within(table).getByText('25')).not.toBeNull();
    expect(within(table).getByText('Румынская тяга')).not.toBeNull();
    expect(within(table).getByText('110')).not.toBeNull();
    expect(within(table).getByText('Задняя цепь')).not.toBeNull();
    expect(within(table).getByText('0,3×BW')).not.toBeNull();
    expect(within(table).getByText('1,34×BW')).not.toBeNull();
    expect(within(table).getAllByText('нет норматива — не входит в счёт').length).toBe(2);
  });

  it('лифт с нормативом показывает уровень и перцентиль', () => {
    render(
      <StrengthProfileCard
        profile={{
          ...baseProfile,
          extraLifts: [
            {
              exercise: 'squat',
              label: 'Присед (норматив)',
              oneRM: 150,
              hasStandard: true,
              percentile: 61,
              level: 'intermediate',
              relativeStrength: 1.83,
            },
          ],
        }}
      />,
    );
    const table = screen.getByRole('table', { name: 'Дополнительные лифты' });
    expect(within(table).getByText('intermediate · перцентиль 61')).not.toBeNull();
    expect(within(table).queryByText('нет норматива — не входит в счёт')).toBeNull();
  });

  it('без паттернов и доп. лифтов — честные текстовые заглушки', () => {
    const { patternScores, extraLifts, ...rest } = baseProfile;
    render(<StrengthProfileCard profile={rest} />);
    expect(screen.getByText('Нет данных по паттернам')).not.toBeNull();
    expect(screen.getByText(/Дополнительных лифтов нет/)).not.toBeNull();
    expect(screen.queryByRole('group', { name: 'Паттерны силы' })).toBeNull();
  });
});

describe('StrengthForecastCard — прогноз нормативов (L-S2)', () => {
  function makeLog(date: string, exerciseName: string, weight: number, reps: number): WorkoutLog {
    return {
      id: `w-${date}`,
      date,
      duration: 60,
      overallRPE: 8,
      recoveryBefore: 80,
      split: 'A',
      exercises: [
        {
          id: `e-${date}-${exerciseName}`,
          date,
          exerciseId: exerciseName,
          exerciseName,
          sets: [{ weight, reps, rir: 2 }],
          totalVolume: weight * reps,
          estimated1RM: weight * (1 + reps / 30),
          isCompound: true,
        },
      ],
    };
  }

  it('без сессий и без базовых лифтов — «Нет данных для прогноза», без карточки прогноза', () => {
    const { rerender } = render(<StrengthForecastCard sessions={[]} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Прогноз достижения нормативов' })).not.toBeNull();
    expect(screen.getByText('Нет данных для прогноза')).not.toBeNull();
    expect(document.querySelector('.train-stdforecast')).toBeNull();

    const accessoryOnly = [makeLog('2026-01-01', 'Махи гантелями в стороны', 12, 12)];
    expect(hasForecastLiftData(accessoryOnly)).toBe(false);
    rerender(<StrengthForecastCard sessions={accessoryOnly} />);
    expect(screen.getByText('Нет данных для прогноза')).not.toBeNull();
    expect(document.querySelector('.train-stdforecast')).toBeNull();
  });

  it('с сессиями приседа/жима/тяги рендерит StandardForecastCard с нормативами', () => {
    const sessions: WorkoutLog[] = [
      makeLog('2026-01-01', 'Присед', 100, 5),
      makeLog('2026-01-08', 'Присед', 105, 5),
      makeLog('2026-01-01', 'Жим лёжа', 80, 5),
      makeLog('2026-01-08', 'Жим лёжа', 84, 5),
      makeLog('2026-01-01', 'Становая тяга', 120, 5),
      makeLog('2026-01-08', 'Становая тяга', 126, 5),
    ];
    expect(hasForecastLiftData(sessions)).toBe(true);
    const { container } = render(<StrengthForecastCard sessions={sessions} />);
    expect(container.querySelector('.train-stdforecast')).not.toBeNull();
    expect(screen.queryByText('Нет данных для прогноза')).toBeNull();
    const text = container.textContent || '';
    expect(text).toContain('Прогноз достижения нормативов (IPF');
    expect(text).toContain('Присед');
    expect(text).toContain('Жим лёжа');
    expect(text).toContain('Становая тяга');
    expect(text).toContain('МС');
  });

  it('матчер исключает нецелевые движения (жим ногами, тяги блока/в наклоне/гантели/т-грифа, румынскую, гакк, сгибания/разгибания)', () => {
    const negatives = [
      'Жим ногами (45°)',
      'Жим в тренажёре',
      'Тяга верхнего блока',
      'Тяга блока',
      'Тяга вертикального блока',
      'Тяга штанги в наклоне',
      'Тяга гантели в наклоне',
      'Тяга гантели',
      'Тяга Т-грифа',
      'Румынская тяга',
      'Гакк-приседания',
      'Сгибания ног лёжа',
      'Разгибания ног в тренажёре',
      'Подъёмы на носки стоя',
      'Армейский жим стоя',
    ];
    for (const name of negatives) expect(matchForecastLiftKey(name), name).toBeNull();

    const sessions = negatives.map((name, i) => makeLog(`2026-02-${String(i + 1).padStart(2, '0')}`, name, 80, 8));
    expect(hasForecastLiftData(sessions)).toBe(false);
    render(<StrengthForecastCard sessions={sessions} />);
    expect(screen.getByText('Нет данных для прогноза')).not.toBeNull();
    expect(document.querySelector('.train-stdforecast')).toBeNull();
  });

  it('матчер распознаёт целевые лифты по фразам (включая «Жим» и «Тяга» отдельными словами)', () => {
    expect(matchForecastLiftKey('Присед')).toBe('squat');
    expect(matchForecastLiftKey('Приседания со штангой')).toBe('squat');
    expect(matchForecastLiftKey('Squat (barbell)')).toBe('squat');
    expect(matchForecastLiftKey('Жим')).toBe('bench');
    expect(matchForecastLiftKey('Жим лёжа')).toBe('bench');
    expect(matchForecastLiftKey('Жим штанги лёжа')).toBe('bench');
    expect(matchForecastLiftKey('Bench Press')).toBe('bench');
    expect(matchForecastLiftKey('Становая тяга')).toBe('deadlift');
    expect(matchForecastLiftKey('Тяга')).toBe('deadlift');
    expect(matchForecastLiftKey('Тяга штанги')).toBe('deadlift');
    expect(matchForecastLiftKey('')).toBeNull();
    expect(matchForecastLiftKey(null)).toBeNull();
  });

  it('смешанная сессия: жим ногами/тяга блока не попадают в прогноз, жим лёжа остаётся', () => {
    const sessions = [
      makeLog('2026-01-01', 'Жим лёжа', 80, 5),
      makeLog('2026-01-08', 'Жим лёжа', 84, 5),
      makeLog('2026-01-01', 'Жим ногами (45°)', 250, 10),
      makeLog('2026-01-08', 'Жим ногами (45°)', 270, 10),
      makeLog('2026-01-01', 'Тяга верхнего блока', 70, 10),
      makeLog('2026-01-08', 'Тяга верхнего блока', 75, 10),
    ];
    const { container } = render(<StrengthForecastCard sessions={sessions} />);
    const forecast = container.querySelector('.train-stdforecast');
    expect(forecast).not.toBeNull();
    const text = forecast?.textContent || '';
    expect(text).toContain('Жим лёжа');
    expect(text).not.toContain('Жим ногами');
    expect(text).not.toContain('Тяга верхнего блока');
    expect(text).not.toContain('Становая тяга');
  });
});

describe('StrengthHistoryCard — история и рекорды', () => {
  it('пустая история показывает EmptyState', () => {
    render(<StrengthHistoryCard history={{ ...baseHistory, exercises: [] }} />);
    expect(screen.getByRole('heading', { level: 2, name: 'История и рекорды' })).not.toBeNull();
    expect(screen.getByText('Нет данных дневника — история появится после тренировок')).not.toBeNull();
  });

  it('по умолчанию выбран первый атлет-упражнение: метрики, BarChart и журнал точек', () => {
    render(<StrengthHistoryCard history={baseHistory} />);
    const squatBtn = screen.getByRole('button', { name: 'Присед' });
    expect(squatBtn.getAttribute('aria-pressed')).toBe('true');
    expect(squatBtn.getAttribute('aria-current')).toBe('true');

    const metrics = screen.getByRole('group', { name: 'Показатели: Присед' });
    expect(within(metrics).getByText('180')).not.toBeNull();
    expect(within(metrics).getByText('01.12.2026')).not.toBeNull();
    expect(within(metrics).getByText('3 дня назад')).not.toBeNull();
    expect(within(metrics).getByText('+5 кг')).not.toBeNull();

    const chart = screen.getByRole('img', { name: /Динамика e1RM — Присед/ });
    expect(chart.getAttribute('aria-label')).toBe(
      'Динамика e1RM — Присед. 01.11: 170 кг; 15.11: 175 кг; 01.12: 180 кг',
    );

    const table = screen.getByRole('table', { name: 'Точки e1RM: Присед' });
    expect(table.querySelectorAll('tbody tr').length).toBe(3);
    expect(within(table).getByText('01.11.2026')).not.toBeNull();
    expect(within(table).getByText('150×5')).not.toBeNull();
    expect(within(table).getByText('4500')).not.toBeNull();
    expect(table.querySelectorAll('td[data-label="Лучший подход"]').length).toBe(3);
  });

  it('переключение упражнения меняет метрики, BarChart и журнал, вызывает onSelectExercise', () => {
    const onSelect = vi.fn();
    render(<StrengthHistoryCard history={baseHistory} onSelectExercise={onSelect} />);
    const squatBtn = screen.getByRole('button', { name: 'Присед' });
    const benchBtn = screen.getByRole('button', { name: 'Жим лёжа' });
    fireEvent.click(benchBtn);
    expect(onSelect).toHaveBeenCalledWith('bench');
    expect(benchBtn.getAttribute('aria-pressed')).toBe('true');
    expect(squatBtn.getAttribute('aria-pressed')).toBe('false');

    const metrics = screen.getByRole('group', { name: 'Показатели: Жим лёжа' });
    expect(within(metrics).getByText('120')).not.toBeNull();
    expect(within(metrics).getByText('02.12.2026')).not.toBeNull();
    expect(within(metrics).getByText('сегодня')).not.toBeNull();
    expect(within(metrics).getByText('+2,5 кг')).not.toBeNull();

    const chart = screen.getByRole('img', { name: /Динамика e1RM — Жим лёжа/ });
    expect(chart.getAttribute('aria-label')).toContain('02.12: 120 кг');
    expect(screen.queryByRole('img', { name: /Динамика e1RM — Присед/ })).toBeNull();

    const table = screen.getByRole('table', { name: 'Точки e1RM: Жим лёжа' });
    expect(table.querySelectorAll('tbody tr').length).toBe(2);
    expect(within(table).getByText('100×5')).not.toBeNull();
    expect(within(table).getByText('105×5')).not.toBeNull();
  });

  it('selectedExerciseId задаёт активное упражнение, maxExercises ограничивает список кнопок', () => {
    const { rerender } = render(<StrengthHistoryCard history={baseHistory} selectedExerciseId="bench" />);
    expect(screen.getByRole('button', { name: 'Жим лёжа' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('group', { name: 'Показатели: Жим лёжа' })).not.toBeNull();

    rerender(<StrengthHistoryCard history={baseHistory} maxExercises={2} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.length).toBe(2);
    expect(buttons.map((b) => b.textContent)).toEqual(['Присед', 'Жим лёжа']);
    expect(screen.queryByRole('button', { name: 'Тяга штанги' })).toBeNull();
  });

  it('BarChart берёт последние 12 точек с подписями dd.mm и единицей кг', () => {
    const points = Array.from({ length: 15 }, (_, i) => {
      const day = String(i + 1).padStart(2, '0');
      return {
        date: `2026-01-${day}`,
        e1rm: 100 + i,
        bestSetWeight: 90 + i,
        bestSetReps: 5,
        tonnage: 4000 + i * 10,
      };
    });
    const longHistory: StrengthHistoryLike = {
      exercises: [{ ...baseHistory.exercises[0], exerciseId: 'long', exerciseName: 'Становая тяга', points }],
      prs: [],
      milestones: [],
      lifetimeTonnage: 0,
      totalSets: 0,
    };
    const { container } = render(<StrengthHistoryCard history={longHistory} />);
    expect(container.querySelectorAll('.tstudio-barchart-bar').length).toBe(12);
    const labels = container.querySelectorAll('.tstudio-barchart-labels span');
    expect(labels.length).toBe(12);
    expect(labels[0].textContent).toBe('04.01');
    expect(labels[11].textContent).toBe('15.01');
    const chart = screen.getByRole('img', { name: /Динамика e1RM — Становая тяга/ });
    const label = chart.getAttribute('aria-label') || '';
    expect(label).toContain('04.01: 103 кг');
    expect(label).toContain('15.01: 114 кг');
    expect(label).not.toContain('01.01:');
  });

  it('список PR показывает только 5 последних с упражнением, датой, e1RM и прошлым лучшим', () => {
    const { container } = render(<StrengthHistoryCard history={baseHistory} />);
    const items = container.querySelectorAll('.tstudio-strength-pr-item');
    expect(items.length).toBe(5);
    expect(within(items[0] as HTMLElement).getByText('Присед')).not.toBeNull();
    expect(within(items[0] as HTMLElement).getByText('10.06.2025')).not.toBeNull();
    expect(within(items[0] as HTMLElement).getByText('e1RM 130 кг')).not.toBeNull();
    expect(within(items[0] as HTMLElement).getByText('было 120 кг')).not.toBeNull();
    expect(screen.queryByText('10.01.2025')).toBeNull();
    expect(screen.queryByText('e1RM 100 кг')).toBeNull();
  });

  it('рубежи показывают ✓/—, статус текстом и значение/цель, включая пустое значение', () => {
    const { container } = render(<StrengthHistoryCard history={baseHistory} />);
    const items = Array.from(container.querySelectorAll('.tstudio-strength-milestone'));
    expect(items.length).toBe(4);
    expect(items[0].getAttribute('data-achieved')).toBe('false');
    expect(within(items[0] as HTMLElement).getByText('—')).not.toBeNull();
    expect(within(items[0] as HTMLElement).getByText('480 / 500')).not.toBeNull();
    expect(within(items[0] as HTMLElement).getByText('не достигнуто')).not.toBeNull();
    expect(items[2].getAttribute('data-achieved')).toBe('true');
    expect(within(items[2] as HTMLElement).getByText('✓')).not.toBeNull();
    expect(within(items[2] as HTMLElement).getByText('15000 / 20000')).not.toBeNull();
    expect(within(items[2] as HTMLElement).getByText('достигнуто')).not.toBeNull();
    expect(within(items[3] as HTMLElement).getByText('— / 100')).not.toBeNull();
  });

  it('итоги показывают суммарный тоннаж и подходы', () => {
    render(<StrengthHistoryCard history={baseHistory} />);
    const totals = screen.getByRole('group', { name: 'Итоги истории' });
    expect(within(totals).getByText('18830')).not.toBeNull();
    expect(within(totals).getByText('60')).not.toBeNull();
  });

  it('отсутствующие e1RM/даты/дельты показывают «—», пустые списки — текстовые заглушки', () => {
    const rowOnly: StrengthHistoryLike = {
      exercises: [baseHistory.exercises[2]],
      prs: [],
      milestones: [],
      lifetimeTonnage: 0,
      totalSets: 0,
    };
    render(<StrengthHistoryCard history={rowOnly} />);
    const metrics = screen.getByRole('group', { name: 'Показатели: Тяга штанги' });
    expect(within(metrics).getAllByText('—').length).toBe(4);
    expect(screen.getByText('Точек e1RM пока нет')).not.toBeNull();
    expect(screen.getByText('Рекордов пока нет')).not.toBeNull();
    expect(screen.getByText('Рубежей пока нет')).not.toBeNull();
    const totals = screen.getByRole('group', { name: 'Итоги истории' });
    expect(within(totals).getAllByText('0').length).toBe(2);
  });
});
