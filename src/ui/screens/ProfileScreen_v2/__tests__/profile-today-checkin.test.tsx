/**
 * profile-today-checkin.test.tsx — карточка «Чек-ин дня» во вкладке Дневники:
 * 1) пустое состояние честное: 0/«—»/нет данных, без выдуманных дефолтов;
 * 2) быстрый ввод сохраняет he_daily_metrics и (опционально) вес/сон в дневники;
 * 3) сбой записи (quota) честный: ошибка, значения в форме сохранены, откат;
 * 4) серия, статистика, цель/ETA и достижения считаются из реальных данных;
 * 5) реактивность: storage-событие, quick-add и undo обновляют карточку;
 * 6) нативные ограничения: 44px тач-таргеты, input 16px, без select/checkbox,
 *    коллапс по 44px-кнопке.
 */
import React from 'react';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, within, waitFor, cleanup, act } from '@testing-library/react';
import { ProfileDiariesTab } from '../ProfileDiariesTab';
import { TodayCheckinCard } from '../TodayCheckinCard';
import { toastStore, type Toast } from '../../../../core/toast';
import { getTodayMetric, loadMetrics, weeksToGoal } from '../../../../engines/profile-settings.engine';
import { todayIso } from '../diary-helpers';
import { shiftIsoDate } from '../../../../core/local-date';

let toasts: Toast[] = [];
let unsubToasts: (() => void) | null = null;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
  window.confirm = vi.fn(() => true);
  toasts = [];
  unsubToasts = toastStore.subscribe((t) => toasts.push(t));
});

afterEach(() => {
  cleanup();
  unsubToasts?.();
  unsubToasts = null;
  vi.restoreAllMocks();
});

const getCard = (container: HTMLElement): HTMLElement => {
  const card = container.querySelector('.pf-today-checkin') as HTMLElement | null;
  expect(card).toBeTruthy();
  return card as HTMLElement;
};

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

const fillQuickForm = (card: HTMLElement) => {
  fireEvent.change(within(card).getByLabelText('Сон, часов'), { target: { value: '7.5' } });
  fireEvent.change(within(card).getByLabelText('Вес, кг'), { target: { value: '81.2' } });
  fireEvent.change(within(card).getByLabelText('Вода, мл'), { target: { value: '2000' } });
  fireEvent.change(within(card).getByLabelText('Шаги'), { target: { value: '8500' } });
  fireEvent.click(within(card).getByRole('button', { name: 'Энергия 4 из 5' }));
  fireEvent.click(within(card).getByRole('button', { name: 'Стресс 2 из 5' }));
};

