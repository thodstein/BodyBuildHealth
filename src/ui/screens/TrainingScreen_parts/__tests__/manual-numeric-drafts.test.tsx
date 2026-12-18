/**
 * manual-numeric-drafts.test.tsx — строковые черновики числовых полей ручного редактора:
 * SetEditor (RIR/отдых), PLSetEditor (повторы/сеты/RIR), ProgramEditor «Дней/нед»
 * и BulkApplyCard (диапазон недель/taper). Черновик позволяет стереть поле и набрать
 * число без клампа на каждый символ; пустое не превращается в 0/1.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { PLSetEditor, SetEditor } from '../ProgramEditorComponents';
import { ProgramEditor } from '../ProgramEditorView';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { BulkApplyCard } from '../BulkApplyCard';
import { NumericDraftInput, type NumericDraftInputProps } from '../NumericDraftInput';
import { createBlank } from '../../../../engines/user-program/program-store';
import { MANUAL_STORAGE_KEYS } from '../../../../engines/manual-constructor/manual-storage';
import type { PLSet, UserBlock, UserProgram, UserSet } from '../../../../engines/user-program/user-program.types';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

function SetHarness({
  initial,
  onChange,
  muscle,
  workMax,
}: {
  initial: UserSet[];
  onChange: (s: UserSet[]) => void;
  muscle?: string;
  workMax?: Record<string, number>;
}) {
  const [sets, setSets] = useState(initial);
  return (
    <SetEditor
      sets={sets}
      muscle={muscle}
      workMax={workMax}
      onChange={(next) => {
        onChange(next);
        setSets(next);
      }}
    />
  );
}

/** Контролируемый NumericDraftInput: эхо onCommit обновляет value, как у родителя. */
function DraftHarness({
  initial,
  onCommit,
  ...props
}: Omit<NumericDraftInputProps, 'value' | 'onCommit'> & {
  initial?: number;
  onCommit?: (v: number | undefined) => void;
}) {
  const [value, setValue] = useState<number | undefined>(initial);
  return (
    <NumericDraftInput
      {...props}
      value={value}
      onCommit={(v) => {
        onCommit?.(v);
        setValue(v);
      }}
    />
  );
}

/** jsdom санитизирует невалидные для type=number строки («1,5», «-») в ''. Временно
 *  переключаем type на text, чтобы проверить разбор сырого черновика компонентом. */
function fireRawChange(input: HTMLInputElement, raw: string) {
  const needsText = input.type === 'number' && (/[^\d.eE+-]/.test(raw) || raw === '-' || raw === '.' || raw === '-.');
  if (needsText) input.type = 'text';
  fireEvent.change(input, { target: { value: raw } });
  if (needsText) input.type = 'number';
}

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

function makeDaysProgram(id: string): UserProgram {
  const p = createBlank('bb');
  p.meta.id = id;
  p.meta.title = 'Черновики чисел';
  p.meta.goal = 'hypertrophy';
  p.meta.level = 'intermediate';
  p.meta.weeks = 6;
  p.meta.daysPerWeek = 3;
  p.bb!.weeks = [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [{ id: `${id}-s1`, name: 'День 1', focus: '', blocks: [] }],
    },
  ];
  return p;
}

