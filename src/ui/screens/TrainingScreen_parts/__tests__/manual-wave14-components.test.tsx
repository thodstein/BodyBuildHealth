/**
 * manual-wave14-components.test.tsx — тач-цели ручного редактора (недели/дни/блоки)
 * и семантика RIR «не задано» в PLSetEditor.
 *
 *  - шеврон недели, кнопки действий дня, стрелки блока и массовые кнопки блоков
 *    несут инлайн-цель ≥44×44, а строки действий переносятся (flex-wrap), чтобы
 *    на 360–412px не было горизонтального overflow;
 *  - PLSetEditor с `rir: undefined` показывает пустое поле с placeholder «2»,
 *    ввод числа коммитит rir, очистка + blur возвращает «не задано» (undefined);
 *  - «Повторения» и «Количество подходов» в PLSetEditor работают как раньше.
 */
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { BBEditor, PLSetEditor } from '../ProgramEditorComponents';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { createBlank } from '../../../../engines/user-program/program-store';
import type { BBProgramBody, PLSet, UserBlock } from '../../../../engines/user-program/user-program.types';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

function bodyWithBlock(): BBProgramBody {
  const base = createBlank('bb').bb!;
  const block: UserBlock = {
    id: 'blk-wave14',
    type: 'compound',
    exerciseName: 'Жим лёжа',
    muscle: 'chest',
    role: 'primary',
    sets: [{ reps: 8, rir: 2, weight: 60 }],
  };
  return {
    ...base,
    weeks: [
      {
        ...base.weeks[0],
        sessions: [{ ...base.weeks[0].sessions[0], name: 'День A', dayOfWeek: 0, blocks: [block] }],
      },
    ],
  };
}

function BBHarness() {
  const [body, setBody] = useState<BBProgramBody>(() => bodyWithBlock());
  return (
    <ConfirmDialogProvider>
      <BBEditor body={body} level="intermediate" onChange={setBody} />
    </ConfirmDialogProvider>
  );
}

/** Инлайн-цель ≥44px по обеим осям (jsdom не считает layout — читаем style). */
function expectTouchTarget(el: HTMLElement | null, label: string) {
  expect(el, `нет элемента: ${label}`).toBeTruthy();
  const minH = Number.parseFloat(el!.style.minHeight || '0');
  const minW = Number.parseFloat(el!.style.minWidth || '0');
  expect(minH, `${label}: minHeight`).toBeGreaterThanOrEqual(44);
  expect(minW, `${label}: minWidth`).toBeGreaterThanOrEqual(44);
}

describe('Ручной редактор: тач-цели недель/дней/блоков ≥44px', () => {
  it('шеврон недели и все действия дня — 44×44, строки переносятся', () => {
    const { container } = render(<BBHarness />);

    const weekToggle = container.querySelector('.editor-week-toggle') as HTMLElement | null;
    expectTouchTarget(weekToggle, 'шеврон недели');
    expect(weekToggle!.getAttribute('aria-expanded')).toBe('true');
    const weekHead = container.querySelector('.editor-week-head') as HTMLElement | null;
    expect(weekHead, 'нет шапки недели').toBeTruthy();
    expect(weekHead!.style.flexWrap).toBe('wrap');

    for (const label of [
      'Вверх тренировка 1',
      'Вниз тренировка 1',
      'Заметка, разминка и заминка тренировки 1',
      'Клонировать тренировку 1',
      'Копировать тренировку 1 в другую неделю',
      'Удалить тренировку 1',
    ]) {
      expectTouchTarget(screen.getByLabelText(label), label);
    }
    const sessionActions = container.querySelector('.editor-session-actions') as HTMLElement | null;
    expect(sessionActions, 'нет строки действий дня').toBeTruthy();
    expect(sessionActions!.style.flexWrap).toBe('wrap');
  });

  it('стрелки блока ▲▼ и массовые кнопки блоков — 44×44, массовая строка переносится', () => {
    const { container } = render(<BBHarness />);

    expectTouchTarget(screen.getByLabelText('Переместить упражнение 1 выше'), 'блок ▲');
    expectTouchTarget(screen.getByLabelText('Переместить упражнение 1 ниже'), 'блок ▼');

    fireEvent.click(screen.getByLabelText('Выбрать упражнение 1'));
    const bulkDelete = screen.getByText('✕ Удалить') as HTMLElement;
    expect(bulkDelete.tagName).toBe('BUTTON');
    expectTouchTarget(bulkDelete, 'массовое Удалить');
    expectTouchTarget(screen.getByText('⊕ Суперсет') as HTMLElement, 'массовое Суперсет');
    expectTouchTarget(screen.getByText('✕ Развязать') as HTMLElement, 'массовое Развязать');

    const bulkRow = bulkDelete.parentElement as HTMLElement | null;
    expect(bulkRow, 'нет строки массовых действий').toBeTruthy();
    expect(bulkRow!.style.flexWrap).toBe('wrap');

    // Ни один массовый контрол в строке не остался меньше тач-нормы.
    const buttons = Array.from(bulkRow!.querySelectorAll<HTMLElement>('button'));
    expect(buttons.length).toBeGreaterThanOrEqual(10);
    for (const btn of buttons) {
      expectTouchTarget(btn, btn.textContent || 'массовая кнопка');
    }
    expect(container.querySelectorAll('.editor-exercise-card').length).toBe(1);
  });
});

