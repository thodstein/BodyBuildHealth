/**
 * volume-ledger-v2.test.tsx — L-V1 «Журнал объёма (Ledger) v2»:
 *  - строки упражнений рендерятся через LedgerTable (журнал + мобильные карточки data-label);
 *  - inline-редактирование чисел с валидацией (пустое/NaN не попадают в rows, clamp);
 *  - live-итоги (Тоннаж / Всего подходов) пересчитываются сразу после правки;
 *  - Undo-стек снимков (LIFO, до 30): удаление/правки отменяются, controlled-режим отдаёт снимок в onRowsChange.
 */
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { VolumeOptimizerTab } from '../VolumeOptimizerTab';
import type { ProExerciseRow } from '../../../../engines/volume-optimizer-pro.engine';

const TABLE_NAME = 'Упражнения программы';
const UNDO_LABEL = 'Отменить последнее изменение строк';

function ledgerTable(): HTMLElement {
  return screen.getByRole('table', { name: TABLE_NAME });
}

function rowEls(): HTMLElement[] {
  return Array.from(ledgerTable().querySelectorAll('tbody tr')) as HTMLElement[];
}

function rowWeightValues(): string[] {
  return rowEls().map((row) => (within(row).getByLabelText('Вес') as HTMLInputElement).value);
}

function metricText(title: string): string {
  const el = screen.getByText(title).closest('.pl-metriccard');
  return el ? (el.textContent ?? '') : '';
}

function undoButton(): HTMLButtonElement {
  return screen.getByRole('button', { name: UNDO_LABEL }) as HTMLButtonElement;
}

const CONTROLLED_ROWS: ProExerciseRow[] = [
  { id: 'c1', exerciseId: 'bench_bar', week: 1, day: 1, weight: 80, reps: 5, sets: 4, rpe: 8 },
  { id: 'c2', exerciseId: 'squat', week: 1, day: 2, weight: 100, reps: 5, sets: 4, rpe: 8 },
];

function ControlledHarness({ spy }: { spy: (rows: ProExerciseRow[]) => void }) {
  const [rows, setRows] = useState<ProExerciseRow[]>(CONTROLLED_ROWS);
  return (
    <VolumeOptimizerTab
      rows={rows}
      onRowsChange={(next) => {
        spy(next);
        setRows(next);
      }}
    />
  );
}

function ExternalRowsHarness({ external }: { external: ProExerciseRow[] | null }) {
  const [rows, setRows] = useState<ProExerciseRow[]>(CONTROLLED_ROWS);
  return <VolumeOptimizerTab rows={external ?? rows} onRowsChange={setRows} />;
}

