/**
 * editor-undo-numeric.test.tsx — коалесцинг undo для числовых правок редактора:
 * серия изменений одного числового поля (вес/повторы/RIR/…) за 500 мс даёт
 * один шаг undo, как и набор текста; смена поля, пауза >500 мс и структурная
 * правка (добавление подхода) — отдельные шаги.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React, { useState } from 'react';
import { ProgramEditor } from '../ProgramEditorView';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { createBlank } from '../../../../engines/user-program/program-store';
import { MANUAL_STORAGE_KEYS } from '../../../../engines/manual-constructor/manual-storage';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';

function makeProgram(id: string): UserProgram {
  const p = createBlank('bb');
  p.meta.id = id;
  p.meta.createdAt = '2026-01-01T00:00:00.000Z';
  p.meta.title = 'Числовой undo';
  p.meta.weeks = 1;
  p.meta.daysPerWeek = 1;
  p.bb!.weeks = [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [
        {
          id: `${id}-s1`,
          name: 'День 1',
          focus: 'chest',
          dayOfWeek: 0,
          blocks: [
            {
              id: `${id}-b1`,
              type: 'compound',
              exerciseName: 'Жим лёжа',
              muscle: 'chest',
              role: 'primary',
              sets: [
                { reps: 8, rir: 3, weight: 60, restSec: 120 },
                { reps: 8, rir: 3, weight: 60, restSec: 120 },
              ],
            },
          ],
        },
      ],
    },
  ];
  return p;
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
          onBack={() => undefined}
          mode="standard"
          onMode={() => undefined}
        />
      </ConfirmDialogProvider>
    );
  }
  const utils = render(<Harness />);
  return { ...utils, getProgram: () => current };
}

function setStep(program: UserProgram) {
  sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: program.meta.id, step: 'weeks' }));
}

function readHistory(id: string): { past: string[]; future: string[] } {
  return JSON.parse(localStorage.getItem(`he_editor_history:${id}`) || '{"past":[],"future":[]}');
}

function ctrlZ() {
  fireEvent.keyDown(document.body, { key: 'z', code: 'KeyZ', ctrlKey: true });
}

const repsOfFirst = (p: UserProgram) => p.bb!.weeks[0].sessions[0].blocks[0].sets[0].reps;
const rirOfFirst = (p: UserProgram) => p.bb!.weeks[0].sessions[0].blocks[0].sets[0].rir;
const weightOfFirst = (p: UserProgram) => p.bb!.weeks[0].sessions[0].blocks[0].sets[0].weight;

/** Кнопка-степпер (▲/▼ или +2.5/−2.5) поля подхода: 0 — верхняя, 1 — нижняя. */
function stepperButton(label: string, index: 0 | 1): HTMLButtonElement {
  const input = screen.getByLabelText(label);
  const field = input.closest('.bb-set-field') as HTMLElement | null;
  const buttons = Array.from(field?.querySelectorAll<HTMLButtonElement>('.bb-set-steppers button') ?? []);
  expect(buttons, `нет кнопок-степперов у поля «${label}»`).toHaveLength(2);
  return buttons[index];
}

