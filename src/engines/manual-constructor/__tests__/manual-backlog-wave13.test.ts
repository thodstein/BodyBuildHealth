/**
 * manual-backlog-wave13.test.ts — бэклог волны 13:
 *  - специализация: shoulders-блоки с упражнением на заднюю дельту считаются delt_rear;
 *  - applySpecializationToProgram не трогает deload/peaking/taperApplied недели;
 *  - applyAutoregToManualProgram идемпотентен по сигнатуре вывода (bb и hybrid).
 */
import { describe, expect, it } from 'vitest';
import { createBlank, loadUserPrograms, normalizeUserProgram, saveUserProgram } from '../../user-program/program-store';
import type { UserBlock, UserSession, UserWeek } from '../../user-program/user-program.types';
import { applySpecializationToProgram } from '../manual-periodization-pro.engine';
import { analyzeManualVolume, shoulderHeadForBlock } from '../manual-volume.engine';
import { applyAutoregToManualProgram, insertDeloadWeek } from '../manual-autoreg.engine';
import { getVolumeLandmarks } from '../../volume-landmarks.engine';
import type { AutoRegOutput } from '../../pro/autoregulation-pro.engine';

function mkBlock(
  id: string,
  name: string,
  muscle: string,
  sets: UserBlock['sets'],
  extra: Partial<UserBlock> = {},
): UserBlock {
  return {
    id,
    type: 'compound',
    exerciseName: name,
    muscle,
    role: 'primary',
    sets,
    ...extra,
  };
}

function mkSets(n: number, weight = 100): UserBlock['sets'] {
  return Array.from({ length: n }, () => ({ reps: 8, rir: 2, weight }));
}

function mkSession(id: string, blocks: UserBlock[]): UserSession {
  return { id, name: 'День ' + id, focus: '', blocks };
}

function mkWeek(n: number, sessions: UserSession[], extra: Partial<UserWeek> = {}): UserWeek {
  return { week: n, phase: 'accumulation', deload: false, sessions, ...extra };
}

describe('shoulderHeadForBlock — эвристика головки дельты', () => {
  it('распознаёт заднюю/переднюю/среднюю головку и возвращает null для неясного имени', () => {
    expect(shoulderHeadForBlock('Махи в наклоне на заднюю дельту')).toBe('delt_rear');
    expect(shoulderHeadForBlock('Тяга к лицу (face pull)')).toBe('delt_rear');
    expect(shoulderHeadForBlock('Жим гантелей сидя')).toBe('delt_front');
    expect(shoulderHeadForBlock('Махи гантелями в стороны')).toBe('delt_mid');
    expect(shoulderHeadForBlock('Неизвестное упражнение')).toBeNull();
    expect(shoulderHeadForBlock(undefined)).toBeNull();
  });

  it('реальные имена каталога: front raise / «перед собой» → delt_front, не delt_mid', () => {
    expect(shoulderHeadForBlock('Махи гантелями перед собой')).toBe('delt_front');
    expect(shoulderHeadForBlock('Махи перед собой на блоке')).toBe('delt_front');
    expect(shoulderHeadForBlock('Подъём блина перед собой')).toBe('delt_front');
    expect(shoulderHeadForBlock('Подъём гантелей перед собой (передняя дельта)')).toBe('delt_front');
    expect(shoulderHeadForBlock('Front Raise')).toBe('delt_front');
  });

  it('реальные имена каталога: face pull / задняя дельта → delt_rear, в т.ч. без англ. суффикса', () => {
    expect(shoulderHeadForBlock('Тяга к лицу с верёвкой')).toBe('delt_rear');
    expect(shoulderHeadForBlock('Тяга к лицу')).toBe('delt_rear');
    expect(shoulderHeadForBlock('Тяга к лицу (face pull)')).toBe('delt_rear');
    expect(shoulderHeadForBlock('Тяга к лицу (задняя дельта)')).toBe('delt_rear');
    expect(shoulderHeadForBlock('Отведение на заднюю дельту в кроссовере')).toBe('delt_rear');
    expect(shoulderHeadForBlock('Махи в наклоне на заднюю дельту')).toBe('delt_rear');
    expect(shoulderHeadForBlock('Обратные сведения в тренажёре')).toBe('delt_rear');
  });

  it('реальные имена каталога: махи/отведения → delt_mid, жимы → delt_front, неясное → null', () => {
    expect(shoulderHeadForBlock('Махи гантелями в стороны')).toBe('delt_mid');
    expect(shoulderHeadForBlock('Отведение в кроссовере (снизу)')).toBe('delt_mid');
    expect(shoulderHeadForBlock('Махи в стороны с задержкой (средняя дельта)')).toBe('delt_mid');
    expect(shoulderHeadForBlock('Армейский жим стоя')).toBe('delt_front');
    expect(shoulderHeadForBlock('Жим гантелей сидя')).toBe('delt_front');
    expect(shoulderHeadForBlock('Шесть направлений (six ways)')).toBeNull();
    expect(shoulderHeadForBlock('Тяга штанги к подбородку')).toBeNull();
  });
});

