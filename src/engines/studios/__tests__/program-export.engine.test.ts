import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  KNOWN_PROGRAM_EXPORT_FORMATS,
  PROGRAM_EXPORT_FORMAT,
  PROGRAM_EXPORT_MAX_BYTES,
  QUALITY_AUDIT_EXPORT_FORMAT,
  buildProgramImport,
  isProgramExportWithinLimit,
  parseProgramExport,
  programExportBytes,
  programExportFilename,
  programExportSlug,
  qualityAuditExportFilename,
  serializeProgramExport,
  serializeQualityAuditExport,
} from '../program-export.engine';
import type { UserProgram } from '../../user-program/user-program.types';

const KEY = 'he_user_programs';

function bbProgram(id = 'src-bb', title = 'Гипертрофия'): UserProgram {
  return {
    meta: {
      id,
      title,
      author: 'test',
      goal: 'hypertrophy',
      level: 'intermediate',
      daysPerWeek: 1,
      weeks: 2,
      direction: 'bb',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
      source: 'custom',
      tags: ['custom'],
    },
    bb: {
      direction: 'bb',
      microcycleTemplate: {
        daySlots: [{ day: 1, label: 'Грудь', muscles: [{ muscle: 'chest', role: 'primary' }] }],
      },
      volumeBudget: {},
      progression: { loadStrategy: 'double_progression', deloadProtocol: 'pump', intensityTechniques: ['none'] },
      constraints: { equipment: ['barbell'] },
      weeks: [1, 2].map((week) => ({
        week,
        phase: week === 2 ? ('deload' as const) : ('accumulation' as const),
        deload: week === 2,
        sessions: [
          {
            id: `s-${week}`,
            name: 'День 1 · Грудь',
            focus: 'chest',
            dayOfWeek: 0,
            blocks: [
              {
                id: `b-${week}`,
                type: 'compound' as const,
                exerciseName: 'Жим штанги лёжа',
                muscle: 'chest',
                role: 'primary' as const,
                sets: [{ reps: 8, rir: 2, weight: 60, restSec: 120, tempo: '3-1-1-0', techniques: ['drop_set'] }],
                note: 'сохранить заметку',
              },
            ],
          },
        ],
      })),
    },
  };
}

function plProgram(id = 'src-pl', title = 'ПЛ цикл'): UserProgram {
  return {
    meta: {
      id,
      title,
      author: 'test',
      goal: 'powerlifting',
      level: 'intermediate',
      daysPerWeek: 1,
      weeks: 1,
      direction: 'pl',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: 'custom',
    },
    pl: {
      direction: 'pl',
      sourceCycleId: null,
      schedule: [{ sessionIdx: 0, dayOfWeek: 0 }],
      weakPoints: ['quads'],
      notes: 'заметка',
      workMax: { squat: 120, bench: 90, dead: 150 },
      customWeeks: [
        {
          week: 1,
          phase: 'accumulation',
          deload: false,
          days: [
            {
              name: 'Присед',
              exercises: [{ name: 'Присед', lift: 'squat', sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }] }],
            },
          ],
        },
      ],
    },
  };
}

function envelope(program: unknown, overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    format: PROGRAM_EXPORT_FORMAT,
    exportedAt: '2026-01-01T00:00:00.000Z',
    program,
    ...overrides,
  });
}

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('program-export.engine — serializeProgramExport', () => {
  it('pretty-JSON конверта v1: format/exportedAt/program без потерь, вход не мутируется', () => {
    const program = bbProgram();
    const snapshot = JSON.stringify(program);
    const text = serializeProgramExport(program, '2026-03-04T05:06:07.000Z');
    expect(text).toContain('\n  "format"');
    expect(text).toContain('\n  "program"');

    const parsed = JSON.parse(text) as {
      format: string;
      exportedAt: string;
      program: UserProgram;
    };
    expect(parsed.format).toBe('training-studios.program.v1');
    expect(PROGRAM_EXPORT_FORMAT).toBe('training-studios.program.v1');
    expect(KNOWN_PROGRAM_EXPORT_FORMATS).toContain(PROGRAM_EXPORT_FORMAT);
    expect(parsed.exportedAt).toBe('2026-03-04T05:06:07.000Z');
    expect(parsed.program).toEqual(program);
    const set = parsed.program.bb!.weeks[0].sessions[0].blocks[0].sets[0];
    expect(set.tempo).toBe('3-1-1-0');
    expect(set.techniques).toEqual(['drop_set']);
    expect(parsed.program.bb!.weeks[0].sessions[0].blocks[0].note).toBe('сохранить заметку');
    expect(JSON.stringify(program)).toBe(snapshot);
  });

  it('Date-аргумент и отсутствие аргумента дают валидный ISO exportedAt', () => {
    const fromDate = JSON.parse(serializeProgramExport(bbProgram(), new Date('2026-05-06T00:00:00.000Z')));
    expect(fromDate.exportedAt).toBe('2026-05-06T00:00:00.000Z');
    const fallback = JSON.parse(serializeProgramExport(bbProgram()));
    expect(Number.isFinite(Date.parse(fallback.exportedAt))).toBe(true);
  });
});

