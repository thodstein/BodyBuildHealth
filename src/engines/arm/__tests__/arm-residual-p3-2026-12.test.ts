/**
 * Остаточные P3 из docs/ARM-PLANNER-AUDIT-2026-11.md §25.3 (2026-12):
 *  - WAF: норм-таблица Senior-parity с каноном arm-waf.engine (сетка/кламп веса);
 *  - детерминированные даты: arm-builder toStart без якоря planStartWeek,
 *    arm-force-history без выдуманного «сегодня», arm-annotations createdAt;
 *  - source-guard: fallback-пути не зовут new Date()/«сейчас».
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { wafSeniorClassFor, type WafSeniorClassInfo } from '../arm-norms-table.engine';
import { wafClassFor, wafClassesFor, wafNormalizeBodyWeightKg } from '../arm-waf.engine';
import { buildArmPlan } from '../arm-builder.engine';
import { addForceTrial, buildWeeklyStats, loadForceTrials } from '../arm-force-history.store';
import {
  addArmAnnotation,
  armAnnotationLines,
  isArmAnnotation,
  loadArmAnnotations,
  saveArmAnnotations,
} from '../arm-annotations.engine';

const ARM_DIR = join(process.cwd(), 'src', 'engines', 'arm');

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

function canonSeniorExpected(bw: number, sex: 'male' | 'female'): WafSeniorClassInfo {
  const info = wafClassFor(bw, sex, 'senior');
  const tag = sex === 'female' ? 'Ж' : 'М';
  if (Number.isFinite(info.ceilingKg)) {
    return {
      cls: info.label,
      limit: info.ceilingKg,
      toNext: Math.max(0, info.deltaKg),
      label: `${tag}-${info.label}`,
    };
  }
  const closed = wafClassesFor(sex, 'senior').filter((c): c is number => c !== 'open');
  const last = closed[closed.length - 1];
  return { cls: `${last}+`, limit: null, toNext: null, label: `${tag}-${last}+` };
}

describe('P3 residual: WAF Senior-таблица — parity с каноном arm-waf.engine', () => {
  const cases: Array<[number, 'male' | 'female']> = [
    [55, 'male'],
    [82.5, 'male'],
    [120, 'male'],
    [58, 'female'],
    [62, 'female'],
    [72, 'female'],
    [95, 'female'],
  ];
  for (const [bw, sex] of cases) {
    it(`${sex} ${bw} кг → та же категория/граница/запас, что у wafClassFor(..., 'senior')`, () => {
      const actual = wafSeniorClassFor(bw, sex);
      const expected = canonSeniorExpected(bw, sex);
      expect(actual).toEqual(expected);
      if (expected.limit != null) expect(actual.limit).toBe(expected.limit);
      else {
        expect(actual.limit).toBeNull();
        expect(actual.toNext).toBeNull();
      }
    });
  }

  it('невалидный/вне 25–250 кг вес → честный fallback 80 кг (канон 25–250)', () => {
    expect(wafNormalizeBodyWeightKg(300)).toBe(80);
    for (const bad of [0, -5, 24.9, 250.1, 300, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(wafSeniorClassFor(bad, 'male')).toEqual(canonSeniorExpected(bad, 'male'));
      expect(wafSeniorClassFor(bad, 'female')).toEqual(canonSeniorExpected(bad, 'female'));
    }
    expect(wafSeniorClassFor(300, 'male')).toEqual({ cls: '80', limit: 80, toNext: 0, label: 'М-80' });
    expect(wafSeniorClassFor(24.9, 'female')).toEqual({ cls: '80', limit: 80, toNext: 0, label: 'Ж-80' });
    expect(wafSeniorClassFor(Number.NaN, 'male')).toEqual({ cls: '80', limit: 80, toNext: 0, label: 'М-80' });
  });

  it('границы 25/250 кг валидны (не fallback), открытая категория — 110+/90+ с null-полями', () => {
    expect(wafSeniorClassFor(25, 'male')).toEqual({ cls: '55', limit: 55, toNext: 30, label: 'М-55' });
    expect(wafSeniorClassFor(25, 'female')).toEqual({ cls: '50', limit: 50, toNext: 25, label: 'Ж-50' });
    expect(wafSeniorClassFor(250, 'male')).toEqual({ cls: '110+', limit: null, toNext: null, label: 'М-110+' });
    expect(wafSeniorClassFor(250, 'female')).toEqual({ cls: '90+', limit: null, toNext: null, label: 'Ж-90+' });
    // Точная граница последнего закрытого класса ещё не открытая.
    expect(wafSeniorClassFor(110, 'male')).toEqual({ cls: '110', limit: 110, toNext: 0, label: 'М-110' });
    expect(wafSeniorClassFor(90, 'female')).toEqual({ cls: '90', limit: 90, toNext: 0, label: 'Ж-90' });
  });
});

describe('P3 residual: детерминизм дат (без «сегодня» из часов)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('arm-builder: toStart без planStartWeek → null (losing-gate пропущен), вывод одинаков на разных системных датах', () => {
    const input: any = {
      discipline: 'armwrestling',
      patternId: 'arm_3_full',
      level: 'intermediate',
      goal: 'strength',
      technique: 'toproll',
      weeks: 3,
      competitionDateIso: '2026-12-20',
      axisCheck: { fightingFromDefense: true },
    };
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-01T12:00:00Z'));
    const a: any = buildArmPlan(input);
    vi.setSystemTime(new Date('2028-06-01T12:00:00Z'));
    const b: any = buildArmPlan(input);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    // Без якоря start потерянного «сейчас» нет → gate «защита + старт ≤2 нед» не срабатывает.
    expect(a.weeks.some((w: any) => w.tableKind === 'stress')).toBe(true);
  });

  it('arm-builder: якорь конструктора (planStartWeek = сегодня) включает losing-gate при близком старте', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-18T10:00:00'));
    const a: any = buildArmPlan({
      discipline: 'armwrestling',
      patternId: 'arm_3_full',
      level: 'intermediate',
      goal: 'strength',
      technique: 'toproll',
      weeks: 3,
      planStartWeek: '2026-12-18',
      competitionDateIso: '2026-12-19',
      axisCheck: { fightingFromDefense: true },
    } as any);
    expect(a.weeks.some((w: any) => w.tableKind === 'stress')).toBe(false);
    expect([...(a.safetyWarnings || []), ...(a.rationale || [])].join(' ')).toMatch(/защита \+ старт ≤2 нед/);
  });

  it('arm-builder: явный planStartWeek якорь сохранён — losing-gate демотит stress и не зависит от системной даты', () => {
    const input: any = {
      discipline: 'armwrestling',
      patternId: 'arm_3_full',
      level: 'intermediate',
      goal: 'strength',
      technique: 'toproll',
      weeks: 8,
      planStartWeek: '2026-12-01',
      competitionDateIso: '2026-12-15',
      axisCheck: { fightingFromDefense: true },
    };
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-01T12:00:00Z'));
    const a: any = buildArmPlan(input);
    vi.setSystemTime(new Date('2028-06-01T12:00:00Z'));
    const b: any = buildArmPlan(input);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.weeks.some((w: any) => w.tableKind === 'stress')).toBe(false);
  });

  describe('arm-force-history: дата пробы не выдумывается', () => {
    beforeEach(() => {
      localStorage.clear();
      localStorage.setItem('he_arm_consent_v1', '1');
    });

    it('addForceTrial: без dateIso/с битой датой — пропуск; с явной датой — детерминированная запись', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-19T12:00:00Z'));
      addForceTrial({ exercise: 'hook', forceKg: 50, timeMs: 900 } as any);
      addForceTrial({ exercise: 'hook', forceKg: 50, timeMs: 900, dateIso: '' } as any);
      addForceTrial({ exercise: 'hook', forceKg: 50, timeMs: 900, dateIso: 'not-a-date' } as any);
      expect(loadForceTrials()).toEqual([]);

      addForceTrial({ exercise: 'hook', forceKg: 50, timeMs: 900, dateIso: '2026-01-05' });
      const stored = localStorage.getItem('he_arm_force_trials');
      expect(loadForceTrials()).toEqual([{ exercise: 'hook', forceKg: 50, timeMs: 900, dateIso: '2026-01-05' }]);
      const stats1 = buildWeeklyStats(loadForceTrials(), 12);

      vi.setSystemTime(new Date('2028-06-01T12:00:00Z'));
      addForceTrial({ exercise: 'cup', forceKg: 40, timeMs: 800 } as any);
      addForceTrial({ exercise: 'cup', forceKg: 40, timeMs: 800, dateIso: '2026-02-31' } as any);
      expect(localStorage.getItem('he_arm_force_trials')).toBe(stored);
      const stats2 = buildWeeklyStats(loadForceTrials(), 12);
      expect(stats2).toEqual(stats1);
      expect(stats1).toHaveLength(1);
      expect(stats1[0].weekStartIso).toBe('2026-01-05');
      expect(stats1[0].trials).toBe(1);
    });

    it('buildWeeklyStats: пробы без валидной даты пропускаются, явные даты считаются как раньше', () => {
      const trials: any[] = [
        { exercise: 'hook', forceKg: 50, timeMs: 1000 },
        { exercise: 'hook', forceKg: 55, timeMs: 900, dateIso: '2026-01-06' },
        { exercise: 'hook', forceKg: 60, timeMs: 850, dateIso: '' },
        { exercise: 'hook', forceKg: 62, timeMs: 800, dateIso: '2026-01-12' },
      ];
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-19T12:00:00Z'));
      const a = buildWeeklyStats(trials, 12);
      vi.setSystemTime(new Date('2028-03-01T12:00:00Z'));
      const b = buildWeeklyStats(trials, 12);
      expect(a).toEqual(b);
      expect(a).toHaveLength(2);
      expect(a[0]).toMatchObject({ weekStartIso: '2026-01-05', avg: 55, trials: 1 });
      expect(a[1]).toMatchObject({ weekStartIso: '2026-01-12', avg: 62, trials: 1 });
      expect(buildWeeklyStats([{ exercise: 'hook', forceKg: 50, timeMs: 900 } as any])).toEqual([]);
    });
  });

  it('arm-annotations: addArmAnnotation без createdAt детерминирован (""), панель/стор работают', () => {
    localStorage.clear();
    localStorage.setItem('he_arm_consent_v1', '1');
    const input = { week: 1, sessionIndex: 0, exerciseName: 'Wrist curl', kind: 'note' as const, text: 'x' };
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
    const a = addArmAnnotation([], input);
    vi.setSystemTime(new Date('2030-01-01T10:00:00Z'));
    const b = addArmAnnotation([], input);
    expect(a).toEqual(b);
    expect(a).toHaveLength(1);
    expect(a[0].createdAt).toBe('');
    expect(isArmAnnotation(a[0])).toBe(true);
    expect(armAnnotationLines(a)[0]).toContain('Wrist curl');
    const saved = saveArmAnnotations(a);
    expect(saved).toEqual(a);
    expect(loadArmAnnotations()).toEqual(a);
    const explicit = addArmAnnotation([], { ...input, createdAt: '2026-09-25T10:00:00Z' });
    expect(explicit[0].createdAt).toBe('2026-09-25T10:00:00Z');
  });

  it('source-guard: fallback-пути не зовут new Date()/«сейчас»', () => {
    const annotations = stripComments(readFileSync(join(ARM_DIR, 'arm-annotations.engine.ts'), 'utf8'));
    expect(annotations).not.toMatch(/new\s+Date\b/);
    const forceHistory = stripComments(readFileSync(join(ARM_DIR, 'arm-force-history.store.ts'), 'utf8'));
    expect(forceHistory).not.toMatch(/new\s+Date\b/);
    const builder = stripComments(readFileSync(join(ARM_DIR, 'arm-builder.engine.ts'), 'utf8'));
    // В builder остаётся только детерминированный разбор даты с аргументом (new Date(s)),
    // но никакого «сейчас» new Date() / fallback || new Date() в toStart.
    expect(builder).not.toMatch(/new\s+Date\s*\(\s*\)/);
    expect(builder).not.toMatch(/\|\|\s*new\s+Date\b/);
  });
});
