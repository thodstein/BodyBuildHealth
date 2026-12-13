/**
 * combat-pro8-engine-order.test.ts — PRO-8: четыре движковых дефекта, из-за
 * которых план воевал сам с собой.
 *
 * 1) P1 — роль «primary» была ПОЗИЦИОННОЙ (`isPrimary = idx < primaryCount`):
 *    при `pre_exhaust` шея/хват/ядро становились «базой» (4 сета, ramp, топ-сет,
 *    защита в триме), а жим — аксессуаром; взрывная работа (box_jump/hang_clean,
 *    tier3) стояла после tier2-аксессуаров. Теперь роль семантическая
 *    (`roleForCombatExercise`) и порядок сессии: power → primary → accessory → core.
 * 2) P1 — `durationMin = упражнений×10+10` не пересчитывался после тримов.
 * 3) P1 — финализатор печатал «HRV … RIR+1», а движок RIR не поднимал.
 * 4) P2 — `totalTonnage` считался ДО DUP/интенсивов (пересчёт только в ветке
 *    бюджет-трима), а DUP менял RIR/отдых только в заголовке, не в сетах.
 */
import { describe, it, expect } from 'vitest';
import { buildCombatPlan, roleForCombatExercise } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { recomputeSessionDuration } from '../combat-trim';
import { inCombatGroup } from '../combat-groups';
import { fightWeekIndex } from '../combat-taper.engine';
import type { CombatInput, CombatPlan, CombatSession } from '../combat.types';

const base = {
  discipline: 'mma',
  goal: 'power',
  level: 'intermediate',
  weeks: 4,
  daysPerWeek: 3,
  bodyweight: 80,
  startDate: '2026-01-05',
} as CombatInput;

const mk = (over: Partial<CombatInput> = {}): CombatPlan => buildCombatPlan({ ...base, ...over } as CombatInput);
const mkFinal = (over: Partial<CombatInput> = {}): CombatPlan => finalizeCombatPlan(mk(over));

const sessionsOf = (p: CombatPlan): CombatSession[] => p.weeksData.flatMap((w) => w.sessions);
const allEx = (p: CombatPlan) => sessionsOf(p).flatMap((s) => s.exercises);
const tonnageOf = (p: CombatPlan, week: number): number =>
  p.weeksData
    .find((w) => w.week === week)!
    .sessions.reduce(
      (s, sess) => s + sess.exercises.reduce((a, e) => a + e.workSets.reduce((x, ws) => x + ws.weight * ws.reps, 0), 0),
      0,
    );
const firstSession = (p: CombatPlan, tag: string): CombatSession => {
  const sess = sessionsOf(p).find((s) => s.sessionTag === tag);
  if (!sess) throw new Error(`нет сессии ${tag} в плане ${p.patternId}`);
  return sess;
};

