import { describe, expect, it } from 'vitest';
import {
  PROGRAM_SHARE_FRAGMENT_PREFIX,
  PROGRAM_SHARE_MAX_JSON_BYTES,
  PROGRAM_SHARE_VERSION,
  ProgramShareBuildError,
  buildProgramShareCode,
  buildProgramShareLink,
  buildProgramShareText,
  importSharedProgram,
  parseProgramShareInput,
  readProgramShareFromLocation,
  shareBaseUrlFromLocation,
  tryBuildProgramShare,
} from '../program-share.engine';
import { PROGRAM_EXPORT_FORMAT, serializeProgramExport } from '../program-export.engine';
import { normalizeUserProgram } from '../../user-program/program-store';
import type { UserProgram } from '../../user-program/user-program.types';

function bbProgram(id = 'src-bb', title = 'Гипертрофия', setsCount = 2): UserProgram {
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
                sets: Array.from({ length: setsCount }, () => ({ reps: 8, rir: 2, weight: 60, restSec: 120 })),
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

/** Независимая реализация контрольной суммы и base64url для «крафта» битых кодов в тестах. */
function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function b64urlOfJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

function craftCode(payload: unknown, version = 'v1'): string {
  const b64 = b64urlOfJson(payload);
  return `${version}.${b64}.${fnv1aHex(b64)}`;
}

function payloadOfCode(code: string): { v: number; name: string; program: UserProgram } {
  const b64 = code.split('.')[1];
  return JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as {
    v: number;
    name: string;
    program: UserProgram;
  };
}

describe('program-share.engine — константы и сборка ссылки', () => {
  it('версия формата v1, ссылка URL-safe вида #bb-program=v1.<base64url>.<fnv1a>', () => {
    expect(PROGRAM_SHARE_VERSION).toBe(1);
    expect(PROGRAM_SHARE_FRAGMENT_PREFIX).toBe('#bb-program=');
    const program = bbProgram();
    const snapshot = JSON.stringify(program);
    const link = buildProgramShareLink(program, { now: '2026-03-04T05:06:07.000Z' });

    expect(link.startsWith('#bb-program=v1.')).toBe(true);
    expect(link).toMatch(/^#bb-program=v1\.[A-Za-z0-9_-]+\.[0-9a-f]{8}$/);
    const code = link.slice('#bb-program='.length);
    const [version, b64, checksum] = code.split('.');
    expect(version).toBe('v1');
    expect(b64).not.toContain('+');
    expect(b64).not.toContain('/');
    expect(b64).not.toContain('=');
    expect(checksum).toBe(fnv1aHex(b64));
    expect(link.length).toBeLessThan(PROGRAM_SHARE_MAX_JSON_BYTES * 2);
    // вход не мутируется
    expect(JSON.stringify(program)).toBe(snapshot);
  });

  it('buildProgramShareCode совпадает с хвостом ссылки; baseUrl даёт полный URL', () => {
    const program = bbProgram('p-url', 'Сила 5x5');
    const code = buildProgramShareCode(program, { now: '2026-03-04T05:06:07.000Z' });
    expect(code.startsWith('v1.')).toBe(true);
    expect(buildProgramShareLink(program, { now: '2026-03-04T05:06:07.000Z' })).toBe(`#bb-program=${code}`);
    expect(
      buildProgramShareLink(program, {
        now: '2026-03-04T05:06:07.000Z',
        baseUrl: 'https://app.example/training?tab=load',
      }),
    ).toBe(`https://app.example/training?tab=load#bb-program=${code}`);
    // hash в baseUrl отбрасывается, чтобы не было двух '#'.
    expect(
      buildProgramShareLink(program, { now: '2026-03-04T05:06:07.000Z', baseUrl: 'https://app.example/#old' }),
    ).toBe(`https://app.example/#bb-program=${code}`);
  });

  it('tryBuildProgramShare возвращает code/link/text/summary/payloadBytes', () => {
    const res = tryBuildProgramShare(bbProgram('p-try', 'Попытка'), { now: '2026-03-04T05:06:07.000Z' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.code).toBe(buildProgramShareCode(bbProgram('p-try', 'Попытка'), { now: '2026-03-04T05:06:07.000Z' }));
    expect(res.link).toBe(`#bb-program=${res.code}`);
    expect(res.text).toContain('Попытка');
    expect(res.summary).toEqual({
      name: 'Попытка',
      weeks: 2,
      days: 1,
      items: ['Жим штанги лёжа'],
      createdAt: '2026-03-04T05:06:07.000Z',
    });
    expect(res.payloadBytes).toBeGreaterThan(0);
    expect(res.payloadBytes).toBeLessThanOrEqual(PROGRAM_SHARE_MAX_JSON_BYTES);
  });

  it('payload содержит v:1, name, weeks, days, items, createdAt и программу; revisions/designRef не переносятся', () => {
    const program = bbProgram('p-payload', 'Гипертрофия');
    program.meta.revisions = [{ ts: '2026-01-01T00:00:00.000Z', note: 'правка' }];
    program.meta.designRef = { id: 'd1', name: 'Дизайн', hash: 'abc' };
    const code = buildProgramShareCode(program, { now: '2026-01-05T00:00:00.000Z' });
    const payload = payloadOfCode(code) as {
      v: number;
      name: string;
      weeks: number;
      days: number;
      items: string[];
      createdAt: string;
      program: UserProgram;
    };
    expect(payload.v).toBe(1);
    expect(payload.name).toBe('Гипертрофия');
    expect(payload.weeks).toBe(2);
    expect(payload.days).toBe(1);
    expect(payload.items).toEqual(['Жим штанги лёжа']);
    expect(payload.createdAt).toBe('2026-01-05T00:00:00.000Z');
    expect(payload.program.meta.id).toBe('p-payload');
    expect(payload.program.meta.revisions).toBeUndefined();
    expect(payload.program.meta.designRef).toBeUndefined();
    expect(payload.program.bb!.weeks).toHaveLength(2);
  });
});

describe('program-share.engine — buildProgramShareText', () => {
  it('содержит название, недели/дни, упражнения, подпись «Открывается в BodyBuildHealth» и код', () => {
    const program = bbProgram('p-text', 'Мой сплит');
    const text = buildProgramShareText(program, { now: '2026-03-04T05:06:07.000Z' });
    const code = buildProgramShareCode(program, { now: '2026-03-04T05:06:07.000Z' });
    expect(text).toContain('Мой сплит');
    expect(text).toContain('2 нед · 1 дн/нед');
    expect(text).toContain('Жим штанги лёжа');
    expect(text).toContain('подходов');
    expect(text).toContain('Открывается в BodyBuildHealth');
    expect(text).toContain(`#bb-program=${code}`);
    // текст целиком принимается парсером (ссылка вычленяется из описания)
    const parsed = parseProgramShareInput(text);
    expect(parsed.ok).toBe(true);
  });

  it('с baseUrl в тексте полная ссылка', () => {
    const text = buildProgramShareText(bbProgram('p-text2', 'Сплит'), {
      now: '2026-03-04T05:06:07.000Z',
      baseUrl: 'https://bb.example/app',
    });
    expect(text).toContain('https://bb.example/app#bb-program=v1.');
  });
});

describe('program-share.engine — parseProgramShareInput round-trip и форматы входа', () => {
  it('round-trip BB-программы: ссылка → та же программа', () => {
    const program = bbProgram('src-bb', 'Гипертрофия', 4);
    const link = buildProgramShareLink(program, { now: '2026-03-04T05:06:07.000Z' });
    const parsed = parseProgramShareInput(link);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.program.meta.id).toBe('src-bb');
    expect(parsed.program.meta.title).toBe('Гипертрофия');
    expect(parsed.program.meta.direction).toBe('bb');
    expect(parsed.program.bb!.weeks).toHaveLength(2);
    expect(parsed.program.bb!.weeks[0].sessions[0].blocks[0].exerciseName).toBe('Жим штанги лёжа');
    expect(parsed.program.bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(4);
    expect(parsed.program.bb!.weeks[1].deload).toBe(true);
  });

  it('round-trip PL-программы (customWeeks / workMax / weakPoints)', () => {
    const parsed = parseProgramShareInput(buildProgramShareLink(plProgram('src-pl', 'ПЛ цикл')));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.program.meta.direction).toBe('pl');
    expect(parsed.program.pl!.customWeeks).toHaveLength(1);
    expect(parsed.program.pl!.customWeeks![0].days[0].exercises[0].sets[0].pct).toBe(0.75);
    expect(parsed.program.pl!.weakPoints).toEqual(['quads']);
  });

  it('принимает чистый код, голый base64url, полный URL, query и хэш', () => {
    const program = bbProgram('p-variants', 'Варианты');
    const code = buildProgramShareCode(program, { now: '2026-03-04T05:06:07.000Z' });
    const b64 = code.split('.')[1];
    const inputs = [
      code,
      b64,
      `#bb-program=${code}`,
      `?bb-program=${code}`,
      `https://app.example/#bb-program=${code}`,
      `https://app.example/training?x=1&bb-program=${code}&y=2`,
      `  ${code}  `,
    ];
    for (const input of inputs) {
      const res = parseProgramShareInput(input);
      expect(res.ok, input.slice(0, 40)).toBe(true);
      if (res.ok) expect(res.program.meta.title).toBe('Варианты');
    }
  });

  it('принимает JSON: payload-конверт v1 и существующий экспорт program-export', () => {
    const program = bbProgram('p-json', 'JSON программа');
    const code = buildProgramShareCode(program, { now: '2026-03-04T05:06:07.000Z' });
    const payloadJson = JSON.stringify(payloadOfCode(code));

    const fromPayload = parseProgramShareInput(payloadJson);
    expect(fromPayload.ok).toBe(true);
    if (fromPayload.ok) expect(fromPayload.program.meta.title).toBe('JSON программа');

    const exportJson = serializeProgramExport(program, '2026-03-04T05:06:07.000Z');
    const fromExport = parseProgramShareInput(exportJson);
    expect(fromExport.ok).toBe(true);
    if (fromExport.ok) {
      expect(fromExport.program.meta.id).toBe('p-json');
      expect(fromExport.program.bb!.weeks).toHaveLength(2);
    }

    const exportWithValue = JSON.stringify({
      format: PROGRAM_EXPORT_FORMAT,
      exportedAt: '2026-03-04T05:06:07.000Z',
      program,
    });
    expect(parseProgramShareInput(exportWithValue).ok).toBe(true);
  });

  it('кириллица и кавычки в названии/упражнении переживают UTF-8 round-trip', () => {
    const program = bbProgram('p-utf', 'Программа «Сила» — 5×5');
    program.bb!.weeks[0].sessions[0].blocks[0].exerciseName = 'Жим лёжа (широкий хват)';
    const link = buildProgramShareLink(program);
    const parsed = parseProgramShareInput(link);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.program.meta.title).toBe('Программа «Сила» — 5×5');
      expect(parsed.program.bb!.weeks[0].sessions[0].blocks[0].exerciseName).toBe('Жим лёжа (широкий хват)');
    }
  });
});

