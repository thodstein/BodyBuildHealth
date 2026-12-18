/**
 * manual-bugfix-wave11.test.ts — регрессы аудита волны 11:
 *  - insertDeloadWeek: новые id, пустой блок не превращается в {} подход, лимит 52;
 *  - applyDiaryFeedbackToProgram: bodyweight/пустые наборы/%1RM не портятся;
 *  - applySpecializationToProgram: недельный tradeoff (донор → MEV, цель → MAV);
 *  - applyPhaseModulation: делод получает deloadApplied и протокол один раз.
 */
import { describe, expect, it } from 'vitest';
import { createBlank } from '../../user-program/program-store';
import type { UserBlock, UserSession, UserWeek } from '../../user-program/user-program.types';
import { insertDeloadWeek, applyDiaryFeedbackToProgram, applyAutoregToManualProgram } from '../manual-autoreg.engine';
import {
  applySpecializationToProgram,
  applyDUPToProgram,
  suggestDonorsForTargets,
} from '../manual-periodization-pro.engine';
import { applyPhaseModulation } from '../manual-phase.engine';
import type { DiaryAutoregResult } from '../../pro/diary-autoreg.engine';
import type { AutoRegOutput } from '../../pro/autoregulation-pro.engine';
import { getVolumeLandmarks } from '../../volume-landmarks.engine';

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

function mkSession(id: string, blocks: UserBlock[]): UserSession {
  return { id, name: 'День ' + id, focus: '', blocks };
}

function mkWeek(n: number, sessions: UserSession[], extra: Partial<UserWeek> = {}): UserWeek {
  return { week: n, phase: 'accumulation', deload: false, sessions, ...extra };
}

describe('insertDeloadWeek: новые id, пустые сеты, лимит недель', () => {
  it('клонирует сессию с новыми id, переназначает superset и не создаёт {} в пустом блоке', () => {
    const program = createBlank('bb');
    program.meta.weeks = 1;
    program.bb!.weeks = [
      mkWeek(
        1,
        [
          mkSession('src-s', [
            mkBlock(
              'src-a',
              'Жим',
              'chest',
              [
                { reps: 8, rir: 2, weight: 100 },
                { reps: 8, rir: 2, weight: 100 },
                { reps: 8, rir: 2, weight: 100 },
                { reps: 8, rir: 2, weight: 100 },
              ],
              { supersetWith: 'src-b', supersetKind: 'superset' },
            ),
            mkBlock('src-b', 'Тяга', 'back', [{ reps: 10, rir: 2, weight: 50 }], {
              supersetWith: 'src-a',
              supersetKind: 'superset',
            }),
            mkBlock('src-empty', 'Планка', 'core', []),
          ]),
        ],
        { taperApplied: true } as Partial<UserWeek>,
      ),
    ];
    const out = insertDeloadWeek(program, 1);
    const deload = out.bb!.weeks[1];
    expect(deload.phase).toBe('deload');
    expect(deload.deloadApplied).toBe(true);
    // Deload-неделя не наследует taperApplied исходной недели.
    expect((deload as unknown as { taperApplied?: boolean }).taperApplied).toBeUndefined();
    const session = deload.sessions[0];
    expect(session.id).not.toBe('src-s');
    const [a, b, empty] = session.blocks;
    expect(a.id).not.toBe('src-a');
    expect(b.id).not.toBe('src-b');
    expect(a.supersetWith).toBe(b.id);
    expect(b.supersetWith).toBe(a.id);
    expect(empty.sets).toEqual([]);
    // Все id уникальны между исходной и deload-неделей.
    const ids = new Set<string>();
    for (const w of out.bb!.weeks) {
      for (const s of w.sessions) {
        expect(ids.has(s.id)).toBe(false);
        ids.add(s.id);
        for (const bl of s.blocks) {
          expect(ids.has(bl.id)).toBe(false);
          ids.add(bl.id);
        }
      }
    }
  });

  it('не вставляет 53-ю неделю (BAD_WEEKS)', () => {
    const program = createBlank('bb');
    program.meta.weeks = 52;
    program.bb!.weeks = Array.from({ length: 52 }, (_, i) => mkWeek(i + 1, []));
    const out = insertDeloadWeek(program, 1);
    expect(out).toBe(program);
    expect(out.bb!.weeks).toHaveLength(52);
  });
});