describe('program-export.engine — parseProgramExport', () => {
  it('round-trip: serialize → parse возвращает программу; BOM не ломает разбор', () => {
    const program = bbProgram();
    const parsed = parseProgramExport(serializeProgramExport(program));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.program.meta.id).toBe('src-bb');
      expect(parsed.program.meta.title).toBe('Гипертрофия');
      expect(parsed.program.bb!.weeks).toHaveLength(2);
      expect(parsed.program.bb!.constraints.equipment).toEqual(['barbell']);
    }
    const bom = parseProgramExport('\uFEFF' + serializeProgramExport(program));
    expect(bom.ok).toBe(true);
  });

  it('PL-программа с customWeeks/sourceCycleId проходит round-trip', () => {
    const program = plProgram();
    const parsed = parseProgramExport(serializeProgramExport(program, '2026-01-01T00:00:00.000Z'));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.program.meta.direction).toBe('pl');
      expect(parsed.program.pl!.customWeeks).toHaveLength(1);
      expect(parsed.program.pl!.customWeeks![0].days[0].exercises[0].sets[0].pct).toBe(0.75);
      expect(parsed.program.pl!.weakPoints).toEqual(['quads']);
    }
  });

  it('не формат экспорта программы → точная русская ошибка', () => {
    for (const text of [
      JSON.stringify({ hello: 'world' }),
      JSON.stringify({ format: 'other.format', program: bbProgram() }),
      JSON.stringify([bbProgram()]),
      JSON.stringify('строка'),
      JSON.stringify(null),
    ]) {
      const r = parseProgramExport(text);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toBe('Файл не является экспортом программы (нет формата training-studios.program.v1)');
    }
  });

  it('битый JSON и пустой текст → «Файл повреждён»', () => {
    const broken = parseProgramExport('{"format": "training-studios.program.v1", "program": {');
    expect(broken.ok).toBe(false);
    if (!broken.ok) expect(broken.error).toContain('Файл повреждён');
    const empty = parseProgramExport('   ');
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.error).toContain('Файл повреждён');
    const badExportedAt = parseProgramExport(
      JSON.stringify({ format: PROGRAM_EXPORT_FORMAT, exportedAt: 123, program: bbProgram() }),
    );
    expect(badExportedAt.ok).toBe(false);
    if (!badExportedAt.ok) expect(badExportedAt.error).toContain('Файл повреждён');
  });

  it('нет обязательных полей meta/тела → «В программе нет обязательных полей»', () => {
    const noProgram = parseProgramExport(JSON.stringify({ format: PROGRAM_EXPORT_FORMAT, exportedAt: 'x' }));
    expect(noProgram.ok).toBe(false);
    if (!noProgram.ok) expect(noProgram.error).toContain('В программе нет обязательных полей');

    const base = bbProgram();
    const cases: Array<[string, any]> = [
      ['нет meta', { ...base, meta: undefined }],
      ['пустой id', { ...base, meta: { ...base.meta, id: '  ' } }],
      ['id не строка', { ...base, meta: { ...base.meta, id: 42 } }],
      ['пустой title', { ...base, meta: { ...base.meta, title: '' } }],
      ['нет title', { ...base, meta: { ...base.meta, title: undefined } }],
      ['плоское направление', { ...base, meta: { ...base.meta, direction: 'cardio' } }],
      ['daysPerWeek 0', { ...base, meta: { ...base.meta, daysPerWeek: 0 } }],
      ['weeks 99', { ...base, meta: { ...base.meta, weeks: 99 } }],
      ['нет тела bb', { meta: base.meta }],
      ['bb.weeks не массив', { ...base, bb: { ...base.bb, weeks: 'nope' } }],
      [
        'битый session (blocks не массив)',
        { ...base, bb: { ...base.bb, weeks: [{ week: 1, sessions: [{ id: 's', blocks: 'x' }] }] } },
      ],
      [
        'битые сеты (не объекты)',
        {
          ...base,
          bb: {
            ...base.bb,
            weeks: [
              {
                week: 1,
                sessions: [{ id: 's', name: '', focus: '', blocks: [{ id: 'b', exerciseName: 'Жим', sets: [1] }] }],
              },
            ],
          },
        },
      ],
    ];
    for (const [name, program] of cases) {
      const r = parseProgramExport(envelope(program));
      expect(r.ok, name).toBe(false);
      if (!r.ok) expect(r.error, name).toContain('В программе нет обязательных полей');
    }
  });

  it('большой payload (> 512 КБ) отклоняется честной ошибкой, движок не пишет в localStorage', () => {
    localStorage.setItem(KEY, '[]');
    const big = JSON.stringify({
      format: PROGRAM_EXPORT_FORMAT,
      exportedAt: '2026-01-01T00:00:00.000Z',
      program: { ...bbProgram(), notes: 'x'.repeat(PROGRAM_EXPORT_MAX_BYTES + 10) },
    });
    expect(big.length).toBeGreaterThan(PROGRAM_EXPORT_MAX_BYTES);
    const r = parseProgramExport(big);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error).toContain('слишком большой');
      expect(r.error).toContain('512');
    }
    // Валидный разбор тоже ничего не пишет в хранилище.
    const ok = parseProgramExport(serializeProgramExport(bbProgram()));
    expect(ok.ok).toBe(true);
    expect(localStorage.getItem(KEY)).toBe('[]');
  });
});

