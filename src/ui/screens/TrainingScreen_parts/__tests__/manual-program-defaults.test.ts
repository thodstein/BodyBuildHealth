/**
 * checkImportedProgram: минимальный ПЛ JSON с sourceCycleId (без workMax/weakPoints/notes)
 * проходит форму и возвращает данные с нормализованными дефолтами, а не падает в редакторе.
 */
import { describe, expect, it } from 'vitest';
import { checkImportedProgram } from '../ProgramManagerPanel';
import { validateProgram } from '../../../../engines/user-program/program-store';

describe('checkImportedProgram — дефолты минимального PL JSON', () => {
  it('нормализует workMax/weakPoints/notes и не падает в validateProgram', () => {
    const minimal: any = {
      meta: { id: 'pl_import_min', title: 'Минимальная ПЛ', direction: 'pl', daysPerWeek: 3, weeks: 4 },
      pl: {
        sourceCycleId: 'cycle-01',
        schedule: [{ sessionIdx: 0, dayOfWeek: 0 }],
      },
    };

    const checked = checkImportedProgram(minimal);

    expect(checked.ok).toBe(true);
    if (!checked.ok) return;
    expect(checked.program.pl?.workMax).toEqual({});
    expect(checked.program.pl?.weakPoints).toEqual([]);
    expect(checked.program.pl?.notes).toBe('');
    expect(() => validateProgram(checked.program)).not.toThrow();
    expect(validateProgram(checked.program).filter((issue) => issue.level === 'error')).toEqual([]);
  });
});
