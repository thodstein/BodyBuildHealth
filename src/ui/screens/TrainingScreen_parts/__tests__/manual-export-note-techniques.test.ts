/**
 * manual-export-note-techniques.test.ts — экспорт не теряет заметку редактора (b.note)
 * и техники сета из techniques[] (без singular technique).
 */
import { describe, expect, it } from 'vitest';
import {
  buildProgramCsv,
  buildProgramPrintHtmlFile,
  buildProgramXlsx,
} from '../../../../engines/manual-constructor/manual-export-pro.engine';
import { parseProgramCsv, parseProgramXlsx } from '../manual-import';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';

function programWithEditorNote(): UserProgram {
  return {
    meta: {
      id: 'note-export',
      title: 'Заметки и техники',
      author: '',
      goal: 'hypertrophy',
      level: 'intermediate',
      daysPerWeek: 1,
      weeks: 1,
      direction: 'bb',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: 'custom',
    },
    bb: {
      direction: 'bb',
      microcycleTemplate: { daySlots: [] },
      volumeBudget: {},
      progression: { loadStrategy: 'double_progression', deloadProtocol: 'pump', intensityTechniques: ['none'] },
      constraints: { equipment: [] },
      weeks: [
        {
          week: 1,
          phase: 'accumulation',
          deload: false,
          sessions: [
            {
              id: 'ses-1',
              name: 'День 1',
              focus: 'chest',
              blocks: [
                {
                  id: 'blk-1',
                  type: 'compound',
                  exerciseName: 'Жим штанги лёжа',
                  muscle: 'chest',
                  role: 'primary',
                  note: 'Заметка редактора: держать лопатки',
                  sets: [
                    {
                      reps: 8,
                      rir: 2,
                      weight: 100,
                      restSec: 120,
                      technique: 'rest_pause',
                      techniques: ['rest_pause', 'drop_set'],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  };
}

function programWithOnlyTechniquesArray(): UserProgram {
  const prog = programWithEditorNote();
  const block = prog.bb!.weeks[0].sessions[0].blocks[0];
  delete block.note;
  block.comment = 'Комментарий из BB-плана';
  block.sets = [{ reps: 1, rir: 2, weight: 0, holdSeconds: 20, setKind: 'amrap', techniques: ['rest_pause'] }];
  return prog;
}

describe('manual-export-pro: b.note и set.techniques[]', () => {
  it('CSV содержит заметку редактора и объединённые техники без дублей (базовые 18 колонок + опциональный фокус)', () => {
    const csv = buildProgramCsv(programWithEditorNote());
    const lines = csv.trim().split('\n');
    // Первые 18 колонок — неизменный исторический контракт; «Фокус дня» — опциональная в конце.
    expect(lines[0].split(',').slice(0, 18).join(',')).toMatch(/,Сессия,Блок$/);
    expect(lines[0].split(',')).toHaveLength(19);
    expect(lines[0].endsWith(',Фокус дня')).toBe(true);
    expect(csv).toContain('Заметка редактора: держать лопатки');
    expect(csv).toContain('rest_pause/drop_set');
    expect(csv.split('rest_pause').length - 1).toBe(1);

    const parsed = parseProgramCsv(csv, { title: 'CSV note' });
    expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
    if (!parsed.ok) return;
    const block = parsed.program.bb!.weeks[0].sessions[0].blocks[0];
    expect(block.comment).toBe('Заметка редактора: держать лопатки');
  });

  it('CSV: только techniques[] (без technique) и b.comment fallback', () => {
    const csv = buildProgramCsv(programWithOnlyTechniquesArray());
    expect(csv).toContain('rest_pause');
    expect(csv).toContain('Комментарий из BB-плана');
  });

  it('XLSX содержит заметку редактора и технику из techniques[] без singular', () => {
    const program = programWithEditorNote();
    program.bb!.weeks[0].sessions[0].blocks[0].sets = [
      { reps: 8, rir: 2, weight: 100, restSec: 120, techniques: ['rest_pause'] },
    ];
    const raw = buildProgramXlsx(program);
    const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw as unknown as ArrayBuffer);
    const parsed = parseProgramXlsx(bytes, { title: 'XLSX note' });
    expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
    if (!parsed.ok) return;
    const block = parsed.program.bb!.weeks[0].sessions[0].blocks[0];
    expect(block.comment).toBe('Заметка редактора: держать лопатки');
    expect(block.sets[0].technique).toBe('rest_pause');
  });

  it('HTML содержит заметку редактора, техники и hold/setKind', () => {
    const html = buildProgramPrintHtmlFile(programWithEditorNote());
    expect(html).toContain('Заметка редактора: держать лопатки');
    expect(html).toContain('rest_pause, drop_set');

    const html2 = buildProgramPrintHtmlFile(programWithOnlyTechniquesArray());
    expect(html2).toContain('Комментарий из BB-плана');
    expect(html2).toContain('rest_pause');
    expect(html2).toContain('холд 20с');
    expect(html2).toContain('amrap');
  });
});