describe('PRO-8/P1: семантическая роль упражнения — по tier/паттерну, не по индексу', () => {
  it('power = oly/plyo; primary = tier1; core = анти-паттерны/carry; шея/хват — accessory', () => {
    for (const id of ['hang_clean', 'high_pull', 'box_jump', 'broad_jump', 'med_ball_throw', 'med_ball_slam'])
      expect(roleForCombatExercise(id), id).toBe('power');
    for (const id of ['bench_bar', 'squat', 'rdl', 'row_bar', 'pullup', 'ohp', 'trap_bar_dead'])
      expect(roleForCombatExercise(id), id).toBe('primary');
    for (const id of ['deadbug', 'hollow_hold', 'side_plank', 'ab_wheel', 'copenhagen_plank', 'suitcase_carry'])
      expect(roleForCombatExercise(id), id).toBe('core');
    for (const id of [
      'neck_harness_ext',
      'neck_isometric_side',
      'face_pull',
      'plate_pinch',
      'gi_grip_pullup',
      'landmine_rotation',
      'kb_swing',
      'bulgarian_split_heavy',
    ])
      expect(roleForCombatExercise(id), id).toBe('accessory');
  });

  it('в готовом плане ни шея, ни ядро не записаны как primary', () => {
    const p = mkFinal();
    for (const ex of allEx(p)) {
      if (inCombatGroup(ex.id, 'neck') || inCombatGroup(ex.id, 'core_anti') || ex.id === 'suitcase_carry') {
        expect(ex.role, `${ex.id}: шея/ядро не база`).toBe('accessory');
        expect(roleForCombatExercise(ex.id), ex.id).not.toBe('primary');
      }
      // заголовочная роль обязана совпадать с семантической (primary только tier1)
      expect(ex.role === 'primary', `${ex.id} role=${ex.role}`).toBe(roleForCombatExercise(ex.id) === 'primary');
    }
  });

  it('взрывная работа идёт раньше базы и аксессуаров: box_jump/hang_clean первыми', () => {
    const p = mkFinal();
    for (const sess of sessionsOf(p)) {
      const ids = sess.exercises.map((e) => e.id);
      const powerIdx = ids.map((id, i) => ({ r: roleForCombatExercise(id), i })).filter((x) => x.r === 'power');
      const notPowerIdx = ids.map((id, i) => ({ r: roleForCombatExercise(id), i })).filter((x) => x.r !== 'power');
      if (!powerIdx.length || !notPowerIdx.length) continue;
      expect(Math.min(...powerIdx.map((x) => x.i)), `${sess.sessionTag}: power раньше остальных`).toBeLessThan(
        Math.min(...notPowerIdx.map((x) => x.i)),
      );
      const primIdx = ids.map((id, i) => ({ r: roleForCombatExercise(id), i })).filter((x) => x.r === 'primary');
      const accIdx = ids.map((id, i) => ({ r: roleForCombatExercise(id), i })).filter((x) => x.r === 'accessory');
      if (primIdx.length && accIdx.length)
        expect(Math.min(...primIdx.map((x) => x.i)), `${sess.sessionTag}: база раньше аксессуаров`).toBeLessThan(
          Math.min(...accIdx.map((x) => x.i)),
        );
    }
    // full_conditioning: прыжок стоит первым, шея (в т.ч. вставленная unshift) — нет
    const fc = firstSession(p, 'full_conditioning');
    const fcIds = fc.exercises.map((e) => e.id);
    expect(fcIds[0]).toBe('box_jump');
    expect(fcIds.indexOf('box_jump')).toBeLessThan(fcIds.indexOf('neck_harness_ext'));
    // full_power (combat_3b): взятие с виса раньше жима
    const full = firstSession(mk({ patternId: 'combat_3b' }), 'full_power');
    const fullIds = full.exercises.map((e) => e.id);
    expect(fullIds.indexOf('hang_clean')).toBeGreaterThanOrEqual(0);
    expect(fullIds.indexOf('hang_clean')).toBeLessThan(fullIds.indexOf('bench_bar'));
  });
});

describe('PRO-8/P1: pre_exhaust — изоляция перед базой, но роль базы остаётся primary', () => {
  const p = mkFinal({ methodology: 'pre_exhaust', conditioningMode: 'off', weeks: 2 });
  const upper = firstSession(p, 'upper_power');
  const byId = (id: string) => upper.exercises.find((e) => e.id === id);

  it('bench_bar — primary: 4 сета и разминочная лестница (было: 2 сета без ramp)', () => {
    const bench = byId('bench_bar');
    expect(bench, 'bench_bar в верхнем дне').toBeTruthy();
    expect(bench!.role).toBe('primary');
    expect(bench!.sets).toBe(4);
    expect(bench!.workSets.length).toBe(4);
    expect(bench!.warmupSets?.length || 0).toBeGreaterThan(0);
    expect(bench!.restSeconds).toBe(150);
  });

  it('face_pull/шея/хват — accessory без ramp и стоят ПЕРЕД базой (пред-истощение)', () => {
    const face = byId('face_pull');
    expect(face?.role, 'face_pull не база').toBe('accessory');
    expect(face!.warmupSets?.length || 0).toBe(0);
    expect(byId('neck_harness_ext')!.role).toBe('accessory');
    expect(byId('neck_harness_ext')!.warmupSets?.length || 0).toBe(0);
    expect(byId('gi_grip_pullup')!.role).toBe('accessory');
    const ids = upper.exercises.map((e) => e.id);
    expect(ids.indexOf('face_pull')).toBeLessThan(ids.indexOf('bench_bar'));
  });
});

