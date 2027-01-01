/**
 * health-pulse-extras.test.tsx — блоки «Пульт» студии «Здоровье» (HS-волна 23):
 * P6 «Дайджест недели» и X3 «Стрики и бейджи» в `StudioHealthPulseSection`,
 * обновление по `storage`, EmptyState без данных, прогресс бейджей/ARIA,
 * сохранность прежних блоков (P1–P5).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, act, cleanup, within } from '@testing-library/react';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { StudioHealthPulseSection } from '../StudioHealthPulseSection';
import { HealthDigestWorksheet, HealthStreaksWorksheet } from '../StudioHealthPulseExtras';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import type { WeeklyDigest } from '../../../../engines/studios/health-digest.engine';
import type { HealthStreaks } from '../../../../engines/studios/health-streaks';

function diaryEntry(date: string, pain = 0) {
  return {
    id: `e-${date}`,
    date,
    pain: pain > 0 ? { zones: { knee_l: pain }, totalScore: pain } : null,
    symptoms: [],
    neuro: null,
    acne: null,
    hemato: null,
    createdAt: `${date}T10:00:00.000Z`,
    updatedAt: `${date}T10:00:00.000Z`,
  };
}

function seedDiary(dates: Array<{ date: string; pain?: number }>): void {
  localStorage.setItem('he_health_diary', JSON.stringify(dates.map((d) => diaryEntry(d.date, d.pain || 0))));
}

function seedProfile(): void {
  localStorage.setItem(
    'he_profile_v2',
    JSON.stringify({
      id: 'test-user',
      name: 'Тест',
      role: 'user',
      settings: {
        personal: { age: 34, sex: 'male', height: 180, weight: 82 },
        pharma: { phase: 'baseline' },
      },
    }),
  );
}

beforeEach(() => {
  localStorage.clear();
  _resetProfileModuleStateForTests();
  seedProfile();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  _resetProfileModuleStateForTests();
});

describe('StudioHealthPulseSection — вмонтированы P6 и X3, прежние блоки на месте', () => {
  it('без данных: дайджест показывает EmptyState, стрики — нули и 6 неполученных бейджей', () => {
    const { container } = render(<StudioHealthPulseSection />);
    const text = container.textContent || '';

    // прежние P1–P5 живы
    expect(text).toContain('Пульт здоровья');
    expect(text).toContain('Линза ААС');
    expect(text).toContain('Индекс здоровья 2.0');
    expect(text).toContain('Статусы систем');
    expect(text).toContain('Что изменилось');
    expect(text).toContain('Что делать');

    // P6: без записей дневника/анализов — EmptyState, а не выдуманные числа
    expect(text).toContain('Дайджест недели');
    expect(text).toContain('Данных за неделю пока нет');
    expect(container.querySelector('.health-digest-period')).toBeNull();

    // X3: серии 0, 6 бейджей с прогрессом
    expect(text).toContain('Стрики и бейджи');
    expect(container.querySelectorAll('.health-streaks-badge').length).toBe(6);
    expect(container.querySelectorAll('.health-streaks-badge[data-earned="false"]').length).toBe(6);
    expect(container.querySelectorAll('[role="progressbar"]').length).toBe(6);
    expect(text).toContain('Дневник · 3 дня');
    expect(text).toContain('Замеры · 7 дней');
    expect(text).toContain('Свежие анализы');
    expect(text).toContain('текущая серия дневника');
    expect(text).toContain('лучшая серия дневника');
    expect(text).toContain('серия замеров (вес/АД/анализы)');
  });

  it('с записями дневника: дайджест показывает период/метрики/главное и стрики получают бейдж', () => {
    const today = localIsoDate();
    seedDiary([
      { date: today, pain: 5 },
      { date: shiftIsoDate(today, -1), pain: 3 },
      { date: shiftIsoDate(today, -2), pain: 4 },
    ]);
    const { container } = render(<StudioHealthPulseSection />);
    const text = container.textContent || '';

    expect(text).not.toContain('Данных за неделю пока нет');
    expect(container.querySelector('.health-digest-period')?.textContent).toContain('Период:');
    expect(screen.getByRole('group', { name: 'Метрики недели' })).toBeTruthy();
    expect(text).toContain('Главное за неделю');
    expect(text).toContain('Что дальше');
    expect(text).toContain('Дневник заполнен: 3 дня');
    expect(text).toContain('Боль отмечена: 3 дня');
    expect(text).toContain('Индекс');
    expect(text).toContain('Просрочено');

    // серия 3 дня → бейдж diary-3 получен, прогресс-бар заполнен
    const diary3 = container.querySelector('[data-badge-id="diary-3"]') as HTMLElement;
    expect(diary3).toBeTruthy();
    expect(diary3.getAttribute('data-earned')).toBe('true');
    expect(within(diary3).getByText('Получен')).toBeTruthy();
    const bar = within(diary3).getByRole('progressbar');
    expect(bar.getAttribute('aria-valuenow')).toBe('3');
    expect(bar.getAttribute('aria-valuemax')).toBe('3');
  });

  it('обновление по storage: новые записи дневника подтягиваются в дайджест и серию', () => {
    const today = localIsoDate();
    seedDiary([{ date: today, pain: 2 }]);
    const { container } = render(<StudioHealthPulseSection />);
    expect(container.textContent).toContain('Дневник заполнен: 1 день');
    expect(container.querySelector('[data-badge-id="diary-3"]')?.getAttribute('data-earned')).toBe('false');

    act(() => {
      seedDiary([
        { date: today, pain: 2 },
        { date: shiftIsoDate(today, -1), pain: 3 },
        { date: shiftIsoDate(today, -2), pain: 4 },
      ]);
      window.dispatchEvent(new StorageEvent('storage', { key: 'he_health_diary' }));
    });

    expect(container.textContent).toContain('Дневник заполнен: 3 дня');
    expect(container.querySelector('[data-badge-id="diary-3"]')?.getAttribute('data-earned')).toBe('true');
  });
});

describe('HealthDigestWorksheet — прямой рендер с инъекцией дайджеста', () => {
  const base: WeeklyDigest = {
    weekFrom: '2027-01-09',
    weekTo: '2027-01-15',
    scoreNow: 72,
    scoreDelta: 5,
    watchCount: 3,
    watchHigh: 1,
    painAvg7: 4.2,
    painAvgPrev: 3.1,
    symptoms7: 2,
    labsNew: 2,
    preventionOverdue: 1,
    doneHighlights: ['Дневник заполнен: 4 дня', 'Сдано анализов за неделю: 2'],
    nextSteps: ['Разобрать: Боль усилилась', 'Просрочено пунктов профилактики: 1 — откройте «Профилактика»'],
    empty: false,
  };

  it('показывает период, метрики с дельтой, списки «главное» и «что дальше»', () => {
    const { container } = render(<HealthDigestWorksheet digest={base} />);
    const text = container.textContent || '';
    expect(text).toContain('Дайджест недели');
    expect(text).toContain('Период: 09.01.2027 – 15.01.2027');
    expect(text).toContain('+5 к прошлой неделе');
    expect(text).toContain('высоких: 1');
    expect(text).toContain('до: 3,1');
    expect(screen.getByRole('group', { name: 'Метрики недели' })).toBeTruthy();
    const done = screen.getByRole('list', { name: 'Главное за неделю' });
    expect(within(done).getByText('Дневник заполнен: 4 дня')).toBeTruthy();
    const next = screen.getByRole('list', { name: 'Что дальше' });
    expect(within(next).getByText('Разобрать: Боль усилилась')).toBeTruthy();
  });

  it('empty: true → EmptyState и нет списков', () => {
    render(<HealthDigestWorksheet digest={{ ...base, empty: true, doneHighlights: [], nextSteps: [] }} />);
    expect(screen.getByText('Данных за неделю пока нет')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Главное за неделю' })).toBeNull();
  });

  it('нет прошлого снимка/данных боли — честные подсказки', () => {
    const { container } = render(
      <HealthDigestWorksheet
        digest={{
          ...base,
          scoreNow: null,
          scoreDelta: null,
          painAvg7: null,
          painAvgPrev: null,
          doneHighlights: [],
          nextSteps: [],
        }}
      />,
    );
    const text = container.textContent || '';
    expect(text).toContain('нет данных индекса');
    expect(text).toContain('прошлой недели нет');
    expect(text).toContain('Завершённых событий за неделю нет');
    expect(text).toContain('Срочных шагов нет');
  });
});

describe('HealthStreaksWorksheet — бейджи и прогресс', () => {
  it('earned → ok-тон и «Получен», иначе neutral и value/target; прогресс через CSS-переменную', () => {
    const streaks: HealthStreaks = {
      currentDiaryStreak: 5,
      longestDiaryStreak: 8,
      currentMeasureStreak: 2,
      longestMeasureStreak: 2,
      badges: [
        { id: 'diary-3', title: 'Дневник · 3 дня', hint: 'h', earned: true, progress: 1, value: 8, target: 3 },
        {
          id: 'diary-7',
          title: 'Дневник · 7 дней',
          hint: 'h',
          earned: true,
          progress: 1,
          value: 8,
          target: 7,
        },
        {
          id: 'diary-30',
          title: 'Дневник · 30 дней',
          hint: 'h',
          earned: false,
          progress: 8 / 30,
          value: 8,
          target: 30,
        },
      ],
    };
    const { container } = render(<HealthStreaksWorksheet streaks={streaks} />);
    expect(screen.getByRole('group', { name: 'Серии регулярности' })).toBeTruthy();
    const list = screen.getByRole('list', { name: 'Бейджи регулярности' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);

    const earned = container.querySelector('[data-badge-id="diary-3"]') as HTMLElement;
    expect(earned.getAttribute('data-earned')).toBe('true');
    expect(within(earned).getByText('Получен')).toBeTruthy();
    const earnedFill = earned.querySelector('.health-streaks-bar-fill') as HTMLElement;
    expect(earnedFill.style.getPropertyValue('--hs-pct')).toBe('100%');

    const partial = container.querySelector('[data-badge-id="diary-30"]') as HTMLElement;
    expect(partial.getAttribute('data-earned')).toBe('false');
    expect(within(partial).getByText('8 / 30')).toBeTruthy();
    const bar = within(partial).getByRole('progressbar');
    expect(bar.getAttribute('aria-valuenow')).toBe('8');
    expect(bar.getAttribute('aria-valuemax')).toBe('30');
    expect(bar.getAttribute('aria-valuetext')).toBe('8 из 30');
    const partialFill = partial.querySelector('.health-streaks-bar-fill') as HTMLElement;
    expect(partialFill.style.getPropertyValue('--hs-pct')).toBe('27%');

    expect(container.textContent).toContain('текущая серия дневника');
    expect(container.querySelector('.health-streaks-metrics')?.textContent).toContain('5');
    expect(container.querySelector('.health-streaks-metrics')?.textContent).toContain('8');
  });
});

describe('StudioHealthPulseExtras — ограничения качества', () => {
  const dir = path.join(process.cwd(), 'src/ui/screens/TrainingScreen_parts');

  it('в TSX/CSS нет сырых hex, градиентов, backdrop-filter, !important, select/checkbox и h2/h3/h4', () => {
    const tsx = fs.readFileSync(path.join(dir, 'StudioHealthPulseExtras.tsx'), 'utf8');
    const css = fs.readFileSync(path.join(dir, 'StudioHealthPulseExtras.css'), 'utf8');
    expect(tsx).not.toMatch(/<select\b|type=["']checkbox["']|<h[234]\b/);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/gradient\s*\(|backdrop-filter|!important/i);
    expect(css).toMatch(/prefers-reduced-motion:\s*reduce/);
    expect(css).toMatch(/\.health-digest/);
    expect(css).toMatch(/\.health-streaks/);
  });
});
