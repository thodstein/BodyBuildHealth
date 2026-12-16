/**
 * editor-quality-single-pass.test.tsx — один проход качества на рендер шага «Недели».
 *
 * 52-недельная ББ-программа: панель «Качество (live PRO)» и чек-лист получают
 * готовый результат из ProgramEditorView (не пересчитывают сами), дубля панели
 * в дереве нет. После серии правок число computePlanQualityFor за дебаунс ≤ 3.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import React, { useState } from 'react';
import { createBlank } from '../../../../engines/user-program/program-store';
import { MANUAL_STORAGE_KEYS } from '../../../../engines/manual-constructor/manual-storage';
import type {
  UserProgram,
  UserWeek,
  UserSession,
  UserBlock,
  BBProgramBody,
} from '../../../../engines/user-program/user-program.types';

const counters = vi.hoisted(() => ({
  validate: 0,
  quality: 0,
}));

vi.mock('../../../../engines/user-program/program-store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/user-program/program-store')>();
  return {
    ...actual,
    validateProgram: (p: UserProgram) => {
      counters.validate += 1;
      return actual.validateProgram(p);
    },
  };
});

vi.mock('../../../../engines/manual-constructor/manual-quality.engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/manual-constructor/manual-quality.engine')>();
  return {
    ...actual,
    computePlanQualityFor: (...args: Parameters<typeof actual.computePlanQualityFor>) => {
      counters.quality += 1;
      return actual.computePlanQualityFor(...args);
    },
  };
});

import { ProgramEditor } from '../ProgramEditorView';
import { ConfirmDialogProvider } from '../ConfirmDialog';

const EXERCISES: Array<{ name: string; muscle: string; type: 'compound' | 'isolation' }> = [
  { name: 'Жим штанги лёжа', muscle: 'chest', type: 'compound' },
  { name: 'Тяга верхнего блока', muscle: 'back', type: 'compound' },
  { name: 'Приседания со штангой', muscle: 'quads', type: 'compound' },
  { name: 'Жим гантелей сидя', muscle: 'shoulders', type: 'compound' },
  { name: 'Подъём штанги на бицепс', muscle: 'biceps', type: 'isolation' },
];

function makeBigBBProgram(weeksCount = 52): UserProgram {
  const program = createBlank('bb');
  program.meta.id = 'quality-single-pass-bb';
  program.meta.createdAt = '2026-01-01T00:00:00.000Z';
  program.meta.title = 'Большая программа';
  program.meta.weeks = weeksCount;
  program.meta.daysPerWeek = 4;
  program.meta.level = 'intermediate';
  program.meta.goal = 'hypertrophy';
  const weeks: UserWeek[] = Array.from({ length: weeksCount }, (_, wi) => {
    const sessions: UserSession[] = Array.from({ length: 4 }, (_, si) => {
      const blocks: UserBlock[] = EXERCISES.map((ex, bi) => ({
        id: `b-${wi}-${si}-${bi}`,
        type: ex.type,
        exerciseName: ex.name,
        muscle: ex.muscle,
        role: bi === 0 ? 'primary' : 'accessory',
        sets: Array.from({ length: 4 }, () => ({ reps: 8, rir: 2, weight: 80, restSec: 120 })),
      }));
      return { id: `s-${wi}-${si}`, name: `День ${si + 1}`, focus: '', dayOfWeek: si, blocks };
    });
    return {
      week: wi + 1,
      phase: wi % 5 === 4 ? 'deload' : wi % 3 === 2 ? 'intensification' : 'accumulation',
      deload: wi % 5 === 4,
      sessions,
    };
  });
  program.bb = { ...program.bb!, weeks };
  return program;
}

let setHarnessProgram: React.Dispatch<React.SetStateAction<UserProgram>> | null = null;

function EditorHarness({ initial }: { initial: UserProgram }) {
  const [program, setProgram] = useState(initial);
  setHarnessProgram = setProgram;
  return (
    <ConfirmDialogProvider>
      <ProgramEditor
        program={program}
        onChange={setProgram}
        onSave={() => true}
        onBack={() => undefined}
        mode="standard"
        onMode={() => undefined}
      />
    </ConfirmDialogProvider>
  );
}

function resetCounters() {
  counters.validate = 0;
  counters.quality = 0;
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetCounters();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('шаг «Недели» 52-нед. ББ: один проход качества', () => {
  it('панель и чек-лист отображаются по одному разу; серия правок за debounce ≤ 2–3 computePlanQualityFor', async () => {
    const program = makeBigBBProgram();
    sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: program.meta.id, step: 'weeks' }));
    const view = render(<EditorHarness initial={program} />);

    // Панель качества одна (раньше рендерилась дважды в одном дереве), чек-лист на месте.
    expect(screen.getAllByText('🏆 Качество (live PRO)')).toHaveLength(1);
    expect(screen.getAllByText('✅ Чек-лист качества')).toHaveLength(1);
    resetCounters();

    // Серия быстрых правок (батч состояний): один рендер + отложенный пересчёт BBEditor.
    act(() => {
      for (let i = 1; i <= 5; i += 1) {
        setHarnessProgram!((prev) => ({
          ...prev,
          bb: {
            ...prev.bb!,
            weeks: prev.bb!.weeks.map((w, wi) => (wi === 0 ? { ...w, note: `Заметка ${i}` } : w)),
          },
        }));
      }
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 400));
    });
    expect(counters.validate).toBeGreaterThanOrEqual(1);
    expect(counters.quality).toBeGreaterThan(0);
    expect(counters.quality).toBeLessThanOrEqual(3);
    expect(screen.getAllByText('🏆 Качество (live PRO)')).toHaveLength(1);
    expect(screen.getAllByText('✅ Чек-лист качества')).toHaveLength(1);
    view.unmount();
  }, 30_000);

  it('живой ввод в заметку недели: на каждый validate — не больше одного quality-мемо + debounce', async () => {
    const program = makeBigBBProgram();
    sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: program.meta.id, step: 'weeks' }));
    const view = render(<EditorHarness initial={program} />);
    resetCounters();

    fireEvent.click(screen.getByLabelText('Заметка недели 1'));
    const textarea = document.querySelector('textarea[placeholder^="Заметка к неделе"]') as HTMLTextAreaElement;
    expect(textarea).toBeTruthy();
    act(() => {
      for (let i = 1; i <= 5; i += 1) {
        fireEvent.change(textarea, { target: { value: `Заметка ${i}` } });
      }
    });
    expect(textarea.value).toBe('Заметка 5');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 400));
    });
    expect(counters.validate).toBeGreaterThanOrEqual(1);
    // validateProgram внутри сам зовёт computePlanQualityFor; сверху — один мемо
    // на рендер и один отложенный пересчёт BBEditor (а не панель+чек-лист на каждый).
    expect(counters.quality).toBeLessThanOrEqual(counters.validate * 2 + 1);
    view.unmount();
  }, 30_000);
});