function makeDaysProgramWithFourthDayContent(id: string): UserProgram {
  const p = createBlank('bb');
  p.meta.id = id;
  p.meta.title = 'Черновики чисел';
  p.meta.goal = 'hypertrophy';
  p.meta.level = 'intermediate';
  p.meta.weeks = 6;
  p.meta.daysPerWeek = 4;
  const block: UserBlock = {
    id: `${id}-b4`,
    type: 'compound',
    exerciseName: 'Жим лёжа',
    muscle: 'chest',
    role: 'primary',
    sets: [{ reps: 8, rir: 2, weight: 80 }],
  };
  p.bb!.weeks = [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: Array.from({ length: 4 }, (_, i) => ({
        id: `${id}-s${i + 1}`,
        name: `День ${i + 1}`,
        focus: '',
        blocks: i === 3 ? [block] : [],
      })),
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

function makeBulkProgram(weeks: number): UserProgram {
  const p = createBlank('bb');
  p.meta.id = 'bulk-numeric-drafts';
  p.meta.weeks = weeks;
  const base = p.bb!.weeks[0];
  p.bb!.weeks = Array.from({ length: weeks }, (_, i) => ({ ...base, week: i + 1 }));
  return p;
}

describe('SetEditor: строковый черновик RIR и отдыха', () => {
  it('RIR: пустое поле не коммитит, blur → rir undefined; «9» сразу клампится к 5 и blur не ломает', () => {
    const onChange = vi.fn();
    render(<SetHarness initial={[{ reps: 8, rir: 2, restSec: 90 }]} onChange={onChange} />);

    const rir = screen.getByLabelText('RIR подхода 1') as HTMLInputElement;
    fireEvent.change(rir, { target: { value: '' } });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.blur(rir);
    expect(onChange).toHaveBeenLastCalledWith([{ reps: 8, rir: undefined, restSec: 90 }]);
    expect((screen.getByLabelText('RIR подхода 1') as HTMLInputElement).value).toBe('');

    onChange.mockClear();
    fireEvent.change(rir, { target: { value: '9' } });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith([{ reps: 8, rir: 5, restSec: 90 }]);
    // Живой коммит сохраняет сырой ввод до blur, blur нормализует к клампу.
    expect(rir.value).toBe('9');
    fireEvent.blur(rir);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(rir.value).toBe('5');
  });

  it('отдых: «45» коммитится live, «9999» клампится к 3600', () => {
    const onChange = vi.fn();
    render(<SetHarness initial={[{ reps: 8, rir: 2, restSec: 90 }]} onChange={onChange} />);

    const rest = screen.getByLabelText('Отдых в секундах') as HTMLInputElement;
    fireEvent.change(rest, { target: { value: '45' } });
    expect(onChange).toHaveBeenLastCalledWith([{ reps: 8, rir: 2, restSec: 45 }]);
    expect(rest.value).toBe('45');

    fireEvent.change(rest, { target: { value: '9999' } });
    expect(onChange).toHaveBeenLastCalledWith([{ reps: 8, rir: 2, restSec: 3600 }]);
    expect(rest.value).toBe('9999');
    fireEvent.blur(rest);
    expect(rest.value).toBe('3600');
  });

  it('отдых: пустой ввод не коммитит, blur возвращает прежние 90', () => {
    const onChange = vi.fn();
    render(<SetHarness initial={[{ reps: 8, rir: 2, restSec: 90 }]} onChange={onChange} />);

    const rest = screen.getByLabelText('Отдых в секундах') as HTMLInputElement;
    fireEvent.change(rest, { target: { value: '' } });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.blur(rest);
    expect(onChange).not.toHaveBeenCalled();
    expect(rest.value).toBe('90');
  });

  it('RIR очищен до «не задано»: 🧮 считает вес по дефолтному RIR 2 (0.92), не NaN и не fallback 0.85', () => {
    const onChange = vi.fn();
    render(
      <SetHarness
        initial={[{ reps: 8, rir: 2, restSec: 90, weight: 80 }]}
        muscle="chest"
        workMax={{ chest: 100 }}
        onChange={onChange}
      />,
    );

    const rir = screen.getByLabelText('RIR подхода 1') as HTMLInputElement;
    fireEvent.change(rir, { target: { value: '' } });
    fireEvent.blur(rir);
    const afterClear = onChange.mock.calls.at(-1)?.[0] as UserSet[];
    expect(afterClear[0].rir).toBeUndefined();

    fireEvent.click(screen.getByRole('button', { name: 'calc' }));
    const afterCalc = onChange.mock.calls.at(-1)?.[0] as UserSet[];
    // wm=100, RIR 2 → 0.92, reps 8 → repFactor 1.0: round(100*0.92/2.5)*2.5 = 92.5.
    // Fallback 0.85 дал бы 85, NaN — не число.
    expect(Number.isNaN(afterCalc[0].weight)).toBe(false);
    expect(afterCalc[0].weight).toBe(92.5);
  });
});

describe('PLSetEditor: строковый черновик повторов/сетов/RIR', () => {
  it('«75» повторов, «12» сетов, «4» RIR применяются live; пустое + blur откатывает, RIR клампится к 5', () => {
    const onChange = vi.fn();
    render(<PLHarness initial={[{ pct: 0.7, reps: 5, sets: 3, rir: 2 }]} onChange={onChange} />);

    const reps = screen.getByLabelText('Повторения') as HTMLInputElement;
    const sets = screen.getByLabelText('Количество подходов') as HTMLInputElement;
    const rir = screen.getByLabelText('RIR') as HTMLInputElement;

    fireEvent.change(reps, { target: { value: '75' } });
    expect((onChange.mock.calls.at(-1)?.[0] as PLSet[])[0].reps).toBe(75);

    fireEvent.change(sets, { target: { value: '12' } });
    expect((onChange.mock.calls.at(-1)?.[0] as PLSet[])[0].sets).toBe(12);

    fireEvent.change(rir, { target: { value: '4' } });
    expect((onChange.mock.calls.at(-1)?.[0] as PLSet[])[0].rir).toBe(4);

    const callsBeforeEmpty = onChange.mock.calls.length;
    fireEvent.change(reps, { target: { value: '' } });
    expect(reps.value).toBe('');
    expect(onChange.mock.calls.length).toBe(callsBeforeEmpty);
    fireEvent.blur(reps);
    expect(onChange.mock.calls.length).toBe(callsBeforeEmpty);
    expect(reps.value).toBe('75');

    fireEvent.change(rir, { target: { value: '9' } });
    expect((onChange.mock.calls.at(-1)?.[0] as PLSet[])[0].rir).toBe(5);
    fireEvent.blur(rir);
    expect(rir.value).toBe('5');
  });
});

describe('ProgramEditor: «Дней тренировок в неделю»', () => {
  it('пустой ввод не режет недели и draft остаётся пустым; blur возвращает текущее значение; «2» применяется сразу', async () => {
    const program = makeDaysProgram('numeric-days');
    sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: program.meta.id, step: 'params' }));
    const { getProgram } = renderEditor(program);

    const days = screen.getByLabelText('Дней тренировок в неделю') as HTMLInputElement;
    expect(days.value).toBe('3');

    fireEvent.change(days, { target: { value: '' } });
    await new Promise((r) => setTimeout(r, 20));
    expect(getProgram().meta.daysPerWeek).toBe(3);
    expect(getProgram().bb!.weeks[0].sessions).toHaveLength(1);
    expect(days.value).toBe('');

    fireEvent.blur(days);
    expect(days.value).toBe('3');
    expect(getProgram().meta.daysPerWeek).toBe(3);

    fireEvent.change(days, { target: { value: '2' } });
    await waitFor(() => expect(getProgram().meta.daysPerWeek).toBe(2));
    expect(getProgram().bb!.weeks[0].sessions).toHaveLength(2);
  });

  it('уменьшение с контентом в 4-м дне: «Отмена» оставляет 4 дня и черновик «4», «Удалить» → 2 дня', async () => {
    const program = makeDaysProgramWithFourthDayContent('numeric-days-confirm');
    sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: program.meta.id, step: 'params' }));
    const { getProgram } = renderEditor(program);

    const days = () => screen.getByLabelText('Дней тренировок в неделю') as HTMLInputElement;
    expect(days().value).toBe('4');

    fireEvent.change(days(), { target: { value: '2' } });
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Уменьшить до 2 дн/нед');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(days().value).toBe('4'));
    expect(getProgram().meta.daysPerWeek).toBe(4);
    expect(getProgram().bb!.weeks[0].sessions).toHaveLength(4);

    fireEvent.change(days(), { target: { value: '2' } });
    const dialog2 = await screen.findByRole('dialog');
    fireEvent.click(within(dialog2).getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(getProgram().meta.daysPerWeek).toBe(2));
    expect(getProgram().bb!.weeks[0].sessions).toHaveLength(2);
    await waitFor(() => expect(days().value).toBe('2'));
  });
});