describe('PRO-8/P1: post_exhaust — реальная ветка «база → изоляция той же группы»', () => {
  it('отличается от compound_first и ставит изоляцию сразу за базой', () => {
    const post = mkFinal({ methodology: 'post_exhaust' });
    const plain = mkFinal();
    const differs = sessionsOf(post).some((sess, i) => {
      const other = sessionsOf(plain)[i];
      return sess.exercises.map((e) => e.id).join(',') !== other.exercises.map((e) => e.id).join(',');
    });
    expect(differs, 'post_exhaust не должен быть no-op').toBe(true);

    for (const sess of sessionsOf(post)) {
      for (let i = 0; i < sess.exercises.length; i++) {
        if (sess.exercises[i].role !== 'primary') continue;
        const group = sess.exercises[i].group;
        const later = sess.exercises.slice(i + 1);
        const sameGroupAccessory = later.find((e) => e.role === 'accessory' && e.group === group);
        if (!sameGroupAccessory) continue;
        expect(sess.exercises[i + 1].role, `${sess.sessionTag}: после ${sess.exercises[i].id}`).toBe('accessory');
        expect(sess.exercises[i + 1].group, `${sess.sessionTag}: после ${sess.exercises[i].id}`).toBe(group);
      }
    }
  });
});

describe('PRO-8/P1: durationMin — по факту сетов, а не «упражнений×10+10»', () => {
  const session = (exercises: any[]): CombatSession =>
    ({ day: 1, week: 1, sessionTag: 'upper_power', character: 'тяж', exercises }) as CombatSession;
  const ex = (sets: number, reps: number, rest: number, extra: any = {}) =>
    ({
      id: 'x',
      name: 'x',
      group: 'chest',
      pattern: 'horizontal_push',
      role: 'primary',
      character: 'тяж',
      sets,
      reps: `${reps}`,
      rir: 2,
      weight: 50,
      restSeconds: rest,
      workSets: Array.from({ length: sets }, () => ({ reps, rir: 2, weight: 50, restSeconds: rest, ...extra })),
    }) as any;

  it('Σ(сеты × (reps×3.5с + отдых)) + 8′ разминки', () => {
    // 10 сетов × (5×3.5 + 150) = 1675с = 27.9′ → round 28 + 8 = 36
    expect(recomputeSessionDuration(session([ex(5, 5, 150), ex(5, 5, 150)]))).toBe(36);
    // 4 сета × (5×3.5 + 150) = 670с = 11.2′ → 11 + 8 = 19 → пол 20
    expect(recomputeSessionDuration(session([ex(4, 5, 150)]))).toBe(20);
    // 10 сетов изометрии по 30с + 60с отдых = 900с = 15′ → 23
    expect(recomputeSessionDuration(session([ex(10, 1, 60, { holdSeconds: 30 })]))).toBe(23);
    // 10 сетов = 23–36 мин, а не «60» из старой формулы
    expect(recomputeSessionDuration(session([ex(5, 5, 150), ex(5, 5, 150)]))).not.toBe(60);
  });

  it('в плане durationMin не равен старой формуле и всегда 20–120', () => {
    const p = mkFinal();
    let differsFromOldFormula = false;
    for (const sess of sessionsOf(p)) {
      expect(sess.durationMin, sess.sessionTag).toBeGreaterThanOrEqual(20);
      expect(sess.durationMin, sess.sessionTag).toBeLessThanOrEqual(120);
      if (sess.durationMin !== sess.exercises.length * 10 + 10) differsFromOldFormula = true;
    }
    expect(differsFromOldFormula).toBe(true);
  });

  it('тапер-неделя после трима короче обычной (сеты реально срезаны)', () => {
    const START = '2026-01-05';
    const plan = mkFinal({
      weeks: 6,
      fightDate: '2026-02-15',
      taperWeeks: 1,
      startDate: START,
    });
    const fw = fightWeekIndex('2026-02-15', START, 6);
    const durOf = (week: number) =>
      plan.weeksData.find((w) => w.week === week)!.sessions.reduce((s, sess) => s + (sess.durationMin || 0), 0);
    const taperWeek = plan.weeksData.find((w) => w.week === fw)!;
    expect(taperWeek.taper).toBe(true);
    const normal = Math.max(...plan.weeksData.filter((w) => !w.taper && !w.deload).map((w) => durOf(w.week)));
    expect(durOf(fw), `тапер ${durOf(fw)}′ vs обычная ${normal}′`).toBeLessThan(normal);
    for (const sess of taperWeek.sessions)
      expect(sess.durationMin!).toBeLessThanOrEqual(
        Math.max(...plan.weeksData.map((w) => Math.max(...w.sessions.map((s) => s.durationMin || 0)))),
      );
  });
});

