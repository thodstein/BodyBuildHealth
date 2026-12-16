/**
 * editor-guide-pl-hybrid.test.tsx — блок «Что дальше?» на шаге «Недели» для PL/hybrid.
 *
 * Раньше guideWeeks = program.bb?.weeks ?? program.arm?.weeks — PL (LMS/свой) и hybrid
 * показывали «0 нед» и советовали «Создайте недели» на полной программе. Теперь
 * buildEditorGuide(program) учитывает направление, а смоук-рендер проверяет карточку.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { ProgramEditor, buildEditorGuide } from '../ProgramEditorView';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { MANUAL_STORAGE_KEYS } from '../../../../engines/manual-constructor/manual-storage';
import { createBlank } from '../../../../engines/user-program/program-store';
import { getCycleById } from '../../../../data/lms-cycles/lms-cycle-index';
import type { UserProgram, UserWeek } from '../../../../engines/user-program/user-program.types';

function makePlLms(cycleId = 'cycle-01'): UserProgram {
  const p = createBlank('pl');
  p.meta.id = `pl-lms-${cycleId}`;
  p.meta.createdAt = '2026-01-01T00:00:00.000Z';
  p.meta.title = 'ПЛ LMS программа';
  p.meta.weeks = 12;
  p.pl!.sourceCycleId = cycleId;
  p.pl!.customWeeks = [];
  return p;
}

function makePlCustom(weeks = 2): UserProgram {
  const p = createBlank('pl');
  p.meta.id = 'pl-custom-guide';
  p.meta.createdAt = '2026-01-01T00:00:00.000Z';
  p.meta.title = 'ПЛ своя программа';
  p.meta.weeks = weeks;
  p.pl!.sourceCycleId = null;
  p.pl!.customWeeks = Array.from({ length: weeks }, (_, i) => ({
    week: i + 1,
    phase: 'accumulation' as const,
    deload: false,
    days: [
      {
        name: 'Присед',
        exercises: [
          {
            name: 'Приседания со штангой',
            lift: 'squat' as const,
            muscle: 'quads',
            sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }],
          },
        ],
      },
    ],
  }));
  return p;
}

function makeHybridBbWeeks(weeks = 2): UserProgram {
  const p = createBlank('hybrid');
  p.meta.id = 'hybrid-guide';
  p.meta.createdAt = '2026-01-01T00:00:00.000Z';
  p.meta.title = 'Гибрид с ББ-неделями';
  p.meta.weeks = weeks;
  p.hybrid!.plInBbWeeks = false;
  p.hybrid!.bbWeeks = Array.from({ length: weeks }, (_, wi): UserWeek => ({
    week: wi + 1,
    phase: 'accumulation',
    deload: false,
    sessions: [
      {
        id: `h-s-${wi}`,
        name: 'ББ день',
        focus: 'chest',
        dayOfWeek: 0,
        blocks: [
          {
            id: `h-b-${wi}`,
            type: 'compound',
            exerciseName: 'Жим штанги лёжа',
            muscle: 'chest',
            role: 'primary',
            sets: [{ reps: 8, rir: 2, weight: 80 }],
          },
        ],
      },
    ],
  }));
  return p;
}

function makeEmptyBb(): UserProgram {
  const p = createBlank('bb');
  p.meta.id = 'bb-empty-guide';
  p.meta.createdAt = '2026-01-01T00:00:00.000Z';
  p.meta.title = 'Пустая ББ программа';
  p.meta.weeks = 8;
  p.bb!.weeks = [];
  return p;
}

function renderEditorAtWeeks(program: UserProgram) {
  sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: program.meta.id, step: 'weeks' }));
  return render(
    <ConfirmDialogProvider>
      <ProgramEditor
        program={program}
        onChange={() => undefined}
        onSave={() => true}
        onBack={() => undefined}
        mode="standard"
        onMode={() => undefined}
      />
    </ConfirmDialogProvider>,
  );
}

function guideText(container: HTMLElement): string {
  const label = screen.getByText('🧭 Что дальше?');
  return label.parentElement?.parentElement?.textContent ?? '';
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('buildEditorGuide — сводка для всех направлений', () => {
  it('PL LMS (cycle-01, customWeeks пуст): недели/сессии/делод из цикла', () => {
    const cycle = getCycleById('cycle-01')!;
    const g = buildEditorGuide(makePlLms('cycle-01'));
    expect(g.hasWeeks).toBe(true);
    expect(g.weeks).toBe(cycle.meta.weeks);
    expect(g.sessions).toBe(cycle.meta.sessionsPerWeek * cycle.meta.weeks);
    expect(g.sessionsPerWeek).toBe(cycle.meta.sessionsPerWeek);
    expect(g.hasEmptySession).toBe(false);
    expect(g.daysMismatch).toBe(false);
  });

  it('PL LMS: делод/пик берётся из cycle.meta (period "peak" / deloadWeeks)', () => {
    const peak = buildEditorGuide(makePlLms('cycle-07'));
    expect(peak.hasWeeks).toBe(true);
    expect(peak.hasDeload).toBe(true);
    expect(peak.needDeload).toBe(false);

    const deloadWeeks = buildEditorGuide(makePlLms('cycle-bb-01'));
    expect(deloadWeeks.hasDeload).toBe(true);
    expect(deloadWeeks.needDeload).toBe(false);
  });

  it('PL custom (customWeeks с неделями): считает свои недели, не «пусто» и без daysMismatch', () => {
    const g = buildEditorGuide(makePlCustom(3));
    expect(g.hasWeeks).toBe(true);
    expect(g.weeks).toBe(3);
    expect(g.sessions).toBe(3);
    expect(g.sessionsPerWeek).toBe(1);
    expect(g.daysMismatch).toBe(false);
    expect(g.needDeload).toBe(false);
  });

  it('hybrid с bbWeeks: недели/сессии/дни считаются, daysMismatch не выдумывается', () => {
    const split = buildEditorGuide(makeHybridBbWeeks(2));
    expect(split.hasWeeks).toBe(true);
    expect(split.weeks).toBeGreaterThan(0);
    expect(split.sessions).toBeGreaterThan(0);
    expect(split.daysMismatch).toBe(false);

    const embedded = makeHybridBbWeeks(2);
    embedded.hybrid!.plInBbWeeks = true;
    const gEmb = buildEditorGuide(embedded);
    expect(gEmb.hasWeeks).toBe(true);
    expect(gEmb.weeks).toBe(2);
    expect(gEmb.sessions).toBe(2);
    expect(gEmb.sessionsPerWeek).toBe(1);
    expect(gEmb.daysMismatch).toBe(false);
  });

  it('пустая BB-программа (weeks: []) остаётся без недель и без совета про делод', () => {
    const g = buildEditorGuide(makeEmptyBb());
    expect(g.hasWeeks).toBe(false);
    expect(g.weeks).toBe(0);
    expect(g.needDeload).toBe(false);
  });
});

describe('«Что дальше?» на шаге «Недели» — смоук-рендер', () => {
  it('PL LMS (cycle-01): нет «0 нед»/«Создайте недели», есть статус и счётчик цикла', () => {
    const { container } = renderEditorAtWeeks(makePlLms('cycle-01'));
    const text = guideText(container);
    expect(text).toContain('12 нед');
    expect(text).toContain('3 дн');
    expect(text).not.toContain('0 нед');
    expect(screen.queryByText('Создайте недели')).toBeNull();
    expect(text).toMatch(/Добавьте делод|Готово к Итогу/);
  });

  it('PL custom: показывает свои недели, не «0 нед» и не «Создайте недели»', () => {
    const { container } = renderEditorAtWeeks(makePlCustom(2));
    const text = guideText(container);
    expect(text).toContain('2 нед');
    expect(text).not.toContain('0 нед');
    expect(screen.queryByText('Создайте недели')).toBeNull();
  });

  it('hybrid с bbWeeks: не «0 нед» и не «Создайте недели»', () => {
    const { container } = renderEditorAtWeeks(makeHybridBbWeeks(2));
    const text = guideText(container);
    expect(text).not.toContain('0 нед');
    expect(text).toMatch(/[1-9]\d* нед/);
    expect(screen.queryByText('Создайте недели')).toBeNull();
  });

  it('пустая BB-программа (weeks: []): по-прежнему «Создайте недели»', () => {
    renderEditorAtWeeks(makeEmptyBb());
    expect(screen.getByText('Создайте недели')).toBeInTheDocument();
  });
});
