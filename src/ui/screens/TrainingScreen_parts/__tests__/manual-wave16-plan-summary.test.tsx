/**
 * manual-wave16-plan-summary.test.tsx — сводная таблица плана (`PlanSummaryTable`)
 * для всех направлений ручного планировщика:
 *  - BB-регрессия (табы `.panel-week-tab`, схема/RIR/вес, переключение недель);
 *  - ARM / COMBAT / HYBRID: BB-подобные недели, пустые → карточка пустого состояния;
 *  - HYBRID форма 1 (embedded) и форма 2 (bbWeeks + ПЛ-цикл, как hybridMergedUserWeeks);
 *  - PL custom (`pl.customWeeks`): лифт-фолбэк, %1RM, RIR «—»/число, фазы/делод,
 *    multi-group sets («2×6 + 2×6», чипы с setCount);
 *  - PL LMS (`pl.sourceCycleId`): runtime/CSV-канон availableWeeks, фазы/делод/peak,
 *    подходы из `lmsCycleToSchedule`, pct=0 не «0%», multi-group sets;
 *  - протухший `sourceCycleId`: пустое состояние без customWeeks, fallback с ними;
 *  - showWeek вне диапазона → первая неделя; `React.memo` на экспорте.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createBlank } from '../../../../engines/user-program/program-store';
import type { PLWeek, UserProgram, UserWeek } from '../../../../engines/user-program/user-program.types';
import type { SRCycleTemplate } from '../../../../data/lms-cycles/lms-types';
import { PlanSummaryTable } from '../editor-panels/summary';
import { buildPlanSummaryModel } from '../editor-panels/plan-summary-model';
import { getCycleById } from '../../../../data/lms-cycles/lms-cycle-index';
import { cloneCycleTemplate } from '../../../../data/lms-cycles/lms-cycle-clone';
import { expandCycleWeeks, lmsCycleToSchedule } from '../../../../engines/lms/lms-to-pl';
import { hybridPlDowBySession } from '../../../../engines/manual-constructor/hybrid-export.shared';

/**
 * Точечные подмены циклов (как в manual-export-apk.test.ts) — в реестре нет
 * циклов с `phase: 'build' | 'peak'`, поэтому берём клон и добавляем разметку.
 */
const cycleOverrides = vi.hoisted(() => new Map<string, SRCycleTemplate>());

vi.mock('../../../../data/lms-cycles/lms-cycle-index', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../data/lms-cycles/lms-cycle-index')>();
  return {
    ...actual,
    getCycleById: (id: string) => cycleOverrides.get(id) ?? actual.getCycleById(id),
  };
});

afterEach(() => {
  cleanup();
  cycleOverrides.clear();
});

function bbWeek(
  n: number,
  exerciseName: string,
  opts: { phase?: UserWeek['phase']; deload?: boolean; focus?: string } = {},
): UserWeek {
  return {
    week: n,
    phase: opts.phase ?? 'accumulation',
    deload: opts.deload ?? false,
    sessions: [
      {
        id: `s-${n}`,
        name: `День ${n}`,
        focus: opts.focus ?? 'грудь',
        dayOfWeek: 0,
        blocks: [
          {
            id: `b-${n}`,
            type: 'compound',
            exerciseName,
            muscle: 'chest',
            role: 'primary',
            sets: [
              { reps: 8, rir: 2, weight: 100 },
              { reps: 6, rir: 1, weight: 110 },
            ],
          },
        ],
      },
    ],
  };
}

function lmsPlProgram(cycleId: string): UserProgram {
  const program = createBlank('pl');
  program.meta.title = 'ПЛ цикл';
  program.pl!.sourceCycleId = cycleId;
  program.pl!.schedule = [
    { sessionIdx: 0, dayOfWeek: 0 },
    { sessionIdx: 1, dayOfWeek: 2 },
    { sessionIdx: 2, dayOfWeek: 4 },
  ];
  program.pl!.workMax = { squat: 150, bench: 100, dead: 180 };
  return program;
}

function dowMapOf(program: UserProgram): Record<number, number> {
  const dowBySession: Record<number, number> = {};
  for (const s of program.pl!.schedule) dowBySession[s.sessionIdx] = s.dayOfWeek;
  return dowBySession;
}

/** Runtime/CSV-канон числа LMS-недель (`availableWeeks`, как в export-pro). */
function expectedLmsWeeks(cycle: SRCycleTemplate, program: UserProgram): number {
  const available = expandCycleWeeks(cycle).length;
  const declared = Math.max(1, cycle.meta.weeks || program.meta.weeks || 4);
  return Math.max(1, Math.min(52, available > 0 ? Math.min(declared, available) : declared));
}

function expectEmptySummary(container: HTMLElement): void {
  expect(container.querySelector('[data-plan-summary-empty]')).not.toBeNull();
  expect(container.querySelectorAll('.panel-week-tab')).toHaveLength(0);
  expect(container.textContent).toContain('Таблица недоступна');
}

