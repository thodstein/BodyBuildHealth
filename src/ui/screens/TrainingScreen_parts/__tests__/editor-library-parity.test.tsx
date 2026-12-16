/**
 * editor-library-parity.test.tsx — паритет библиотек и пикеров редактора/дровера/
 * панели циклов: ББ-списки содержат BB-циклы LMS и не содержат strength-программ;
 * ПЛ-пикеры содержат только силовые LMS-циклы (без cycle-bb-*).
 */
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { editorLibraryPrograms, editorPlCycleList, ProgramEditor } from '../ProgramEditorView';
import { ManualLibraryDrawer } from '../ManualLibraryDrawer';
import { CycleTemplatesPanel } from '../CycleTemplatesPanel';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { buildManualLibraryPrograms, getStrengthLmsCycles } from '../manual-library-sources';
import { LMS_CYCLES, normalizeCycleDirection } from '../../../../data/lms-cycles/lms-cycle-index';
import { createBlank } from '../../../../engines/user-program/program-store';

const BB_CYCLE_TITLE = 'Full Body 3×/нед (тяж/средн/лёгк)';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('editor-library-parity: библиотека и ПЛ-циклы редактора', () => {
  it('editorLibraryPrograms содержит BB-цикл cycle-bb-m-fb-3 и не содержит strength-программ', () => {
    const list = editorLibraryPrograms([]);
    expect(list.some((p) => p.id === 'cycle-bb-m-fb-3')).toBe(true);
    expect(list.some((p) => p.direction === 'strength')).toBe(false);
    expect(list.some((p) => p.id === 'starting_strength')).toBe(false);
    expect(list.some((p) => p.id === '531_bbb')).toBe(false);
    // Паритет с единым источником хаба (порядок и состав совпадают).
    expect(list.map((p) => p.id)).toEqual(buildManualLibraryPrograms([]).map((p) => p.id));
  });

  it('editorPlCycleList содержит только силовые LMS-циклы без cycle-bb-*', () => {
    const cycles = editorPlCycleList();
    expect(cycles.length).toBeGreaterThan(0);
    expect(cycles.some((c) => c.meta.id === 'cycle-01')).toBe(true);
    expect(cycles.every((c) => normalizeCycleDirection(c.meta.direction) === 'strength')).toBe(true);
    expect(cycles.some((c) => c.meta.id.startsWith('cycle-bb-'))).toBe(false);
    expect(cycles.map((c) => c.meta.id)).toEqual(getStrengthLmsCycles().map((c) => c.meta.id));
  });

  it('ProgramEditor: выбор цикла в ПЛ-вкладке дровера загружает ПЛ-цикл (не BB) с тостом «Загружен ПЛ-цикл»', async () => {
    const program = createBlank('bb');
    program.meta.id = 'parity-editor-bb';
    program.meta.createdAt = '2026-01-01T00:00:00.000Z';
    program.meta.title = 'Проверка библиотеки';
    program.meta.daysPerWeek = 3;
    let current = program;
    function Harness() {
      const [p, setP] = useState(program);
      return (
        <ConfirmDialogProvider>
          <ProgramEditor
            program={p}
            onChange={(next) => {
              current = next;
              setP(next);
            }}
            onReplace={(next) => {
              current = next;
              setP(next);
            }}
            onSave={() => true}
            onBack={() => undefined}
            mode="standard"
            onMode={() => undefined}
          />
        </ConfirmDialogProvider>
      );
    }
    render(<Harness />);
    fireEvent.click(screen.getByLabelText('Ещё действия'));
    fireEvent.click(screen.getByText('Загрузить'));
    expect(await screen.findByText(/Библиотека — программы, циклы, шаблоны/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /ПЛ Циклы/ }));
    const cycleRow = Array.from(document.querySelectorAll('.lib-row')).find((r) =>
      r.textContent?.includes('Силовой цикл 1 (троеборье)'),
    );
    expect(cycleRow).toBeTruthy();
    fireEvent.click(cycleRow!);
    await waitFor(() => expect(current.meta.direction).toBe('pl'));
    expect(current.pl?.sourceCycleId).toBe('cycle-01');
    expect(await screen.findByText(/Загружен ПЛ-цикл/)).toBeInTheDocument();
  });
});

