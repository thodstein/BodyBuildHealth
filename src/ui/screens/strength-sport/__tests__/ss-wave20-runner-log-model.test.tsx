/**
 * ss-wave20-runner-log-model.test.tsx — модель лога v3 в UI раннера (волна 20):
 * B-3 «⏭ Пропустить» в missing-sets (skipped:true, квота/pending/undo, счётчик/статус,
 * skipped не подставляется как прошлое) и B-4 occurrence для дублей exerciseId
 * («Сделано»/«Промах»/«Пропустить» второй карточки не задевают первую; legacy-логи без
 * occurrence читаются как первое вхождение; история/прошлые значения матчатся по occurrence).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrengthSessionRunner } from '../StrengthSessionRunner';
import {
  SESSION_LOG_KEY,
  makeSetLog,
  makeSkippedSetLog,
  type SSessionSetLog,
} from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

const PLAN_ID = 'ui-plan-w20';
const DUP_PLAN_ID = 'ui-dup-w20';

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
                weight: 125,
                workSets: [{ reps: 3, rir: 1, weight: 125, restSeconds: 180 }],
              },
            ],
          },
        ],
      },
    ],
  } as unknown as StrengthSportPlan;
}

/** План с двумя карточками back_squat в одном дне (occurrence 0: 2 сета; occurrence 1: 1 сет) + snatch. */
function dupPlanFixture(): StrengthSportPlan {
  const exercises = () => [
    {
      id: 'back_squat',
      name: 'Присед',
      group: 'legs',
      pattern: 'squat',
      role: 'accessory',
      character: 'тяж',
      sets: 2,
      reps: '5',
      rir: 2,
      weight: 100,
      workSets: [
        { reps: 5, rir: 2, weight: 100, restSeconds: 120 },
        { reps: 5, rir: 2, weight: 105, restSeconds: 120 },
      ],
    },
    {
      id: 'back_squat',
      name: 'Присед (2)',
      group: 'legs',
      pattern: 'squat',
      role: 'accessory',
      character: 'тяж',
      sets: 1,
      reps: '3',
      rir: 2,
      weight: 110,
      workSets: [{ reps: 3, rir: 2, weight: 110, restSeconds: 120 }],
    },
    {
      id: 'snatch',
      name: 'Рывок',
      group: 'olympic',
      pattern: 'snatch',
      role: 'primary',
      character: 'тяж',
      sets: 1,
      reps: '3',
      rir: 2,
      weight: 80,
      workSets: [{ reps: 3, rir: 2, weight: 80, restSeconds: 90 }],
    },
  ];
  return {
    id: DUP_PLAN_ID,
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
      daysPerWeek: 1,
      workMax: {},
      sex: 'male',
    },
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        sessions: [{ day: 1, week: 1, sessionTag: 'snatch_day', character: 'тяж', exercises: exercises() }],
      },
      {
        week: 2,
        phase: 'intensification',
        sessions: [{ day: 1, week: 2, sessionTag: 'snatch_day', character: 'тяж', exercises: exercises() }],
      },
    ],
  } as unknown as StrengthSportPlan;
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

