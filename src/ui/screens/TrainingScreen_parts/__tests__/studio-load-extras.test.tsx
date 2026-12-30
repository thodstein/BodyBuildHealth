import React from 'react';
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import {
  LoadHeatmapCard,
  ReturnToTrainingCard,
  WearableReadinessNote,
  WeeklyReviewCard,
  type LoadHeatmapCardProps,
  type ReturnToTrainingCardProps,
  type WeeklyReviewCardProps,
} from '../StudioLoadExtras';
import { ACWR_ZONE_META } from '../../../../engines/pro/training-load.engine';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { UnifiedIntelligenceHub } from '../UnifiedIntelligenceHub';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const REVIEW: WeeklyReviewCardProps['review'] = {
  hasData: true,
  flags: [
    { id: 'f1', text: 'ACWR выше привычного окна', tone: 'warn' },
    { id: 'f2', text: 'Сон меньше 6 часов три дня', tone: 'danger' },
    { id: 'f3', text: 'Белок в норме', tone: 'ok' },
    { id: 'f4', text: 'Вес стабилен', tone: 'info' },
  ],
  suggestions: [{ id: 's1', text: 'Добавьте день отдыха' }],
  summary: {
    acwr: '1.42',
    readiness: '68',
    weightDeltaKg: -0.4,
    avgKcal: 2350,
    avgProtein: 160,
    strengthTop: [
      { exercise: 'Присед', deltaPct: 5.2 },
      { exercise: 'Жим', deltaPct: -1.5 },
    ],
  },
};

