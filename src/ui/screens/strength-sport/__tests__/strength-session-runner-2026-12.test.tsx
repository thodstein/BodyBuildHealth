/**
 * strength-session-runner-2026-12.test.tsx — UI тренажёра тренировки ТА/стронга (P1-1):
 * рендер сессии/упражнений/сетов, «✓ Сделано»/«✗ Промах» → localStorage и сводка,
 * авто-блины, warm-up, таймер отдыха, PR, отчёт цикла и персистентность.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrengthSessionRunner } from '../StrengthSessionRunner';
import {
  SESSION_LOG_KEY,
  makeSetLog,
  type SSessionSetLog,
} from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

function planFixture(): StrengthSportPlan {
  return {
    id: 'ui-plan-1',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    patternId: 'test-pattern',
    workMax: {},
    rationale: [],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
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
                  { reps: 3, rir: 2, weight: 80, restSeconds: 90 },
                  { reps: 3, rir: 2, weight: 85, restSeconds: 120 },
                  { reps: 2, rir: 2, weight: 90, restSeconds: 150 },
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
                workSets: [{ reps: 5, rir: 2, weight: 120, restSeconds: 180 }],
              },
            ],
          },
          {
            day: 2,
            week: 1,
            sessionTag: 'clean_day',
            character: 'тяж',
            exercises: [
              {
                id: 'clean',
                name: 'Толчок',
                group: 'olympic',
                pattern: 'clean',
                role: 'primary',
                character: 'тяж',
                sets: 1,
                reps: '2',
                rir: 2,
                weight: 100,
                workSets: [{ reps: 2, rir: 2, weight: 100 }],
              },
            ],
          },
        ],
      },
      {
        week: 2,
        phase: 'intensification',
        sessions: [
          {
            day: 1,
            week: 2,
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
                sets: 1,
                reps: '2',
                rir: 1,
                weight: 92.5,
                workSets: [{ reps: 2, rir: 1, weight: 92.5 }],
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
  vi.useRealTimers();
  localStorage.clear();
});

describe('StrengthSessionRunner: базовый рендер', () => {
  it('показывает заголовок выбранной сессии, упражнения, поля и кнопки, блины, разминку и таймер', () => {
    const { container } = render(<StrengthSessionRunner plan={planFixture()} />);
    const root = container.querySelector('[data-ss="session-runner"]') as HTMLElement;
    expect(root).toBeTruthy();
    expect(root.getAttribute('data-session-tag')).toBe('snatch_day');

    const title = container.querySelector('[data-ss="session-title"]') as HTMLElement;
    expect(title.textContent).toContain('Рывок');
    expect(title.textContent).toContain('день 1');
    expect(title.textContent).toContain('Нед. 1');

    expect(screen.getByText('Присед')).toBeTruthy();
    expect(container.querySelectorAll('[data-ss="set-row"]').length).toBe(4);
    expect(screen.getByRole('button', { name: 'Сделано: Рывок сет 1' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Промах: Рывок сет 1' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Сделано: Рывок сет 3' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Сделано: Присед сет 1' })).toBeTruthy();

    const weightInput = screen.getByLabelText('Вес: Рывок сет 1') as HTMLInputElement;
    expect(weightInput.type).toBe('number');
    expect(weightInput.value).toBe('80');
    const repsInput = screen.getByLabelText('Повторы: Рывок сет 1') as HTMLInputElement;
    expect(repsInput.type).toBe('number');
    expect(repsInput.value).toBe('3');
    expect(screen.getByLabelText('RPE: Рывок сет 1')).toBeTruthy();

    // Авто-блины: 80 кг, мужской гриф 20 + замки 5 → на сторону 27.5 = 25+2.5
    const platesText = container.querySelector('[data-ss="plates"]')!.textContent || '';
    expect(platesText).toContain('блины на сторону');
    expect(platesText).toContain('гриф 20 кг');
    expect(platesText).toContain('25+2.5');

    // Warm-up генератор для первого упражнения (Рывок 80 кг)
    const warmupText = container.querySelector('[data-ss="warmup"]')!.textContent || '';
    expect(warmupText).toContain('32×5');
    expect(warmupText).toContain('48×3');
    expect(warmupText).toContain('64×2');

    // Таймер отдыха: первый сет Рывка — 90 с
    const timer = container.querySelector('[data-rest-timer]') as HTMLElement;
    expect(timer).toBeTruthy();
    expect(timer.textContent).toBe('01:30');
    expect(timer.getAttribute('data-running')).toBe('false');
    expect(screen.getByRole('button', { name: 'Старт' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Пауза' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Сброс' })).toBeTruthy();

    // Подсказка «следующий вес» и оговорка e1RM
    const nextWeight = container.querySelector('[data-ss="next-weight"]')!.textContent || '';
    expect(nextWeight).toContain('80');
    const summaryText = container.querySelector('[data-ss="session-summary"]')!.textContent || '';
    expect(summaryText).toContain('0/0');
    expect(summaryText).toContain('план 4 сетов');
    expect(summaryText).toContain('e1RM — оценка (формула Эпли), ориентир, не результат');
  });
});

describe('StrengthSessionRunner: ✓ Сделано', () => {
  it('пишет made:true в localStorage, обновляет сводку/объём/e1RM, показывает PR и следующий вес', () => {
    // История прошлой сессии (более ранний ts), чтобы текущий сет стал PR.
    const hist = makeSetLog({
      planId: 'ui-plan-1',
      week: 1,
      day: 2,
      sessionTag: 'clean_day',
      exerciseId: 'snatch',
      exerciseName: 'Рывок',
      setIndex: 0,
      targetWeightKg: 60,
      targetReps: 3,
      actualWeightKg: 60,
      actualReps: 3,
      date: '2026-12-01',
      now: Date.now() - 120000,
    });
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([hist]));

    const onLogChange = vi.fn();
    const { container } = render(<StrengthSessionRunner plan={planFixture()} onLogChange={onLogChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Сделано: Рывок сет 1' }));

    const stored = storedLog();
    const made = stored.find((e) => e.planId === 'ui-plan-1' && e.day === 1 && e.setIndex === 0);
    expect(made).toBeTruthy();
    expect(made!.made).toBe(true);
    expect(made!.exerciseId).toBe('snatch');
    expect(made!.targetWeightKg).toBe(80);
    expect(made!.actualWeightKg).toBe(80);
    expect(made!.actualReps).toBe(3);
    expect(made!.missedReps).toBe(0);
    expect(made!.week).toBe(1);
    expect(onLogChange).toHaveBeenCalledTimes(1);
    expect(onLogChange).toHaveBeenCalledWith('recorded');

    // Статус сета
    const status = container.querySelector('[data-ss="set-status"][data-status="made"]') as HTMLElement;
    expect(status).toBeTruthy();
    expect(status.textContent).toContain('сделано 80×3');

    // Сводка: сделано 1 из 1, объём 80×3=240 кг, выполнение 1/4=25%, e1RM 88 кг
    const summaryText = container.querySelector('[data-ss="session-summary"]')!.textContent || '';
    expect(summaryText).toContain('1/1');
    expect(summaryText).toContain('240 кг');
    expect(summaryText).toContain('25%');
    expect(summaryText).toContain('Рывок: e1RM');
    expect(summaryText).toContain('88');
    expect(summaryText).toContain('PR');

    // PR: текущий e1RM 88 > прошлого 66 (60×3 по Эпли)
    expect(container.querySelector('[data-ss="pr-badge"]')).toBeTruthy();
    expect(container.querySelector('[data-ss="summary-prs"]')!.textContent).toContain('Рывок');

    // Следующий сет: made → плановый вес 85 (у Рывка в плане 80 → 85 → 90)
    const nextWeight = container.querySelector('[data-ss="next-weight"]')!.textContent || '';
    expect(nextWeight).toContain('85');
  });

  it('введённый вес уходит в запись, а не только плановый', () => {
    const { container } = render(<StrengthSessionRunner plan={planFixture()} />);
    fireEvent.change(screen.getByLabelText('Вес: Рывок сет 1'), { target: { value: '82.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сделано: Рывок сет 1' }));
    const made = storedLog()[0];
    expect(made.actualWeightKg).toBe(82.5);
    expect(made.made).toBe(true);
    const summaryText = container.querySelector('[data-ss="session-summary"]')!.textContent || '';
    expect(summaryText).toContain('247.5 кг'); // 82.5 × 3
  });
});

describe('StrengthSessionRunner: ✗ Промах', () => {
  it('введённые повторы меньше цели → made:false, missedReps>0, статус «промах», повтор веса', () => {
    const { container } = render(<StrengthSessionRunner plan={planFixture()} />);
    fireEvent.change(screen.getByLabelText('Вес: Рывок сет 1'), { target: { value: '77.5' } });
    fireEvent.change(screen.getByLabelText('Повторы: Рывок сет 1'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Промах: Рывок сет 1' }));

    const stored = storedLog();
    expect(stored).toHaveLength(1);
    expect(stored[0].made).toBe(false);
    expect(stored[0].actualReps).toBe(1);
    expect(stored[0].targetReps).toBe(3);
    expect(stored[0].missedReps).toBe(2);
    expect(stored[0].actualWeightKg).toBe(77.5);

    const status = container.querySelector('[data-ss="set-status"]') as HTMLElement;
    expect(status.getAttribute('data-status')).toBe('miss');
    expect(status.textContent).toContain('промах');
    expect(status.textContent).toContain('−2 повт.');

    // miss → «следующий вес» = фактический вес предыдущего сета (без автоповышения)
    const nextWeight = container.querySelector('[data-ss="next-weight"]')!.textContent || '';
    expect(nextWeight).toContain('77.5');
  });

  it('введённые повторы >= цели → для промаха берётся target-1', () => {
    render(<StrengthSessionRunner plan={planFixture()} />);
    fireEvent.change(screen.getByLabelText('Повторы: Рывок сет 2'), { target: { value: '9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Промах: Рывок сет 2' }));
    const stored = storedLog();
    expect(stored).toHaveLength(1);
    expect(stored[0].setIndex).toBe(1);
    expect(stored[0].made).toBe(false);
    expect(stored[0].actualReps).toBe(2); // target 3 − 1
    expect(stored[0].missedReps).toBe(1);
    expect(stored[0].actualWeightKg).toBe(85); // плановый вес 2-го сета
  });
});

describe('StrengthSessionRunner: блины и гриф', () => {
  it('пересчитывает блины по введённому весу', () => {
    const { container } = render(<StrengthSessionRunner plan={planFixture()} />);
    fireEvent.change(screen.getByLabelText('Вес: Рывок сет 1'), { target: { value: '100' } });
    const platesText = container.querySelector('[data-ss="plates"]')!.textContent || '';
    // 100 кг, гриф 20 + замки 5 → (100−25)/2 = 37.5 = 25+10+2.5
    expect(platesText).toContain('гриф 20 кг');
    expect(platesText).toContain('25+10+2.5');
  });

  it('женский гриф 15 кг берётся из plan.inputSnapshot.sex', () => {
    const plan = planFixture();
    plan.inputSnapshot = { ...(plan.inputSnapshot as any), sex: 'female' };
    const { container } = render(<StrengthSessionRunner plan={plan} />);
    const platesText = container.querySelector('[data-ss="plates"]')!.textContent || '';
    // 80 кг, гриф 15 + замки 5 → (80−20)/2 = 30 = 25+5
    expect(platesText).toContain('гриф 15 кг');
    expect(platesText).toContain('25+5');
  });
});

describe('StrengthSessionRunner: таймер отдыха', () => {
  it('Старт/Пауза/Сброс и тик 1 с на fake timers', () => {
    vi.useFakeTimers();
    const { container } = render(<StrengthSessionRunner plan={planFixture()} />);
    const timer = () => container.querySelector('[data-rest-timer]') as HTMLElement;
    expect(timer().textContent).toBe('01:30');

    fireEvent.click(screen.getByRole('button', { name: 'Старт' }));
    expect(timer().getAttribute('data-running')).toBe('true');
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(timer().textContent).toBe('01:29');

    fireEvent.click(screen.getByRole('button', { name: 'Пауза' }));
    expect(timer().getAttribute('data-running')).toBe('false');
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(timer().textContent).toBe('01:29');

    fireEvent.click(screen.getByRole('button', { name: 'Сброс' }));
    expect(timer().textContent).toBe('01:30');
  });
});

describe('StrengthSessionRunner: персистентность и смена плана', () => {
  it('запись «сделано» сохраняется после unmount и нового render', () => {
    const first = render(<StrengthSessionRunner plan={planFixture()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Сделано: Рывок сет 1' }));
    expect(first.container.querySelector('[data-ss="session-summary"]')!.textContent).toContain('1/1');
    first.unmount();

    const second = render(<StrengthSessionRunner plan={planFixture()} />);
    const status = second.container.querySelector('[data-ss="set-status"]') as HTMLElement;
    expect(status).toBeTruthy();
    expect(status.getAttribute('data-status')).toBe('made');
    expect(status.textContent).toContain('сделано 80×3');
    expect(second.container.querySelector('[data-ss="session-summary"]')!.textContent).toContain('1/1');
    expect(storedLog()).toHaveLength(1);
  });

  it('смена plan.id перечитывает локальный журнал', () => {
    const planA = planFixture();
    const planB: StrengthSportPlan = { ...planFixture(), id: 'ui-plan-2' };
    const { container, rerender } = render(<StrengthSessionRunner plan={planA} />);
    expect(container.querySelector('[data-ss="session-summary"]')!.textContent).toContain('0/0');

    const entry = makeSetLog({
      planId: planB.id,
      week: 1,
      day: 1,
      sessionTag: 'snatch_day',
      exerciseId: 'snatch',
      exerciseName: 'Рывок',
      setIndex: 0,
      targetWeightKg: 80,
      targetReps: 3,
      actualWeightKg: 80,
      actualReps: 3,
      date: '2026-12-16',
      now: Date.now(),
    });
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([entry]));
    rerender(<StrengthSessionRunner plan={planB} />);
    expect(container.querySelector('[data-ss="session-summary"]')!.textContent).toContain('1/1');
  });

  it('смена plan.id очищает pending старого плана: новый план сохраняет только свой сет', () => {
    const planA = planFixture();
    const planB: StrengthSportPlan = { ...planFixture(), id: 'ui-plan-2' };
    const { container, rerender } = render(<StrengthSessionRunner plan={planA} />);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Сделано: Рывок сет 1' }));
      expect(container.querySelector('[data-runner-save-error]')).toBeTruthy();
      expect(storedLog()).toHaveLength(0);
    } finally {
      spy.mockRestore();
    }

    rerender(<StrengthSessionRunner plan={planB} />);
    expect(container.querySelector('[data-runner-save-error]')).toBeNull();
    const undo = container.querySelector('[data-runner-undo]') as HTMLButtonElement;
    expect(undo.disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Сделано: Рывок сет 1' }));
    const stored = storedLog();
    expect(stored).toHaveLength(1);
    expect(stored[0].planId).toBe('ui-plan-2');
    expect(container.querySelector('[data-ss="session-summary"]')!.textContent || '').toContain('1/1');
  });

  it('undo при одном pending снимает pending без записи в storage и зовёт onLogChange("undone")', () => {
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
      expect(err!.textContent || '').toContain('до закрытия тренировки');
      expect(err!.textContent || '').toContain('не сохранится');
      expect(storedLog()).toHaveLength(0);
      expect(onLogChange).not.toHaveBeenCalled();

      const undo = container.querySelector('[data-runner-undo]') as HTMLButtonElement;
      expect(undo.disabled).toBe(false);
      fireEvent.click(undo);

      expect(container.querySelector('[data-runner-save-error]')).toBeNull();
      expect(storedLog()).toHaveLength(0);
      expect(undo.disabled).toBe(true);
      expect(container.querySelector('[data-runner-undo-msg]')!.textContent || '').toContain('Сет отменён: Рывок');
      expect(onLogChange).toHaveBeenCalledTimes(1);
      expect(onLogChange).toHaveBeenCalledWith('undone');
      expect(container.querySelector('[data-ss="session-summary"]')!.textContent || '').toContain('0/0');
    } finally {
      spy.mockRestore();
    }
  });

  it('обычный undo сохранённого сета удаляет из storage и зовёт onLogChange("undone")', () => {
    const onLogChange = vi.fn();
    const { container } = render(<StrengthSessionRunner plan={planFixture()} onLogChange={onLogChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Сделано: Рывок сет 1' }));
    expect(onLogChange).toHaveBeenLastCalledWith('recorded');
    expect(storedLog()).toHaveLength(1);
    fireEvent.click(container.querySelector('[data-runner-undo]') as HTMLButtonElement);
    expect(storedLog()).toHaveLength(0);
    expect(onLogChange).toHaveBeenCalledTimes(2);
    expect(onLogChange).toHaveBeenLastCalledWith('undone');
    expect(container.querySelector('[data-runner-undo]') as HTMLButtonElement).toBeDisabled();
  });
});

describe('StrengthSessionRunner: выбор недели/сессии и пустые состояния', () => {
  it('переключает неделю и сессию; initialWeek/initialDay работают', () => {
    const { container } = render(<StrengthSessionRunner plan={planFixture()} />);
    expect(container.querySelector('[data-ss="session-title"]')!.textContent).toContain('Рывок');

    fireEvent.click(screen.getByRole('button', { name: 'Толчок · день 2' }));
    expect(container.querySelector('[data-ss="session-title"]')!.textContent).toContain('Толчок');
    expect(container.querySelector('[data-ss="session-title"]')!.textContent).toContain('день 2');
    expect(container.querySelector('[data-ss="session-runner"]')!.getAttribute('data-session-tag')).toBe('clean_day');

    const week2Chip = container.querySelector('[data-ss="week-chip"][data-week="2"] button') as HTMLButtonElement;
    expect(week2Chip).toBeTruthy();
    fireEvent.click(week2Chip);
    const title = container.querySelector('[data-ss="session-title"]')!.textContent || '';
    expect(title).toContain('Рывок');
    expect(container.querySelector('[data-ss="session-title"]')!.textContent).toContain('Нед. 2');
    cleanup();

    const init = render(<StrengthSessionRunner plan={planFixture()} initialWeek={2} initialDay={1} />);
    expect(init.container.querySelector('[data-ss="session-title"]')!.textContent).toContain('Нед. 2');
    expect(init.container.querySelector('[data-ss="session-title"]')!.textContent).toContain('день 1');
  });

  it('план без недель и неделя без сессий показывают пустое сообщение без падения', () => {
    const emptyPlan: StrengthSportPlan = { ...planFixture(), weeksData: [] };
    const first = render(<StrengthSessionRunner plan={emptyPlan} />);
    expect(first.container.querySelector('[data-ss="session-runner"]')).toBeTruthy();
    expect(first.container.textContent).toContain('В плане нет недель');
    cleanup();

    const noSessions: StrengthSportPlan = {
      ...planFixture(),
      weeksData: [{ ...planFixture().weeksData[0], sessions: [] }],
    };
    const second = render(<StrengthSessionRunner plan={noSessions} />);
    expect(second.container.textContent).toContain('нет сессий');
    expect(second.container.querySelector('[data-ss="set-row"]')).toBeNull();
  });
});

describe('StrengthSessionRunner: отчёт цикла', () => {
  it('раздел сворачивается/открывается, показывает недели, копирует текст и вызывает onClose', async () => {
    const onClose = vi.fn();
    const writeText = vi.fn().mockResolvedValue(undefined);
    const origClipboard = (navigator as any).clipboard;
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
      writable: true,
    });
    try {
      const { container } = render(<StrengthSessionRunner plan={planFixture()} onClose={onClose} />);
      const heads = Array.from(container.querySelectorAll('button.ss-sec-head')) as HTMLButtonElement[];
      const reportHead = heads.find((h) => (h.textContent || '').includes('Отчёт цикла'));
      expect(reportHead).toBeTruthy();
      expect(reportHead!.getAttribute('aria-expanded')).toBe('false');
      fireEvent.click(reportHead!);
      expect(reportHead!.getAttribute('aria-expanded')).toBe('true');

      const weeks = container.querySelectorAll('[data-ss="cycle-week"]');
      expect(weeks.length).toBe(2);
      expect(weeks[0].textContent).toContain('Неделя 1');
      expect(weeks[1].textContent).toContain('Неделя 2');
      expect(container.querySelector('[data-ss="cycle-total"]')!.textContent).toContain('Итог');

      fireEvent.click(screen.getByRole('button', { name: 'Копировать отчёт' }));
      expect(writeText).toHaveBeenCalledTimes(1);
      const text = writeText.mock.calls[0][0] as string;
      expect(text).toContain('Неделя 1');
      expect(text).toContain('оценк');
      expect(text).toContain('данные локальны');
      await waitFor(() => {
        expect(container.querySelector('[data-ss="copy-msg"]')!.textContent).toContain('Скопировано');
      });
      expect(container.querySelector('[data-runner-copy-status]')?.getAttribute('data-runner-copy-status')).toBe('ok');

      fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(navigator, 'clipboard', {
        value: origClipboard,
        configurable: true,
        writable: true,
      });
    }
  });

  it('без clipboard копирование не бросает и сообщает «Не удалось скопировать»', async () => {
    const origClipboard = (navigator as any).clipboard;
    const origExec = (document as any).execCommand;
    try {
      Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true, writable: true });
      (document as any).execCommand = undefined;
      const { container } = render(<StrengthSessionRunner plan={planFixture()} />);
      expect(() => fireEvent.click(screen.getByRole('button', { name: 'Копировать отчёт' }))).not.toThrow();
      await waitFor(() => {
        expect(container.querySelector('[data-ss="copy-msg"]')!.textContent).toContain('Не удалось скопировать');
      });
      expect(container.querySelector('[data-runner-copy-status]')?.getAttribute('data-runner-copy-status')).toBe(
        'fail',
      );
    } finally {
      Object.defineProperty(navigator, 'clipboard', {
        value: origClipboard,
        configurable: true,
        writable: true,
      });
      (document as any).execCommand = origExec;
    }
  });
});

describe('StrengthSessionRunner: APK-контролы', () => {
  it('все тап-цели раннера ≥44px, нет нативных select/checkbox', () => {
    const { container } = render(<StrengthSessionRunner plan={planFixture()} />);
    const buttons = Array.from(container.querySelectorAll('button')).filter(
      (b) => !b.classList.contains('ss-sec-head'),
    );
    expect(buttons.length).toBeGreaterThan(6);
    for (const b of buttons) {
      const mh = parseFloat(b.style.minHeight || '0');
      expect(mh, `button "${b.textContent}" minHeight=${b.style.minHeight}`).toBeGreaterThanOrEqual(44);
    }
    const inputs = Array.from(container.querySelectorAll('input')) as HTMLInputElement[];
    expect(inputs.length).toBeGreaterThan(0);
    for (const inp of inputs) {
      const mh = parseFloat(inp.style.minHeight || '0');
      expect(mh, `input ${inp.getAttribute('aria-label')} minHeight=${inp.style.minHeight}`).toBeGreaterThanOrEqual(44);
    }
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  });
});