describe('TodayCheckinCard — честное пустое состояние', () => {
  it('на чистой установке нет выдуманных чисел: 0/«—»/нет данных', () => {
    const { container } = render(<ProfileDiariesTab />);
    const card = getCard(container);
    const text = card.textContent || '';

    expect(within(card).getByText('Чек-ин дня')).toBeTruthy();
    expect(text).toContain('Пока нет данных за сегодня');
    expect(text).toContain('Заполнено сегодня: 0 из 6');
    expect(text).toContain('🔥 серия 0 дн.');
    expect(card.querySelector('[data-stat="streak"]')?.textContent).toContain('0 дн.');
    expect(card.querySelector('[data-stat="total-days"]')?.textContent).toContain('0');
    expect(card.querySelector('[data-stat="lowest-weight"]')?.textContent).toContain('—');
    expect(text).toContain('Цель по весу не задана');
    // Никаких фейковых дефолтов вроде 7 ч сна / 80 кг / 5000 шагов.
    expect(text).not.toMatch(/7\.5 ч|80 кг|5000/);
    // Средние за 7 записей — прочерки.
    for (const el of Array.from(card.querySelectorAll('[data-average]'))) {
      expect(el.textContent).toContain('—');
    }
    // Достижения все закрыты.
    const achievements = Array.from(card.querySelectorAll('[data-achievement]'));
    expect(achievements).toHaveLength(4);
    for (const a of achievements) expect(a.getAttribute('data-unlocked')).toBe('false');

    // Кнопка сохранения без данных не пишет пустую строку в he_daily_metrics.
    fireEvent.click(within(card).getByRole('button', { name: /Записать чек-ин/ }));
    expect(localStorage.getItem('he_daily_metrics')).toBeNull();
    expect(toasts.some((t) => t.type === 'error' && /Заполните хотя бы одно поле/.test(t.message))).toBe(true);
  });

  it('коллапс по 44px-кнопке; все тапы ≥44px, инпуты 16px, без нативных select/checkbox', () => {
    const { container } = render(<ProfileDiariesTab />);
    const card = getCard(container);

    expect(card.querySelectorAll('select, input[type="checkbox"], input[type="radio"]')).toHaveLength(0);
    const buttons = Array.from(card.querySelectorAll('button'));
    expect(buttons.length).toBeGreaterThan(0);
    for (const btn of buttons) {
      const minH = parseFloat((btn as HTMLElement).style.minHeight || '0');
      expect(minH, (btn.textContent || btn.getAttribute('aria-label') || '').slice(0, 40)).toBeGreaterThanOrEqual(44);
    }
    const inputs = Array.from(card.querySelectorAll('input'));
    expect(inputs.length).toBeGreaterThanOrEqual(4);
    for (const input of inputs) {
      expect((input as HTMLElement).style.fontSize).toBe('16px');
      expect(parseFloat((input as HTMLElement).style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    }

    const toggle = within(card).getByRole('button', { name: /Чек-ин дня/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(within(card).queryByLabelText('Сон, часов')).toBeNull();
    fireEvent.click(toggle);
    expect(within(card).getByLabelText('Сон, часов')).toBeTruthy();
  });

  it('aria-controls ссылается на существующее тело только пока оно отрисовано', () => {
    const { container } = render(<TodayCheckinCard />);
    const card = getCard(container);
    const toggle = within(card).getByRole('button', { name: /Чек-ин дня/ });

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.getAttribute('aria-controls')).toBe('pf-checkin-body');
    const body = card.querySelector('#pf-checkin-body');
    expect(body).not.toBeNull();
    expect(body?.classList.contains('pf-checkin-body')).toBe(true);

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    // Свёрнутое тело не рендерится — висячей ссылки aria-controls нет.
    expect(toggle.getAttribute('aria-controls')).toBeNull();
    expect(card.querySelector('#pf-checkin-body')).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-controls')).toBe('pf-checkin-body');
    expect(card.querySelector('#pf-checkin-body')).not.toBeNull();
  });

  it('поля ввода помечены pf-input и не глушат фокус inline outline:none; 44px/16px сохранены', () => {
    const { container } = render(<TodayCheckinCard />);
    const card = getCard(container);
    const inputs = Array.from(card.querySelectorAll<HTMLInputElement>('input'));
    expect(inputs).toHaveLength(4);
    for (const input of inputs) {
      expect(input.classList.contains('pf-input'), input.outerHTML.slice(0, 140)).toBe(true);
      expect(input.style.outline, input.outerHTML.slice(0, 140)).not.toBe('none');
      expect(parseFloat(input.style.fontSize) || 0).toBeGreaterThanOrEqual(16);
      expect(parseFloat(input.style.minHeight) || 0).toBeGreaterThanOrEqual(44);
    }
  });
});

describe('TodayCheckinCard — честная копия и поля синхронизации', () => {
  it('копия перечисляет только реально синхронизируемые поля (вес и сон), без пульса; поля пульса нет', () => {
    const { container } = render(<TodayCheckinCard />);
    const card = getCard(container);
    const text = card.textContent || '';

    expect(text).toContain('Вес и сон синхронизируются с дневниками профиля');
    expect(text).toContain('вода, шаги, энергия и стресс сохраняются только в метриках дня');
    expect(text).not.toContain('пульс покоя синхронизируется');
    expect(text).not.toContain('Вес, сон и пульс покоя синхронизируются');
    expect(within(card).queryByLabelText(/пульс/i)).toBeNull();
    // 4 числовых поля (сон/вес/вода/шаги); шкалы энергии и стресса — кнопки, не input.
    expect(card.querySelectorAll('input')).toHaveLength(4);
    // Подсказка истории честно описывает подтягивание из дневников в метрики дня.
    expect(text).toContain('Вес, сон и пульс из дневников подтягиваются в метрики дня');

    fireEvent.click(within(card).getByRole('button', { name: /Синхронизировать с дневниками/ }));
    expect(card.textContent).toContain('Чек-ин сохранится только в метриках дня (без записи в дневники).');
  });

  it('bp=false: чек-ин не пишет пульс в дневник АД, даже если restingHR есть в метрике/дневнике; тост без пульса', () => {
    const today = getTodayMetric().date;
    localStorage.setItem('he_daily_metrics', JSON.stringify([metricFor(today, { restingHR: 55 })]));
    const bpBefore = [{ date: today, systolic: 121, diastolic: 79, pulse: 63 }];
    localStorage.setItem('he_bp_diary', JSON.stringify(bpBefore));

    const { container } = render(<TodayCheckinCard />);
    const card = getCard(container);
    fillQuickForm(card);
    fireEvent.click(within(card).getByRole('button', { name: /Записать чек-ин/ }));

    // Пульс/АД в дневнике не тронуты (bp-флаг карточки всегда false).
    expect(JSON.parse(localStorage.getItem('he_bp_diary') || '[]')).toEqual(bpBefore);
    // Синхронизируются только вес и сон.
    expect(
      JSON.parse(localStorage.getItem('he_weight_log') || '[]').some(
        (e: { date: string; weight: number }) => e.date === today && e.weight === 81.2,
      ),
    ).toBe(true);
    expect(
      JSON.parse(localStorage.getItem('he_sleep_diary') || '[]').some(
        (e: { date: string; hours: number }) => e.date === today && e.hours === 7.5,
      ),
    ).toBe(true);
    const toastText = toasts.map((t) => t.message).join(' ');
    expect(toastText).toMatch(/вес/);
    expect(toastText).toMatch(/сон/);
    expect(toastText).not.toMatch(/пульс/);
    // Вода/шаги/энергия/стресс остаются только в метриках дня.
    const metric = loadMetrics().find((m) => m.date === today);
    expect(metric).toMatchObject({ waterLiters: 2, steps: 8500, subjectiveEnergy: 4, subjectiveStress: 2 });
  });
});

describe('TodayCheckinCard — сохранение чек-ина', () => {
  it('заполненный чек-ин пишет метрики и синхронизирует вес/сон с дневниками, тост и прогресс', async () => {
    const today = getTodayMetric().date;
    const { container } = render(<ProfileDiariesTab />);
    const card = getCard(container);
    fillQuickForm(card);

    fireEvent.click(within(card).getByRole('button', { name: /Записать чек-ин/ }));

    const metrics = loadMetrics();
    expect(metrics).toHaveLength(1);
    expect(metrics[0]).toMatchObject({
      date: today,
      sleepHours: 7.5,
      weightKg: 81.2,
      waterLiters: 2,
      steps: 8500,
      subjectiveEnergy: 4,
      subjectiveStress: 2,
    });
    const wl = JSON.parse(localStorage.getItem('he_weight_log') || '[]');
    expect(wl.find((e: any) => e.date === today)?.weight).toBe(81.2);
    const sl = JSON.parse(localStorage.getItem('he_sleep_diary') || '[]');
    expect(sl.find((e: any) => e.date === today)?.hours).toBe(7.5);

    expect(toasts.some((t) => t.type === 'success' && /Чек-ин сохранён/.test(t.message))).toBe(true);
    expect(toasts.map((t) => t.message).join(' ')).toMatch(/вес/);
    expect(toasts.map((t) => t.message).join(' ')).toMatch(/сон/);

    await waitFor(() => expect(card.textContent).toContain('Заполнено сегодня: 6 из 6'));
    expect(card.textContent).toContain('Сохранено · заполнено 6 из 6');
    expect(card.textContent).toContain('7.5 ч');
    expect(card.textContent).toContain('81.2 кг');
    expect(card.querySelector('[data-stat="streak"]')?.textContent).toContain('1 дн.');
    expect(card.querySelector('[data-stat="total-days"]')?.textContent).toContain('1');
    expect(card.querySelector('[data-average="Сон"]')?.textContent).toContain('7.5');
    expect(card.querySelector('[data-average="Вес"]')?.textContent).toContain('81.2');
    expect(card.querySelector('[data-achievement="first"]')?.getAttribute('data-unlocked')).toBe('true');
    expect(card.querySelector('[data-achievement="streak7"]')?.getAttribute('data-unlocked')).toBe('false');
    // Тренд веса без 3 точек — честный прочерк.
    expect(card.textContent).toContain('Тренд веса (7)');
    expect(card.querySelector('.pf-checkin-goal')?.textContent).toContain('—');
  });

  it('выключенная синхронизация: пишутся только he_daily_metrics, без дневников', () => {
    const today = getTodayMetric().date;
    const { container } = render(<ProfileDiariesTab />);
    const card = getCard(container);
    const syncBtn = within(card).getByRole('button', { name: /Синхронизировать с дневниками/ });
    expect(syncBtn.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(syncBtn);
    expect(syncBtn.getAttribute('aria-pressed')).toBe('false');

    fireEvent.change(within(card).getByLabelText('Сон, часов'), { target: { value: '7' } });
    fireEvent.change(within(card).getByLabelText('Вес, кг'), { target: { value: '80.4' } });
    fireEvent.click(within(card).getByRole('button', { name: /Записать чек-ин/ }));

    const metrics = loadMetrics();
    expect(metrics).toHaveLength(1);
    expect(metrics[0]).toMatchObject({ date: today, sleepHours: 7, weightKg: 80.4 });
    expect(localStorage.getItem('he_weight_log')).toBeNull();
    expect(localStorage.getItem('he_sleep_diary')).toBeNull();
    expect(toasts.some((t) => t.type === 'success' && /Чек-ин сохранён/.test(t.message))).toBe(true);
    expect(toasts.map((t) => t.message).join(' ')).not.toMatch(/дневники/);
  });

  it('quota на he_daily_metrics: ошибка в toastStore, ввод сохранён, успеха нет', () => {
    const { container } = render(<ProfileDiariesTab />);
    const card = getCard(container);
    fireEvent.change(within(card).getByLabelText('Сон, часов'), { target: { value: '7.5' } });
    fireEvent.change(within(card).getByLabelText('Вес, кг'), { target: { value: '81.2' } });
    const orig = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_daily_metrics') throw new Error('QuotaExceededError');
      orig(key, value);
    });
    fireEvent.click(within(card).getByRole('button', { name: /Записать чек-ин/ }));
    spy.mockRestore();

    expect(toasts.some((t) => t.type === 'error' && /Не удалось сохранить чек-ин/.test(t.message))).toBe(true);
    expect(toasts.some((t) => /Чек-ин сохранён/.test(t.message))).toBe(false);
    expect(localStorage.getItem('he_daily_metrics')).toBeNull();
    expect(localStorage.getItem('he_weight_log')).toBeNull();
    expect((within(card).getByLabelText('Сон, часов') as HTMLInputElement).value).toBe('7.5');
    expect((within(card).getByLabelText('Вес, кг') as HTMLInputElement).value).toBe('81.2');
    expect(card.querySelector('.pf-checkin-error')?.textContent).toMatch(/Не удалось сохранить чек-ин/);
  });

  it('правка только воды не перезаписывает более свежий сон из дневника', async () => {
    const today = todayIso();
    localStorage.setItem('he_daily_metrics', JSON.stringify([metricFor(today, { sleepHours: 6, weightKg: 80 })]));
    localStorage.setItem('he_sleep_diary', JSON.stringify([{ date: today, hours: 6, quality: 3 }]));
    const { container } = render(<ProfileDiariesTab />);
    const card = getCard(container);
    expect((within(card).getByLabelText('Сон, часов') as HTMLInputElement).value).toBe('6');

    // Правим только воду.
    fireEvent.change(within(card).getByLabelText('Вода, мл'), { target: { value: '1500' } });

    // Внешнее изменение сна в дневнике (другая вкладка/модалка).
    localStorage.setItem('he_sleep_diary', JSON.stringify([{ date: today, hours: 9, quality: 5 }]));
    act(() => {
      window.dispatchEvent(new Event('storage'));
    });

    // Не тронутое поле подтянулось, а черновик воды сохранился.
    await waitFor(() => expect((within(card).getByLabelText('Сон, часов') as HTMLInputElement).value).toBe('9'));
    expect((within(card).getByLabelText('Вода, мл') as HTMLInputElement).value).toBe('1500');

    fireEvent.click(within(card).getByRole('button', { name: /Записать чек-ин/ }));

    const sleepDiary = JSON.parse(localStorage.getItem('he_sleep_diary') || '[]');
    expect(sleepDiary.find((e: any) => e.date === today)).toMatchObject({ hours: 9, quality: 5 });
    const metric = loadMetrics().find((m) => m.date === today);
    expect(metric?.waterLiters).toBe(1.5);
    expect(metric?.sleepHours).toBe(9);
    expect(toasts.some((t) => t.type === 'success' && /Чек-ин сохранён/.test(t.message))).toBe(true);
    // Сон пользователь не менял — в синхронизацию он не попадает.
    expect(toasts.map((t) => t.message).join(' ')).not.toMatch(/дневники записано: .*сон/);
  });

  it('quota на дневнике сна: откат метрик и веса, ошибка честная, ввод сохранён', () => {
    const { container } = render(<ProfileDiariesTab />);
    const card = getCard(container);
    fireEvent.change(within(card).getByLabelText('Сон, часов'), { target: { value: '7.5' } });
    fireEvent.change(within(card).getByLabelText('Вес, кг'), { target: { value: '81.2' } });
    const orig = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_sleep_diary') throw new Error('QuotaExceededError');
      orig(key, value);
    });
    fireEvent.click(within(card).getByRole('button', { name: /Записать чек-ин/ }));
    spy.mockRestore();

    expect(toasts.some((t) => t.type === 'error' && /дневники/.test(t.message))).toBe(true);
    expect(toasts.some((t) => /Чек-ин сохранён/.test(t.message))).toBe(false);
    expect(localStorage.getItem('he_daily_metrics')).toBeNull();
    expect(localStorage.getItem('he_weight_log')).toBeNull();
    expect((within(card).getByLabelText('Сон, часов') as HTMLInputElement).value).toBe('7.5');
  });
});