describe('PlanSummaryTable: BB / ARM / COMBAT / HYBRID', () => {
  it('BB-регрессия: 2 недели, табы, схема/RIR/вес, переключение showWeek', () => {
    const program = createBlank('bb');
    program.meta.title = 'ББ регресс';
    program.bb!.weeks = [bbWeek(1, 'Жим лёжа'), bbWeek(2, 'Тяга', { phase: 'deload', deload: true })];
    const onShowWeekChange = vi.fn();
    const { container, rerender } = render(
      <PlanSummaryTable program={program} showWeek={1} onShowWeekChange={onShowWeekChange} />,
    );

    const tabs = container.querySelectorAll('.panel-week-tab');
    expect(tabs).toHaveLength(2);
    expect(tabs[0].textContent).toBe('Н1');
    expect(tabs[1].textContent).toBe('Н2🟢');
    expect(container.textContent).toContain('📋 План: ББ регресс');
    expect(container.textContent).toContain('2 нед · 4 дн/нед');
    expect(container.textContent).toContain('Жим лёжа');
    expect(container.textContent).toContain('2×8');
    expect(container.textContent).toContain('R2');
    expect(container.textContent).toContain('100кг');

    fireEvent.click(tabs[1]);
    expect(onShowWeekChange).toHaveBeenCalledWith(2);

    rerender(<PlanSummaryTable program={program} showWeek={2} onShowWeekChange={onShowWeekChange} />);
    expect(container.textContent).toContain('Тяга');
    expect(container.textContent).toContain('Разгрузка');
  });

  it('ARM: недели arm.weeks рендерятся как BB; пустые → карточка пустого состояния', () => {
    const program = createBlank('arm');
    program.arm!.weeks = [bbWeek(1, 'Арм-тяга'), bbWeek(2, 'Кистевой сгиб')];
    program.meta.weeks = 2;
    const { container, rerender } = render(<PlanSummaryTable program={program} />);

    expect(container.querySelectorAll('.panel-week-tab')).toHaveLength(2);
    expect(container.textContent).toContain('Арм-тяга');
    expect(container.textContent).toContain('2×8');

    const emptyArm: UserProgram = { ...program, arm: { ...program.arm!, weeks: [] } };
    rerender(<PlanSummaryTable program={emptyArm} />);
    expectEmptySummary(container);
  });

  it('COMBAT: недели combat.weeks рендерятся как BB; пустые → карточка пустого состояния', () => {
    const program = createBlank('combat');
    program.combat!.weeks = [bbWeek(1, 'Джеб-кросс'), bbWeek(2, 'Боковая')];
    program.meta.weeks = 2;
    const { container, rerender } = render(<PlanSummaryTable program={program} />);

    expect(container.querySelectorAll('.panel-week-tab')).toHaveLength(2);
    expect(container.textContent).toContain('Джеб-кросс');
    expect(container.textContent).toContain('2×8');

    const emptyCombat: UserProgram = { ...program, combat: { ...program.combat!, weeks: [] } };
    rerender(<PlanSummaryTable program={emptyCombat} />);
    expectEmptySummary(container);
  });

  it('HYBRID без валидного цикла: hybrid.bbWeeks рендерится как BB; пустые → карточка', () => {
    const program = createBlank('hybrid');
    program.hybrid!.plRef = { sourceCycleId: 'missing-cycle', sessionIndices: [] };
    program.hybrid!.bbWeeks = [bbWeek(1, 'Гибрид-жим'), bbWeek(2, 'Гибрид-тяга')];
    const { container, rerender } = render(<PlanSummaryTable program={program} />);

    expect(container.querySelectorAll('.panel-week-tab')).toHaveLength(2);
    expect(container.textContent).toContain('Гибрид-жим');
    expect(container.textContent).toContain('2×8');

    const emptyHybrid: UserProgram = {
      ...program,
      hybrid: { ...program.hybrid!, plRef: { sourceCycleId: 'missing-cycle', sessionIndices: [] }, bbWeeks: [] },
    };
    rerender(<PlanSummaryTable program={emptyHybrid} />);
    expectEmptySummary(container);
  });

  it('showWeek вне диапазона (99/0) → fallback на первую неделю без падения', () => {
    const bb = createBlank('bb');
    bb.bb!.weeks = [bbWeek(1, 'Первая-ББ'), bbWeek(2, 'Вторая-ББ')];
    const { container, rerender } = render(<PlanSummaryTable program={bb} showWeek={99} />);
    expect(container.querySelectorAll('.panel-week-tab')).toHaveLength(2);
    expect(container.textContent).toContain('Первая-ББ');
    rerender(<PlanSummaryTable program={bb} showWeek={0} />);
    expect(container.textContent).toContain('Первая-ББ');

    const pl = lmsPlProgram('cycle-01');
    const sched1 = lmsCycleToSchedule('cycle-01', pl.pl!.workMax, dowMapOf(pl), 1);
    rerender(<PlanSummaryTable program={pl} showWeek={99} />);
    expect(container.querySelectorAll('.panel-week-tab')).toHaveLength(expectedLmsWeeks(getCycleById('cycle-01')!, pl));
    expect(container.textContent).toContain(sched1[0].exercises[0].name);
    rerender(<PlanSummaryTable program={pl} showWeek={0} />);
    expect(container.textContent).toContain(sched1[0].exercises[0].name);
    expect(container.querySelector('[data-plan-summary-empty]')).toBeNull();
  });
});