describe('analyzeManualVolume — shoulders-изоляция и составные по головкам дельт', () => {
  it('изоляция на заднюю/среднюю дельту попадает в delt_rear/delt_mid, жим — в delt_front', () => {
    const program = createBlank('bb');
    program.meta.weeks = 1;
    program.bb!.weeks = [
      mkWeek(1, [
        mkSession('s1', [
          mkBlock('rearIso', 'Махи в наклоне на заднюю дельту', 'shoulders', mkSets(4, 10), {
            type: 'isolation',
            role: 'accessory',
          }),
          mkBlock('midIso', 'Махи гантелями в стороны', 'shoulders', mkSets(3, 12), {
            type: 'isolation',
            role: 'accessory',
          }),
          mkBlock('press', 'Армейский жим стоя', 'shoulders', mkSets(4, 40)),
        ]),
      ]),
    ];

    const analysis = analyzeManualVolume(program, 'intermediate');
    const totals = analysis.weeks[0].totals;

    expect(totals.delt_rear).toEqual({ direct: 4, effective: 4 });
    expect(totals.delt_mid).toEqual({ direct: 3, effective: 3 });
    expect(totals.delt_front).toEqual({ direct: 4, effective: 4 });
    // shoulders-изоляция не агрегируется в общий shoulders отдельно от головок.
    expect(totals.shoulders).toBeUndefined();
  });
});