describe('TodayCheckinCard — серия, статистика, цель и достижения', () => {
  it('7 дней подряд, прогресс к цели ≥50% и достижения из реальных данных', () => {
    const today = todayIso();
    const weights = [82, 81, 80, 79.5, 79, 78.5, 78];
    const metrics = weights.map((weightKg, i) =>
      metricFor(shiftIsoDate(today, i - 6), {
        weightKg,
        sleepHours: 7.5,
        subjectiveEnergy: 4,
        subjectiveStress: 2,
      }),
    );
    localStorage.setItem('he_daily_metrics', JSON.stringify(metrics));
    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 75, sleepHours: 0, systolicTarget: 0 }));

    const { container } = render(<ProfileDiariesTab />);
    const card = getCard(container);

    expect(card.querySelector('[data-stat="streak"]')?.textContent).toContain('7 дн.');
    expect(card.querySelector('[data-stat="best-streak"]')?.textContent).toContain('7 дн.');
    expect(card.querySelector('[data-stat="total-days"]')?.textContent).toContain('7');
    expect(card.querySelector('[data-stat="best-sleep"]')?.textContent).toContain('7.5 ч');
    expect(card.querySelector('[data-stat="lowest-weight"]')?.textContent).toContain('78 кг');

    expect(card.querySelector('[data-achievement="first"]')?.getAttribute('data-unlocked')).toBe('true');
    expect(card.querySelector('[data-achievement="streak7"]')?.getAttribute('data-unlocked')).toBe('true');
    expect(card.querySelector('[data-achievement="streak30"]')?.getAttribute('data-unlocked')).toBe('false');
    expect(card.querySelector('[data-achievement="goalHalf"]')?.getAttribute('data-unlocked')).toBe('true');

    const goalText = card.querySelector('.pf-checkin-goal')?.textContent || '';
    expect(goalText).toContain('Цель: 75 кг · сейчас 78 кг');
    // (82 − 78) / (82 − 75) = 57%
    expect(goalText).toContain('57%');
    expect(goalText).toMatch(/кг\/нед/);
    expect(goalText).toMatch(/нед до цели по тренду/);
  });

  it('цель веса: he_diary_goals.weightKg приоритетнее пропа goals, без него работает проп', () => {
    const today = todayIso();
    const metrics = [
      metricFor(shiftIsoDate(today, -20), { weightKg: 80 }),
      metricFor(shiftIsoDate(today, -10), { weightKg: 79 }),
      metricFor(today, { weightKg: 78 }),
    ];
    localStorage.setItem('he_daily_metrics', JSON.stringify(metrics));

    const first = render(<TodayCheckinCard goals={{ weightKg: 90 }} />);
    expect(getCard(first.container).querySelector('.pf-checkin-goal')?.textContent).toContain('Цель: 90 кг');
    first.unmount();

    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 75, sleepHours: 0, systolicTarget: 0 }));
    const second = render(<TodayCheckinCard goals={{ weightKg: 90 }} />);
    const goalText = getCard(second.container).querySelector('.pf-checkin-goal')?.textContent || '';
    expect(goalText).toContain('Цель: 75 кг · сейчас 78 кг');
    expect(goalText).not.toContain('90');
  });

  it('внешнее изменение he_diary_goals после монтирования обновляет цель и ETA', async () => {
    const today = todayIso();
    localStorage.setItem(
      'he_daily_metrics',
      JSON.stringify([
        metricFor(shiftIsoDate(today, -20), { weightKg: 80 }),
        metricFor(shiftIsoDate(today, -10), { weightKg: 79 }),
        metricFor(today, { weightKg: 78 }),
      ]),
    );
    const { container } = render(<ProfileDiariesTab />);
    const card = getCard(container);
    expect(card.textContent).toContain('Цель по весу не задана');

    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 75, sleepHours: 0, systolicTarget: 0 }));
    act(() => {
      window.dispatchEvent(new Event('storage'));
    });

    await waitFor(() => {
      const goalText = card.querySelector('.pf-checkin-goal')?.textContent || '';
      expect(goalText).toContain('Цель: 75 кг · сейчас 78 кг');
      expect(goalText).toContain('≈ 4 нед до цели по тренду');
    });
  });

  it('явный startWeight из he_diary_goals задаёт базу прогресса вместо первого веса', () => {
    const today = todayIso();
    const weights = [82, 81, 80, 79.5, 79, 78.5, 78];
    localStorage.setItem(
      'he_daily_metrics',
      JSON.stringify(
        weights.map((weightKg, i) => metricFor(shiftIsoDate(today, i - 6), { weightKg, sleepHours: 7.5 })),
      ),
    );
    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 75, startWeight: 90 }));

    const { container } = render(<TodayCheckinCard />);
    const card = getCard(container);
    const goalText = card.querySelector('.pf-checkin-goal')?.textContent || '';
    expect(goalText).toContain('Цель: 75 кг · сейчас 78 кг');
    // (90 − 78) / (90 − 75) = 80%, а не (82 − 78) / (82 − 75) = 57% по первому весу.
    expect(goalText).toContain('80%');
    expect(goalText).not.toContain('57%');
    expect(card.querySelector('[data-achievement="goalHalf"]')?.getAttribute('data-unlocked')).toBe('true');
  });

  it('createdAt цели берёт первый вес на/после даты цели; смена цели не меняет базу и пересчитывает %/ETA', async () => {
    const today = todayIso();
    const d40 = shiftIsoDate(today, -40);
    const d20 = shiftIsoDate(today, -20);
    localStorage.setItem(
      'he_daily_metrics',
      JSON.stringify([
        metricFor(d40, { weightKg: 90 }),
        metricFor(d20, { weightKg: 85 }),
        metricFor(today, { weightKg: 80 }),
      ]),
    );
    const goalCreatedAt = shiftIsoDate(today, -25); // между d40 и d20 → база 85
    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 75, createdAt: goalCreatedAt }));

    const { container } = render(<TodayCheckinCard />);
    const card = getCard(container);
    let goalText = card.querySelector('.pf-checkin-goal')?.textContent || '';
    expect(goalText).toContain('Цель: 75 кг · сейчас 80 кг');
    // (85 − 80) / (85 − 75) = 50%; старая база 90 дала бы 67%.
    expect(goalText).toContain('50%');
    expect(goalText).not.toContain('67%');
    // 5 кг / 1.75 кг/нед = 2.86 → 3 нед.
    expect(goalText).toContain('≈ 3 нед до цели по тренду');

    // Меняем цель 75 → 72, дата установки цели не меняется: база остаётся 85.
    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 72, createdAt: goalCreatedAt }));
    act(() => {
      window.dispatchEvent(new Event('storage'));
    });
    await waitFor(() => {
      goalText = card.querySelector('.pf-checkin-goal')?.textContent || '';
      expect(goalText).toContain('Цель: 72 кг · сейчас 80 кг');
      // (85 − 80) / (85 − 72) = 38%; старая база 90 дала бы 56%.
      expect(goalText).toContain('38%');
      expect(goalText).not.toContain('56%');
      // 8 кг / 1.75 кг/нед = 4.57 → 5 нед.
      expect(goalText).toContain('≈ 5 нед до цели по тренду');
    });
  });

  it('startWeight из he_profile_v2 goals используется, если дневник цели его не содержит', () => {
    const today = todayIso();
    localStorage.setItem(
      'he_daily_metrics',
      JSON.stringify([
        metricFor(shiftIsoDate(today, -20), { weightKg: 82 }),
        metricFor(shiftIsoDate(today, -10), { weightKg: 80 }),
        metricFor(today, { weightKg: 78 }),
      ]),
    );
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({ settings: { goals: { targetWeight: 74, startWeight: 88 } } }),
    );

    const { container } = render(<TodayCheckinCard />);
    const goalText = getCard(container).querySelector('.pf-checkin-goal')?.textContent || '';
    expect(goalText).toContain('Цель: 74 кг · сейчас 78 кг');
    // (88 − 78) / (88 − 74) = 71%, а не (82 − 78) / (82 − 74) = 50% по первому весу.
    expect(goalText).toContain('71%');
  });

  it('нулевая разница базы и цели: без NaN/Infinity, достигнутая цель помечается', () => {
    const today = todayIso();
    localStorage.setItem(
      'he_daily_metrics',
      JSON.stringify([
        metricFor(shiftIsoDate(today, -2), { weightKg: 82 }),
        metricFor(shiftIsoDate(today, -1), { weightKg: 81 }),
        metricFor(today, { weightKg: 80 }),
      ]),
    );
    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 80, startWeight: 80 }));
    const first = render(<TodayCheckinCard />);
    const firstText = getCard(first.container).querySelector('.pf-checkin-goal')?.textContent || '';
    expect(firstText).toContain('Цель достигнута');
    expect(firstText).not.toMatch(/NaN|Infinity|undefined/);
    first.unmount();

    // База = цель = 80, но текущий вес 85: процент не выдумывается (null), деления на 0 нет.
    localStorage.setItem(
      'he_daily_metrics',
      JSON.stringify([
        metricFor(shiftIsoDate(today, -2), { weightKg: 85 }),
        metricFor(shiftIsoDate(today, -1), { weightKg: 85 }),
        metricFor(today, { weightKg: 85 }),
      ]),
    );
    const second = render(<TodayCheckinCard />);
    const secondGoal = getCard(second.container).querySelector('.pf-checkin-goal') as HTMLElement;
    expect(secondGoal.textContent).not.toMatch(/NaN|Infinity|undefined|%/);
    expect(secondGoal.textContent).not.toContain('Цель достигнута');
    expect(secondGoal.textContent).not.toContain('нед до цели');
  });

  it('реактивно обновляется по storage-событию', async () => {
    const today = todayIso();
    const { container } = render(<ProfileDiariesTab />);
    const card = getCard(container);
    expect(card.textContent).toContain('Заполнено сегодня: 0 из 6');

    localStorage.setItem(
      'he_daily_metrics',
      JSON.stringify([
        metricFor(today, {
          sleepHours: 8,
          weightKg: 79,
          waterLiters: 1.5,
          steps: 6000,
          subjectiveEnergy: 3,
          subjectiveStress: 2,
        }),
      ]),
    );
    act(() => {
      window.dispatchEvent(new Event('storage'));
    });

    await waitFor(() => expect(card.textContent).toContain('Заполнено сегодня: 6 из 6'));
    expect(card.textContent).toContain('Сохранено · заполнено 6 из 6');
    expect((within(card).getByLabelText('Сон, часов') as HTMLInputElement).value).toBe('8');
    expect(card.querySelector('[data-stat="streak"]')?.textContent).toContain('1 дн.');
  });

  it('реактивно обновляется после quick-add сна и undo', async () => {
    const { container } = render(<ProfileDiariesTab />);
    const card = getCard(container);

    fireEvent.click(screen.getByRole('button', { name: 'Быстро добавить' }));
    const menu = screen.getByRole('group', { name: 'Быстрое добавление записи' });
    fireEvent.click(within(menu).getByRole('button', { name: 'Сон' }));
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));

    await waitFor(() => expect(JSON.parse(localStorage.getItem('he_sleep_diary') || '[]')).toHaveLength(1));
    await waitFor(() => expect((within(card).getByLabelText('Сон, часов') as HTMLInputElement).value).toBe('7.5'));
    expect(card.textContent).toContain('Из дневников · заполнено 1 из 6');

    const undoBtn = await screen.findByRole('button', { name: /Отменить/ });
    fireEvent.click(undoBtn);

    await waitFor(() => expect(JSON.parse(localStorage.getItem('he_sleep_diary') || '[]')).toHaveLength(0));
    await waitFor(() => expect((within(card).getByLabelText('Сон, часов') as HTMLInputElement).value).toBe(''));
    expect(card.textContent).toContain('Пока нет данных за сегодня');
  });
});