describe('program-share.engine — ошибки разбора', () => {
  it('empty: пустая строка и пробелы', () => {
    for (const input of ['', '   ', '\n\t ']) {
      const res = parseProgramShareInput(input);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toBe('empty');
        expect(res.message.length).toBeGreaterThan(0);
      }
    }
  });

  it('bad_checksum: порча payload или контрольной суммы ловится', () => {
    const program = bbProgram('p-sum', 'Сумма');
    const code = buildProgramShareCode(program, { now: '2026-03-04T05:06:07.000Z' });
    const [version, b64, checksum] = code.split('.');
    const flippedB64 = (b64[0] === 'e' ? 'f' : 'e') + b64.slice(1);
    const tamperedPayload = parseProgramShareInput(`${version}.${flippedB64}.${checksum}`);
    expect(tamperedPayload.ok).toBe(false);
    if (!tamperedPayload.ok) expect(tamperedPayload.error).toBe('bad_checksum');

    const badSum = checksum === '00000000' ? '00000001' : '00000000';
    const tamperedSum = parseProgramShareInput(`#bb-program=${version}.${b64}.${badSum}`);
    expect(tamperedSum.ok).toBe(false);
    if (!tamperedSum.ok) expect(tamperedSum.error).toBe('bad_checksum');

    const wrongLen = parseProgramShareInput(`v1.${b64}.abc`);
    expect(wrongLen.ok).toBe(false);
    if (!wrongLen.ok) expect(wrongLen.error).toBe('bad_checksum');
  });

  it('bad_version: чужая версия в префиксе кода и в payload', () => {
    const program = bbProgram('p-ver', 'Версия');
    const code = buildProgramShareCode(program, { now: '2026-03-04T05:06:07.000Z' });
    const b64 = code.split('.')[1];
    const checksum = code.split('.')[2];

    const prefix = parseProgramShareInput(`v2.${b64}.${checksum}`);
    expect(prefix.ok).toBe(false);
    if (!prefix.ok) expect(prefix.error).toBe('bad_version');

    const payload = payloadOfCode(code);
    const payloadV2 = craftCode({ ...payload, v: 2 }, 'v1');
    const inner = parseProgramShareInput(payloadV2);
    expect(inner.ok).toBe(false);
    if (!inner.ok) expect(inner.error).toBe('bad_version');

    const jsonV2 = parseProgramShareInput(JSON.stringify({ ...payload, v: 2 }));
    expect(jsonV2.ok).toBe(false);
    if (!jsonV2.ok) expect(jsonV2.error).toBe('bad_version');
  });

  it('bad_format: не ссылка/код, обрезанный код, битый JSON, чужой JSON', () => {
    const program = bbProgram('p-fmt', 'Формат');
    const code = buildProgramShareCode(program);
    const b64 = code.split('.')[1];
    const cases: Array<[string, string]> = [
      ['просто текст', 'это не код программы'],
      ['латиница-мусор', 'hello world'],
      ['один сегмент', code.split('.')[0]],
      ['два сегмента', `v1.${b64}`],
      ['недопустимые символы', `v1.${b64}+/=.00000000`],
      ['пустой bb-program', '#bb-program='],
      ['URL без параметра', 'https://app.example/training'],
      ['битый JSON', '{"v":1,'],
      ['чужой JSON', '{"hello":"world"}'],
      ['JSON-строка', JSON.stringify('строка')],
      ['base64url не JSON', Buffer.from('не json', 'utf8').toString('base64url')],
    ];
    for (const [name, input] of cases) {
      const res = parseProgramShareInput(input);
      expect(res.ok, name).toBe(false);
      if (!res.ok) expect(res.error, name).toBe('bad_format');
    }
  });

  it('bad_payload: корректная сумма, но битая структура/несовпадение сводки', () => {
    const program = bbProgram('p-bad', 'Битая');
    const basePayload = payloadOfCode(buildProgramShareCode(program, { now: '2026-03-04T05:06:07.000Z' }));

    const noProgram = craftCode({ ...basePayload, program: undefined });
    const noProgramRes = parseProgramShareInput(noProgram);
    expect(noProgramRes.ok).toBe(false);
    if (!noProgramRes.ok) expect(noProgramRes.error).toBe('bad_payload');

    const noVersion = craftCode({ ...basePayload, v: undefined });
    const noVersionRes = parseProgramShareInput(noVersion);
    expect(noVersionRes.ok).toBe(false);
    if (!noVersionRes.ok) expect(noVersionRes.error).toBe('bad_payload');

    const badWeeks = craftCode({ ...basePayload, weeks: 0 });
    const badWeeksRes = parseProgramShareInput(badWeeks);
    expect(badWeeksRes.ok).toBe(false);
    if (!badWeeksRes.ok) expect(badWeeksRes.error).toBe('bad_payload');

    const badDays = craftCode({ ...basePayload, days: 9 });
    const badDaysRes = parseProgramShareInput(badDays);
    expect(badDaysRes.ok).toBe(false);
    if (!badDaysRes.ok) expect(badDaysRes.error).toBe('bad_payload');

    const badDate = craftCode({ ...basePayload, createdAt: 'не дата' });
    const badDateRes = parseProgramShareInput(badDate);
    expect(badDateRes.ok).toBe(false);
    if (!badDateRes.ok) expect(badDateRes.error).toBe('bad_payload');

    const badItems = craftCode({ ...basePayload, items: [42] });
    const badItemsRes = parseProgramShareInput(badItems);
    expect(badItemsRes.ok).toBe(false);
    if (!badItemsRes.ok) expect(badItemsRes.error).toBe('bad_payload');

    const nameMismatch = craftCode({ ...basePayload, name: 'Другое имя' });
    const nameMismatchRes = parseProgramShareInput(nameMismatch);
    expect(nameMismatchRes.ok).toBe(false);
    if (!nameMismatchRes.ok) expect(nameMismatchRes.error).toBe('bad_payload');

    const weeksMismatch = craftCode({ ...basePayload, weeks: 3 });
    const weeksMismatchRes = parseProgramShareInput(weeksMismatch);
    expect(weeksMismatchRes.ok).toBe(false);
    if (!weeksMismatchRes.ok) expect(weeksMismatchRes.error).toBe('bad_payload');

    const badProgram = craftCode({ ...basePayload, program: { ...program, bb: { ...program.bb, weeks: 'nope' } } });
    const badProgramRes = parseProgramShareInput(badProgram);
    expect(badProgramRes.ok).toBe(false);
    if (!badProgramRes.ok) expect(badProgramRes.error).toBe('bad_payload');

    const invalidJsonWithValidSum = craftCodeRaw('не json');
    const invalidJsonRes = parseProgramShareInput(invalidJsonWithValidSum);
    expect(invalidJsonRes.ok).toBe(false);
    if (!invalidJsonRes.ok) expect(invalidJsonRes.error).toBe('bad_payload');
  });

  it('too_large: сборка большой программы бросает ProgramShareBuildError(too_large)', () => {
    const huge = bbProgram('p-huge', 'Гигант');
    huge.meta.notes = 'x'.repeat(PROGRAM_SHARE_MAX_JSON_BYTES + 100);
    let caught: unknown;
    try {
      buildProgramShareLink(huge);
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(ProgramShareBuildError);
    if (caught instanceof ProgramShareBuildError) {
      expect(caught.code).toBe('too_large');
      expect(caught.message).toContain('8 КБ');
    }
    const built = tryBuildProgramShare(huge);
    expect(built.ok).toBe(false);
    if (!built.ok) {
      expect(built.error).toBe('too_large');
      expect(built.message).toContain('лимите 8 КБ');
    }
  });

  it('too_large: слишком длинный код и слишком большой JSON', () => {
    const longCode = `v1.${'A'.repeat(12000)}.00000000`;
    const fromCode = parseProgramShareInput(longCode);
    expect(fromCode.ok).toBe(false);
    if (!fromCode.ok) expect(fromCode.error).toBe('too_large');

    const longBare = 'A'.repeat(12000);
    const fromBare = parseProgramShareInput(longBare);
    expect(fromBare.ok).toBe(false);
    if (!fromBare.ok) expect(fromBare.error).toBe('too_large');

    const hugeJson = JSON.stringify({
      v: 1,
      name: 'X',
      weeks: 1,
      days: 1,
      items: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      program: bbProgram(),
      pad: 'x'.repeat(PROGRAM_SHARE_MAX_JSON_BYTES + 100),
    });
    const fromJson = parseProgramShareInput(hugeJson);
    expect(fromJson.ok).toBe(false);
    if (!fromJson.ok) expect(fromJson.error).toBe('too_large');

    const oversizeInput = 'x'.repeat(800 * 1024);
    const fromRaw = parseProgramShareInput(oversizeInput);
    expect(fromRaw.ok).toBe(false);
    if (!fromRaw.ok) expect(fromRaw.error).toBe('too_large');
  });
});