describe('PlanSummaryTable: HYBRID форма 2 (bbWeeks + plRef.sourceCycleId)', () => {
  it('createBlank(hybrid): bbWeeks пуст → ПЛ-недели цикла рендерятся (не пусто)', () => {
    const program = createBlank('hybrid');
    const cycle = getCycleById('cycle-01')!;
    const expectedWeeks = Math.max(
      1,
      Math.min(52, program.hybrid!.weeksOverride ?? cycle.meta.weeks ?? program.meta.weeks ?? 4),
    );
    expect(program.hybrid!.bbWeeks).toHaveLength(0);
    expect(expectedWeeks).toBe(8);

    const { container } = render(<PlanSummaryTable program={program} showWeek={1} />);
    expect(container.querySelectorAll('.panel-week-tab')).toHaveLength(expectedWeeks);
    expect(container.querySelector('[data-plan-summary-empty]')).toBeNull();

    const wm = program.hybrid!.workMax!;
    const dow = hybridPlDowBySession(program.hybrid, cycle.meta.sessionsPerWeek ?? program.meta.daysPerWeek ?? 3, 1);
    const sched = lmsCycleToSchedule('cycle-01', { squat: wm.squat, bench: wm.bench, dead: wm.deadlift }, dow, 1);
    const ex = sched[0].exercises[0];
    const st = ex.sets[0];
    expect(container.textContent).toContain(ex.name);
    expect(container.textContent).toContain(`${st.sets}×${st.reps}`);
    expect(st.weight).toBeGreaterThan(0);
    expect(container.textContent).toContain(`${st.weight}кг`);
    expect(container.textContent).toContain(`${Math.round(st.pct * 10000) / 100}%`);
    expect(container.textContent).toContain('День 1 (Пн)');
    expect(buildPlanSummaryModel(program, 1)!.weeks[0].days).toHaveLength(sched.length);
  });

  it('bbWeeks + цикл: дни объединяются (ББ + ПЛ), фаза/делод из ПЛ-недели', () => {
    const base4 = getCycleById('cycle-bb-12')!;
    const cycle = cloneCycleTemplate(base4);
    cycle.meta.id = 'test-hybrid-merged';
    cycle.meta.weeks = 4;
    cycle.meta.deloadWeeks = [];
    cycle.meta.phases = [
      { weekStart: 1, weekEnd: 2, phase: 'build' },
      { weekStart: 3, weekEnd: 4, phase: 'peak' },
    ];
    cycleOverrides.set(cycle.meta.id, cycle);

    const program = createBlank('hybrid');
    program.hybrid!.plRef = { sourceCycleId: cycle.meta.id, sessionIndices: [0, 1, 2] };
    program.hybrid!.weeksOverride = 2;
    program.hybrid!.workMax = { squat: 120, bench: 100, deadlift: 140 };
    program.hybrid!.bbWeeks = [bbWeek(1, 'ББ-жим'), bbWeek(2, 'ББ-тяга')];

    const plWorkMax = { squat: 120, bench: 100, dead: 140 };
    const dow = hybridPlDowBySession(program.hybrid, cycle.meta.sessionsPerWeek ?? program.meta.daysPerWeek ?? 3, 1);
    const sched = lmsCycleToSchedule(cycle.meta.id, plWorkMax, dow, 1);

    const model = buildPlanSummaryModel(program, 1)!;
    expect(model.weeks.map((w) => w.week)).toEqual([1, 2]);
    expect(model.weeks[0].phase).toBe('intensification');
    expect(model.weeks[0].deload).toBe(false);
    expect(model.weeks[0].days).toHaveLength(1 + sched.length);
    // Порядок как в hybridMergedUserWeeks: [...bb.sessions, ...pl.sessions].
    expect(model.weeks[0].days[0].blocks[0].exerciseName).toBe('ББ-жим');
    expect(model.weeks[0].days[1].blocks[0].exerciseName).toBe(sched[0].exercises[0].name);

    const { container } = render(<PlanSummaryTable program={program} showWeek={1} />);
    expect(container.querySelectorAll('.panel-week-tab')).toHaveLength(2);
    expect(container.textContent).toContain('ББ-жим');
    expect(container.textContent).toContain('Интенсификация');
    expect(container.textContent).toContain(sched[0].exercises[0].name);
    expect((container.textContent?.match(/ подх\./g) ?? []).length).toBe(1 + sched.length);
  });

  it('без weeksOverride: meta.weeks > раскладки → available-канон; weeksOverride не клампится', () => {
    const base4 = getCycleById('bulgarian')!;
    expect(base4.weeks).toHaveLength(4);
    const cycle = cloneCycleTemplate(base4);
    cycle.meta.id = 'test-summary-hybrid-available';
    cycle.meta.weeks = 8;
    cycleOverrides.set(cycle.meta.id, cycle);

    const program = createBlank('hybrid');
    program.meta.id = 'hybrid-available-summary';
    program.hybrid!.plRef = { sourceCycleId: cycle.meta.id, sessionIndices: [0, 1, 2] };
    program.hybrid!.bbWeeks = [];
    program.hybrid!.weeksOverride = undefined;

    const model = buildPlanSummaryModel(program, 1)!;
    expect(model.weeks.map((w) => w.week)).toEqual([1, 2, 3, 4]);

    const { container, rerender } = render(<PlanSummaryTable program={program} showWeek={1} />);
    expect(container.querySelectorAll('.panel-week-tab')).toHaveLength(4);
    expect(container.textContent).not.toContain('Неделя 5');

    // Явный override (6) не клампится к 4-недельной раскладке: недели 5–6 повторяют цикл.
    const withOverride: UserProgram = {
      ...program,
      hybrid: { ...program.hybrid!, weeksOverride: 6 },
    };
    expect(buildPlanSummaryModel(withOverride, 1)!.weeks.map((w) => w.week)).toEqual([1, 2, 3, 4, 5, 6]);
    rerender(<PlanSummaryTable program={withOverride} showWeek={1} />);
    expect(container.querySelectorAll('.panel-week-tab')).toHaveLength(6);
  });

  it('форма 1 (embedded: plInBbWeeks) — только bbWeeks, цикл не разворачивается', () => {
    const program = createBlank('hybrid');
    program.hybrid!.plRef = { sourceCycleId: 'cycle-01', sessionIndices: [0, 1, 2] };
    program.hybrid!.plInBbWeeks = true;
    program.hybrid!.bbWeeks = [bbWeek(1, 'Встроенный-ББ')];

    const model = buildPlanSummaryModel(program, 1)!;
    expect(model.weeks).toHaveLength(1);
    expect(model.weeks[0].days).toHaveLength(1);

    const { container } = render(<PlanSummaryTable program={program} />);
    expect(container.querySelectorAll('.panel-week-tab')).toHaveLength(1);
    expect(container.textContent).toContain('Встроенный-ББ');
    expect(container.textContent).not.toContain('Присед');
    expect(container.textContent).not.toContain('Жим лежа');
  });

  it('embedded по старому focus-признаку (squat/bench/deadlift/other) тоже не дублирует цикл', () => {
    const program = createBlank('hybrid');
    program.hybrid!.plRef = { sourceCycleId: 'cycle-01', sessionIndices: [0, 1, 2] };
    program.hybrid!.bbWeeks = [bbWeek(1, 'Фокус-ПЛ', { focus: 'squat' })];
    const { container } = render(<PlanSummaryTable program={program} />);
    expect(container.querySelectorAll('.panel-week-tab')).toHaveLength(1);
    expect(container.textContent).toContain('Фокус-ПЛ');
    expect(container.textContent).not.toContain('Присед');
  });
});