describe('program-export.engine — buildProgramImport', () => {
  it('новый meta.id по конвенции newId, суффикс « (импорт)», свежие даты, вход не мутирован', () => {
    const program = bbProgram('src-id', 'Моя программа');
    const snapshot = JSON.stringify(program);
    const imported = buildProgramImport(program, '2026-07-08T09:10:11.000Z');
    expect(imported.meta.id).not.toBe('src-id');
    expect(imported.meta.id.startsWith('imp_')).toBe(true);
    expect(imported.meta.title).toBe('Моя программа (импорт)');
    expect(imported.meta.createdAt).toBe('2026-07-08T09:10:11.000Z');
    expect(imported.meta.updatedAt).toBe('2026-07-08T09:10:11.000Z');
    expect(imported.bb!.weeks).toHaveLength(2);
    expect(JSON.stringify(program)).toBe(snapshot);
    // Глубокая копия: правка импорта не меняет исходник.
    imported.bb!.weeks[0].sessions[0].blocks[0].sets[0].reps = 99;
    expect(program.bb!.weeks[0].sessions[0].blocks[0].sets[0].reps).toBe(8);
    // Импорт не перезаписывает исходный id — две копии подряд получают разные id.
    const again = buildProgramImport(program);
    expect(again.meta.id).not.toBe(imported.meta.id);
    expect(again.meta.id).not.toBe(program.meta.id);
  });

  it('повторный импорт не множит суффикс « (импорт)»; хвостовые пробелы срезаются; пустой заголовок → «Программа (импорт)»', () => {
    const once = buildProgramImport(bbProgram('a', 'Цикл'));
    const twice = buildProgramImport(once);
    expect(twice.meta.title).toBe('Цикл (импорт)');
    expect(buildProgramImport(bbProgram('c', 'Имя   ')).meta.title).toBe('Имя (импорт)');
    expect(buildProgramImport(bbProgram('c2', '  Имя (импорт)  ')).meta.title).toBe('Имя (импорт)');
    const blank = bbProgram('b', '');
    expect(buildProgramImport(blank).meta.title).toBe('Программа (импорт)');
  });

  it('чужой журнал правок (meta.revisions) и stale designRef не переносятся в импорт', () => {
    const source = bbProgram('rev-src', 'С журналом');
    source.meta.revisions = [
      { ts: '2026-01-01T00:00:00.000Z', note: 'чужая правка 1' },
      { ts: '2026-01-02T00:00:00.000Z', note: 'чужая правка 2' },
    ];
    source.meta.designRef = { id: 'd-1', name: 'Дизайн', hash: 'abc' };
    const imported = buildProgramImport(source, '2026-02-02T00:00:00.000Z');
    expect(imported.meta.revisions).toBeUndefined();
    expect('revisions' in imported.meta).toBe(false);
    expect(imported.meta.designRef).toBeUndefined();
    expect('designRef' in imported.meta).toBe(false);
    // исходник не мутирован
    expect(source.meta.revisions).toHaveLength(2);
    expect(source.meta.designRef).toEqual({ id: 'd-1', name: 'Дизайн', hash: 'abc' });
    // прочие поля meta сохраняются
    expect(imported.meta.tags).toEqual(['custom']);
    expect(imported.meta.source).toBe('custom');
  });

  it('импорт и экспорт импортированной копии проходят round-trip', () => {
    const imported = buildProgramImport(bbProgram('src-x', 'Круг'), '2026-01-01T00:00:00.000Z');
    const parsed = parseProgramExport(serializeProgramExport(imported));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.program.meta.id).toBe(imported.meta.id);
      expect(parsed.program.meta.title).toBe('Круг (импорт)');
    }
  });
});