function craftCodeRaw(json: string): string {
  const b64 = Buffer.from(json, 'utf8').toString('base64url');
  return `v1.${b64}.${fnv1aHex(b64)}`;
}

describe('program-share.engine — importSharedProgram', () => {
  it('без конфликта: новый id (imp_), action added, свежие даты, вход не мутирован', () => {
    const program = bbProgram('src-imp', 'Новая программа', 3);
    const snapshot = JSON.stringify(program);
    const res = importSharedProgram(program, [], {
      now: '2026-07-08T09:10:11.000Z',
      idFactory: () => 'imp_fixed_1',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.action).toBe('added');
    expect(res.program.meta.id).toBe('imp_fixed_1');
    expect(res.program.meta.title).toBe('Новая программа');
    expect(res.program.meta.createdAt).toBe('2026-07-08T09:10:11.000Z');
    expect(res.program.meta.updatedAt).toBe('2026-07-08T09:10:11.000Z');
    expect(res.program.bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(3);
    expect(JSON.stringify(program)).toBe(snapshot);
    // глубокая копия: правка результата не меняет вход
    res.program.bb!.weeks[0].sessions[0].blocks[0].sets[0].reps = 99;
    expect(program.bb!.weeks[0].sessions[0].blocks[0].sets[0].reps).toBe(8);
  });

  it('конфликт имён с другим содержимым: имя с суффиксом « (2)», « (3)», новый id', () => {
    const existing = [bbProgram('imp-old', 'Моя программа', 3)];
    const incoming = bbProgram('src-other', 'Моя программа', 8);
    const first = importSharedProgram(incoming, existing, {
      now: '2026-07-08T09:10:11.000Z',
      idFactory: () => 'imp_new_1',
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.action).toBe('added');
    expect(first.program.meta.title).toBe('Моя программа (2)');
    expect(first.program.meta.id).toBe('imp_new_1');
    expect(first.program.bb!.weeks[0].sessions[0].blocks[0].sets).toHaveLength(8);

    const second = importSharedProgram(incoming, [...existing, first.program], {
      now: '2026-07-08T09:10:11.000Z',
      idFactory: () => 'imp_new_2',
    });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.program.meta.title).toBe('Моя программа (3)');
    expect(second.program.meta.id).toBe('imp_new_2');

    // регистр/пробелы в названии считаются тем же конфликтом
    const whitespace = importSharedProgram(bbProgram('src-ws', '  моя   ПРОГРАММА  ', 1), existing, {
      idFactory: () => 'imp_new_3',
    });
    expect(whitespace.ok).toBe(true);
    if (whitespace.ok) expect(whitespace.program.meta.title).toBe('моя ПРОГРАММА (2)');
  });

  it('точная копия (то же имя и содержимое) → replaced с id/createdAt существующей записи', () => {
    const source = bbProgram('src-same', 'Дубль', 4);
    const existingNorm = normalizeUserProgram(JSON.parse(JSON.stringify(source)) as unknown)!;
    const existing: UserProgram = {
      ...existingNorm,
      meta: {
        ...existingNorm.meta,
        id: 'imp_existing',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-02T00:00:00.000Z',
      },
    };
    const incoming = JSON.parse(JSON.stringify(source)) as UserProgram;
    incoming.meta.id = 'src-other-id';
    incoming.meta.updatedAt = '2026-05-05T00:00:00.000Z';
    const res = importSharedProgram(incoming, [bbProgram('other', 'Другая', 2), existing], {
      now: '2026-07-08T09:10:11.000Z',
      idFactory: () => 'imp_should_not_be_used',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.action).toBe('replaced');
    expect(res.program.meta.id).toBe('imp_existing');
    expect(res.program.meta.title).toBe('Дубль');
    expect(res.program.meta.createdAt).toBe('2026-01-01T00:00:00.000Z');
    expect(res.program.meta.updatedAt).toBe('2026-07-08T09:10:11.000Z');
    expect(incoming.meta.id).toBe('src-other-id');
  });

  it('revisions/designRef не переносятся, пустое название отклоняется', () => {
    const withHistory = bbProgram('src-hist', 'С журналом');
    withHistory.meta.revisions = [{ ts: '2026-01-01T00:00:00.000Z', note: 'правка' }];
    withHistory.meta.designRef = { id: 'd', name: 'Дизайн', hash: 'h' };
    const res = importSharedProgram(withHistory, [], { idFactory: () => 'imp_h' });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.program.meta.revisions).toBeUndefined();
      expect(res.program.meta.designRef).toBeUndefined();
    }

    const bad = { ...bbProgram('src-empty', 'x'), meta: { ...bbProgram('src-empty', 'x').meta, title: '   ' } };
    const err = importSharedProgram(bad, []);
    expect(err.ok).toBe(false);
    if (!err.ok) expect(err.error).toBe('bad_payload');
  });

  it('занятый id от idFactory пропускается; детерминизм при фиксированных now/idFactory', () => {
    const existing = [bbProgram('imp_taken', 'Занятая', 2)];
    let call = 0;
    const ids = ['imp_taken', 'imp_free'];
    const res = importSharedProgram(bbProgram('src-id', 'Новая', 2), existing, {
      now: '2026-07-08T09:10:11.000Z',
      idFactory: () => ids[Math.min(call++, ids.length - 1)],
    });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.program.meta.id).toBe('imp_free');

    const run = () =>
      importSharedProgram(bbProgram('src-det', 'Детерминизм', 2), existing, {
        now: '2026-07-08T09:10:11.000Z',
        idFactory: () => 'imp_same',
      });
    expect(run()).toEqual(run());

    // без idFactory id всё равно новый (newId('imp'))
    const def = importSharedProgram(bbProgram('src-def', 'Новая', 2), existing);
    expect(def.ok).toBe(true);
    if (def.ok) {
      expect(def.program.meta.id.startsWith('imp_')).toBe(true);
      expect(def.program.meta.id).not.toBe('src-def');
      expect(def.program.meta.id).not.toBe('imp_taken');
    }
  });
});

