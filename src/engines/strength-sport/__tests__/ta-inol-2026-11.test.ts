import { describe, expect, it } from 'vitest';
import { auditInol } from '../strength-sport-ta-inol.engine';

function set(reps: number, pct: number): any {
  return { reps, pct, weight: 80, rir: 2 };
}

function plan(phase: string, snatchSets: number, cjSets: number, reps = 3, pct = 80): any {
  return {
    weeksData: [
      {
        week: 1,
        phase,
        sessions: [
          {
            day: 1,
            sessionTag: 'snatch_day',
            exercises: [
              { id: 'snatch', sets: snatchSets, workSets: Array.from({ length: snatchSets }, () => set(reps, pct)) },
              { id: 'clean_and_jerk', sets: cjSets, workSets: Array.from({ length: cjSets }, () => set(reps, pct)) },
            ],
          },
        ],
      },
    ],
  };
}

describe('INOL: Comp = рывок + толчок, STR отдельно', () => {
  it('5×3 @80% = 0.75; snatch+CJ = 1.5', () => {
    const a = auditInol(plan('accumulation', 5, 5));
    expect(a.weeks[0].sessions[0].compInol).toBe(1.5);
    expect(a.weeks[0].compInol).toBe(1.5);
    expect(a.weeks[0].target).toEqual([2, 3]);
    expect(a.weeks[0].status).toBe('low');
  });

  it('фаза peaking: 0.75 — low, 1.0 — ok', () => {
    expect(auditInol(plan('peaking', 5, 0)).weeks[0].status).toBe('low');
    const ok = auditInol(plan('peaking', 4, 4, 3, 75)); // 12/25 + 12/25 = 0.96
    expect(ok.weeks[0].compInol).toBe(0.96);
    expect(ok.weeks[0].status).toBe('ok');
  });

  it('тяжёлая сессия >1.0 даёт предупреждение, >2.0 — very hard', () => {
    const a = auditInol(plan('accumulation', 11, 11)); // 60/20 = 3.0
    const warns = a.weeks[0].sessions[0].warnings.join(' ');
    expect(warns).toContain('> 1.0');
    expect(warns).toContain('> 2.0');
    expect(warns).toContain('> 3.0');
  });

  it('bodyweight и pct>=100 не считаются', () => {
    const p: any = plan('accumulation', 5, 0);
    p.weeksData[0].sessions[0].exercises.push(
      { id: 'pullup', sets: 5, workSets: Array.from({ length: 5 }, () => set(5, 80)) },
      { id: 'snatch', sets: 1, workSets: [set(1, 100)] },
    );
    expect(auditInol(p).weeks[0].sessions[0].compInol).toBe(0.75);
  });
});