describe('applySpecializationToProgram — shoulders-блоки с задней дельтой', () => {
  function specProgram(): ReturnType<typeof createBlank> {
    const program = createBlank('bb');
    program.meta.weeks = 1;
    program.bb!.weeks = [
      mkWeek(1, [
        mkSession('s1', [
          mkBlock('ch1', 'Жим штанги лёжа', 'chest', mkSets(3, 80)),
          mkBlock('ch2', 'Жим гантелей лёжа', 'chest', mkSets(3, 30)),
          mkBlock('ch3', 'Сведение кроссовера', 'chest', mkSets(3, 20)),
          mkBlock('rear1', 'Махи в наклоне на заднюю дельту', 'shoulders', mkSets(4, 10), {
            type: 'isolation',
            role: 'accessory',
          }),
          mkBlock('rear2', 'Тяга к лицу (face pull)', 'shoulders', mkSets(4, 25), {
            type: 'isolation',
            role: 'accessory',
          }),
          mkBlock('press', 'Жим гантелей сидя', 'shoulders', mkSets(4, 30)),
          mkBlock('mid', 'Махи гантелями в стороны', 'shoulders', mkSets(3, 12), {
            type: 'isolation',
            role: 'accessory',
          }),
        ]),
      ]),
    ];
    return program;
  }

  it('донор delt_rear режет заднюю дельту до MEV, не трогая жимовой shoulders-блок', () => {
    const program = specProgram();
    const out = applySpecializationToProgram(
      program,
      { targets: ['chest'], donorMuscles: ['delt_rear'], floorMult: 1 },
      1,
      1,
      'intermediate',
    );
    const blocks = out.bb!.weeks[0].sessions[0].blocks;
    const rear = blocks.filter((b) => b.id === 'rear1' || b.id === 'rear2');
    const rearTotal = rear.reduce((n, b) => n + b.sets.length, 0);
    const rearMev = getVolumeLandmarks('intermediate', 'delt_rear')!.mev;
    expect(rearTotal).toBe(Math.round(rearMev));
    expect(rear.every((b) => String(b.comment || '').includes('🔻 Спец-донор'))).toBe(true);

    // Жимовой shoulders-блок (delt_front) и махи в стороны (delt_mid) не задняя дельта — не тронуты.
    const press = blocks.find((b) => b.id === 'press')!;
    expect(press.sets).toHaveLength(4);
    expect(press.sets.every((s) => s.weight === 30)).toBe(true);
    expect(press.comment).toBeUndefined();
    const mid = blocks.find((b) => b.id === 'mid')!;
    expect(mid.sets).toHaveLength(3);
    expect(mid.comment).toBeUndefined();

    // Цель chest добирается до MAV (кап 5 на упражнение).
    const chest = blocks.filter((b) => b.muscle === 'chest');
    const chestMav = getVolumeLandmarks('intermediate', 'chest')!.mav;
    expect(chest.reduce((n, b) => n + b.sets.length, 0)).toBe(Math.round(chestMav));
    expect(chest.every((b) => b.sets.length <= 5)).toBe(true);
  });

  it('цель delt_rear добирает объём в shoulders-блоках до MAV, не трогая жимовой блок', () => {
    const program = createBlank('bb');
    program.meta.weeks = 1;
    program.bb!.weeks = [
      mkWeek(1, [
        mkSession('s1', [
          mkBlock('rear1', 'Махи в наклоне на заднюю дельту', 'shoulders', mkSets(2, 10), {
            type: 'isolation',
            role: 'accessory',
          }),
          mkBlock('rear2', 'Тяга к лицу (face pull)', 'shoulders', mkSets(2, 25), {
            type: 'isolation',
            role: 'accessory',
          }),
          mkBlock('press', 'Жим гантелей сидя', 'shoulders', mkSets(4, 30)),
          mkBlock('mid', 'Махи гантелями в стороны', 'shoulders', mkSets(3, 12), {
            type: 'isolation',
            role: 'accessory',
          }),
        ]),
      ]),
    ];
    const out = applySpecializationToProgram(
      program,
      { targets: ['delt_rear'], donorMuscles: [] },
      1,
      1,
      'intermediate',
    );
    const blocks = out.bb!.weeks[0].sessions[0].blocks;
    const rear = blocks.filter((b) => b.id === 'rear1' || b.id === 'rear2');
    const rearMav = getVolumeLandmarks('intermediate', 'delt_rear')!.mav;
    expect(rear.reduce((n, b) => n + b.sets.length, 0)).toBe(Math.round(rearMav));
    expect(rear.every((b) => b.sets.length <= 5)).toBe(true);
    expect(rear.every((b) => String(b.comment || '').includes('🔥 Спец-объём'))).toBe(true);

    const press = blocks.find((b) => b.id === 'press')!;
    expect(press.sets).toHaveLength(4);
    expect(press.sets.every((s) => s.weight === 30)).toBe(true);
    expect(press.comment).toBeUndefined();
    const mid = blocks.find((b) => b.id === 'mid')!;
    expect(mid.sets).toHaveLength(3);
    expect(mid.comment).toBeUndefined();
  });

  it('не трогает deload/peaking/taperApplied недели', () => {
    const program = createBlank('bb');
    program.meta.weeks = 4;
    const normalWeek = mkWeek(1, [
      mkSession('s1', [
        mkBlock('ch1', 'Жим штанги лёжа', 'chest', mkSets(3, 80)),
        mkBlock('rear1', 'Махи в наклоне на заднюю дельту', 'shoulders', mkSets(6, 10), {
          type: 'isolation',
          role: 'accessory',
        }),
      ]),
    ]);
    const deloadWeek = mkWeek(
      2,
      [
        mkSession('s2', [
          mkBlock('ch2', 'Жим штанги лёжа', 'chest', mkSets(3, 80)),
          mkBlock('rear2', 'Тяга к лицу (face pull)', 'shoulders', mkSets(4, 25)),
        ]),
      ],
      { phase: 'deload', deload: true, deloadApplied: true },
    );
    const peakWeek = mkWeek(
      3,
      [
        mkSession('s3', [
          mkBlock('ch3', 'Жим штанги лёжа', 'chest', mkSets(3, 80)),
          mkBlock('rear3', 'Махи в наклоне на заднюю дельту', 'shoulders', mkSets(4, 10)),
        ]),
      ],
      { phase: 'peaking' },
    );
    const taperWeek = mkWeek(
      4,
      [
        mkSession('s4', [
          mkBlock('ch4', 'Жим штанги лёжа', 'chest', mkSets(3, 80)),
          mkBlock('rear4', 'Тяга к лицу (face pull)', 'shoulders', mkSets(4, 25)),
        ]),
      ],
      { taperApplied: true },
    );
    program.bb!.weeks = [normalWeek, deloadWeek, peakWeek, taperWeek];

    const out = applySpecializationToProgram(
      program,
      { targets: ['chest'], donorMuscles: ['delt_rear'], floorMult: 1 },
      1,
      4,
      'intermediate',
    );
    // Обычная неделя изменилась (цель выросла, донор урезан).
    const outNormal = out.bb!.weeks[0];
    expect(outNormal.sessions[0].blocks[0].sets.length).toBeGreaterThan(3);
    expect(outNormal.sessions[0].blocks[1].sets.length).toBeLessThan(6);
    expect(outNormal.sessions[0].blocks[1].sets.length).toBe(4);
    // Deload/peaking/taperApplied недели остались нетронутыми.
    expect(out.bb!.weeks[1]).toEqual(deloadWeek);
    expect(out.bb!.weeks[2]).toEqual(peakWeek);
    expect(out.bb!.weeks[3]).toEqual(taperWeek);
  });
});