describe('applyDiaryFeedbackToProgram: bodyweight/%1RM/пустые наборы', () => {
  it('не назначает вес bodyweight-сетам, не обнуляет блок и масштабирует %1RM', () => {
    const program = createBlank('bb');
    program.meta.weeks = 1;
    program.bb!.weeks = [
      mkWeek(1, [
        mkSession('s1', [
          mkBlock('bw', 'Подтягивания', 'back', [
            { reps: 10, rir: 2, weight: 0 },
            { reps: 10, rir: 2, weight: 0 },
          ]),
          mkBlock(
            'pct',
            'Присед',
            'legs',
            [
              { reps: 5, rir: 2, weight: 100, pctOf1RM: 0.8, weightMode: 'pct' },
              { reps: 5, rir: 2, weight: 100, pctOf1RM: 0.8, weightMode: 'pct' },
            ],
            { type: 'compound', role: 'primary' },
          ),
        ]),
      ]),
    ];
    const feedback: DiaryAutoregResult = {
      perExercise: new Map([
        [
          'Подтягивания',
          {
            adjustedWeight: 25,
            adjustedSets: 0,
            adjustedRir: 1,
            note: 'легко',
            source: 'diary' as const,
          },
        ],
        [
          'Присед',
          {
            adjustedWeight: 110,
            adjustedSets: 3,
            adjustedRir: 1,
            note: 'тяжело',
            source: 'diary' as const,
          },
        ],
      ]),
      summary: { adjusted: 2, unchanged: 0, noData: 0 },
      plateauWarnings: [],
      decisions: [],
    };

    const out = applyDiaryFeedbackToProgram(program, feedback, 1, 1);
    const [bw, pct] = out.bb!.weeks[0].sessions[0].blocks;
    // bodyweight: вес остался 0 (не появился внешний 25 кг), наборы не обнулены.
    expect(bw.sets.length).toBe(1);
    expect(bw.sets.every((st) => st.weight === 0)).toBe(true);
    expect(bw.sets[0].rir).toBe(1);
    // %1RM: процент промасштабирован и производный вес обновлён, наборы выросли до 3.
    expect(pct.sets).toHaveLength(3);
    expect(pct.sets[0].weight).toBe(110);
    expect(pct.sets[0].pctOf1RM).toBeCloseTo(0.88, 5);

    // Повторное применение того же фидбэка идемпотентно (не компаундит % и не дублирует заметку).
    const twice = applyDiaryFeedbackToProgram(out, feedback, 1, 1);
    const pctTwice = twice.bb!.weeks[0].sessions[0].blocks[1];
    expect(pctTwice.sets[0].pctOf1RM).toBeCloseTo(0.88, 5);
    expect(pctTwice.sets[0].weight).toBe(110);
    expect(String(pctTwice.comment || '').match(/📓/g)).toHaveLength(1);
  });
});

describe('applySpecializationToProgram: недельный tradeoff', () => {
  it('донор режется до недельного MEV, цель добирается до MAV (кап 5/упр.)', () => {
    const program = createBlank('bb');
    program.meta.weeks = 1;
    const chestSets = Array.from({ length: 5 }, () => ({ reps: 8, rir: 2, weight: 80 }));
    program.bb!.weeks = [
      mkWeek(1, [
        mkSession('s1', [
          mkBlock(
            'ch1',
            'Жим',
            'chest',
            chestSets.map((s) => ({ ...s })),
          ),
          mkBlock(
            'ch2',
            'Сведение',
            'chest',
            chestSets.map((s) => ({ ...s })),
          ),
          mkBlock('sh1', 'Махи', 'shoulders', [{ reps: 12, rir: 2, weight: 15 }], {
            type: 'accessory',
            role: 'accessory',
          }),
        ]),
      ]),
    ];
    const out = applySpecializationToProgram(program, { targets: ['shoulders'] }, 1, 1, 'intermediate');
    const blocks = out.bb!.weeks[0].sessions[0].blocks;
    const chestTotal = blocks.filter((b) => b.muscle === 'chest').reduce((n, b) => n + b.sets.length, 0);
    const chestLm = getVolumeLandmarks('intermediate', 'chest')!;
    expect(chestTotal).toBe(Math.round(chestLm.mev)); // донор урезан до недельного MEV

    const shouldersLm = getVolumeLandmarks('intermediate', 'shoulders')!;
    const shoulderBlocks = blocks.filter((b) => b.muscle === 'shoulders');
    const shoulderTotal = shoulderBlocks.reduce((n, b) => n + b.sets.length, 0);
    expect(shoulderTotal).toBeGreaterThan(1);
    expect(shoulderTotal).toBeLessThanOrEqual(Math.round(shouldersLm.mav));
    expect(shoulderBlocks.every((b) => b.sets.length <= 5)).toBe(true);
  });
});