describe('PRO-8/P1: HRV ≠ optimal реально даёт RIR+1 (обещание финализатора)', () => {
  const rirMap = (p: CombatPlan) => {
    const map = new Map<string, number>();
    for (const sess of sessionsOf(p)) for (const e of sess.exercises) map.set(`${sess.sessionTag}|${e.id}`, e.rir);
    return map;
  };

  it('caution: RIR на 1 выше базы; optimal — байт-в-байт как без градации', () => {
    const noGrade = mk({ weeks: 2 });
    const caution = mk({ weeks: 2, hrvGrade: 'caution' } as any);
    const optimal = mk({ weeks: 2, hrvGrade: 'optimal' } as any);
    const baseline = rirMap(noGrade);
    const cautious = rirMap(caution);
    expect(cautious.size).toBeGreaterThan(0);
    for (const [key, baseRir] of baseline) {
      expect(cautious.get(key), `${key}: HRV caution RIR`).toBe(Math.min(4, baseRir + 1));
    }
    for (const [key, baseRir] of baseline) expect(rirMap(optimal).get(key), `${key}: optimal нейтрален`).toBe(baseRir);
  });

  it('финализатор печатает «RIR+1» и план этот RIR действительно несёт (включая автодобавки)', () => {
    const p = mkFinal({ weeks: 2, hrvGrade: 'caution' } as any);
    expect((p.validation?.warnings || []).some((w) => w.startsWith('HRV:') && w.includes('RIR+1'))).toBe(true);
    const plain = mkFinal({ weeks: 2 });
    const baseMap = rirMap(plain);
    for (const sess of sessionsOf(p)) {
      for (const e of sess.exercises) {
        const baseRir = baseMap.get(`${sess.sessionTag}|${e.id}`);
        if (baseRir == null) continue;
        expect(e.rir, `${sess.sessionTag} ${e.id}`).toBe(Math.min(4, baseRir + 1));
        expect(
          e.workSets.every((ws) => ws.rir === e.rir),
          `${e.id}: сеты несут тот же RIR`,
        ).toBe(true);
      }
    }
  });
});

describe('PRO-8/P2: тоннаж — по финальным workSets, после DUP/интенсивов', () => {
  it('dupMode=power_endurance: totalTonnage каждой недели = пересчёт по workSets', () => {
    const p = mk({ weeks: 3, dupMode: 'power_endurance' });
    for (const wk of p.weeksData) expect(wk.totalTonnage, `нед ${wk.week}`).toBe(tonnageOf(p, wk.week));
    const fin = mkFinal({ weeks: 3, dupMode: 'power_endurance' });
    for (const wk of fin.weeksData) expect(wk.totalTonnage, `final нед ${wk.week}`).toBe(tonnageOf(fin, wk.week));
  });

  it('агрегат не устаревший: без DUP тоннаж другой (DUP реально меняет сеты)', () => {
    const withDup = mk({ weeks: 2, dupMode: 'power_endurance' });
    const without = mk({ weeks: 2 });
    expect(withDup.weeksData[0].totalTonnage).not.toBe(without.weeksData[0].totalTonnage);
    expect(withDup.weeksData[0].totalTonnage).toBe(tonnageOf(withDup, 1));
  });
});

describe('PRO-8/P2: DUP держит заголовок и сеты в одном каноне (RIR/отдых)', () => {
  for (const mode of ['power_endurance', 'heavy_light', 'conjugate'] as const) {
    it(`${mode}: workSets.rir === ex.rir и workSets.restSeconds === ex.restSeconds`, () => {
      const p = mkFinal({ weeks: 3, dupMode: mode });
      let checked = 0;
      for (const e of allEx(p)) {
        for (const ws of e.workSets) {
          expect(ws.rir, `${e.id} RIR`).toBe(e.rir);
          expect(ws.restSeconds, `${e.id} отдых`).toBe(e.restSeconds);
          checked++;
        }
      }
      expect(checked).toBeGreaterThan(0);
    });
  }

  it('cluster — осознанное исключение, но заголовок и сеты совпадают и там', () => {
    const p = mkFinal({ weeks: 2, intensityTech: 'cluster' });
    const clusterIds = ['squat', 'bench_bar', 'row_bar', 'trap_bar_dead', 'push_press'];
    const clusters = allEx(p).filter((e) => clusterIds.includes(e.id) && e.workSets.some((ws) => ws.reps === 3));
    expect(clusters.length).toBeGreaterThan(0);
    for (const e of clusters) {
      expect(e.restSeconds).toBe(20);
      for (const ws of e.workSets) {
        expect(ws.restSeconds, e.id).toBe(20);
        expect(ws.rir, e.id).toBe(2);
      }
      expect(e.rir).toBe(2);
    }
  });
});