describe('applySpecializationToProgram — raw delt_* блоки и агрегатная цель shoulders', () => {
  it('цель delt_mid добирает raw delt_mid блоки до MAV, не трогая raw delt_front', () => {
    const program = createBlank('bb');
    program.meta.weeks = 1;
    program.bb!.weeks = [
      mkWeek(1, [
        mkSession('s1', [
          mkBlock('rawMid1', 'Махи гантелями в стороны', 'delt_mid', mkSets(2, 12), {
            type: 'isolation',
            role: 'accessory',
          }),
          mkBlock('rawMid2', 'Отведение в кроссовере (снизу)', 'delt_mid', mkSets(2, 12), {
            type: 'isolation',
            role: 'accessory',
          }),
          mkBlock('rawFront', 'Махи гантелями перед собой', 'delt_front', mkSets(4, 10), {
            type: 'isolation',
            role: 'accessory',
          }),
        ]),
      ]),
    ];

    const out = applySpecializationToProgram(
      program,
      { targets: ['delt_mid'], donorMuscles: [] },
      1,
      1,
      'intermediate',
    );
    const blocks = out.bb!.weeks[0].sessions[0].blocks;
    const midBlocks = blocks.filter((b) => b.muscle === 'delt_mid');
    const midMav = Math.round(getVolumeLandmarks('intermediate', 'delt_mid')!.mav);
    expect(midBlocks.reduce((n, b) => n + b.sets.length, 0)).toBe(midMav);
    expect(midBlocks.every((b) => b.sets.length <= 5)).toBe(true);
    expect(midBlocks.every((b) => String(b.comment || '').includes('🔥 Спец-объём'))).toBe(true);

    const rawFront = blocks.find((b) => b.id === 'rawFront')!;
    expect(rawFront.sets).toHaveLength(4);
    expect(rawFront.comment).toBeUndefined();
  });

  it('донор delt_front режет raw delt_front до MEV, не трогая raw delt_mid', () => {
    const program = createBlank('bb');
    program.meta.weeks = 1;
    const frontFloor = Math.max(1, Math.round(getVolumeLandmarks('intermediate', 'delt_front')!.mev));
    program.bb!.weeks = [
      mkWeek(1, [
        mkSession('s1', [
          mkBlock('rawFront', 'Махи гантелями перед собой', 'delt_front', mkSets(frontFloor + 3, 10), {
            type: 'isolation',
            role: 'accessory',
          }),
          mkBlock('rawMid', 'Махи гантелями в стороны', 'delt_mid', mkSets(4, 12), {
            type: 'isolation',
            role: 'accessory',
          }),
        ]),
      ]),
    ];

    const out = applySpecializationToProgram(
      program,
      { targets: ['chest'], donorMuscles: ['delt_front'], floorMult: 1 },
      1,
      1,
      'intermediate',
    );
    const blocks = out.bb!.weeks[0].sessions[0].blocks;
    const rawFront = blocks.find((b) => b.id === 'rawFront')!;
    expect(rawFront.sets).toHaveLength(frontFloor);
    expect(String(rawFront.comment || '')).toContain('🔻 Спец-донор');
    expect(rawFront.sets.every((s) => s.weight === 10)).toBe(true);

    const rawMid = blocks.find((b) => b.id === 'rawMid')!;
    expect(rawMid.sets).toHaveLength(4);
    expect(rawMid.comment).toBeUndefined();
  });

  it('цель shoulders по-прежнему матчит raw shoulders-блоки, включая блок с распознанной головкой', () => {
    const program = createBlank('bb');
    program.meta.weeks = 1;
    program.bb!.weeks = [
      mkWeek(1, [
        mkSession('s1', [
          mkBlock('shRaw1', 'Неизвестное упражнение', 'shoulders', mkSets(2, 10), {
            type: 'isolation',
            role: 'accessory',
          }),
          mkBlock('shRaw2', 'Тяга штанги к подбородку', 'shoulders', mkSets(3, 20)),
          mkBlock('shMid', 'Махи гантелями в стороны', 'shoulders', mkSets(2, 12), {
            type: 'isolation',
            role: 'accessory',
          }),
        ]),
      ]),
    ];

    const out = applySpecializationToProgram(
      program,
      { targets: ['shoulders'], donorMuscles: [] },
      1,
      1,
      'intermediate',
    );
    const blocks = out.bb!.weeks[0].sessions[0].blocks;
    const shouldersBlocks = blocks.filter((b) => b.muscle === 'shoulders');
    const shouldersMav = Math.round(getVolumeLandmarks('intermediate', 'shoulders')!.mav);
    // Агрегатная цель 'shoulders' матчит raw muscle === 'shoulders' у всех трёх блоков
    // (включая распознанную среднюю дельту — её сырой muscle всё ещё 'shoulders').
    expect(shouldersBlocks.reduce((n, b) => n + b.sets.length, 0)).toBe(shouldersMav);
    expect(shouldersBlocks.every((b) => b.sets.length <= 5)).toBe(true);
    expect(shouldersBlocks.every((b) => String(b.comment || '').includes('🔥 Спец-объём'))).toBe(true);
  });
});

