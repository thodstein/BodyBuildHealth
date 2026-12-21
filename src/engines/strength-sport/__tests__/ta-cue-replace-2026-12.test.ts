/**
 * ta-cue-replace-2026-12.test.ts — P1-8: библиотека «ошибка → причина → cue → дрилл»
 * и замена упражнения в плане (движок).
 */
import { describe, expect, it } from 'vitest';
import {
  CUE_LIBRARY,
  CUE_LIBRARY_SOURCE_NOTE,
  TECHNIQUE_ERROR_IDS,
  cueForError,
  cuesAsText,
  listCuesForLift,
  searchCues,
} from '../strength-sport-cue-library.engine';
import {
  findExerciseInPlan,
  replaceExerciseInPlan,
  suggestExerciseAlternatives,
} from '../strength-sport-exercise-replace.engine';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { basePmFor, variantPmFactor, gentleFactor, resolveStrengthSportWeight } from '../strength-sport-pool.engine';
import { pmForWeek } from '../strength-sport-progression';
import type { StrengthSportExercise, StrengthSportInput, StrengthSportPlan } from '../strength-sport.types';

const LIFTS = ['snatch', 'clean', 'jerk', 'squat', 'pull', 'strongman'];
const LEVELS = ['high', 'moderate', 'low', 'very_low', 'expert', 'heuristic'];

describe('P1-8: библиотека «ошибка → причина → cue → дрилл»', () => {
  it('≥20 записей, уникальные id, все поля непустые, evidence валиден', () => {
    expect(CUE_LIBRARY.length).toBeGreaterThanOrEqual(20);
    const ids = CUE_LIBRARY.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(TECHNIQUE_ERROR_IDS).toEqual(ids);
    expect(CUE_LIBRARY_SOURCE_NOTE.trim().length).toBeGreaterThan(10);
    for (const e of CUE_LIBRARY) {
      expect(e.id, e.id).toMatch(/^[a-z0-9_]+$/);
      for (const field of [e.label, e.cause, e.cue, e.source]) {
        expect(field.trim().length, `${e.id} field`).toBeGreaterThan(0);
      }
      expect(e.lifts.length, e.id).toBeGreaterThan(0);
      for (const lift of e.lifts) expect(LIFTS, e.id).toContain(lift);
      expect(e.drills.length, e.id).toBeGreaterThanOrEqual(1);
      expect(e.drills.length, e.id).toBeLessThanOrEqual(3);
      for (const d of e.drills) expect(d.trim().length, e.id).toBeGreaterThan(0);
      expect(e.evidence, e.id).toBeTruthy();
      expect(e.evidence.source.trim().length, e.id).toBeGreaterThan(0);
      expect(e.evidence.design.trim().length, e.id).toBeGreaterThan(0);
      expect(LEVELS, e.id).toContain(e.evidence.level);
      expect(e.evidence.level, e.id).toBe('expert');
    }
  });

  it('покрытие лифтов: ≥3 для рывка, взятия и толчка (и для остальных семейств)', () => {
    for (const lift of ['snatch', 'clean', 'jerk']) {
      expect(listCuesForLift(lift).length, lift).toBeGreaterThanOrEqual(3);
    }
    for (const lift of ['squat', 'pull', 'strongman']) {
      expect(listCuesForLift(lift).length, lift).toBeGreaterThanOrEqual(3);
    }
  });

  it('listCuesForLift фильтрует по лифту', () => {
    const snatch = listCuesForLift('snatch');
    expect(snatch.length).toBeGreaterThanOrEqual(3);
    for (const e of snatch) expect(e.lifts).toContain('snatch');
    expect(listCuesForLift('unknown')).toEqual([]);
    expect(listCuesForLift('')).toEqual([]);
    expect(listCuesForLift(' SNATCH ')).toEqual(snatch);
  });

  it('cueForError находит по id (без учёта регистра) и молчит на неизвестном', () => {
    const known = CUE_LIBRARY[0];
    expect(cueForError(known.id)).toBe(known);
    expect(cueForError(known.id.toUpperCase())).toBe(known);
    expect(cueForError('unknown_error_xyz')).toBeNull();
    expect(cueForError('')).toBeNull();
    expect(cueForError(null)).toBeNull();
    expect(cueForError(undefined)).toBeNull();
  });

  it('searchCues ищет по label/cue/cause/drills и требует ≥2 символов', () => {
    const russian = searchCues('рыв');
    expect(russian.length).toBeGreaterThanOrEqual(1);
    expect(searchCues('РЫВ').length).toBe(russian.length);
    expect(searchCues('shrug').length).toBeGreaterThanOrEqual(1);
    expect(searchCues('a')).toEqual([]);
    expect(searchCues(' ')).toEqual([]);
    expect(searchCues('')).toEqual([]);
    expect(searchCues(' x ')).toEqual([]);
  });

  it('cuesAsText содержит ошибку, причину, cue, дриллы и источник', () => {
    const entry = CUE_LIBRARY[0];
    const text = cuesAsText(entry);
    expect(text).toContain(`Ошибка: ${entry.label}`);
    expect(text).toContain(`Причина: ${entry.cause}`);
    expect(text).toContain(`Cue: ${entry.cue}`);
    expect(text).toContain(`Дриллы: ${entry.drills[0]}`);
    expect(text).toContain(`Источник: ${entry.source}`);
  });
});

