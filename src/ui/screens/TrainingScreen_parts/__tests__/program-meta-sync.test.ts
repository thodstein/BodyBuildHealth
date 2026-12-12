import { describe, it, expect } from 'vitest';
import { createBlank, validateProgram } from '../../../../engines/user-program/program-store';
import { newId } from '../../../../engines/user-program/user-program.types';
import type { UserProgram, UserWeek, ProgramMeta } from '../../../../engines/user-program/user-program.types';
import { resizeProgramWeeks, syncProgramMetaWithBody, weeksWithContentBeyond } from '../program-editor-logic';

/** Неделя с заданным числом сессий (без упражнений — для мета-синка тело не важно). */
function weekWithSessions(week: number, sessionCount: number): UserWeek {
  return {
    week,
    phase: 'accumulation',
    deload: false,
    sessions: Array.from({ length: sessionCount }, (_, i) => ({
      id: newId('ses'),
      name: `День ${i + 1}`,
      focus: '',
      blocks: [],
    })),
  };
}

/** Копия недели со свежими id (как клонирование в BBEditor). */
function cloneWeek(src: UserWeek, week: number): UserWeek {
  return {
    ...src,
    week,
    sessions: src.sessions.map((s) => ({
      ...s,
      id: newId('ses'),
      blocks: s.blocks.map((b) => ({ ...b, id: newId('blk') })),
    })),
  };
}

function bbProgram(weeks: UserWeek[], metaPatch: Partial<ProgramMeta> = {}): UserProgram {
  const base = createBlank('bb');
  return {
    ...base,
    meta: { ...base.meta, weeks: weeks.length, daysPerWeek: 4, ...metaPatch },
    bb: { ...base.bb!, weeks },
  };
}

describe('syncProgramMetaWithBody — meta.weeks', () => {
  it('подтягивает meta.weeks после добавления недель клонированием', () => {
    const blank = createBlank('bb');
    expect(blank.bb!.weeks).toHaveLength(1);
    const source = blank.bb!.weeks[0];
    const weeks = [source, cloneWeek(source, 2), cloneWeek(source, 3)];
    const program: UserProgram = { ...blank, bb: { ...blank.bb!, weeks } };

    const synced = syncProgramMetaWithBody(program);

    expect(synced.meta.weeks).toBe(3);
    expect(synced.meta.daysPerWeek).toBe(4); // ширина первой недели не менялась
  });

  it('уменьшает meta.weeks после удаления недели', () => {
    const weeks = [weekWithSessions(1, 4), weekWithSessions(2, 4), weekWithSessions(3, 4)];
    const program = bbProgram(weeks, { weeks: 3 });
    const shorter: UserProgram = {
      ...program,
      bb: { ...program.bb!, weeks: weeks.slice(0, -1).map((w, i) => ({ ...w, week: i + 1 })) },
    };

    const synced = syncProgramMetaWithBody(shorter);

    expect(synced.meta.weeks).toBe(2);
  });

  it('возвращает тот же объект, когда менять нечего', () => {
    const program = bbProgram([weekWithSessions(1, 4)], { weeks: 1 });

    expect(syncProgramMetaWithBody(program)).toBe(program);
  });

  it('не мутирует входной объект', () => {
    const program = bbProgram([weekWithSessions(1, 4), weekWithSessions(2, 4), weekWithSessions(3, 4)], { weeks: 6 });
    const before = JSON.stringify(program);

    const synced = syncProgramMetaWithBody(program);

    expect(JSON.stringify(program)).toBe(before);
    expect(synced).not.toBe(program);
    expect(synced.meta.weeks).toBe(3);
  });

  it('PL с sourceCycleId и пустым customWeeks — meta.weeks не трогаем', () => {
    const blank = createBlank('pl');
    const program: UserProgram = {
      ...blank,
      pl: { ...blank.pl!, sourceCycleId: 'cycle-01', customWeeks: [] },
    };

    const synced = syncProgramMetaWithBody(program);

    expect(synced.meta.weeks).toBe(blank.meta.weeks);
  });
});

describe('syncProgramMetaWithBody — daysPerWeek', () => {
  it('ставит моду по неделям с сессиями (4,4,3 → 4)', () => {
    const program = bbProgram([weekWithSessions(1, 4), weekWithSessions(2, 4), weekWithSessions(3, 3)], {
      weeks: 3,
      daysPerWeek: 3,
    });

    const synced = syncProgramMetaWithBody(program);

    expect(synced.meta.daysPerWeek).toBe(4);
  });

  it('при равенстве частот берёт первое встретившееся значение (3,4 → 3)', () => {
    const program = bbProgram([weekWithSessions(1, 3), weekWithSessions(2, 4)], {
      weeks: 2,
      daysPerWeek: 4,
    });

    const synced = syncProgramMetaWithBody(program);

    expect(synced.meta.daysPerWeek).toBe(3);
  });
});

describe('weeksWithContentBeyond', () => {
  it('считает недели после границы, где есть названные упражнения', () => {
    const program = createBlank('bb');
    const first = program.bb!.weeks[0];
    first.sessions[0].blocks = [
      {
        id: 'b1',
        type: 'compound',
        exerciseName: 'Жим',
        muscle: 'chest',
        role: 'primary',
        sets: [{ reps: 8, rir: 2 }],
      },
    ];
    program.bb!.weeks = [
      first,
      {
        ...weekWithSessions(2, 1),
        sessions: [
          {
            id: 's2',
            name: 'День 1',
            focus: '',
            blocks: [
              {
                id: 'b2',
                type: 'compound',
                exerciseName: 'Присед',
                muscle: 'legs',
                role: 'primary',
                sets: [{ reps: 5, rir: 2 }],
              },
            ],
          },
        ],
      },
      weekWithSessions(3, 1),
    ];

    expect(weeksWithContentBeyond(program, 1)).toBe(1);
    expect(weeksWithContentBeyond(program, 0)).toBe(2);
    expect(weeksWithContentBeyond(program, 2)).toBe(0);
  });
});

