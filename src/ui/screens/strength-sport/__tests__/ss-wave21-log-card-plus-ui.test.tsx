/**
 * ss-wave21-log-card-plus-ui.test.tsx — волна 21 (раунд 21a), UI карточки «Прогресс по журналу»:
 *  - B-3 UI: пропуски (skipped) в сводке/плане-факте/неделях/сессиях/лифтах: «пропущено N»,
 *    skipped-only лифт не показывает «Сделано: 0/0», skipped-only неделя — «нет попыток»
 *    вместо «make 0%»; без skipped старые блоки байт-в-байт и skipped-хуков нет;
 *  - F-10: блок progress-hints (advisory, ≤5 строк + «Показаны первые N из M») только при
 *    выполненных всех плановых подходах аксессуара; при промахе/недоборе/нет логов — блока нет;
 *    существующие кнопки/импорт/экспорт живы;
 *  - F-11: SVG-спарклайн lift-sparkline (role=img/aria-label/path[d], 64×20) при ≥2 неделях
 *    e1RM (иначе вес), при 1 неделе — без svg; лимит 8 + подпись; flex-wrap/minWidth 0.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { StrengthLogProgressCard } from '../StrengthLogProgressCard';
import {
  SESSION_LOG_KEY,
  type SSessionSetLog,
} from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import { buildLogProgress } from '../../../../engines/strength-sport/strength-sport-log-progress.engine';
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

function textOf(el: Element | null | undefined): string {
  return (el?.textContent || '').replace(/\s+/g, ' ').trim();
}

interface ExSpec {
  id: string;
  name: string;
  role?: 'primary' | 'accessory' | null;
  sets?: number;
  isCompetitionLift?: boolean;
  workSets?: Array<{ weight: number; reps: number; pct?: number }>;
}

function makeEx(e: ExSpec): any {
  const sets = e.sets ?? 1;
  return {
    id: e.id,
    name: e.name,
    group: 'back',
    pattern: 'pull',
    role: e.role === null ? undefined : (e.role ?? 'accessory'),
    character: 'памп',
    sets,
    reps: '5',
    rir: 2,
    weight: 50,
    isCompetitionLift: e.isCompetitionLift ?? false,
    workSets: e.workSets ?? Array.from({ length: sets }, () => ({ weight: 50, reps: 5, rir: 2 })),
  };
}

function makePlan(weeksSpec: Array<{ week: number; exercises: ExSpec[] }>): StrengthSportPlan {
  return {
    id: 'p-w21-ui',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: weeksSpec.length,
    patternId: 'pattern-3',
    weeksData: weeksSpec.map((w) => ({
      week: w.week,
      phase: 'accumulation',
      deload: false,
      sessions: [
        {
          day: 1,
          week: w.week,
          sessionTag: 'strength_day',
          character: 'тяж',
          exercises: w.exercises.map(makeEx),
        },
      ],
    })),
    workMax: { snatch: 100 },
    rationale: [],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: weeksSpec.length,
      daysPerWeek: 1,
    },
  } as any;
}

let seq = 0;
function mkLog(over: Record<string, any> = {}): SSessionSetLog {
  seq += 1;
  return {
    id: `w21-ui-log-${seq}`,
    planId: 'p-w21-ui',
    date: '2026-12-15',
    week: 1,
    day: 1,
    sessionTag: 'strength_day',
    exerciseId: 'pull_up',
    exerciseName: 'Подтягивания',
    setIndex: 0,
    targetWeightKg: 50,
    targetReps: 5,
    actualWeightKg: 50,
    actualReps: 5,
    missedReps: 0,
    made: true,
    ts: 1_800_000_000_000 + seq,
    ...over,
  } as any;
}

function mkSkip(over: Record<string, any> = {}): SSessionSetLog {
  return mkLog({
    actualWeightKg: 0,
    actualReps: 0,
    missedReps: 0,
    made: false,
    skipped: true,
    ...over,
  });
}

function snatchEx(): ExSpec {
  return {
    id: 'snatch',
    name: 'Рывок',
    role: 'primary',
    sets: 2,
    isCompetitionLift: true,
    workSets: [
      { weight: 80, reps: 3, pct: 80 },
      { weight: 80, reps: 3, pct: 80 },
    ],
  };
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

describe('B-3 UI: пропуски (skipped) в карточке прогресса', () => {
  it('skipped-only журнал: сводка/план-факт/неделя/сессия/лифт честно «пропущено N», без «0/0» и «make 0%»', () => {
    const plan = makePlan([{ week: 1, exercises: [snatchEx()] }]);
    const logs = [
      mkSkip({ exerciseId: 'snatch', exerciseName: 'Рывок', setIndex: 0, targetWeightKg: 80, targetReps: 3 }),
      mkSkip({ exerciseId: 'snatch', exerciseName: 'Рывок', setIndex: 1, targetWeightKg: 80, targetReps: 3 }),
    ];
    const report = buildLogProgress(plan, logs)!;
    // Независимые ожидания от движка: 2 закрытых слота, 2 пропуска, 0 попыток/made.
    expect(report.hasLogs).toBe(true);
    expect(report.totals).toMatchObject({ plannedSets: 2, doneSets: 2, skippedSets: 2, madeSets: 0 });
    expect(report.lifts[0]).toMatchObject({ attempts: 0, made: 0, skipped: 2 });

    const { container } = render(<StrengthLogProgressCard plan={plan} logs={logs} defaultOpen />);
    expect(container.querySelector('[data-ss="log-progress-empty"]')).toBeNull();

    const total = container.querySelector('[data-ss="log-progress-total"]') as HTMLElement;
    expect(textOf(total)).toBe('Сетов: 0/0 · make — · PR: 0 · пропущено 2');

    const fact = container.querySelector('[data-ss="log-progress-plan-fact"]') as HTMLElement;
    expect(textOf(fact)).toBe('План vs факт: сеты 2/2 (100%) · тоннаж 0/480 кг · сделано 0 (0%) · пропущено 2');

    const week = container.querySelector('[data-ss="log-progress-week"][data-week="1"]') as HTMLElement;
    expect(textOf(week)).toContain('Нед 1: 2/2 сетов (100%)');
    expect(textOf(week)).toContain('пропущено 2');
    expect(textOf(week)).toContain('нет попыток');
    expect(textOf(week)).not.toContain('make 0%');
    expect(textOf(week.querySelector('[data-ss="log-progress-week-skipped"]'))).toBe('· пропущено 2');

    const session = container.querySelector('[data-ss="log-progress-session"]') as HTMLElement;
    expect(textOf(session)).toContain('сделано 0');
    expect(textOf(session)).toContain('пропущено 2');
    expect(textOf(session.querySelector('[data-ss="log-progress-session-skipped"]'))).toBe('· пропущено 2');

    const lift = container.querySelector('[data-ss="log-progress-lift"][data-ex="snatch"]') as HTMLElement;
    const liftText = textOf(lift);
    expect(liftText).toContain('Рывок');
    expect(liftText).toContain('Попыток не было · пропущено 2');
    expect(liftText).not.toContain('Сделано: 0/0');
    expect(liftText).not.toContain('0 кг');
    expect(textOf(lift.querySelector('[data-ss="log-progress-lift-skipped"]'))).toBe('Попыток не было · пропущено 2');
    expect(textOf(lift.querySelector('[data-ss="log-progress-lift-week-skipped"]'))).toBe('· пропущено 2');

    const adherence = container.querySelector(
      '[data-ss="log-progress-adherence-row"][data-ex="snatch"]',
    ) as HTMLElement;
    expect(textOf(adherence)).toContain('план 2 сетов / 480 кг · факт 0 сетов / 0 кг · adherence 0% · пропущено 2');
  });

  it('смешанный журнал (сделан + пропуск): метрики не смешиваются, «пропущено 1» рядом', () => {
    const plan = makePlan([{ week: 1, exercises: [snatchEx()] }]);
    const logs = [
      mkLog({ exerciseId: 'snatch', exerciseName: 'Рывок', setIndex: 0, actualWeightKg: 80, actualReps: 3 }),
      mkSkip({ exerciseId: 'snatch', exerciseName: 'Рывок', setIndex: 1, targetWeightKg: 80, targetReps: 3 }),
    ];
    const report = buildLogProgress(plan, logs)!;
    expect(report.totals).toMatchObject({ plannedSets: 2, doneSets: 2, skippedSets: 1, madeSets: 1 });
    expect(report.analytics).toMatchObject({ totalSets: 1, madeSets: 1, skippedSets: 1 });

    const { container } = render(<StrengthLogProgressCard plan={plan} logs={logs} defaultOpen />);
    expect(textOf(container.querySelector('[data-ss="log-progress-total"]'))).toBe(
      'Сетов: 1/1 · make 100% · PR: 0 · пропущено 1',
    );
    const week = container.querySelector('[data-ss="log-progress-week"][data-week="1"]') as HTMLElement;
    expect(textOf(week)).toBe('Нед 1: 2/2 сетов (100%) · пропущено 1 · make 100% · тоннаж 240/480 кг · e1RM 88 кг');
    const session = container.querySelector('[data-ss="log-progress-session"]') as HTMLElement;
    expect(textOf(session)).toBe(
      'Нед 1 · день 1 · 2026-12-15 · СилаСеты: 2/2 (100%) · сделано 1 · тоннаж 240 кг · пропущено 1',
    );
    const lift = container.querySelector('[data-ss="log-progress-lift"][data-ex="snatch"]') as HTMLElement;
    expect(textOf(lift)).toContain('Сделано: 1/1 · make 100% · пропущено 1');
    const liftWeek = lift.querySelector('[data-ss="log-progress-lift-week"]') as HTMLElement;
    expect(textOf(liftWeek)).toBe('нед 1 — 88 кг · план 2 / факт 1 · adherence 50% · пропущено 1');
    const adherence = container.querySelector(
      '[data-ss="log-progress-adherence-row"][data-ex="snatch"]',
    ) as HTMLElement;
    expect(textOf(adherence)).toContain('план 2 сетов / 480 кг · факт 1 сетов / 240 кг · adherence 50% · пропущено 1');
  });

  it('без skipped: старые блоки байт-в-байт, skipped-хуков и слова «пропущено» нет', () => {
    const plan = makePlan([{ week: 1, exercises: [snatchEx()] }]);
    const logs = [
      mkLog({ exerciseId: 'snatch', exerciseName: 'Рывок', setIndex: 0, actualWeightKg: 80, actualReps: 3 }),
      mkLog({ exerciseId: 'snatch', exerciseName: 'Рывок', setIndex: 1, actualWeightKg: 80, actualReps: 3 }),
    ];
    const { container } = render(<StrengthLogProgressCard plan={plan} logs={logs} defaultOpen />);
    expect(textOf(container.querySelector('[data-ss="log-progress-total"]'))).toBe('Сетов: 2/2 · make 100% · PR: 0');
    expect(textOf(container.querySelector('[data-ss="log-progress-plan-fact"]'))).toBe(
      'План vs факт: сеты 2/2 (100%) · тоннаж 480/480 кг · сделано 2 (100%)',
    );
    expect(textOf(container.querySelector('[data-ss="log-progress-week"][data-week="1"]'))).toBe(
      'Нед 1: 2/2 сетов (100%) · make 100% · тоннаж 480/480 кг · e1RM 88 кг',
    );
    expect(textOf(container.querySelector('[data-ss="log-progress-lift-week"]'))).toBe(
      'нед 1 — 88 кг · план 2 / факт 2 · adherence 100%',
    );
    expect(container.querySelector('[data-ss="log-progress-week-skipped"]')).toBeNull();
    expect(container.querySelector('[data-ss="log-progress-session-skipped"]')).toBeNull();
    expect(container.querySelector('[data-ss="log-progress-lift-skipped"]')).toBeNull();
    expect(container.querySelector('[data-ss="log-progress-lift-week-skipped"]')).toBeNull();
    expect(container.textContent || '').not.toContain('пропущено');
  });

  it('свёрнутая карточка: summary «журнал пуст» без логов и «пропущено N» при skipped-only журнале', () => {
    const plan = makePlan([{ week: 1, exercises: [snatchEx()] }]);
    const empty = render(<StrengthLogProgressCard plan={plan} logs={[]} />);
    expect(textOf(empty.container.querySelector('.ss-sec-sum'))).toBe('журнал пуст');
    empty.unmount();
    const skipped = [
      mkSkip({ exerciseId: 'snatch', exerciseName: 'Рывок', setIndex: 0, targetWeightKg: 80, targetReps: 3 }),
    ];
    const view = render(<StrengthLogProgressCard plan={plan} logs={skipped} />);
    expect(textOf(view.container.querySelector('.ss-sec-sum'))).toBe('0 сетов · make — · пропущено 1');
  });
});

describe('F-10 UI: подсказки по аксессуарам в карточке', () => {
  it('все плановые подходы аксессуара выполнены → progress-hints с строкой progress-hint; кнопки/импорт/CSV живы', async () => {
    const plan = makePlan([
      {
        week: 1,
        exercises: [
          makeEx({ id: 'pull_up', name: 'Подтягивания', role: 'accessory', sets: 2 }),
          makeEx({ id: 'snatch', name: 'Рывок', role: 'primary', sets: 1, isCompetitionLift: true }),
        ],
      },
    ]);
    const logs = [
      mkLog({ exerciseId: 'pull_up', exerciseName: 'Подтягивания', setIndex: 0 }),
      mkLog({ exerciseId: 'pull_up', exerciseName: 'Подтягивания', setIndex: 1 }),
      mkLog({ exerciseId: 'snatch', exerciseName: 'Рывок', setIndex: 0, actualWeightKg: 80, actualReps: 3 }),
    ];
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logs));
    const { container } = render(<StrengthLogProgressCard plan={plan} logs={logs} defaultOpen />);

    const block = container.querySelector('[data-ss="progress-hints"]') as HTMLElement | null;
    expect(block).toBeTruthy();
    expect(block!.getAttribute('role')).toBeNull();
    expect(textOf(block)).toContain('Подсказки по аксессуарам (advisory)');
    expect(textOf(block)).toContain('Ориентир, не обязательно');
    const rows = Array.from(block!.querySelectorAll<HTMLElement>('[data-ss="progress-hint"]'));
    expect(rows).toHaveLength(1);
    expect(rows[0].getAttribute('data-ex')).toBe('pull_up');
    expect(rows[0].getAttribute('data-week')).toBe('1');
    expect(textOf(rows[0])).toBe('Подтягивания: Все подходы выполнены (2/2) — можно повысить вес на следующей неделе.');
    // Primary-лифт (Рывок) подсказку не получает; выдуманных инкрементов нет.
    expect(block!.querySelector('[data-ss="progress-hint"][data-ex="snatch"]')).toBeNull();
    expect(textOf(block)).not.toMatch(/\+\s*\d/);
    expect(block!.querySelector('[data-ss="progress-hints-more"]')).toBeNull();

    // Существующие контролы/импорт/экспорт не сломаны присутствием новых блоков.
    const csvBtn = container.querySelector('[data-ss="log-progress-csv"]') as HTMLButtonElement;
    expect(csvBtn.disabled).toBe(false);
    expect(container.querySelector('[data-ss="log-progress-print"]')).toBeTruthy();
    expect(container.querySelector('[data-ss="log-progress-copy"]')).toBeTruthy();
    const historyCsv = container.querySelector('[data-ss="log-progress-history-csv"]') as HTMLButtonElement;
    expect(historyCsv.disabled).toBe(false);
    const importBtn = container.querySelector('[data-ss="log-progress-import-open"]') as HTMLButtonElement;
    fireEvent.click(importBtn);
    expect(container.querySelector('[data-ss="log-progress-import-panel"]')).toBeTruthy();
    fireEvent.click(container.querySelector('[data-ss="log-progress-import-cancel"]') as HTMLButtonElement);
    expect(container.querySelector('[data-ss="log-progress-import-panel"]')).toBeNull();
    fireEvent.click(csvBtn);
    await waitFor(() => expect(share.saveCsvApk).toHaveBeenCalledTimes(1));
    expect(textOf(container.querySelector('[data-ss="log-progress-export-status"]'))).toBe('CSV сохранён');
  });

  it('промах / недобор подходов / primary-only → блока progress-hints нет', () => {
    const plan = makePlan([
      {
        week: 1,
        exercises: [
          makeEx({ id: 'pull_up', name: 'Подтягивания', role: 'accessory', sets: 2 }),
          makeEx({ id: 'snatch', name: 'Рывок', role: 'primary', sets: 1, isCompetitionLift: true }),
        ],
      },
    ]);
    // Промах: 1 made + 1 miss (attempts=2, made=1).
    const missLogs = [
      mkLog({ exerciseId: 'pull_up', exerciseName: 'Подтягивания', setIndex: 0, made: true }),
      mkLog({
        exerciseId: 'pull_up',
        exerciseName: 'Подтягивания',
        setIndex: 1,
        made: false,
        actualReps: 4,
        missedReps: 1,
      }),
    ];
    const missView = render(<StrengthLogProgressCard plan={plan} logs={missLogs} defaultOpen />);
    expect(missView.container.querySelector('[data-ss="progress-hints"]')).toBeNull();
    expect(missView.container.querySelector('[data-ss="progress-hint"]')).toBeNull();
    missView.unmount();

    // Недобор: 1 попытка из 2 плановых, made=1===attempts=1, но attempts<plannedSets.
    const shortLogs = [
      mkLog({ exerciseId: 'pull_up', exerciseName: 'Подтягивания', setIndex: 0, made: true }),
      mkLog({ exerciseId: 'snatch', exerciseName: 'Рывок', setIndex: 0, actualWeightKg: 80, actualReps: 3 }),
    ];
    const shortView = render(<StrengthLogProgressCard plan={plan} logs={shortLogs} defaultOpen />);
    expect(shortView.container.querySelector('[data-ss="progress-hints"]')).toBeNull();
    // Primary-лифт выполнен полностью — всё равно не аксессуар.
    expect(shortView.container.querySelector('[data-ss="progress-hint"]')).toBeNull();
    shortView.unmount();

    // Нет логов вообще.
    const emptyView = render(<StrengthLogProgressCard plan={plan} logs={[]} defaultOpen />);
    expect(emptyView.container.querySelector('[data-ss="log-progress-empty"]')).toBeTruthy();
    expect(emptyView.container.querySelector('[data-ss="progress-hints"]')).toBeNull();
    expect(emptyView.container.querySelector('svg[data-ss="lift-sparkline"]')).toBeNull();
  });

  it('лимит списка: >5 подсказок → показаны первые 5 и подпись «Показаны первые 5 из 6.»', () => {
    const exercises = Array.from({ length: 6 }, (_, i) => ({
      id: `acc_${i + 1}`,
      name: `Аксессуар ${i + 1}`,
      role: 'accessory' as const,
      sets: 1,
    }));
    const plan = makePlan([{ week: 1, exercises }]);
    const logs = exercises.map((e) => mkLog({ exerciseId: e.id, exerciseName: e.name, setIndex: 0, made: true }));
    const { container } = render(<StrengthLogProgressCard plan={plan} logs={logs} defaultOpen />);
    const block = container.querySelector('[data-ss="progress-hints"]') as HTMLElement;
    expect(block).toBeTruthy();
    expect(block.querySelectorAll('[data-ss="progress-hint"]')).toHaveLength(5);
    expect(textOf(block.querySelector('[data-ss="progress-hints-more"]'))).toBe('Показаны первые 5 из 6.');
  });
});

describe('F-11 UI: SVG-спарклайны e1RM/веса в строках лифтов', () => {
  it('≥2 недели e1RM → svg[data-ss="lift-sparkline"] role=img/aria-label/path[d]; 1 неделя → без svg', () => {
    const plan = makePlan([
      {
        week: 1,
        exercises: [
          makeEx({
            id: 'snatch',
            name: 'Рывок',
            role: 'primary',
            sets: 1,
            isCompetitionLift: true,
            workSets: [{ weight: 80, reps: 3, pct: 80 }],
          }),
          makeEx({
            id: 'cleanJerk',
            name: 'Толчок',
            role: 'primary',
            sets: 1,
            isCompetitionLift: true,
            workSets: [{ weight: 100, reps: 2, pct: 80 }],
          }),
        ],
      },
      {
        week: 2,
        exercises: [
          makeEx({
            id: 'snatch',
            name: 'Рывок',
            role: 'primary',
            sets: 1,
            isCompetitionLift: true,
            workSets: [{ weight: 85, reps: 3, pct: 85 }],
          }),
          makeEx({
            id: 'cleanJerk',
            name: 'Толчок',
            role: 'primary',
            sets: 1,
            isCompetitionLift: true,
            workSets: [{ weight: 105, reps: 2, pct: 85 }],
          }),
        ],
      },
    ]);
    const logs = [
      mkLog({ exerciseId: 'snatch', exerciseName: 'Рывок', week: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3 }),
      mkLog({ exerciseId: 'snatch', exerciseName: 'Рывок', week: 2, setIndex: 0, actualWeightKg: 85, actualReps: 3 }),
      // cleanJerk только 1 неделя → 1 точка e1RM (100×2), спарклайна нет.
      mkLog({
        exerciseId: 'cleanJerk',
        exerciseName: 'Толчок',
        week: 1,
        setIndex: 0,
        actualWeightKg: 100,
        actualReps: 2,
      }),
    ];
    const report = buildLogProgress(plan, logs)!;
    // e1RM: 80×3 = 88; 85×3 = 93.5 (Эпли, round1 движка).
    expect(report.lifts.find((l) => l.exerciseId === 'snatch')!.byWeek.map((w) => w.bestE1rmKg)).toEqual([88, 93.5]);

    const { container } = render(<StrengthLogProgressCard plan={plan} logs={logs} defaultOpen />);
    const snatchLift = container.querySelector('[data-ss="log-progress-lift"][data-ex="snatch"]') as HTMLElement;
    const svg = snatchLift.querySelector('svg[data-ss="lift-sparkline"]') as SVGSVGElement | null;
    expect(svg).toBeTruthy();
    expect(svg!.getAttribute('role')).toBe('img');
    expect(svg!.getAttribute('aria-label')).toBe('Динамика Рывок: 88 → 93.5 кг за 2 нед.');
    expect(svg!.getAttribute('width')).toBe('64');
    expect(svg!.getAttribute('height')).toBe('20');
    expect(svg!.getAttribute('viewBox')).toBe('0 0 64 20');
    const path = svg!.querySelector('path') as SVGPathElement | null;
    expect(path).toBeTruthy();
    expect(path!.getAttribute('d')).toMatch(/^M \d+\.\d{2} \d+\.\d{2} L \d+\.\d{2} \d+\.\d{2}$/);
    expect(path!.getAttribute('d')).not.toMatch(/NaN|Infinity/);
    expect(path!.getAttribute('fill')).toBe('none');
    expect(path!.getAttribute('stroke')).toBe('currentColor');
    expect(path!.getAttribute('stroke-width')).toBe('1.5');
    expect(textOf(snatchLift.querySelector('[data-ss="lift-sparkline-range"]'))).toBe('e1RM 88 → 93.5 кг');
    const row = snatchLift.querySelector('[data-ss="lift-sparkline-row"]') as HTMLElement;
    expect(row.getAttribute('data-metric')).toBe('e1rm');
    // 390px-safe: flex-wrap + minWidth 0, svg фиксированной ширины не сжимается.
    expect(row.style.flexWrap).toBe('wrap');
    expect(row.style.minWidth).toMatch(/^0(px)?$/);
    expect(svg!.style.flexShrink).toBe('0');

    const cjLift = container.querySelector('[data-ss="log-progress-lift"][data-ex="cleanJerk"]') as HTMLElement;
    expect(cjLift.querySelector('svg[data-ss="lift-sparkline"]')).toBeNull();
    expect(container.querySelectorAll('svg[data-ss="lift-sparkline"]')).toHaveLength(1);
  });

  it('e1RM нет (reps=0) → fallback на лучший вес: data-metric="weight" и «вес {from} → {to} кг»', () => {
    const plan = makePlan([
      {
        week: 1,
        exercises: [makeEx({ id: 'snatch', name: 'Рывок', role: 'primary', sets: 1, isCompetitionLift: true })],
      },
      {
        week: 2,
        exercises: [makeEx({ id: 'snatch', name: 'Рывок', role: 'primary', sets: 1, isCompetitionLift: true })],
      },
    ]);
    const logs = [
      mkLog({
        exerciseId: 'snatch',
        exerciseName: 'Рывок',
        week: 1,
        setIndex: 0,
        actualWeightKg: 80,
        actualReps: 0,
        made: true,
      }),
      mkLog({
        exerciseId: 'snatch',
        exerciseName: 'Рывок',
        week: 2,
        setIndex: 0,
        actualWeightKg: 85,
        actualReps: 0,
        made: true,
      }),
    ];
    const report = buildLogProgress(plan, logs)!;
    const lift = report.lifts.find((l) => l.exerciseId === 'snatch')!;
    expect(lift.byWeek.map((w) => w.bestE1rmKg)).toEqual([0, 0]);
    expect(lift.byWeek.map((w) => w.bestWeightKg)).toEqual([80, 85]);

    const { container } = render(<StrengthLogProgressCard plan={plan} logs={logs} defaultOpen />);
    const row = container.querySelector('[data-ss="lift-sparkline-row"]') as HTMLElement | null;
    expect(row).toBeTruthy();
    expect(row!.getAttribute('data-metric')).toBe('weight');
    expect(textOf(row!.querySelector('[data-ss="lift-sparkline-range"]'))).toBe('вес 80 → 85 кг');
    const svg = row!.querySelector('svg[data-ss="lift-sparkline"]') as SVGSVGElement | null;
    expect(svg).toBeTruthy();
    expect(svg!.getAttribute('aria-label')).toBe('Динамика Рывок: 80 → 85 кг за 2 нед.');
    expect(svg!.querySelector('path')?.getAttribute('d')).toMatch(/^M \d+\.\d{2} \d+\.\d{2} L \d+\.\d{2} \d+\.\d{2}$/);
  });

  it('лимит 8 спарклайнов: 9 лифтов с динамикой → 8 svg и подпись «показаны первые 8 из 9»', () => {
    const ids = Array.from({ length: 9 }, (_, i) => `ex_${i + 1}`);
    const plan = makePlan([
      {
        week: 1,
        exercises: ids.map((id) => makeEx({ id, name: `Упражнение ${id}`, role: 'accessory', sets: 1 })),
      },
      {
        week: 2,
        exercises: ids.map((id) => makeEx({ id, name: `Упражнение ${id}`, role: 'accessory', sets: 1 })),
      },
    ]);
    const logs: SSessionSetLog[] = [];
    for (const id of ids) {
      logs.push(mkLog({ exerciseId: id, exerciseName: `Упражнение ${id}`, week: 1, setIndex: 0 }));
      logs.push(
        mkLog({
          exerciseId: id,
          exerciseName: `Упражнение ${id}`,
          week: 2,
          setIndex: 0,
          actualWeightKg: 55,
          actualReps: 5,
        }),
      );
    }
    const { container } = render(<StrengthLogProgressCard plan={plan} logs={logs} defaultOpen />);
    expect(container.querySelectorAll('[data-ss="log-progress-lift"]')).toHaveLength(9);
    expect(container.querySelectorAll('svg[data-ss="lift-sparkline"]')).toHaveLength(8);
    const more = container.querySelector('[data-ss="lift-sparklines-more"]') as HTMLElement | null;
    expect(more).toBeTruthy();
    expect(textOf(more)).toBe('Спарклайны: показаны первые 8 из 9 лифтов с динамикой.');
  });
});
