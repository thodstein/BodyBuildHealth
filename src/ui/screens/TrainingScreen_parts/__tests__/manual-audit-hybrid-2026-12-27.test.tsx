/**
 * manual-audit-hybrid-2026-12-27.test.tsx — регрессы аудита ручного планировщика
 * (hybrid/PL-редактор):
 *  - сплит hybrid проверяется по фактическим ББ-дням (bbWeeks), а не по сумме ПЛ+ББ;
 *  - авто-заполнение powerbuilding4 сохраняет 2 ББ-дня (итого 6, а не 7);
 *  - hybrid форма (2) без bbWeeks публикуется из LMS-цикла («К выполнению»),
 *    с непустыми bbWeeks — неделя = ББ-дни + ПЛ-дни цикла (недели = max);
 *  - «Итог» считает упражнения PL (custom/LMS), hybrid — ББ + ПЛ;
 *  - CTA «Заполнить ББ-часть» ставит дни канона и weeksOverride;
 *  - HTML-печать экранирует номер недели и meta (BB/custom PL/hybrid).
 */
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ProgramEditor, buildPrintedProgramHtml } from '../ProgramEditorView';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { buildQuickTemplateProgram } from '../ProgramManagerPanel';
import { QUICK_TEMPLATES } from '../ProgramQuickTemplates';
import { autoFillHybridDraft, autoFillHybridDraftAsync } from '../auto-fill-draft';
import { DEFAULT_PROFILE } from '../training-profile';
import { hybridBbDays, hybridDaySplit, trainingDayForIndex } from '../manual-plan-params';
import { programExerciseCount, programCounts } from '../program-counts';
import { createBlank, validateProgram } from '../../../../engines/user-program/program-store';
import { availableWeeks, buildManualRuntimePayload } from '../../../../engines/user-program/program-runtime';
import type { HybridProgramBody, UserProgram, UserWeek } from '../../../../engines/user-program/user-program.types';
import { MANUAL_STORAGE_KEYS } from '../../../../engines/manual-constructor/manual-storage';
import { getCycleById } from '../../../../data/lms-cycles/lms-cycle-index';
import { expandCycleWeeks } from '../../../../engines/lms/lms-to-pl';

vi.mock('../../SRCBBScreen_parts/MacrocyclePanel', async () => {
  const React = await import('react');
  const { buildBbMacrocycle } = await import('../../../../engines/lms/macrocycle.engine');
  return {
    MacrocyclePanel: ({ onApplyMacrocycle }: { onApplyMacrocycle?: (m: unknown) => void }) =>
      React.createElement(
        'button',
        {
          type: 'button',
          onClick: () =>
            onApplyMacrocycle?.(
              buildBbMacrocycle({ level: 'intermediate', totalWeeks: 12, trainingFocus: 'hypertrophy' }),
            ),
        },
        'mock-apply-macro',
      ),
  };
});

function setStep(program: UserProgram, step: 'profile' | 'params' | 'weeks') {
  sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: program.meta.id, step }));
}

function renderEditor(initial: UserProgram) {
  let current = initial;
  function Harness() {
    const [program, setProgram] = useState(initial);
    return (
      <ConfirmDialogProvider>
        <ProgramEditor
          program={program}
          onChange={(p) => {
            current = p;
            setProgram(p);
          }}
          onReplace={(p) => {
            current = p;
            setProgram(p);
          }}
          onSave={() => true}
          onBack={vi.fn()}
          mode="standard"
          onMode={() => undefined}
        />
      </ConfirmDialogProvider>
    );
  }
  const utils = render(<Harness />);
  return { ...utils, getProgram: () => current };
}

function bbWeek(week: number, sessionCount: number): UserWeek {
  return {
    week,
    phase: 'accumulation',
    deload: false,
    sessions: Array.from({ length: sessionCount }, (_, i) => ({
      id: `bb-${week}-${i}`,
      name: `ББ ${i + 1}`,
      focus: 'chest',
      dayOfWeek: trainingDayForIndex(i),
      blocks: [],
    })),
  };
}

