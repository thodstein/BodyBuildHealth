/**
 * combat-pro6-cleanup.test.ts — PRO-6: чистка мёртвого API и честные границы.
 *
 * 1) VBT: удалены экспорты без потребителей/тестов (velocityForCombat,
 *    saveVbtHistoryCB, diagnoseVelocityLossEwma); живые для билдера — на месте.
 * 2) Печать/XLSX берут RU-подписи из канона builder (дисциплина/теги сессий/фазы),
 *    сырых id (`full_power`, `accumulation`) в выводе нет.
 * 3) Год: ручные бои приоритетнее авто при дедупе и капе; кап 24 — ручные,
 *    затем main, затем secondary (внутри группы по дате).
 * 4) Трим: ротация (landmine_180) не срезается раньше обычного аксессуара.
 */
import { describe, it, expect } from 'vitest';
import * as vbt from '../combat-vbt.engine';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { buildCombatPrintHtml } from '../combat-print.engine';
import { buildCombatXlsxHtml } from '../combat-xlsx.engine';
import { mergeAnnualPreservingManual, type AnnualCB, type AnnualCBCompetition } from '../combat-annual';
import { trimWeekToSets } from '../combat-trim';
import type { CombatSession, CombatWeek } from '../combat.types';

describe('PRO-6: мёртвый VBT-API', () => {
  it('velocityForCombat/saveVbtHistoryCB/diagnoseVelocityLossEwma удалены', () => {
    expect('velocityForCombat' in vbt).toBe(false);
    expect('saveVbtHistoryCB' in vbt).toBe(false);
    expect('diagnoseVelocityLossEwma' in vbt).toBe(false);
  });

  it('используемые билдером и тестами экспорты на месте', () => {
    for (const name of [
      'vbtRecommendationCombat',
      'vbtHistoryForLift',
      'vbtEwma',
      'diagnoseVelocityLossCombat',
      'vbtTrendForLift',
      'atrTransitionHintForTrend',
      'combatLossThresholdForGoal',
      'isCombatLiftCalibrated',
      'estimate1RMFromVelocityCombat',
    ]) {
      expect(typeof (vbt as any)[name], name).toBe('function');
    }
  });
});

const mkPlan = (discipline: 'mma' | 'boxing') =>
  finalizeCombatPlan(
    buildCombatPlan({
      discipline,
      goal: 'camp',
      level: 'advanced',
      weeks: 4,
      daysPerWeek: 3,
      fightStyle: 'striker',
      weightCutKg: 4,
      bodyweight: 80,
    } as any),
  );

describe('PRO-6: подписи print/XLSX из канона builder', () => {
  it('печать: RU-дисциплина/теги сессий, без сырых phase/tag', () => {
    const html = buildCombatPrintHtml(mkPlan('mma'));
    expect(html).toContain('ММА');
    expect(html).toContain('Верх · тяж');
    expect(html).not.toContain('full_power');
    expect(html).not.toContain('accumulation');
    expect(buildCombatPrintHtml(mkPlan('boxing'))).toContain('Бокс');
  });

  it('XLSX HTML: те же RU-подписи и ни одного сырого tag/phase', () => {
    const xls = buildCombatXlsxHtml(mkPlan('mma'));
    expect(xls).toContain('ММА');
    expect(xls).toContain('Верх · тяж');
    expect(xls).not.toContain('full_power');
    expect(xls).not.toContain('accumulation');
    expect(buildCombatXlsxHtml(mkPlan('boxing'))).toContain('Бокс');
  });
});

const annual = (competitions: AnnualCBCompetition[]): AnnualCB => ({
  id: 'ann_test',
  totalWeeks: 52,
  discipline: 'mma',
  blocks: [],
  competitions,
  createdAt: '2026-01-01T00:00:00.000Z',
});

const comp = (over: Partial<AnnualCBCompetition> = {}): AnnualCBCompetition => ({
  id: 'comp',
  name: 'Бой',
  date: '2027-01-01',
  ...over,
});