const INPUT: StrengthSportInput = {
  mode: 'weightlifting',
  goal: 'strength',
  level: 'intermediate',
  weeks: 2,
  daysPerWeek: 3,
  workMax: { snatch: 100, cleanJerk: 120, backSquat: 160, deadlift: 150, overheadPress: 60 },
};

function makePlan(): StrengthSportPlan {
  return buildStrengthSportPlan(INPUT);
}

interface Slot {
  week: number;
  day: number;
  ex: StrengthSportExercise;
}

function allSlots(plan: StrengthSportPlan): Slot[] {
  const out: Slot[] = [];
  for (const w of plan.weeksData) {
    for (const s of w.sessions) {
      for (const ex of s.exercises) out.push({ week: w.week, day: s.day, ex });
    }
  }
  return out;
}

function findTarget(plan: StrengthSportPlan, excludeId = 'back_squat'): Slot {
  const hit = allSlots(plan).find(
    ({ week, day, ex }) =>
      ex.id !== excludeId &&
      ex.pattern !== 'carry' &&
      ex.workSets.length > 0 &&
      ex.workSets.some((ws) => typeof ws.pct === 'number' && ws.pct > 0) &&
      plan.weeksData
        .find((w) => w.week === week)!
        .sessions.find((s) => s.day === day)!
        .exercises.filter((e) => e.id === ex.id).length === 1,
  );
  expect(hit, 'в плане должно найтись упражнение с pct>0').toBeTruthy();
  return hit!;
}

function replacedAt(res: { plan?: StrengthSportPlan }, plan: StrengthSportPlan, slot: Slot): StrengthSportExercise {
  const oldSession = plan.weeksData.find((w) => w.week === slot.week)!.sessions.find((s) => s.day === slot.day)!;
  const idx = oldSession.exercises.indexOf(slot.ex);
  const newSession = res.plan!.weeksData.find((w) => w.week === slot.week)!.sessions.find((s) => s.day === slot.day)!;
  return newSession.exercises[idx];
}