describe('applyPhaseModulation: делод-протокол один раз', () => {
  it('делод-неделя получает deloadApplied и урезанный объём; повторный вызов не режет снова', () => {
    const weeks = Array.from({ length: 8 }, (_, i) =>
      mkWeek(i + 1, [
        mkSession('s' + i, [
          {
            id: 'b' + i,
            type: 'compound',
            exerciseName: 'Жим',
            muscle: 'chest',
            role: 'primary',
            sets: Array.from({ length: 5 }, () => ({ reps: 8, rir: 2, weight: 80 })),
          },
        ]),
      ]),
    );
    const opts = { goal: 'mass', level: 'intermediate', weeksTotal: 8, deloadFreq: 4 };
    const once = applyPhaseModulation(weeks, opts);
    const deloadOnce = once.find((w) => w.phase === 'deload')!;
    expect(deloadOnce).toBeTruthy();
    expect(deloadOnce.deloadApplied).toBe(true);
    expect(deloadOnce.sessions[0].blocks[0].sets.length).toBe(4); // round(5*0.7)
    const rirOnce = deloadOnce.sessions[0].blocks[0].sets[0].rir;
    expect(rirOnce).toBe(5);

    const twice = applyPhaseModulation(once, opts);
    const deloadTwice = twice.find((w) => w.phase === 'deload')!;
    expect(deloadTwice.sessions[0].blocks[0].sets.length).toBe(4);
    // Повторный вызов не откатывает RIR делода (5 → 3) и не режет подходы снова.
    expect(deloadTwice.sessions[0].blocks[0].sets.every((s) => s.rir === rirOnce)).toBe(true);
  });

  it('делод → накопление → делод не режет подходы второй раз (маркер переживает выход из фазы)', () => {
    const weeks = Array.from({ length: 8 }, (_, i) =>
      mkWeek(i + 1, [
        mkSession('s' + i, [
          mkBlock(
            'b' + i,
            'Жим',
            'chest',
            Array.from({ length: 5 }, () => ({ reps: 8, rir: 2, weight: 80 })),
          ),
        ]),
      ]),
    );
    const opts = { goal: 'mass', level: 'intermediate', weeksTotal: 8, deloadFreq: 4 };
    const once = applyPhaseModulation(weeks, opts);
    const idx = once.findIndex((w) => w.phase === 'deload');
    expect(idx).toBeGreaterThanOrEqual(0);
    expect(once[idx].sessions[0].blocks[0].sets).toHaveLength(4);
    // Имитируем выход недели из делода (как выключение тумблера в редакторе): фаза/флаг сняты,
    // маркер применённого протокола остался.
    const left = once.map((w, i) => (i === idx ? { ...w, phase: 'accumulation' as const, deload: false } : w));
    const back = applyPhaseModulation(left, opts);
    expect(back[idx].phase).toBe('deload');
    expect(back[idx].deloadApplied).toBe(true);
    expect(back[idx].sessions[0].blocks[0].sets).toHaveLength(4); // не 3
    expect(back[idx].sessions[0].blocks[0].sets.every((s) => s.rir === 5)).toBe(true);
  });
});