describe('TodayCheckinCard — ETA только по тренду к цели', () => {
  it('тренд уходит от цели — ETA скрыта (оба направления), тренд к цели — ETA показана', () => {
    const today = todayIso();

    // Цель ниже текущего, а вес растёт → тренд уходит от цели.
    localStorage.setItem(
      'he_daily_metrics',
      JSON.stringify([
        metricFor(shiftIsoDate(today, -20), { weightKg: 78 }),
        metricFor(shiftIsoDate(today, -10), { weightKg: 79 }),
        metricFor(today, { weightKg: 80 }),
      ]),
    );
    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 75 }));
    const rising = render(<TodayCheckinCard />);
    const risingGoal = getCard(rising.container).querySelector('.pf-checkin-goal')?.textContent || '';
    expect(risingGoal).toContain('Цель: 75 кг · сейчас 80 кг');
    expect(risingGoal).not.toMatch(/нед до цели по тренду/);
    expect(risingGoal).not.toContain('≈');
    rising.unmount();

    // Цель выше текущего, а вес падает → тоже уходит от цели.
    localStorage.setItem(
      'he_daily_metrics',
      JSON.stringify([
        metricFor(shiftIsoDate(today, -20), { weightKg: 80 }),
        metricFor(shiftIsoDate(today, -10), { weightKg: 79 }),
        metricFor(today, { weightKg: 78 }),
      ]),
    );
    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 85 }));
    const fallingAway = render(<TodayCheckinCard />);
    const fallingAwayGoal = getCard(fallingAway.container).querySelector('.pf-checkin-goal')?.textContent || '';
    expect(fallingAwayGoal).toContain('Цель: 85 кг · сейчас 78 кг');
    expect(fallingAwayGoal).not.toMatch(/нед до цели по тренду/);
    expect(fallingAwayGoal).not.toContain('≈');
    fallingAway.unmount();

    // Цель ниже текущего, вес снижается → тренд к цели, ETA есть.
    localStorage.setItem(
      'he_daily_metrics',
      JSON.stringify([
        metricFor(shiftIsoDate(today, -20), { weightKg: 82 }),
        metricFor(shiftIsoDate(today, -10), { weightKg: 80 }),
        metricFor(today, { weightKg: 78 }),
      ]),
    );
    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 75 }));
    const falling = render(<TodayCheckinCard />);
    const fallingGoal = getCard(falling.container).querySelector('.pf-checkin-goal')?.textContent || '';
    expect(fallingGoal).toContain('Цель: 75 кг · сейчас 78 кг');
    expect(fallingGoal).toMatch(/≈ \d+ нед до цели по тренду/);

    // Движок ETA сам не выдаёт срок при тренде от цели.
    expect(weeksToGoal(80, { targetWeight: 75 }, 0.5)).toBe(0);
    expect(weeksToGoal(78, { targetWeight: 85 }, -0.5)).toBe(0);
    expect(weeksToGoal(78, { targetWeight: 75 }, -0.5)).toBe(6);
  });
});

describe('TodayCheckinCard и ProfileDiariesTab — accent-ink через токен', () => {
  it('primary-кнопки используют var(--accent-contrast, #04120c), сырых литералов нет', () => {
    const root = path.join(process.cwd(), 'src', 'ui', 'screens', 'ProfileScreen_v2');
    for (const rel of ['TodayCheckinCard.tsx', 'ProfileDiariesTab.tsx']) {
      const src = fs.readFileSync(path.join(root, rel), 'utf8');
      const stripped = src.replace(/var\(--accent-contrast,\s*#[0-9a-fA-F]{6}\)/g, '');
      expect(stripped, rel).not.toMatch(/#04120c/i);
      expect(src, rel).toContain("color: 'var(--accent-contrast, #04120c)'");
    }
  });
});