describe('P1-8: замена упражнения в плане', () => {
  it('findExerciseInPlan находит упражнение и возвращает null вне плана', () => {
    const plan = makePlan();
    const slot = findTarget(plan);
    const loc = { week: slot.week, day: slot.day, exerciseId: slot.ex.id };
    expect(findExerciseInPlan(plan, loc)).toBe(slot.ex);
    expect(findExerciseInPlan(plan, { ...loc, week: 99 })).toBeNull();
    expect(findExerciseInPlan(plan, { ...loc, day: 99 })).toBeNull();
    expect(findExerciseInPlan(plan, { ...loc, exerciseId: 'nope_xyz' })).toBeNull();
    expect(findExerciseInPlan(null, loc)).toBeNull();
    expect(findExerciseInPlan(undefined, loc)).toBeNull();
  });

  it('замена на лифт с ПМ пересчитывает веса по pct, сохраняет инварианты и не мутирует вход', () => {
    const plan = makePlan();
    const slot = findTarget(plan, 'back_squat');
    const loc = { week: slot.week, day: slot.day, exerciseId: slot.ex.id };
    const old = slot.ex;
    const oldSets = old.workSets.map((s) => ({ ...s }));
    const before = JSON.stringify(plan);

    const res = replaceExerciseInPlan(plan, loc, { id: 'back_squat', name: 'Присед со штангой' });

    expect(JSON.stringify(plan)).toBe(before);
    expect(res.ok).toBe(true);
    expect(res.error).toBeUndefined();
    expect(res.pmBasis).toBe('replaced_pm');
    expect(res.plan).toBeTruthy();
    expect(res.plan).not.toBe(plan);
    expect(old.workSets).toEqual(oldSets);

    const next = replacedAt(res, plan, slot);
    expect(next).not.toBe(old);
    expect(next.id).toBe('back_squat');
    expect(next.name).toBe('Присед со штангой');
    expect(next.group).toBe(old.group);
    expect(next.pattern).toBe(old.pattern);
    expect(next.role).toBe(old.role);
    expect(next.character).toBe(old.character);
    expect(next.sets).toBe(old.sets);
    // Волна 15: reps/rir/weight синхронизируются с workSets через syncExerciseFromSets.
    const repsList = oldSets.map((s) => Math.round(Number(s.reps) || 0));
    const expReps =
      Math.min(...repsList) === Math.max(...repsList)
        ? String(repsList[0])
        : `${Math.min(...repsList)}-${Math.max(...repsList)}`;
    expect(next.reps).toBe(expReps);
    const rirList = oldSets.map((s) => Number(s.rir)).filter((v) => Number.isFinite(v));
    expect(next.rir).toBe(Math.min(...rirList));
    expect(next.tempo).toBe(old.tempo);
    expect(next.restSeconds).toBe(old.restSeconds);
    expect(next.comment).toBeUndefined(); // старый comment не наследуется
    expect(next.workSets.length).toBe(oldSets.length);
    expect(next.sets).toBe(next.workSets.length);
    expect(next.weight).toBe(Math.max(...next.workSets.map((s) => Number(s.weight))));

    const snap: any = plan.inputSnapshot || {};
    const base = basePmFor('back_squat', plan.workMax || {}) * variantPmFactor('back_squat');
    const weekPm = pmForWeek(
      base,
      slot.week,
      { ...snap, weeks: plan.weeks, level: snap.level ?? plan.level, goal: snap.goal ?? plan.goal } as any,
      'back_squat',
    );
    for (let i = 0; i < oldSets.length; i++) {
      const os = oldSets[i];
      const ns = next.workSets[i];
      const pct = typeof os.pct === 'number' ? os.pct : 0;
      if (pct > 0) {
        // Округление builder — 2.5 кг (было 0.5 кг в первой версии замены).
        const expected = Math.round((weekPm * pct) / 100 / 2.5) * 2.5;
        expect(ns.weight, `set ${i}`).toBeCloseTo(expected, 6);
        expect(ns.pct).toBe(os.pct);
      } else {
        expect(ns.weight).toBe(os.weight);
      }
      expect(ns.reps).toBe(os.reps);
      expect(ns.rir).toBe(os.rir);
      expect(ns.tempo).toBe(os.tempo);
      expect(ns.restSeconds).toBe(os.restSeconds);
      expect(ns.distanceM).toBe(os.distanceM);
      expect(ns.timeCapS).toBe(os.timeCapS);
    }
  });

  it('замена на pause_squat: вес = pct/100 * basePmFor * variantPmFactor(0.9), без warning «ПМ не найден»', () => {
    const plan = makePlan();
    const slot = findTarget(plan);
    const loc = { week: slot.week, day: slot.day, exerciseId: slot.ex.id };
    const old = slot.ex;
    const before = JSON.stringify(plan);
    const pm = basePmFor('pause_squat', plan.workMax || {});
    const factor = variantPmFactor('pause_squat');
    expect(factor).toBe(0.9);
    expect(pm).toBeGreaterThan(0);

    const res = replaceExerciseInPlan(plan, loc, { id: 'pause_squat', name: 'Присед с паузой' });

    expect(JSON.stringify(plan)).toBe(before);
    expect(res.ok).toBe(true);
    expect(res.pmBasis).toBe('replaced_pm');
    expect(res.warnings.some((w) => w.includes('не найден'))).toBe(false);

    const next = replacedAt(res, plan, slot);
    expect(next.id).toBe('pause_squat');
    expect(next.sets).toBe(next.workSets.length);
    const snap: any = plan.inputSnapshot || {};
    const baseWithVariant = pm * factor;
    const weekPm = pmForWeek(
      baseWithVariant,
      slot.week,
      { ...snap, weeks: plan.weeks, level: snap.level ?? plan.level, goal: snap.goal ?? plan.goal } as any,
      'pause_squat',
    );
    for (let i = 0; i < old.workSets.length; i++) {
      const os = old.workSets[i];
      const ns = next.workSets[i];
      const pct = typeof os.pct === 'number' && Number.isFinite(os.pct) ? os.pct : 0;
      if (pct > 0) {
        const exact = (pct / 100) * weekPm;
        // Округление builder — 2.5 кг (допуск ±1.25).
        const expected = Math.round(exact / 2.5) * 2.5;
        expect(ns.weight, `set ${i}`).toBeCloseTo(expected, 6);
        expect(Math.abs(ns.weight - exact), `set ${i} ±1.25`).toBeLessThanOrEqual(1.25 + 1e-9);
        expect(ns.pct).toBe(os.pct);
      } else {
        expect(ns.weight).toBe(os.weight);
      }
    }
  });

  it('известный лифт без ПМ (placeholder) → вес сохранён, warning про placeholder, pmBasis=kept', () => {
    const plan = makePlan();
    const slot = findTarget(plan);
    const loc = { week: slot.week, day: slot.day, exerciseId: slot.ex.id };
    const old = slot.ex;
    const partialPlan: StrengthSportPlan = { ...plan, workMax: { snatch: 100 } };
    const before = JSON.stringify(partialPlan);

    const res = replaceExerciseInPlan(partialPlan, loc, { id: 'back_squat', name: 'Присед со штангой' });

    expect(JSON.stringify(partialPlan)).toBe(before);
    expect(res.ok).toBe(true);
    expect(res.pmBasis).toBe('kept');
    expect(res.warnings).toContain(
      'ПМ для «Присед со штангой» не найден (placeholder) — вес оставлен как был, проверьте вручную',
    );
    const next = replacedAt(res, plan, slot);
    expect(next.workSets.map((s) => s.weight)).toEqual(old.workSets.map((s) => s.weight));
    // Волна 13: вес оставлен (placeholder) — чужой pct старого упражнения очищен.
    old.workSets.forEach((os, i) => {
      if ((os.pct ?? 0) > 0) expect(next.workSets[i].pct, `set ${i}`).toBeUndefined();
      else expect(next.workSets[i].pct).toBe(os.pct);
    });
  });

  it('пустые workSets при sets=3 → синтезируются 3 сета, sets === workSets.length, warmupSets не переносятся', () => {
    const plan = makePlan();
    const slot = findTarget(plan);
    slot.ex.workSets = [];
    slot.ex.sets = 3;
    slot.ex.warmupSets = [{ reps: 5, rir: 3, weight: 40, pct: 0 }];
    const loc = { week: slot.week, day: slot.day, exerciseId: slot.ex.id };
    const oldWeight = slot.ex.weight;
    const before = JSON.stringify(plan);

    const res = replaceExerciseInPlan(plan, loc, { id: 'back_squat', name: 'Присед со штангой' });

    expect(JSON.stringify(plan)).toBe(before);
    expect(res.ok).toBe(true);
    const next = replacedAt(res, plan, slot);
    expect(next.workSets).toHaveLength(3);
    expect(next.sets).toBe(3);
    expect(next.sets).toBe(next.workSets.length);
    expect('warmupSets' in next).toBe(false);
    expect(next.warmupSets).toBeUndefined();
    // pct у синтезированных сетов 0 → вес остаётся прежним
    expect(next.workSets.every((s) => s.weight === oldWeight)).toBe(true);
    expect(next.weight).toBe(oldWeight);
  });

  it('без ПМ для нового id вес сохраняется, есть предупреждение про ПМ, pmBasis=kept', () => {
    const plan = makePlan();
    const slot = findTarget(plan, 'unknown_ex');
    const loc = { week: slot.week, day: slot.day, exerciseId: slot.ex.id };
    const old = slot.ex;
    const before = JSON.stringify(plan);

    const res = replaceExerciseInPlan(plan, loc, { id: 'unknown_ex', name: 'Неизвестное упражнение' });

    expect(JSON.stringify(plan)).toBe(before);
    expect(res.ok).toBe(true);
    expect(res.pmBasis).toBe('kept');
    expect(res.warnings.some((w) => w.includes('ПМ'))).toBe(true);

    const next = replacedAt(res, plan, slot);
    expect(next.id).toBe('unknown_ex');
    expect(next.name).toBe('Неизвестное упражнение');
    expect(next.workSets.length).toBe(old.workSets.length);
    expect(next.workSets.map((s) => s.weight)).toEqual(old.workSets.map((s) => s.weight));
    // Волна 13: неизвестный id — вес оставлен, чужой pct очищен.
    old.workSets.forEach((os, i) => {
      if ((os.pct ?? 0) > 0) expect(next.workSets[i].pct, `set ${i}`).toBeUndefined();
      else expect(next.workSets[i].pct).toBe(os.pct);
    });
    expect(next.weight).toBe(old.workSets[0].weight);
  });

  it('Волна 13 р3: замена на bodyweight pullup → вес 0, pct очищен, без warning про ПМ/placeholder', () => {
    const plan = makePlan();
    const slot = findTarget(plan, 'pullup');
    const loc = { week: slot.week, day: slot.day, exerciseId: slot.ex.id };
    const old = slot.ex;
    expect(old.workSets.some((ws) => (ws.pct ?? 0) > 0 && ws.weight > 0)).toBe(true);
    const before = JSON.stringify(plan);

    const res = replaceExerciseInPlan(plan, loc, { id: 'pullup', name: 'Подтягивания' });

    expect(JSON.stringify(plan)).toBe(before);
    expect(res.ok).toBe(true);
    expect(res.pmBasis).toBe('kept');
    expect(res.warnings.some((w) => /ПМ|placeholder|не найден/i.test(w))).toBe(false);
    const next = replacedAt(res, plan, slot);
    expect(next.id).toBe('pullup');
    expect(next.weight).toBe(0);
    expect(next.workSets.length).toBe(old.workSets.length);
    for (const ws of next.workSets) {
      expect(ws.weight).toBe(0);
      expect(ws.pct).toBeUndefined();
    }
    // Альтернативы для готового bodyweight-упражнения остаются непустыми и не включают само упражнение.
    const alts = suggestExerciseAlternatives({ id: 'pullup', name: 'Подтягивания', group: 'back', pattern: 'pull' });
    expect(alts.length).toBeGreaterThan(0);
    expect(alts.some((a) => a.id === 'pullup')).toBe(false);
  });

  it('Волна 13 р3: циклический bulgarian_split с bodyweight:true → вес 0, pct очищен, без placeholder', () => {
    const plan = buildSSCyclePlan(
      'ss-sm-base-12',
      {
        mode: 'strongman',
        goal: 'strength',
        level: 'intermediate',
        weeks: 12,
        daysPerWeek: 4,
        workMax: { backSquat: 160, deadlift: 200, overheadPress: 80, logPress: 90, yokeWalk: 220, farmersWalk: 140 },
        equipment: ['barbell', 'other'],
      } as any,
      { cycleMode: 'faithful' },
    );
    // Нед.8 (волна 4 = делод-волна): bulgarian_split в шаблоне помечен bodyweight:true.
    const week8 = plan.weeksData.find((w) => w.week === 8)!;
    let slot: Slot | null = null;
    for (const sess of week8.sessions) {
      const ex = sess.exercises.find(
        (e) => e.id !== 'bulgarian_split' && e.workSets.some((ws) => (ws.pct ?? 0) > 0 && ws.weight > 0),
      );
      if (ex) {
        slot = { week: 8, day: sess.day, ex };
        break;
      }
    }
    expect(slot).toBeTruthy();
    const old = slot!.ex;
    const res = replaceExerciseInPlan(
      plan,
      { week: 8, day: slot!.day, exerciseId: old.id },
      { id: 'bulgarian_split', name: 'Болгарский сплит' },
    );
    expect(res.ok).toBe(true);
    expect(res.pmBasis).toBe('kept');
    expect(res.warnings.some((w) => /ПМ|placeholder|не найден/i.test(w))).toBe(false);
    const next = replacedAt(res, plan, slot!);
    expect(next.id).toBe('bulgarian_split');
    expect(next.weight).toBe(0);
    expect(next.workSets.length).toBe(old.workSets.length);
    for (const ws of next.workSets) {
      expect(ws.weight).toBe(0);
      expect(ws.pct).toBeUndefined();
    }
  });

  it('Волна 13: back_squat→front_squat в неделе 6 — вес по недельной прогрессии, totalTonnage пересчитан', () => {
    const plan = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 8,
      daysPerWeek: 3,
      workMax: { snatch: 100, cleanJerk: 125, backSquat: 200, frontSquat: 170, deadlift: 200, overheadPress: 70 },
      favoriteExercises: ['back_squat'],
      startDate: '2026-11-02',
    } as any);
    let found: { session: any; ex: StrengthSportExercise } | null = null;
    const week6 = plan.weeksData.find((w) => w.week === 6)!;
    for (const sess of week6.sessions) {
      const ex = sess.exercises.find((e) => e.id === 'back_squat');
      if (ex) {
        found = { session: sess, ex };
        break;
      }
    }
    expect(found).toBeTruthy();
    const oldEx = found!.ex;
    const pct = oldEx.workSets[0].pct!;
    expect(pct).toBeGreaterThan(0);
    const snap: any = plan.inputSnapshot || {};
    const base = basePmFor('front_squat', plan.workMax || {}) * variantPmFactor('front_squat');
    const weekPm = pmForWeek(
      base,
      6,
      { ...snap, weeks: plan.weeks, level: snap.level ?? plan.level, goal: snap.goal ?? plan.goal } as any,
      'front_squat',
    );
    const expectedW = Math.round((weekPm * pct) / 100 / 2.5) * 2.5;
    const noProgW = Math.round((base * pct) / 100 / 2.5) * 2.5;
    expect(expectedW).toBeGreaterThan(noProgW); // недельная прогрессия реально учтена

    const before = JSON.stringify(plan);
    const res = replaceExerciseInPlan(
      plan,
      { week: 6, day: found!.session.day, exerciseId: 'back_squat' },
      { id: 'front_squat', name: 'Фронтальный присед' },
    );
    expect(JSON.stringify(plan)).toBe(before);
    expect(res.ok).toBe(true);
    expect(res.plan).toBeTruthy();
    const nextWeek = res.plan!.weeksData.find((w) => w.week === 6)!;
    const nextSession = nextWeek.sessions.find((s) => s.day === found!.session.day)!;
    const nextEx = nextSession.exercises.find((e) => e.id === 'front_squat')!;
    expect(nextEx).toBeTruthy();
    expect(nextEx.workSets[0].weight).toBeCloseTo(expectedW, 6);
    expect(nextEx.workSets[0].pct).toBe(pct);
    // Недельные суммы пересчитаны по фактическим workSets.
    const beforeTon = plan.weeksData.find((w) => w.week === 6)!.totalTonnage || 0;
    expect(nextWeek.totalSets).toBe(week6.totalSets);
    expect(nextWeek.totalTonnage).not.toBe(beforeTon);
    const sum = nextWeek.sessions.reduce(
      (a, s) => a + s.exercises.reduce((x, e) => x + e.workSets.reduce((y, ws) => y + ws.weight * ws.reps, 0), 0),
      0,
    );
    expect(nextWeek.totalTonnage).toBeCloseTo(sum, 6);
  });

  it('Волна 13: замена на id вне SS_EX_META (plate_pinch_hold) — вес сохранён, чужой pct очищен', () => {
    const plan = makePlan();
    const slot = findTarget(plan, 'plate_pinch');
    const old = slot.ex;
    const res = replaceExerciseInPlan(
      plan,
      { week: slot.week, day: slot.day, exerciseId: slot.ex.id },
      { id: 'plate_pinch_hold', name: 'Щипковый хват блинов (удержание)' },
    );
    expect(res.ok).toBe(true);
    expect(res.pmBasis).toBe('kept');
    const next = replacedAt(res, plan, slot);
    expect(next.workSets.map((s) => s.weight)).toEqual(old.workSets.map((s) => s.weight));
    old.workSets.forEach((os, i) => {
      if ((os.pct ?? 0) > 0) expect(next.workSets[i].pct, `set ${i}`).toBeUndefined();
    });
  });

  it('замена на другой паттерн/группу даёт предупреждение и применяет поля', () => {
    const plan = makePlan();
    const slot = findTarget(plan, 'unknown_ex');
    const loc = { week: slot.week, day: slot.day, exerciseId: slot.ex.id };
    const res = replaceExerciseInPlan(plan, loc, {
      id: 'unknown_ex',
      name: 'Другой паттерн',
      group: 'test_group',
      pattern: 'carry',
    });
    expect(res.ok).toBe(true);
    expect(res.warnings.some((w) => w.includes('Замена на другой паттерн'))).toBe(true);
    expect(res.warnings.some((w) => w.includes(`(${slot.ex.pattern} → carry)`))).toBe(true);
    const next = replacedAt(res, plan, slot);
    expect(next.group).toBe('test_group');
    expect(next.pattern).toBe('carry');
  });

  it('ошибки: несуществующая локация, пустые id/name, тот же id', () => {
    const plan = makePlan();
    const slot = findTarget(plan);
    const loc = { week: slot.week, day: slot.day, exerciseId: slot.ex.id };
    const valid = { id: 'back_squat', name: 'Присед со штангой' };

    const notFound = replaceExerciseInPlan(plan, { ...loc, week: 99 }, valid);
    expect(notFound.ok).toBe(false);
    expect(notFound.error).toBe('Упражнение/сессия не найдены в плане');
    expect(notFound.plan).toBeUndefined();

    expect(replaceExerciseInPlan(plan, { ...loc, day: 99 }, valid).ok).toBe(false);
    expect(replaceExerciseInPlan(plan, { ...loc, exerciseId: 'missing_ex' }, valid).ok).toBe(false);

    const emptyId = replaceExerciseInPlan(plan, loc, { id: '   ', name: 'Присед' });
    expect(emptyId.ok).toBe(false);
    expect(emptyId.error?.trim().length).toBeGreaterThan(0);

    const emptyName = replaceExerciseInPlan(plan, loc, { id: 'back_squat', name: '' });
    expect(emptyName.ok).toBe(false);
    expect(emptyName.error?.trim().length).toBeGreaterThan(0);

    const sameId = replaceExerciseInPlan(plan, loc, { id: slot.ex.id, name: slot.ex.name });
    expect(sameId.ok).toBe(false);
    expect(sameId.error?.trim().length).toBeGreaterThan(0);
  });

  it('suggestExerciseAlternatives: ≥1 вариант, без самого id и дублей', () => {
    const plan = makePlan();
    const picks: StrengthSportExercise[] = [];
    for (const s of allSlots(plan)) {
      if (!picks.some((p) => p.id === s.ex.id)) picks.push(s.ex);
    }
    expect(picks.length).toBeGreaterThanOrEqual(2);
    for (const ex of picks.slice(0, 6)) {
      const alts = suggestExerciseAlternatives(ex);
      expect(alts.length, ex.id).toBeGreaterThanOrEqual(1);
      const ids = alts.map((a) => a.id);
      expect(new Set(ids).size, ex.id).toBe(ids.length);
      for (const a of alts) {
        expect(a.id, ex.id).not.toBe(ex.id);
        expect(a.name.trim().length, ex.id).toBeGreaterThan(0);
      }
    }

    const squatAlts = suggestExerciseAlternatives({
      id: 'back_squat',
      name: 'Присед со штангой',
      group: 'legs',
      pattern: 'squat',
    });
    expect(squatAlts.map((a) => a.id)).not.toContain('back_squat');
    expect(squatAlts.some((a) => ['front_squat', 'pause_squat', 'tempo_squat', 'hack_squat'].includes(a.id))).toBe(
      true,
    );

    const odd = suggestExerciseAlternatives({
      id: 'totally_unknown_ex',
      name: 'X',
      group: 'none',
      pattern: 'none',
    });
    expect(odd.length).toBeGreaterThanOrEqual(1);
    expect(odd.every((a) => a.id !== 'totally_unknown_ex')).toBe(true);
  });
});