describe('WeeklyReviewCard — недельный разбор', () => {
  it('рендерит метрики, флаги с тоном и текстом, силу и подсказки', () => {
    const onGoRecovery = vi.fn();
    const { container } = render(<WeeklyReviewCard review={REVIEW} onGoRecovery={onGoRecovery} />);

    expect(screen.getByRole('heading', { name: 'Недельный разбор' })).toBeInTheDocument();
    expect(screen.getByText('1.42')).toBeInTheDocument();
    expect(screen.getByText('68')).toBeInTheDocument();
    expect(screen.getByText('-0.4')).toBeInTheDocument();
    expect(screen.getByText('2350')).toBeInTheDocument();
    expect(screen.getByText('160')).toBeInTheDocument();

    expect(container.querySelectorAll('.tstudio-status-tag').length).toBe(4);
    expect(container.querySelector('.tstudio-review-flag[data-tone="warn"]')).not.toBeNull();
    expect(container.querySelector('.tstudio-review-flag[data-tone="danger"]')).not.toBeNull();
    expect(container.querySelector('.tstudio-review-flag[data-tone="ok"]')).not.toBeNull();
    expect(container.querySelector('.tstudio-review-flag[data-tone="info"]')).not.toBeNull();
    for (const flag of REVIEW.flags) {
      expect(screen.getByText(flag.text)).toBeInTheDocument();
    }
    expect(screen.getByText('Внимание')).toBeInTheDocument();
    expect(screen.getByText('Риск')).toBeInTheDocument();
    expect(screen.getByText('ОК')).toBeInTheDocument();
    expect(screen.getByText('Инфо')).toBeInTheDocument();

    expect(screen.getByText('Присед')).toBeInTheDocument();
    expect(screen.getByText('+5.2%')).toBeInTheDocument();
    expect(screen.getByText('-1.5%')).toBeInTheDocument();
    expect(screen.getByText('Добавьте день отдыха')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Чек-ин восстановления →' }));
    expect(onGoRecovery).toHaveBeenCalledTimes(1);
  });

  it('без данных показывает честные прочерки и пустое состояние', () => {
    const { container } = render(
      <WeeklyReviewCard
        review={{
          ...REVIEW,
          hasData: false,
          summary: {
            acwr: '',
            readiness: '',
            weightDeltaKg: null,
            avgKcal: null,
            avgProtein: null,
            strengthTop: [],
          },
        }}
      />,
    );
    expect(screen.getByText('Недельных данных пока недостаточно')).toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(5);
    expect(screen.queryByText('Флаги недели')).toBeNull();
    expect(screen.queryByText('ACWR выше привычного окна')).toBeNull();
    expect(container.querySelector('.tstudio-review-flag')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Чек-ин восстановления →' })).toBeNull();
  });
});

const day = (
  date: string,
  load: number,
  sessions: number,
  level: 0 | 1 | 2 | 3 | 4,
): LoadHeatmapCardProps['heatmap']['days'][number] => ({ date, load, sessions, level });

const WEEK1 = [
  day('2026-12-01', 0, 0, 0),
  day('2026-12-02', 120, 1, 1),
  day('2026-12-03', 240, 1, 2),
  day('2026-12-04', 0, 0, 0),
  day('2026-12-05', 360, 2, 3),
  day('2026-12-06', 480, 2, 4),
  day('2026-12-07', 0, 0, 0),
];
const WEEK2 = [
  day('2026-12-08', 100, 1, 1),
  day('2026-12-09', 0, 0, 0),
  day('2026-12-10', 200, 1, 2),
  day('2026-12-11', 0, 0, 0),
  day('2026-12-12', 300, 1, 3),
  day('2026-12-13', 500, 2, 4),
  day('2026-12-14', 0, 0, 0),
];

const HEATMAP: LoadHeatmapCardProps['heatmap'] = {
  days: [...WEEK1, ...WEEK2],
  weeks: [WEEK1, WEEK2],
  maxLoad: 520,
  activeDays: 9,
  totalLoad: 1240,
  streakDays: 4,
};

describe('LoadHeatmapCard — карта нагрузки', () => {
  it('рисует клетки недель с aria-label даты/нагрузки и текстовую сводку', () => {
    const { container } = render(<LoadHeatmapCard heatmap={HEATMAP} />);
    expect(container.querySelectorAll('.tstudio-heatmap-grid .tstudio-heatmap-cell').length).toBe(14);
    expect(screen.getByRole('group', { name: 'Календарь нагрузки по неделям' })).toBeInTheDocument();
    expect(screen.getByLabelText('2026-12-01: 0 AU, сессий 0')).toBeInTheDocument();
    expect(screen.getByLabelText('2026-12-02: 120 AU, сессий 1')).toBeInTheDocument();
    expect(screen.getByLabelText('2026-12-13: 500 AU, сессий 2')).toBeInTheDocument();

    const summary = screen.getByRole('img', { name: /Активных дней: 9/ });
    expect(summary).toHaveAttribute('role', 'img');
    expect(summary.textContent).toContain('Суммарная нагрузка: 1240 AU');
    expect(summary.textContent).toContain('Серия: 4 дн');
    expect(summary.textContent).toContain('Максимум: 520 AU');
    expect(container.querySelectorAll('.tstudio-heatmap-grid .tstudio-heatmap-cell[data-level="4"]').length).toBe(2);
  });

  it('без недель показывает пустое состояние', () => {
    render(
      <LoadHeatmapCard heatmap={{ days: [], weeks: [], maxLoad: 0, activeDays: 0, totalLoad: 0, streakDays: 0 }} />,
    );
    expect(screen.getByText('Нет данных о нагрузке')).toBeInTheDocument();
  });
});

describe('ReturnToTrainingCard — возврат после перерыва', () => {
  const BASE: ReturnToTrainingCardProps['result'] = {
    active: true,
    layoffDays: 21,
    volumeMultiplier: 0.8,
    weightMultiplier: 0.9,
    rirTarget: 3,
    reason: '21 день перерыва — начните с 80% объёма и весом 90%.',
  };

  it('неактивный результат возвращает null', () => {
    const { container } = render(<ReturnToTrainingCard result={{ ...BASE, active: false }} />);
    expect(container.firstChild).toBeNull();
    expect(screen.queryByText('Возврат после перерыва')).toBeNull();
  });

  it('активный результат показывает дни, множители, RIR, причину и оговорку', () => {
    render(<ReturnToTrainingCard result={BASE} />);
    expect(screen.getByRole('heading', { name: 'Возврат после перерыва' })).toBeInTheDocument();
    expect(screen.getByText('21')).toBeInTheDocument();
    expect(screen.getByText('×0.8')).toBeInTheDocument();
    expect(screen.getByText('×0.9')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText(BASE.reason)).toBeInTheDocument();
    expect(screen.getByText(/не медицинская норма/)).toBeInTheDocument();
  });
});

const TRENDS: NonNullable<LoadHeatmapCardProps['trends']> = {
  windows: [
    { days: 7, load: 1100, sessions: 5, avgPerWeek: 1100, activeDays: 4 },
    { days: 28, load: 1240, sessions: 11, avgPerWeek: 310, activeDays: 8 },
    { days: 84, load: 1240, sessions: 11, avgPerWeek: 103.3, activeDays: 8 },
  ],
};

describe('LoadHeatmapCard — тренды 7/28/84 и полоса ACWR (L-P5)', () => {
  it('рисует 3 окна с нагрузкой, сессиями, активными днями, avgPerWeek и полосами к максимуму окна', () => {
    const { container } = render(
      <LoadHeatmapCard heatmap={HEATMAP} trends={TRENDS} acwr={{ ratio: 1.42, zone: 'optimal' }} />,
    );
    expect(screen.getByRole('heading', { name: 'Тренды 7 / 28 / 84 дня' })).toBeInTheDocument();
    const rows = Array.from(container.querySelectorAll('.tstudio-load-trend-row'));
    expect(rows.map((r) => r.getAttribute('data-window'))).toEqual(['7', '28', '84']);

    const row7 = container.querySelector('.tstudio-load-trend-row[data-window="7"]') as HTMLElement;
    expect(row7.textContent).toContain('7 дн');
    expect(row7.textContent).toContain('1100 AU');
    expect(row7.textContent).toContain('5 сессий · активных дней: 4 · 1100 AU/нед');
    expect((row7.querySelector('.tstudio-load-trend-fill') as HTMLElement).style.width).toBe('89%');
    expect(
      screen.getByRole('img', {
        name: /За 7 дн: нагрузка 1100 AU, 5 сессий, активных дней: 4, в среднем 1100 AU\/нед/,
      }),
    ).toBeInTheDocument();

    const row28 = container.querySelector('.tstudio-load-trend-row[data-window="28"]') as HTMLElement;
    expect(row28.textContent).toContain('1240 AU');
    expect(row28.textContent).toContain('11 сессий · активных дней: 8 · 310 AU/нед');
    expect((row28.querySelector('.tstudio-load-trend-fill') as HTMLElement).style.width).toBe('100%');

    const row84 = container.querySelector('.tstudio-load-trend-row[data-window="84"]') as HTMLElement;
    expect(row84.textContent).toContain('11 сессий · активных дней: 8 · 103.3 AU/нед');
  });

  it('полоса ACWR: «ACWR <ratio> — <зона>» + подсказка зоны из ACWR_ZONE_META; без пропа не рисуется', () => {
    for (const zone of ['undertrained', 'optimal', 'caution', 'dangerous'] as const) {
      const { container, unmount } = render(
        <LoadHeatmapCard heatmap={HEATMAP} trends={TRENDS} acwr={{ ratio: 1.05, zone }} />,
      );
      expect(container.textContent).toContain(`ACWR 1.05 — ${ACWR_ZONE_META[zone].label}`);
      expect(container.textContent).toContain(ACWR_ZONE_META[zone].hint);
      unmount();
    }
    const { container: none } = render(<LoadHeatmapCard heatmap={HEATMAP} trends={TRENDS} />);
    expect(none.querySelector('.tstudio-load-acwr')).toBeNull();
    expect(screen.queryByText(/ACWR \d/)).toBeNull();
  });

  it('без нагрузки за 7/28/84 дня — честное пустое состояние, без рядов и полос', () => {
    const { container } = render(
      <LoadHeatmapCard
        heatmap={HEATMAP}
        trends={{
          windows: [
            { days: 7, load: 0, sessions: 0, avgPerWeek: 0, activeDays: 0 },
            { days: 28, load: 0, sessions: 0, avgPerWeek: 0, activeDays: 0 },
            { days: 84, load: 0, sessions: 0, avgPerWeek: 0, activeDays: 0 },
          ],
        }}
      />,
    );
    expect(screen.getByText('Нет данных о нагрузке за 7/28/84 дня')).toBeInTheDocument();
    expect(screen.getByText('Тренды появятся после тренировок с RPE.')).toBeInTheDocument();
    expect(container.querySelectorAll('.tstudio-load-trend-row').length).toBe(0);
    expect(container.querySelector('.tstudio-load-acwr')).toBeNull();
  });

  it('без пропа trends считает окна сам из heatmap.days (последний день = today)', () => {
    const { container } = render(<LoadHeatmapCard heatmap={HEATMAP} />);
    const row7 = container.querySelector('.tstudio-load-trend-row[data-window="7"]') as HTMLElement;
    expect(row7.textContent).toContain('1100 AU');
    expect(row7.textContent).toContain('5 сессий · активных дней: 4 · 1100 AU/нед');
    const row28 = container.querySelector('.tstudio-load-trend-row[data-window="28"]') as HTMLElement;
    // Fallback считает по фактическим дням heatmap.days: 1200 + 1100 = 2300 AU, 2300 / 4 = 575 AU/нед.
    expect(row28.textContent).toContain('2300 AU');
    expect(row28.textContent).toContain('11 сессий · активных дней: 8 · 575 AU/нед');
    const row84 = container.querySelector('.tstudio-load-trend-row[data-window="84"]') as HTMLElement;
    expect(row84.textContent).toContain('2300 AU');
    expect(row84.textContent).toContain('191.7 AU/нед');
  });
});

describe('WearableReadinessNote — носимые → готовность (L-P4)', () => {
  const TELEMETRY = {
    sleepHours: 7.5,
    restingHR: 56,
    morningHRV: 64,
    source: 'health_connect' as const,
    date: '2026-12-30',
  };

  it('без телеметрии — честное пустое состояние без выдуманных чисел', () => {
    render(<WearableReadinessNote telemetry={null} />);
    expect(screen.getByText('Нет данных с носимых — заполните чек-ин вручную.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Подставить в чек-ин' })).toBeNull();
  });

  it('с данными показывает сон/RHR/HRV, источник и значение для чек-ина; без клика onApply не вызывается', () => {
    const onApply = vi.fn();
    render(<WearableReadinessNote telemetry={TELEMETRY} onApply={onApply} />);
    expect(screen.getByText('По данным носимых: сон 7.5 ч · пульс покоя 56 · HRV 64')).toBeInTheDocument();
    expect(screen.getByText('источник: Health Connect · 2026-12-30')).toBeInTheDocument();
    expect(screen.getByText('В чек-ин: сон 7.5 ч')).toBeInTheDocument();
    expect(onApply).not.toHaveBeenCalled();
  });

  it('«Подставить в чек-ин» срабатывает только по клику и показывает подставленное значение', () => {
    const onApply = vi.fn();
    render(<WearableReadinessNote telemetry={TELEMETRY} onApply={onApply} />);
    expect(onApply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Подставить в чек-ин' }));
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith({ sleepHours: 7.5 });
    expect(screen.getByRole('status')).toHaveTextContent('Сон 7.5 ч подставлен в чек-ин');
  });

  it('только пульс/HRV без сна: данные видны, но кнопки подстановки сна нет', () => {
    render(
      <WearableReadinessNote
        telemetry={{ restingHR: 61, morningHRV: 48, source: 'garmin_import', date: '2026-12-30' }}
      />,
    );
    expect(screen.getByText('По данным носимых: пульс покоя 61 · HRV 48')).toBeInTheDocument();
    expect(screen.getByText('источник: Garmin / импорт · 2026-12-30')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Подставить в чек-ин' })).toBeNull();
    expect(screen.getByText(/Сон в данных носимых не указан/)).toBeInTheDocument();
  });
});

describe('UnifiedIntelligenceHub — интеграция L-P4/L-P5', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    localStorage.clear();
  });

  const seedSessions = (offsets: number[]) => {
    const list = offsets.map((off, i) => ({
      date: shiftIsoDate(localIsoDate(), off),
      sRPE: 6 + (i % 3),
      durationMin: 60,
    }));
    localStorage.setItem('he_srpe_sessions', JSON.stringify(list));
  };

  it('L-P5: при sRPE-сессиях видны тренды 7/28/84 и полоса ACWR с зоной из канона', () => {
    seedSessions([0, -1, -2]);
    const { container } = render(<UnifiedIntelligenceHub />);
    expect(container.textContent).toContain('Тренды 7 / 28 / 84 дня');
    expect(container.querySelectorAll('.tstudio-load-trend-row').length).toBe(3);
    const acwr = container.querySelector('.tstudio-load-acwr');
    expect(acwr).not.toBeNull();
    expect(acwr!.textContent).toMatch(/ACWR \d+\.\d{2} — /);
    const row7 = container.querySelector('.tstudio-load-trend-row[data-window="7"]') as HTMLElement;
    expect(row7.textContent).toMatch(/\d+ AU/);
    expect(row7.textContent).toMatch(/активных дней: \d+/);
  });

  it('L-P5: без sRPE тренды честно пустые и полосы ACWR нет', () => {
    const { container } = render(<UnifiedIntelligenceHub />);
    expect(container.textContent).toContain('Нет данных о нагрузке за 7/28/84 дня');
    expect(container.textContent).toContain('Тренды появятся после тренировок с RPE.');
    expect(container.querySelector('.tstudio-load-acwr')).toBeNull();
    expect(container.querySelectorAll('.tstudio-load-trend-row').length).toBe(0);
  });

  it('L-P4: без телеметрии носимых — честное «Нет данных с носимых»', () => {
    render(<UnifiedIntelligenceHub />);
    expect(screen.getByText('Нет данных с носимых — заполните чек-ин вручную.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Подставить в чек-ин' })).toBeNull();
  });

  it('L-P4: «Подставить в чек-ин» открывает чек-ин со сном из носимых, не применяя рекомендацию и не меняя готовность', () => {
    localStorage.setItem(
      'he_wearable_daily',
      JSON.stringify({
        date: localIsoDate(),
        sleepHours: 8.5,
        restingHR: 54,
        morningHRV: 70,
        source: 'apple_health',
      }),
    );
    const { container } = render(<UnifiedIntelligenceHub />);
    expect(container.textContent).toContain('По данным носимых: сон 8.5 ч · пульс покоя 54 · HRV 70');
    expect(container.textContent).toContain('источник: Apple Health');
    const before = JSON.parse(localStorage.getItem('he_unified_intel_snapshot_v2') || '{}');
    expect(screen.queryByRole('dialog', { name: 'Чек-ин восстановления' })).toBeNull();
    expect(localStorage.getItem('he_studio_checkin_v1')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Подставить в чек-ин' }));

    expect(screen.getByRole('dialog', { name: 'Чек-ин восстановления' })).toBeInTheDocument();
    expect(screen.getByLabelText('Сон')).toHaveValue(8.5);
    expect(localStorage.getItem('he_studio_checkin_v1')).toBeNull();
    const after = JSON.parse(localStorage.getItem('he_unified_intel_snapshot_v2') || '{}');
    expect(after.readiness).toBe(before.readiness);
    expect(after.sleepHours).toBe(before.sleepHours);
    expect(container.querySelector('.tstudio-wearable-applied')?.textContent).toContain(
      'Сон 8.5 ч подставлен в чек-ин',
    );
  });
});
