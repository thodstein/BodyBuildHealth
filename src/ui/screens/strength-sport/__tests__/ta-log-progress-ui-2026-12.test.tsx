/**
 * ta-log-progress-ui-2026-12.test.tsx — UI карточки прогресса по журналу (волна 8):
 * пустое состояние, total/7d/лифты/сессии/advisories/note, обновление из localStorage,
 * onOpenRunner, lazyBody, kit/44px, без hostile-API.
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrengthLogProgressCard } from '../StrengthLogProgressCard';
import { StrengthSportPlanView } from '../StrengthSportPlanView';
import {
  SESSION_LOG_KEY,
  type SSessionSetLog,
} from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import { buildLogProgress } from '../../../../engines/strength-sport/strength-sport-log-progress.engine';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

const SOURCE = readFileSync(resolve(__dirname, '..', 'StrengthLogProgressCard.tsx'), 'utf8');

function textOf(el: Element | null): string {
  return (el?.textContent || '').replace(/\s+/g, ' ').trim();
}

function setClipboard(value: unknown) {
  Object.defineProperty(navigator, 'clipboard', { value, configurable: true });
}

function restoreClipboard(orig: PropertyDescriptor | undefined) {
  if (orig) Object.defineProperty(navigator, 'clipboard', orig);
  else {
    try {
      delete (navigator as any).clipboard;
    } catch {
      /* noop */
    }
  }
}

function planFixture(over: Record<string, any> = {}): StrengthSportPlan {
  return {
    id: 'p-lp-ui',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 1,
    patternId: 'pattern-3',
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            day: 1,
            sessionTag: 'snatch_day',
            exercises: [
              {
                id: 'snatch',
                name: 'Рывок',
                sets: 2,
                reps: '3',
                workSets: [
                  { weight: 80, reps: 3, pct: 80 },
                  { weight: 80, reps: 3, pct: 80 },
                ],
              },
            ],
          },
        ],
      },
    ],
    workMax: { snatch: 100 },
    rationale: [],
    inputSnapshot: { mode: 'weightlifting', goal: 'strength', level: 'intermediate', weeks: 1, daysPerWeek: 2 },
    ...over,
  } as any;
}

function logRow(over: Record<string, any> = {}): SSessionSetLog {
  return {
    id: 'l1',
    planId: 'p-lp-ui',
    date: '2026-12-01',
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
    missedReps: 0,
    made: true,
    ts: Date.now() - 2 * 86400000,
    ...over,
  } as any;
}

