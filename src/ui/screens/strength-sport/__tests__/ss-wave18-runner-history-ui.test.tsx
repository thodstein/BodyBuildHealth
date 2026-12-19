/**
 * ss-wave18-runner-history-ui.test.tsx — UI «история в раннере» (волна 18):
 *  - «↺ Прошлые значения» заполняет только пустые черновики из строго прошлых сессий,
 *    в журнал ничего не пишет; «Сделано» после подстановки фиксирует значения из draft;
 *  - без истории кнопка disabled; занятые вручную черновики не перезаписываются;
 *  - блок missing-sets: счётчик «отмечено M из N · не отмечено K», строки слотов,
 *    «↺ Прошлое» заполняет draft, «✕ Промах» пишет made:false через recordSet;
 *    после записи всех слотов блок исчезает;
 *  - role=status / aria-label / тап-цели ≥44px / type=button;
 *  - бейдж «след. вес» учитывает прошлую неделю; дубль exerciseId не предлагает авто-действий.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrengthSessionRunner } from '../StrengthSessionRunner';
import {
  SESSION_LOG_KEY,
  makeSetLog,
  type SSessionSetLog,
} from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

const PLAN_ID = 'ui-plan-w18';

function planFixture(): StrengthSportPlan {
  return {
    id: PLAN_ID,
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
                sets: 2,
                reps: '2',
                rir: 1,
                weight: 90,
                workSets: [
                  { reps: 2, rir: 1, weight: 90, restSeconds: 90 },
                  { reps: 2, rir: 1, weight: 95, restSeconds: 120 },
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
                reps: '3',
                rir: 1,
                weight: 130,
                workSets: [{ reps: 3, rir: 1, weight: 130, restSeconds: 180 }],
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

function seedLogs(logs: SSessionSetLog[]): void {
  localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logs));
}

/** Прошлая успешная запись недели 1, дня 1 (по умолчанию — Рывок). */
function prevLog(over: Partial<Parameters<typeof makeSetLog>[0]> = {}): SSessionSetLog {
  return makeSetLog({
    planId: PLAN_ID,
    week: 1,
    day: 1,
    sessionTag: 'snatch_day',
    exerciseId: 'snatch',
    exerciseName: 'Рывок',
    setIndex: 0,
    targetWeightKg: 80,
    targetReps: 3,
    actualWeightKg: 82.5,
    actualReps: 4,
    date: '2026-12-01',
    now: 1000,
    ...over,
  });
}

