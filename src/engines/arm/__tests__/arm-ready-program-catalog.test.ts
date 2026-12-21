import { describe, expect, it } from 'vitest';
import {
  ARM_READY_PROGRAMS,
  ARM_READY_PROGRAMS_ARMLIFTING,
  ARM_READY_PROGRAMS_ARMWRESTLING,
  ARM_READY_PROGRAMS_HYBRID,
  ARM_READY_PROGRAMS_SPECIAL,
  ARM_READY_PROGRAM_SEGMENT_COUNTS,
  validateArmReadyProgramCatalog,
} from '../arm-ready-programs';
import type { ArmReadyProgram } from '../arm-ready-program.types';
import { ARM_EXERCISES } from '../../../core/exercise-catalog-arm';
import { TAG_MUSCLES_ARM } from '../arm-day-types';
import { armExerciseAllowedForProfile } from '../arm-gym-profiles';

const CATALOG_IDS = new Set(ARM_EXERCISES.map((e) => e.id));
const VALID_TAGS = new Set(Object.keys(TAG_MUSCLES_ARM));

describe('ARM ready programs — каталог ≥64', () => {
  it('содержит ровно 28 армрестлинг + 22 армлифтинг + 8 гибрид + 6 special', () => {
    expect(ARM_READY_PROGRAMS_ARMWRESTLING).toHaveLength(28);
    expect(ARM_READY_PROGRAMS_ARMLIFTING).toHaveLength(22);
    expect(ARM_READY_PROGRAMS_HYBRID).toHaveLength(8);
    expect(ARM_READY_PROGRAMS_SPECIAL).toHaveLength(6);
    expect(ARM_READY_PROGRAMS.length).toBe(64);
    expect(ARM_READY_PROGRAM_SEGMENT_COUNTS).toEqual({
      armwrestling: 28,
      armlifting: 22,
      hybrid: 8,
      special: 6,
      total: 64,
    });
    const segmentCount = (programs: ArmReadyProgram[]) => {
      const out: Record<string, number> = {};
      for (const p of programs) out[p.segment] = (out[p.segment] || 0) + 1;
      return out;
    };
    expect(segmentCount(ARM_READY_PROGRAMS)).toEqual({
      armwrestling: 28,
      armlifting: 22,
      hybrid: 8,
      special: 6,
    });
  });

  it('уникальные id и валидная структура каждой программы (линтер каталога)', () => {
    const ids = ARM_READY_PROGRAMS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    const issues = validateArmReadyProgramCatalog();
    expect(issues).toEqual([]);
  });

  it('покрывает уровни beginner/intermediate/advanced/enhanced, цели и техники', () => {
    const levels = new Set(ARM_READY_PROGRAMS.flatMap((p) => p.levels));
    expect(levels).toEqual(new Set(['beginner', 'intermediate', 'advanced', 'enhanced']));
    const goals = new Set(ARM_READY_PROGRAMS.flatMap((p) => p.goals));
    expect(goals).toEqual(new Set(['strength', 'peaking', 'hypertrophy', 'endurance', 'maintenance']));
    const techniques = new Set(ARM_READY_PROGRAMS.flatMap((p) => p.techniques));
    expect(techniques).toEqual(new Set(['hook', 'toproll', 'press', 'balanced']));
    const armStyles = new Set(ARM_READY_PROGRAMS_ARMWRESTLING.flatMap((p) => p.techniques));
    expect(armStyles).toEqual(new Set(['hook', 'toproll', 'press', 'balanced']));
  });

  it('недели 4–12, дни 2–6; представлены крайние значения', () => {
    for (const p of ARM_READY_PROGRAMS) {
      expect(p.weeks, `${p.id}: weeks`).toBeGreaterThanOrEqual(4);
      expect(p.weeks, `${p.id}: weeks`).toBeLessThanOrEqual(12);
      expect(p.daysPerWeek, `${p.id}: days`).toBeGreaterThanOrEqual(2);
      expect(p.daysPerWeek, `${p.id}: days`).toBeLessThanOrEqual(6);
    }
    const weeks = new Set(ARM_READY_PROGRAMS.map((p) => p.weeks));
    expect(weeks.has(4)).toBe(true);
    expect(weeks.has(12)).toBe(true);
    const days = new Set(ARM_READY_PROGRAMS.map((p) => p.daysPerWeek));
    expect(days.has(2)).toBe(true);
    expect(days.has(6)).toBe(true);
  });

  it('специальный сегмент: female×2, masters 40+, return-to-load, home, travel', () => {
    const special = ARM_READY_PROGRAMS_SPECIAL;
    expect(special.filter((p) => p.tags.some((t) => /female|женск/i.test(t)))).toHaveLength(2);
    expect(special.some((p) => p.tags.some((t) => /40\+|masters/i.test(t)))).toBe(true);
    expect(special.some((p) => p.tags.some((t) => /return/i.test(t)))).toBe(true);
    expect(special.some((p) => p.equipmentProfiles.includes('home_minimal'))).toBe(true);
    expect(special.some((p) => p.equipmentProfiles.includes('travel'))).toBe(true);
    expect(special.every((p) => p.tags.includes('special'))).toBe(true);
  });

  it('армлифтинг покрывает снаряды RT/Axle/щипок/Hub/Block/CoC/комбо', () => {
    const implementsUsed = new Set(ARM_READY_PROGRAMS_ARMLIFTING.flatMap((p) => p.implements));
    for (const impl of [
      'rolling_thunder',
      'apollon_axle',
      'saxon_bar',
      'hub',
      'ironmind_block',
      'pinch_block',
      'coc_bullet',
    ]) {
      expect(implementsUsed.has(impl as any), `implement ${impl}`).toBe(true);
    }
    expect(ARM_READY_PROGRAMS_ARMLIFTING.some((p) => /medley|комбин/i.test(`${p.title} ${p.tags.join(' ')}`))).toBe(
      true,
    );
  });

  it('каждая неделя/сессия/упражнение — реальные данные каталога (id, сеты, повторы/холд, RIR, нагрузка, cues)', () => {
    for (const p of ARM_READY_PROGRAMS) {
      expect(p.weeksPlan, p.id).toHaveLength(p.weeks);
      expect(p.description.length, p.id).toBeGreaterThan(40);
      expect(p.whyForWhom.length, p.id).toBeGreaterThan(0);
      expect(p.tradeoffs.length, p.id).toBeGreaterThan(0);
      expect(p.contraindications.length, p.id).toBeGreaterThan(0);
      expect(p.provenance.kind, p.id).toMatch(/^(practice|project_method)$/);
      expect(p.provenance.note, p.id).toBeTruthy();
      for (const txt of [p.description, ...p.whyForWhom, ...p.tradeoffs, p.provenance.note]) {
        expect(txt, p.id).not.toMatch(/доказан|РКИ|рандомизирован/i);
      }
      for (const wk of p.weeksPlan) {
        expect(wk.sessions, `${p.id} Н${wk.week}`).toHaveLength(p.daysPerWeek);
        const days = wk.sessions.map((s) => s.dayIndex);
        expect(new Set(days).size, `${p.id} Н${wk.week} dayIndex unique`).toBe(days.length);
        for (const d of days) {
          expect(d).toBeGreaterThanOrEqual(1);
          expect(d).toBeLessThanOrEqual(7);
        }
        for (const sess of wk.sessions) {
          expect(VALID_TAGS.has(sess.sessionTag), `${p.id} tag=${sess.sessionTag}`).toBe(true);
          expect(sess.title.length, p.id).toBeGreaterThan(0);
          expect(sess.focus.length, p.id).toBeGreaterThan(0);
          expect(sess.exercises.length, `${p.id} ${sess.sessionTag}`).toBeGreaterThan(0);
          expect(sess.durationMin, `${p.id} ${sess.sessionTag} duration`).toBeGreaterThan(0);
          for (const ex of sess.exercises) {
            const cat = ARM_EXERCISES.find((c) => c.id === ex.exerciseId);
            expect(cat, `${p.id}: exerciseId ${ex.exerciseId}`).toBeTruthy();
            expect(CATALOG_IDS.has(ex.exerciseId)).toBe(true);
            expect(Number.isInteger(ex.sets)).toBe(true);
            expect(ex.sets).toBeGreaterThanOrEqual(1);
            expect(ex.sets).toBeLessThanOrEqual(6);
            if (Array.isArray(ex.repsRange)) {
              const [lo, hi] = ex.repsRange;
              expect(Number.isInteger(lo) && Number.isInteger(hi)).toBe(true);
              expect(lo).toBeGreaterThanOrEqual(1);
              expect(hi).toBeLessThanOrEqual(30);
              expect(lo).toBeLessThanOrEqual(hi);
            } else {
              expect(ex.repsRange.holdSec).toBeGreaterThanOrEqual(5);
              expect(ex.repsRange.holdSec).toBeLessThanOrEqual(60);
            }
            if (Array.isArray(ex.rir)) {
              expect(ex.rir).toHaveLength(2);
              for (const r of ex.rir) {
                expect(Number.isInteger(r)).toBe(true);
                expect(r).toBeGreaterThanOrEqual(0);
                expect(r).toBeLessThanOrEqual(5);
              }
            } else {
              expect(Number.isInteger(ex.rir)).toBe(true);
              expect(ex.rir).toBeGreaterThanOrEqual(0);
              expect(ex.rir).toBeLessThanOrEqual(5);
            }
            const eq = String(cat!.equipment || '').toLowerCase();
            if (eq === 'bodyweight') expect(['bodyweight', 'holdSec']).toContain(ex.load.kind);
            else if (eq === 'band') expect(['band', 'holdSec']).toContain(ex.load.kind);
            else expect(['pctWorkMax', 'pct1rm', 'kg', 'benchmarkPct']).toContain(ex.load.kind);
            if (['pctWorkMax', 'pct1rm', 'benchmarkPct'].includes(ex.load.kind)) {
              expect(Number.isFinite(ex.load.value)).toBe(true);
              expect(ex.load.value as number).toBeGreaterThanOrEqual(20);
              expect(ex.load.value as number).toBeLessThanOrEqual(100);
            }
            expect(Array.isArray(ex.cues) && ex.cues.length > 0, `${p.id}: cues`).toBe(true);
            expect(String(ex.note || '').trim().length, `${p.id}: note`).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  it('армрестлинг покрывает 2–6 дней и недели 4/6/8/12', () => {
    const days = new Set(ARM_READY_PROGRAMS_ARMWRESTLING.map((p) => p.daysPerWeek));
    expect([...days].sort((a, b) => a - b)).toEqual([2, 3, 4, 5, 6]);
    const weeks = new Set(ARM_READY_PROGRAMS_ARMWRESTLING.map((p) => p.weeks));
    for (const w of [4, 6, 8, 12]) expect(weeks.has(w)).toBe(true);
  });

  it('equipmentProfiles каждой программы покрывают все её упражнения', () => {
    for (const p of ARM_READY_PROGRAMS) {
      expect(p.equipmentProfiles.length, p.id).toBeGreaterThan(0);
      for (const wk of p.weeksPlan) {
        for (const sess of wk.sessions) {
          for (const ex of sess.exercises) {
            const covered = p.equipmentProfiles.some((profile) => armExerciseAllowedForProfile(ex.exerciseId, profile));
            expect(covered, `${p.id}: ${ex.exerciseId} не покрыт профилями ${p.equipmentProfiles.join(',')}`).toBe(
              true,
            );
          }
        }
      }
    }
  });

  it('гибрид: 6–12 недель, 3–5 дней; special: 2–4 дня', () => {
    for (const p of ARM_READY_PROGRAMS_HYBRID) {
      expect(p.weeks).toBeGreaterThanOrEqual(6);
      expect(p.weeks).toBeLessThanOrEqual(12);
      expect(p.daysPerWeek).toBeGreaterThanOrEqual(3);
      expect(p.daysPerWeek).toBeLessThanOrEqual(5);
    }
    for (const p of ARM_READY_PROGRAMS_SPECIAL) {
      expect(p.daysPerWeek).toBeGreaterThanOrEqual(2);
      expect(p.daysPerWeek).toBeLessThanOrEqual(4);
    }
  });
});