function twoWeekPlanFixture(): StrengthSportPlan {
  const base = planFixture();
  return planFixture({
    weeks: 2,
    weeksData: [
      ...(base.weeksData as any[]),
      {
        week: 2,
        phase: 'intensification',
        deload: false,
        sessions: [
          {
            day: 1,
            sessionTag: 'snatch_day',
            exercises: [
              {
                id: 'snatch',
                name: 'Рывок',
                sets: 2,
                reps: '2',
                workSets: [
                  { weight: 85, reps: 2, pct: 85 },
                  { weight: 85, reps: 2, pct: 85 },
                ],
              },
            ],
          },
        ],
      },
    ],
  });
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('StrengthLogProgressCard: рендер и данные', () => {
  it('пустой журнал / null-план → пустое состояние role=status, summary «журнал пуст»', () => {
    const { container } = render(<StrengthLogProgressCard plan={makePlanSafe()} logs={[]} defaultOpen />);
    const empty = container.querySelector('[data-ss="log-progress-empty"]') as HTMLElement | null;
    expect(empty).toBeTruthy();
    expect(empty!.getAttribute('role')).toBe('status');
    expect(textOf(empty)).toContain('Журнал сессий пуст');
    expect(container.querySelector('[data-ss="log-progress-total"]')).toBeNull();
  });

  it('свёрнутая карточка показывает summary «журнал пуст»', () => {
    const { container } = render(<StrengthLogProgressCard plan={planFixture()} logs={[]} />);
    expect(textOf(container.querySelector('.ss-sec-sum'))).toBe('журнал пуст');
  });

  it('с логикой: total/7d/bands/лифты/сессии/note совпадают с buildLogProgress', () => {
    const plan = planFixture();
    const logs = [
      logRow({ id: 'a', setIndex: 0 }),
      logRow({ id: 'b', setIndex: 1, made: false, actualReps: 2, missedReps: 1 }),
    ];
    const report = buildLogProgress(plan, logs)!;
    const { container } = render(<StrengthLogProgressCard plan={plan} logs={logs} defaultOpen />);
    expect(textOf(container.querySelector('[data-ss="log-progress-total"]'))).toContain('1/2');
    expect(textOf(container.querySelector('[data-ss="log-progress-total"]'))).toContain('50%');
    expect(textOf(container.querySelector('[data-ss="log-progress-7d"]'))).toContain(
      String(report.analytics.recent7dVolumeKg),
    );
    const lift = container.querySelector('[data-ss="log-progress-lift"][data-ex="snatch"]') as HTMLElement | null;
    expect(lift).toBeTruthy();
    expect(textOf(lift)).toContain('Рывок');
    expect(textOf(lift)).toContain(`Лучший e1RM: ${report.lifts[0].bestE1rmKg}`);
    const session = container.querySelector('[data-ss="log-progress-session"]') as HTMLElement | null;
    expect(session).toBeTruthy();
    expect(session!.getAttribute('data-week')).toBe('1');
    expect(textOf(session)).toContain('2026-12-01');
    expect(textOf(container.querySelector('[data-ss="log-progress-note"]'))).toContain('Эпли');
    expect(container.querySelectorAll('[data-ss="log-progress-band"]').length).toBeGreaterThan(0);
  });

  it('кнопка «Обновить» перечитывает localStorage; onOpenRunner вызывается', () => {
    const onOpenRunner = vi.fn();
    const plan = planFixture();
    const { container } = render(<StrengthLogProgressCard plan={plan} onOpenRunner={onOpenRunner} defaultOpen />);
    expect(container.querySelector('[data-ss="log-progress-empty"]')).toBeTruthy();

    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([logRow()]));
    const refresh = container.querySelector('[data-ss="log-progress-refresh"]') as HTMLButtonElement;
    expect(refresh).toBeTruthy();
    expect(parseFloat(refresh.style.minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(refresh);
    expect(container.querySelector('[data-ss="log-progress-total"]')).toBeTruthy();
    expect(container.querySelector('[data-ss="log-progress-empty"]')).toBeNull();

    const openBtn = container.querySelector('[data-ss="log-progress-open-runner"]') as HTMLButtonElement;
    expect(openBtn).toBeTruthy();
    fireEvent.click(openBtn);
    expect(onOpenRunner).toHaveBeenCalledTimes(1);
  });

  it('controlled logs: «Обновить» вызывает onRefresh и показывает свежие logs после обновления родителя', () => {
    const onRefresh = vi.fn();
    const plan = planFixture();
    const { container, rerender } = render(
      <StrengthLogProgressCard plan={plan} logs={[]} onRefresh={onRefresh} defaultOpen />,
    );
    expect(container.querySelector('[data-ss="log-progress-empty"]')).toBeTruthy();
    const refresh = container.querySelector('[data-ss="log-progress-refresh"]') as HTMLButtonElement;
    fireEvent.click(refresh);
    expect(onRefresh).toHaveBeenCalledTimes(1);
    // Controlled-режим: карточка не читает localStorage сама — родитель отдаёт новые logs.
    expect(container.querySelector('[data-ss="log-progress-empty"]')).toBeTruthy();
    rerender(<StrengthLogProgressCard plan={plan} logs={[logRow()]} onRefresh={onRefresh} defaultOpen />);
    expect(container.querySelector('[data-ss="log-progress-empty"]')).toBeNull();
    expect(container.querySelector('[data-ss="log-progress-total"]')).toBeTruthy();
  });

  it('PlanView: «Обновить» в карточке перечитывает журнал по logTick (controlled sessionLogs)', () => {
    const plan = planFixture();
    const { container } = render(
      <StrengthSportPlanView
        plan={plan}
        mode="weightlifting"
        modeColor="#00e68a"
        days={1}
        bodyweight={80}
        sex="male"
        outside={null}
        outsideMetrics={null}
        expandedWeek={0}
        onToggleWeek={vi.fn()}
        onUpdateEx={vi.fn()}
        onUpdateSet={vi.fn()}
        onMoveEx={vi.fn()}
        onMedleyChange={vi.fn()}
        annual={null}
        onAnnualChange={vi.fn()}
        annualCycleSel={null}
        onAnnualCycleSel={vi.fn()}
        rankedCycles={[]}
        msg=""
        setMsg={vi.fn()}
        seasonGppWeeks={4}
        setSeasonGppWeeks={vi.fn()}
        seasonTransWeeks={2}
        setSeasonTransWeeks={vi.fn()}
        onExportProgram={vi.fn()}
        onBuildSeason={vi.fn()}
        onBuildAnnualFromCycles={vi.fn()}
      />,
    );
    const host = container.querySelector('[data-ss="log-progress"]') as HTMLElement;
    expect(host).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Прогресс по журналу/ }));
    expect(container.querySelector('[data-ss="log-progress-empty"]')).toBeTruthy();
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([logRow()]));
    fireEvent.click(container.querySelector('[data-ss="log-progress-refresh"]') as HTMLElement);
    expect(container.querySelector('[data-ss="log-progress-empty"]')).toBeNull();
    expect(container.querySelector('[data-ss="log-progress-total"]')).toBeTruthy();
  });

  it('план vs факт и недели: блоки совпадают с buildLogProgress, progressbar с aria-valuenow', () => {
    const base = planFixture();
    const twoWeekPlan = planFixture({
      weeks: 2,
      weeksData: [
        ...(base.weeksData as any[]),
        {
          week: 2,
          phase: 'intensification',
          deload: false,
          sessions: [
            {
              day: 1,
              sessionTag: 'snatch_day',
              exercises: [
                {
                  id: 'snatch',
                  name: 'Рывок',
                  sets: 2,
                  reps: '2',
                  workSets: [
                    { weight: 85, reps: 2, pct: 85 },
                    { weight: 85, reps: 2, pct: 85 },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
    const logs = [
      logRow({ id: 'a', setIndex: 0 }),
      logRow({ id: 'b', setIndex: 1, made: false, actualReps: 2, missedReps: 1 }),
    ];
    const report = buildLogProgress(twoWeekPlan, logs)!;
    const { container } = render(<StrengthLogProgressCard plan={twoWeekPlan} logs={logs} defaultOpen />);

    const fact = container.querySelector('[data-ss="log-progress-plan-fact"]') as HTMLElement | null;
    expect(fact).toBeTruthy();
    expect(textOf(fact)).toBe(
      `План vs факт: сеты ${report.totals.doneSets}/${report.totals.plannedSets} (${report.totals.donePct}%) · тоннаж ${report.totals.tonnageDoneKg}/${report.totals.tonnagePlannedKg} кг · сделано ${report.totals.madeSets} (${report.totals.madePct}%)`,
    );

    expect(container.querySelector('[data-ss="log-progress-weeks"]')).toBeTruthy();
    const rows = Array.from(container.querySelectorAll<HTMLElement>('[data-ss="log-progress-week"]'));
    expect(rows.length).toBe(2);
    expect(rows.length).toBe(report.weeks.length);
    expect(rows.map((el) => el.getAttribute('data-week'))).toEqual(['1', '2']);
    rows.forEach((row, i) => {
      const w = report.weeks[i];
      const bar = row.querySelector('[role="progressbar"]') as HTMLElement | null;
      expect(bar).toBeTruthy();
      expect(bar!.getAttribute('aria-label')).toBe(`Выполнение недели ${w.week}`);
      expect(bar!.getAttribute('aria-valuemin')).toBe('0');
      expect(bar!.getAttribute('aria-valuemax')).toBe('100');
      expect(bar!.getAttribute('aria-valuenow')).toBe(String(w.donePct));
      const text = textOf(row);
      if (w.doneSets > 0) {
        expect(text).toContain(`Нед ${w.week}: ${w.doneSets}/${w.plannedSets} сетов (${w.donePct}%)`);
        expect(text).toContain(`make ${w.madePct}%`);
        expect(text).toContain(`тоннаж ${w.tonnageDoneKg}/${w.tonnagePlannedKg} кг`);
        expect(text).toContain(`e1RM ${w.bestE1rmKg} кг`);
      } else {
        expect(text).toContain(`Нед ${w.week}: 0/${w.plannedSets} сетов · нет записей в журнале`);
        expect(text).not.toContain('make 0%');
        expect(text).not.toContain('e1RM 0 кг');
      }
    });
    // Неделя 2 без логов — честно «нет записей», без ложных 0%.
    expect(textOf(rows[1])).toContain('Нед 2: 0/2 сетов · нет записей в журнале');
    expect(textOf(rows[1])).not.toContain('(0%)');
  });

  it('по неделям по лифту: log-progress-lift-weeks и спаны недель с лучшим e1RM', () => {
    const plan = twoWeekPlanFixture();
    const logs = [
      logRow({ id: 'a', week: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, made: true }),
      logRow({
        id: 'b',
        week: 2,
        setIndex: 0,
        targetWeightKg: 85,
        targetReps: 2,
        actualWeightKg: 90,
        actualReps: 3,
        made: true,
      }),
    ];
    const report = buildLogProgress(plan, logs)!;
    const { container } = render(<StrengthLogProgressCard plan={plan} logs={logs} defaultOpen />);
    const lift = container.querySelector('[data-ss="log-progress-lift"][data-ex="snatch"]') as HTMLElement | null;
    expect(lift).toBeTruthy();
    const weeks = lift!.querySelector('[data-ss="log-progress-lift-weeks"]') as HTMLElement | null;
    expect(weeks).toBeTruthy();
    const spans = Array.from(weeks!.querySelectorAll<HTMLElement>('[data-ss="log-progress-lift-week"]'));
    expect(spans.map((el) => el.getAttribute('data-week'))).toEqual(['1', '2']);
    expect(spans[0].getAttribute('data-week')).toBe('1');
    expect(spans[1].getAttribute('data-week')).toBe('2');
    expect(textOf(spans[0])).toBe(
      `нед 1 — ${report.lifts[0].byWeek[0].bestE1rmKg} кг · план ${report.lifts[0].byWeek[0].plannedSets} / факт ${report.lifts[0].byWeek[0].attempts} · adherence ${report.lifts[0].byWeek[0].adherencePct}%`,
    );
    expect(textOf(spans[1])).toBe(
      `нед 2 — ${report.lifts[0].byWeek[1].bestE1rmKg} кг · план ${report.lifts[0].byWeek[1].plannedSets} / факт ${report.lifts[0].byWeek[1].attempts} · adherence ${report.lifts[0].byWeek[1].adherencePct}%`,
    );
    expect(textOf(spans[0])).toBe('нед 1 — 88 кг · план 2 / факт 1 · adherence 50%');
    expect(textOf(spans[1])).toBe('нед 2 — 99 кг · план 2 / факт 1 · adherence 50%');
    expect(textOf(weeks)).toBe(
      'По неделям: нед 1 — 88 кг · план 2 / факт 1 · adherence 50% · нед 2 — 99 кг · план 2 / факт 1 · adherence 50%',
    );
  });

  it('по неделям: неделя без валидного e1RM (0) — честно «—», без «0 кг»', () => {
    const plan = twoWeekPlanFixture();
    const logs = [
      logRow({ id: 'a', week: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, made: true }),
      logRow({
        id: 'zero',
        week: 2,
        setIndex: 0,
        targetWeightKg: 85,
        targetReps: 2,
        actualWeightKg: 0,
        actualReps: 0,
        made: false,
        missedReps: 2,
      }),
    ];
    const report = buildLogProgress(plan, logs)!;
    const { container } = render(<StrengthLogProgressCard plan={plan} logs={logs} defaultOpen />);
    const weeks = container.querySelector('[data-ss="log-progress-lift-weeks"]') as HTMLElement | null;
    expect(weeks).toBeTruthy();
    const spans = Array.from(weeks!.querySelectorAll<HTMLElement>('[data-ss="log-progress-lift-week"]'));
    expect(spans.map((el) => el.getAttribute('data-week'))).toEqual(['1', '2']);
    expect(textOf(spans[0])).toBe('нед 1 — 88 кг · план 2 / факт 1 · adherence 50%');
    expect(textOf(spans[1])).toBe('нед 2 — — · план 2 / факт 1 · adherence 50%');
    expect(textOf(weeks)).not.toContain('0 кг');
    expect(report.lifts[0].byWeek[1].bestE1rmKg).toBe(0);
  });

  it('лифт с нулевым e1RM/весом: «Лучший e1RM: —» и «лучший вес: —», без «0 кг»', () => {
    const plan = planFixture();
    const logs = [logRow({ id: 'z', setIndex: 0, actualWeightKg: 0, actualReps: 0, made: false, missedReps: 3 })];
    const { container } = render(<StrengthLogProgressCard plan={plan} logs={logs} defaultOpen />);
    const lift = container.querySelector('[data-ss="log-progress-lift"]') as HTMLElement | null;
    expect(lift).toBeTruthy();
    const text = textOf(lift);
    expect(text).toContain('Лучший e1RM: — · лучший вес: —');
    expect(text).not.toContain('0 кг');
  });

  it('defaultOpen=false + lazyBody: тело не в DOM до раскрытия', () => {
    const { container } = render(<StrengthLogProgressCard plan={planFixture()} logs={[logRow()]} />);
    expect(container.querySelectorAll('[data-ss="log-progress-total"]').length).toBe(0);
    const head = container.querySelector('.ss-sec-head') as HTMLButtonElement;
    expect(head.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(head);
    expect(head.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('[data-ss="log-progress-total"]')).toBeTruthy();
  });

  it('PR-блок: лог недели 2 (90×3 = 99) выше недели 1 (80×3 = 88) → log-progress-prs и строка рекорда', () => {
    const plan = twoWeekPlanFixture();
    const logs = [
      logRow({ id: 'a', week: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, made: true }),
      logRow({
        id: 'b',
        week: 2,
        setIndex: 0,
        targetWeightKg: 85,
        targetReps: 2,
        actualWeightKg: 90,
        actualReps: 3,
        made: true,
      }),
    ];
    const { container } = render(<StrengthLogProgressCard plan={plan} logs={logs} defaultOpen />);
    const prs = container.querySelector('[data-ss="log-progress-prs"]') as HTMLElement | null;
    expect(prs).toBeTruthy();
    expect(textOf(prs)).toContain('Личные рекорды (e1RM)');
    const pr = prs!.querySelector('[data-ss="log-progress-pr"][data-week="2"][data-ex="snatch"]') as HTMLElement | null;
    expect(pr).toBeTruthy();
    expect(textOf(pr)).toBe('Нед 2 · Рывок: e1RM 99 кг (было 88 кг)');
    expect(prs!.querySelectorAll('[data-ss="log-progress-pr"]').length).toBe(1);
  });

  it('PR: предыдущий максимум 0 → «(было —)» без ложного «0 кг»', () => {
    const plan = twoWeekPlanFixture();
    const logs = [
      logRow({ id: 'zero-w1', week: 1, setIndex: 0, actualWeightKg: 0, actualReps: 0, made: false, missedReps: 1 }),
      logRow({
        id: 'w2',
        week: 2,
        setIndex: 0,
        targetWeightKg: 80,
        targetReps: 3,
        actualWeightKg: 80,
        actualReps: 3,
        made: true,
      }),
    ];
    const report = buildLogProgress(plan, logs)!;
    expect(report.prEvents.length).toBe(1);
    const { container } = render(<StrengthLogProgressCard plan={plan} logs={logs} defaultOpen />);
    const pr = container.querySelector('[data-ss="log-progress-pr"]') as HTMLElement | null;
    expect(pr).toBeTruthy();
    expect(textOf(pr)).toContain('(было —)');
    expect(textOf(pr)).not.toContain('0 кг');
  });

  it('PR-блок отсутствует, если рекордов нет (только первая неделя — база)', () => {
    const plan = twoWeekPlanFixture();
    const logs = [logRow({ id: 'a', week: 1, setIndex: 0, actualWeightKg: 80, actualReps: 3, made: true })];
    const { container } = render(<StrengthLogProgressCard plan={plan} logs={logs} defaultOpen />);
    expect(container.querySelector('[data-ss="log-progress-prs"]')).toBeNull();
    expect(container.querySelector('[data-ss="log-progress-pr"]')).toBeNull();
  });

  it('кнопка «Копировать отчёт»: copyText → status ok, role=status, текст formatLogProgressText, type=button и ≥44px', async () => {
    const orig = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = vi.fn().mockResolvedValue(undefined);
    try {
      setClipboard({ writeText });
      const { container } = render(<StrengthLogProgressCard plan={planFixture()} logs={[logRow()]} defaultOpen />);
      const btn = container.querySelector('[data-ss="log-progress-copy"]') as HTMLButtonElement | null;
      expect(btn).toBeTruthy();
      expect(btn!.getAttribute('type')).toBe('button');
      expect(parseFloat(btn!.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
      expect(textOf(btn)).toBe('📋 Копировать отчёт');
      expect(container.querySelector('[data-ss="log-progress-copy-status"]')).toBeNull();

      fireEvent.click(btn!);
      await waitFor(() => {
        const st = container.querySelector('[data-ss="log-progress-copy-status"]');
        expect(st).toBeTruthy();
        expect(st!.getAttribute('data-copy-ok')).toBe('ok');
      });
      const status = container.querySelector('[data-ss="log-progress-copy-status"]') as HTMLElement;
      expect(status.getAttribute('data-copy-ok')).toBe('ok');
      expect(status.getAttribute('role')).toBe('status');
      expect(status.getAttribute('aria-live')).toBe('polite');
      expect(textOf(status)).toBe('Скопировано: отчёт прогресса');
      expect(writeText).toHaveBeenCalledTimes(1);
      const copied = String(writeText.mock.calls[0][0]);
      expect(copied).toContain('Прогресс по журналу');
      expect(copied).toContain('PR по неделям (cycleReport)');
    } finally {
      restoreClipboard(orig);
    }
  });

  it('кнопка «Копировать отчёт»: reject буфера → data-copy-ok="fail" и «Не удалось скопировать — буфер недоступен»', async () => {
    const orig = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    try {
      setClipboard({ writeText });
      const { container } = render(<StrengthLogProgressCard plan={planFixture()} logs={[logRow()]} defaultOpen />);
      const btn = container.querySelector('[data-ss="log-progress-copy"]') as HTMLButtonElement;
      expect(btn).toBeTruthy();
      fireEvent.click(btn);
      await waitFor(() => {
        expect(container.querySelector('[data-ss="log-progress-copy-status"]')?.textContent).toBe(
          'Не удалось скопировать — буфер недоступен',
        );
      });
      const status = container.querySelector('[data-ss="log-progress-copy-status"]') as HTMLElement;
      expect(status.getAttribute('data-copy-ok')).toBe('fail');
      expect(status.getAttribute('role')).toBe('status');
      expect(status.getAttribute('aria-live')).toBe('polite');
      expect(container.querySelectorAll('[data-ss="log-progress-copy-status"]')).toHaveLength(1);
      expect(writeText).toHaveBeenCalledTimes(1);
    } finally {
      restoreClipboard(orig);
    }
  });

  it('кнопка «Копировать отчёт»: гонка двух кликов — статус от последнего (copySeqRef)', async () => {
    const orig = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    let rejectFirst: ((e: Error) => void) | null = null;
    const first = new Promise<void>((_res, rej) => {
      rejectFirst = rej;
    });
    const writeText = vi
      .fn()
      .mockImplementationOnce(() => first)
      .mockImplementationOnce(() => Promise.resolve());
    try {
      setClipboard({ writeText });
      const { container } = render(<StrengthLogProgressCard plan={planFixture()} logs={[logRow()]} defaultOpen />);
      const btn = container.querySelector('[data-ss="log-progress-copy"]') as HTMLButtonElement;
      fireEvent.click(btn);
      fireEvent.click(btn);
      await waitFor(() => {
        expect(container.querySelector('[data-ss="log-progress-copy-status"]')?.getAttribute('data-copy-ok')).toBe(
          'ok',
        );
      });
      // Устаревший первый клик завершается отказом позже — статус не должен смениться на fail.
      rejectFirst!(new Error('late fail'));
      await new Promise((r) => setTimeout(r, 0));
      const status = container.querySelector('[data-ss="log-progress-copy-status"]') as HTMLElement;
      expect(status.getAttribute('data-copy-ok')).toBe('ok');
      expect(textOf(status)).toBe('Скопировано: отчёт прогресса');
      expect(writeText).toHaveBeenCalledTimes(2);
    } finally {
      restoreClipboard(orig);
    }
  });

  it('кнопка «Копировать отчёт» доступна при пустом журнале и копирует честный текст', async () => {
    const orig = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = vi.fn().mockResolvedValue(undefined);
    try {
      setClipboard({ writeText });
      const { container } = render(<StrengthLogProgressCard plan={planFixture()} logs={[]} defaultOpen />);
      expect(container.querySelector('[data-ss="log-progress-empty"]')).toBeTruthy();
      const btn = container.querySelector('[data-ss="log-progress-copy"]') as HTMLButtonElement | null;
      expect(btn).toBeTruthy();
      expect(btn!.getAttribute('type')).toBe('button');
      expect(parseFloat(btn!.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
      fireEvent.click(btn!);
      await waitFor(() => {
        expect(container.querySelector('[data-ss="log-progress-copy-status"]')?.getAttribute('data-copy-ok')).toBe(
          'ok',
        );
      });
      expect(writeText).toHaveBeenCalledTimes(1);
      const copied = String(writeText.mock.calls[0][0]);
      expect(copied).toContain('Прогресс по журналу');
      expect(copied).toContain('Журнал сессий пуст');
    } finally {
      restoreClipboard(orig);
    }
  });
});

describe('StrengthLogProgressCard: APK-контракт', () => {
  it('без hostile-API/select/checkbox; кнопки type=button и ≥44px', () => {
    expect(SOURCE).not.toMatch(/<select[\s>]/);
    expect(SOURCE).not.toMatch(/type=["']checkbox["']/);
    expect(SOURCE).not.toMatch(/window\.confirm/);
    expect(SOURCE).not.toMatch(/window\.open/);
    expect(SOURCE).not.toMatch(/window\.print/);
    expect(SOURCE).not.toMatch(/a\.download\s*=/);
    expect(SOURCE).not.toMatch(/<a[^>]+\bdownload\b/);
    expect(SOURCE).not.toMatch(/navigator\.clipboard/);
    expect(SOURCE).not.toMatch(/clipboard\.writeText/);
    expect(SOURCE).not.toMatch(/URL\.createObjectURL/);

    const { container } = render(
      <StrengthLogProgressCard plan={planFixture()} logs={[logRow()]} onOpenRunner={() => {}} defaultOpen />,
    );
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    const controls = Array.from(container.querySelectorAll<HTMLElement>('button, input'));
    expect(controls.length).toBeGreaterThan(0);
    for (const el of controls) {
      expect(parseFloat(el.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
      if (el.tagName === 'BUTTON') expect(el.getAttribute('type')).toBe('button');
    }
  });
});

function makePlanSafe(): StrengthSportPlan {
  return planFixture();
}
