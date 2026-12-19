/**
 * ss-wave21-runner-plus-ui.test.tsx — волна 21 (раннер ТА/стронга, раунд 21a):
 *  - B-9: workSets: [] + sets > 0 → 0 сет-строк/0 слотов в missing; legacy без workSets → 4 слота;
 *  - B-12: бейдж «след. вес» берёт историю того же сета (setIndex), а не последнюю запись по ts;
 *  - F-2: инлайн «прошлое значение» у сета (клик → черновик, в журнал не пишет) и
 *    «↺ Все прошлые значения» на уровне сессии (только пустые черновики, статус с источником);
 *  - F-6: «⟳ Повторить тренировку» — одна последняя по ts завершённая сессия плана строго
 *    раньше текущей, только успешные записи, только пустые черновики, честные статусы;
 *  - B-18: «Перезаписать из прошлого» заменяет занятые черновики; обычная подстановка — нет;
 *  - F-3: заметка упражнения (в лог, trimmed, пустая не добавляет поле; предзаполнение из лога)
 *    и заметка сессии (he_ss_session_notes_v1, квота-ошибка, пустая удаляет), обе в copy-report.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrengthSessionRunner } from '../StrengthSessionRunner';
import {
  SESSION_LOG_KEY,
  SESSION_NOTES_KEY,
  makeSetLog,
  makeSkippedSetLog,
  type SSessionSetLog,
} from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import type { StrengthSportExercise, StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

const PLAN_ID = 'ui-plan-w21';

const planFixture = (): StrengthSportPlan =>
  ({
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
            date: '2026-12-15',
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
            date: '2026-12-16',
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
                sets: 2,
                reps: '2',
                rir: 2,
                weight: 100,
                workSets: [
                  { reps: 2, rir: 2, weight: 100 },
                  { reps: 2, rir: 2, weight: 105 },
                ],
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
            date: '2026-12-22',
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
                weight: 125,
                workSets: [{ reps: 3, rir: 1, weight: 125, restSeconds: 180 }],
              },
            ],
          },
        ],
      },
    ],
  }) as unknown as StrengthSportPlan;

function planWithSessionExercises(exercises: unknown[]): StrengthSportPlan {
  const base = planFixture();
  const w1d1 = base.weeksData[0].sessions[0];
  return {
    ...base,
    weeksData: [
      {
        ...base.weeksData[0],
        sessions: [{ ...w1d1, exercises: exercises as unknown as StrengthSportExercise[] }],
      },
      base.weeksData[1],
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
    date: '2026-12-15',
    now: 1000,
    ...over,
  });
}

function exerciseCard(container: HTMLElement, exerciseId: string): HTMLElement {
  return container.querySelector(`[data-ss="exercise"][data-exercise-id="${exerciseId}"]`) as HTMLElement;
}

function historyStatus(container: HTMLElement): string {
  return container.querySelector('[data-ss="runner-history-status"]')?.textContent || '';
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('B-9: workSets: [] + sets > 0 в раннере', () => {
  it('workSets: [] → 0 сет-строк и не входит в missing; legacy без workSets → 4 слота', () => {
    const snatchEx = planFixture().weeksData[1].sessions[0].exercises[0]; // 2 сета 90×2, 95×2
    const emptyEx = {
      id: 'empty_ws',
      name: 'Пустое',
      group: 'olympic',
      pattern: 'snatch',
      role: 'primary',
      character: 'тяж',
      sets: 4,
      reps: '3',
      rir: 2,
      weight: 80,
      workSets: [],
    };
    const { container } = render(<StrengthSessionRunner plan={planWithSessionExercises([emptyEx, snatchEx])} />);
    const cards = container.querySelectorAll('[data-ss="exercise"]');
    expect(cards).toHaveLength(2);
    const emptyCard = exerciseCard(container, 'empty_ws');
    expect(emptyCard).toBeTruthy();
    expect(emptyCard.querySelectorAll('[data-ss="set-row"]')).toHaveLength(0);
    expect(emptyCard.querySelector('[data-ss="exercise-no-sets"]')).toBeTruthy();
    expect(emptyCard.querySelector('[data-ss="set-prev-value"]')).toBeNull();
    expect((emptyCard.querySelector('[data-ss="fill-previous-ex"]') as HTMLButtonElement).disabled).toBe(true);
    expect(emptyCard.querySelector('[data-ss="fill-previous-ex-overwrite"]')).toBeNull();

    // Сет-строки только у второго упражнения (2), missing/сводка — 2, а не 6.
    expect(container.querySelectorAll('[data-ss="set-row"]')).toHaveLength(2);
    expect(container.querySelector('[data-ss="missing-count"]')!.textContent).toBe(
      'В журнале отмечено 0 из 2 плановых сетов · не отмечено 2',
    );
    expect(container.querySelectorAll('[data-ss="missing-set-row"]')).toHaveLength(2);
    expect(container.querySelector('[data-ss="missing-set-row"][data-exercise-id="empty_ws"]')).toBeNull();
    expect(container.querySelector('[data-ss="session-summary"]')!.textContent || '').toContain('план 2 сетов');
    cleanup();

    // Legacy без workSets: целое sets → 4 слота из полей упражнения.
    const legacyEx = {
      id: 'legacy_lift',
      name: 'Легаси',
      group: 'olympic',
      pattern: 'snatch',
      role: 'primary',
      character: 'тяж',
      sets: 4,
      reps: '3',
      rir: 2,
      weight: 80,
    };
    const legacy = render(<StrengthSessionRunner plan={planWithSessionExercises([legacyEx])} />);
    expect(
      legacy.container.querySelectorAll('[data-ss="exercise"][data-exercise-id="legacy_lift"] [data-ss="set-row"]'),
    ).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Сделано: Легаси сет 4' })).toBeTruthy();
    expect(legacy.container.querySelector('[data-ss="missing-count"]')!.textContent).toBe(
      'В журнале отмечено 0 из 4 плановых сетов · не отмечено 4',
    );
  });
});

describe('B-12: «след. вес» по setIndex', () => {
  it('бейдж берёт историю того же сета, а не последнюю запись упражнения по ts; skipped игнорируется', () => {
    // Неделя 2 snatch: set0 = 90, set1 = 95. Прошлая неделя: set0 made 80 (ts 1000),
    // set1 miss 82.5 (ts 3000). Текущая сессия: set0 уже сделан (ts 5000) → следующий = set1.
    seedLogs([
      prevLog({ setIndex: 0, actualWeightKg: 80, actualReps: 3, now: 1000 }),
      prevLog({ setIndex: 1, targetWeightKg: 85, actualWeightKg: 82.5, actualReps: 1, markedMiss: true, now: 3000 }),
      makeSetLog({
        planId: PLAN_ID,
        week: 2,
        day: 1,
        sessionTag: 'snatch_day',
        exerciseId: 'snatch',
        exerciseName: 'Рывок',
        setIndex: 0,
        targetWeightKg: 90,
        targetReps: 2,
        actualWeightKg: 90,
        actualReps: 2,
        date: '2026-12-22',
        now: 5000,
      }),
    ]);
    const { container } = render(<StrengthSessionRunner plan={planFixture()} initialWeek={2} initialDay={1} />);
    const badge = container.querySelector('[data-ss="exercise"][data-exercise-id="snatch"] [data-ss="next-weight"]');
    expect(badge).toBeTruthy();
    expect(badge!.textContent || '').toContain('82.5');
    expect(badge!.textContent || '').not.toContain('95');
    expect(badge!.textContent || '').not.toContain('90');
    cleanup();

    // Только skipped в прошлом → он не попытка, бейдж показывает плановый вес 90 (не 0).
    localStorage.clear();
    seedLogs([
      makeSkippedSetLog({
        planId: PLAN_ID,
        week: 1,
        day: 1,
        sessionTag: 'snatch_day',
        exerciseId: 'snatch',
        exerciseName: 'Рывок',
        setIndex: 0,
        targetWeightKg: 80,
        targetReps: 3,
        date: '2026-12-15',
        now: 1000,
      }),
    ]);
    const second = render(<StrengthSessionRunner plan={planFixture()} initialWeek={2} initialDay={1} />);
    const badge2 = second.container.querySelector(
      '[data-ss="exercise"][data-exercise-id="snatch"] [data-ss="next-weight"]',
    );
    expect(badge2).toBeTruthy();
    expect(badge2!.textContent || '').toContain('90');
  });
});

describe('F-2: инлайн «прошлое значение» у сета', () => {
  it('кнопка видна только при истории; клик заполняет черновик (вес/повторы/RPE), в журнал не пишет; «Сделано» пишет из draft', () => {
    seedLogs([
      prevLog({ setIndex: 0, actualWeightKg: 82.5, actualReps: 4, rpe: 8, now: 1000 }),
      prevLog({ setIndex: 1, targetWeightKg: 85, actualWeightKg: 87.5, actualReps: 3, rpe: 9, now: 2000 }),
    ]);
    const before = localStorage.getItem(SESSION_LOG_KEY);
    const { container } = render(<StrengthSessionRunner plan={planFixture()} initialWeek={2} initialDay={1} />);

    const snatchCard = exerciseCard(container, 'snatch');
    const rows = Array.from(snatchCard.querySelectorAll('[data-ss="set-row"]')) as HTMLElement[];
    expect(rows).toHaveLength(2);
    const btn0 = rows[0].querySelector('[data-ss="set-prev-value"]') as HTMLButtonElement;
    const btn1 = rows[1].querySelector('[data-ss="set-prev-value"]') as HTMLButtonElement;
    expect(btn0).toBeTruthy();
    expect(btn1).toBeTruthy();
    expect(btn0.getAttribute('type')).toBe('button');
    expect(btn0.textContent || '').toContain('нед 1 · 82.5×4');
    expect(btn1.textContent || '').toContain('нед 1 · 87.5×3');
    expect(btn0.getAttribute('aria-label') || '').toContain('Рывок сет 1');
    expect(btn0.getAttribute('aria-label') || '').toContain('Прошлое значение');
    expect(parseFloat(btn0.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    // У Приседа истории нет → кнопки прошлого значения нет.
    expect(exerciseCard(container, 'back_squat').querySelector('[data-ss="set-prev-value"]')).toBeNull();

    fireEvent.click(btn0);
    expect((screen.getByLabelText('Вес: Рывок сет 1') as HTMLInputElement).value).toBe('82.5');
    expect((screen.getByLabelText('Повторы: Рывок сет 1') as HTMLInputElement).value).toBe('4');
    expect((screen.getByLabelText('RPE: Рывок сет 1') as HTMLInputElement).value).toBe('8');
    expect(historyStatus(container)).toBe('Подставлено из нед 1 · дн 1: 82.5×4');
    expect(localStorage.getItem(SESSION_LOG_KEY)).toBe(before);

    fireEvent.click(btn1);
    expect((screen.getByLabelText('Вес: Рывок сет 2') as HTMLInputElement).value).toBe('87.5');
    expect((screen.getByLabelText('Повторы: Рывок сет 2') as HTMLInputElement).value).toBe('3');
    expect((screen.getByLabelText('RPE: Рывок сет 2') as HTMLInputElement).value).toBe('9');

    // «Сделано» фиксирует значения из черновика (RPE 8, фактические 82.5×4 при цели 90×2).
    fireEvent.click(screen.getByRole('button', { name: 'Сделано: Рывок сет 1' }));
    const stored = storedLog();
    const cur = stored.find((e) => e.week === 2 && e.day === 1 && e.setIndex === 0 && e.exerciseId === 'snatch');
    expect(cur).toBeTruthy();
    expect(cur!.made).toBe(true);
    expect(cur!.actualWeightKg).toBe(82.5);
    expect(cur!.actualReps).toBe(4);
    expect(cur!.rpe).toBe(8);
    expect(cur!.targetWeightKg).toBe(90);
    expect(cur!.targetReps).toBe(2);
  });

  it('инлайн кнопка не перезаписывает занятый черновик', () => {
    seedLogs([prevLog({ setIndex: 0, actualWeightKg: 82.5, actualReps: 4, now: 1000 })]);
    const before = localStorage.getItem(SESSION_LOG_KEY);
    const { container } = render(<StrengthSessionRunner plan={planFixture()} initialWeek={2} initialDay={1} />);
    fireEvent.change(screen.getByLabelText('Вес: Рывок сет 1'), { target: { value: '100' } });
    const btn = container.querySelector(
      '[data-ss="exercise"][data-exercise-id="snatch"] [data-ss="set-row"][data-set-index="0"] [data-ss="set-prev-value"]',
    ) as HTMLButtonElement;
    fireEvent.click(btn);
    expect((screen.getByLabelText('Вес: Рывок сет 1') as HTMLInputElement).value).toBe('100');
    expect((screen.getByLabelText('Повторы: Рывок сет 1') as HTMLInputElement).value).toBe('2');
    expect((screen.getByLabelText('RPE: Рывок сет 1') as HTMLInputElement).value).toBe('');
    expect(historyStatus(container)).toBe('Слот уже заполнен — прошлое значение не перезаписано');
    expect(localStorage.getItem(SESSION_LOG_KEY)).toBe(before);
  });
});

describe('F-2: «↺ Все прошлые значения» на уровне сессии', () => {
  it('заполняет пустые черновики по слотам с источником (один и разные); в журнал не пишет', () => {
    // Один источник (нед 1 · дн 1): snatch set0 + set1.
    seedLogs([
      prevLog({ setIndex: 0, actualWeightKg: 82.5, actualReps: 4, rpe: 7, now: 1000 }),
      prevLog({ setIndex: 1, targetWeightKg: 85, actualWeightKg: 87.5, actualReps: 3, now: 1100 }),
    ]);
    const before = localStorage.getItem(SESSION_LOG_KEY);
    const first = render(<StrengthSessionRunner plan={planFixture()} initialWeek={2} initialDay={1} />);
    const sessionBtn = first.container.querySelector('[data-ss="fill-previous-session"]') as HTMLButtonElement;
    expect(sessionBtn).toBeTruthy();
    expect(sessionBtn.getAttribute('type')).toBe('button');
    expect(sessionBtn.getAttribute('aria-label')).toBe('Все прошлые значения');
    expect(sessionBtn.textContent || '').toContain('Все прошлые значения');
    expect(parseFloat(sessionBtn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    fireEvent.click(sessionBtn);
    expect((screen.getByLabelText('Вес: Рывок сет 1') as HTMLInputElement).value).toBe('82.5');
    expect((screen.getByLabelText('Повторы: Рывок сет 1') as HTMLInputElement).value).toBe('4');
    expect((screen.getByLabelText('RPE: Рывок сет 1') as HTMLInputElement).value).toBe('7');
    expect((screen.getByLabelText('Вес: Рывок сет 2') as HTMLInputElement).value).toBe('87.5');
    // Присед без истории — целевой вес не тронут.
    expect((screen.getByLabelText('Вес: Присед сет 1') as HTMLInputElement).value).toBe('125');
    expect(historyStatus(first.container)).toBe('Подставлено из прошлых записей: 2 слотов (нед 1 · дн 1)');
    expect(localStorage.getItem(SESSION_LOG_KEY)).toBe(before);
    first.unmount();
    cleanup();

    // Разные источники (set0 — нед 1 дн 1, set1 — нед 1 дн 2).
    localStorage.clear();
    seedLogs([
      prevLog({ setIndex: 0, actualWeightKg: 82.5, actualReps: 4, now: 1000 }),
      prevLog({
        week: 1,
        day: 2,
        setIndex: 1,
        targetWeightKg: 85,
        actualWeightKg: 87.5,
        actualReps: 3,
        date: '2026-12-16',
        now: 2000,
      }),
    ]);
    const mixed = render(<StrengthSessionRunner plan={planFixture()} initialWeek={2} initialDay={1} />);
    fireEvent.click(mixed.container.querySelector('[data-ss="fill-previous-session"]') as HTMLButtonElement);
    expect((screen.getByLabelText('Вес: Рывок сет 1') as HTMLInputElement).value).toBe('82.5');
    expect((screen.getByLabelText('Вес: Рывок сет 2') as HTMLInputElement).value).toBe('87.5');
    expect(historyStatus(mixed.container)).toBe(
      'Подставлено из прошлых записей: 2 слотов (из разных сессий: нед 1 · дн 1 и др.)',
    );
  });

  it('занятый черновик не трогается; нет истории / skipped / будущая сессия не подставляются', () => {
    seedLogs([
      prevLog({ setIndex: 0, actualWeightKg: 82.5, actualReps: 4, now: 1000 }),
      prevLog({ setIndex: 1, targetWeightKg: 85, actualWeightKg: 87.5, actualReps: 3, now: 1100 }),
    ]);
    const first = render(<StrengthSessionRunner plan={planFixture()} initialWeek={2} initialDay={1} />);
    fireEvent.change(screen.getByLabelText('Вес: Рывок сет 1'), { target: { value: '100' } });
    fireEvent.click(first.container.querySelector('[data-ss="fill-previous-session"]') as HTMLButtonElement);
    expect((screen.getByLabelText('Вес: Рывок сет 1') as HTMLInputElement).value).toBe('100');
    expect((screen.getByLabelText('Вес: Рывок сет 2') as HTMLInputElement).value).toBe('87.5');
    expect(historyStatus(first.container)).toBe(
      'Подставлено из прошлых записей: 1 слотов (нед 1 · дн 1) · занятые слоты не тронуты: 1',
    );
    first.unmount();
    cleanup();

    // Нет истории вообще → честный статус, целевые значения не меняются.
    localStorage.clear();
    const empty = render(<StrengthSessionRunner plan={planFixture()} initialWeek={2} initialDay={1} />);
    fireEvent.click(empty.container.querySelector('[data-ss="fill-previous-session"]') as HTMLButtonElement);
    expect(historyStatus(empty.container)).toBe('Нет прошлых успешных записей');
    expect((screen.getByLabelText('Вес: Рывок сет 1') as HTMLInputElement).value).toBe('90');
    empty.unmount();
    cleanup();

    // Текущая (w1d1) skipped и будущая (w2d1) записи не считаются прошлым для w1d1.
    localStorage.clear();
    seedLogs([
      makeSkippedSetLog({
        planId: PLAN_ID,
        week: 1,
        day: 1,
        sessionTag: 'snatch_day',
        exerciseId: 'snatch',
        exerciseName: 'Рывок',
        setIndex: 0,
        targetWeightKg: 80,
        targetReps: 3,
        date: '2026-12-15',
        now: 1000,
      }),
      prevLog({
        week: 2,
        day: 1,
        setIndex: 0,
        targetWeightKg: 90,
        targetReps: 2,
        actualWeightKg: 90,
        actualReps: 2,
        date: '2026-12-22',
        now: 2000,
      }),
    ]);
    const start = render(<StrengthSessionRunner plan={planFixture()} />);
    fireEvent.click(start.container.querySelector('[data-ss="fill-previous-session"]') as HTMLButtonElement);
    expect(historyStatus(start.container)).toBe('Нет прошлых успешных записей');
    expect((screen.getByLabelText('Вес: Рывок сет 1') as HTMLInputElement).value).toBe('80');
  });
});

describe('F-6: «⟳ Повторить тренировку»', () => {
  it('берёт одну последнюю по ts завершённую сессию строго раньше текущей; только успешные записи; пустые черновики; в журнал не пишет', () => {
    seedLogs([
      prevLog({ week: 1, day: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, now: 1000 }),
      // Последняя по ts сессия — нед 1 дн 2: set0 made 85×3 rpe 8, set1 skipped.
      prevLog({
        week: 1,
        day: 2,
        setIndex: 0,
        targetWeightKg: 85,
        actualWeightKg: 85,
        actualReps: 3,
        rpe: 8,
        date: '2026-12-16',
        now: 5000,
      }),
      makeSkippedSetLog({
        planId: PLAN_ID,
        week: 1,
        day: 2,
        sessionTag: 'clean_day',
        exerciseId: 'snatch',
        exerciseName: 'Рывок',
        setIndex: 1,
        targetWeightKg: 85,
        targetReps: 3,
        date: '2026-12-16',
        now: 5100,
      }),
    ]);
    const before = localStorage.getItem(SESSION_LOG_KEY);
    const { container } = render(<StrengthSessionRunner plan={planFixture()} initialWeek={2} initialDay={1} />);
    const btn = container.querySelector('[data-ss="repeat-workout"]') as HTMLButtonElement;
    expect(btn).toBeTruthy();
    expect(btn.getAttribute('type')).toBe('button');
    expect(btn.getAttribute('aria-label')).toBe('Повторить тренировку');
    expect(btn.textContent || '').toContain('Повторить тренировку');
    expect(parseFloat(btn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);

    fireEvent.click(btn);
    // set0 из нед 1 дн 2; set1 там был skipped → не повторяется (остаётся цель 95×2); Присед не тронут.
    expect((screen.getByLabelText('Вес: Рывок сет 1') as HTMLInputElement).value).toBe('85');
    expect((screen.getByLabelText('Повторы: Рывок сет 1') as HTMLInputElement).value).toBe('3');
    expect((screen.getByLabelText('RPE: Рывок сет 1') as HTMLInputElement).value).toBe('8');
    expect((screen.getByLabelText('Вес: Рывок сет 2') as HTMLInputElement).value).toBe('95');
    expect((screen.getByLabelText('Вес: Присед сет 1') as HTMLInputElement).value).toBe('125');
    expect(historyStatus(container)).toBe('Повторено из нед 1 · дн 2: 1 слотов');
    expect(localStorage.getItem(SESSION_LOG_KEY)).toBe(before);
  });

  it('выбор сессии по max ts (не по номеру дня), занятые слоты не перезаписываются, отсутствие истории — честный статус', () => {
    seedLogs([
      // Нед 1 дн 1 — более поздний ts, чем нед 1 дн 2 → выбирается именно она.
      prevLog({ week: 1, day: 1, setIndex: 0, actualWeightKg: 70, actualReps: 3, now: 9000 }),
      prevLog({
        week: 1,
        day: 2,
        setIndex: 0,
        targetWeightKg: 85,
        actualWeightKg: 85,
        actualReps: 3,
        date: '2026-12-16',
        now: 1000,
      }),
    ]);
    const first = render(<StrengthSessionRunner plan={planFixture()} initialWeek={2} initialDay={1} />);
    fireEvent.click(first.container.querySelector('[data-ss="repeat-workout"]') as HTMLButtonElement);
    expect((screen.getByLabelText('Вес: Рывок сет 1') as HTMLInputElement).value).toBe('70');
    expect(historyStatus(first.container)).toBe('Повторено из нед 1 · дн 1: 1 слотов');
    first.unmount();
    cleanup();

    // Занятый черновик не тронут, промах (made:false) не повторяется.
    localStorage.clear();
    seedLogs([
      prevLog({
        week: 1,
        day: 2,
        setIndex: 0,
        targetWeightKg: 85,
        actualWeightKg: 85,
        actualReps: 3,
        rpe: 8,
        date: '2026-12-16',
        now: 5000,
      }),
      prevLog({
        week: 1,
        day: 2,
        setIndex: 1,
        targetWeightKg: 85,
        targetReps: 2,
        actualWeightKg: 88,
        actualReps: 2,
        rpe: 9,
        date: '2026-12-16',
        now: 5100,
      }),
      prevLog({
        week: 1,
        day: 2,
        sessionTag: 'clean_day',
        exerciseId: 'back_squat',
        exerciseName: 'Присед',
        setIndex: 0,
        targetWeightKg: 120,
        targetReps: 5,
        actualWeightKg: 110,
        actualReps: 2,
        markedMiss: true,
        date: '2026-12-16',
        now: 5200,
      }),
    ]);
    const before = localStorage.getItem(SESSION_LOG_KEY);
    const second = render(<StrengthSessionRunner plan={planFixture()} initialWeek={2} initialDay={1} />);
    fireEvent.change(screen.getByLabelText('Вес: Рывок сет 1'), { target: { value: '100' } });
    fireEvent.click(second.container.querySelector('[data-ss="repeat-workout"]') as HTMLButtonElement);
    expect((screen.getByLabelText('Вес: Рывок сет 1') as HTMLInputElement).value).toBe('100');
    expect((screen.getByLabelText('Вес: Рывок сет 2') as HTMLInputElement).value).toBe('88');
    expect((screen.getByLabelText('Повторы: Рывок сет 2') as HTMLInputElement).value).toBe('2');
    expect((screen.getByLabelText('RPE: Рывок сет 2') as HTMLInputElement).value).toBe('9');
    // Промах Приседа (made:false) не повторяется — цель 125.
    expect((screen.getByLabelText('Вес: Присед сет 1') as HTMLInputElement).value).toBe('125');
    expect(historyStatus(second.container)).toBe('Повторено из нед 1 · дн 2: 1 слотов · занятые слоты не тронуты: 1');
    expect(localStorage.getItem(SESSION_LOG_KEY)).toBe(before);
    second.unmount();
    cleanup();

    // Нет прошлой тренировки (текущая и будущая не в счёт) → честный статус.
    localStorage.clear();
    seedLogs([
      prevLog({ week: 1, day: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, now: 1000 }),
      prevLog({
        week: 2,
        day: 1,
        setIndex: 0,
        targetWeightKg: 90,
        targetReps: 2,
        actualWeightKg: 90,
        actualReps: 2,
        date: '2026-12-22',
        now: 2000,
      }),
    ]);
    const none = render(<StrengthSessionRunner plan={planFixture()} />);
    fireEvent.click(none.container.querySelector('[data-ss="repeat-workout"]') as HTMLButtonElement);
    expect(historyStatus(none.container)).toBe('Нет предыдущей тренировки для повтора');
    expect((screen.getByLabelText('Вес: Рывок сет 1') as HTMLInputElement).value).toBe('80');
  });
});

describe('B-18: «Перезаписать из прошлого»', () => {
  it('кнопка появляется при истории и занятом черновике; заменяет черновики; обычная fill-previous-ex занятые не трогает', () => {
    seedLogs([
      prevLog({ setIndex: 0, actualWeightKg: 82.5, actualReps: 4, now: 1000 }),
      prevLog({ setIndex: 1, targetWeightKg: 85, actualWeightKg: 87.5, actualReps: 3, now: 2000 }),
    ]);
    const before = localStorage.getItem(SESSION_LOG_KEY);
    const { container } = render(<StrengthSessionRunner plan={planFixture()} initialWeek={2} initialDay={1} />);
    const card = exerciseCard(container, 'snatch');
    // Без занятых черновиков кнопки перезаписи нет (обычной fill-previous-ex достаточно).
    expect(card.querySelector('[data-ss="fill-previous-ex-overwrite"]')).toBeNull();

    fireEvent.change(screen.getByLabelText('Вес: Рывок сет 2'), { target: { value: '100' } });
    const overwrite = card.querySelector('[data-ss="fill-previous-ex-overwrite"]') as HTMLButtonElement;
    expect(overwrite).toBeTruthy();
    expect(overwrite.getAttribute('type')).toBe('button');
    expect(overwrite.getAttribute('aria-label') || '').toContain('Рывок');
    expect(overwrite.textContent || '').toContain('Перезаписать из прошлого');
    expect(parseFloat(overwrite.style.minHeight || '0')).toBeGreaterThanOrEqual(44);

    fireEvent.click(overwrite);
    expect((screen.getByLabelText('Вес: Рывок сет 1') as HTMLInputElement).value).toBe('82.5');
    expect((screen.getByLabelText('Повторы: Рывок сет 1') as HTMLInputElement).value).toBe('4');
    // Занятый черновик set 2 заменён прошлым значением 87.5×3 (а не 100/2).
    expect((screen.getByLabelText('Вес: Рывок сет 2') as HTMLInputElement).value).toBe('87.5');
    expect((screen.getByLabelText('Повторы: Рывок сет 2') as HTMLInputElement).value).toBe('3');
    expect(historyStatus(container)).toBe(
      'Перезаписано из нед 1 · дн 1: 82.5×4, 87.5×3 · перезаписано: 1, заполнено пустых: 1',
    );
    expect(localStorage.getItem(SESSION_LOG_KEY)).toBe(before);

    // Обычная «Прошлые значения» по-прежнему не трогает занятый черновик.
    fireEvent.change(screen.getByLabelText('Вес: Рывок сет 2'), { target: { value: '100' } });
    fireEvent.click(card.querySelector('[data-ss="fill-previous-ex"]') as HTMLButtonElement);
    expect((screen.getByLabelText('Вес: Рывок сет 2') as HTMLInputElement).value).toBe('100');
    expect((screen.getByLabelText('Повторы: Рывок сет 2') as HTMLInputElement).value).toBe('3');
    expect(historyStatus(container)).toBe('Слоты уже заполнены — прошлые значения не перезаписаны');
    expect(localStorage.getItem(SESSION_LOG_KEY)).toBe(before);
  });
});

describe('F-3: заметки упражнения и сессии', () => {
  it('заметка упражнения: kit-input с a11y/44px; «Сделано» пишет trimmed note; пустая не добавляет поле', () => {
    const { container } = render(<StrengthSessionRunner plan={planFixture()} />);
    const noteInput = screen.getByLabelText('Заметка к упражнению: Рывок') as HTMLInputElement;
    expect(noteInput.getAttribute('data-ss')).toBe('exercise-note');
    expect(noteInput.type).toBe('text');
    expect(noteInput.getAttribute('autocomplete')).toBe('off');
    expect(noteInput.getAttribute('placeholder')).toBe('Заметка к упражнению…');
    expect(noteInput.getAttribute('maxlength')).toBe('200');
    expect(parseFloat(noteInput.style.minHeight || '0')).toBeGreaterThanOrEqual(44);

    fireEvent.change(noteInput, { target: { value: '  держим спину  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сделано: Рывок сет 1' }));
    let stored = storedLog();
    expect(stored).toHaveLength(1);
    expect(stored[0].note).toBe('держим спину');
    // Заметка упражнения сопровождает и следующие сеты того же упражнения.
    fireEvent.click(screen.getByRole('button', { name: 'Сделано: Рывок сет 2' }));
    stored = storedLog();
    expect(stored).toHaveLength(2);
    expect(stored.every((e) => e.note === 'держим спину')).toBe(true);
    // У другого упражнения заметки нет.
    fireEvent.click(screen.getByRole('button', { name: 'Сделано: Присед сет 1' }));
    stored = storedLog();
    const squat = stored.find((e) => e.exerciseId === 'back_squat')!;
    expect('note' in squat).toBe(false);
    cleanup();

    // Пустая/пробельная заметка не добавляет поле note в запись.
    localStorage.clear();
    render(<StrengthSessionRunner plan={planFixture()} />);
    fireEvent.change(screen.getByLabelText('Заметка к упражнению: Рывок'), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сделано: Рывок сет 1' }));
    const emptyStored = storedLog();
    expect(emptyStored).toHaveLength(1);
    expect('note' in emptyStored[0]).toBe(false);
  });

  it('заметка упражнения предзаполняется из последней записи лога этого упражнения текущей сессии', () => {
    seedLogs([
      makeSetLog({
        planId: PLAN_ID,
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
        note: 'держим спину',
        date: '2026-12-15',
        now: 1000,
      }),
    ]);
    render(<StrengthSessionRunner plan={planFixture()} />);
    expect((screen.getByLabelText('Заметка к упражнению: Рывок') as HTMLInputElement).value).toBe('держим спину');
    expect((screen.getByLabelText('Заметка к упражнению: Присед') as HTMLInputElement).value).toBe('');
    // Запись следующего сета без правок заметки несёт предзаполненный note.
    fireEvent.click(screen.getByRole('button', { name: 'Сделано: Рывок сет 2' }));
    const stored = storedLog();
    const set1 = stored.find((e) => e.week === 1 && e.day === 1 && e.setIndex === 1 && e.exerciseId === 'snatch')!;
    expect(set1.note).toBe('держим спину');
  });

  it('заметка сессии: сохраняется в he_ss_session_notes_v1 (planId|date|week|day), читается после remount, пустая удаляет запись', () => {
    const first = render(<StrengthSessionRunner plan={planFixture()} />);
    const ta = screen.getByLabelText('Заметка к сессии') as HTMLTextAreaElement;
    expect(ta.getAttribute('data-ss')).toBe('session-note');
    expect(ta.getAttribute('maxlength')).toBe('280');
    fireEvent.change(ta, { target: { value: '  спина устала  ' } });
    const raw = JSON.parse(localStorage.getItem(SESSION_NOTES_KEY) || '{}');
    const key = `${PLAN_ID}|2026-12-15|1|1`;
    expect(raw[key]).toBe('спина устала');
    first.unmount();
    cleanup();

    const second = render(<StrengthSessionRunner plan={planFixture()} />);
    const ta2 = screen.getByLabelText('Заметка к сессии') as HTMLTextAreaElement;
    expect(ta2.value).toBe('спина устала');
    // Пустая заметка удаляет запись, а не хранит пустой шум.
    fireEvent.change(ta2, { target: { value: '   ' } });
    const raw2 = JSON.parse(localStorage.getItem(SESSION_NOTES_KEY) || '{}');
    expect(key in raw2).toBe(false);
  });

  it('квота при сохранении заметки сессии → честная ошибка, значение не притворяется сохранённым', () => {
    const { container } = render(<StrengthSessionRunner plan={planFixture()} />);
    const ta = screen.getByLabelText('Заметка к сессии') as HTMLTextAreaElement;
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      fireEvent.change(ta, { target: { value: 'не влезет' } });
      const err = container.querySelector('[data-ss="session-note-error"]');
      expect(err).toBeTruthy();
      expect(err!.textContent || '').toContain('Не удалось сохранить заметку сессии');
      expect(localStorage.getItem(SESSION_NOTES_KEY)).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });

  it('copy-report содержит заметку упражнения и заметку сессии', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const origClipboard = (navigator as any).clipboard;
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
      writable: true,
    });
    try {
      const { container } = render(<StrengthSessionRunner plan={planFixture()} />);
      fireEvent.change(screen.getByLabelText('Заметка к сессии'), { target: { value: 'спина устала' } });
      fireEvent.change(screen.getByLabelText('Заметка к упражнению: Рывок'), { target: { value: 'сорвал проводку' } });
      fireEvent.click(screen.getByRole('button', { name: 'Сделано: Рывок сет 1' }));

      const heads = Array.from(container.querySelectorAll('button.ss-sec-head')) as HTMLButtonElement[];
      const reportHead = heads.find((h) => (h.textContent || '').includes('Отчёт цикла'));
      expect(reportHead).toBeTruthy();
      fireEvent.click(reportHead!);
      fireEvent.click(screen.getByRole('button', { name: 'Копировать отчёт' }));
      await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
      const text = writeText.mock.calls[0][0] as string;
      expect(text).toContain('Отчёт цикла');
      expect(text).toContain('Заметка: Рывок (нед 1 · дн 1) — сорвал проводку');
      expect(text).toContain('Заметка сессии: нед 1 · дн 1 — спина устала');
    } finally {
      Object.defineProperty(navigator, 'clipboard', {
        value: origClipboard,
        configurable: true,
        writable: true,
      });
    }
  });
});