let now = 1_000_000;
const advanceNow = (ms: number) => {
  now += ms;
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  now = 1_000_000;
  vi.spyOn(Date, 'now').mockImplementation(() => now);
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('Undo: коалесцинг числовых правок', () => {
  it('серия RIR 3 → 2 → 1 → 0 даёт один шаг undo; Ctrl+Z возвращает исходное значение', async () => {
    const program = makeProgram('undo-rir');
    setStep(program);
    const { getProgram } = renderEditor(program);

    const rir = screen.getByLabelText('RIR подхода 1') as HTMLInputElement;
    for (const value of ['2', '1', '0']) {
      advanceNow(50);
      fireEvent.change(rir, { target: { value } });
    }
    expect(rirOfFirst(getProgram())).toBe(0);
    expect(readHistory('undo-rir').past).toHaveLength(1);

    ctrlZ();
    await waitFor(() => expect(rirOfFirst(getProgram())).toBe(3));
    expect(readHistory('undo-rir').past).toHaveLength(0);
  });

  it('серия веса 60 → 70 → 80 → 90 коалесцируется (первая правка добавляет weightMode)', async () => {
    const program = makeProgram('undo-weight');
    setStep(program);
    const { getProgram } = renderEditor(program);

    for (const value of ['70', '80', '90']) {
      advanceNow(50);
      fireEvent.change(screen.getByLabelText('Вес подхода 1 в килограммах'), { target: { value } });
    }
    expect(weightOfFirst(getProgram())).toBe(90);
    expect(readHistory('undo-weight').past).toHaveLength(1);

    ctrlZ();
    await waitFor(() => expect(weightOfFirst(getProgram())).toBe(60));
  });

  it('серия в другом поле — отдельный шаг undo (RIR, затем повторы)', async () => {
    const program = makeProgram('undo-diff-field');
    setStep(program);
    const { getProgram } = renderEditor(program);

    for (const value of ['2', '1']) {
      advanceNow(50);
      fireEvent.change(screen.getByLabelText('RIR подхода 1'), { target: { value } });
    }
    for (const value of ['10', '12']) {
      advanceNow(50);
      fireEvent.change(screen.getByLabelText('Повторения подхода 1'), { target: { value } });
    }
    expect(readHistory('undo-diff-field').past).toHaveLength(2);
    expect(rirOfFirst(getProgram())).toBe(1);
    expect(repsOfFirst(getProgram())).toBe(12);

    ctrlZ();
    await waitFor(() => expect(repsOfFirst(getProgram())).toBe(8));
    expect(rirOfFirst(getProgram())).toBe(1);

    ctrlZ();
    await waitFor(() => expect(rirOfFirst(getProgram())).toBe(3));
    expect(repsOfFirst(getProgram())).toBe(8);
  });

  it('пауза >500 мс между правками — отдельный шаг undo', async () => {
    const program = makeProgram('undo-pause');
    setStep(program);
    const { getProgram } = renderEditor(program);

    const rir = screen.getByLabelText('RIR подхода 1');
    fireEvent.change(rir, { target: { value: '2' } });
    advanceNow(600);
    fireEvent.change(rir, { target: { value: '1' } });

    expect(readHistory('undo-pause').past).toHaveLength(2);
    expect(rirOfFirst(getProgram())).toBe(1);

    ctrlZ();
    await waitFor(() => expect(rirOfFirst(getProgram())).toBe(2));
    ctrlZ();
    await waitFor(() => expect(rirOfFirst(getProgram())).toBe(3));
  });

  it('структурная правка (добавление подхода) не коалесцируется и разрывает серию', async () => {
    const program = makeProgram('undo-structural');
    setStep(program);
    const { getProgram } = renderEditor(program);

    fireEvent.change(screen.getByLabelText('RIR подхода 1'), { target: { value: '2' } });
    advanceNow(50);
    fireEvent.click(screen.getByRole('button', { name: /Добавить подход/ }));
    expect(getProgram().bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(3);
    advanceNow(50);
    fireEvent.change(screen.getByLabelText('RIR подхода 1'), { target: { value: '1' } });

    expect(readHistory('undo-structural').past).toHaveLength(3);
    expect(rirOfFirst(getProgram())).toBe(1);

    // Первый откат — только последняя правка RIR, подходы остаются добавленными.
    ctrlZ();
    await waitFor(() => expect(rirOfFirst(getProgram())).toBe(2));
    expect(getProgram().bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(3);

    // Второй — откат добавления подхода (структурный шаг).
    ctrlZ();
    await waitFor(() => expect(getProgram().bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(2));
    expect(rirOfFirst(getProgram())).toBe(2);

    // Третий — откат первой правки RIR.
    ctrlZ();
    await waitFor(() => expect(rirOfFirst(getProgram())).toBe(3));
  });

  it('текстовый коалесцинг и сброс по focusout продолжают работать', async () => {
    const program = makeProgram('undo-text-focus');
    sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: program.meta.id, step: 'params' }));
    const { getProgram } = renderEditor(program);
    const title = screen.getByLabelText('Название программы') as HTMLInputElement;

    for (const value of ['Ч', 'Чи', 'Чис']) {
      advanceNow(50);
      fireEvent.change(title, { target: { value } });
    }
    expect(readHistory('undo-text-focus').past).toHaveLength(1);

    // focusout сбрасывает серию: следующая правка того же поля — новый шаг.
    fireEvent.focusOut(title);
    advanceNow(50);
    fireEvent.change(title, { target: { value: 'Числ' } });
    expect(readHistory('undo-text-focus').past).toHaveLength(2);
    expect(getProgram().meta.title).toBe('Числ');
  });
});

describe('Undo: степперы и no-op (волна 15)', () => {
  it('3 клика RIR ▲ (<500 мс) дают один шаг undo; Ctrl+Z возвращает исходный RIR', async () => {
    const program = makeProgram('undo-rir-stepper');
    setStep(program);
    const { getProgram } = renderEditor(program);

    const up = stepperButton('RIR подхода 1', 0);
    expect(up.getAttribute('data-editor-stepper')).toBeTruthy();
    for (let i = 0; i < 3; i += 1) {
      advanceNow(50);
      fireEvent.click(up);
    }
    // 3 → 4 → 5 → 5 (третий клик на границе клампа — no-op без нового шага).
    expect(rirOfFirst(getProgram())).toBe(5);
    expect(readHistory('undo-rir-stepper').past).toHaveLength(1);

    ctrlZ();
    await waitFor(() => expect(rirOfFirst(getProgram())).toBe(3));
  });

  it('live-ввод RIR «4» + клик ▲ с focusout на кнопку-степпер — один шаг undo', async () => {
    const program = makeProgram('undo-rir-focus-stepper');
    setStep(program);
    const { getProgram } = renderEditor(program);

    const rir = screen.getByLabelText('RIR подхода 1') as HTMLInputElement;
    const up = stepperButton('RIR подхода 1', 0);
    advanceNow(50);
    fireEvent.change(rir, { target: { value: '4' } });
    advanceNow(50);
    // Браузер переносит фокус с input на кнопку ▲ (relatedTarget внутри степпера).
    fireEvent.focusOut(rir, { relatedTarget: up });
    fireEvent.click(up);

    expect(rirOfFirst(getProgram())).toBe(5);
    expect(readHistory('undo-rir-focus-stepper').past).toHaveLength(1);

    ctrlZ();
    await waitFor(() => expect(rirOfFirst(getProgram())).toBe(3));
  });

  it('тач-клик ▲ (pointerdown + focusout с relatedTarget=null) не рвёт серию undo', async () => {
    const program = makeProgram('undo-rir-touch-stepper');
    setStep(program);
    const { getProgram } = renderEditor(program);

    const rir = screen.getByLabelText('RIR подхода 1') as HTMLInputElement;
    const up = stepperButton('RIR подхода 1', 0);
    fireEvent.change(rir, { target: { value: '4' } });
    advanceNow(50);
    fireEvent.pointerDown(up);
    fireEvent.focusOut(rir); // relatedTarget = null, как на тач-браузере
    fireEvent.click(up);

    expect(rirOfFirst(getProgram())).toBe(5);
    expect(readHistory('undo-rir-touch-stepper').past).toHaveLength(1);

    ctrlZ();
    await waitFor(() => expect(rirOfFirst(getProgram())).toBe(3));
  });

  it('клик ▲ при RIR=5 (no-op), затем ▼ — один шаг undo, а не два', async () => {
    const program = makeProgram('undo-rir-clamp');
    program.bb!.weeks[0].sessions[0].blocks[0].sets[0].rir = 5;
    setStep(program);
    const { getProgram } = renderEditor(program);

    const up = stepperButton('RIR подхода 1', 0);
    const down = stepperButton('RIR подхода 1', 1);
    fireEvent.click(up); // 5 → 5: no-op
    expect(rirOfFirst(getProgram())).toBe(5);
    expect(readHistory('undo-rir-clamp').past).toHaveLength(0);
    advanceNow(50);
    fireEvent.click(down); // 5 → 4

    expect(rirOfFirst(getProgram())).toBe(4);
    expect(readHistory('undo-rir-clamp').past).toHaveLength(1);

    ctrlZ();
    await waitFor(() => expect(rirOfFirst(getProgram())).toBe(5));
  });

  it('blur веса без изменения, затем клик +2.5 — один шаг undo', async () => {
    const program = makeProgram('undo-weight-blur');
    setStep(program);
    const { getProgram } = renderEditor(program);

    const weightInput = screen.getByLabelText('Вес подхода 1 в килограммах') as HTMLInputElement;
    const plus = stepperButton('Вес подхода 1 в килограммах', 0);
    fireEvent.blur(weightInput); // commit без изменения — no-op
    expect(readHistory('undo-weight-blur').past).toHaveLength(0);
    advanceNow(50);
    fireEvent.click(plus);

    expect(weightOfFirst(getProgram())).toBe(62.5);
    expect(readHistory('undo-weight-blur').past).toHaveLength(1);

    ctrlZ();
    await waitFor(() => expect(weightOfFirst(getProgram())).toBe(60));
  });

  it('🧮 при weightMode=pct и неизменном весе: меняется только weightMode — правка не отбрасывается как no-op', async () => {
    const program = makeProgram('undo-weightmode');
    // chest workMax по умолчанию 100, RIR 3, 8 повторов → 🧮 даёт 87.5 кг;
    // вес уже 87.5, поэтому единственное реальное изменение — weightMode pct → kg.
    const set0 = program.bb!.weeks[0].sessions[0].blocks[0].sets[0];
    set0.weight = 87.5;
    set0.weightMode = 'pct';
    set0.pctOf1RM = 0.75;
    setStep(program);
    const { getProgram } = renderEditor(program);

    fireEvent.click(screen.getAllByLabelText('calc')[0]);

    const after = getProgram().bb!.weeks[0].sessions[0].blocks[0].sets[0];
    expect(after.weight).toBe(87.5);
    expect(after.weightMode).toBe('kg');
    // Правка только weightMode — отдельный (не скалярный) шаг undo, не потеряна.
    expect(readHistory('undo-weightmode').past).toHaveLength(1);

    ctrlZ();
    await waitFor(() => expect(getProgram().bb!.weeks[0].sessions[0].blocks[0].sets[0].weightMode).toBe('pct'));
    expect(getProgram().bb!.weeks[0].sessions[0].blocks[0].sets[0].weight).toBe(87.5);
  });

  it('клик RIR ▲, затем клик веса +2.5 — два шага undo (разные поля)', async () => {
    const program = makeProgram('undo-two-fields');
    setStep(program);
    const { getProgram } = renderEditor(program);

    const rirUp = stepperButton('RIR подхода 1', 0);
    const weightPlus = stepperButton('Вес подхода 1 в килограммах', 0);
    fireEvent.click(rirUp);
    advanceNow(50);
    fireEvent.click(weightPlus);

    expect(rirOfFirst(getProgram())).toBe(4);
    expect(weightOfFirst(getProgram())).toBe(62.5);
    expect(readHistory('undo-two-fields').past).toHaveLength(2);

    ctrlZ();
    await waitFor(() => expect(weightOfFirst(getProgram())).toBe(60));
    expect(rirOfFirst(getProgram())).toBe(4);
    ctrlZ();
    await waitFor(() => expect(rirOfFirst(getProgram())).toBe(3));
  });
});
