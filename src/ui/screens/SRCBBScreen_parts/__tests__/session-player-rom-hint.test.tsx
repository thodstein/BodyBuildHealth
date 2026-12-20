/**
 * session-player-rom-hint.test.tsx — ROM-флаги PROF-коррекции `modifyROM` в плеере.
 *
 * Контракт:
 *  - `PlayerExercise.pauseSeconds/stretchPhase` (из `RuntimeExercise` / `he_pl_runtime`) показываются
 *    строкой `data-pl="ex-rom"` рядом с техникой: «пауза N с в растянутой фазе» / «пауза N с» /
 *    «растянутая фаза с паузой»;
 *  - битые/нулевые значения не выдумывают число; без флагов строки нет;
 *  - цепочка «ручной движок modifyROM → buildManualRuntimePayload → JSON he_pl_runtime → плеер» доносит флаги.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { SessionPlayer, type PlayerDay } from '../SessionPlayer';
import { createBlank } from '../../../../engines/user-program/program-store';
import { buildManualRuntimePayload } from '../../../../engines/user-program/program-runtime';
import { applyExecutionCorrectionsToUserWeeks } from '../../../../engines/manual-constructor/manual-bb-corrections.engine';
import type { UserBlock, UserProgram } from '../../../../engines/user-program/user-program.types';
import { StrengthDiary } from '../../../../engines/strength-diary.engine';

vi.mock('../../../native/widget-sync', () => ({
  pushWorkoutWidget: vi.fn(),
  pushTrainingWidget: vi.fn(),
}));

const btn = (root: ParentNode, text: string) =>
  Array.from(root.querySelectorAll('button')).find((b) => (b.textContent || '').includes(text)) as
    HTMLButtonElement | undefined;

async function startMain(container: HTMLElement) {
  // Дать async-эффектам плеера (диагностика/дневник) осесть в act.
  await act(async () => {});
  fireEvent.click(btn(container, 'Начать тренировку')!);
  fireEvent.click(btn(container, 'К основной части')!);
}

function romTexts(root: ParentNode): string[] {
  return Array.from(root.querySelectorAll('[data-pl="ex-rom"]')).map((el) => (el.textContent || '').trim());
}

describe('SessionPlayer — ROM-флаги pauseSeconds/stretchPhase', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.spyOn(StrengthDiary.prototype, 'getLastSession').mockResolvedValue(null);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('показывает паузу в растянутой фазе, паузу без растяжения и честный текст без числа', async () => {
    const days: PlayerDay[] = [
      {
        label: 'День 1 · ROM',
        exercises: [
          {
            name: 'Жим с паузой',
            muscleGroup: 'chest',
            targetSets: [{ weight: 80, reps: 5, rir: 2 }],
            pauseSeconds: 1,
            stretchPhase: true,
          },
          {
            name: 'Тяга с паузой',
            muscleGroup: 'back',
            targetSets: [{ weight: 70, reps: 8, rir: 2 }],
            pauseSeconds: 2,
          },
          {
            name: 'Присед — растянутая',
            muscleGroup: 'quads',
            targetSets: [{ weight: 100, reps: 6, rir: 2 }],
            stretchPhase: true,
          },
          {
            name: 'Нулевая пауза',
            muscleGroup: 'chest',
            targetSets: [{ weight: 50, reps: 10, rir: 2 }],
            pauseSeconds: 0,
            stretchPhase: true,
          },
          {
            name: 'Обычный жим',
            muscleGroup: 'chest',
            targetSets: [{ weight: 60, reps: 10, rir: 2 }],
          },
        ],
      },
    ];
    const { container } = render(<SessionPlayer days={days} weekNumber={1} focus="BB" />);
    await startMain(container);

    const texts = romTexts(container);
    expect(texts).toHaveLength(4);
    expect(texts[0]).toBe('🧬 ROM: пауза 1 с в растянутой фазе');
    expect(texts[1]).toBe('🧬 ROM: пауза 2 с');
    // stretchPhase без валидной паузы: число не выдумываем.
    expect(texts[2]).toBe('🧬 ROM: растянутая фаза с паузой');
    // pauseSeconds=0 — не валидная пауза, тоже без числа.
    expect(texts[3]).toBe('🧬 ROM: растянутая фаза с паузой');

    const blocks = Array.from(container.querySelectorAll('[data-pl="ex-block"]'));
    const plain = blocks.find((b) => (b.textContent || '').includes('Обычный жим'));
    expect(plain).toBeTruthy();
    expect(plain!.querySelector('[data-pl="ex-rom"]')).toBeNull();
  });

  it('modifyROM → buildManualRuntimePayload → JSON → плеер: флаги доезжают и видны', async () => {
    const block: UserBlock = {
      id: 'rom-b1',
      type: 'compound',
      exerciseName: 'Жим штанги лёжа',
      muscle: 'chest',
      role: 'primary',
      sets: [{ reps: 8, rir: 2, weight: 100 }],
    };
    const program: UserProgram = createBlank('bb');
    program.bb!.weeks[0].sessions[0].blocks = [block];
    const corrected = applyExecutionCorrectionsToUserWeeks(program.bb!.weeks, [
      { type: 'modifyROM', targetName: 'Жим штанги лёжа' },
    ]);
    expect(corrected.touched).toBeGreaterThan(0);
    program.bb!.weeks = corrected.weeks;

    const built = buildManualRuntimePayload(program, { startDate: '2026-01-05' });
    if (!built.ok) throw new Error(`ожидался ok, получено: ${built.reason}`);
    // Как `he_pl_runtime`: JSON-сериализация и обратный разбор.
    const stored = JSON.parse(JSON.stringify(built.payload));
    expect(stored.days[0].exercises[0].pauseSeconds).toBe(1);
    expect(stored.days[0].exercises[0].stretchPhase).toBe(true);

    const { container } = render(
      <SessionPlayer days={stored.days as unknown as PlayerDay[]} weekNumber={1} focus="BB" />,
    );
    await startMain(container);

    expect(container.querySelector('[data-pl="ex-technique"]')?.textContent || '').toContain('пауза 1с');
    expect(romTexts(container)).toEqual(['🧬 ROM: пауза 1 с в растянутой фазе']);
  });
});