function missingRow(
  container: HTMLElement,
  exerciseId: string,
  setIndex: number,
  occurrence?: number,
): HTMLElement | null {
  const base = `[data-ss="missing-set-row"][data-exercise-id="${exerciseId}"][data-set-index="${setIndex}"]`;
  const selector = occurrence === undefined ? base : `${base}[data-occurrence="${occurrence}"]`;
  return container.querySelector(selector) as HTMLElement | null;
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('StrengthSessionRunner: B-3 «⏭ Пропустить» в missing-sets', () => {
  it('пишет skipped:true (made:false, actual*=0) в localStorage, закрывает слот/счётчик/статус, undo откатывает', () => {
    const onLogChange = vi.fn();
    const { container } = render(<StrengthSessionRunner plan={planFixture()} onLogChange={onLogChange} />);
    const row = missingRow(container, 'snatch', 0)!;
    expect(row).toBeTruthy();
    const btn = row.querySelector('[data-ss="skip-missed-set"]') as HTMLButtonElement;
    expect(btn).toBeTruthy();
    expect(btn.getAttribute('type')).toBe('button');
    expect(btn.getAttribute('aria-label')).toContain('Пропустить');
    expect(btn.getAttribute('aria-label')).toContain('Рывок сет 1');
    expect(btn.textContent || '').toContain('Пропустить');
    expect(parseFloat(btn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);

    fireEvent.click(btn);
    const stored = storedLog();
    expect(stored).toHaveLength(1);
    const e = stored[0];
    expect(e.skipped).toBe(true);
    expect(e.made).toBe(false);
    expect(e.actualWeightKg).toBe(0);
    expect(e.actualReps).toBe(0);
    expect(e.missedReps).toBe(0);
    expect(e.targetWeightKg).toBe(80);
    expect(e.targetReps).toBe(3);
    expect(e.planId).toBe(PLAN_ID);
    expect(e.week).toBe(1);
    expect(e.day).toBe(1);
    expect(e.exerciseId).toBe('snatch');
    expect(e.setIndex).toBe(0);
    expect(e.id).toBeTruthy();
    expect(e.ts).toBeGreaterThan(0);
    expect(e.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    // Слот закрыт (не «missing»), счётчик/блок обновились.
    expect(container.querySelector('[data-ss="missing-count"]')!.textContent || '').toBe(
      'В журнале отмечено 1 из 4 плановых сетов · не отмечено 3',
    );
    expect(container.querySelectorAll('[data-ss="missing-set-row"]')).toHaveLength(3);
    expect(missingRow(container, 'snatch', 0)).toBeNull();

    // Статус сета в сетке — пропущено (не «промах»).
    const status = container.querySelector('[data-ss="set-status"]') as HTMLElement;
    expect(status).toBeTruthy();
    expect(status.getAttribute('data-status')).toBe('skipped');
    expect(status.textContent || '').toContain('пропущено');

    // Сводка/аналитика: пропуск не попытка — нет e1RM/объёма, счётчик skipped виден.
    const summaryText = container.querySelector('[data-ss="session-summary"]')!.textContent || '';
    expect(summaryText).toContain('0/1'); // сделано 0 из 1 закрытого слота
    expect(summaryText).toContain('пропущено 1');
    expect(container.querySelector('[data-ss="summary-e1rm"]')).toBeNull();
    expect(container.querySelector('[data-ss="summary-empty"]')).toBeTruthy();
    const analyticsText = container.querySelector('[data-runner-analytics-total]')!.textContent || '';
    expect(analyticsText).toContain('Сделано 0/0');
    expect(analyticsText).toContain('пропущено 1');
    expect(onLogChange).toHaveBeenCalledWith('recorded');

    // Undo откатывает пропуск.
    const undo = container.querySelector('[data-runner-undo]') as HTMLButtonElement;
    expect(undo.disabled).toBe(false);
    fireEvent.click(undo);
    expect(storedLog()).toHaveLength(0);
    expect(container.querySelector('[data-ss="missing-count"]')!.textContent || '').toBe(
      'В журнале отмечено 0 из 4 плановых сетов · не отмечено 4',
    );
    expect(container.querySelector('[data-ss="set-status"]')).toBeNull();
    expect(undo.disabled).toBe(true);
    expect(onLogChange).toHaveBeenLastCalledWith('undone');
  });

  it('квота при пропуске: честная ошибка, storage пуст, pending снимается undo без записи', () => {
    const onLogChange = vi.fn();
    const { container } = render(<StrengthSessionRunner plan={planFixture()} onLogChange={onLogChange} />);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      const row = missingRow(container, 'snatch', 0)!;
      fireEvent.click(row.querySelector('[data-ss="skip-missed-set"]') as HTMLButtonElement);
      const err = container.querySelector('[data-runner-save-error]');
      expect(err).toBeTruthy();
      expect(err!.textContent || '').toContain('Не сохранено локально');
      expect(storedLog()).toHaveLength(0);
      expect(container.querySelector('[data-ss="missing-count"]')!.textContent || '').toBe(
        'В журнале отмечено 0 из 4 плановых сетов · не отмечено 4',
      );
      expect(onLogChange).not.toHaveBeenCalled();
      const undo = container.querySelector('[data-runner-undo]') as HTMLButtonElement;
      expect(undo.disabled).toBe(false);
      fireEvent.click(undo);
      expect(container.querySelector('[data-runner-save-error]')).toBeNull();
      expect(storedLog()).toHaveLength(0);
      expect(container.querySelector('[data-ss="missing-count"]')!.textContent || '').toBe(
        'В журнале отмечено 0 из 4 плановых сетов · не отмечено 4',
      );
      expect(undo.disabled).toBe(true);
      expect(container.querySelector('[data-runner-undo-msg]')!.textContent || '').toContain('Сет отменён: Рывок');
    } finally {
      spy.mockRestore();
    }
  });

  it('skipped в прошлой неделе не подставляется как прошлые значения; смешанная история — только успешные сеты', () => {
    const skipSnatch0 = makeSkippedSetLog({
      planId: PLAN_ID,
      week: 1,
      day: 1,
      sessionTag: 'snatch_day',
      exerciseId: 'snatch',
      exerciseName: 'Рывок',
      setIndex: 0,
      targetWeightKg: 80,
      targetReps: 3,
      date: '2026-12-01',
      now: 1000,
    });
    const skipSquat = makeSkippedSetLog({
      planId: PLAN_ID,
      week: 1,
      day: 1,
      sessionTag: 'snatch_day',
      exerciseId: 'back_squat',
      exerciseName: 'Присед',
      setIndex: 0,
      targetWeightKg: 120,
      targetReps: 5,
      date: '2026-12-01',
      now: 1100,
    });
    seedLogs([skipSnatch0, skipSquat]);
    const first = render(<StrengthSessionRunner plan={planFixture()} initialWeek={2} initialDay={1} />);
    const snatchBtn = first.container.querySelector(
      '[data-ss="exercise"][data-exercise-id="snatch"] [data-ss="fill-previous-ex"]',
    ) as HTMLButtonElement;
    expect(snatchBtn.disabled).toBe(true);
    expect(snatchBtn.getAttribute('title')).toBe('Нет прошлых записей по этому упражнению');
    const row0 = missingRow(first.container, 'snatch', 0)!;
    const fill0 = row0.querySelector('[data-ss="fill-previous-set"]') as HTMLButtonElement;
    expect(fill0.disabled).toBe(true);
    first.unmount();
    cleanup();

    // Смешанная история: set0 skipped, set1 made (87.5×3) → подставляется только set1.
    const madeSnatch1 = makeSetLog({
      planId: PLAN_ID,
      week: 1,
      day: 1,
      sessionTag: 'snatch_day',
      exerciseId: 'snatch',
      exerciseName: 'Рывок',
      setIndex: 1,
      targetWeightKg: 85,
      targetReps: 3,
      actualWeightKg: 87.5,
      actualReps: 3,
      date: '2026-12-01',
      now: 2000,
    });
    seedLogs([skipSnatch0, madeSnatch1]);
    const second = render(<StrengthSessionRunner plan={planFixture()} initialWeek={2} initialDay={1} />);
    const btn = second.container.querySelector(
      '[data-ss="exercise"][data-exercise-id="snatch"] [data-ss="fill-previous-ex"]',
    ) as HTMLButtonElement;
    expect(btn.disabled).toBe(false);
    fireEvent.click(btn);
    // set0 (прошлый skipped) остаётся целевым 90×2, set1 получает 87.5×3.
    expect((screen.getByLabelText('Вес: Рывок сет 1') as HTMLInputElement).value).toBe('90');
    expect((screen.getByLabelText('Вес: Рывок сет 2') as HTMLInputElement).value).toBe('87.5');
    expect((screen.getByLabelText('Повторы: Рывок сет 2') as HTMLInputElement).value).toBe('3');
    const rowSet0 = missingRow(second.container, 'snatch', 0)!;
    expect((rowSet0.querySelector('[data-ss="fill-previous-set"]') as HTMLButtonElement).disabled).toBe(true);
    const rowSet1 = missingRow(second.container, 'snatch', 1)!;
    expect((rowSet1.querySelector('[data-ss="fill-previous-set"]') as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('StrengthSessionRunner: B-4 дубли exerciseId по occurrence', () => {
  it('«Сделано»/«Промах»/«Пропустить» на второй карточке пишут occurrence и не задевают первую; undo — последнюю', () => {
    const { container } = render(<StrengthSessionRunner plan={dupPlanFixture()} />);
    const cards = () =>
      Array.from(container.querySelectorAll('[data-ss="exercise"][data-exercise-id="back_squat"]')) as HTMLElement[];
    expect(cards()).toHaveLength(2);
    expect(cards().map((c) => c.getAttribute('data-occurrence'))).toEqual(['0', '1']);
    expect(container.querySelector('[data-ss="missing-count"]')!.textContent || '').toBe(
      'В журнале отмечено 0 из 4 плановых сетов · не отмечено 4',
    );
    expect(container.querySelectorAll('[data-ss="missing-set-row"]')).toHaveLength(4);
    expect(
      container.querySelectorAll('[data-ss="missing-set-row"][data-exercise-id="back_squat"][data-occurrence="0"]'),
    ).toHaveLength(2);
    expect(
      container.querySelectorAll('[data-ss="missing-set-row"][data-exercise-id="back_squat"][data-occurrence="1"]'),
    ).toHaveLength(1);

    // «Сделано» на второй карточке (Присед (2), сет 1) → occurrence: 1, слот первой карточки не тронут.
    fireEvent.click(screen.getByRole('button', { name: 'Сделано: Присед (2) сет 1' }));
    let stored = storedLog();
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      exerciseId: 'back_squat',
      setIndex: 0,
      occurrence: 1,
      made: true,
      actualWeightKg: 110,
      actualReps: 3,
    });
    expect(stored[0].id).toContain('#1');
    expect(cards()[0].querySelector('[data-ss="set-status"]')).toBeNull();
    expect(cards()[1].querySelector('[data-ss="set-status"]')?.getAttribute('data-status')).toBe('made');
    expect(container.querySelector('[data-ss="missing-count"]')!.textContent || '').toBe(
      'В журнале отмечено 1 из 4 плановых сетов · не отмечено 3',
    );
    expect(
      container.querySelectorAll('[data-ss="missing-set-row"][data-exercise-id="back_squat"][data-occurrence="1"]'),
    ).toHaveLength(0);
    expect(
      container.querySelectorAll('[data-ss="missing-set-row"][data-exercise-id="back_squat"][data-occurrence="0"]'),
    ).toHaveLength(2);

    // «Промах» на первой карточке (сет 2): своя запись occ 0, запись occ 1 не перезаписана.
    fireEvent.click(screen.getByRole('button', { name: 'Промах: Присед сет 2' }));
    stored = storedLog();
    expect(stored).toHaveLength(2);
    const occ1 = stored.find((e) => e.occurrence === 1)!;
    expect(occ1.made).toBe(true);
    expect(occ1.actualWeightKg).toBe(110);
    const occ0Set1 = stored.find((e) => (e.occurrence ?? 0) === 0 && e.setIndex === 1)!;
    expect(occ0Set1.made).toBe(false);
    expect(occ0Set1.actualWeightKg).toBe(105);
    expect(occ0Set1.actualReps).toBe(4);
    expect(cards()[1].querySelector('[data-ss="set-status"]')?.getAttribute('data-status')).toBe('made');
    expect(
      cards()[0]
        .querySelector('[data-ss="set-row"][data-set-index="1"] [data-ss="set-status"]')
        ?.getAttribute('data-status'),
    ).toBe('miss');

    // «Пропустить» на первой карточке (сет 1): occurrence 0, остальные записи целы.
    const rowOcc0Set0 = missingRow(container, 'back_squat', 0, 0)!;
    fireEvent.click(rowOcc0Set0.querySelector('[data-ss="skip-missed-set"]') as HTMLButtonElement);
    stored = storedLog();
    expect(stored).toHaveLength(3);
    const occ0Set0 = stored.find((e) => (e.occurrence ?? 0) === 0 && e.setIndex === 0)!;
    expect(occ0Set0.skipped).toBe(true);
    expect(occ0Set0.made).toBe(false);
    expect(occ0Set0.actualWeightKg).toBe(0);
    expect(occ0Set0.actualReps).toBe(0);
    expect(stored.find((e) => e.occurrence === 1)!.made).toBe(true);
    expect(stored.find((e) => (e.occurrence ?? 0) === 0 && e.setIndex === 1)!.made).toBe(false);
    expect(container.querySelector('[data-ss="missing-count"]')!.textContent || '').toBe(
      'В журнале отмечено 3 из 4 плановых сетов · не отмечено 1',
    );
    expect(
      cards()[0]
        .querySelector('[data-ss="set-row"][data-set-index="0"] [data-ss="set-status"]')
        ?.getAttribute('data-status'),
    ).toBe('skipped');

    // Undo снимает последнюю запись (пропуск occ0 set0), две предыдущие остаются.
    fireEvent.click(container.querySelector('[data-runner-undo]') as HTMLButtonElement);
    stored = storedLog();
    expect(stored).toHaveLength(2);
    expect(stored.some((e) => e.skipped === true)).toBe(false);
    expect(container.querySelector('[data-ss="missing-count"]')!.textContent || '').toBe(
      'В журнале отмечено 2 из 4 плановых сетов · не отмечено 2',
    );
  });

  it('старый лог без occurrence читается как первая карточка; «Сделано» второй не перезаписывает его', () => {
    const legacy = makeSetLog({
      planId: DUP_PLAN_ID,
      week: 1,
      day: 1,
      sessionTag: 'snatch_day',
      exerciseId: 'back_squat',
      exerciseName: 'Присед',
      setIndex: 0,
      targetWeightKg: 100,
      targetReps: 5,
      actualWeightKg: 98,
      actualReps: 5,
      date: '2026-12-01',
      now: 1000,
    });
    expect('occurrence' in legacy).toBe(false);
    seedLogs([legacy]);
    const { container } = render(<StrengthSessionRunner plan={dupPlanFixture()} />);
    const cards = Array.from(
      container.querySelectorAll('[data-ss="exercise"][data-exercise-id="back_squat"]'),
    ) as HTMLElement[];
    expect(cards).toHaveLength(2);
    expect(cards[0].querySelector('[data-ss="set-status"]')?.getAttribute('data-status')).toBe('made');
    expect(cards[0].querySelector('[data-ss="set-status"]')!.textContent || '').toContain('сделано 98×5');
    expect(cards[1].querySelector('[data-ss="set-status"]')).toBeNull();
    expect(container.querySelector('[data-ss="missing-count"]')!.textContent || '').toBe(
      'В журнале отмечено 1 из 4 плановых сетов · не отмечено 3',
    );
    expect(missingRow(container, 'back_squat', 0, 1)).toBeTruthy();
    expect(missingRow(container, 'back_squat', 0, 0)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Сделано: Присед (2) сет 1' }));
    const stored = storedLog();
    expect(stored).toHaveLength(2);
    const legacyAfter = stored.find((e) => e.id === legacy.id)!;
    expect(legacyAfter.exerciseId).toBe('back_squat');
    expect(legacyAfter.actualWeightKg).toBe(98);
    expect(legacyAfter.made).toBe(true);
    expect(legacyAfter.occurrence).toBeUndefined();
    const occ1 = stored.find((e) => e.occurrence === 1)!;
    expect(occ1).toMatchObject({ exerciseId: 'back_squat', setIndex: 0, made: true, actualWeightKg: 110 });
    expect(cards[0].querySelector('[data-ss="set-status"]')!.textContent || '').toContain('сделано 98×5');
    expect(cards[1].querySelector('[data-ss="set-status"]')!.textContent || '').toContain('сделано 110×3');
    expect(container.querySelector('[data-ss="missing-count"]')!.textContent || '').toBe(
      'В журнале отмечено 2 из 4 плановых сетов · не отмечено 2',
    );
  });

  it('прошлые значения/«Прошлое» для дублей матчатся по occurrence; legacy-история = первое вхождение', () => {
    const prevOcc0 = makeSetLog({
      planId: DUP_PLAN_ID,
      week: 1,
      day: 1,
      sessionTag: 'snatch_day',
      exerciseId: 'back_squat',
      exerciseName: 'Присед',
      setIndex: 0,
      targetWeightKg: 100,
      targetReps: 5,
      actualWeightKg: 100,
      actualReps: 5,
      date: '2026-12-01',
      now: 1000,
    });
    const prevOcc1 = makeSetLog({
      planId: DUP_PLAN_ID,
      week: 1,
      day: 1,
      sessionTag: 'snatch_day',
      exerciseId: 'back_squat',
      exerciseName: 'Присед (2)',
      setIndex: 0,
      occurrence: 1,
      targetWeightKg: 110,
      targetReps: 3,
      actualWeightKg: 112.5,
      actualReps: 3,
      date: '2026-12-01',
      now: 2000,
    });
    seedLogs([prevOcc0, prevOcc1]);
    const first = render(<StrengthSessionRunner plan={dupPlanFixture()} initialWeek={2} initialDay={1} />);
    const cards = Array.from(
      first.container.querySelectorAll('[data-ss="exercise"][data-exercise-id="back_squat"]'),
    ) as HTMLElement[];
    const btn0 = cards[0].querySelector('[data-ss="fill-previous-ex"]') as HTMLButtonElement;
    const btn1 = cards[1].querySelector('[data-ss="fill-previous-ex"]') as HTMLButtonElement;
    expect(btn0.disabled).toBe(false);
    expect(btn1.disabled).toBe(false);
    fireEvent.click(btn0);
    fireEvent.click(btn1);
    expect((screen.getByLabelText('Вес: Присед сет 1') as HTMLInputElement).value).toBe('100');
    expect((screen.getByLabelText('Вес: Присед (2) сет 1') as HTMLInputElement).value).toBe('112.5');
    expect((screen.getByLabelText('Повторы: Присед (2) сет 1') as HTMLInputElement).value).toBe('3');

    // «Прошлое» в строках missing: occ0 set0 — из occ0 (100×5), occ0 set1 — нет, occ1 set0 — из occ1 (112.5×3), snatch — нет.
    const rowOcc0Set0 = missingRow(first.container, 'back_squat', 0, 0)!;
    expect((rowOcc0Set0.querySelector('[data-ss="fill-previous-set"]') as HTMLButtonElement).disabled).toBe(false);
    const rowOcc0Set1 = missingRow(first.container, 'back_squat', 1, 0)!;
    expect((rowOcc0Set1.querySelector('[data-ss="fill-previous-set"]') as HTMLButtonElement).disabled).toBe(true);
    const rowOcc1Set0 = missingRow(first.container, 'back_squat', 0, 1)!;
    expect((rowOcc1Set0.querySelector('[data-ss="fill-previous-set"]') as HTMLButtonElement).disabled).toBe(false);
    first.unmount();
    cleanup();

    // Legacy-история без occurrence = только первое вхождение: вторая карточка без подстановки.
    seedLogs([prevOcc0]);
    const second = render(<StrengthSessionRunner plan={dupPlanFixture()} initialWeek={2} initialDay={1} />);
    const legacyCards = Array.from(
      second.container.querySelectorAll('[data-ss="exercise"][data-exercise-id="back_squat"]'),
    ) as HTMLElement[];
    const legacyBtn0 = legacyCards[0].querySelector('[data-ss="fill-previous-ex"]') as HTMLButtonElement;
    const legacyBtn1 = legacyCards[1].querySelector('[data-ss="fill-previous-ex"]') as HTMLButtonElement;
    expect(legacyBtn0.disabled).toBe(false);
    expect(legacyBtn1.disabled).toBe(true);
    expect(legacyBtn1.getAttribute('title')).toBe('Нет прошлых записей по этому упражнению');
  });
});