describe('Волна 13: вес замены = резолверу builder (фолбэк/female/травмы/faithful-цикл)', () => {
  function slotFor(plan: StrengthSportPlan, predicate: (ex: StrengthSportExercise, week: number) => boolean): Slot {
    const hit = allSlots(plan).find(
      ({ week, ex }) => ex.workSets.some((ws) => (ws.pct ?? 0) > 0) && predicate(ex, week),
    );
    expect(hit, 'подходящий слот не найден').toBeTruthy();
    return hit!;
  }

  function replaceAndWeights(
    plan: StrengthSportPlan,
    slot: Slot,
    newId: string,
    newName: string,
    expectedForSet: (pct: number, setIndex: number) => number,
  ) {
    const res = replaceExerciseInPlan(
      plan,
      { week: slot.week, day: slot.day, exerciseId: slot.ex.id },
      { id: newId, name: newName },
    );
    expect(res.ok).toBe(true);
    expect(res.pmBasis).toBe('replaced_pm');
    const next = replacedAt(res, plan, slot);
    expect(next.id).toBe(newId);
    next.workSets.forEach((ws, i) => {
      const pct = ws.pct ?? 0;
      expect(pct).toBeGreaterThan(0);
      expect(ws.weight, `${newId} set ${i}`).toBe(expectedForSet(pct, i));
    });
    return next;
  }

  it('strongman без спец-оборудования: замена на yoke_walk = builder (×0.73)', () => {
    const input: StrengthSportInput = {
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 3,
      workMax: { backSquat: 180, deadlift: 220, logPress: 100, overheadPress: 80, yokeWalk: 240 },
      equipment: ['barbell'],
      conditioningDay: false,
    } as any;
    const plan = buildStrengthSportPlan(input);
    const slot = slotFor(plan, (ex) => ex.id !== 'yoke_walk');
    const base = basePmFor('yoke_walk', plan.workMax) * variantPmFactor('yoke_walk');
    const snap: any = plan.inputSnapshot || {};
    const weekPm = pmForWeek(
      base,
      slot.week,
      { ...snap, weeks: plan.weeks, level: snap.level ?? plan.level, goal: snap.goal ?? plan.goal } as any,
      'yoke_walk',
    );
    replaceAndWeights(plan, slot, 'yoke_walk', 'Йок', (pct) => {
      const raw = Math.round((weekPm * pct) / 100 / 2.5) * 2.5;
      return Math.round((raw * 0.73) / 2.5) * 2.5;
    });
  });

  it('травма колена: замена на back_squat = builder (gentleFactor ×0.6)', () => {
    const injuries = [{ location: 'knee' }];
    const input: StrengthSportInput = {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: { snatch: 100, cleanJerk: 120, backSquat: 160, deadlift: 150, overheadPress: 60 },
      injuries,
      equipment: ['barbell', 'other'],
    } as any;
    expect(gentleFactor('back_squat', injuries)).toBe(0.6);
    const plan = buildStrengthSportPlan(input);
    const slot = slotFor(plan, (ex) => ex.id !== 'back_squat' && gentleFactor(ex.id, injuries) === 1);
    const base = basePmFor('back_squat', plan.workMax) * variantPmFactor('back_squat');
    const snap: any = plan.inputSnapshot || {};
    const weekPm = pmForWeek(
      base,
      slot.week,
      { ...snap, weeks: plan.weeks, level: snap.level ?? plan.level, goal: snap.goal ?? plan.goal } as any,
      'back_squat',
    );
    replaceAndWeights(plan, slot, 'back_squat', 'Присед со штангой', (pct) => {
      const raw = Math.round((weekPm * pct) / 100 / 2.5) * 2.5;
      return Math.round((raw * 0.6) / 2.5) * 2.5;
    });
  });

  it('female: clean_and_jerk без жимового ×0.88, carry ×0.90 — как builder', () => {
    const input: StrengthSportInput = {
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: { backSquat: 160, deadlift: 200, cleanJerk: 110, overheadPress: 60, yokeWalk: 220, farmersWalk: 120 },
      sex: 'female',
      equipment: ['barbell', 'other'],
      conditioningDay: false,
    } as any;
    const plan = buildStrengthSportPlan(input);
    const snap: any = plan.inputSnapshot || {};
    const ctx = { ...snap, weeks: plan.weeks, level: snap.level ?? plan.level, goal: snap.goal ?? plan.goal } as any;
    const slotCj = slotFor(plan, (ex) => ex.id !== 'clean_and_jerk');
    const cjWeekPm = pmForWeek(basePmFor('clean_and_jerk', plan.workMax), slotCj.week, ctx, 'clean_and_jerk');
    replaceAndWeights(
      plan,
      slotCj,
      'clean_and_jerk',
      'Толчок классический',
      (pct) => Math.round((cjWeekPm * pct) / 100 / 2.5) * 2.5,
    );
    const slotCarry = slotFor(plan, (ex) => ex.id !== 'yoke_walk');
    const carryBase = basePmFor('yoke_walk', plan.workMax) * variantPmFactor('yoke_walk');
    const carryWeekPm = pmForWeek(carryBase, slotCarry.week, ctx, 'yoke_walk');
    replaceAndWeights(plan, slotCarry, 'yoke_walk', 'Йок', (pct) => {
      const raw = Math.round((carryWeekPm * pct) / 100 / 2.5) * 2.5;
      return Math.round((raw * 0.9) / 2.5) * 2.5; // female carry
    });
    // Резолвер builder и formula agree для female-carry; clean_and_jerk не получает ×0.88.
    expect(resolveStrengthSportWeight('yoke_walk', { ...ctx, workMax: plan.workMax }, 0.75, slotCarry.week)).toBe(
      Math.round(
        (Math.round((pmForWeek(carryBase, slotCarry.week, ctx, 'yoke_walk') * 0.75) / 2.5) * 2.5 * 0.9) / 2.5,
      ) * 2.5,
    );
  });

  it('faithful-цикл ss-sm-531-4: замена на back_squat = TM 90% без прогрессии; ex.base/baseMult учтены', () => {
    const wm = {
      backSquat: 160,
      deadlift: 200,
      overheadPress: 80,
      logPress: 90,
      yokeWalk: 300,
      farmersWalk: 120,
      atlasStone: 120,
    } as any;
    const input: any = {
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 4,
      workMax: wm,
      equipment: ['barbell', 'other'],
    };
    const plan = buildSSCyclePlan('ss-sm-531-4', input, { cycleMode: 'faithful' });
    // Нед.4 (делод цикла): old ohp 40/50/60% → back_squat от TM = 160×0.9=144, без pmForWeek.
    const week4 = plan.weeksData.find((w) => w.week === 4)!;
    const day4 = week4.sessions.find((s) => s.exercises.some((e) => e.id === 'ohp'))!;
    const ohp = day4.exercises.find((e) => e.id === 'ohp')!;
    const tm = 160 * 0.9;
    const nextBs = replaceAndWeights(
      plan,
      { week: 4, day: day4.day, ex: ohp },
      'back_squat',
      'Присед со штангой',
      (pct) => Math.round((tm * pct) / 100 / 2.5) * 2.5,
    );
    // builder-прогрессия дала бы другой вес (не faithful)
    const snap: any = plan.inputSnapshot || {};
    const progPm = pmForWeek(
      tm,
      4,
      { ...snap, weeks: 4, level: snap.level ?? plan.level, goal: snap.goal ?? plan.goal } as any,
      'back_squat',
    );
    const firstPct = nextBs.workSets[0].pct ?? 0;
    const progW = Math.round((progPm * firstPct) / 100 / 2.5) * 2.5;
    expect(progW).not.toBe(nextBs.workSets[0].weight);
    expect(nextBs.workSets[0].pct).toBe(firstPct);

    // ex.base/baseMult из шаблона: row_bar (base: deadlift, baseMult: 1) — от становой × TM 0.9.
    const week1 = plan.weeksData.find((w) => w.week === 1)!;
    const dayDeadlift = week1.sessions.find((s) => s.exercises.some((e) => e.id === 'deadlift'))!;
    const deadlift = dayDeadlift.exercises.find((e) => e.id === 'deadlift')!;
    const rowTm = wm.deadlift * 0.9;
    replaceAndWeights(
      plan,
      { week: 1, day: dayDeadlift.day, ex: deadlift },
      'row_bar',
      'Тяга в наклоне',
      (pct) => Math.round((rowTm * pct) / 100 / 2.5) * 2.5,
    );
  });

  it('weightlifting неделя 6: замена front_squat = builder (недельная прогрессия pmForWeek)', () => {
    const plan = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 8,
      daysPerWeek: 3,
      workMax: { snatch: 100, cleanJerk: 125, backSquat: 200, frontSquat: 170, deadlift: 200, overheadPress: 70 },
      favoriteExercises: ['back_squat'],
      startDate: '2026-11-02',
      equipment: ['barbell', 'other'],
    } as any);
    const week6 = plan.weeksData.find((w) => w.week === 6)!;
    const session = week6.sessions.find((s) => s.exercises.some((e) => e.id === 'back_squat'))!;
    const oldEx = session.exercises.find((e) => e.id === 'back_squat')!;
    const snap: any = plan.inputSnapshot || {};
    const ctx = { ...snap, weeks: plan.weeks, level: snap.level ?? plan.level, goal: snap.goal ?? plan.goal } as any;
    const base = basePmFor('front_squat', plan.workMax) * variantPmFactor('front_squat');
    const weekPm = pmForWeek(base, 6, ctx, 'front_squat');
    replaceAndWeights(
      plan,
      { week: 6, day: session.day, ex: oldEx },
      'front_squat',
      'Фронтальный присед',
      (pct) => Math.round((weekPm * pct) / 100 / 2.5) * 2.5,
    );
  });
});