describe('PlanSummaryTable: PL custom (customWeeks)', () => {
  function customPlProgram(): UserProgram {
    const program = createBlank('pl');
    program.meta.title = 'ПЛ своя';
    program.meta.weeks = 2;
    const weeks: PLWeek[] = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        days: [
          {
            name: 'Тяжёлый присед',
            dayOfWeek: 0,
            exercises: [
              {
                name: '',
                lift: 'squat',
                muscle: 'quads',
                sets: [{ pct: 0.75, reps: 5, sets: 4, rir: undefined }],
              },
              {
                name: 'Жим штанги',
                lift: 'bench',
                note: 'локти под собой',
                sets: [{ pct: 0.8, reps: 3, sets: 3, rir: 2 }],
              },
            ],
          },
        ],
      },
      {
        week: 2,
        phase: 'deload',
        deload: true,
        days: [
          {
            name: 'Разгрузка тяги',
            dayOfWeek: 2,
            exercises: [{ name: '', lift: 'dead', sets: [{ pct: 0.6, reps: 5, sets: 2, rir: 3 }] }],
          },
        ],
      },
    ];
    program.pl!.sourceCycleId = null;
    program.pl!.customWeeks = weeks;
    return program;
  }

  it('схема/проценты/RIR, лифт-фолбэк, фазы и переключение недель', () => {
    const program = customPlProgram();
    const onShowWeekChange = vi.fn();
    const { container, rerender } = render(
      <PlanSummaryTable program={program} showWeek={1} onShowWeekChange={onShowWeekChange} />,
    );

    const tabs = container.querySelectorAll('.panel-week-tab');
    expect(tabs).toHaveLength(2);
    expect(tabs[0].textContent).toBe('Н1');
    expect(tabs[1].textContent).toBe('Н2🟢');
    expect(container.textContent).toContain('📋 План: ПЛ своя');
    // лифт-фолбэк: ex.name пустой, lift='squat' → «Присед»
    expect(container.textContent).toContain('Присед');
    expect(container.textContent).toContain('4×5');
    expect(container.textContent).toContain('75%');
    expect(container.textContent).toContain('R—');
    expect(container.textContent).toContain('Жим штанги');
    expect(container.textContent).toContain('3×3');
    expect(container.textContent).toContain('80%');
    expect(container.textContent).toContain('R2');
    expect(container.textContent).toContain('Накопление');

    // Раскрытие блока: мышца и заметка упражнения.
    fireEvent.click(screen.getByText('Присед'));
    expect(container.textContent).toContain('Квадрицепсы');
    fireEvent.click(screen.getByText('Жим штанги'));
    expect(container.textContent).toContain('локти под собой');

    fireEvent.click(tabs[1]);
    expect(onShowWeekChange).toHaveBeenCalledWith(2);

    rerender(<PlanSummaryTable program={program} showWeek={2} onShowWeekChange={onShowWeekChange} />);
    expect(container.textContent).toContain('Тяга');
    expect(container.textContent).toContain('2×5');
    expect(container.textContent).toContain('60%');
    expect(container.textContent).toContain('R3');
    expect(container.textContent).toContain('Разгрузка');
  });

  it('multi-group sets: «Схема» по всем группам, чипы с множителем setCount, сумма подходов', () => {
    const program = createBlank('pl');
    program.meta.weeks = 1;
    program.pl!.sourceCycleId = null;
    program.pl!.customWeeks = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        days: [
          {
            name: 'День 1',
            dayOfWeek: 0,
            exercises: [
              {
                name: 'Присед волна',
                lift: 'squat',
                sets: [
                  { pct: 0.68, reps: 6, sets: 2, rir: 2 },
                  { pct: 0.75, reps: 6, sets: 2, rir: 1 },
                ],
              },
            ],
          },
        ],
      },
    ];

    const model = buildPlanSummaryModel(program, 1)!;
    const block = model.weeks[0].days[0].blocks[0];
    expect(block.schemeLabel).toBe('2×6 + 2×6');
    expect(block.setCount).toBe(4);

    const { container } = render(<PlanSummaryTable program={program} showWeek={1} />);
    expect(container.textContent).toContain('2×6 + 2×6');
    expect(container.textContent).toContain('4 подх.');
    expect(container.textContent).not.toContain('2×6×'); // чипы ещё не раскрыты

    fireEvent.click(screen.getByText('Присед волна'));
    expect(container.textContent).toContain('2×6×R2 · 68%');
    expect(container.textContent).toContain('2×6×R1 · 75%');
  });

  it('нет customWeeks или нет дней с упражнениями → карточка пустого состояния', () => {
    const program = createBlank('pl');
    program.pl!.sourceCycleId = null;
    program.pl!.customWeeks = [];
    const { container, rerender } = render(<PlanSummaryTable program={program} />);
    expectEmptySummary(container);

    const noExercises: UserProgram = {
      ...program,
      pl: {
        ...program.pl!,
        customWeeks: [{ week: 1, phase: 'accumulation', deload: false, days: [{ name: 'Пусто', exercises: [] }] }],
      },
    };
    rerender(<PlanSummaryTable program={noExercises} />);
    expectEmptySummary(container);
  });
});