function makeHybridWithBb(bbSessionsPerWeek: number, daysPerWeek: number): UserProgram {
  const p = createBlank('hybrid');
  p.meta.id = 'audit-hybrid-split';
  p.meta.createdAt = '2026-01-01T00:00:00.000Z';
  p.meta.title = 'Гибрид сплит';
  p.meta.level = 'intermediate';
  p.meta.daysPerWeek = daysPerWeek;
  p.meta.weeks = 2;
  p.hybrid!.plInBbWeeks = false;
  p.hybrid!.plRef = { sourceCycleId: 'cycle-01', sessionIndices: [0, 1, 2, 3] };
  p.hybrid!.bbWeeks = [bbWeek(1, bbSessionsPerWeek), bbWeek(2, bbSessionsPerWeek)];
  p.hybrid!.weeksOverride = 2;
  return p;
}

function makeHybridForm2(cycleId: string, weeksOverride?: number): UserProgram {
  const p = createBlank('hybrid');
  p.meta.id = `audit-hybrid-form2-${cycleId}`;
  p.meta.createdAt = '2026-01-01T00:00:00.000Z';
  p.meta.title = 'Гибрид форма 2';
  p.meta.weeks = 8;
  p.meta.daysPerWeek = 4;
  p.hybrid!.plRef = { sourceCycleId: cycleId, sessionIndices: [0, 1, 2] };
  p.hybrid!.bbWeeks = [];
  p.hybrid!.plInBbWeeks = false;
  p.hybrid!.workMax = { squat: 150, bench: 100, deadlift: 180 };
  if (weeksOverride === undefined) delete (p.hybrid as { weeksOverride?: number }).weeksOverride;
  else p.hybrid!.weeksOverride = weeksOverride;
  return p;
}

