/**
 * ss-wave21-event-units-ui.test.tsx — волна 21 (F-5 UI): единицы стронг-ивентов.
 *  - StrengthSessionRunner: event-сет с distanceM/timeCapS показывает подпись цели и kit-инпуты
 *    dist-input/time-input (44px, inputMode=decimal, aria-label), ввод пишется в лог как
 *    actualDistanceM/actualTimeSec; пустые/0 не пишутся; не-event сет без инпутов; skip без метрик;
 *    факт виден в статусе сета; undo работает;
 *  - StrengthLogProgressCard: блок event-units (event-record/event-pr строки), тоннаж без event;
 *    без event — блока/строк нет; цели event-goal-ex/dist/time/weight/save/remove/status/item:
 *    сохранение в he_ss_event_goals_v1, достижение после лога, удаление, честная ошибка квоты;
 *    существующие lift-sparkline/кнопки истории/CSV/импорта целы; a11y/44px/type=button.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { StrengthSessionRunner } from '../StrengthSessionRunner';
import { StrengthLogProgressCard } from '../StrengthLogProgressCard';
import {
  SESSION_LOG_KEY,
  makeSetLog,
  type SSessionSetLog,
} from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import { EVENT_GOALS_KEY } from '../../../../engines/strength-sport/strength-sport-event-units.engine';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

const share = vi.hoisted(() => ({
  printHtmlApk: vi.fn(),
  saveTextFileApk: vi.fn(),
  saveCsvApk: vi.fn(),
  saveBlobApk: vi.fn(),
  copyOrShareText: vi.fn(),
  shareOutcomeLabel: vi.fn((o: string) => (o === 'failed' ? '⚠ Не удалось' : '💾 Сохранено')),
}));

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return {
    ...actual,
    printHtmlApk: share.printHtmlApk,
    saveTextFileApk: share.saveTextFileApk,
    saveCsvApk: share.saveCsvApk,
    saveBlobApk: share.saveBlobApk,
    copyOrShareText: share.copyOrShareText,
    shareOutcomeLabel: share.shareOutcomeLabel,
  };
});

const T0 = 1_800_000_000_000;
const DAY = 86_400_000;
const RUNNER_PLAN_ID = 'ui-plan-f5-run';
const CARD_PLAN_ID = 'p-f5-card';

function textOf(el: Element | null | undefined): string {
  return (el?.textContent || '').replace(/\s+/g, ' ').trim();
}

function runnerPlan(): StrengthSportPlan {
  return {
    id: RUNNER_PLAN_ID,
    mode: 'strongman',
    goal: 'strength',
    level: 'intermediate',
    weeks: 1,
    patternId: 'test-pattern',
    workMax: {},
    rationale: [],
    inputSnapshot: {
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 1,
      daysPerWeek: 1,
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
            sessionTag: 'event_day',
            character: 'тяж',
            exercises: [
              {
                id: 'yoke_walk',
                name: 'Йок',
                group: 'strongman',
                pattern: 'carry',
                role: 'primary',
                character: 'тяж',
                sets: 1,
                reps: '1',
                rir: 2,
                weight: 250,
                workSets: [{ reps: 1, rir: 2, weight: 250, pct: 0, distanceM: 40, timeCapS: 60, restSeconds: 120 }],
              },
              {
                id: 'timed_ev',
                name: 'Таймер-ивент',
                group: 'strongman',
                pattern: 'carry',
                role: 'primary',
                character: 'тяж',
                sets: 1,
                reps: '1',
                rir: 2,
                weight: 100,
                workSets: [{ reps: 1, rir: 2, weight: 100, pct: 0, timeCapS: 45, restSeconds: 120 }],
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
                workSets: [{ reps: 3, rir: 2, weight: 80, pct: 80, restSeconds: 90 }],
              },
            ],
          },
        ],
      },
    ],
  } as unknown as StrengthSportPlan;
}

function cardPlan(includeEvent = true): StrengthSportPlan {
  const exercises = [
    ...(includeEvent
      ? [
          {
            id: 'yoke_walk',
            name: 'Йок',
            group: 'strongman',
            pattern: 'carry',
            role: 'primary',
            character: 'тяж',
            sets: 1,
            reps: '1',
            rir: 2,
            weight: 250,
            workSets: [{ reps: 1, rir: 2, weight: 250, pct: 0, distanceM: 40, timeCapS: 60 }],
          },
        ]
      : []),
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
      workSets: [{ reps: 3, rir: 2, weight: 80, pct: 80 }],
    },
  ];
  return {
    id: CARD_PLAN_ID,
    mode: 'strongman',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    patternId: 'pattern-3',
    workMax: {},
    rationale: [],
    inputSnapshot: {
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 1,
      workMax: {},
    },
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        sessions: [
          {
            day: 1,
            week: 1,
            date: '2026-12-01',
            sessionTag: 'event_day',
            character: 'тяж',
            exercises,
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
            date: '2026-12-08',
            sessionTag: 'event_day',
            character: 'тяж',
            exercises,
          },
        ],
      },
    ],
  } as unknown as StrengthSportPlan;
}

function eventLog(over: Partial<Parameters<typeof makeSetLog>[0]> = {}): SSessionSetLog {
  return makeSetLog({
    planId: CARD_PLAN_ID,
    week: 1,
    day: 1,
    sessionTag: 'event_day',
    exerciseId: 'yoke_walk',
    exerciseName: 'Йок',
    setIndex: 0,
    targetWeightKg: 250,
    targetReps: 1,
    actualWeightKg: 250,
    actualReps: 1,
    actualDistanceM: 40,
    actualTimeSec: 45,
    date: '2026-12-01',
    now: T0,
    ...over,
  });
}

function snatchLog(over: Partial<Parameters<typeof makeSetLog>[0]> = {}): SSessionSetLog {
  return makeSetLog({
    planId: CARD_PLAN_ID,
    week: 1,
    day: 1,
    sessionTag: 'event_day',
    exerciseId: 'snatch',
    exerciseName: 'Рывок',
    setIndex: 0,
    targetWeightKg: 80,
    targetReps: 3,
    actualWeightKg: 80,
    actualReps: 3,
    date: '2026-12-01',
    now: T0,
    ...over,
  });
}

function storedLog(): SSessionSetLog[] {
  try {
    return JSON.parse(localStorage.getItem(SESSION_LOG_KEY) || '[]') as SSessionSetLog[];
  } catch {
    return [];
  }
}

function exerciseCard(container: HTMLElement, exerciseId: string): HTMLElement {
  return container.querySelector(`[data-ss="exercise"][data-exercise-id="${exerciseId}"]`) as HTMLElement;
}

beforeEach(() => {
  localStorage.clear();
  share.printHtmlApk.mockReset().mockResolvedValue('saved');
  share.saveTextFileApk.mockReset().mockResolvedValue('saved');
  share.saveCsvApk.mockReset().mockResolvedValue('saved');
  share.saveBlobApk.mockReset().mockResolvedValue('saved');
  share.copyOrShareText.mockReset().mockResolvedValue('copied');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('F-5 StrengthSessionRunner: дистанция/время event-сета', () => {
  it('event-сет с distanceM: подпись цели, dist-input/time-input (44px/decimal/aria), ввод 40 → actualDistanceM; статус и undo', () => {
    const { container } = render(<StrengthSessionRunner plan={runnerPlan()} />);
    const card = exerciseCard(container, 'yoke_walk');
    expect(card).toBeTruthy();
    const target = card.querySelector('[data-ss="set-event-target"]');
    expect(textOf(target)).toContain('дистанция 40 м');
    expect(textOf(target)).toContain('лимит 60 с');

    const distInput = card.querySelector('[data-ss="dist-input"]') as HTMLInputElement;
    const timeInput = card.querySelector('[data-ss="time-input"]') as HTMLInputElement;
    expect(distInput).toBeTruthy();
    expect(timeInput).toBeTruthy();
    expect(distInput.getAttribute('type')).toBe('text');
    expect(distInput.getAttribute('inputmode')).toBe('decimal');
    expect(distInput.getAttribute('aria-label')).toBe('Дистанция, м: Йок · сет 1');
    expect(distInput.style.minHeight).toBe('44px');
    expect(timeInput.getAttribute('type')).toBe('text');
    expect(timeInput.getAttribute('inputmode')).toBe('decimal');
    expect(timeInput.getAttribute('aria-label')).toBe('Время, с: Йок · сет 1');
    expect(timeInput.style.minHeight).toBe('44px');

    fireEvent.change(distInput, { target: { value: '40' } });
    const madeBtn = card.querySelector('[data-ss="made-btn"]') as HTMLButtonElement;
    expect(madeBtn.getAttribute('type')).toBe('button');
    fireEvent.click(madeBtn);

    const logs = storedLog();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      planId: RUNNER_PLAN_ID,
      exerciseId: 'yoke_walk',
      setIndex: 0,
      actualWeightKg: 250,
      actualReps: 1,
      made: true,
      actualDistanceM: 40,
    });
    expect('actualTimeSec' in logs[0]).toBe(false);

    const status = card.querySelector('[data-ss="set-status"]') as HTMLElement;
    expect(status.getAttribute('data-status')).toBe('made');
    expect(textOf(status)).toContain('сделано 250×1');
    expect(textOf(status)).toContain('40 м');
    expect(status.getAttribute('data-event-fact')).toBe('40 м');

    // undo откатывает event-запись как обычную
    const undo = container.querySelector('[data-runner-undo]') as HTMLButtonElement;
    expect(undo.disabled).toBe(false);
    fireEvent.click(undo);
    expect(storedLog()).toHaveLength(0);
    expect(card.querySelector('[data-ss="set-status"]')).toBeNull();
  });

  it('сет с timeCapS: только time-input, ввод 38,5 + Сделано → actualTimeSec 38.5 (без actualDistanceM)', () => {
    const { container } = render(<StrengthSessionRunner plan={runnerPlan()} />);
    const card = exerciseCard(container, 'timed_ev');
    expect(card.querySelector('[data-ss="dist-input"]')).toBeNull();
    const timeInput = card.querySelector('[data-ss="time-input"]') as HTMLInputElement;
    expect(timeInput).toBeTruthy();
    expect(timeInput.getAttribute('aria-label')).toBe('Время, с: Таймер-ивент · сет 1');
    expect(textOf(card.querySelector('[data-ss="set-event-target"]'))).toContain('лимит 45 с');

    fireEvent.change(timeInput, { target: { value: '38,5' } });
    fireEvent.click(card.querySelector('[data-ss="made-btn"]') as HTMLButtonElement);

    const logs = storedLog();
    expect(logs).toHaveLength(1);
    expect(logs[0].actualTimeSec).toBe(38.5);
    expect('actualDistanceM' in logs[0]).toBe(false);
    expect(logs[0].made).toBe(true);
    expect(textOf(card.querySelector('[data-ss="set-status"]'))).toContain('38.5 с');
  });

  it('пустые поля/0: метрики в лог не пишутся, сет работает как раньше', () => {
    const { container } = render(<StrengthSessionRunner plan={runnerPlan()} />);
    const card = exerciseCard(container, 'yoke_walk');
    const distInput = card.querySelector('[data-ss="dist-input"]') as HTMLInputElement;
    fireEvent.change(distInput, { target: { value: '0' } });
    fireEvent.click(card.querySelector('[data-ss="made-btn"]') as HTMLButtonElement);
    let logs = storedLog();
    expect(logs).toHaveLength(1);
    expect('actualDistanceM' in logs[0]).toBe(false);
    expect('actualTimeSec' in logs[0]).toBe(false);
    expect(logs[0].made).toBe(true);

    // пустые поля на чистой сессии — тоже без метрик
    localStorage.clear();
    cleanup();
    const { container: c2 } = render(<StrengthSessionRunner plan={runnerPlan()} />);
    const card2 = exerciseCard(c2, 'yoke_walk');
    fireEvent.click(card2.querySelector('[data-ss="made-btn"]') as HTMLButtonElement);
    logs = storedLog();
    expect(logs).toHaveLength(1);
    expect('actualDistanceM' in logs[0]).toBe(false);
    expect('actualTimeSec' in logs[0]).toBe(false);
  });

  it('не-event сет не показывает инпуты/подпись ивента; запись обычная', () => {
    const { container } = render(<StrengthSessionRunner plan={runnerPlan()} />);
    const card = exerciseCard(container, 'snatch');
    expect(card.querySelector('[data-ss="dist-input"]')).toBeNull();
    expect(card.querySelector('[data-ss="time-input"]')).toBeNull();
    expect(card.querySelector('[data-ss="set-event-target"]')).toBeNull();
    expect(card.querySelector('[data-ss="set-event-inputs"]')).toBeNull();

    fireEvent.click(card.querySelector('[data-ss="made-btn"]') as HTMLButtonElement);
    const logs = storedLog();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ exerciseId: 'snatch', actualWeightKg: 80, actualReps: 3, made: true });
    expect('actualDistanceM' in logs[0]).toBe(false);
    expect('actualTimeSec' in logs[0]).toBe(false);
  });

  it('«Пропустить» с введёнными дистанцией/временем: skipped-запись без фактических метрик', () => {
    const { container } = render(<StrengthSessionRunner plan={runnerPlan()} />);
    const card = exerciseCard(container, 'yoke_walk');
    fireEvent.change(card.querySelector('[data-ss="dist-input"]') as HTMLInputElement, {
      target: { value: '50' },
    });
    fireEvent.change(card.querySelector('[data-ss="time-input"]') as HTMLInputElement, {
      target: { value: '30' },
    });
    const skipBtn = container.querySelector(
      '[data-ss="missing-set-row"][data-exercise-id="yoke_walk"] [data-ss="skip-missed-set"]',
    ) as HTMLButtonElement;
    expect(skipBtn).toBeTruthy();
    fireEvent.click(skipBtn);

    const logs = storedLog();
    expect(logs).toHaveLength(1);
    expect(logs[0].skipped).toBe(true);
    expect(logs[0].made).toBe(false);
    expect('actualDistanceM' in logs[0]).toBe(false);
    expect('actualTimeSec' in logs[0]).toBe(false);
    const status = card.querySelector('[data-ss="set-status"]') as HTMLElement;
    expect(status.getAttribute('data-status')).toBe('skipped');
  });
});

describe('F-5 StrengthLogProgressCard: блок event-units (записи/PR/цели)', () => {
  it('event-логи: event-record/event-pr строки, тоннаж без event, lift-sparkline и кнопки целы', () => {
    const logs = [
      eventLog(),
      eventLog({
        week: 2,
        day: 1,
        date: '2026-12-08',
        targetWeightKg: 260,
        actualWeightKg: 260,
        actualDistanceM: 45,
        actualTimeSec: 38,
        now: T0 + 7 * DAY,
      }),
      snatchLog(),
      snatchLog({
        week: 2,
        day: 1,
        date: '2026-12-08',
        targetWeightKg: 90,
        targetReps: 2,
        actualWeightKg: 90,
        actualReps: 2,
        now: T0 + 7 * DAY + 10,
      }),
    ];
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logs));
    const { container } = render(<StrengthLogProgressCard plan={cardPlan()} defaultOpen />);

    const block = container.querySelector('[data-ss="event-units"]') as HTMLElement;
    expect(block).toBeTruthy();
    expect(textOf(block)).toContain('Ивенты: дистанция/время');

    const recordRows = Array.from(container.querySelectorAll('[data-ss="event-record"]'));
    expect(recordRows.length).toBeGreaterThanOrEqual(3);
    const recordTexts = recordRows.map((r) => textOf(r));
    expect(recordTexts.some((t) => t.includes('Йок: дальше: 45 м') && t.includes('вес 260 кг'))).toBe(true);
    expect(recordTexts.some((t) => t.includes('Йок: быстрее: 38 с') && t.includes('дистанция 45 м'))).toBe(true);
    expect(recordTexts.some((t) => t.includes('Йок: тяжелее: 260 кг'))).toBe(true);

    const prRows = Array.from(container.querySelectorAll('[data-ss="event-pr"]'));
    const prTexts = prRows.map((r) => textOf(r));
    expect(prTexts).toContain('Йок: дальше: 45 м (было 40 м) · нед 2 · дн 1');
    expect(prTexts).toContain('Йок: тяжелее: 260 кг (было 250 кг) · нед 2 · дн 1');
    // time в новом бакете (другая дистанция/вес) — не PR
    expect(prTexts.some((t) => t.includes('быстрее:'))).toBe(false);

    // тоннаж: факт — только силовой snatch (240 + 180 = 420), план — 240 + 240 = 480;
    // event 250×1/260×1 и плановый тоннаж event-упражнений (250×1×2) не входят
    const planFact = textOf(container.querySelector('[data-ss="log-progress-plan-fact"]'));
    expect(planFact).toContain('тоннаж 420/480 кг');
    const yokeLift = container.querySelector('[data-ss="log-progress-lift"][data-ex="yoke_walk"]') as HTMLElement;
    expect(textOf(yokeLift)).toContain('Сделано: 2/2');
    expect(textOf(yokeLift)).toContain('Лучший e1RM: —');
    expect(textOf(yokeLift)).toContain('лучший вес: —');

    // F-11 спарклайн snatch (2 недели e1RM) не сломан
    expect(container.querySelector('[data-ss="lift-sparkline"]')).toBeTruthy();
    // существующие кнопки/статусы карточки целы
    for (const hook of [
      'log-progress-refresh',
      'log-progress-copy',
      'log-progress-csv',
      'log-progress-print',
      'log-progress-history-csv',
      'log-progress-history-json',
      'log-progress-import-open',
    ]) {
      expect(container.querySelector(`[data-ss="${hook}"]`), hook).toBeTruthy();
    }
  });

  it('нет event-упражнений/логов/целей → блока event-units и строк нет', () => {
    const plan = cardPlan(false);
    const logs = [
      snatchLog(),
      snatchLog({
        week: 2,
        day: 1,
        date: '2026-12-08',
        targetWeightKg: 90,
        actualWeightKg: 90,
        actualReps: 2,
        targetReps: 2,
        now: T0 + 7 * DAY,
      }),
    ];
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logs));
    const { container } = render(<StrengthLogProgressCard plan={plan} defaultOpen />);
    expect(container.querySelector('[data-ss="event-units"]')).toBeNull();
    expect(container.querySelector('[data-ss="event-record"]')).toBeNull();
    expect(container.querySelector('[data-ss="event-pr"]')).toBeNull();
    expect(container.querySelector('[data-ss="event-goal-item"]')).toBeNull();
  });

  it('цели: выбор упражнения, пустой ввод, сохранение в he_ss_event_goals_v1, достижение после лога, удаление; a11y/44px', () => {
    const plan = cardPlan();
    const { container, rerender } = render(<StrengthLogProgressCard plan={plan} logs={[]} defaultOpen />);

    const block = container.querySelector('[data-ss="event-units"]') as HTMLElement;
    expect(block).toBeTruthy();
    const chips = Array.from(container.querySelectorAll('[data-ss="event-goal-ex"]')) as HTMLButtonElement[];
    expect(chips.map((c) => c.getAttribute('data-ex'))).toEqual(['yoke_walk']);
    const chip = chips[0];
    expect(chip.getAttribute('type')).toBe('button');
    expect(chip.getAttribute('aria-pressed')).toBe('false');
    expect(chip.style.minHeight).toBe('44px');
    expect(textOf(chip)).toBe('Йок');
    const removeBtn = container.querySelector('[data-ss="event-goal-remove"]') as HTMLButtonElement;
    const saveBtn = container.querySelector('[data-ss="event-goal-save"]') as HTMLButtonElement;
    expect(removeBtn.disabled).toBe(true);
    expect(saveBtn.getAttribute('type')).toBe('button');
    expect(saveBtn.style.minHeight).toBe('44px');

    fireEvent.click(chip);
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    const distInput = container.querySelector('[data-ss="event-goal-dist"]') as HTMLInputElement;
    const timeInput = container.querySelector('[data-ss="event-goal-time"]') as HTMLInputElement;
    const weightInput = container.querySelector('[data-ss="event-goal-weight"]') as HTMLInputElement;
    expect(distInput.getAttribute('aria-label')).toBe('Цель: дистанция, м');
    expect(timeInput.getAttribute('aria-label')).toBe('Цель: время, с');
    expect(weightInput.getAttribute('aria-label')).toBe('Цель: вес, кг');
    for (const inp of [distInput, timeInput, weightInput]) {
      expect(inp.getAttribute('type')).toBe('text');
      expect(inp.getAttribute('inputmode')).toBe('decimal');
      expect(inp.style.minHeight).toBe('44px');
    }

    // пустой ввод → честная подсказка, ничего не сохранено
    fireEvent.click(saveBtn);
    let status = container.querySelector('[data-ss="event-goal-status"]') as HTMLElement;
    expect(status.getAttribute('role')).toBe('status');
    expect(textOf(status).toLowerCase()).toContain('введите хотя бы одно значение');
    expect(localStorage.getItem(EVENT_GOALS_KEY)).toBeNull();
    expect(container.querySelector('[data-ss="event-goal-item"]')).toBeNull();

    // заполняем цель и сохраняем
    fireEvent.change(distInput, { target: { value: '60' } });
    fireEvent.change(timeInput, { target: { value: '40' } });
    fireEvent.change(weightInput, { target: { value: '260' } });
    fireEvent.click(saveBtn);
    status = container.querySelector('[data-ss="event-goal-status"]') as HTMLElement;
    expect(textOf(status)).toContain('Цель сохранена');
    expect(JSON.parse(localStorage.getItem(EVENT_GOALS_KEY) || '{}')).toEqual({
      [`${CARD_PLAN_ID}|yoke_walk`]: { exerciseId: 'yoke_walk', distanceM: 60, timeSec: 40, weightKg: 260 },
    });
    let item = container.querySelector('[data-ss="event-goal-item"]') as HTMLElement;
    expect(item.getAttribute('data-ex')).toBe('yoke_walk');
    expect(item.getAttribute('data-achieved')).toBe('false');
    expect(textOf(item)).toContain('дистанция 60 м');
    expect(textOf(item)).toContain('время 40 с');
    expect(textOf(item)).toContain('вес 260 кг');
    expect(textOf(item)).toContain('не достигнута');
    expect(removeBtn.disabled).toBe(false);

    // появляется лог, одновременно достигающий всех условий цели
    const achieving = eventLog({
      week: 2,
      day: 1,
      date: '2026-12-08',
      targetWeightKg: 260,
      actualWeightKg: 260,
      actualDistanceM: 60,
      actualTimeSec: 40,
      now: T0 + 7 * DAY,
    });
    rerender(<StrengthLogProgressCard plan={plan} logs={[achieving]} defaultOpen />);
    item = container.querySelector('[data-ss="event-goal-item"]') as HTMLElement;
    expect(item.getAttribute('data-achieved')).toBe('true');
    expect(textOf(item)).toContain('достигнута');
    expect(textOf(item)).toContain('нед 2 · дн 1');
    // появились и event-записи
    expect(container.querySelectorAll('[data-ss="event-record"]').length).toBeGreaterThan(0);

    // удаление цели
    fireEvent.click(container.querySelector('[data-ss="event-goal-remove"]') as HTMLButtonElement);
    status = container.querySelector('[data-ss="event-goal-status"]') as HTMLElement;
    expect(textOf(status)).toContain('Цель удалена');
    const stored = JSON.parse(localStorage.getItem(EVENT_GOALS_KEY) || '{}');
    expect(stored[`${CARD_PLAN_ID}|yoke_walk`]).toBeUndefined();
    expect(container.querySelector('[data-ss="event-goal-item"]')).toBeNull();
    expect((container.querySelector('[data-ss="event-goal-remove"]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('квота/storage-ошибка при сохранении и удалении цели → честный статус, без ложного успеха', () => {
    const plan = cardPlan();
    const { container } = render(<StrengthLogProgressCard plan={plan} logs={[]} defaultOpen />);
    fireEvent.click(container.querySelector('[data-ss="event-goal-ex"]') as HTMLButtonElement);
    fireEvent.change(container.querySelector('[data-ss="event-goal-dist"]') as HTMLInputElement, {
      target: { value: '60' },
    });
    const saveBtn = container.querySelector('[data-ss="event-goal-save"]') as HTMLButtonElement;

    const setSpy = vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => {
      throw new Error('quota');
    });
    fireEvent.click(saveBtn);
    setSpy.mockRestore();
    let status = container.querySelector('[data-ss="event-goal-status"]') as HTMLElement;
    expect(status.getAttribute('data-goal-ok')).toBe('fail');
    expect(textOf(status)).toContain('Не удалось сохранить цель');
    expect(textOf(status)).toContain('квота');
    expect(localStorage.getItem(EVENT_GOALS_KEY)).toBeNull();
    expect(container.querySelector('[data-ss="event-goal-item"]')).toBeNull();

    // успешное сохранение, затем ошибка квоты при удалении
    fireEvent.click(saveBtn);
    status = container.querySelector('[data-ss="event-goal-status"]') as HTMLElement;
    expect(textOf(status)).toContain('Цель сохранена');
    expect(JSON.parse(localStorage.getItem(EVENT_GOALS_KEY) || '{}')[`${CARD_PLAN_ID}|yoke_walk`]).toEqual({
      exerciseId: 'yoke_walk',
      distanceM: 60,
    });
    const removeBtn = container.querySelector('[data-ss="event-goal-remove"]') as HTMLButtonElement;
    expect(removeBtn.disabled).toBe(false);
    const removeSpy = vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => {
      throw new Error('quota');
    });
    fireEvent.click(removeBtn);
    removeSpy.mockRestore();
    status = container.querySelector('[data-ss="event-goal-status"]') as HTMLElement;
    expect(status.getAttribute('data-goal-ok')).toBe('fail');
    expect(textOf(status)).toContain('Не удалось удалить цель');
    expect(JSON.parse(localStorage.getItem(EVENT_GOALS_KEY) || '{}')[`${CARD_PLAN_ID}|yoke_walk`]).toBeTruthy();
    expect(container.querySelector('[data-ss="event-goal-item"]')).toBeTruthy();
  });
});
