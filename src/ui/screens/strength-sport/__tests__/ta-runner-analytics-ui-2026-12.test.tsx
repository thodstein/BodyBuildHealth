/**
 * ta-runner-analytics-ui-2026-12.test.tsx — UI раннера (волна 5):
 *  - секция [data-runner-analytics]: make/miss по упражнениям и %-зонам плана,
 *    объём 7 д + Δ, эвристические advisory и note; пустое состояние до первых сетов;
 *  - кнопка «↶ Отменить последний сет» ([data-runner-undo]): undo последнего сета в
 *    localStorage, пересчёт сводки/аналитики, честный save-error при квоте.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrengthSessionRunner } from '../StrengthSessionRunner';
import {
  SESSION_LOG_KEY,
  type SSessionSetLog,
} from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

function planFixture(): StrengthSportPlan {
  return {
    id: 'ui-plan-analytics',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 1,
    patternId: 'test-pattern',
    workMax: {},
    rationale: [],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 1,
      daysPerWeek: 2,
      workMax: {},
      sex: 'male',
    },
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        sessions: [
          {
            day: 1,
            week: 1,
            sessionTag: 'snatch_day',
            character: 'тяж',
            exercises: [
              {
                id: 'snatch',
                name: 'Рывок',
                group: 'olympic',
                pattern: 'snatch',
                role: 'primary',
                character: 'тяж',
                sets: 3,
                reps: '3',
                rir: 2,
                weight: 80,
                restSeconds: 90,
                workSets: [
                  { reps: 3, rir: 2, weight: 80, restSeconds: 90, pct: 80 },
                  { reps: 3, rir: 2, weight: 85, restSeconds: 120, pct: 85 },
                  { reps: 2, rir: 2, weight: 95, restSeconds: 150, pct: 95 },
                ],
              },
              {
                id: 'back_squat',
                name: 'Присед',
                group: 'legs',
                pattern: 'squat',
                role: 'accessory',
                character: 'тяж',
                sets: 1,
                reps: '5',
                rir: 2,
                weight: 120,
                workSets: [{ reps: 5, rir: 2, weight: 120, restSeconds: 180, pct: 70 }],
              },
            ],
          },
        ],
      },
    ],
  };
}

function storedLog(): SSessionSetLog[] {
  try {
    return JSON.parse(localStorage.getItem(SESSION_LOG_KEY) || '[]') as SSessionSetLog[];
  } catch {
    return [];
  }
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('StrengthSessionRunner: аналитика make/miss и объёма', () => {
  it('до первых сетов показывает пустое состояние и disabled undo', () => {
    const { container } = render(<StrengthSessionRunner plan={planFixture()} />);
    expect(container.querySelector('[data-runner-analytics-empty]')!.textContent).toContain(
      'Аналитика появится после первых сетов',
    );
    const undo = container.querySelector('[data-runner-undo]') as HTMLButtonElement;
    expect(undo).toBeTruthy();
    expect(undo.disabled).toBe(true);
    expect(parseFloat(undo.style.minHeight)).toBeGreaterThanOrEqual(44);
  });

  it('после «Сделано» + «Промах» показывает make%, упражнения, %-зоны и объём', () => {
    const { container } = render(<StrengthSessionRunner plan={planFixture()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Сделано: Рывок сет 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Промах: Рывок сет 3' }));

    const analytics = container.querySelector('[data-runner-analytics]') as HTMLElement;
    expect(analytics).toBeTruthy();
    expect(container.querySelector('[data-runner-analytics-empty]')).toBeNull();

    // Общий make: 1 из 2 = 50%
    const total = container.querySelector('[data-runner-analytics-total]')!.textContent || '';
    expect(total).toContain('1/2');
    expect(total).toContain('50%');

    // По упражнениям: Рывок 1/2 · 50%
    const snatch = container.querySelector('[data-runner-analytics-ex="snatch"]')!.textContent || '';
    expect(snatch).toContain('Рывок');
    expect(snatch).toContain('1/2');
    expect(snatch).toContain('50%');

    // %-зоны из плана: 80% → 80-90 (made), 95% → >=90 (miss)
    const band8090 = container.querySelector('[data-runner-analytics-band="80-90"]')!.textContent || '';
    expect(band8090).toContain('80-90');
    expect(band8090).toContain('1/1');
    expect(band8090).toContain('100%');
    const band90 = container.querySelector('[data-runner-analytics-band=">=90"]')!.textContent || '';
    expect(band90).toContain('>=90');
    expect(band90).toContain('0/1');
    expect(band90).toContain('0%');

    // Объём 7 д: 80×3 + 95×1 = 335 кг, прошлой недели нет → Δ не выдумывается
    const volume = container.querySelector('[data-runner-analytics-volume]')!.textContent || '';
    expect(volume).toContain('335 кг');
    expect(volume).not.toContain('%');

    // note про эвристики и локальный дневник
    expect(analytics.textContent || '').toContain('РКИ в ТА нет');
    expect(analytics.textContent || '').toContain('локального дневника');

    // Сводка сессии тоже обновилась
    expect(container.querySelector('[data-ss="session-summary"]')!.textContent || '').toContain('1/2');
  });
});

describe('StrengthSessionRunner: отмена последнего сета', () => {
  it('удаляет последний сет из localStorage, пересчитывает сводку/аналитику, зовёт onLogChange', () => {
    const onLogChange = vi.fn();
    const { container } = render(<StrengthSessionRunner plan={planFixture()} onLogChange={onLogChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Сделано: Рывок сет 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Промах: Рывок сет 3' }));
    expect(storedLog()).toHaveLength(2);
    expect(onLogChange).toHaveBeenCalledTimes(2);

    const undo = container.querySelector('[data-runner-undo]') as HTMLButtonElement;
    expect(undo.disabled).toBe(false);
    expect(undo.textContent || '').toContain('Отменить последний сет');
    expect(parseFloat(undo.style.minHeight)).toBeGreaterThanOrEqual(44);

    fireEvent.click(undo);

    const stored = storedLog();
    expect(stored).toHaveLength(1);
    expect(stored[0].setIndex).toBe(0);
    expect(stored[0].made).toBe(true);
    expect(onLogChange).toHaveBeenCalledTimes(3);

    expect(container.querySelector('[data-runner-undo-msg]')!.textContent || '').toContain('Сет отменён: Рывок');
    // Сводка/аналитика пересчитаны: 1 из 1 = 100%, бэнда >=90 больше нет
    expect(container.querySelector('[data-ss="session-summary"]')!.textContent || '').toContain('1/1');
    const total = container.querySelector('[data-runner-analytics-total]')!.textContent || '';
    expect(total).toContain('1/1');
    expect(total).toContain('100%');
    expect(container.querySelector('[data-runner-analytics-band=">=90"]')).toBeNull();
    const band8090 = container.querySelector('[data-runner-analytics-band="80-90"]')!.textContent || '';
    expect(band8090).toContain('1/1');
  });

  it('отказ сохранения сета: не выдаётся за сохранённый, следующий успешный сет сохраняет оба', () => {
    const onLogChange = vi.fn();
    const { container } = render(<StrengthSessionRunner plan={planFixture()} onLogChange={onLogChange} />);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Сделано: Рывок сет 1' }));
      const err = container.querySelector('[data-runner-save-error]');
      expect(err).toBeTruthy();
      expect(err!.textContent || '').toContain('Не сохранено локально');
      expect(onLogChange).not.toHaveBeenCalled();
      // Сет не отражён как сохранённый: storage пуст, сводка не изменилась,
      // таймер отдыха остался на первом сете (90 с).
      expect(storedLog()).toHaveLength(0);
      expect(container.querySelector('[data-ss="session-summary"]')!.textContent || '').toContain('0/0');
      expect((container.querySelector('[data-rest-timer]') as HTMLElement).textContent).toBe('01:30');
    } finally {
      spy.mockRestore();
    }

    fireEvent.click(screen.getByRole('button', { name: 'Сделано: Рывок сет 2' }));
    expect(container.querySelector('[data-runner-save-error]')).toBeNull();
    expect(onLogChange).toHaveBeenCalledTimes(1);
    const stored = storedLog();
    expect(stored).toHaveLength(2);
    expect(stored.map((e) => e.setIndex).sort()).toEqual([0, 1]);
    expect(container.querySelector('[data-ss="session-summary"]')!.textContent || '').toContain('2/2');
    // Второй сет применил свой таймер отдыха (120 с у Рывка сет 2).
    expect((container.querySelector('[data-rest-timer]') as HTMLElement).textContent).toBe('02:00');
  });

  it('ошибка localStorage.setItem при отмене → отдельный runner-undo-error (не «сет в памяти»), onLogChange не зовётся', () => {
    const onLogChange = vi.fn();
    const { container } = render(<StrengthSessionRunner plan={planFixture()} onLogChange={onLogChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Сделано: Рывок сет 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Промах: Рывок сет 3' }));
    expect(onLogChange).toHaveBeenCalledTimes(2);

    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      fireEvent.click(container.querySelector('[data-runner-undo]') as HTMLButtonElement);
      // Отказ отмены — отдельное состояние: баннер «сет в памяти: повторите…» не показываем.
      expect(container.querySelector('[data-runner-save-error]')).toBeNull();
      const undoErr = container.querySelector('[data-ss="runner-undo-error"]') as HTMLElement | null;
      expect(undoErr).toBeTruthy();
      expect(undoErr!.textContent || '').toBe('⚠ Не удалось отменить сет: журнал не перезаписан (квота)');
      expect(undoErr!.textContent || '').not.toContain('сет в памяти');
      expect(onLogChange).toHaveBeenCalledTimes(2);
      // Запись в localStorage не удалась — там по-прежнему 2 сета
      expect(storedLog()).toHaveLength(2);
      // UI тоже не применяет удаление: сводка 1/2 (сделано/всего), сообщения об отмене нет
      expect(container.querySelector('[data-ss="session-summary"]')!.textContent || '').toContain('1/2');
      expect(container.querySelector('[data-runner-undo-msg]')).toBeNull();
      expect((container.querySelector('[data-runner-undo]') as HTMLButtonElement).disabled).toBe(false);

      // Новое успешное действие очищает отдельную ошибку отмены.
      spy.mockRestore();
      fireEvent.click(screen.getByRole('button', { name: 'Сделано: Рывок сет 2' }));
      expect(container.querySelector('[data-ss="runner-undo-error"]')).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });
});