function exerciseShape(days: Array<{ exercises: Array<{ name: string; targetSets: unknown[] }> }>) {
  return days.map((d) => d.exercises.map((e) => ({ name: e.name, sets: e.targetSets })));
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('аудит 2026-12-27: сплит hybrid по фактическим ББ-дням', () => {
  it('hybridBbDays: bbWeeks (максимум по неделям), при пустых bbWeeks — hybridDaySplit(meta.daysPerWeek)', () => {
    const withBb = makeHybridWithBb(2, 6);
    expect(withBb.meta.daysPerWeek).toBe(6);
    expect(hybridBbDays(withBb)).toBe(2);

    // Разная длина недель — берём максимум сессий.
    withBb.hybrid!.bbWeeks[1] = bbWeek(2, 1);
    expect(hybridBbDays(withBb)).toBe(2);

    const empty = createBlank('hybrid');
    empty.meta.daysPerWeek = 4;
    expect(hybridBbDays(empty)).toBe(hybridDaySplit(4).bbDays);
  });

  it('редактор hybrid: совместимый 2-дневный сплит не помечается «не для 6 дн»', () => {
    const program = makeHybridWithBb(2, 6);
    program.meta.splitPattern = 'fullbody_2';
    setStep(program, 'params');
    const { container } = renderEditor(program);

    const trigger = screen.getByLabelText('Сплит программы');
    expect(trigger.textContent).not.toContain('⚠');
    expect(container.querySelector('[data-split-incompatible]')).toBeNull();
  });

  it('редактор hybrid: несовместимый сплит получает причину по ББ-дням (2), а не по meta.daysPerWeek (6)', () => {
    const program = makeHybridWithBb(2, 6);
    program.meta.splitPattern = 'upper_lower_4';
    setStep(program, 'params');
    const { container } = renderEditor(program);

    const trigger = screen.getByLabelText('Сплит программы');
    expect(trigger.textContent).toContain('⚠');
    const warn = container.querySelector('[data-split-incompatible]');
    expect(warn).toBeTruthy();
    expect(warn!.textContent).toContain('не для 2 дн');
    expect(warn!.textContent).not.toContain('не для 6 дн');
  });
});

describe('аудит 2026-12-27: hybrid авто-заполнение не раздувает дни', () => {
  it('powerbuilding4 (4 ПЛ + 2 ББ, meta.daysPerWeek=6): повторное авто-заполнение оставляет 2 ББ-дня и итог 6', async () => {
    const tpl = QUICK_TEMPLATES.find((t) => t.id === 'powerbuilding4');
    expect(tpl, 'нужен шаблон powerbuilding4').toBeTruthy();
    const program = await buildQuickTemplateProgram(tpl!, DEFAULT_PROFILE);

    expect(program.meta.daysPerWeek).toBe(6);
    expect(program.hybrid!.bbWeeks[0].sessions.length).toBe(2);
    expect(program.hybrid!.plRef.sessionIndices.length).toBe(4);
    expect(hybridBbDays(program)).toBe(2);

    let patch: Partial<UserProgram> | undefined;
    const toasts: string[] = [];
    autoFillHybridDraft({
      program,
      prof: DEFAULT_PROFILE,
      days: program.meta.daysPerWeek,
      labMrvMultiplier: 1,
      update: (p) => {
        patch = p;
      },
      showToast: (m) => toasts.push(m),
    });

    const hybrid = patch?.hybrid as HybridProgramBody | undefined;
    expect(hybrid).toBeTruthy();
    expect(hybrid!.bbWeeks.length).toBeGreaterThan(0);
    expect(hybrid!.bbWeeks[0].sessions.length).toBe(2);
    expect(hybrid!.plRef.sessionIndices.length).toBe(4);
    // 4 ПЛ + 2 ББ = 6, а не 4 + 3 = 7 (hybridDaySplit(6).bbDays).
    expect(hybrid!.plRef.sessionIndices.length + hybrid!.bbWeeks[0].sessions.length).toBe(6);
    // meta синкается с фактическими ПЛ+ББ днями и длиной ББ-недель.
    expect(patch?.meta?.daysPerWeek).toBe(6);
    expect(patch?.meta?.weeks).toBe(hybrid!.weeksOverride);
    expect(toasts.some((t) => t.includes('ББ=2д/нед'))).toBe(true);
  });

  it('wizard-hybrid (meta.daysPerWeek=4, bbWeeks 2 дня, пустые sessionIndices): авто-заполнение даёт 2 ББ + 4 ПЛ', async () => {
    const program = createBlank('hybrid');
    program.meta.id = 'audit-hybrid-wizard';
    program.meta.createdAt = '2026-01-01T00:00:00.000Z';
    program.meta.title = 'Wizard hybrid';
    program.meta.level = 'intermediate';
    program.meta.daysPerWeek = 4;
    program.meta.weeks = 2;
    program.hybrid!.plInBbWeeks = false;
    program.hybrid!.plRef = { sourceCycleId: '', sessionIndices: [] };
    program.hybrid!.bbWeeks = [bbWeek(1, hybridDaySplit(4).bbDays), bbWeek(2, hybridDaySplit(4).bbDays)];
    program.hybrid!.weeksOverride = 2;

    let patch: Partial<UserProgram> | undefined;
    await autoFillHybridDraftAsync({
      program,
      prof: DEFAULT_PROFILE,
      days: 4,
      labMrvMultiplier: 1,
      update: (p) => {
        patch = p;
      },
      showToast: () => undefined,
    });

    const hybrid = patch?.hybrid as HybridProgramBody | undefined;
    expect(hybrid).toBeTruthy();
    expect(hybrid!.bbWeeks[0].sessions.length).toBe(2);
    expect(hybrid!.plRef.sessionIndices.length).toBe(4);
  });
});

describe('аудит 2026-12-27: hybrid форма (2) без bbWeeks публикуется', () => {
  it('availableWeeks и buildManualRuntimePayload берут недели/дни из LMS-цикла, как programCounts', () => {
    const cycle = getCycleById('cycle-01');
    expect(cycle, 'нужен цикл cycle-01').toBeTruthy();
    const program = makeHybridForm2('cycle-01', 8);

    expect(program.hybrid!.bbWeeks).toEqual([]);
    expect(availableWeeks(program)).toBe(programCounts(program).weeks);
    expect(availableWeeks(program)).toBe(8);

    const result = buildManualRuntimePayload(program, { startDate: '2026-01-05', week: 1 });
    expect(result.ok, result.ok ? '' : result.reason).toBe(true);
    if (!result.ok) return;
    expect(result.weeks).toBe(8);
    expect(result.payload.track).toBe('bb');
    expect(result.payload.week).toBe(1);
    expect(result.payload.days.length).toBe(cycle!.meta.sessionsPerWeek);
    expect(result.payload.days[0].exercises.length).toBeGreaterThan(0);
    for (const day of result.payload.days) {
      expect(Number.isInteger(day.dayOfWeek)).toBe(true);
      expect(day.dayOfWeek!).toBeGreaterThanOrEqual(0);
      expect(day.dayOfWeek!).toBeLessThanOrEqual(6);
    }

    // Неделя 8 тоже публикуется (раньше был NO_WEEKS_REASON).
    const week8 = buildManualRuntimePayload(program, { startDate: '2026-01-05', week: 8 });
    expect(week8.ok, week8.ok ? '' : week8.reason).toBe(true);
    if (week8.ok) expect(week8.payload.week).toBe(8);
  });

  it('недели сверх раскладки цикла повторяют цикл по кругу (wendler-531, 4 нед → week 5 = week 1)', () => {
    const wrapped = makeHybridForm2('wendler-531', 5);
    expect(availableWeeks(wrapped)).toBe(5);
    const w1 = buildManualRuntimePayload(wrapped, { startDate: '2026-01-05', week: 1 });
    const w5 = buildManualRuntimePayload(wrapped, { startDate: '2026-01-05', week: 5 });
    expect(w1.ok).toBe(true);
    expect(w5.ok).toBe(true);
    if (!w1.ok || !w5.ok) return;
    expect(w5.payload.week).toBe(5);
    expect(exerciseShape(w5.payload.days)).toEqual(exerciseShape(w1.payload.days));
  });

  it('форма 2 с непустыми bbWeeks: недели = max(bbWeeks, цикл), дни недели = ББ + ПЛ', () => {
    const withBb = makeHybridForm2('cycle-01', 1);
    withBb.hybrid!.bbWeeks = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            id: 'bb-only-1',
            name: 'ББ день',
            focus: 'chest',
            dayOfWeek: 0,
            blocks: [
              {
                id: 'bb-only-b1',
                type: 'compound',
                exerciseName: 'Жим штанги лёжа',
                muscle: 'chest',
                role: 'primary',
                sets: [{ reps: 8, rir: 2, weight: 80 }],
              },
            ],
          },
        ],
      },
    ];
    withBb.hybrid!.weeksOverride = 1;
    const cycle = getCycleById('cycle-01')!;
    expect(availableWeeks(withBb)).toBe(1);
    const res = buildManualRuntimePayload(withBb, { startDate: '2026-01-05', week: 1 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    // Неделя 1: 1 ББ-день + ПЛ-дни цикла (раньше ПЛ-дни цикла терялись).
    expect(res.payload.days.length).toBe(1 + cycle.meta.sessionsPerWeek);
    expect(res.payload.days[0].exercises[0].name).toBe('Жим штанги лёжа');
    expect(res.payload.days[0].label).toContain('ББ день');
    const plNames = res.payload.days.slice(1).flatMap((d) => d.exercises.map((e) => e.name));
    expect(plNames.length).toBeGreaterThan(0);
    expect(plNames).toContain('Присед');
    // Порядок по дню недели: ББ (Пн, 0) раньше ПЛ-дней (Вт/Ср/Чт).
    expect(res.payload.days.map((d) => d.dayOfWeek)).toEqual([0, 1, 2, 3]);

    // Недели сверх bbWeeks берутся из цикла: availableWeeks = max(bbWeeks, недели цикла).
    const longer = makeHybridForm2('cycle-01');
    delete (longer.hybrid as { weeksOverride?: number }).weeksOverride;
    longer.hybrid!.bbWeeks = Array.from({ length: 2 }, (_, i) => bbWeek(i + 1, 1));
    expect(availableWeeks(longer)).toBe(Math.max(2, cycle.meta.weeks));
    const week3 = buildManualRuntimePayload(longer, { startDate: '2026-01-05', week: 3 });
    expect(week3.ok, week3.ok ? '' : week3.reason).toBe(true);
    if (week3.ok) expect(week3.payload.days.length).toBe(cycle.meta.sessionsPerWeek);

    const embeddedEmpty = makeHybridForm2('cycle-01', 8);
    embeddedEmpty.hybrid!.plInBbWeeks = true;
    expect(availableWeeks(embeddedEmpty)).toBe(0);
    expect(buildManualRuntimePayload(embeddedEmpty, { startDate: '2026-01-05', week: 1 }).ok).toBe(false);
  });

  it('пустой стартер createBlank("hybrid") (sessionIndices: []) не публикуется', () => {
    const blank = createBlank('hybrid');
    expect(blank.hybrid!.plRef.sessionIndices).toEqual([]);
    expect(blank.hybrid!.bbWeeks).toEqual([]);
    expect(availableWeeks(blank)).toBe(0);
    expect(buildManualRuntimePayload(blank, { startDate: '2026-01-05', week: 1 }).ok).toBe(false);
  });
});