describe('applyAutoregToManualProgram — идемпотентность по сигнатуре вывода', () => {
  const autoreg: AutoRegOutput = {
    topSetPctMultiplier: 0.95,
    volumeMultiplier: 0.8,
    rirShift: 1,
    deload: false,
    decisions: ['fatigue'],
  };
  const sig1 = JSON.stringify([0.95, 0.8, 1, false]);

  function bbProgram(): ReturnType<typeof createBlank> {
    const program = createBlank('bb');
    program.meta.weeks = 1;
    program.bb!.weeks = [
      mkWeek(1, [
        mkSession('s1', [
          mkBlock('b1', 'Жим штанги лёжа', 'chest', [
            { reps: 8, rir: 2, weight: 100 },
            { reps: 8, rir: 2, weight: 100 },
            { reps: 8, rir: 2, weight: 100 },
            { reps: 8, rir: 2, weight: 100 },
            { reps: 8, rir: 2, weight: 100 },
          ]),
        ]),
      ]),
    ];
    return program;
  }

  it('повторный вызов с тем же выводом — no-op, другой вывод применяется снова', () => {
    const program = bbProgram();
    const once = applyAutoregToManualProgram(program, 1, 1, autoreg);
    const week1 = once.bb!.weeks[0];
    const block1 = week1.sessions[0].blocks[0];
    expect(block1.sets).toHaveLength(4); // round(5 * 0.8)
    expect(block1.sets.map((s) => s.weight)).toEqual([95, 95, 95, 95]);
    expect(block1.sets.map((s) => s.rir)).toEqual([3, 3, 3, 3]);
    expect(week1.autoregApplied).toBe(sig1);
    expect(String(block1.comment || '').match(/🧠/g)).toHaveLength(1);

    const twice = applyAutoregToManualProgram(once, 1, 1, autoreg);
    // Тот же вывод: ни вес, ни подходы, ни RIR, ни комментарий/маркер не меняются.
    expect(twice.bb!.weeks).toEqual(once.bb!.weeks);
    const block2 = twice.bb!.weeks[0].sessions[0].blocks[0];
    expect(block2.sets).toHaveLength(4);
    expect(block2.sets.map((s) => s.weight)).toEqual([95, 95, 95, 95]);
    expect(block2.sets.map((s) => s.rir)).toEqual([3, 3, 3, 3]);
    expect(String(block2.comment || '').match(/🧠/g)).toHaveLength(1);
    expect(twice.bb!.weeks[0].autoregApplied).toBe(sig1);

    // Другой вывод (иная сигнатура) применяется к неделе снова.
    const autoreg2: AutoRegOutput = {
      topSetPctMultiplier: 0.9,
      volumeMultiplier: 1,
      rirShift: 0,
      deload: false,
      decisions: [],
    };
    const sig2 = JSON.stringify([0.9, 1, 0, false]);
    const third = applyAutoregToManualProgram(twice, 1, 1, autoreg2);
    const block3 = third.bb!.weeks[0].sessions[0].blocks[0];
    expect(block3.sets).toHaveLength(4);
    expect(block3.sets.map((s) => s.weight)).toEqual([85.5, 85.5, 85.5, 85.5]);
    expect(third.bb!.weeks[0].autoregApplied).toBe(sig2);
    expect(third.bb!.weeks[0].autoregApplied).not.toBe(sig1);

    // И этот вывод тоже идемпотентен.
    const fourth = applyAutoregToManualProgram(third, 1, 1, autoreg2);
    expect(fourth.bb!.weeks).toEqual(third.bb!.weeks);
  });

  it('hybrid bbWeeks (форма 2) также получает маркер и идемпотентен', () => {
    const hybrid = createBlank('hybrid');
    hybrid.meta.weeks = 1;
    hybrid.hybrid!.bbWeeks = [
      mkWeek(1, [
        mkSession('h1', [
          mkBlock('hb1', 'Присед со штангой', 'quads', [
            { reps: 8, rir: 2, weight: 100 },
            { reps: 8, rir: 2, weight: 100 },
            { reps: 8, rir: 2, weight: 100 },
            { reps: 8, rir: 2, weight: 100 },
            { reps: 8, rir: 2, weight: 100 },
          ]),
        ]),
      ]),
    ];
    const once = applyAutoregToManualProgram(hybrid, 1, 1, autoreg);
    const weeksOnce = once.hybrid!.bbWeeks as UserWeek[];
    expect(weeksOnce[0].autoregApplied).toBe(sig1);
    expect(weeksOnce[0].sessions[0].blocks[0].sets).toHaveLength(4);
    const twice = applyAutoregToManualProgram(once, 1, 1, autoreg);
    expect(twice.hybrid!.bbWeeks).toEqual(once.hybrid!.bbWeeks);
  });

  it('делод-вывод ставит маркер неделе и не дублирует заметку при повторе', () => {
    const program = bbProgram();
    const deloadAutoreg: AutoRegOutput = {
      topSetPctMultiplier: 0.9,
      volumeMultiplier: 0.7,
      rirShift: 1,
      deload: true,
      decisions: ['ACWR dangerous'],
    };
    const once = applyAutoregToManualProgram(program, 1, 1, deloadAutoreg);
    const week = once.bb!.weeks[0];
    expect(week).toMatchObject({ phase: 'deload', deload: true, deloadApplied: true });
    expect(week.autoregApplied).toBe(JSON.stringify([0.9, 0.7, 1, true]));
    const twice = applyAutoregToManualProgram(once, 1, 1, deloadAutoreg);
    expect(twice.bb!.weeks[0].note).toBe(week.note);
    expect(twice.bb!.weeks).toEqual(once.bb!.weeks);
  });

  it('normalizeUserProgram и save/load program-store сохраняют autoregApplied у недели', () => {
    localStorage.clear();
    const program = bbProgram();
    program.meta.id = 'autoreg_marker_persist';
    const once = applyAutoregToManualProgram(program, 1, 1, autoreg);

    const normalized = normalizeUserProgram(JSON.parse(JSON.stringify(once)));
    expect(normalized).not.toBeNull();
    expect(normalized!.bb!.weeks[0].autoregApplied).toBe(sig1);

    const saved = saveUserProgram(once);
    expect(saved.find((p) => p.meta.id === 'autoreg_marker_persist')?.bb?.weeks[0].autoregApplied).toBe(sig1);
    const loaded = loadUserPrograms().find((p) => p.meta.id === 'autoreg_marker_persist');
    expect(loaded?.bb?.weeks[0].autoregApplied).toBe(sig1);
    localStorage.clear();
  });

  it('insertDeloadWeek не наследует маркер авторегуляции; повторный apply пропускает отмеченные недели', () => {
    const program = createBlank('bb');
    program.meta.weeks = 3;
    program.bb!.weeks = [1, 2, 3].map((n) =>
      mkWeek(n, [mkSession('s' + n, [mkBlock('b' + n, 'Жим штанги лёжа', 'chest', mkSets(5, 100))])]),
    );

    // Авторегуляция применена к неделям 1–2; неделя 3 (не в диапазоне) остаётся необработанной.
    const applied = applyAutoregToManualProgram(program, 1, 2, autoreg);
    expect(applied.bb!.weeks[0].autoregApplied).toBe(sig1);
    expect(applied.bb!.weeks[1].autoregApplied).toBe(sig1);
    expect(applied.bb!.weeks[2].autoregApplied).toBeUndefined();

    // Вставка делода после недели 2: неделя 3 — новая deload, исходная 3-я сдвигается в 4-ю.
    const withDeload = insertDeloadWeek(applied, 2);
    const weeks = withDeload.bb!.weeks;
    expect(weeks.map((w) => w.week)).toEqual([1, 2, 3, 4]);
    expect(weeks[0].autoregApplied).toBe(sig1);
    expect(weeks[1].autoregApplied).toBe(sig1);
    expect(weeks[2]).toMatchObject({ week: 3, phase: 'deload', deload: true, deloadApplied: true });
    expect('autoregApplied' in weeks[2]).toBe(false);
    expect(weeks[2].sessions[0].blocks[0].sets).toHaveLength(2); // 4 сета после autoreg × 0.5
    expect('autoregApplied' in weeks[3]).toBe(false);
    expect(weeks[3].sessions[0].blocks[0].sets).toHaveLength(5);
    expect(weeks[3].sessions[0].blocks[0].sets[0].weight).toBe(100);

    // Повторный apply тем же выводом: недели 1–2 с маркером не меняются, deload пропущен,
    // сдвинутая необработанная неделя 4 получает вывод.
    const repeated = applyAutoregToManualProgram(withDeload, 1, 4, autoreg);
    const after = repeated.bb!.weeks;
    expect(after[0]).toEqual(weeks[0]);
    expect(after[1]).toEqual(weeks[1]);
    expect(after[2]).toEqual(weeks[2]);
    expect(after[3].autoregApplied).toBe(sig1);
    const shiftedBlock = after[3].sessions[0].blocks[0];
    expect(shiftedBlock.sets).toHaveLength(4); // round(5 × 0.8)
    expect(shiftedBlock.sets.map((s) => s.weight)).toEqual([95, 95, 95, 95]);
    expect(shiftedBlock.sets.map((s) => s.rir)).toEqual([3, 3, 3, 3]);
    expect(String(shiftedBlock.comment || '')).toContain('🧠');
  });
});
