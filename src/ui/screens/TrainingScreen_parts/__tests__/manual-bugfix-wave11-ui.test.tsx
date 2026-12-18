/**
 * manual-bugfix-wave11-ui.test.tsx — UI/интеграционные регрессы аудита волны 11:
 *  - BulkApplyCard: наследование недели 1 в пустую deload-неделю (новые id, флаги,
 *    делод-протокол) и отдых характера дня у всех подходов;
 *  - programHasContent видит PL-LMS цикл и hybrid plRef;
 *  - hybridDaySplit не даёт >7 тренировок в неделю;
 *  - safeSetJSON не удаляет программы при квоте и оставляет новые годовые сценарии;
 *  - escCsv цитирует \r (CSV не рвётся на две строки).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BulkApplyCard } from '../BulkApplyCard';
import { programHasContent } from '../ProgramEditorView';
import { hybridDaySplit } from '../manual-plan-params';
import { safeSetJSON } from '../../../../engines/manual-constructor/manual-storage';
import { buildProgramCsv } from '../../../../engines/manual-constructor/manual-export-pro.engine';
import { parseProgramCsv } from '../manual-import';
import { createBlank } from '../../../../engines/user-program/program-store';
import type { UserBlock, UserProgram, UserWeek } from '../../../../engines/user-program/user-program.types';

function block(id: string, name: string, muscle: string, sets: UserBlock['sets']): UserBlock {
  return { id, type: 'compound', exerciseName: name, muscle, role: 'primary', sets };
}

function bbProgramWithEmptyDeload(level = 'intermediate'): UserProgram {
  const p = createBlank('bb');
  p.meta.id = 'bulk-inherit-test';
  p.meta.level = level;
  p.meta.weeks = 2;
  p.meta.daysPerWeek = 1;
  const week1: UserWeek = {
    week: 1,
    phase: 'accumulation',
    deload: false,
    note: 'Неделя 1',
    sessions: [
      {
        id: 'w1-s1',
        name: 'День 1',
        focus: '',
        blocks: [
          block('w1-b1', 'Жим', 'chest', [
            { reps: 8, rir: 2, weight: 80 },
            { reps: 8, rir: 2, weight: 80 },
            { reps: 8, rir: 2, weight: 80 },
            { reps: 8, rir: 2, weight: 80 },
          ]),
        ],
      },
    ],
  };
  const week2: UserWeek = {
    week: 2,
    phase: 'deload',
    deload: true,
    sessions: [{ id: 'w2-s1', name: 'День 1', focus: '', blocks: [] }],
  };
  p.bb!.weeks = [week1, week2];
  return p;
}

beforeEach(() => localStorage.clear());

describe('BulkApplyCard: наследование и характер дня', () => {
  it('наследование в пустую deload-неделю: новые id, делод-флаги и протокол', () => {
    const program = bbProgramWithEmptyDeload();
    const onChange = vi.fn();
    render(<BulkApplyCard program={program} onChange={onChange} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Наследовать из недели 1/ }));

    const next = onChange.mock.calls.at(-1)?.[0] as UserProgram;
    const [w1, w2] = next.bb!.weeks;
    expect(w2.week).toBe(2);
    expect(w2.phase).toBe('deload');
    expect(w2.deload).toBe(true);
    expect(w2.deloadApplied).toBe(true);
    // note шаблона не должен перетечь на deload-неделю целиком (осталась своя/пустая)
    expect(w2.note).not.toBe('Неделя 1');
    expect(w2.sessions[0].blocks).toHaveLength(1);
    const srcBlock = w1.sessions[0].blocks[0];
    const dstBlock = w2.sessions[0].blocks[0];
    expect(dstBlock.id).not.toBe(srcBlock.id);
    // Делод-протокол: 4 сета → 3, RIR 2 → 4, вес тот же.
    expect(dstBlock.sets).toHaveLength(3);
    expect(dstBlock.sets[0].rir).toBe(4);
    expect(dstBlock.sets[0].weight).toBe(80);
    // Объекты не разделены с неделей 1.
    expect(dstBlock.sets).not.toBe(srcBlock.sets);
    expect(dstBlock.sets[0]).not.toBe(srcBlock.sets[0]);
  });

  it('характер «тяж» ставит отдых 180с всем подходам блока', () => {
    const program = bbProgramWithEmptyDeload();
    program.bb!.weeks = [program.bb!.weeks[0]];
    const onChange = vi.fn();
    render(<BulkApplyCard program={program} onChange={onChange} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Тяж\. день/ }));

    const next = onChange.mock.calls.at(-1)?.[0] as UserProgram;
    const sets = next.bb!.weeks[0].sessions[0].blocks[0].sets;
    expect(sets.every((st) => st.restSec === 180)).toBe(true);
  });
});

describe('programHasContent: PL-LMS цикл и hybrid plRef', () => {
  it('видит содержимое иммутабельного ПЛ-цикла и гибридной ПЛ-части', () => {
    const pl = createBlank('pl');
    pl.meta.id = 'pl-lms-content';
    pl.pl!.sourceCycleId = 'cycle-01';
    pl.pl!.customWeeks = [];
    expect(programHasContent(pl)).toBe(true);

    const hybrid = createBlank('hybrid');
    hybrid.meta.id = 'hybrid-pl-content';
    hybrid.hybrid!.bbWeeks = [];
    hybrid.hybrid!.plRef = { sourceCycleId: 'cycle-01', sessionIndices: [0, 1] };
    expect(programHasContent(hybrid)).toBe(true);
    // createBlank('hybrid') держит sourceCycleId-заглушку с пустым sessionIndices — это НЕ контент.
    const blankHybrid = createBlank('hybrid');
    expect(blankHybrid.hybrid!.plRef.sessionIndices).toEqual([]);
    expect(programHasContent(blankHybrid)).toBe(false);

    const empty = createBlank('bb');
    empty.meta.id = 'bb-empty-content';
    empty.bb!.weeks = [];
    expect(programHasContent(empty)).toBe(false);
  });
});

describe('hybridDaySplit: не больше 7 тренировок в неделю', () => {
  it('для 2..7 дней сумма plDays + bbDays ≤ 7', () => {
    for (let d = 2; d <= 7; d++) {
      const { plDays, bbDays } = hybridDaySplit(d);
      expect(plDays + bbDays, `days=${d}`).toBeLessThanOrEqual(7);
      expect(plDays).toBeGreaterThanOrEqual(2);
      expect(bbDays).toBeGreaterThanOrEqual(1);
    }
    // Прежние ожидания для 4 дней не поменялись (тесты визарда).
    expect(hybridDaySplit(4)).toEqual({ plDays: 4, bbDays: 2 });
  });
});

describe('safeSetJSON: квота не удаляет программы и оставляет новые сценарии', () => {
  it('he_user_programs не режется, he_annual_scenarios сохраняет первые 6 (новые)', () => {
    const programs = Array.from({ length: 25 }, (_, i) => ({ id: 'p' + i }));
    localStorage.setItem('he_user_programs', JSON.stringify(programs));
    const scenarios = Array.from({ length: 8 }, (_, i) => ({ id: 'new' + i }));
    localStorage.setItem('he_annual_scenarios', JSON.stringify(scenarios));
    const designs = Array.from({ length: 12 }, (_, i) => ({ id: 'd' + i }));
    localStorage.setItem('he_macrocycle_designs', JSON.stringify(designs));

    const origSet = localStorage.setItem.bind(localStorage);
    let failedProbe = false;
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'probe_big' && !failedProbe) {
        failedProbe = true;
        throw new DOMException('quota', 'QuotaExceededError');
      }
      origSet(key, value);
    });
    try {
      expect(safeSetJSON('probe_big', { ok: true })).toBe(true);
    } finally {
      spy.mockRestore();
    }

    expect(JSON.parse(localStorage.getItem('he_user_programs') || '[]')).toHaveLength(25);
    const savedScen = JSON.parse(localStorage.getItem('he_annual_scenarios') || '[]') as Array<{ id: string }>;
    expect(savedScen.map((s) => s.id)).toEqual(['new0', 'new1', 'new2', 'new3', 'new4', 'new5']);
    const savedDesigns = JSON.parse(localStorage.getItem('he_macrocycle_designs') || '[]') as Array<{ id: string }>;
    expect(savedDesigns.map((d) => d.id)).toEqual(['d2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8', 'd9', 'd10', 'd11']);
  });
});

describe('escCsv/cleanCell: обратимое экранирование формул и апострофа', () => {
  it("заметка «'+2.5 кг…» переживает round-trip без потери апострофа, формула восстанавливается", () => {
    const program = bbProgramWithEmptyDeload();
    program.bb!.weeks = [program.bb!.weeks[0]];
    program.bb!.weeks[0].sessions[0].blocks[0].sets = [{ reps: 8, rir: 2, weight: 80 }];
    const apostropheNote = "'+2.5 кг каждую неделю";
    program.bb!.weeks[0].sessions[0].blocks[0].note = apostropheNote;
    const parsed = parseProgramCsv(buildProgramCsv(program));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.program.bb!.weeks[0].sessions[0].blocks[0].note).toBe(apostropheNote);
    }

    const formulaProgram = bbProgramWithEmptyDeload();
    formulaProgram.bb!.weeks = [formulaProgram.bb!.weeks[0]];
    formulaProgram.bb!.weeks[0].sessions[0].blocks[0].sets = [{ reps: 8, rir: 2, weight: 80 }];
    formulaProgram.bb!.weeks[0].sessions[0].blocks[0].note = '=SUM(A1)+1';
    const csv = buildProgramCsv(formulaProgram);
    // формула защищена защитным апострофом в файле
    expect(csv).toContain("'=SUM(A1)+1");
    const parsedFormula = parseProgramCsv(csv);
    expect(parsedFormula.ok).toBe(true);
    if (parsedFormula.ok) {
      expect(parsedFormula.program.bb!.weeks[0].sessions[0].blocks[0].note).toBe('=SUM(A1)+1');
    }
  });
});

describe('escCsv: одиночный \\r не рвёт запись CSV', () => {
  it('заметка с \\r цитируется и строка не распадается на две', () => {
    const program = bbProgramWithEmptyDeload();
    program.bb!.weeks = [program.bb!.weeks[0]];
    program.bb!.weeks[0].sessions[0].blocks[0].sets = [{ reps: 8, rir: 2, weight: 80 }];
    program.bb!.weeks[0].sessions[0].blocks[0].note = 'строка1\rстрока2';
    const csv = buildProgramCsv(program);
    const lines = csv.split('\n');
    // шапка + одна строка подхода (без разрыва комментария на вторую строку)
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('"строка1\rстрока2"');
    const parsed = parseProgramCsv(csv);
    expect(parsed.ok).toBe(true);
  });
});