describe('PlanSummaryTable: PL LMS (sourceCycleId)', () => {
  it('cycle-01: табы по runtime/CSV-канону availableWeeks, неделя из lmsCycleToSchedule', () => {
    const program = lmsPlProgram('cycle-01');
    const cycle = getCycleById('cycle-01')!;
    const expectedWeeks = expectedLmsWeeks(cycle, program);
    const dowBySession = dowMapOf(program);
    const { container, rerender } = render(<PlanSummaryTable program={program} showWeek={1} />);

    // В createBlank('pl') остаётся customWeeks-скелет, но валидный цикл приоритетнее.
    expect(container.querySelectorAll('.panel-week-tab')).toHaveLength(expectedWeeks);
    expect(expectedWeeks).toBe(12);

    const sched1 = lmsCycleToSchedule('cycle-01', program.pl!.workMax, dowBySession, 1);
    const ex1 = sched1[0].exercises[0];
    const st1 = ex1.sets[0];
    expect(container.textContent).toContain('День 1 (Пн)');
    expect(container.textContent).toContain(ex1.name);
    expect(container.textContent).toContain(`${st1.sets}×${st1.reps}`);
    expect(st1.weight).toBeGreaterThan(0);
    expect(container.textContent).toContain(`${st1.weight}кг`);
    expect(container.textContent).toContain(`${Math.round(st1.pct * 10000) / 100}%`);
    expect(container.textContent).toContain(`R${st1.rir}`);

    // Неделя 3: cycle-01 меняет % и число подходов (5×6, 62%, 92.5 кг).
    rerender(<PlanSummaryTable program={program} showWeek={3} />);
    const sched3 = lmsCycleToSchedule('cycle-01', program.pl!.workMax, dowBySession, 3);
    const ex3 = sched3[0].exercises[0];
    const st3 = ex3.sets[0];
    expect(container.querySelectorAll('.panel-week-tab')).toHaveLength(expectedWeeks);
    expect(container.textContent).toContain(`${st3.sets}×${st3.reps}`);
    expect(container.textContent).toContain(`${Math.round(st3.pct * 10000) / 100}%`);
    expect(container.textContent).toContain(`${st3.weight}кг`);
  });

  it('cycle-bb-11: делод недель 5/9 из deloadWeeks (🟢 на табе + фаза «Разгрузка»)', () => {
    const program = lmsPlProgram('cycle-bb-11');
    const { container, rerender } = render(<PlanSummaryTable program={program} showWeek={5} />);

    let tabs = container.querySelectorAll('.panel-week-tab');
    expect(tabs).toHaveLength(12);
    expect(tabs[4].textContent).toBe('Н5🟢');
    expect(tabs[5].textContent).toBe('Н6');
    expect(container.textContent).toContain('Разгрузка');

    rerender(<PlanSummaryTable program={program} showWeek={6} />);
    tabs = container.querySelectorAll('.panel-week-tab');
    expect(tabs[5].textContent).toBe('Н6');
    expect(container.textContent).toContain('Накопление');
  });

  it('фазы LMS: build → intensification, peak → peaking, deload (sourcePhases приоритетнее phases)', () => {
    const base4 = getCycleById('cycle-bb-12')!;
    expect(base4).toBeTruthy();

    const withPhases = cloneCycleTemplate(base4);
    withPhases.meta.id = 'test-summary-phases';
    withPhases.meta.deloadWeeks = [];
    withPhases.meta.phases = [
      { weekStart: 1, weekEnd: 2, phase: 'build' },
      { weekStart: 3, weekEnd: 3, phase: 'peak' },
      { weekStart: 4, weekEnd: 4, phase: 'deload' },
    ];
    cycleOverrides.set(withPhases.meta.id, withPhases);

    const program = lmsPlProgram(withPhases.meta.id);
    const { container, rerender } = render(<PlanSummaryTable program={program} showWeek={1} />);
    expect(container.querySelectorAll('.panel-week-tab')).toHaveLength(4);
    expect(container.textContent).toContain('Интенсификация');
    expect(container.querySelectorAll('.panel-week-tab')[3].textContent).toBe('Н4🟢');

    rerender(<PlanSummaryTable program={program} showWeek={3} />);
    expect(container.textContent).toContain('Пик');

    rerender(<PlanSummaryTable program={program} showWeek={4} />);
    expect(container.textContent).toContain('Разгрузка');

    const withSourcePhases = cloneCycleTemplate(base4);
    withSourcePhases.meta.id = 'test-summary-source-phases';
    withSourcePhases.meta.deloadWeeks = [];
    withSourcePhases.meta.phases = [{ weekStart: 1, weekEnd: 4, phase: 'deload' }];
    withSourcePhases.meta.sourcePhases = [
      { weekStart: 1, weekEnd: 2, phase: 'build' },
      { weekStart: 3, weekEnd: 4, phase: 'peak' },
    ];
    cycleOverrides.set(withSourcePhases.meta.id, withSourcePhases);

    const sourceProgram = lmsPlProgram(withSourcePhases.meta.id);
    rerender(<PlanSummaryTable program={sourceProgram} showWeek={1} />);
    expect(container.textContent).toContain('Интенсификация');
    expect(container.textContent).not.toContain('Разгрузка');
  });

  it('period: peak без phases/deloadWeeks → фаза peaking', () => {
    const base4 = getCycleById('cycle-bb-12')!;
    const peak = cloneCycleTemplate(base4);
    peak.meta.id = 'test-summary-peak';
    peak.meta.period = 'peak';
    peak.meta.weeks = 4;
    peak.meta.deloadWeeks = [];
    peak.meta.phases = undefined;
    peak.meta.sourcePhases = undefined;
    cycleOverrides.set(peak.meta.id, peak);

    const program = lmsPlProgram(peak.meta.id);
    const model = buildPlanSummaryModel(program, 1)!;
    expect(model.weeks[0].phase).toBe('peaking');
    const { container } = render(<PlanSummaryTable program={program} showWeek={1} />);
    expect(container.textContent).toContain('Пик');
  });

  it('totalWeeks — runtime-канон availableWeeks: meta.weeks 8 при раскладке 4 недели → 4 таба', () => {
    const base = getCycleById('bulgarian')!;
    expect(base).toBeTruthy();
    expect(base.weeks).toHaveLength(4);
    const clone = cloneCycleTemplate(base);
    clone.meta.id = 'test-summary-8x4';
    clone.meta.weeks = 8;
    cycleOverrides.set(clone.meta.id, clone);

    const program = lmsPlProgram(clone.meta.id);
    expect(expectedLmsWeeks(clone, program)).toBe(4);
    const { container } = render(<PlanSummaryTable program={program} showWeek={1} />);
    expect(container.querySelectorAll('.panel-week-tab')).toHaveLength(4);
    expect(container.querySelectorAll('.panel-week-tab')[0].textContent).toContain('Н1');
  });

  it('LMS pct: 0 не показывается как «0%» (в колонке «Вес» и чипах)', () => {
    const base4 = getCycleById('cycle-bb-12')!;
    const zero = cloneCycleTemplate(base4);
    zero.meta.id = 'test-summary-pct-zero';
    zero.meta.weeks = 1;
    zero.meta.deloadWeeks = [];
    zero.meta.phases = undefined;
    zero.meta.sourcePhases = undefined;
    zero.meta.period = 'strength';
    zero.week1 = [
      {
        exercises: [
          {
            name: 'Тест-ноль',
            group: 'ОФП',
            coef: 1,
            mnosz: 1,
            sets: [{ pct: 0, reps: 5, sets: 3, rir: 2 }],
          },
        ],
      },
    ];
    cycleOverrides.set(zero.meta.id, zero);

    const program = lmsPlProgram(zero.meta.id);
    const { container } = render(<PlanSummaryTable program={program} showWeek={1} />);
    expect(container.textContent).toContain('Тест-ноль');
    expect(container.textContent).toContain('3×5');
    expect(container.textContent).toContain('R2');
    expect(container.textContent).not.toContain('0%');

    fireEvent.click(screen.getByText('Тест-ноль'));
    expect(container.textContent).toContain('3×5×R2');
    expect(container.textContent).not.toContain('0%');
  });

  it('multi-group LMS: «Схема» суммирует группы, чипы показывают setCount, сумма подходов', () => {
    const base4 = getCycleById('cycle-bb-12')!;
    const multi = cloneCycleTemplate(base4);
    multi.meta.id = 'test-summary-multigroup';
    multi.meta.weeks = 1;
    multi.meta.deloadWeeks = [];
    multi.meta.phases = undefined;
    multi.meta.sourcePhases = undefined;
    multi.meta.period = 'strength';
    multi.week1 = [
      {
        exercises: [
          {
            name: 'Присед-волна',
            group: 'ПР',
            coef: 1,
            mnosz: 1,
            sets: [
              { pct: 0.68, reps: 6, sets: 2, rir: 2 },
              { pct: 0.75, reps: 6, sets: 2, rir: 1 },
            ],
          },
        ],
      },
    ];
    cycleOverrides.set(multi.meta.id, multi);

    const program = lmsPlProgram(multi.meta.id);
    const sched = lmsCycleToSchedule(multi.meta.id, program.pl!.workMax, dowMapOf(program), 1);
    const sets = sched[0].exercises[0].sets;
    const pctText = (pct: number) => `${Math.round(pct * 10000) / 100}%`;

    const model = buildPlanSummaryModel(program, 1)!;
    const block = model.weeks[0].days[0].blocks[0];
    expect(block.schemeLabel).toBe('2×6 + 2×6');
    expect(block.setCount).toBe(4);

    const { container } = render(<PlanSummaryTable program={program} showWeek={1} />);
    expect(container.textContent).toContain('2×6 + 2×6');
    expect(container.textContent).toContain('4 подх.');

    fireEvent.click(screen.getByText('Присед-волна'));
    const chip = (s: (typeof sets)[number]) =>
      `${s.sets}×${s.reps}×R${s.rir}${s.weight > 0 ? `@${s.weight}кг` : ''} · ${pctText(s.pct)}`;
    expect(container.textContent).toContain(chip(sets[0]));
    expect(container.textContent).toContain(chip(sets[1]));
  });

  it('протухший sourceCycleId: карточка пустого состояния без customWeeks, fallback с ними', () => {
    const program = createBlank('pl');
    program.pl!.sourceCycleId = 'missing-cycle';
    program.pl!.customWeeks = [];
    const { container, rerender } = render(<PlanSummaryTable program={program} />);
    expectEmptySummary(container);

    const fallback = createBlank('pl');
    fallback.pl!.sourceCycleId = 'missing-cycle';
    // createBlank('pl') содержит customWeeks с упражнениями (lift squat/bench/dead)
    rerender(<PlanSummaryTable program={fallback} />);
    expect(container.querySelectorAll('.panel-week-tab')).toHaveLength(1);
    expect(container.querySelector('[data-plan-summary-empty]')).toBeNull();
    expect(container.textContent).toContain('Присед');
    expect(container.textContent).toContain('75%');
  });
});