describe('аудит 2026-12-27: макроцикл для hybrid', () => {
  it('applyWholeMacrocycle берёт фактические ББ-дни и синкает weeksOverride/meta без HYBRID_WEEKS_MISMATCH', async () => {
    const program = makeHybridWithBb(2, 6); // 4 ПЛ + 2 ББ
    setStep(program, 'weeks');
    const { getProgram } = renderEditor(program);
    fireEvent.click(screen.getByLabelText('Ещё действия'));
    fireEvent.click(screen.getByRole('button', { name: /Годовой план/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'mock-apply-macro' }));
    // Несохранённая программа: подтверждаем замену, если редактор спросил.
    const replaceDialog = screen.queryByRole('dialog', { name: /Загрузить другую программу/ });
    if (replaceDialog) fireEvent.click(within(replaceDialog).getByRole('button', { name: 'Загрузить' }));
    // applyWholeMacrocycle асинхронный (await confirmReplaceIfDirty): даём цепочке промисов завершиться.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const next = getProgram();
    expect(next.hybrid!.bbWeeks.length).toBeGreaterThan(2);
    const weeks = next.hybrid!.bbWeeks.length;
    expect(next.hybrid!.weeksOverride).toBe(weeks);
    expect(next.meta.weeks).toBe(weeks);
    // 4 ПЛ + 2 ББ = 6 (раньше daysPerWeek - 3 давало 3 ББ-дня и 7 в сумме).
    expect(next.meta.daysPerWeek).toBe(6);
    expect(validateProgram(next).filter((issue) => issue.code === 'HYBRID_WEEKS_MISMATCH')).toEqual([]);
  });
});