describe('BulkApplyCard: черновики диапазона недель и taper', () => {
  it('rangeStart/rangeEnd вводятся и клампятся друг к другу, taper 1..3; пустое возвращает прежнее', () => {
    const program = makeBulkProgram(5);
    render(<BulkApplyCard program={program} onChange={vi.fn()} showToast={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Выбрать' }));
    const start = screen.getByLabelText('Начало диапазона недель') as HTMLInputElement;
    const end = screen.getByLabelText('Конец диапазона недель') as HTMLInputElement;
    const taper = screen.getByLabelText('Taper недель') as HTMLInputElement;
    expect(start.value).toBe('1');
    expect(end.value).toBe('5');
    expect(taper.value).toBe('2');

    // rangeStart: можно стереть и набрать; blur клампит к rangeEnd.
    fireEvent.change(start, { target: { value: '3' } });
    expect(start.value).toBe('3');
    fireEvent.blur(start);
    expect(start.value).toBe('3');
    fireEvent.change(start, { target: { value: '9' } });
    expect(start.value).toBe('9');
    fireEvent.blur(start);
    expect(start.value).toBe('5');

    // rangeEnd не может быть меньше rangeStart (после start=5 min=5) и больше totalWeeks.
    fireEvent.change(end, { target: { value: '2' } });
    fireEvent.blur(end);
    expect(end.value).toBe('5');
    fireEvent.change(end, { target: { value: '' } });
    expect(end.value).toBe('');
    fireEvent.blur(end);
    expect(end.value).toBe('5');

    // taper: 1..3
    fireEvent.change(taper, { target: { value: '9' } });
    fireEvent.blur(taper);
    expect(taper.value).toBe('3');
    fireEvent.change(taper, { target: { value: '0' } });
    fireEvent.blur(taper);
    expect(taper.value).toBe('1');
    fireEvent.change(taper, { target: { value: '' } });
    expect(taper.value).toBe('');
    fireEvent.blur(taper);
    expect(taper.value).toBe('1');
  });

  it('сокращение программы 5→3 недель синхронизирует диапазон 4–5 в 1..3 (start ≤ end), DUP получает валидный диапазон', async () => {
    const onChange = vi.fn();
    const showToast = vi.fn();
    const { rerender } = render(
      <BulkApplyCard program={makeBulkProgram(5)} onChange={onChange} showToast={showToast} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Выбрать' }));
    const getStart = () => screen.getByLabelText('Начало диапазона недель') as HTMLInputElement;
    const getEnd = () => screen.getByLabelText('Конец диапазона недель') as HTMLInputElement;
    fireEvent.change(getStart(), { target: { value: '4' } });
    expect(getStart().value).toBe('4');
    expect(getEnd().value).toBe('5');

    rerender(<BulkApplyCard program={makeBulkProgram(3)} onChange={onChange} showToast={showToast} />);
    await waitFor(() => {
      const s = Number(getStart().value);
      const e = Number(getEnd().value);
      expect(s).toBeGreaterThanOrEqual(1);
      expect(e).toBeLessThanOrEqual(3);
      expect(s).toBeLessThanOrEqual(e);
      expect(getStart().value).toBe('3');
      expect(getEnd().value).toBe('3');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Применить DUP' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls.at(-1)?.[0] as UserProgram;
    expect(next.bb!.weeks).toHaveLength(3);
    const toast = String(showToast.mock.calls.at(-1)?.[0] ?? '');
    expect(toast).toContain('нед 3-3');
  });
});

describe('NumericDraftInput: live-коммиты, границы и черновик', () => {
  it('последовательный набор «1» → «12» live: onCommit(1), onCommit(12), draft остаётся «12»', () => {
    const onCommit = vi.fn();
    render(<DraftHarness initial={90} min={0} max={3600} integer live onCommit={onCommit} ariaLabel="Отдых" />);
    const input = screen.getByLabelText('Отдых') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '1' } });
    expect(onCommit).toHaveBeenLastCalledWith(1);
    expect(input.value).toBe('1');

    fireEvent.change(input, { target: { value: '12' } });
    expect(onCommit).toHaveBeenLastCalledWith(12);
    expect(onCommit.mock.calls.map((c) => c[0])).toEqual([1, 12]);
    expect(input.value).toBe('12');
  });

  it('live no-op на границе: value=5, max=5, ввод «6» не вызывает onCommit; затем «4» → onCommit(4)', () => {
    const onCommit = vi.fn();
    render(<NumericDraftInput value={5} min={0} max={5} integer live onCommit={onCommit} ariaLabel="RIR" />);
    const input = screen.getByLabelText('RIR') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '6' } });
    expect(onCommit).not.toHaveBeenCalled();
    // Сырой ввод виден пользователю до blur.
    expect(input.value).toBe('6');

    fireEvent.change(input, { target: { value: '4' } });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(4);
    expect(input.value).toBe('4');
  });

  it('дробный ввод с запятой и точкой (velocityMs 0..5 step 0.05, value undefined): «1,5» и «1.5» → onCommit(1.5)', () => {
    const onCommit = vi.fn();
    render(
      <NumericDraftInput value={undefined} min={0} max={5} step={0.05} live onCommit={onCommit} ariaLabel="Скорость" />,
    );
    const input = screen.getByLabelText('Скорость') as HTMLInputElement;

    fireRawChange(input, '1,5');
    expect(onCommit).toHaveBeenLastCalledWith(1.5);
    fireRawChange(input, '1.5');
    expect(onCommit).toHaveBeenLastCalledWith(1.5);
    expect(onCommit).toHaveBeenCalledTimes(2);
  });

  it('отрицательное значение клампится к min=0', () => {
    const onCommit = vi.fn();
    render(
      <NumericDraftInput value={undefined} min={0} max={3600} integer live onCommit={onCommit} ariaLabel="Число" />,
    );
    const input = screen.getByLabelText('Число') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '-5' } });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(0);
  });

  it('commit на blur: «12» → onCommit(12) один раз; недописанное «-» + blur → revert к value без onCommit', () => {
    const onCommit = vi.fn();
    render(
      <NumericDraftInput value={90} min={0} max={3600} integer live={false} onCommit={onCommit} ariaLabel="Повторы" />,
    );
    const input = screen.getByLabelText('Повторы') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '12' } });
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.blur(input);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(12);
    expect(input.value).toBe('12');

    fireRawChange(input, '-');
    expect(onCommit).toHaveBeenCalledTimes(1);
    fireEvent.blur(input);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(input.value).toBe('90');
  });

  it('commit на Enter: «12» → onCommit(12) один раз', () => {
    const onCommit = vi.fn();
    render(
      <NumericDraftInput
        value={90}
        min={0}
        max={3600}
        integer
        live={false}
        onCommit={onCommit}
        ariaLabel="Отдых Enter"
      />,
    );
    const input = screen.getByLabelText('Отдых Enter') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '12' } });
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(12);
  });

  it('внешнее изменение value (rerender) обновляет отображаемое значение и затирает сырой черновик', () => {
    const onCommit = vi.fn();
    const { rerender } = render(<NumericDraftInput value={90} onCommit={onCommit} ariaLabel="Внешнее" />);
    const input = screen.getByLabelText('Внешнее') as HTMLInputElement;
    expect(input.value).toBe('90');

    fireEvent.change(input, { target: { value: '55' } });
    expect(input.value).toBe('55');

    rerender(<NumericDraftInput value={120} onCommit={onCommit} ariaLabel="Внешнее" />);
    expect(input.value).toBe('120');
  });

  it('emptyTo="undefined": пусто + blur → onCommit(undefined), если value был задан', () => {
    const onCommit = vi.fn();
    render(
      <NumericDraftInput
        value={2}
        min={0}
        max={5}
        integer
        live
        emptyTo="undefined"
        onCommit={onCommit}
        ariaLabel="RIR пустой"
      />,
    );
    const input = screen.getByLabelText('RIR пустой') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '' } });
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.blur(input);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(undefined);
  });
});