describe('program-share.engine — deep-link helpers', () => {
  it('readProgramShareFromLocation достаёт код из hash и search', () => {
    const code = buildProgramShareCode(bbProgram('p-loc', 'Локация'));
    expect(readProgramShareFromLocation({ hash: `#bb-program=${code}`, search: '' })).toBe(code);
    expect(readProgramShareFromLocation({ hash: '', search: `?bb-program=${code}&x=1` })).toBe(code);
    expect(readProgramShareFromLocation({ hash: '#other', search: '?x=1' })).toBeNull();
    expect(readProgramShareFromLocation({ hash: '#bb-program=', search: '' })).toBeNull();
    expect(readProgramShareFromLocation({})).toBeNull();
    expect(readProgramShareFromLocation(null)).toBeNull();
  });

  it('shareBaseUrlFromLocation: origin+pathname; для file:// (origin null) — undefined', () => {
    expect(shareBaseUrlFromLocation({ origin: 'https://bb.example', pathname: '/app/' })).toBe(
      'https://bb.example/app/',
    );
    expect(shareBaseUrlFromLocation({ origin: 'null', pathname: '/x' })).toBeUndefined();
    expect(shareBaseUrlFromLocation({ origin: '', pathname: '/' })).toBeUndefined();
    expect(shareBaseUrlFromLocation(null)).toBeUndefined();
  });
});