describe('аудит 2026-12-27: счётчик упражнений «Итог» PL/hybrid', () => {
  it('custom-PL считает упражнения по customWeeks, а не дни schedule', () => {
    const program = createBlank('pl');
    program.meta.id = 'audit-pl-count-custom';
    program.pl!.sourceCycleId = null;
    program.pl!.customWeeks = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        days: [
          {
            name: 'Присед',
            exercises: [
              { name: 'Присед', lift: 'squat', sets: [] },
              { name: 'Жим', lift: 'bench', sets: [] },
            ],
          },
          { name: 'Тяга', exercises: [{ name: 'Тяга', lift: 'dead', sets: [] }] },
        ],
      },
      {
        week: 2,
        phase: 'accumulation',
        deload: false,
        days: [{ name: 'Присед', exercises: [{ name: 'Присед', lift: 'squat', sets: [] }] }],
      },
    ];

    expect(programExerciseCount(program)).toBe(4);
    expect(programExerciseCount(program)).not.toBe(program.pl!.schedule.length);
  });

  it('PL LMS считает упражнения развёрнутого цикла (не дни)', () => {
    const cycle = getCycleById('cycle-01')!;
    const expanded = expandCycleWeeks(cycle);
    const expected = expanded.reduce((sum, days) => sum + days.reduce((s, day) => s + day.exercises.length, 0), 0);
    const program = createBlank('pl');
    program.meta.id = 'audit-pl-count-lms';
    program.pl!.sourceCycleId = 'cycle-01';
    program.pl!.customWeeks = [];

    expect(expected).toBeGreaterThan(0);
    expect(programExerciseCount(program)).toBe(expected);
    expect(programExerciseCount(program)).not.toBe(program.pl!.schedule.length);
  });

  it('hybrid форма 2: ББ-блоки + упражнения ПЛ-цикла; embedded-гибрид цикл не добавляет', () => {
    const cycle = getCycleById('cycle-01')!;
    const expanded = expandCycleWeeks(cycle);
    const cyclePerWeek = expanded[0].reduce((sum, day) => sum + day.exercises.length, 0);
    expect(cyclePerWeek).toBeGreaterThan(0);

    const hybrid = makeHybridForm2('cycle-01', 2);
    hybrid.hybrid!.bbWeeks = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            id: 'h-bb-1',
            name: 'ББ',
            focus: 'chest',
            dayOfWeek: 0,
            blocks: [
              {
                id: 'h-bb-b1',
                type: 'compound',
                exerciseName: 'Жим штанги лёжа',
                muscle: 'chest',
                role: 'primary',
                sets: [],
              },
              {
                id: 'h-bb-b2',
                type: 'accessory',
                exerciseName: 'Тяга верхнего блока',
                muscle: 'back',
                role: 'accessory',
                sets: [],
              },
            ],
          },
        ],
      },
    ];
    expect(programExerciseCount(hybrid)).toBe(2 + cyclePerWeek * 2);

    const embedded = makeHybridForm2('cycle-01', 2);
    embedded.hybrid!.plInBbWeeks = true;
    embedded.hybrid!.bbWeeks = hybrid.hybrid!.bbWeeks;
    expect(programExerciseCount(embedded)).toBe(2);
  });
});

