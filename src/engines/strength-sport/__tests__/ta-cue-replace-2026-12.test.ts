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
import { basePmFor, variantPmFactor } from '../strength-sport-pool.engine';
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
    expect(next.reps).toBe(old.reps);
    expect(next.rir).toBe(old.rir);
    expect(next.tempo).toBe(old.tempo);
    expect(next.restSeconds).toBe(old.restSeconds);
    expect(next.comment).toBe(old.comment);
    expect(next.workSets.length).toBe(oldSets.length);
    expect(next.sets).toBe(next.workSets.length);
    expect(next.weight).toBe(next.workSets[0].weight);

    for (let i = 0; i < oldSets.length; i++) {
      const os = oldSets[i];
      const ns = next.workSets[i];
      const pct = typeof os.pct === 'number' ? os.pct : 0;
      if (pct > 0) {
        const expected = Math.max(0.5, Math.round((pct / 100) * 160 * 2) / 2);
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
    for (let i = 0; i < old.workSets.length; i++) {
      const os = old.workSets[i];
      const ns = next.workSets[i];
      const pct = typeof os.pct === 'number' && Number.isFinite(os.pct) ? os.pct : 0;
      if (pct > 0) {
        const exact = (pct / 100) * pm * factor;
        const expected = Math.max(0.5, Math.round(exact * 2) / 2);
        expect(ns.weight, `set ${i}`).toBeCloseTo(expected, 6);
        expect(Math.abs(ns.weight - exact), `set ${i} ±0.5`).toBeLessThanOrEqual(0.5 + 1e-9);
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
    expect(next.workSets.map((s) => s.pct)).toEqual(old.workSets.map((s) => s.pct));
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
    expect(next.workSets.map((s) => s.pct)).toEqual(old.workSets.map((s) => s.pct));
    expect(next.weight).toBe(old.workSets[0].weight);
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
