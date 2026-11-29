import { describe, expect, it } from 'vitest';
import { buildArmPlan } from '../arm-builder.engine';
import { finalizeArmPlan } from '../arm-finalize.engine';

const BASE = {
  discipline: 'armwrestling' as const,
  patternId: 'arm_4_upper_lower',
  level: 'intermediate',
  goal: 'strength' as const,
  technique: 'toproll' as const,
  weeks: 8,
};

const make = (extra: Record<string, unknown> = {}) =>
  finalizeArmPlan(buildArmPlan({ ...BASE, ...extra } as any), { level: 'intermediate' }) as any;

describe('акценты головок бицепса (опция)', () => {
  it('по умолчанию новые варианты не навязываются', () => {
    const plan = make();
    const ex = plan.weeks
      .flatMap((w: any) => w.sessions.flatMap((s: any) => s.exercises))
      .filter((e: any) => e.muscle === 'biceps_long')
      .map((e: any) => e.exerciseId);
    expect(ex.includes('incline_curl_db')).toBe(false);
    expect(ex.includes('preacher_curl_db')).toBe(false);
  });

  it('с опцией недели чередуют длинную/короткую головку, объём один', () => {
    const plan = make({ bicepsEmphasis: true });
    const byWeek = new Map<number, string[]>();
    for (const w of plan.weeks) {
      const ids = w.sessions
        .flatMap((s: any) => s.exercises)
        .filter((e: any) => e.muscle === 'biceps_long')
        .map((e: any) => String(e.exerciseId || ''));
      if (ids.length) byWeek.set(w.week, ids);
      for (const e of w.sessions.flatMap((s: any) => s.exercises)) {
        if (e.muscle === 'biceps_long') {
          expect(e.sets).toBe(e.workSets.length);
          expect(e.sets).toBeGreaterThan(0);
        }
      }
    }
    const longWeeks = [...byWeek.entries()].filter(([, ids]) => ids.includes('incline_curl_db'));
    const shortWeeks = [...byWeek.entries()].filter(([, ids]) => ids.includes('preacher_curl_db'));
    expect(longWeeks.length).toBeGreaterThan(0);
    expect(shortWeeks.length).toBeGreaterThan(0);
    // Чередование: соседние недели — разные акценты (не обязательно строго каждая,
    // т.к. делод/тейпер могут не иметь biceps-слота).
    for (const [week, ids] of byWeek) {
      if (week % 2 === 1) expect(ids).toContain('incline_curl_db');
      else expect(ids).toContain('preacher_curl_db');
    }
  });

  it('детерминизм', () => {
    const a = JSON.stringify(make({ bicepsEmphasis: true, coveragePriority: true }));
    const b = JSON.stringify(make({ bicepsEmphasis: true, coveragePriority: true }));
    expect(a).toBe(b);
  });
});