function historyButtons(container: HTMLElement): HTMLButtonElement[] {
  return Array.from(
    container.querySelectorAll(
      '[data-ss="fill-previous-ex"], [data-ss="fill-previous-set"], [data-ss="mark-missed-set"]',
    ),
  ) as HTMLButtonElement[];
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('StrengthSessionRunner: «↺ Прошлые значения»', () => {
  it('заполняет пустые черновики значениями из прошлой недели, в журнал ничего не пишет; «Сделано» берёт draft', () => {
    const prev0 = prevLog({ setIndex: 0, actualWeightKg: 82.5, actualReps: 4, now: 1000 });
    const prev1 = prevLog({
      setIndex: 1,
      targetWeightKg: 85,
      targetReps: 3,
      actualWeightKg: 87.5,
      actualReps: 3,
      now: 2000,
    });
    seedLogs([prev0, prev1]);
    const before = localStorage.getItem(SESSION_LOG_KEY);

    const { container } = render(<StrengthSessionRunner plan={planFixture()} initialWeek={2} initialDay={1} />);
    const btn = screen.getByRole('button', { name: 'Прошлые значения: Рывок' }) as HTMLButtonElement;
    expect(btn.getAttribute('type')).toBe('button');
    expect(btn.disabled).toBe(false);
    fireEvent.click(btn);

    expect((screen.getByLabelText('Вес: Рывок сет 1') as HTMLInputElement).value).toBe('82.5');
    expect((screen.getByLabelText('Повторы: Рывок сет 1') as HTMLInputElement).value).toBe('4');
    expect((screen.getByLabelText('Вес: Рывок сет 2') as HTMLInputElement).value).toBe('87.5');
    expect((screen.getByLabelText('Повторы: Рывок сет 2') as HTMLInputElement).value).toBe('3');

    const status = container.querySelector('[data-ss="runner-history-status"]') as HTMLElement | null;
    expect(status).toBeTruthy();
    expect(status!.getAttribute('role')).toBe('status');
    expect(status!.textContent || '').toBe('Подставлено из нед 1 · дн 1: 82.5×4, 87.5×3');

    // Подстановка — только черновики: журнал до «Сделано» не изменился.
    expect(localStorage.getItem(SESSION_LOG_KEY)).toBe(before);
    expect(storedLog()).toHaveLength(2);

    // «Сделано» пишет фактические вес/повторы из черновика (4 повтора при цели 2 — допустимо).
    fireEvent.click(screen.getByRole('button', { name: 'Сделано: Рывок сет 1' }));
    const stored = storedLog();
    expect(stored).toHaveLength(3);
    const cur = stored.find((e) => e.week === 2 && e.day === 1 && e.setIndex === 0 && e.exerciseId === 'snatch');
    expect(cur).toBeTruthy();
    expect(cur!.made).toBe(true);
    expect(cur!.actualWeightKg).toBe(82.5);
    expect(cur!.actualReps).toBe(4);
    expect(cur!.targetWeightKg).toBe(90);
    expect(cur!.targetReps).toBe(2);
  });

  it('без истории кнопка disabled с подсказкой; занятые вручную черновики не перезаписываются', () => {
    const empty = render(<StrengthSessionRunner plan={planFixture()} />);
    const disabledBtn = empty.container.querySelector(
      '[data-ss="exercise"][data-exercise-id="snatch"] [data-ss="fill-previous-ex"]',
    ) as HTMLButtonElement;
    expect(disabledBtn.disabled).toBe(true);
    expect(disabledBtn.getAttribute('title')).toBe('Нет прошлых записей по этому упражнению');
    expect(disabledBtn.getAttribute('aria-label')).toContain('Рывок');
    expect(parseFloat(disabledBtn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    empty.unmount();

    seedLogs([
      prevLog({ setIndex: 0, actualWeightKg: 82.5, actualReps: 4, now: 1000 }),
      prevLog({
        setIndex: 1,
        targetWeightKg: 85,
        targetReps: 3,
        actualWeightKg: 87.5,
        actualReps: 3,
        now: 2000,
      }),
    ]);
    const before = localStorage.getItem(SESSION_LOG_KEY);
    const { container } = render(<StrengthSessionRunner plan={planFixture()} initialWeek={2} initialDay={1} />);
    // Пользователь уже ввёл вес в сет 1 — слот занят и не перезаписывается.
    fireEvent.change(screen.getByLabelText('Вес: Рывок сет 1'), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: 'Прошлые значения: Рывок' }));

    expect((screen.getByLabelText('Вес: Рывок сет 1') as HTMLInputElement).value).toBe('100');
    expect((screen.getByLabelText('Повторы: Рывок сет 1') as HTMLInputElement).value).toBe('2');
    expect((screen.getByLabelText('Вес: Рывок сет 2') as HTMLInputElement).value).toBe('87.5');
    expect((screen.getByLabelText('Повторы: Рывок сет 2') as HTMLInputElement).value).toBe('3');
    const status = container.querySelector('[data-ss="runner-history-status"]')!.textContent || '';
    expect(status).toContain('Подставлено из нед 1 · дн 1: 87.5×3');
    expect(status).toContain('занятые слоты не тронуты: 1');
    expect(localStorage.getItem(SESSION_LOG_KEY)).toBe(before);
  });
});

describe('StrengthSessionRunner: блок missing-sets', () => {
  it('показывает счётчик и строки, role=status/aria/44px; «✕ Промах» пишет made:false; после всех сетов блок исчезает', () => {
    const { container } = render(<StrengthSessionRunner plan={planFixture()} />);
    const block = container.querySelector('[data-ss="missing-sets"]') as HTMLElement | null;
    expect(block).toBeTruthy();
    const count = container.querySelector('[data-ss="missing-count"]') as HTMLElement;
    expect(count.getAttribute('role')).toBe('status');
    expect(count.textContent || '').toBe('В журнале отмечено 0 из 4 плановых сетов · не отмечено 4');
    const rows = Array.from(container.querySelectorAll('[data-ss="missing-set-row"]')) as HTMLElement[];
    expect(rows).toHaveLength(4);
    expect(rows[0].getAttribute('data-exercise-id')).toBe('snatch');
    expect(rows[0].getAttribute('data-set-index')).toBe('0');
    expect(rows[0].textContent || '').toContain('Рывок · сет 1 · план 80 кг × 3');

    // Все новые кнопки: type=button, ≥44px, aria-label; без истории «Прошлое» disabled.
    const buttons = historyButtons(container);
    expect(buttons.length).toBeGreaterThan(0);
    for (const b of buttons) {
      expect(b.getAttribute('type')).toBe('button');
      expect((b.getAttribute('aria-label') || '').length).toBeGreaterThan(0);
      expect(parseFloat(b.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    }
    const fillBtns = Array.from(container.querySelectorAll('[data-ss="fill-previous-set"]')) as HTMLButtonElement[];
    expect(fillBtns.every((b) => b.disabled)).toBe(true);
    expect(fillBtns[0].getAttribute('title')).toBe('Нет прошлой успешной записи этого сета');

    // «✕ Промах» в строке неотмеченного сета — существующий путь miss (цель−1 повтор).
    const missBtn = rows[0].querySelector('[data-ss="mark-missed-set"]') as HTMLButtonElement;
    expect(missBtn.getAttribute('aria-label')).toContain('Рывок сет 1');
    fireEvent.click(missBtn);
    let stored = storedLog();
    expect(stored).toHaveLength(1);
    expect(stored[0].made).toBe(false);
    expect(stored[0].exerciseId).toBe('snatch');
    expect(stored[0].setIndex).toBe(0);
    expect(stored[0].week).toBe(1);
    expect(stored[0].day).toBe(1);
    expect(stored[0].targetReps).toBe(3);
    expect(stored[0].actualReps).toBe(2);
    expect(stored[0].missedReps).toBe(1);
    expect(container.querySelector('[data-ss="missing-count"]')!.textContent || '').toBe(
      'В журнале отмечено 1 из 4 плановых сетов · не отмечено 3',
    );
    expect(container.querySelectorAll('[data-ss="missing-set-row"]')).toHaveLength(3);
    expect(container.querySelector('[data-ss="set-status"][data-status="miss"]')).toBeTruthy();
    expect((container.querySelector('[data-runner-undo]') as HTMLButtonElement).disabled).toBe(false);

    // Отмечаем оставшиеся слоты через сетку «✓ Сделано» — блок исчезает.
    for (const name of ['Сделано: Рывок сет 2', 'Сделано: Рывок сет 3', 'Сделано: Присед сет 1']) {
      fireEvent.click(screen.getByRole('button', { name }));
    }
    stored = storedLog();
    expect(stored).toHaveLength(4);
    expect(container.querySelector('[data-ss="missing-sets"]')).toBeNull();
    expect(container.querySelector('[data-ss="missing-set-row"]')).toBeNull();
  });

  it('«↺ Прошлое» в строке missing заполняет draft из прошлой недели, затем «Сделано» пишет значения', () => {
    seedLogs([
      prevLog({ setIndex: 0, actualWeightKg: 82.5, actualReps: 4, now: 1000 }),
      prevLog({
        setIndex: 1,
        targetWeightKg: 85,
        targetReps: 3,
        actualWeightKg: 87.5,
        actualReps: 3,
        now: 2000,
      }),
    ]);
    const before = localStorage.getItem(SESSION_LOG_KEY);
    const { container } = render(<StrengthSessionRunner plan={planFixture()} initialWeek={2} initialDay={1} />);

    const count = container.querySelector('[data-ss="missing-count"]')!.textContent || '';
    expect(count).toBe('В журнале отмечено 0 из 3 плановых сетов · не отмечено 3');
    const rowSnatch0 = container.querySelector(
      '[data-ss="missing-set-row"][data-exercise-id="snatch"][data-set-index="0"]',
    ) as HTMLElement;
    expect(rowSnatch0).toBeTruthy();
    const fillBtn = rowSnatch0.querySelector('[data-ss="fill-previous-set"]') as HTMLButtonElement;
    expect(fillBtn.disabled).toBe(false);
    expect(fillBtn.getAttribute('aria-label')).toBe('Прошлое: Рывок сет 1');
    fireEvent.click(fillBtn);

    expect((screen.getByLabelText('Вес: Рывок сет 1') as HTMLInputElement).value).toBe('82.5');
    expect((screen.getByLabelText('Повторы: Рывок сет 1') as HTMLInputElement).value).toBe('4');
    expect(localStorage.getItem(SESSION_LOG_KEY)).toBe(before);
    const status = container.querySelector('[data-ss="runner-history-status"]') as HTMLElement | null;
    expect(status).toBeTruthy();
    expect(status!.getAttribute('role')).toBe('status');
    expect(status!.textContent || '').toBe('Подставлено из нед 1 · дн 1: 82.5×4');

    // «Сделано» в сетке после подстановки фиксирует вес/повторы из черновика.
    fireEvent.click(screen.getByRole('button', { name: 'Сделано: Рывок сет 1' }));
    const stored = storedLog();
    expect(stored).toHaveLength(3);
    const cur = stored.find((e) => e.week === 2 && e.day === 1 && e.setIndex === 0 && e.exerciseId === 'snatch');
    expect(cur).toBeTruthy();
    expect(cur!.made).toBe(true);
    expect(cur!.actualWeightKg).toBe(82.5);
    expect(cur!.actualReps).toBe(4);
    expect(container.querySelector('[data-ss="missing-count"]')!.textContent || '').toBe(
      'В журнале отмечено 1 из 3 плановых сетов · не отмечено 2',
    );

    // Строка set 1: прошлый set1 успешен (87.5×3) — «Прошлое» доступно и заполняет draft.
    const rowSnatch1 = container.querySelector(
      '[data-ss="missing-set-row"][data-exercise-id="snatch"][data-set-index="1"]',
    ) as HTMLElement;
    const fillBtn1 = rowSnatch1.querySelector('[data-ss="fill-previous-set"]') as HTMLButtonElement;
    expect(fillBtn1.disabled).toBe(false);
    fireEvent.click(fillBtn1);
    expect((screen.getByLabelText('Вес: Рывок сет 2') as HTMLInputElement).value).toBe('87.5');
    expect((screen.getByLabelText('Повторы: Рывок сет 2') as HTMLInputElement).value).toBe('3');
  });

  it('прошлый промах не предлагается для подстановки (disabled)', () => {
    seedLogs([
      prevLog({
        setIndex: 0,
        actualWeightKg: 77.5,
        actualReps: 2,
        markedMiss: true,
        now: 1000,
      }),
    ]);
    const { container } = render(<StrengthSessionRunner plan={planFixture()} initialWeek={2} initialDay={1} />);
    const rowSnatch0 = container.querySelector(
      '[data-ss="missing-set-row"][data-exercise-id="snatch"][data-set-index="0"]',
    ) as HTMLElement;
    const fillBtn = rowSnatch0.querySelector('[data-ss="fill-previous-set"]') as HTMLButtonElement;
    expect(fillBtn.disabled).toBe(true);
    expect(fillBtn.getAttribute('title')).toBe('Нет прошлой успешной записи этого сета');
  });
});

describe('StrengthSessionRunner: «след. вес» и дубли exerciseId', () => {
  it('бейдж «след. вес» учитывает прошлую неделю (made → плановый вес 90, miss → фактический)', () => {
    seedLogs([
      prevLog({ setIndex: 0, actualWeightKg: 80, actualReps: 3, now: 1000 }),
      prevLog({ setIndex: 1, targetWeightKg: 85, actualWeightKg: 85, actualReps: 3, now: 2000 }),
    ]);
    const first = render(<StrengthSessionRunner plan={planFixture()} initialWeek={2} initialDay={1} />);
    const snatchBadge = first.container.querySelector(
      '[data-ss="exercise"][data-exercise-id="snatch"] [data-ss="next-weight"]',
    );
    expect(snatchBadge).toBeTruthy();
    expect(snatchBadge!.textContent || '').toContain('90');
    first.unmount();

    // B-12 (волна 21): бейдж для первого неотмеченного сета (set 0) берёт историю ИМЕННО
    // этого сета — промах set 0 с фактическим весом 82.5 (а не более поздний ts другого сета).
    cleanup();
    seedLogs([
      prevLog({ setIndex: 0, actualWeightKg: 82.5, actualReps: 1, markedMiss: true, now: 3000 }),
      prevLog({
        setIndex: 1,
        targetWeightKg: 85,
        actualWeightKg: 85,
        actualReps: 3,
        now: 4000,
      }),
    ]);
    const second = render(<StrengthSessionRunner plan={planFixture()} initialWeek={2} initialDay={1} />);
    const missBadge = second.container.querySelector(
      '[data-ss="exercise"][data-exercise-id="snatch"] [data-ss="next-weight"]',
    );
    expect(missBadge).toBeTruthy();
    expect(missBadge!.textContent || '').toContain('82.5');
  });

  it('бейдж «след. вес» не берёт логи будущей сессии при просмотре более ранней недели', () => {
    seedLogs([
      prevLog({ setIndex: 0, actualWeightKg: 80, actualReps: 3, now: 1000 }),
      prevLog({
        week: 2,
        day: 1,
        setIndex: 0,
        targetWeightKg: 90,
        targetReps: 2,
        actualWeightKg: 60,
        actualReps: 1,
        markedMiss: true,
        now: 9000,
      }),
    ]);
    const { container } = render(<StrengthSessionRunner plan={planFixture()} />);
    const snatchBadge = container.querySelector(
      '[data-ss="exercise"][data-exercise-id="snatch"] [data-ss="next-weight"]',
    );
    expect(snatchBadge).toBeTruthy();
    // Сет 0 недели 1 уже сделан, сет 1 не отмечен → план сета 1 = 85 (будущий промах 60 отброшен).
    expect(snatchBadge!.textContent || '').toContain('85');
    expect(snatchBadge!.textContent || '').not.toContain('60');
  });

  it('дубль exerciseId в сессии (волна 20): карточки различаются occurrence, история и слоты missing — по вхождению, без исключения', () => {
    const plan = planFixture();
    const week2 = plan.weeksData[1].sessions[0];
    const snatch = week2.exercises[0];
    const squat = week2.exercises[1];
    const dupPlan: StrengthSportPlan = {
      ...plan,
      weeksData: [
        plan.weeksData[0],
        {
          ...plan.weeksData[1],
          sessions: [
            {
              ...week2,
              exercises: [snatch, { ...snatch, name: 'Рывок (2)' }, squat],
            },
          ],
        },
      ],
    };
    seedLogs([
      // История только первого вхождения (occurrence 0 / legacy без поля).
      prevLog({ setIndex: 0, actualWeightKg: 82.5, actualReps: 4, now: 1000 }),
      prevLog({
        exerciseId: 'back_squat',
        exerciseName: 'Присед',
        setIndex: 0,
        targetWeightKg: 120,
        targetReps: 5,
        actualWeightKg: 122.5,
        actualReps: 5,
        now: 2000,
      }),
    ]);
    const { container } = render(<StrengthSessionRunner plan={dupPlan} initialWeek={2} initialDay={1} />);

    // Обе карточки Рывка: своя occurrence; без истории второго вхождения — своя кнопка disabled,
    // но уже не из-за «дубля». Информационная строка остаётся.
    const snatchCards = Array.from(
      container.querySelectorAll('[data-ss="exercise"][data-exercise-id="snatch"]'),
    ) as HTMLElement[];
    expect(snatchCards).toHaveLength(2);
    expect(snatchCards.map((c) => c.getAttribute('data-occurrence'))).toEqual(['0', '1']);
    for (const card of snatchCards) {
      expect(card.querySelector('[data-ss="runner-dup-warning"]')).toBeTruthy();
    }
    const snatchBtn0 = snatchCards[0].querySelector('[data-ss="fill-previous-ex"]') as HTMLButtonElement;
    const snatchBtn1 = snatchCards[1].querySelector('[data-ss="fill-previous-ex"]') as HTMLButtonElement;
    expect(snatchBtn0.disabled).toBe(false);
    expect(snatchBtn0.getAttribute('title')).toContain('нед 1');
    expect(snatchBtn1.disabled).toBe(true);
    expect(snatchBtn1.getAttribute('title')).toBe('Нет прошлых записей по этому упражнению');

    const squatCard = container.querySelector('[data-ss="exercise"][data-exercise-id="back_squat"]') as HTMLElement;
    const squatBtn = squatCard.querySelector('[data-ss="fill-previous-ex"]') as HTMLButtonElement;
    expect(squatBtn.disabled).toBe(false);
    expect(squatCard.querySelector('[data-ss="runner-dup-warning"]')).toBeNull();

    // Блок missing-sets: все слоты обеих карточек Рывка (2×2 сета) + Присед (1) = 5, без ambiguous-исключений.
    const count = container.querySelector('[data-ss="missing-count"]')!.textContent || '';
    expect(count).toBe('В журнале отмечено 0 из 5 плановых сетов · не отмечено 5');
    const rows = Array.from(container.querySelectorAll('[data-ss="missing-set-row"]')) as HTMLElement[];
    expect(rows).toHaveLength(5);
    expect(rows.filter((r) => r.getAttribute('data-exercise-id') === 'snatch')).toHaveLength(4);
    expect(rows.filter((r) => r.getAttribute('data-occurrence') === '1')).toHaveLength(2);
    expect(container.querySelector('[data-ss="missing-warning"]')).toBeNull();

    // История первого вхождения подставляется в первую карточку, Присед — как раньше.
    fireEvent.click(snatchBtn0);
    expect((screen.getByLabelText('Вес: Рывок сет 1') as HTMLInputElement).value).toBe('82.5');
    expect((screen.getByLabelText('Повторы: Рывок сет 1') as HTMLInputElement).value).toBe('4');
    // Вторая карточка не получила чужую историю (её «Прошлые значения» disabled).
    expect((screen.getByLabelText('Вес: Рывок (2) сет 1') as HTMLInputElement).value).toBe('90');
    fireEvent.click(squatBtn);
    expect((screen.getByLabelText('Вес: Присед сет 1') as HTMLInputElement).value).toBe('122.5');
    expect((screen.getByLabelText('Повторы: Присед сет 1') as HTMLInputElement).value).toBe('5');
  });
});