describe('PlanSummaryTable: memo', () => {
  it('экспорт обёрнут в React.memo', () => {
    expect((PlanSummaryTable as unknown as { $$typeof?: symbol }).$$typeof).toBe(Symbol.for('react.memo'));
  });
});

describe('PlanSummaryTable: доступность (ARIA tabs/tabpanel, 44px, клавиатура)', () => {
  function bbA11yProgram(): UserProgram {
    const program = createBlank('bb');
    program.meta.id = 'bb-a11y';
    program.meta.title = 'ББ доступность';
    program.bb!.weeks = [
      bbWeek(1, 'Жим лёжа'),
      bbWeek(2, 'Тяга', { phase: 'deload', deload: true }),
      bbWeek(3, 'Присед'),
    ];
    return program;
  }

  it('табы недель — role=tab в tablist, aria-selected/tabIndex/aria-controls, 44px, tabpanel', () => {
    const program = bbA11yProgram();
    const onShowWeekChange = vi.fn();
    const { container } = render(
      <PlanSummaryTable program={program} showWeek={1} onShowWeekChange={onShowWeekChange} />,
    );

    const tablist = screen.getByRole('tablist', { name: 'Недели плана' });
    expect(tablist).toBeTruthy();
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(3);
    expect(container.querySelectorAll('.panel-week-tab')).toHaveLength(3);
    // Видимый текст табов не изменился.
    expect(tabs.map((t) => t.textContent)).toEqual(['Н1', 'Н2🟢', 'Н3']);

    tabs.forEach((tab) => {
      expect(tab.tagName).toBe('BUTTON');
      expect(tab.getAttribute('aria-controls')).toBe('plan-summary-panel');
      expect((tab as HTMLElement).style.minHeight).toBe('44px');
      expect((tab as HTMLElement).style.minWidth).toBe('44px');
    });
    expect(tabs[0].id).toBe('plan-summary-tab-1');
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(tabs[0].getAttribute('tabindex')).toBe('0');
    expect(tabs[0].getAttribute('aria-label')).toBe('Неделя 1');
    expect(tabs[1].getAttribute('aria-selected')).toBe('false');
    expect(tabs[1].getAttribute('tabindex')).toBe('-1');
    expect(tabs[1].getAttribute('aria-label')).toBe('Неделя 2, разгрузка');
    expect(tabs[2].id).toBe('plan-summary-tab-3');
    expect(tabs[2].getAttribute('aria-label')).toBe('Неделя 3');

    const panel = screen.getByRole('tabpanel');
    expect(panel.id).toBe('plan-summary-panel');
    expect(panel.getAttribute('aria-labelledby')).toBe('plan-summary-tab-1');
    expect(panel.getAttribute('tabindex')).toBe('0');
    expect(panel.textContent).toContain('Фаза:');
    expect(panel.textContent).toContain('Жим лёжа');

    // Заголовки плана (h2) и дня (h3) доступны скринридеру.
    expect(screen.getByRole('heading', { level: 2 }).textContent).toContain('📋 План: ББ доступность');
    expect(screen.getByRole('heading', { level: 3 }).textContent).toContain('ПН — День 1');

    fireEvent.click(tabs[1]);
    expect(onShowWeekChange).toHaveBeenCalledWith(2);
  });

  it('showWeek вне диапазона: выбран ровно один таб — эффективной первой недели', () => {
    const program = bbA11yProgram();
    const { container } = render(<PlanSummaryTable program={program} showWeek={99} onShowWeekChange={vi.fn()} />);
    const tabs = Array.from(container.querySelectorAll('.panel-week-tab'));
    expect(tabs.filter((t) => t.getAttribute('aria-selected') === 'true')).toHaveLength(1);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(tabs[0].getAttribute('tabindex')).toBe('0');
    expect(tabs[1].getAttribute('aria-selected')).toBe('false');
    expect(tabs[1].getAttribute('tabindex')).toBe('-1');
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe('plan-summary-tab-1');
  });

  it('клавиатура: ArrowRight/ArrowLeft (циклично), Home, End меняют неделю и фокус', async () => {
    const program = bbA11yProgram();
    const Harness: React.FC = () => {
      const [week, setWeek] = React.useState(1);
      return <PlanSummaryTable program={program} showWeek={week} onShowWeekChange={setWeek} />;
    };
    const { container } = render(<Harness />);
    const tab = (n: number) => document.getElementById(`plan-summary-tab-${n}`) as HTMLElement;
    const selected = () =>
      Array.from(container.querySelectorAll('.panel-week-tab')).findIndex(
        (t) => t.getAttribute('aria-selected') === 'true',
      ) + 1;

    expect(selected()).toBe(1);

    fireEvent.keyDown(tab(1), { key: 'ArrowRight' });
    expect(selected()).toBe(2);
    await waitFor(() => expect(document.activeElement).toBe(tab(2)));

    fireEvent.keyDown(tab(2), { key: 'ArrowRight' });
    expect(selected()).toBe(3);
    await waitFor(() => expect(document.activeElement).toBe(tab(3)));

    // С последней недели вправо — заворот на первую.
    fireEvent.keyDown(tab(3), { key: 'ArrowRight' });
    expect(selected()).toBe(1);
    await waitFor(() => expect(document.activeElement).toBe(tab(1)));

    // С первой влево — заворот на последнюю.
    fireEvent.keyDown(tab(1), { key: 'ArrowLeft' });
    expect(selected()).toBe(3);
    await waitFor(() => expect(document.activeElement).toBe(tab(3)));

    fireEvent.keyDown(tab(3), { key: 'Home' });
    expect(selected()).toBe(1);
    await waitFor(() => expect(document.activeElement).toBe(tab(1)));

    fireEvent.keyDown(tab(1), { key: 'End' });
    expect(selected()).toBe(3);
    await waitFor(() => expect(document.activeElement).toBe(tab(3)));

    fireEvent.click(tab(2));
    expect(selected()).toBe(2);
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe('plan-summary-tab-2');
  });

  it('модификаторы Alt/Ctrl/Meta не перехватываются (навигация браузера работает)', () => {
    const program = bbA11yProgram();
    const Harness: React.FC = () => {
      const [week, setWeek] = React.useState(1);
      return <PlanSummaryTable program={program} showWeek={week} onShowWeekChange={setWeek} />;
    };
    const { container } = render(<Harness />);
    const tab = (n: number) => document.getElementById(`plan-summary-tab-${n}`) as HTMLElement;
    const selected = () =>
      Array.from(container.querySelectorAll('.panel-week-tab')).findIndex(
        (t) => t.getAttribute('aria-selected') === 'true',
      ) + 1;

    for (const mod of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
      const left = new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true, ...mod });
      fireEvent(tab(1), left);
      expect(left.defaultPrevented).toBe(false);
      expect(selected()).toBe(1);

      const right = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true, ...mod });
      fireEvent(tab(1), right);
      expect(right.defaultPrevented).toBe(false);
      expect(selected()).toBe(1);

      const home = new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true, ...mod });
      fireEvent(tab(1), home);
      expect(home.defaultPrevented).toBe(false);
      expect(selected()).toBe(1);

      const end = new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true, ...mod });
      fireEvent(tab(1), end);
      expect(end.defaultPrevented).toBe(false);
      expect(selected()).toBe(1);
    }

    const row = screen.getByRole('button', { name: /Жим лёжа/ });
    for (const mod of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
      const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...mod });
      fireEvent(row, enter);
      expect(enter.defaultPrevented).toBe(false);
      expect(row.getAttribute('aria-expanded')).toBe('false');

      const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true, ...mod });
      fireEvent(row, space);
      expect(space.defaultPrevented).toBe(false);
      expect(row.getAttribute('aria-expanded')).toBe('false');
    }
  });

  it('строка блока — button с aria-expanded/aria-controls; клик и Enter/Space раскрывают', () => {
    const program = bbA11yProgram();
    const { container } = render(<PlanSummaryTable program={program} showWeek={1} onShowWeekChange={vi.fn()} />);
    const row = screen.getByRole('button', { name: /Жим лёжа/ });
    expect(row.tagName).toBe('BUTTON');
    expect(row.getAttribute('type')).toBe('button');
    expect(row.getAttribute('aria-expanded')).toBe('false');
    expect(row.getAttribute('aria-controls')).toBe('plan-ex-details-0-0');
    expect((row as HTMLElement).style.minHeight).toBe('44px');
    expect(row.querySelectorAll('button')).toHaveLength(0);
    expect(document.getElementById('plan-ex-details-0-0')).toBeNull();

    fireEvent.click(row);
    expect(row.getAttribute('aria-expanded')).toBe('true');
    const details = document.getElementById('plan-ex-details-0-0');
    expect(details).not.toBeNull();
    expect(details!.textContent).toContain('Мышца:');

    fireEvent.keyDown(row, { key: 'Enter' });
    expect(row.getAttribute('aria-expanded')).toBe('false');
    expect(document.getElementById('plan-ex-details-0-0')).toBeNull();

    fireEvent.keyDown(row, { key: ' ' });
    expect(row.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('#plan-ex-details-0-0')).not.toBeNull();

    fireEvent.click(row); // повторный клик сворачивает
    expect(row.getAttribute('aria-expanded')).toBe('false');
  });

  it('раскрытый блок сбрасывается при смене недели и программы (не «переезжает»)', () => {
    const program = bbA11yProgram();
    const { container, rerender } = render(
      <PlanSummaryTable program={program} showWeek={1} onShowWeekChange={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Жим лёжа/ }));
    expect(container.querySelector('#plan-ex-details-0-0')).not.toBeNull();

    rerender(<PlanSummaryTable program={program} showWeek={2} onShowWeekChange={vi.fn()} />);
    expect(container.querySelector('#plan-ex-details-0-0')).toBeNull();
    const rowWeek2 = screen.getByRole('button', { name: /Тяга/ });
    expect(rowWeek2.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(rowWeek2);
    expect(container.querySelector('#plan-ex-details-0-0')).not.toBeNull();

    const another: UserProgram = {
      ...program,
      meta: { ...program.meta, id: 'bb-a11y-other', title: 'Другая программа' },
    };
    rerender(<PlanSummaryTable program={another} showWeek={2} onShowWeekChange={vi.fn()} />);
    expect(container.querySelector('#plan-ex-details-0-0')).toBeNull();
    expect(screen.getByRole('button', { name: /Тяга/ }).getAttribute('aria-expanded')).toBe('false');
  });
});