/** Детерминированная ISO-дата: база + offsetDays (без Date.now). */
const isoPlus = (base: string, offsetDays: number): string => {
  const d = new Date(`${base}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
};

describe('PRO-6: mergeAnnualPreservingManual — приоритет ручных и кап', () => {
  it('кап 24: 2 ручных (main/secondary) + 30 авто (main по умолчанию) — оба ручных на месте', () => {
    const manuals = [
      comp({ id: 'm_main', name: 'Титул', date: '2027-01-10', priority: 'main', weightClass: '70 кг' }),
      comp({ id: 'm_sec', name: 'Рейтинг', date: '2027-01-20', priority: 'secondary' }),
    ];
    // авто без priority = main (как у autoAnnualWithFightTaper) — ручные не вытесняются
    const autos = Array.from({ length: 30 }, (_, i) =>
      comp({ id: `auto_${i}`, name: 'Бой (из плана)', date: isoPlus('2027-03-01', i * 7) }),
    );
    const merged = mergeAnnualPreservingManual(annual(manuals), annual(autos));
    expect(merged.competitions).toHaveLength(24);
    const ids = merged.competitions.map((c) => c.id);
    expect(ids).toContain('m_main');
    expect(ids).toContain('m_sec');
    expect(ids.filter((id) => id.startsWith('auto_'))).toHaveLength(22);
    expect(merged.competitions.find((c) => c.id === 'm_main')!.weightClass).toBe('70 кг');
  });

  it('кап: поздние main авто сохраняются раньше ранних secondary', () => {
    const autos = [
      ...Array.from({ length: 25 }, (_, i) =>
        comp({
          id: `auto_sec_${i}`,
          name: 'Бой (из плана)',
          date: isoPlus('2027-01-05', i * 7),
          priority: 'secondary',
        }),
      ),
      ...Array.from({ length: 5 }, (_, i) =>
        comp({ id: `auto_main_${i}`, name: 'Бой (из плана)', date: isoPlus('2027-09-01', i * 7), priority: 'main' }),
      ),
    ];
    const merged = mergeAnnualPreservingManual(annual([]), annual(autos));
    expect(merged.competitions).toHaveLength(24);
    const ids = merged.competitions.map((c) => c.id);
    expect(ids.filter((id) => id.startsWith('auto_main_'))).toHaveLength(5);
    expect(ids.filter((id) => id.startsWith('auto_sec_'))).toHaveLength(19);
  });

  it('при равной дате main идёт впереди secondary', () => {
    const merged = mergeAnnualPreservingManual(
      annual([
        comp({ id: 'm_sec', name: 'Рейтинг', date: '2027-02-01', priority: 'secondary' }),
        comp({ id: 'm_main', name: 'Титул', date: '2027-02-01', priority: 'main' }),
      ]),
      annual([]),
    );
    expect(merged.competitions.map((c) => c.id)).toEqual(['m_main', 'm_sec']);
  });

  it('дедуп: авто с тем же (date,name) не вытесняет ручной (priority/weightClass целы)', () => {
    const merged = mergeAnnualPreservingManual(
      annual([comp({ id: 'manual_1', name: 'Кубок', date: '2027-03-01', priority: 'main', weightClass: '70 кг' })]),
      annual([comp({ id: 'auto_p1_0', name: 'Кубок', date: '2027-03-01', priority: 'secondary' })]),
    );
    expect(merged.competitions).toHaveLength(1);
    expect(merged.competitions[0]).toMatchObject({ id: 'manual_1', priority: 'main', weightClass: '70 кг' });
  });
});

// ── unit: trimWeekToSets + ротация ─────────────────────────────────────────
function ex(id: string, group: string, role: 'primary' | 'accessory', sets: number, pattern = 'isolation'): any {
  return {
    id,
    name: id,
    group,
    pattern,
    role,
    character: 'тяж',
    sets,
    reps: '5',
    rir: 2,
    weight: 100,
    workSets: Array.from({ length: sets }, () => ({ reps: 5, rir: 2, weight: 100 })),
  };
}
function sess(day: number, exercises: any[]): CombatSession {
  return { day, week: 1, sessionTag: 'full_power', character: 'тяж', exercises } as CombatSession;
}
function week(sessions: CombatSession[]): CombatWeek {
  const totalSets = sessions.reduce((s, x) => s + x.exercises.reduce((a, e) => a + e.sets, 0), 0);
  return { week: 1, phase: 'taper', taper: true, sessions, totalSets } as CombatWeek;
}

describe('PRO-6: трим не срезает ротацию первой', () => {
  it('landmine_180 — последний стимул core: остаётся при срезе до нуля', () => {
    const wk = week([
      sess(1, [
        ex('landmine_180', 'core', 'accessory', 2, 'rotation'),
        ex('curl_a', 'arms', 'accessory', 2),
        ex('curl_b', 'arms', 'accessory', 2),
      ]),
    ]);
    const res = trimWeekToSets(wk, 0);
    expect(wk.sessions[0].exercises.map((e) => e.id)).toContain('landmine_180');
    expect(res.shortfall).toBeGreaterThan(0);
  });

  it('ротация не теряет сеты раньше обычного аксессуара при равных условиях', () => {
    const wk = week([
      sess(1, [
        ex('bench_bar', 'chest', 'primary', 2, 'horizontal_push'),
        ex('row_bar', 'back', 'primary', 2, 'horizontal_pull'),
        ex('curl_a', 'arms', 'accessory', 2),
        ex('curl_b', 'arms', 'accessory', 2),
        ex('landmine_180', 'core', 'accessory', 2, 'rotation'),
        ex('suitcase_carry', 'core', 'accessory', 2, 'carry'),
      ]),
    ]);
    const res = trimWeekToSets(wk, 10);
    const ids = wk.sessions[0].exercises.map((e) => e.id);
    expect(res.achieved).toBe(10);
    expect(res.shortfall).toBe(0);
    expect(ids).toContain('landmine_180');
    expect(ids).not.toContain('suitcase_carry');
    expect(wk.sessions[0].exercises.find((e) => e.id === 'landmine_180')!.sets).toBe(2);
  });
});