// cable_fly — упражнение с максимальным SFR в группе «грудь»: findBetterExerciseSwaps даёт [].
const EMPTY_SWAP_ROWS: ProExerciseRow[] = [
  { id: 'cf1', exerciseId: 'cable_fly', week: 1, day: 1, weight: 20, reps: 12, sets: 3, rpe: 8 },
];

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('VolumeOptimizerTab — журнал объёма v2 (L-V1)', () => {
  it('LedgerTable: 3 строки по умолчанию, колонки журнала и мобильные data-label', () => {
    const { container } = render(<VolumeOptimizerTab />);
    const root = container.querySelector('.train-volopt') as HTMLElement;
    expect(root).not.toBeNull();
    expect(root.textContent).toContain('Упражнения — все недели (3)');

    const table = ledgerTable();
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((th) => th.textContent),
    ).toEqual(['Упражнение', 'Нед', 'День', 'Вес', 'Повт', 'Подх', 'RPE', 'SFR', 'Группа', 'Действие']);

    const rows = rowEls();
    expect(rows).toHaveLength(3);
    expect(rowWeightValues()).toEqual(['80', '60', '100']);

    const first = rows[0];
    expect((within(first).getByLabelText('Неделя') as HTMLInputElement).value).toBe('1');
    expect((within(first).getByLabelText('День') as HTMLInputElement).value).toBe('1');
    expect((within(first).getByLabelText('Повторы') as HTMLInputElement).value).toBe('5');
    expect((within(first).getByLabelText('Подходы') as HTMLInputElement).value).toBe('4');
    const rpe = within(first).getByLabelText('RPE') as HTMLInputElement;
    expect(rpe.value).toBe('8');
    expect(rpe.getAttribute('placeholder')).toBe('7');

    // Мобильные строки-карточки: каждая ячейка несёт data-label для CSS ::before.
    expect(table.querySelectorAll('td[data-label]')).toHaveLength(30);
    expect(table.querySelectorAll('td[data-label="Вес"]')).toHaveLength(3);
    expect(table.querySelectorAll('td[data-label="SFR"]')).toHaveLength(3);
    expect(table.querySelectorAll('td[data-label="Группа"]')).toHaveLength(3);

    // Кнопки удаления: текст ровно ✕ и доступное имя.
    const delButtons = within(table).getAllByRole('button', { name: 'Удалить упражнение' });
    expect(delButtons).toHaveLength(3);
    delButtons.forEach((b) => expect(b.textContent).toBe('✕'));
  });

  it('inline-правка веса/повторов/подходов сразу меняет live-итоги (Тоннаж / Всего подходов)', () => {
    render(<VolumeOptimizerTab />);
    expect(metricText('Тоннаж')).toContain('5.0k');
    expect(metricText('Всего подходов')).toContain('11');

    const first = rowEls()[0];
    const weight = within(first).getByLabelText('Вес') as HTMLInputElement;
    fireEvent.change(weight, { target: { value: '100' } });
    expect(weight.value).toBe('100');
    // 100×5×4 + 60×8×3 + 100×5×4 = 5440 → 5.4k
    expect(metricText('Тоннаж')).toContain('5.4k');
    expect(metricText('Тоннаж')).not.toContain('5.0k');

    const sets = within(first).getByLabelText('Подходы') as HTMLInputElement;
    fireEvent.change(sets, { target: { value: '5' } });
    expect(metricText('Всего подходов')).toContain('12');
    // 100×5×5 + 1440 + 2000 = 5940 → 5.9k
    expect(metricText('Тоннаж')).toContain('5.9k');

    const reps = within(first).getByLabelText('Повторы') as HTMLInputElement;
    fireEvent.change(reps, { target: { value: '8' } });
    // 100×8×5 + 1440 + 2000 = 7440 → 7.4k
    expect(metricText('Тоннаж')).toContain('7.4k');
  });

  it('пустое/NaN поле веса не попадает в rows; отрицательный вес и неделя/день зажимаются', () => {
    const { container } = render(<VolumeOptimizerTab />);
    const first = rowEls()[0];
    const weight = within(first).getByLabelText('Вес') as HTMLInputElement;

    fireEvent.change(weight, { target: { value: '' } });
    expect(weight.value).toBe('');
    expect(metricText('Тоннаж')).toContain('5.0k');
    expect(container.textContent).not.toContain('NaN');
    fireEvent.blur(weight);
    expect(weight.value).toBe('80');

    fireEvent.change(weight, { target: { value: '-5' } });
    expect(weight.value).toBe('0');
    // 0×5×4 + 60×8×3 + 100×5×4 = 3440 → 3.4k
    expect(metricText('Тоннаж')).toContain('3.4k');
    expect(container.textContent).not.toContain('NaN');

    const week = within(first).getByLabelText('Неделя') as HTMLInputElement;
    fireEvent.change(week, { target: { value: '9' } });
    expect(week.value).toBe('4');
    fireEvent.change(week, { target: { value: '0' } });
    expect(week.value).toBe('1');

    const day = within(first).getByLabelText('День') as HTMLInputElement;
    fireEvent.change(day, { target: { value: '12' } });
    expect(day.value).toBe('7');
    fireEvent.change(day, { target: { value: '-3' } });
    expect(day.value).toBe('1');
  });

  it('RPE: пустое допустимо, вне 5..10 сбрасывается в undefined, шаг 0.5 принимается', () => {
    render(<VolumeOptimizerTab />);
    const rpe = within(rowEls()[0]).getByLabelText('RPE') as HTMLInputElement;

    fireEvent.change(rpe, { target: { value: '' } });
    expect(rpe.value).toBe('');
    fireEvent.blur(rpe);
    expect(rpe.value).toBe('');
    expect(rpe.getAttribute('placeholder')).toBe('7');

    fireEvent.change(rpe, { target: { value: '10' } });
    expect(rpe.value).toBe('10');
    fireEvent.change(rpe, { target: { value: '7.5' } });
    expect(rpe.value).toBe('7.5');

    fireEvent.change(rpe, { target: { value: '4' } });
    fireEvent.blur(rpe);
    expect(rpe.value).toBe('');
    fireEvent.change(rpe, { target: { value: '11' } });
    fireEvent.blur(rpe);
    expect(rpe.value).toBe('');
  });

  it('добавление строки: + Добавить упражнение даёт дефолтную строку, уникальные id и пересчёт итогов', () => {
    render(<VolumeOptimizerTab />);
    fireEvent.click(screen.getByText('+ Добавить упражнение'));
    expect(rowEls()).toHaveLength(4);
    expect(screen.getByText(/Упражнения/).textContent).toContain('(4)');
    const added = rowEls()[3];
    expect((within(added).getByLabelText('Неделя') as HTMLInputElement).value).toBe('1');
    expect((within(added).getByLabelText('День') as HTMLInputElement).value).toBe('1');
    expect((within(added).getByLabelText('Вес') as HTMLInputElement).value).toBe('60');
    expect((within(added).getByLabelText('Повторы') as HTMLInputElement).value).toBe('8');
    expect((within(added).getByLabelText('Подходы') as HTMLInputElement).value).toBe('3');
    expect((within(added).getByLabelText('RPE') as HTMLInputElement).value).toBe('7');
    expect(metricText('Всего подходов')).toContain('14');
    // 5040 + 60×8×3 = 6480 → 6.5k
    expect(metricText('Тоннаж')).toContain('6.5k');

    // Две быстрые добавки подряд не должны получить одинаковый id.
    fireEvent.click(screen.getByText('+ Добавить упражнение'));
    expect(rowEls()).toHaveLength(5);
    fireEvent.click(within(rowEls()[4]).getByRole('button', { name: 'Удалить упражнение' }));
    expect(rowEls()).toHaveLength(4);
  });

  it('удаление + Undo: возвращает строку, кнопка disabled на пустом стеке и показывает счётчик', () => {
    render(<VolumeOptimizerTab />);
    expect(undoButton()).toBeDisabled();
    expect(undoButton().textContent).toContain('↩ Отменить (0)');

    fireEvent.click(within(rowEls()[0]).getByRole('button', { name: 'Удалить упражнение' }));
    expect(rowWeightValues()).toEqual(['60', '100']);
    expect(undoButton()).not.toBeDisabled();
    expect(undoButton().textContent).toContain('(1)');

    fireEvent.click(undoButton());
    expect(rowWeightValues()).toEqual(['80', '60', '100']);
    expect(undoButton()).toBeDisabled();
    expect(undoButton().textContent).toContain('(0)');
  });

  it('несколько Undo снимают снимки LIFO', () => {
    render(<VolumeOptimizerTab />);

    fireEvent.change(within(rowEls()[0]).getByLabelText('Вес'), { target: { value: '90' } });
    fireEvent.change(within(rowEls()[1]).getByLabelText('Вес'), { target: { value: '70' } });
    fireEvent.click(within(rowEls()[2]).getByRole('button', { name: 'Удалить упражнение' }));
    expect(rowWeightValues()).toEqual(['90', '70']);
    expect(undoButton().textContent).toContain('(3)');

    fireEvent.click(undoButton());
    expect(rowWeightValues()).toEqual(['90', '70', '100']);
    expect(undoButton().textContent).toContain('(2)');

    fireEvent.click(undoButton());
    expect(rowWeightValues()).toEqual(['90', '60', '100']);
    expect(undoButton().textContent).toContain('(1)');

    fireEvent.click(undoButton());
    expect(rowWeightValues()).toEqual(['80', '60', '100']);
    expect(undoButton()).toBeDisabled();
    expect(undoButton().textContent).toContain('(0)');
  });

  it('стек Undo ограничен 30 снимками', () => {
    render(<VolumeOptimizerTab />);
    const weight = within(rowEls()[0]).getByLabelText('Вес') as HTMLInputElement;
    for (let i = 1; i <= 35; i++) {
      fireEvent.change(weight, { target: { value: String(i) } });
      fireEvent.blur(weight);
    }
    expect(weight.value).toBe('35');
    expect(undoButton().textContent).toContain('(30)');

    fireEvent.click(undoButton());
    expect(weight.value).toBe('34');
    expect(undoButton().textContent).toContain('(29)');
  });

  it('controlled-режим: правка и Undo отдают снимки в onRowsChange (LIFO)', () => {
    const spy = vi.fn();
    render(<ControlledHarness spy={spy} />);
    expect(rowEls()).toHaveLength(2);

    fireEvent.change(within(rowEls()[0]).getByLabelText('Вес'), { target: { value: '100' } });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0][0].weight).toBe(100);
    expect(spy.mock.calls[0][0][1].weight).toBe(100);

    const rpe2 = within(rowEls()[1]).getByLabelText('RPE');
    fireEvent.change(rpe2, { target: { value: '' } });
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy.mock.calls[1][0][1].rpe).toBeUndefined();
    expect(spy.mock.calls[1][0][0].weight).toBe(100);

    fireEvent.click(undoButton());
    expect(spy).toHaveBeenCalledTimes(3);
    expect(spy.mock.calls[2][0][1].rpe).toBe(8);
    expect(spy.mock.calls[2][0][0].weight).toBe(100);

    fireEvent.click(undoButton());
    expect(spy).toHaveBeenCalledTimes(4);
    expect(spy.mock.calls[3][0][0].weight).toBe(80);
    expect(spy.mock.calls[3][0][1].rpe).toBe(8);
    expect(undoButton()).toBeDisabled();
  });

  it('controlled-режим: RPE вне 5..10 уходит как undefined, 6.5 принимается', () => {
    const spy = vi.fn();
    render(<ControlledHarness spy={spy} />);
    const rpe1 = within(rowEls()[0]).getByLabelText('RPE');

    fireEvent.change(rpe1, { target: { value: '4' } });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0][0].rpe).toBeUndefined();

    fireEvent.change(rpe1, { target: { value: '6.5' } });
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy.mock.calls[1][0][0].rpe).toBe(6.5);

    fireEvent.change(rpe1, { target: { value: '11' } });
    expect(spy).toHaveBeenCalledTimes(3);
    expect(spy.mock.calls[2][0][0].rpe).toBeUndefined();
  });

  it('SFR-секция при пустом списке замен: переключатель цели, EmptyState и справочник доступны', () => {
    render(<VolumeOptimizerTab rows={EMPTY_SWAP_ROWS} onRowsChange={() => {}} />);
    fireEvent.click(screen.getByText('Рекомендации по замене (SFR)'));
    expect(screen.getByLabelText('SFR-цель: масса')).toBeTruthy();
    expect(screen.getByLabelText('SFR-цель: сила')).toBeTruthy();
    expect(screen.getByText('Замен не найдено')).toBeTruthy();
    expect(screen.getByText('SFR-экономика (справка)')).toBeTruthy();
  });

  it('цель SFR следует за division при смене; ручной выбор живёт, пока division прежний', () => {
    const { rerender } = render(<VolumeOptimizerTab rows={EMPTY_SWAP_ROWS} onRowsChange={() => {}} division="bb" />);
    fireEvent.click(screen.getByText('Рекомендации по замене (SFR)'));
    const mass = () => screen.getByLabelText('SFR-цель: масса');
    const strength = () => screen.getByLabelText('SFR-цель: сила');
    expect(mass().getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(strength());
    expect(strength().getAttribute('aria-pressed')).toBe('true');

    // Тот же division — ручной выбор пользователя не сбрасывается.
    rerender(<VolumeOptimizerTab rows={EMPTY_SWAP_ROWS} onRowsChange={() => {}} division="bb" />);
    expect(strength().getAttribute('aria-pressed')).toBe('true');

    // Смена division ведёт цель за дивизионом: pl → сила, bb → масса.
    rerender(<VolumeOptimizerTab rows={EMPTY_SWAP_ROWS} onRowsChange={() => {}} division="pl" />);
    expect(strength().getAttribute('aria-pressed')).toBe('true');
    expect(mass().getAttribute('aria-pressed')).toBe('false');

    rerender(<VolumeOptimizerTab rows={EMPTY_SWAP_ROWS} onRowsChange={() => {}} division="bb" />);
    expect(mass().getAttribute('aria-pressed')).toBe('true');
    expect(strength().getAttribute('aria-pressed')).toBe('false');
  });

  it('Undo-гранулярность: серия вводов в ячейке — один снимок до blur, после blur — новый', () => {
    render(<VolumeOptimizerTab />);
    const weight = within(rowEls()[0]).getByLabelText('Вес') as HTMLInputElement;

    fireEvent.change(weight, { target: { value: '100' } });
    fireEvent.change(weight, { target: { value: '110' } });
    expect(weight.value).toBe('110');
    expect(undoButton().textContent).toContain('(1)');

    fireEvent.blur(weight);
    fireEvent.change(weight, { target: { value: '120' } });
    expect(weight.value).toBe('120');
    expect(undoButton().textContent).toContain('(2)');

    fireEvent.click(undoButton());
    expect(weight.value).toBe('110');
    expect(undoButton().textContent).toContain('(1)');
    fireEvent.click(undoButton());
    expect(weight.value).toBe('80');
    expect(undoButton()).toBeDisabled();
  });

  it('внешнее изменение rows родителем очищает Undo-стек (чужую правку не откатить)', () => {
    const { rerender } = render(<ExternalRowsHarness external={null} />);
    fireEvent.change(within(rowEls()[0]).getByLabelText('Вес'), { target: { value: '90' } });
    expect(undoButton()).not.toBeDisabled();
    expect(undoButton().textContent).toContain('(1)');

    const externalRows: ProExerciseRow[] = [{ ...CONTROLLED_ROWS[0], weight: 85 }, { ...CONTROLLED_ROWS[1] }];
    rerender(<ExternalRowsHarness external={externalRows} />);
    expect(rowWeightValues()).toEqual(['85', '100']);
    expect(undoButton()).toBeDisabled();
    expect(undoButton().textContent).toContain('(0)');
  });
});