describe('ManualLibraryDrawer: ББ-циклы в ББ-списке, только strength в ПЛ', () => {
  it('ББ-вкладка показывает BB-цикл и скрывает strength-программы', () => {
    const onSelectBB = vi.fn();
    const { container } = render(
      <ManualLibraryDrawer onSelectBB={onSelectBB} onSelectPL={() => {}} onAddTemplate={() => {}} />,
    );
    const search = screen.getByPlaceholderText(/Поиск: название/);
    fireEvent.change(search, { target: { value: 'Full Body 3×/нед (тяж' } });
    const row = Array.from(container.querySelectorAll('.lib-row')).find((b) => b.textContent?.includes(BB_CYCLE_TITLE));
    expect(row).toBeTruthy();
    fireEvent.click(row!);
    expect(onSelectBB).toHaveBeenCalledWith(expect.objectContaining({ id: 'cycle-bb-m-fb-3' }));

    fireEvent.change(search, { target: { value: 'Starting Strength' } });
    expect(screen.queryByText(/Starting Strength/)).toBeNull();
    expect(screen.getByText('Ничего не найдено')).toBeInTheDocument();
  });

  it('ПЛ-вкладка показывает только силовые циклы; выбор отдаёт силовой id (не cycle-bb-*)', () => {
    const onSelectPL = vi.fn();
    const { container } = render(
      <ManualLibraryDrawer onSelectBB={() => {}} onSelectPL={onSelectPL} onAddTemplate={() => {}} />,
    );
    fireEvent.click(screen.getByRole('button', { name: /ПЛ Циклы/ }));

    const strength = getStrengthLmsCycles();
    const text = container.textContent ?? '';
    expect(text).toContain(`Найдено ${strength.length}`);
    const bbTitles = LMS_CYCLES.filter((c) => normalizeCycleDirection(c.meta.direction) === 'bodybuilding').map(
      (c) => c.meta.title,
    );
    expect(bbTitles).toContain(BB_CYCLE_TITLE);
    for (const title of bbTitles) expect(text).not.toContain(title);

    const rows = Array.from(container.querySelectorAll('.lib-row'));
    expect(rows.length).toBe(strength.length);
    const cycle01 = rows.find((r) => r.textContent?.includes('Силовой цикл 1 (троеборье)'));
    expect(cycle01).toBeTruthy();
    fireEvent.click(cycle01!);
    expect(onSelectPL).toHaveBeenCalledWith('cycle-01');
    expect(String(onSelectPL.mock.calls[0][0]).startsWith('cycle-bb-')).toBe(false);
  });
});

describe('CycleTemplatesPanel: ПЛ-циклы только силовые', () => {
  it('BB-цикл не попадает в ПЛ-список даже при совпадении уровня/дней; подключение даёт силовой цикл', () => {
    const program = createBlank('pl');
    program.meta.level = 'II-KMS';
    program.meta.daysPerWeek = 3;
    program.meta.weeks = 8;
    const onChange = vi.fn();
    const showToast = vi.fn();
    const { container } = render(
      <ConfirmDialogProvider>
        <CycleTemplatesPanel program={program} onChange={onChange} showToast={showToast} />
      </ConfirmDialogProvider>,
    );
    const text = container.textContent ?? '';
    expect(text).toContain('Силовой цикл 1 (троеборье)');
    expect(text).not.toContain(BB_CYCLE_TITLE);
    const bbTitles = LMS_CYCLES.filter((c) => normalizeCycleDirection(c.meta.direction) === 'bodybuilding').map(
      (c) => c.meta.title,
    );
    for (const title of bbTitles) expect(text).not.toContain(title);

    const applyBtn = container.querySelector('.cyc-tpl-apply') as HTMLElement | null;
    expect(applyBtn).toBeTruthy();
    fireEvent.click(applyBtn!);
    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0][0];
    const strengthIds = new Set(getStrengthLmsCycles().map((c) => c.meta.id));
    expect(strengthIds.has(next.pl.sourceCycleId)).toBe(true);
    expect(String(next.pl.sourceCycleId).startsWith('cycle-bb-')).toBe(false);
    expect(showToast.mock.calls[0][0]).toContain('ПЛ-цикл подключён');
  });
});