describe('аудит 2026-12-27: CTA «Заполнить ББ-часть»', () => {
  it('ставит дни канона (trainingDayForIndex), без столкновений, и явный weeksOverride', async () => {
    const program = createBlank('hybrid');
    program.meta.id = 'audit-hybrid-cta';
    program.meta.createdAt = '2026-01-01T00:00:00.000Z';
    program.meta.title = 'Гибрид CTA';
    program.meta.level = 'intermediate';
    program.meta.daysPerWeek = 4;
    program.meta.weeks = 2;
    program.hybrid!.plInBbWeeks = false;
    program.hybrid!.plRef = { sourceCycleId: 'cycle-01', sessionIndices: [0, 1] };
    program.hybrid!.bbWeeks = [];
    program.hybrid!.weeksOverride = 2;
    setStep(program, 'weeks');

    const { getProgram } = renderEditor(program);
    fireEvent.click(screen.getByRole('button', { name: /Заполнить ББ-часть/ }));

    await waitFor(() => expect(getProgram().hybrid!.bbWeeks.length).toBe(2));
    const week = getProgram().hybrid!.bbWeeks[0];
    const expectedDays = hybridDaySplit(4).bbDays;
    expect(week.sessions.length).toBe(expectedDays);
    expect(week.sessions.map((s) => s.dayOfWeek)).toEqual(
      Array.from({ length: expectedDays }, (_, i) => trainingDayForIndex(i)),
    );
    // Не подряд 0,1: канон тренировочных дней Пн·Ср·Пт (0,2,4).
    expect(week.sessions.map((s) => s.dayOfWeek)).toEqual([0, 2]);
    const uniqueDays = new Set(week.sessions.map((s) => s.dayOfWeek));
    expect(uniqueDays.size).toBe(week.sessions.length);
    for (const dow of uniqueDays) {
      expect(dow).toBeGreaterThanOrEqual(0);
      expect(dow).toBeLessThanOrEqual(6);
    }
    expect(getProgram().hybrid!.weeksOverride).toBe(2);
    const ids = getProgram().hybrid!.bbWeeks.flatMap((w) => w.sessions.map((s) => s.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('аудит 2026-12-27: экранирование HTML-печати', () => {
  it('номер недели и meta экранируются в BB/custom-PL/hybrid ветках', () => {
    const bb = createBlank('bb');
    bb.meta.id = 'audit-print-xss-bb';
    bb.meta.daysPerWeek = '<img src=x>' as never;
    bb.meta.weeks = '<script>' as never;
    bb.bb!.weeks[0].week = '<b>1</b>' as never;
    const bbHtml = buildPrintedProgramHtml(bb);
    expect(bbHtml).not.toContain('<img src=x>');
    expect(bbHtml).not.toContain('<script>');
    expect(bbHtml).not.toContain('<b>1</b>');
    expect(bbHtml).toContain('&lt;img src=x&gt;');
    expect(bbHtml).toContain('&lt;script&gt;');
    expect(bbHtml).toContain('Неделя &lt;b&gt;1&lt;/b&gt;');

    const pl = createBlank('pl');
    pl.meta.id = 'audit-print-xss-pl';
    pl.pl!.sourceCycleId = null;
    pl.pl!.customWeeks![0].week = '<i>w</i>' as never;
    const plHtml = buildPrintedProgramHtml(pl);
    expect(plHtml).not.toContain('<i>w</i>');
    expect(plHtml).toContain('Неделя &lt;i&gt;w&lt;/i&gt;');

    const hyb = createBlank('hybrid');
    hyb.meta.id = 'audit-print-xss-hybrid';
    hyb.hybrid!.bbWeeks = [{ week: '<u>1</u>' as never, phase: 'accumulation', deload: false, sessions: [] }];
    const hybHtml = buildPrintedProgramHtml(hyb);
    expect(hybHtml).not.toContain('<u>1</u>');
    expect(hybHtml).toContain('Неделя &lt;u&gt;1&lt;/u&gt;');
  });
});