describe('program-export.engine — аудит и имена файлов', () => {
  it('serializeQualityAuditExport: format quality-audit.v1, programId, summary', () => {
    const summary = {
      score: 82,
      grade: 'Хорошо',
      division: 'bb' as const,
      issues: [{ id: 'vol_low', severity: 'warning', message: 'chest ниже MEV', muscle: 'chest' }],
    };
    const text = serializeQualityAuditExport('prog-1', summary, '2026-02-03T04:05:06.000Z');
    const parsed = JSON.parse(text) as {
      format: string;
      exportedAt: string;
      programId: string;
      summary: typeof summary;
    };
    expect(QUALITY_AUDIT_EXPORT_FORMAT).toBe('training-studios.quality-audit.v1');
    expect(parsed).toEqual({
      format: 'training-studios.quality-audit.v1',
      exportedAt: '2026-02-03T04:05:06.000Z',
      programId: 'prog-1',
      summary,
    });
    expect(text).toContain('\n  "summary"');
  });

  it('programExportBytes / isProgramExportWithinLimit: граница 512 КБ (UTF-8), согласована с parse', () => {
    const small = serializeProgramExport(bbProgram());
    // В JSON есть кириллица → UTF-8 байт больше, чем JS-длина строки.
    expect(programExportBytes(small)).toBeGreaterThanOrEqual(small.length);
    expect(programExportBytes(small)).toBeLessThan(PROGRAM_EXPORT_MAX_BYTES);
    expect(isProgramExportWithinLimit(small)).toBe(true);

    // ASCII-строка ровно на границе и на 1 байт больше.
    const exact = 'a'.repeat(PROGRAM_EXPORT_MAX_BYTES);
    expect(programExportBytes(exact)).toBe(PROGRAM_EXPORT_MAX_BYTES);
    expect(isProgramExportWithinLimit(exact)).toBe(true);
    const over = 'a'.repeat(PROGRAM_EXPORT_MAX_BYTES + 1);
    expect(isProgramExportWithinLimit(over)).toBe(false);

    // Кириллица: 2 байта на символ — та же метрика, что у импорта.
    const cyr = 'я'.repeat(PROGRAM_EXPORT_MAX_BYTES / 2);
    expect(programExportBytes(cyr)).toBe(PROGRAM_EXPORT_MAX_BYTES);
    expect(isProgramExportWithinLimit(cyr)).toBe(true);
    expect(isProgramExportWithinLimit(cyr + 'я')).toBe(false);

    const hugeProgram = bbProgram('big', 'Большая');
    hugeProgram.meta.notes = 'x'.repeat(PROGRAM_EXPORT_MAX_BYTES);
    const hugeJson = serializeProgramExport(hugeProgram);
    expect(isProgramExportWithinLimit(hugeJson)).toBe(false);
    const parsed = parseProgramExport(hugeJson);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).toContain('слишком большой');
  });

  it('slug и имена файлов: кириллица, пробелы, эмодзи', () => {
    expect(programExportSlug('Авто-фикс ББ')).toBe('авто-фикс-бб');
    expect(programExportSlug('  Моя   программа!!  ')).toBe('моя-программа');
    expect(programExportSlug('🔥🔥')).toBe('program');
    expect(programExportSlug('')).toBe('program');
    expect(programExportFilename({ meta: { ...bbProgram('x', 'Сила 5x5').meta } })).toBe('program-сила-5x5.json');
    expect(qualityAuditExportFilename({ meta: { ...bbProgram('x', 'Сила 5x5').meta } })).toBe(
      'quality-audit-сила-5x5.json',
    );
  });
});