describe('resizeProgramWeeks', () => {
  it('добавляет недели копией первой с прогрессией +2.5% и обновляет meta.weeks', () => {
    const program = createBlank('bb');
    program.bb!.weeks[0].sessions[0].blocks = [
      {
        id: 'b1',
        type: 'compound',
        exerciseName: 'Жим',
        muscle: 'chest',
        role: 'primary',
        sets: [{ reps: 8, rir: 2, weight: 100 }],
      },
    ];

    const resized = resizeProgramWeeks(program, 3);

    expect(resized.bb!.weeks).toHaveLength(3);
    expect(resized.meta.weeks).toBe(3);
    // Новая неделя — копия первой с новыми id и прогрессией веса
    const added = resized.bb!.weeks[2];
    expect(added.week).toBe(3);
    expect(added.sessions[0].id).not.toBe(program.bb!.weeks[0].sessions[0].id);
    expect(added.sessions[0].blocks[0].id).not.toBe('b1');
    expect(added.sessions[0].blocks[0].sets[0].weight).toBe(105); // 100 × (1 + 2×0.025)
  });

  it('обрезает недели с конца и синхронизирует meta.weeks', () => {
    const program = createBlank('bb');
    program.bb!.weeks = [
      weekWithSessions(1, 3),
      weekWithSessions(2, 3),
      weekWithSessions(3, 3),
      weekWithSessions(4, 3),
    ];
    program.meta.weeks = 4;

    const resized = resizeProgramWeeks(program, 2);

    expect(resized.bb!.weeks).toHaveLength(2);
    expect(resized.meta.weeks).toBe(2);
  });

  it('свой ПЛ-цикл: недели добавляются копией дней первой недели', () => {
    const program = createBlank('pl');
    expect(program.pl!.customWeeks).toHaveLength(1);

    const resized = resizeProgramWeeks(program, 4);

    expect(resized.pl!.customWeeks).toHaveLength(4);
    expect(resized.meta.weeks).toBe(4);
    expect(resized.pl!.customWeeks![3].days).toHaveLength(program.pl!.customWeeks![0].days.length);
    // Копия дней не делит объекты с оригиналом
    expect(resized.pl!.customWeeks![3].days[0]).not.toBe(program.pl!.customWeeks![0].days[0]);
  });

  it('PL-ссылка на LMS-цикл не меняется: длину задаёт цикл', () => {
    const program = createBlank('pl');
    program.pl!.sourceCycleId = 'cycle-01';

    const resized = resizeProgramWeeks(program, 9);

    expect(resized).toBe(program);
    expect(resized.meta.weeks).toBe(program.meta.weeks);
  });

  it('клэмпит цель в 1…52', () => {
    const program = createBlank('bb');
    expect(resizeProgramWeeks(program, 0).meta.weeks).toBe(1);
    expect(resizeProgramWeeks(program, 999).meta.weeks).toBe(52);
  });

  it('hybrid: resize обновляет weeksOverride (8→10→8) и не даёт HYBRID_WEEKS_MISMATCH', () => {
    const program = createBlank('hybrid');
    expect(program.hybrid!.weeksOverride).toBe(8);

    const ten = resizeProgramWeeks(program, 10);
    expect(ten.hybrid!.bbWeeks).toHaveLength(10);
    expect(ten.hybrid!.weeksOverride).toBe(10);
    expect(ten.meta.weeks).toBe(10);
    expect(validateProgram(ten).filter((issue) => issue.code === 'HYBRID_WEEKS_MISMATCH')).toEqual([]);

    const eight = resizeProgramWeeks(ten, 8);
    expect(eight.hybrid!.bbWeeks).toHaveLength(8);
    expect(eight.hybrid!.weeksOverride).toBe(8);
    expect(eight.meta.weeks).toBe(8);
    expect(validateProgram(eight).filter((issue) => issue.code === 'HYBRID_WEEKS_MISMATCH')).toEqual([]);
  });

  it('hybrid: запись bbWeeks не через resize (макроцикл/панель) чинится syncProgramMetaWithBody', () => {
    // createBlank('hybrid') стартует с пустым bbWeeks и weeksOverride=8 — сначала
    // материализуем 8 недель, как это делает редактор.
    const base = resizeProgramWeeks(createBlank('hybrid'), 8);
    expect(base.hybrid!.bbWeeks).toHaveLength(8);

    // Так пишут макроцикл, HybridPlanPanel и «ББ-часть создана»: bbWeeks заменён,
    // weeksOverride остался старым.
    const written: UserProgram = {
      ...base,
      hybrid: { ...base.hybrid!, bbWeeks: [...base.hybrid!.bbWeeks, weekWithSessions(9, 3)] },
    };
    expect(validateProgram(written).some((i) => i.code === 'HYBRID_WEEKS_MISMATCH')).toBe(true);

    const synced = syncProgramMetaWithBody(written);
    expect(synced.hybrid!.weeksOverride).toBe(9);
    expect(synced.meta.weeks).toBe(9);
    expect(validateProgram(synced).filter((i) => i.code === 'HYBRID_WEEKS_MISMATCH')).toEqual([]);
  });
});