function PLHarness({ initial, onChange }: { initial: PLSet[]; onChange: (s: PLSet[]) => void }) {
  const [sets, setSets] = useState(initial);
  return (
    <PLSetEditor
      sets={sets}
      lift="squat"
      workMax={{ squat: 150, bench: 100, dead: 180 }}
      onChange={(next) => {
        onChange(next);
        setSets(next);
      }}
    />
  );
}

describe('PLSetEditor: RIR «не задано» не выглядит как заданная двойка', () => {
  it('rir: undefined → пустое поле с placeholder «2»; «4» коммитит; очистка + blur → undefined', () => {
    const onChange = vi.fn();
    render(<PLHarness initial={[{ pct: 0.8, reps: 5, sets: 3, rir: undefined }]} onChange={onChange} />);

    const rir = screen.getByLabelText('RIR') as HTMLInputElement;
    expect(rir.value).toBe('');
    expect(rir.placeholder).toBe('2');

    fireEvent.change(rir, { target: { value: '4' } });
    expect((onChange.mock.calls.at(-1)?.[0] as PLSet[])[0].rir).toBe(4);

    const callsBeforeClear = onChange.mock.calls.length;
    fireEvent.change(rir, { target: { value: '' } });
    expect(onChange.mock.calls.length).toBe(callsBeforeClear);
    fireEvent.blur(rir);
    const afterClear = onChange.mock.calls.at(-1)?.[0] as PLSet[];
    expect(afterClear[0].rir).toBeUndefined();
    expect(rir.value).toBe('');
    expect(rir.placeholder).toBe('2');
  });

  it('повторы и количество подходов не сломаны: live-ввод, пустое + blur откатывает', () => {
    const onChange = vi.fn();
    render(<PLHarness initial={[{ pct: 0.8, reps: 5, sets: 3 }]} onChange={onChange} />);

    const reps = screen.getByLabelText('Повторения') as HTMLInputElement;
    const setsInput = screen.getByLabelText('Количество подходов') as HTMLInputElement;
    expect(reps.value).toBe('5');
    expect(setsInput.value).toBe('3');

    fireEvent.change(reps, { target: { value: '6' } });
    expect((onChange.mock.calls.at(-1)?.[0] as PLSet[])[0].reps).toBe(6);
    fireEvent.change(setsInput, { target: { value: '4' } });
    expect((onChange.mock.calls.at(-1)?.[0] as PLSet[])[0].sets).toBe(4);

    const callsBeforeEmpty = onChange.mock.calls.length;
    fireEvent.change(reps, { target: { value: '' } });
    fireEvent.blur(reps);
    expect(onChange.mock.calls.length).toBe(callsBeforeEmpty);
    expect(reps.value).toBe('6');

    // RIR без значения остаётся пустым с подсказкой «2», а не показывает заданную 2.
    const rir = screen.getByLabelText('RIR') as HTMLInputElement;
    expect(rir.value).toBe('');
    expect(rir.placeholder).toBe('2');
  });
});
