/**
 * editor-perf.test.tsx — регресс-гейт производительности ручного редактора на больших программах.
 *
 * 52 недели × 4 сессии × 5 блоков × 4 сета (реальная длинная ББ-программа).
 * Проверяем:
 *  - серия быстрых правок названия не запускает validateProgram/computePlanQualityFor
 *    на каждую правку (дебаунс визуальной валидации + кэш производных по неделям);
 *  - «Сохранить» по-прежнему синхронно видит актуальные ошибки;
 *  - liveQuality в BBEditor не пересчитывается на каждый ввод;
 *  - в шаге «Недели» валидация синхронная и свежая;
 *  - время серии правок укладывается в разумный предохранитель.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import React, { useState } from 'react';
import { createBlank } from '../../user-program/program-store';
import { MANUAL_STORAGE_KEYS } from '../manual-storage';
import type {
  UserProgram,
  UserWeek,
  UserSession,
  UserBlock,
  BBProgramBody,
} from '../../user-program/user-program.types';

const counters = vi.hoisted(() => ({
  validate: 0,
  quality: 0,
}));

vi.mock('../../user-program/program-store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../user-program/program-store')>();
  return {
    ...actual,
    validateProgram: (p: UserProgram) => {
      counters.validate += 1;
      return actual.validateProgram(p);
    },
  };
});

vi.mock('../manual-quality.engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../manual-quality.engine')>();
  return {
    ...actual,
    computePlanQualityFor: (...args: Parameters<typeof actual.computePlanQualityFor>) => {
      counters.quality += 1;
      return actual.computePlanQualityFor(...args);
    },
  };
});

import { ProgramEditor } from '../../../ui/screens/TrainingScreen_parts/ProgramEditorView';
import { BBEditor } from '../../../ui/screens/TrainingScreen_parts/ProgramEditorComponents';
import { ConfirmDialogProvider } from '../../../ui/screens/TrainingScreen_parts/ConfirmDialog';

const EXERCISES: Array<{ name: string; muscle: string; type: 'compound' | 'isolation' }> = [
  { name: 'Жим штанги лёжа', muscle: 'chest', type: 'compound' },
  { name: 'Тяга верхнего блока', muscle: 'back', type: 'compound' },
  { name: 'Приседания со штангой', muscle: 'quads', type: 'compound' },
  { name: 'Жим гантелей сидя', muscle: 'shoulders', type: 'compound' },
  { name: 'Подъём штанги на бицепс', muscle: 'biceps', type: 'isolation' },
];

function makeBigBBProgram(weeksCount = 52): UserProgram {
  const program = createBlank('bb');
  program.meta.id = 'perf-big-bb';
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

function openStep(program: UserProgram, step: 'profile' | 'params' | 'weeks') {
  sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: program.meta.id, step }));
}

function resetCounters() {
  counters.validate = 0;
  counters.quality = 0;
}

function EditorHarness({ initial, onSave }: { initial: UserProgram; onSave: (note?: string) => boolean }) {
  const [program, setProgram] = useState(initial);
  return (
    <ConfirmDialogProvider>
      <ProgramEditor
        program={program}
        onChange={setProgram}
        onSave={onSave}
        onBack={() => undefined}
        mode="standard"
        onMode={() => undefined}
      />
    </ConfirmDialogProvider>
  );
}

function BBHarness({ initial, onChange }: { initial: BBProgramBody; onChange?: (b: BBProgramBody) => void }) {
  const [body, setBody] = useState(initial);
  return (
    <ConfirmDialogProvider>
      <BBEditor
        body={body}
        level="intermediate"
        onChange={(next) => {
          onChange?.(next);
          setBody(next);
        }}
      />
    </ConfirmDialogProvider>
  );
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetCounters();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('редактор: 52 недели', () => {
  it('серия правок названия не запускает полный validate/quality на каждый символ', async () => {
    const program = makeBigBBProgram();
    openStep(program, 'params');
    const onSave = vi.fn(() => true);
    const view = render(<EditorHarness initial={program} onSave={onSave} />);
    resetCounters();

    const input = screen.getByLabelText('Название программы') as HTMLInputElement;
    const startedAt = performance.now();
    act(() => {
      for (let i = 1; i <= 6; i += 1) {
        fireEvent.change(input, { target: { value: `Большая программа ${i}` } });
      }
    });
    const editMs = performance.now() - startedAt;
    expect(input.value).toBe('Большая программа 6');

    // До дебаунса — ни одного полного прохода на каждую правку (допуск 1 на всякий случай).
    expect(counters.validate).toBeLessThanOrEqual(1);
    expect(counters.quality).toBeLessThanOrEqual(1);

    // После дебаунса — один свежий расчёт для отображения.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 420));
    });
    expect(counters.validate).toBeGreaterThanOrEqual(1);
    expect(counters.validate).toBeLessThanOrEqual(2);
    expect(counters.quality).toBeGreaterThanOrEqual(1);
    expect(counters.quality).toBeLessThanOrEqual(2);

    // Щедрый предохранитель от регрессии «полный обход на каждую правку».
    expect(editMs).toBeLessThan(2500);
    view.unmount();
  }, 30_000);

  it('«Сохранить» синхронно видит актуальные ошибки, не дожидаясь дебаунса', async () => {
    const program = makeBigBBProgram(4);
    openStep(program, 'params');
    const onSave = vi.fn(() => true);
    const view = render(<EditorHarness initial={program} onSave={onSave} />);
    const input = screen.getByLabelText('Название программы') as HTMLInputElement;
    const saveBtn = view.container.querySelector('.editor-compactbar__save') as HTMLElement;
    expect(saveBtn).toBeTruthy();

    act(() => {
      fireEvent.change(input, { target: { value: '' } });
    });
    fireEvent.click(saveBtn);
    expect(onSave).not.toHaveBeenCalled();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/Не сохранено/);

    // Исправили поле и сразу сохраняем — дебаунс не должен блокировать/пропускать сохранение.
    act(() => {
      fireEvent.change(input, { target: { value: 'Валидная программа' } });
    });
    fireEvent.click(saveBtn);
    expect(onSave).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('BBEditor: правка заметки недели не пересчитывает liveQuality на каждый ввод', async () => {
    const program = makeBigBBProgram();
    const onChange = vi.fn();
    render(<BBHarness initial={program.bb!} onChange={onChange} />);
    resetCounters();

    fireEvent.click(screen.getByLabelText('Заметка недели 1'));
    const textarea = document.querySelector('textarea[placeholder^="Заметка к неделе"]') as HTMLTextAreaElement;
    expect(textarea).toBeTruthy();

    const startedAt = performance.now();
    act(() => {
      for (let i = 1; i <= 4; i += 1) {
        fireEvent.change(textarea, { target: { value: `Заметка ${i}` } });
      }
    });
    const editMs = performance.now() - startedAt;
    expect(onChange).toHaveBeenCalledTimes(4);
    // liveQuality отложен на 250 мс — на серию вводов 0 полных проходов.
    expect(counters.quality).toBeLessThanOrEqual(1);
    expect(counters.validate).toBe(0);

    await act(async () => {
      await new Promise((r) => setTimeout(r, 350));
    });
    expect(counters.quality).toBeGreaterThanOrEqual(1);
    expect(counters.quality).toBeLessThanOrEqual(2);
    expect(editMs).toBeLessThan(3000);
  }, 30_000);

  it('шаг «Недели»: валидация синхронная и свежая после правки', () => {
    const program = makeBigBBProgram(2);
    openStep(program, 'weeks');
    const view = render(<EditorHarness initial={program} onSave={vi.fn(() => true)} />);
    resetCounters();

    fireEvent.click(screen.getByLabelText('Заметка недели 1'));
    const textarea = document.querySelector('textarea[placeholder^="Заметка к неделе"]') as HTMLTextAreaElement;
    expect(textarea).toBeTruthy();
    fireEvent.change(textarea, { target: { value: 'Свежая заметка' } });
    expect(counters.validate).toBeGreaterThanOrEqual(1);
    expect(counters.validate).toBeLessThanOrEqual(2);
    view.unmount();
  });
});
