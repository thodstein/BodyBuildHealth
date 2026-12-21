/**
 * profile-en-w30-diaries.test.tsx — волна 30: EN/RU для вкладки «Дневники»
 * (ProfileDiariesTab), карточки «Чек-ин дня» (TodayCheckinCard), DiaryCard
 * (diary-ui) и подписей diary-helpers.
 *
 * Обещания:
 *  • RU — дефолт: без setLocale('en') строки/единицы/даты байт-в-байт прежние;
 *  • EN: живое переключение RU→EN→RU без перезагрузки, английские подписи,
 *    aria/placeholder/empty/status/error, даты en-US, единицы по профилю (kg/lb);
 *  • data-* хуки, 44px, классы и расчёты сохраняются;
 *  • diary-helpers принимают опциональный locale (дефолт ru — прежний вывод).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ProfileDiariesTab } from '../ProfileDiariesTab';
import { TodayCheckinCard } from '../TodayCheckinCard';
import { DiaryCard } from '../diary-ui';
import {
  computeAllCorrelations,
  computePeriodDelta,
  computeSleepScore,
  computeSleepTrends,
  computeSummary,
  computeWeekdayAverages,
  computeZoneBreakdown,
  detectAnomalies,
  getMostPainfulZone,
  getNormalRange,
  groupEntriesByPeriod,
  targetHit,
  todayIso,
  type DiaryEntryLike,
  type DiaryKey,
} from '../diary-helpers';
import { setLocale } from '../../../../data/interactions-labels';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';
import { shiftIsoDate } from '../../../../core/local-date';

const metricFor = (date: string, over: Record<string, unknown> = {}) => ({
  date,
  sleepHours: 0,
  sleepQuality: 0,
  restingHR: 0,
  hrvMs: 0,
  weightKg: 0,
  waterLiters: 0,
  steps: 0,
  subjectiveEnergy: 0,
  subjectiveSoreness: 0,
  subjectiveStress: 0,
  notes: '',
  ...over,
});

const seedProfileUnits = (preferredUnits: 'metric' | 'imperial') => {
  localStorage.setItem(
    'he_profile_v2',
    JSON.stringify({
      name: 'Test',
      id: 't1',
      role: 'user',
      settings: {
        personal: { age: 30, sex: 'male', height: 180, weight: 80, bodyFat: 15 },
        training: {},
        pharma: {},
        health: {},
        nutrition: {},
        lifestyle: {},
        system: { preferredUnits },
        goals: {},
        labs: { summary: [] },
        symptoms: { recent: [] },
      },
    }),
  );
  _resetProfileModuleStateForTests();
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  _resetProfileModuleStateForTests();
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  localStorage.clear();
  sessionStorage.clear();
  _resetProfileModuleStateForTests();
});

describe('ProfileDiariesTab — живое переключение RU→EN→RU (волна 30)', () => {
  it('EN: названия дневников, виджет «Сегодня», поиск, quick-add, «Данные» и чек-ин', () => {
    const today = todayIso();
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([
        { date: shiftIsoDate(today, -2), weight: 81 },
        { date: today, weight: 80, bodyFat: 15.5 },
      ]),
    );
    localStorage.setItem('he_sleep_diary', JSON.stringify([{ date: today, hours: 7.5, quality: 4 }]));

    const { container } = render(<ProfileDiariesTab />);
    const textRu = () => container.textContent || '';

    const ruDate = new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'short' });
    expect(textRu()).toContain('Встроенные дневники');
    expect(textRu()).toContain('Быстро добавить');
    expect(textRu()).toContain(`📅 Сегодня · ${ruDate}`);
    expect(textRu()).toContain('Заполнено 2 из 6 дневников');
    expect(textRu()).toContain('80 кг · 15.5%');
    expect(textRu()).toContain('7.5ч · 4/5');
    expect(textRu()).toContain('Чек-ин дня');
    expect(textRu()).toContain('Из дневников · заполнено 2 из 6');
    expect(screen.getByPlaceholderText('Поиск дневника…')).toBeTruthy();

    act(() => setLocale('en'));

    const enDate = new Date().toLocaleDateString('en-US', { day: 'numeric', month: 'long', weekday: 'short' });
    const textEn = container.textContent || '';
    expect(textEn).toContain('Built-in diaries');
    expect(textEn).toContain('6 diaries: sleep, blood pressure, weight & measurements, injections, health, cardio');
    expect(textEn).toContain(`📅 Today · ${enDate}`);
    expect(textEn).toContain('2 of 6 diaries filled');
    expect(textEn).toContain('80 kg · 15.5%');
    expect(textEn).toContain('7.5h · 4/5');
    expect(textEn).toContain('Missing: Blood pressure, Injections, Health, Cardio');
    expect(textEn).toContain('Daily check-in');
    expect(textEn).toContain('From diaries · 2 of 6 filled · 🔥 streak 0 days');
    expect(textEn).not.toContain('Встроенные дневники');
    expect(textEn).not.toContain('80 кг');
    expect(textEn).not.toContain('Из дневников');

    // Карточки дневников: data-хуки и 44px сохранены, подписи EN.
    const sleepCard = container.querySelector('[data-diary="sleep"]') as HTMLElement;
    expect(sleepCard).toBeTruthy();
    expect(sleepCard.textContent).toContain('Sleep');
    expect(sleepCard.textContent).toContain('1 entry');
    expect(sleepCard.querySelector('.diary-card-add')?.textContent).toContain('+ Add');
    expect((sleepCard.querySelector('.diary-card-add') as HTMLElement).style.minHeight).toBe('44px');
    expect((sleepCard.querySelector('.diary-card-open') as HTMLElement).style.minHeight).toBe('44px');
    const weightCard = container.querySelector('[data-diary="weight"]') as HTMLElement;
    expect(weightCard.textContent).toContain('Weight & measurements');
    expect(weightCard.textContent).toContain('2 entries');
    expect(weightCard.textContent).toMatch(/Last: \d{2}\/\d{2}\/\d{4}/);
    expect(screen.getByRole('button', { name: 'Go to Sleep diary' })).toBeTruthy();

    // Быстрое добавление — 6 опций и EN-имена.
    fireEvent.click(screen.getByRole('button', { name: 'Quick add' }));
    const menu = screen.getByRole('group', { name: 'Quick entry add' });
    for (const label of ['Sleep', 'Blood pressure', 'Weight', 'Injection', 'Health', 'Cardio']) {
      const btn = within(menu).getByRole('button', { name: label });
      expect(parseFloat(btn.style.minHeight)).toBeGreaterThanOrEqual(44);
    }
    fireEvent.click(screen.getByRole('button', { name: 'Quick add' }));
    expect(screen.queryByRole('group', { name: 'Quick entry add' })).toBeNull();

    // Поиск: placeholder/aria EN, пустое состояние EN, сброс.
    const search = screen.getByLabelText('Search diaries') as HTMLInputElement;
    expect(search.getAttribute('placeholder')).toBe('Search diaries…');
    fireEvent.change(search, { target: { value: 'Weight' } });
    expect(container.querySelectorAll('[data-diary]')).toHaveLength(1);
    expect(container.querySelector('[data-diary="weight"]')).not.toBeNull();
    fireEvent.change(search, { target: { value: 'zzz' } });
    expect(screen.getByText('Nothing found')).toBeTruthy();
    expect(container.textContent).toContain('No diaries match “zzz”');
    fireEvent.click(screen.getByRole('button', { name: 'Reset search' }));
    expect((screen.getByLabelText('Search diaries') as HTMLInputElement).value).toBe('');

    // Секция «Данные»: кнопки/импорт/двухшаговый сброс.
    fireEvent.click(screen.getByText('Data'));
    expect(screen.getByRole('button', { name: '📤 Export all diaries (JSON)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Print / HTML (PDF via print)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '📥 Import' })).toBeTruthy();
    expect(screen.getByLabelText('Import file')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reset all' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Confirm diary reset' });
    expect(dialog.textContent).toContain('Delete ALL entries from ALL built-in diaries?');
    expect(dialog.textContent).toContain('5 seconds');
    expect(screen.getByRole('button', { name: 'Confirm reset' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel reset' }));
    expect(screen.queryByRole('alertdialog', { name: 'Confirm diary reset' })).toBeNull();

    // Чек-ин дня внутри вкладки показывает EN-поля/подписи и 44px.
    const checkin = container.querySelector('.pf-today-checkin') as HTMLElement;
    expect(within(checkin).getByLabelText('Sleep, hours')).toBeTruthy();
    expect(within(checkin).getByLabelText('Weight, kg')).toBeTruthy();
    expect(within(checkin).getByLabelText('Water, ml')).toBeTruthy();
    expect(within(checkin).getByLabelText('Steps')).toBeTruthy();
    expect(checkin.textContent).toContain('Quick entry');
    expect(checkin.textContent).toContain('Weight trend (7)');
    expect(
      parseFloat((within(checkin).getByRole('button', { name: /Sync with diaries/ }) as HTMLElement).style.minHeight),
    ).toBeGreaterThanOrEqual(44);

    // Возврат RU — прежние строки и единицы.
    act(() => setLocale('ru'));
    expect(container.textContent).toContain('Встроенные дневники');
    expect(container.textContent).toContain('Заполнено 2 из 6 дневников');
    expect(container.textContent).toContain('80 кг · 15.5%');
    expect(container.textContent).toContain('Чек-ин дня');
    expect(screen.getByLabelText('Поиск дневника')).toBeTruthy();
    expect(screen.getByLabelText('Сон, часов')).toBeTruthy();
    expect(screen.getByLabelText('Вес, кг')).toBeTruthy();
  });

  it('рутинг: RU→EN баннер, кнопки и старт-кнопки; data-хуки и 44/48px', () => {
    sessionStorage.setItem('he_routine_active', JSON.stringify({ kind: 'morning', step: 'sleep' }));
    const { container } = render(<ProfileDiariesTab />);

    expect(container.textContent).toContain('Утренний лог · Сон (1/4)');
    expect(screen.getByRole('button', { name: /Заполнить: Сон/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Пропустить шаг' })).toBeTruthy();
    const cancelRu = screen.getByRole('button', { name: 'Отменить лог' });
    expect(parseFloat(cancelRu.style.minHeight)).toBeGreaterThanOrEqual(44);

    act(() => setLocale('en'));
    expect(container.textContent).toContain('Morning log · Sleep (1/4)');
    const fill = screen.getByRole('button', { name: 'Fill: Sleep' });
    expect(fill.textContent).toContain('Fill');
    const skip = screen.getByRole('button', { name: 'Skip step' });
    expect(skip.textContent).toContain('Skip');
    expect(parseFloat(skip.style.minHeight)).toBeGreaterThanOrEqual(44);
    const cancelEn = screen.getByRole('button', { name: 'Cancel log' });
    expect(parseFloat(cancelEn.style.minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(cancelEn);

    const morning = screen.getByRole('button', { name: /Morning log: sleep → BP \(with HR\) → weight → health/ });
    const evening = screen.getByRole('button', { name: /Evening log: BP \(with HR\)/ });
    expect(parseFloat(morning.style.minHeight)).toBeGreaterThanOrEqual(48);
    expect(parseFloat(evening.style.minHeight)).toBeGreaterThanOrEqual(48);
    expect(container.textContent).not.toContain('Утренний лог');
  });
});

describe('ProfileDiariesTab — кросс-аналитика EN/RU', () => {
  it('сильная связь и тренд веса: EN-подписи, r/n, дата-локализация', () => {
    const today = todayIso();
    const sleep = [5, 6, 7, 8].map((hours, i) => ({
      date: shiftIsoDate(today, i - 3),
      hours,
      quality: 4,
      awakenings: 1,
      bedtime: '23:00',
      wakeTime: '06:00',
    }));
    const weights = [82, 81, 80, 79].map((weight, i) => ({ date: shiftIsoDate(today, i - 3), weight }));
    localStorage.setItem('he_sleep_diary', JSON.stringify(sleep));
    localStorage.setItem('he_weight_log', JSON.stringify(weights));

    const { container } = render(<ProfileDiariesTab />);
    expect(container.textContent).toContain('🔗 Кросс-аналитика + тренд (r≥0.4)');
    expect(container.textContent).toMatch(/Сон ↔ Вес: r=-?\d+\.\d{2} · n=\d+ ↘ сильная/);
    expect(container.textContent).toContain('Вес Δ -7.00 кг/нед');
    expect(container.textContent).toContain('r≥0.4 — порог умеренной связи');

    act(() => setLocale('en'));
    const text = container.textContent || '';
    expect(text).toContain('🔗 Cross-analysis + trend (r≥0.4)');
    expect(text).toMatch(/Sleep ↔ Weight: r=-?\d+\.\d{2} · n=\d+ ↘ strong/);
    expect(text).toContain('Weight Δ -7.00 kg/wk');
    expect(text).toContain('r≥0.4 — moderate correlation threshold');
    expect(text).toContain('🎯 8h');
    expect(text).not.toContain('Кросс-аналитика');
    expect(text).not.toContain('кг/нед');
    const chip = screen.getByText(/Sleep ↔ Weight: r=/);
    expect(chip.getAttribute('title')).toContain('Inverse relationship (strong)');
    expect(chip.getAttribute('title')).toContain('Sleep debt raises cortisol');
  });
});

describe('TodayCheckinCard — EN/RU, ошибки, сохранение и цель', () => {
  it('EN: поля/шкалы/ошибки/сохранение/достижения; данные в каноне кг, единицы EN', () => {
    setLocale('en');
    const { container } = render(<TodayCheckinCard />);
    const card = container.querySelector('.pf-today-checkin') as HTMLElement;
    expect(card).toBeTruthy();
    expect(card.textContent).toContain('Daily check-in');
    expect(card.textContent).toContain('No data for today yet · 🔥 streak 0 days');
    expect(card.textContent).toContain('Filled today: 0 of 6');
    expect(card.textContent).toContain('Today');
    expect(card.textContent).toContain('Quick entry');
    expect(card.textContent).toContain('Streak & stats');
    expect(card.textContent).toContain('7-entry averages');
    expect(card.textContent).toContain('Weight trend (7)');
    expect(card.textContent).toContain('Achievements');
    expect(card.textContent).toContain('No weight goal set');
    expect(card.textContent).toContain('No weight goal set — add it in the “Goals” section or in the weight diary.');
    expect(within(card).getByLabelText('Sleep, hours')).toBeTruthy();
    expect(within(card).getByLabelText('Weight, kg')).toBeTruthy();
    expect(within(card).getByLabelText('Water, ml')).toBeTruthy();
    expect(within(card).getByLabelText('Steps')).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Decrease: Sleep' })).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Increase: Sleep' })).toBeTruthy();
    expect(within(card).getByRole('group', { name: 'Energy (1–5)' })).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Energy 4 of 5' })).toBeTruthy();
    expect(card.querySelectorAll('[data-average]').length).toBe(4);
    expect(card.textContent).toContain('Weight and sleep sync with profile diaries');

    // Пустая форма — честная ошибка EN.
    fireEvent.click(within(card).getByRole('button', { name: /Save check-in/ }));
    expect(card.querySelector('.pf-checkin-error')?.textContent).toBe('Fill in at least one check-in field');

    // Валидация полей EN.
    fireEvent.change(within(card).getByLabelText('Sleep, hours'), { target: { value: '25' } });
    fireEvent.click(within(card).getByRole('button', { name: /Save check-in/ }));
    expect(card.querySelector('.pf-checkin-error')?.textContent).toBe('Sleep: enter no more than 24 hours');
    fireEvent.change(within(card).getByLabelText('Sleep, hours'), { target: { value: '0' } });
    fireEvent.change(within(card).getByLabelText('Weight, kg'), { target: { value: '500' } });
    fireEvent.click(within(card).getByRole('button', { name: /Save check-in/ }));
    expect(card.querySelector('.pf-checkin-error')?.textContent).toBe('Weight: enter 20 to 400 kg');
    fireEvent.change(within(card).getByLabelText('Weight, kg'), { target: { value: '0' } });
    fireEvent.change(within(card).getByLabelText('Water, ml'), { target: { value: '20000' } });
    fireEvent.click(within(card).getByRole('button', { name: /Save check-in/ }));
    expect(card.querySelector('.pf-checkin-error')?.textContent).toBe('Water: enter no more than 10,000 ml');
    fireEvent.change(within(card).getByLabelText('Water, ml'), { target: { value: '0' } });
    fireEvent.change(within(card).getByLabelText('Steps'), { target: { value: '300000' } });
    fireEvent.click(within(card).getByRole('button', { name: /Save check-in/ }));
    expect(card.querySelector('.pf-checkin-error')?.textContent).toBe('Steps: enter no more than 200,000');
    expect(localStorage.getItem('he_daily_metrics')).toBeNull();
    fireEvent.change(within(card).getByLabelText('Steps'), { target: { value: '0' } });

    // Заполняем и сохраняем.
    fireEvent.change(within(card).getByLabelText('Sleep, hours'), { target: { value: '7.5' } });
    fireEvent.change(within(card).getByLabelText('Weight, kg'), { target: { value: '81.2' } });
    fireEvent.change(within(card).getByLabelText('Water, ml'), { target: { value: '2000' } });
    fireEvent.change(within(card).getByLabelText('Steps'), { target: { value: '8500' } });
    fireEvent.click(within(card).getByRole('button', { name: 'Energy 4 of 5' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Stress 2 of 5' }));
    expect(card.textContent).toContain('4/5 · good');
    expect(card.textContent).toContain('2/5 · low');

    fireEvent.click(within(card).getByRole('button', { name: /Save check-in/ }));
    expect(card.querySelector('.pf-checkin-error')).toBeNull();

    const saved = JSON.parse(localStorage.getItem('he_daily_metrics') || '[]');
    expect(saved[0]).toMatchObject({ sleepHours: 7.5, weightKg: 81.2, waterLiters: 2, steps: 8500 });
    expect(JSON.parse(localStorage.getItem('he_weight_log') || '[]')[0]).toMatchObject({ weight: 81.2 });
    expect(JSON.parse(localStorage.getItem('he_sleep_diary') || '[]')[0]).toMatchObject({ hours: 7.5 });

    expect(card.textContent).toContain('Saved · 6 of 6 filled');
    expect(card.textContent).toContain('Filled today: 6 of 6');
    expect(card.querySelector('[data-stat="streak"]')?.textContent).toContain('1 day');
    expect(card.querySelector('[data-stat="best-streak"]')?.textContent).toContain('1 day');
    expect(card.querySelector('[data-stat="best-sleep"]')?.textContent).toContain('7.5 h');
    expect(card.querySelector('[data-stat="lowest-weight"]')?.textContent).toContain('81.2 kg');
    expect(card.querySelector('[data-average="Sleep"]')?.textContent).toContain('7.5');
    expect(card.querySelector('[data-average="Weight"]')?.textContent).toContain('81.2');
    expect(card.querySelector('[data-average="Water"]')).toBeTruthy();
    expect(card.querySelector('[data-average="HRV"]')).toBeTruthy();
    const firstAch = card.querySelector('[data-achievement="first"]') as HTMLElement;
    expect(firstAch.getAttribute('data-unlocked')).toBe('true');
    expect(firstAch.textContent).toContain('First check-in');
    expect(firstAch.getAttribute('title')).toBe('First check-in — unlocked');
    expect(card.querySelector('[data-achievement="streak7"]')?.getAttribute('data-unlocked')).toBe('false');
    expect(card.textContent).toContain('30-day streak');
    expect(card.textContent).toContain('Halfway there');

    // Чекбокс синхронизации (BoolChip — кнопка, не нативный input).
    const sync = within(card).getByRole('button', { name: /Sync with diaries/ });
    fireEvent.click(sync);
    expect(card.textContent).toContain('Check-in will be saved only in daily metrics (not written to diaries).');

    act(() => setLocale('ru'));
    expect(card.textContent).toContain('Чек-ин дня');
    expect(card.textContent).toContain('Сохранено · заполнено 6 из 6');
    expect(card.textContent).toContain('81.2 кг');
    expect(card.textContent).toContain('7.5 ч');
    expect(within(card).getByLabelText('Сон, часов')).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Энергия 4 из 5' })).toBeTruthy();
  });

  it('EN: цель/ETA и достигнутая цель; unit-подписи и data-хуки', () => {
    setLocale('en');
    const today = todayIso();
    const weights = [82, 81, 80, 79.5, 79, 78.5, 78];
    localStorage.setItem(
      'he_daily_metrics',
      JSON.stringify(
        weights.map((weightKg, i) => metricFor(shiftIsoDate(today, i - 6), { weightKg, sleepHours: 7.5 })),
      ),
    );
    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 75 }));
    const first = render(<TodayCheckinCard />);
    const goal = first.container.querySelector('.pf-checkin-goal') as HTMLElement;
    expect(goal.textContent).toContain('Goal: 75 kg · now 78 kg');
    expect(goal.textContent).toContain('57%');
    expect(goal.textContent).toMatch(/kg\/wk/);
    expect(goal.textContent).toMatch(/≈ \d+ wk to goal by trend/);
    expect(goal.textContent).not.toMatch(/[А-Яа-яЁё]/);
    expect(goal.textContent).not.toContain('кг');
    expect(first.container.querySelector('[data-achievement="goalHalf"]')?.getAttribute('data-unlocked')).toBe('true');
    first.unmount();

    localStorage.setItem(
      'he_daily_metrics',
      JSON.stringify([
        metricFor(shiftIsoDate(today, -2), { weightKg: 82 }),
        metricFor(shiftIsoDate(today, -1), { weightKg: 81 }),
        metricFor(today, { weightKg: 80 }),
      ]),
    );
    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 80, startWeight: 80 }));
    const second = render(<TodayCheckinCard />);
    const reached = second.container.querySelector('.pf-checkin-goal') as HTMLElement;
    expect(reached.textContent).toContain('Goal reached');
    expect(reached.textContent).not.toMatch(/NaN|Infinity|undefined/);
    expect(reached.textContent).not.toContain('wk to goal');
  });

  it('EN + imperial: единицы профиля lb сохраняются, подписи EN', () => {
    seedProfileUnits('imperial');
    setLocale('en');
    const today = todayIso();
    localStorage.setItem(
      'he_daily_metrics',
      JSON.stringify([
        metricFor(shiftIsoDate(today, -2), { weightKg: 80 }),
        metricFor(shiftIsoDate(today, -1), { weightKg: 80 }),
        metricFor(today, { weightKg: 80 }),
      ]),
    );
    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 75 }));
    const { container } = render(<TodayCheckinCard />);
    const card = container.querySelector('.pf-today-checkin') as HTMLElement;
    expect(within(card).getByLabelText('Weight, lb')).toBeTruthy();
    expect(card.textContent).toContain('176.4 lb');
    expect(card.textContent).not.toContain('кг');
    expect((within(card).getByLabelText('Weight, lb') as HTMLInputElement).value).toBe('176.4');
    const goal = card.querySelector('.pf-checkin-goal') as HTMLElement;
    expect(goal.textContent).toContain('Goal: 165.3 lb · now 176.4 lb');
    expect(goal.textContent).toMatch(/lb\/wk/);
    expect(goal.textContent).not.toMatch(/kg\/wk/);
  });

  it('RU-дефолт TodayCheckinCard не изменился и возвращается после EN', () => {
    const { container } = render(<TodayCheckinCard />);
    const card = container.querySelector('.pf-today-checkin') as HTMLElement;
    expect(card.textContent).toContain('Чек-ин дня');
    expect(card.textContent).toContain('Пока нет данных за сегодня · 🔥 серия 0 дн.');
    expect(card.textContent).toContain('Заполнено сегодня: 0 из 6');
    expect(card.textContent).toContain('Цель по весу не задана — укажите её в разделе «Цели» или в дневнике веса.');
    expect(within(card).getByRole('button', { name: /Синхронизировать с дневниками/ })).toBeTruthy();
    expect(within(card).getByRole('button', { name: /Записать чек-ин/ })).toBeTruthy();
    expect(within(card).getAllByText(/нет данных/).length).toBeGreaterThanOrEqual(1);
    act(() => setLocale('en'));
    expect(card.textContent).toContain('Daily check-in');
    expect(within(card).getByRole('button', { name: /Sync with diaries/ })).toBeTruthy();
    act(() => setLocale('ru'));
    expect(card.textContent).toContain('Чек-ин дня');
    expect(within(card).getByRole('button', { name: /Синхронизировать с дневниками/ })).toBeTruthy();
  });
});

describe('DiaryCard (diary-ui) — EN/RU', () => {
  const noop = () => {};

  it('пустая карточка: RU дефолт и EN-строки/aria/единицы', () => {
    const { container } = render(
      <DiaryCard
        diaryKey="weight"
        count={0}
        last=""
        daysSinceLast={null}
        loggedToday={false}
        onAdd={noop}
        onOpen={noop}
      />,
    );
    expect(screen.getByText('Ещё нет записей')).toBeTruthy();
    expect(screen.getByText('Единицы: кг / см')).toBeTruthy();
    expect(container.querySelector('[data-diary="weight"]')?.getAttribute('data-stale')).toBe('false');
    expect(screen.getByRole('button', { name: 'Открыть дневник «Вес и замеры»' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Добавить запись в дневник Вес и замеры' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Открыть дневник Вес и замеры' })).toBeTruthy();

    act(() => setLocale('en'));
    expect(screen.getByText('Weight & measurements')).toBeTruthy();
    expect(screen.getByText('No entries yet')).toBeTruthy();
    expect(screen.getByText('Units: kg / cm')).toBeTruthy();
    expect(screen.getByText('Tap “+ Add” to log your first entry')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open diary “Weight & measurements”' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add entry to Weight & measurements diary' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open Weight & measurements diary' })).toBeTruthy();
    expect(screen.getByText('+ Add first entry')).toBeTruthy();
    expect(screen.getByText('📋 Open diary')).toBeTruthy();
    const add = container.querySelector('.diary-card-add') as HTMLElement;
    const open = container.querySelector('.diary-card-open') as HTMLElement;
    expect(add.style.minHeight).toBe('44px');
    expect(open.style.minHeight).toBe('44px');

    act(() => setLocale('ru'));
    expect(screen.getByText('Ещё нет записей')).toBeTruthy();
    expect(screen.getByText('+ Добавить первую запись')).toBeTruthy();
  });

  it('заполненная/устаревшая карточка: count, last, дни назад, история и даты', () => {
    const { container } = render(
      <DiaryCard
        diaryKey="sleep"
        count={2}
        last="2026-09-01"
        daysSinceLast={3}
        loggedToday={false}
        onAdd={noop}
        onOpen={noop}
        history={[{ date: '2026-09-01' }, { date: '2026-09-02' }]}
      />,
    );
    expect(container.textContent).toContain('2 записи');
    expect(container.textContent).toContain('2026-09-01');
    expect(screen.getByText('3 дн. назад')).toBeTruthy();
    expect(screen.getByText('ИСТОРИЯ · ПОСЛЕДНИЕ 5')).toBeTruthy();
    expect(screen.getByText('2026-09-02')).toBeTruthy();
    expect(screen.getByText('+ Добавить')).toBeTruthy();
    expect(screen.getByText('📋 Открыть')).toBeTruthy();

    act(() => setLocale('en'));
    expect(container.textContent).toContain('Sleep');
    expect(container.textContent).toContain('2 entries');
    expect(container.textContent).toContain('2 entries · 09/01/2026');
    expect(screen.getByText('3 days ago')).toBeTruthy();
    expect(screen.getByText('HISTORY · LAST 5')).toBeTruthy();
    expect(screen.getByText('09/02/2026')).toBeTruthy();
    expect(screen.getByText('+ Add')).toBeTruthy();
    expect(screen.getByText('📋 Open')).toBeTruthy();
    expect(screen.queryByText('3 дн. назад')).toBeNull();
    expect(container.querySelector('.diary-card-add')?.textContent).toContain('+ Add');
    expect((container.querySelector('.diary-card-add') as HTMLElement).style.minHeight).toBe('44px');
    expect((container.querySelector('.diary-card-open') as HTMLElement).style.minHeight).toBe('44px');
  });
});

describe('diary-helpers — опциональный locale (дефолт ru)', () => {
  const dateFieldEntry = (date: string, fields: DiaryEntryLike['fields']): DiaryEntryLike => ({ date, fields });

  it('computeSummary: RU-дефолт прежний, EN-подписи/единицы/даты', () => {
    const entries: DiaryEntryLike[] = [
      dateFieldEntry('2026-01-08', [
        { label: 'Вес', value: '78', unit: 'кг' },
        { label: 'Талия', value: '82', unit: 'см' },
        { label: 'Мышечная масса', value: '36.3', unit: 'кг' },
        { label: '% жира', value: '15', unit: '%' },
      ]),
      dateFieldEntry('2026-01-01', [
        { label: 'Вес', value: '80', unit: 'кг' },
        { label: 'Талия', value: '84', unit: 'см' },
        { label: 'Мышечная масса', value: '36', unit: 'кг' },
        { label: '% жира', value: '16', unit: '%' },
      ]),
    ];
    const ruDefault = computeSummary('weight', entries, 'metric')!;
    expect(ruDefault.find((x) => x.label === 'Текущий')?.value).toBe('78.0 кг');
    expect(ruDefault.find((x) => x.label === 'Темп/нед')?.value).toMatch(/кг\/нед$/);
    expect(ruDefault.find((x) => x.label === 'Талия')?.value).toContain('см');
    expect(computeSummary('weight', entries, 'metric', 'ru')).toEqual(ruDefault);

    const en = computeSummary('weight', entries, 'imperial', 'en')!;
    expect(en.find((x) => x.label === 'Entries')?.value).toBe('2');
    expect(en.find((x) => x.label === 'Current')?.value).toBe('172.0 lb');
    expect(en.find((x) => x.label === 'Δ over period')?.value).toMatch(/^-4\.4 lb$/);
    expect(en.find((x) => x.label === '% fat (current)')?.value).toBe('15.0%');
    expect(en.find((x) => x.label === 'Lean mass')?.value).toMatch(/ lb$/);
    expect(en.find((x) => x.label === 'Waist')?.value).toContain('in');
    expect(en.find((x) => x.label === 'Rate/wk')?.value).toMatch(/lb\/wk$/);
    expect(en.some((x) => /[А-Яа-яЁё]/.test(x.label))).toBe(false);

    const enSleep = computeSummary(
      'sleep',
      [dateFieldEntry('2026-01-01', [{ label: 'Часы', value: '7.5', unit: 'ч' }])],
      'metric',
      'en',
    )!;
    expect(enSleep.find((x) => x.label === 'Average')?.value).toBe('7.5 h');
    expect(enSleep.find((x) => x.label === 'Min/Max')).toBeTruthy();

    const enInj = computeSummary('injection', [dateFieldEntry('2026-01-01', [])], 'metric', 'en')!;
    expect(enInj.find((x) => x.label === 'Latest')?.value).toBe('01/01/2026');
    const ruInj = computeSummary('injection', [dateFieldEntry('2026-01-01', [])])!;
    expect(ruInj.find((x) => x.label === 'Последняя')?.value).toBe('01.01.2026');
  });

  it('targetHit / detectAnomalies / getNormalRange', () => {
    const sleep = dateFieldEntry(todayIso(), [{ label: 'Часы', value: '7.5', unit: 'ч' }]);
    const hitSleep = targetHit('sleep', [sleep], { sleepHours: 7, weightKg: 0, systolicTarget: 0 }, 'metric', 'en');
    expect(hitSleep?.details).toBe('7.5 h / goal 7 h');
    const hitSleepRu = targetHit('sleep', [sleep], { sleepHours: 7, weightKg: 0, systolicTarget: 0 });
    expect(hitSleepRu?.details).toBe('7.5 ч / цель 7 ч');

    const weight = dateFieldEntry(todayIso(), [{ label: 'Вес', value: '80.3', unit: 'кг' }]);
    const hitWeight = targetHit('weight', [weight], { sleepHours: 0, weightKg: 80, systolicTarget: 0 }, 'metric', 'en');
    expect(hitWeight?.details).toBe('80.3 kg / goal 80 kg (Δ +0.3)');
    const bp = dateFieldEntry(todayIso(), [{ label: 'Систола', value: '130', unit: 'мм рт.ст.' }]);
    expect(targetHit('bp', [bp], { sleepHours: 0, weightKg: 0, systolicTarget: 140 }, 'metric', 'en')?.details).toBe(
      '130 / goal ≤ 140',
    );

    const w = (date: string, val: number) => dateFieldEntry(date, [{ label: 'Вес', value: String(val), unit: 'кг' }]);
    const enIssues = detectAnomalies('weight', [w('2026-01-01', 80), w('2026-01-02', 83)], 'imperial', 'en');
    expect(enIssues[0].message).toBe('Weight jump +6.6 lb in a day');
    const ruIssues = detectAnomalies('weight', [w('2026-01-01', 80), w('2026-01-02', 83)]);
    expect(ruIssues[0].message).toBe('Скачок веса +3.0 кг за день');

    const sleepIssues = detectAnomalies(
      'sleep',
      [dateFieldEntry(todayIso(), [{ label: 'Часы', value: '4', unit: 'ч' }])],
      'metric',
      'en',
    );
    expect(sleepIssues[0].message).toBe('Sleep 4.0 h (very little)');
    const bpEntry = dateFieldEntry(todayIso(), [
      { label: 'Систола', value: '170', unit: 'мм рт.ст.' },
      { label: 'Диастола', value: '100', unit: 'мм рт.ст.' },
      { label: 'Пульс', value: '110', unit: 'уд/мин' },
    ]);
    const bpIssues = detectAnomalies('bp', [bpEntry], 'metric', 'en');
    expect(bpIssues.map((i) => i.message)).toEqual([
      'BP 170 (high systolic)',
      'Diastolic 100 (high)',
      'Pulse 110 (tachycardia)',
    ]);
    expect(detectAnomalies('bp', [bpEntry])[0].message).toBe('АД 170 (высокая систола)');

    expect(getNormalRange('sleep', 'en')).toMatchObject({ unit: 'h', description: 'Adult sleep norm: 7–9 h' });
    expect(getNormalRange('sleep')).toMatchObject({ unit: 'ч', description: 'Норма сна для взрослого: 7–9 ч' });
    expect(getNormalRange('injection' as DiaryKey)).toBeNull();
  });

  it('groupEntriesByPeriod / computePeriodDelta', () => {
    const entries = [dateFieldEntry('2025-01-06', [{ label: 'Вес', value: '80', unit: 'кг' }])];
    expect(groupEntriesByPeriod(entries)[0].label).toMatch(/^Неделя /);
    expect(groupEntriesByPeriod(entries, 'en')[0].label).toMatch(/^Week /);

    const weighted = [80, 79, 78, 77].map((val, i) =>
      dateFieldEntry(`2026-01-0${i + 1}`, [{ label: 'Вес', value: String(val), unit: 'кг' }]),
    );
    expect(computePeriodDelta('weight', weighted)?.label).toBe('Тренд 2 vs 2');
    expect(computePeriodDelta('weight', weighted, 'en')?.label).toBe('Trend 2 vs 2');
  });

  it('computeAllCorrelations: EN-подписи пар и интерпретации, RU-дефолт', () => {
    const dates = ['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04'];
    const diaries = {
      sleep: dates.map((date, i) => ({ date, value: 5 + i })),
      weight: dates.map((date, i) => ({ date, value: 82 - i })),
    } as unknown as Record<DiaryKey, { date: string; value: number }[]>;
    const ru = computeAllCorrelations(diaries);
    expect(ru[0].label).toBe('Сон ↔ Вес');
    expect(ru[0].strength).toBe('strong');
    expect(ru[0].positive).toBe(false);
    expect(ru[0].interpretation).toContain('Обратная связь (сильная)');

    const en = computeAllCorrelations(diaries, undefined, 'en');
    expect(en[0].label).toBe('Sleep ↔ Weight');
    expect(en[0].interpretation).toContain('Sleep debt raises cortisol → water retention/appetite');
    expect(en[0].interpretation).toContain('Inverse relationship (strong)');
    expect(en[0].label).not.toMatch(/[А-Яа-яЁё]/);
    expect(en[0].interpretation).not.toMatch(/[А-Яа-яЁё]/);
  });

  it('computeZoneBreakdown / getMostPainfulZone / computeSleepScore / weekday / sleep trends', () => {
    const pain = [{ zones: { knees: 5, lower_back: 2 } }];
    expect(computeZoneBreakdown(pain).find((z) => z.zoneId === 'knees')?.label).toBe('Колени');
    expect(computeZoneBreakdown(pain, 'en').find((z) => z.zoneId === 'knees')?.label).toBe('Knees');
    expect(computeZoneBreakdown(pain, 'en').find((z) => z.zoneId === 'lower_back')?.label).toBe('Lower back');
    expect(getMostPainfulZone(pain, 'en')).toMatchObject({ label: 'Knees', score: 5 });
    expect(getMostPainfulZone(pain)?.label).toBe('Колени');

    const sleepEntry = dateFieldEntry('2026-01-05', [
      { label: 'Часы', value: '8', unit: 'ч' },
      { label: 'Качество', value: '4', unit: '/5' },
      { label: 'Латентность', value: '20', unit: 'мин' },
      { label: 'Пробуждений', value: '1', unit: '' },
    ]);
    const score = computeSleepScore(
      [sleepEntry],
      { targetHours: 8, targetQuality: 4, targetLatency: 30, targetAwakenings: 1 },
      'en',
    )!;
    expect(score.breakdown.map((b) => b.label)).toEqual(['Hours', 'Quality', 'Latency', 'Awakenings']);
    expect(score.breakdown[0].detail).toBe('8.0 / 8 h');
    expect(score.breakdown[2].detail).toBe('20 / ≤ 30 min');
    expect(
      computeSleepScore([sleepEntry], { targetHours: 8, targetQuality: 4, targetLatency: 30, targetAwakenings: 1 })!
        .breakdown[0].label,
    ).toBe('Часы');

    const enWeekday = computeWeekdayAverages([sleepEntry], 'en');
    expect(enWeekday.find((d) => d.idx === 1)?.dayName).toBe('Mon');
    expect(enWeekday.find((d) => d.idx === 0)?.dayName).toBe('Sun');
    expect(computeWeekdayAverages([sleepEntry]).find((d) => d.idx === 1)?.dayName).toBe('Пн');

    expect(computeSleepTrends([sleepEntry], 'en').map((t) => t.label)).toEqual([
      'Hours',
      'Quality',
      'Latency',
      'Awakenings',
    ]);
    expect(computeSleepTrends([sleepEntry])[0].label).toBe('Часы');
  });
});