describe('правки ревью волны 11: авторегуляция/дневник/DUP', () => {
  it('applyAutoregToManualProgram: обычная (не делод) авторегуляция не трогает делод-неделю', () => {
    const program = createBlank('bb');
    program.meta.weeks = 2;
    program.bb!.weeks = [
      mkWeek(1, [mkSession('s1', [mkBlock('b1', 'Жим', 'chest', [{ reps: 8, rir: 2, weight: 100 }])])], {
        phase: 'deload',
        deload: true,
        deloadApplied: true,
      }),
      mkWeek(2, [mkSession('s2', [mkBlock('b2', 'Присед', 'legs', [{ reps: 8, rir: 2, weight: 100 }])])]),
    ];
    const autoreg: AutoRegOutput = {
      topSetPctMultiplier: 0.95,
      volumeMultiplier: 0.8,
      rirShift: 1,
      deload: false,
      decisions: ['fatigue'],
    };
    const out = applyAutoregToManualProgram(program, 1, 2, autoreg);
    const deloadSets = out.bb!.weeks[0].sessions[0].blocks[0].sets;
    expect(deloadSets).toEqual([{ reps: 8, rir: 2, weight: 100 }]);
    expect(out.bb!.weeks[0].note).toBeUndefined();
    const normal = out.bb!.weeks[1].sessions[0].blocks[0].sets[0];
    expect(normal.weight).toBe(95);
    expect(normal.rir).toBe(3);
  });

  it('applyDiaryFeedbackToProgram: legacy %1RM без weightMode масштабируется, null-поля не пишутся как 0', () => {
    const program = createBlank('bb');
    program.meta.weeks = 1;
    program.bb!.weeks = [
      mkWeek(1, [
        mkSession('s1', [
          mkBlock('legacy', 'Присед', 'legs', [
            { reps: 5, rir: 2, weight: 100, pctOf1RM: 0.8 },
            { reps: 5, rir: 2, weight: 100, pctOf1RM: 0.8 },
          ]),
          mkBlock('kg', 'Жим', 'chest', [
            { reps: 8, rir: 2, weight: 80 },
            { reps: 8, rir: 2, weight: 80 },
          ]),
        ]),
      ]),
    ];
    const feedback: DiaryAutoregResult = {
      perExercise: new Map([
        [
          'Присед',
          {
            adjustedWeight: 110,
            adjustedSets: 1,
            adjustedRir: null as unknown as number,
            note: '',
            source: 'diary' as const,
          },
        ],
        [
          'Жим',
          {
            adjustedWeight: 85,
            adjustedSets: null as unknown as number,
            adjustedRir: null as unknown as number,
            note: '',
            source: 'diary' as const,
          },
        ],
      ]),
      summary: { adjusted: 2, unchanged: 0, noData: 0 },
      plateauWarnings: [],
      decisions: [],
    };
    const out = applyDiaryFeedbackToProgram(program, feedback, 1, 1);
    const [legacy, kg] = out.bb!.weeks[0].sessions[0].blocks;
    // legacy %1RM без weightMode: процент промасштабирован, вес обновлён, наборы сжаты до 1.
    expect(legacy.sets).toHaveLength(1);
    expect(legacy.sets[0].pctOf1RM).toBeCloseTo(0.88, 5);
    expect(legacy.sets[0].weight).toBe(110);
    // null adjustedRir — не 0: RIR остаётся прежним.
    expect(legacy.sets[0].rir).toBe(2);
    // null adjustedSets не сжимает блок; null adjustedRir не пишет 0.
    expect(kg.sets).toHaveLength(2);
    expect(kg.sets[0].weight).toBe(85);
    expect(kg.sets[0].rir).toBe(2);
  });

  it('applyDUPToProgram: неизвестный/prototype-ключ — no-op без TypeError; цели/доноры нормализуются', () => {
    const program = createBlank('bb');
    program.meta.weeks = 1;
    program.bb!.weeks = [
      mkWeek(1, [mkSession('s1', [mkBlock('b1', 'Жим', 'chest', [{ reps: 8, rir: 2, weight: 80 }])])]),
    ];
    expect(applyDUPToProgram(program, 'toString' as never, 1, 1)).toBe(program);
    expect(applyDUPToProgram(program, 'unknown' as never, 1, 1)).toBe(program);
    expect(suggestDonorsForTargets([' CHEST '])).toEqual(['triceps', 'shoulders']);
    const spec = applySpecializationToProgram(program, { targets: [' CHEST '] }, 1, 1, 'intermediate');
    expect(spec.meta.specialization).toEqual(['chest']);
  });
});
