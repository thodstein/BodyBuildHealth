/**
 * manual-dup.test.ts — DUP-оверлей ручной программы (зеркало bb-dup):
 * ротация характеров по primary-блокам/мышцам, зажим reps в диапазон,
 * target RIR + пол уровня + сдвиг во 2-й половине, пересчёт веса по e1RM,
 * пропуск deload/peaking/тейпера, beginner no-op + note, отсутствие мутаций,
 * детерминизм и mode='none'.
 */
import { describe, expect, it } from 'vitest';
import { applyDupToManualProgram, DUP_MODE_LABELS, recommendDupForProgram } from '../manual-dup.engine';
import { createBlank } from '../../user-program/program-store';
import type { UserBlock, UserProgram, UserSession, UserSet, UserWeek } from '../../user-program/user-program.types';

function mkBlock(id: string, muscle: string, sets: UserSet[], extra: Partial<UserBlock> = {}): UserBlock {
  return {
    id,
    type: 'compound',
    exerciseName: 'Упражнение ' + id,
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

function bbProgram(weeks: UserWeek[], meta: Partial<UserProgram['meta']> = {}): UserProgram {
  const p = createBlank('bb');
  p.meta.id = 'dup-test-bb';
  p.meta.goal = 'mass';
  p.meta.level = 'intermediate';
  p.meta.daysPerWeek = 3;
  p.meta.weeks = weeks.length;
  Object.assign(p.meta, meta);
  p.bb!.weeks = weeks;
  return p;
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

describe('applyDupToManualProgram — ротация DUP', () => {
  it('ротирует характер по primary-блокам каждой мышцы по неделям/сессиям', () => {
    // full_dup: [тяж 3-5 RIR1, памп 8-12 RIR2, памп 15-20 RIR3]
    const sessions = [
      mkSession('s1', [
        mkBlock('b1', 'chest', [{ reps: 8, rir: 2, weight: 100 }]),
        // два primary одной мышцы в сессии делят один DUP-день (счётчик растёт раз за сессию)
        mkBlock('b2', 'chest', [{ reps: 8, rir: 2, weight: 100 }]),
        mkBlock('b3', 'back', [{ reps: 8, rir: 2, weight: 100 }]),
      ]),
      mkSession('s2', [mkBlock('b4', 'chest', [{ reps: 8, rir: 2, weight: 100 }])]),
      mkSession('s3', [mkBlock('b5', 'chest', [{ reps: 8, rir: 2, weight: 100 }])]),
    ];
    const program = bbProgram([mkWeek(1, sessions)]);
    const res = applyDupToManualProgram(program, { mode: 'full_dup', cycleDays: 3 });

    const [w] = res.program.bb!.weeks;
    const s1 = w.sessions[0];
    // s1: chest idx0 → тяж; back idx0 → тяж; оба chest-блока одинаковые
    expect(s1.blocks[0].character).toBe('тяж');
    expect(s1.blocks[1].character).toBe('тяж');
    expect(s1.blocks[2].character).toBe('тяж');
    expect(s1.blocks[0].repsRange).toEqual([3, 5]);
    expect(s1.blocks[0].sets[0].reps).toBe(5);
    expect(s1.blocks[0].sets[0].rir).toBe(1);
    expect(s1.character).toBe('тяж');
    expect(s1.blocks[0].comment).toContain('[DUP: Силовой день (5×5, RIR 1)]');

    // s2: chest idx1 → памп 8-12 RIR2
    const s2b = w.sessions[1].blocks[0];
    expect(s2b.character).toBe('памп');
    expect(s2b.repsRange).toEqual([8, 12]);
    expect(s2b.sets[0].rir).toBe(2);
    expect(w.sessions[1].character).toBe('памп');

    // s3: chest idx2 → метаболический памп 15-20 RIR3
    const s3b = w.sessions[2].blocks[0];
    expect(s3b.character).toBe('памп');
    expect(s3b.repsRange).toEqual([15, 20]);
    expect(s3b.sets[0].reps).toBe(15);
    expect(s3b.sets[0].rir).toBe(3);
    expect(s3b.comment).toContain('[DUP: Метаболический день (4×20, RIR 3)]');
    expect(w.sessions[2].character).toBe('памп');

    expect(res.changedBlocks).toBe(5);
    expect(res.changedSessions).toBe(3);
  });

  it('пропускает accessory и warmupActivator — меняет только primary-блоки', () => {
    const week = mkWeek(1, [
      mkSession('s1', [
        mkBlock('acc', 'chest', [{ reps: 12, rir: 2, weight: 30 }], { role: 'accessory', type: 'isolation' }),
        mkBlock('warm', 'chest', [{ reps: 15, rir: 4, weight: 20 }], { warmupActivator: true }),
        mkBlock('prim', 'chest', [{ reps: 8, rir: 2, weight: 100 }]),
      ]),
    ]);
    const program = bbProgram([week]);
    const res = applyDupToManualProgram(program, { mode: 'heavy_light', cycleDays: 2 });
    const blocks = res.program.bb!.weeks[0].sessions[0].blocks;

    expect(blocks[0]).toEqual(week.sessions[0].blocks[0]);
    expect(blocks[1]).toEqual(week.sessions[0].blocks[1]);
    expect(blocks[2].character).toBe('тяж');
    expect(blocks[2].sets[0].reps).toBe(8); // [5,8] — 8 остаётся в диапазоне
    expect(res.changedBlocks).toBe(1);
    expect(res.changedSessions).toBe(1);
  });

  it('per-muscle гейт config.muscles: трогает только указанные мышцы и не ставит session.character', () => {
    const week = mkWeek(1, [
      mkSession('s1', [
        mkBlock('chest', 'chest', [{ reps: 8, rir: 2, weight: 100 }]),
        mkBlock('back', 'back', [{ reps: 8, rir: 2, weight: 100 }]),
      ]),
    ]);
    const program = bbProgram([week]);
    const res = applyDupToManualProgram(program, {
      mode: 'heavy_light',
      cycleDays: 2,
      muscles: ['chest'],
    });
    const s = res.program.bb!.weeks[0].sessions[0];
    expect(s.blocks[0].character).toBe('тяж');
    expect(s.blocks[1]).toEqual(week.sessions[0].blocks[1]);
    expect(s.character).toBeUndefined();
    expect(res.changedBlocks).toBe(1);
  });
});

describe('applyDupToManualProgram — reps, RIR, вес и отдых', () => {
  it('зажимает reps в [repMin, repMax], строки/диапазоны парсит по первому целому; AMRAP/0: reps/weight не трогает, RIR/rest применяет', () => {
    const sets: UserSet[] = [
      { reps: 12, rir: 2, weight: 100 }, // 12 → 8 (тяж [5,8])
      { reps: 3, rir: 2, weight: 100 }, // 3 → 5
      { reps: '12-15', rir: 2, weight: 100 }, // 12 → 8
      { reps: 'AMRAP', rir: 2, weight: 100 }, // без цифр — конверсия пропущена, RIR/rest применены
      { reps: 0, rir: 2, weight: 100 }, // 0 — то же
    ];
    const program = bbProgram([mkWeek(1, [mkSession('s1', [mkBlock('b1', 'chest', sets)])])]);
    const res = applyDupToManualProgram(program, { mode: 'heavy_light', cycleDays: 2 });
    const outSets = res.program.bb!.weeks[0].sessions[0].blocks[0].sets;

    expect(outSets[0].reps).toBe(8);
    expect(outSets[1].reps).toBe(5);
    expect(outSets[2].reps).toBe(8);
    // непарсимые повторы не переписываются, вес не пересчитывается, но restSec по правилу тяж → 150
    expect(outSets[3].reps).toBe('AMRAP');
    expect(outSets[3].weight).toBe(100);
    expect(outSets[3].rir).toBe(2);
    expect(outSets[3].restSec).toBe(150);
    expect(outSets[4].reps).toBe(0);
    expect(outSets[4].weight).toBe(100);
    expect(outSets[4].restSec).toBe(150);
  });

  it('%1RM-сеты: pctOf1RM масштабируется той же e1RM-пропорцией (без weight и вместе с weight)', () => {
    const program = bbProgram([
      mkWeek(1, [
        mkSession('s1', [
          mkBlock('b1', 'chest', [
            { reps: 10, rir: 2, pctOf1RM: 0.75, weightMode: 'pct' },
            { reps: 10, rir: 2, weight: 100, pctOf1RM: 0.75, weightMode: 'pct' },
          ]),
        ]),
      ]),
    ]);
    const res = applyDupToManualProgram(program, { mode: 'full_dup', cycleDays: 3 });
    const [pctOnly, both] = res.program.bb!.weeks[0].sessions[0].blocks[0].sets;

    // full_dup тяж: [3,5], RIR 1 → 10×RIR2 → 5×RIR1
    // old factor 1+(10+2)/30=1.4; new factor 1+(5+1)/30=1.2; pct 0.75*1.4/1.2=0.875
    expect(pctOnly.reps).toBe(5);
    expect(pctOnly.rir).toBe(1);
    expect(pctOnly.weight).toBeUndefined();
    expect(pctOnly.pctOf1RM).toBe(0.875);
    expect(pctOnly.pctOf1RM! * (1 + (5 + 1) / 30)).toBeCloseTo(0.75 * (1 + (10 + 2) / 30), 6);

    // weight и pct пересчитаны согласованно: 100*1.4/1.2=116.666… → 116.7
    expect(both.weight).toBe(116.7);
    expect(both.pctOf1RM).toBe(0.875);
    expect(both.weight! * (1 + (5 + 1) / 30)).toBeCloseTo(100 * (1 + (10 + 2) / 30), 0);
    expect(both.pctOf1RM! * (1 + (5 + 1) / 30)).toBeCloseTo(0.75 * (1 + (10 + 2) / 30), 6);
  });

  it('AMRAP-блок: RIR и rest применяются, reps/weight/pct не ломаются, repsRange и [DUP]-метка не обещают диапазон', () => {
    const program = bbProgram([
      mkWeek(1, [
        mkSession('s1', [
          mkBlock('b1', 'chest', [
            { reps: 'AMRAP', rir: 3, weight: 100, restSec: 90, pctOf1RM: 0.8, weightMode: 'pct' },
            { reps: 'AMRAP', rir: 2, weight: 80, restSec: 150 },
          ]),
        ]),
      ]),
    ]);
    const res = applyDupToManualProgram(program, { mode: 'full_dup', cycleDays: 3 });
    const block = res.program.bb!.weeks[0].sessions[0].blocks[0];

    expect(block.sets[0].reps).toBe('AMRAP');
    expect(block.sets[0].weight).toBe(100);
    expect(block.sets[0].pctOf1RM).toBe(0.8);
    expect(block.sets[0].rir).toBe(1);
    expect(block.sets[0].restSec).toBe(150);
    expect(block.sets[1].reps).toBe('AMRAP');
    expect(block.sets[1].weight).toBe(80);
    expect(block.sets[1].rir).toBe(1);
    expect(block.sets[1].restSec).toBe(150);

    // Блок — тяж/RIR1 (как у сетов), но без выдуманного repsRange и без [DUP]-диапазона
    expect(block.character).toBe('тяж');
    expect((block as any).rir).toBe(1);
    expect(block.repsRange).toBeUndefined();
    expect(block.comment ?? '').not.toContain('[DUP:');
    expect(res.changedBlocks).toBe(1);
    expect(res.changedSessions).toBe(1);

    // Повторное применение — без новых изменений (RIR/rest уже целевые)
    const again = applyDupToManualProgram(res.program, { mode: 'full_dup', cycleDays: 3 });
    expect(again.changedBlocks).toBe(0);
    expect(again.changedSessions).toBe(0);
    expect(again.program.bb!.weeks).toEqual(res.program.bb!.weeks);
  });

  it('блок без сетов не аннотируется и не считается изменённым', () => {
    const program = bbProgram([mkWeek(1, [mkSession('s1', [mkBlock('b1', 'chest', [])])])]);
    const snapshot = clone(program);
    const res = applyDupToManualProgram(program, { mode: 'full_dup', cycleDays: 3 });
    expect(res.changedBlocks).toBe(0);
    expect(res.changedSessions).toBe(0);
    expect(res.program.bb!.weeks).toEqual(snapshot.bb!.weeks);
  });

  it('пропускает протокольные блоки: DC widowmaker в comment, techniques у сета, techniqueTag, schemeAssignedSets', () => {
    const program = bbProgram([
      mkWeek(1, [
        mkSession('s1', [
          mkBlock('dc', 'chest', [{ reps: 20, rir: 2, weight: 60 }], { comment: '💀 DC widowmaker 1×20' }),
          mkBlock('rp', 'chest', [{ reps: 8, rir: 2, weight: 100, techniques: ['rest_pause'] }]),
          mkBlock('tag', 'chest', [{ reps: 20, rir: 2, weight: 60 }], { techniqueTag: 'widowmaker' } as any),
          mkBlock('scheme', 'chest', [{ reps: 8, rir: 2, weight: 100 }], { schemeAssignedSets: 4 } as any),
        ]),
      ]),
    ]);
    const snapshot = clone(program);
    const res = applyDupToManualProgram(program, { mode: 'full_dup', cycleDays: 3 });
    expect(res.changedBlocks).toBe(0);
    expect(res.changedSessions).toBe(0);
    expect(res.program.bb!.weeks).toEqual(snapshot.bb!.weeks);
  });

  it('RIR: цель пресета + пол уровня (intermediate=1, advanced=0) + сдвиг −1 во 2-й половине рабочих недель', () => {
    const build = (level: string) =>
      bbProgram(
        [1, 2, 3, 4].map((n) =>
          mkWeek(n, [mkSession('s' + n, [mkBlock('b' + n, 'chest', [{ reps: 8, rir: 3, weight: 80 }])])]),
        ),
        { level },
      );
    // strength_hypertrophy: [тяж rir1, памп rir3] по кругу
    const inter = applyDupToManualProgram(build('intermediate'), {
      mode: 'strength_hypertrophy',
      cycleDays: 2,
    });
    const interRirs = inter.program.bb!.weeks.map((w) => w.sessions[0].blocks[0].sets[0].rir);
    // недели 3-4 во 2-й половине: rir1-1=0 → пол intermediate=1; rir3-1=2
    expect(interRirs).toEqual([1, 3, 1, 2]);

    const adv = applyDupToManualProgram(build('advanced'), {
      mode: 'strength_hypertrophy',
      cycleDays: 2,
    });
    const advRirs = adv.program.bb!.weeks.map((w) => w.sessions[0].blocks[0].sets[0].rir);
    // advanced: пол 0 → неделя 3 даёт честный 0
    expect(advRirs).toEqual([1, 3, 0, 2]);

    const blockRirs = adv.program.bb!.weeks.map((w) => (w.sessions[0].blocks[0] as any).rir);
    expect(blockRirs).toEqual([1, 3, 0, 2]);
  });

  it('пересчитывает вес по e1RM-формуле движка: e1RM примерно сохраняется', () => {
    const program = bbProgram([
      mkWeek(1, [
        mkSession('s1', [
          mkBlock('b1', 'chest', [
            { reps: 12, rir: 2, weight: 100 },
            { reps: 12, rir: 2, weight: 0 }, // bodyweight — вес не пересчитываем
          ]),
        ]),
      ]),
    ]);
    const res = applyDupToManualProgram(program, { mode: 'heavy_light', cycleDays: 2 });
    const [weighted, bodyweight] = res.program.bb!.weeks[0].sessions[0].blocks[0].sets;

    // heavy_light тяж: repRange [5,8], target rir 2 (совпал со старым): newReps=8
    const oldE1rm = 100 * (1 + (12 + 2) / 30);
    const newE1rm = weighted.weight! * (1 + (8 + 2) / 30);
    expect(weighted.reps).toBe(8);
    expect(weighted.weight).toBe(110);
    expect(Math.abs(newE1rm - oldE1rm)).toBeLessThan(0.05);
    // bodyweight: reps зажаты, вес остался 0
    expect(bodyweight.reps).toBe(8);
    expect(bodyweight.weight).toBe(0);
  });

  it('пересчитывает вес и при смене только RIR (reps уже в диапазоне)', () => {
    const program = bbProgram([
      mkWeek(1, [mkSession('s1', [mkBlock('b1', 'chest', [{ reps: 8, rir: 3, weight: 100 }])])]),
    ]);
    // heavy_light тяж: [5,8] RIR2 — reps 8 уже в диапазоне, но target RIR 2 ≠ старый 3
    const res = applyDupToManualProgram(program, { mode: 'heavy_light', cycleDays: 2 });
    const set = res.program.bb!.weeks[0].sessions[0].blocks[0].sets[0];
    expect(set.reps).toBe(8);
    expect(set.rir).toBe(2);
    // old e1RM = 100*(1+11/30)=136.667; new W = 136.667/(1+10/30)=102.5
    expect(set.weight).toBe(102.5);
    const newE1rm = set.weight! * (1 + (8 + 2) / 30);
    expect(Math.abs(newE1rm - 100 * (1 + (8 + 3) / 30))).toBeLessThan(0.05);
  });

  it('restSec: тяж поднимает <120 до 150, памп опускает >120 до 75, лёг не меняет', () => {
    // heavy_light: session1 тяж, session2 лёг
    const program = bbProgram([
      mkWeek(1, [
        mkSession('s1', [
          mkBlock('b1', 'chest', [
            { reps: 8, rir: 2, weight: 100, restSec: 90 },
            { reps: 8, rir: 2, weight: 100, restSec: 120 },
            { reps: 8, rir: 2, weight: 100 },
          ]),
        ]),
        mkSession('s2', [
          mkBlock('b2', 'chest', [
            { reps: 18, rir: 3, weight: 50, restSec: 150 },
            { reps: 18, rir: 3, weight: 50, restSec: 90 },
          ]),
        ]),
      ]),
    ]);
    const heavy = applyDupToManualProgram(program, { mode: 'heavy_light', cycleDays: 2 });
    const hSets = heavy.program.bb!.weeks[0].sessions[0].blocks[0].sets;
    expect(hSets[0].restSec).toBe(150);
    expect(hSets[1].restSec).toBe(120); // 120 не < 120
    expect(hSets[2].restSec).toBe(150); // (undefined ?? 90) < 120

    // strength_hypertrophy: session2 → памп [8,12] RIR3
    const pump = applyDupToManualProgram(program, { mode: 'strength_hypertrophy', cycleDays: 2 });
    const pSets = pump.program.bb!.weeks[0].sessions[1].blocks[0].sets;
    expect(pSets[0].restSec).toBe(75);
    expect(pSets[1].restSec).toBe(90);

    // лёгкий день (session2 heavy_light) restSec не трогает
    const lightSets = heavy.program.bb!.weeks[0].sessions[1].blocks[0].sets;
    expect(lightSets[0].restSec).toBe(150);
    expect(lightSets[1].restSec).toBe(90);
  });
});

describe('applyDupToManualProgram — пропуски, beginner, отсутствие мутаций', () => {
  it('не трогает deload/peaking/taper недели и не сдвигает на них счётчик ротации', () => {
    const mk = (id: string) => mkSession('s-' + id, [mkBlock('b-' + id, 'chest', [{ reps: 8, rir: 2, weight: 100 }])]);
    const weeks: UserWeek[] = [
      mkWeek(1, [mk('w1')]),
      mkWeek(2, [mk('w2')], { deload: true }),
      mkWeek(3, [mk('w3')], { phase: 'peaking' }),
      mkWeek(4, [mk('w4')], { taperApplied: true }),
      mkWeek(5, [mk('w5')], { taper: true } as any),
      mkWeek(6, [mk('w6')]),
    ];
    const program = bbProgram(weeks);
    const before = clone(program);
    const res = applyDupToManualProgram(program, { mode: 'heavy_light', cycleDays: 2 });

    const out = res.program.bb!.weeks;
    for (let i = 1; i <= 4; i++) {
      expect(out[i]).toEqual(before.bb!.weeks[i]);
    }
    // Рабочие недели 1 и 6: индексы ротации 0 (тяж) и 1 (лёг) — пропущенные недели не считаются
    expect(out[0].sessions[0].blocks[0].character).toBe('тяж');
    expect(out[5].sessions[0].blocks[0].character).toBe('лёг');
    expect(res.changedBlocks).toBe(2);
    expect(res.changedSessions).toBe(2);
  });

  it('beginner → no-op + note (и opts.level тоже учитывается)', () => {
    const program = bbProgram(
      [mkWeek(1, [mkSession('s1', [mkBlock('b1', 'chest', [{ reps: 8, rir: 2, weight: 100 }])])])],
      { level: 'beginner' },
    );
    const res = applyDupToManualProgram(program, { mode: 'full_dup', cycleDays: 3 });
    expect(res.program).toBe(program);
    expect(res.changedBlocks).toBe(0);
    expect(res.changedSessions).toBe(0);
    expect(res.note).toContain('DUP не применяется новичкам');
    expect(res.note).toBe('DUP не применяется новичкам — сначала база');

    const inter = { ...program, meta: { ...program.meta, level: 'intermediate' } };
    const viaOpts = applyDupToManualProgram(inter, { mode: 'full_dup', cycleDays: 3 }, { level: 'beginner' });
    expect(viaOpts.program).toBe(inter);
    expect(viaOpts.note).toContain('новичкам');
  });

  it('mode=none → без изменений (тот же объект, нулевые счётчики, без note)', () => {
    const program = bbProgram([
      mkWeek(1, [mkSession('s1', [mkBlock('b1', 'chest', [{ reps: 8, rir: 2, weight: 100 }])])]),
    ]);
    const res = applyDupToManualProgram(program, { mode: 'none', cycleDays: 0 });
    expect(res.program).toBe(program);
    expect(res.changedBlocks).toBe(0);
    expect(res.changedSessions).toBe(0);
    expect(res.note).toBeUndefined();
  });

  it('не мутирует исходную программу, возвращает новый объект, детерминирован и идемпотентен', () => {
    const program = bbProgram(
      [1, 2].map((n) =>
        mkWeek(n, [
          mkSession('s' + n, [
            mkBlock('b' + n, 'chest', [{ reps: 10, rir: 2, weight: 80, restSec: 90 }], {
              comment: '[DUP: старый] Тренерская заметка',
            }),
          ]),
        ]),
      ),
    );
    const snapshot = clone(program);

    const r1 = applyDupToManualProgram(program, { mode: 'full_dup', cycleDays: 3 });
    const r2 = applyDupToManualProgram(clone(program), { mode: 'full_dup', cycleDays: 3 });

    expect(program).toEqual(snapshot); // исходник не мутирован
    expect(r1.program).not.toBe(program);
    expect(r1.program).toEqual(r2.program); // детерминизм
    expect(r1.changedBlocks).toBe(r2.changedBlocks);

    // Префикс [DUP: ...] заменён, а не задублирован
    const comment = r1.program.bb!.weeks[0].sessions[0].blocks[0].comment!;
    expect(comment.startsWith('[DUP: Силовой день (5×5, RIR 1)]')).toBe(true);
    expect(comment).toContain('Тренерская заметка');
    expect(comment).not.toContain('старый');
    expect(comment.match(/\[DUP:/g)).toHaveLength(1);

    // Повторное применение того же режима не даёт новых изменений
    const again = applyDupToManualProgram(r1.program, { mode: 'full_dup', cycleDays: 3 });
    expect(again.changedBlocks).toBe(0);
    expect(again.program.bb!.weeks).toEqual(r1.program.bb!.weeks);
  });

  it('DUP-метка пишется в note-заметку редактора, а пустой блок получает её в note и comment', () => {
    const program = bbProgram([
      mkWeek(1, [
        mkSession('s1', [
          mkBlock('with-note', 'chest', [{ reps: 10, rir: 2, weight: 80 }], {
            note: 'Старая заметка тренера',
          }),
          mkBlock('empty', 'back', [{ reps: 10, rir: 2, weight: 80 }]),
        ]),
      ]),
    ]);
    const res = applyDupToManualProgram(program, { mode: 'full_dup', cycleDays: 3 });
    const [withNote, empty] = res.program.bb!.weeks[0].sessions[0].blocks;
    expect(withNote.note).toContain('[DUP: Силовой день');
    expect(withNote.note).toContain('Старая заметка тренера');
    expect(withNote.comment).toBeUndefined();
    expect(empty.note).toContain('[DUP:');
    expect(empty.comment).toContain('[DUP:');

    // Повторное применение идемпотентно, метка не дублируется в note.
    const again = applyDupToManualProgram(res.program, { mode: 'full_dup', cycleDays: 3 });
    expect(again.changedBlocks).toBe(0);
    const againNote = again.program.bb!.weeks[0].sessions[0].blocks[0].note!;
    expect(againNote.match(/\[DUP:/g)).toHaveLength(1);
  });

  it('hybrid: работает с hybrid.bbWeeks и сохраняет остальные поля', () => {
    const p = createBlank('hybrid');
    p.meta.id = 'dup-hybrid';
    p.meta.daysPerWeek = 4;
    p.meta.level = 'advanced';
    p.meta.weeks = 1;
    p.hybrid!.bbWeeks = [mkWeek(1, [mkSession('s1', [mkBlock('b1', 'chest', [{ reps: 10, rir: 2, weight: 60 }])])])];
    const snapshot = clone(p);
    const res = applyDupToManualProgram(p, { mode: 'full_dup', cycleDays: 3 });
    expect(p).toEqual(snapshot);
    expect(res.program.hybrid!.bbWeeks[0].sessions[0].blocks[0].character).toBe('тяж');
    expect(res.program.hybrid!.bbWeeks[0].sessions[0].character).toBe('тяж');
    expect(res.changedBlocks).toBe(1);
    // Форма (2): plRef не трогается.
    expect(res.program.hybrid!.plRef).toEqual(p.hybrid!.plRef);
  });

  it('embedded-hybrid (plInBbWeeks): тяжёлые ПЛ-сессии (squat/bench/deadlift/other) не меняются, ББ-сессии меняются', () => {
    const p = createBlank('hybrid');
    p.meta.id = 'dup-hybrid-embedded';
    p.meta.daysPerWeek = 4;
    p.meta.level = 'advanced';
    p.meta.weeks = 1;
    p.hybrid!.plInBbWeeks = true;
    const heavy = mkSession('heavy', [mkBlock('hs', 'quads', [{ reps: 5, rir: 2, weight: 120, restSec: 180 }])]);
    heavy.focus = 'squat';
    const bench = mkSession('bench', [mkBlock('hb', 'chest', [{ reps: 3, rir: 1, weight: 100, restSec: 180 }])]);
    bench.focus = 'bench';
    const accessory = mkSession('acc', [mkBlock('ab', 'chest', [{ reps: 10, rir: 2, weight: 60, restSec: 90 }])]);
    accessory.focus = '';
    p.hybrid!.bbWeeks = [mkWeek(1, [heavy, bench, accessory])];
    const snapshot = clone(p);

    const res = applyDupToManualProgram(p, { mode: 'full_dup', cycleDays: 3 });
    expect(p).toEqual(snapshot);
    const sessions = res.program.hybrid!.bbWeeks[0].sessions;
    // Тяжёлые ПЛ-сессии не изменены ни в блоках, ни в character/comment.
    expect(sessions[0]).toEqual(snapshot.hybrid!.bbWeeks[0].sessions[0]);
    expect(sessions[1]).toEqual(snapshot.hybrid!.bbWeeks[0].sessions[1]);
    expect(sessions[0].blocks[0].character).toBeUndefined();
    expect(sessions[1].blocks[0].character).toBeUndefined();
    // ББ-сессия изменена (первый DUP-день мышцы — тяжёлый).
    expect(sessions[2].blocks[0].character).toBe('тяж');
    expect(sessions[2].character).toBe('тяж');
    expect(sessions[2].blocks[0].sets[0].reps).toBe(5);
    expect(res.changedBlocks).toBe(1);
    expect(res.changedSessions).toBe(1);
  });

  it('embedded-hybrid: плиточные focus other/deadlift тоже пропускаются', () => {
    const p = createBlank('hybrid');
    p.meta.id = 'dup-hybrid-embedded-other';
    p.meta.level = 'advanced';
    p.hybrid!.plInBbWeeks = true;
    const dl = mkSession('dl', [mkBlock('d1', 'back', [{ reps: 3, rir: 2, weight: 180 }])]);
    dl.focus = 'deadlift';
    const other = mkSession('other', [mkBlock('o1', 'shoulders', [{ reps: 8, rir: 2, weight: 40 }])]);
    other.focus = 'other';
    p.hybrid!.bbWeeks = [mkWeek(1, [dl, other])];
    const res = applyDupToManualProgram(p, { mode: 'heavy_light', cycleDays: 2 });
    expect(res.changedBlocks).toBe(0);
    expect(res.changedSessions).toBe(0);
    expect(res.program.hybrid!.bbWeeks[0].sessions[0].blocks[0].character).toBeUndefined();
    expect(res.program.hybrid!.bbWeeks[0].sessions[1].blocks[0].character).toBeUndefined();
  });

  it('форма (2) hybrid (plInBbWeeks=false): меняются только ББ-блоки, plRef не трогается', () => {
    const p = createBlank('hybrid');
    p.meta.id = 'dup-hybrid-form2';
    p.meta.level = 'advanced';
    p.hybrid!.plInBbWeeks = false;
    p.hybrid!.plRef = { sourceCycleId: 'cycle-01', sessionIndices: [0, 1, 2] };
    p.hybrid!.bbWeeks = [mkWeek(1, [mkSession('s1', [mkBlock('b1', 'chest', [{ reps: 10, rir: 2, weight: 60 }])])])];
    const plRefBefore = clone(p.hybrid!.plRef);
    const res = applyDupToManualProgram(p, { mode: 'full_dup', cycleDays: 3 });
    expect(res.program.hybrid!.plRef).toEqual(plRefBefore);
    expect(res.program.hybrid!.bbWeeks[0].sessions[0].blocks[0].character).toBe('тяж');
    expect(res.changedBlocks).toBe(1);
    expect(res.changedSessions).toBe(1);
  });

  it('не-bb (pl) → без изменений + note', () => {
    const p = createBlank('pl');
    p.meta.id = 'dup-pl';
    const res = applyDupToManualProgram(p, { mode: 'full_dup', cycleDays: 3 });
    expect(res.program).toBe(p);
    expect(res.changedBlocks).toBe(0);
    expect(res.changedSessions).toBe(0);
    expect(res.note).toBeTruthy();
  });
});

describe('recommendDupForProgram / DUP_MODE_LABELS', () => {
  const mk = (goal: string, level: string, daysPerWeek: number) => {
    const p = createBlank('bb');
    p.meta.goal = goal;
    p.meta.level = level;
    p.meta.daysPerWeek = daysPerWeek;
    p.meta.weeks = 4;
    return p;
  };

  it('канонизирует цель под BB-движок и делегирует recommendDUPMode', () => {
    expect(recommendDupForProgram(mk('mass', 'advanced', 4)).mode).toBe('full_dup');
    expect(recommendDupForProgram(mk('hypertrophy', 'intermediate', 4)).mode).toBe('heavy_light');
    expect(recommendDupForProgram(mk('strength', 'intermediate', 4)).mode).toBe('strength_hypertrophy');
    expect(recommendDupForProgram(mk('recomp', 'intermediate', 4)).mode).toBe('heavy_light');
    expect(recommendDupForProgram(mk('mass', 'intermediate', 2)).mode).toBe('none');
    expect(recommendDupForProgram(mk('mass', 'beginner', 4)).mode).toBe('none');
  });

  it('подписи режимов заданы для всех DUPMode', () => {
    expect(DUP_MODE_LABELS.none).toBe('Выкл');
    expect(DUP_MODE_LABELS.heavy_light).toContain('Тяжёлый');
    expect(DUP_MODE_LABELS.strength_hypertrophy).toContain('Сила');
    expect(DUP_MODE_LABELS.full_dup).toContain('DUP');
  });
});
