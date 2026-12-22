/**
 * combat-json-backup.test.ts — C-P1-6 / C-P2-4: JSON-бэкап плана единоборств.
 * Детерминированный экспорт (schema + plan + source + сводка пояснений),
 * разбор raw/wrapper без записи в Storage, импорт с сохранением.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { buildCombatPlan } from '../combat-builder.engine';
import {
  COMBAT_PLAN_BACKUP_SCHEMA,
  buildCombatPlanJson,
  importCombatPlanJson,
  parseCombatPlanJson,
} from '../combat-storage';
import { loadCombatPlan, loadCombatPlans, saveCombatPlan } from '../combat-storage';
import type { CombatPlan } from '../combat.types';

function makePlan(extra: Record<string, unknown> = {}): CombatPlan {
  const plan = buildCombatPlan({
    discipline: 'mma',
    goal: 'power',
    level: 'intermediate',
    weeks: 4,
    daysPerWeek: 3,
    periodizationModel: 'linear',
    conditioningMode: 'auto',
    fightStyle: 'hybrid',
    sparringLoad: null,
  } as any);
  return { ...plan, ...extra } as CombatPlan;
}

const plain = (v: unknown) => JSON.parse(JSON.stringify(v));

describe('combat-storage · JSON-бэкап плана', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
  });

  it('buildCombatPlanJson: schema/plan/source/explanationSummary, детерминированно', () => {
    const plan = makePlan({
      source: {
        kind: 'ready_template',
        templateId: 'cb-mma-camp-8',
        mode: 'adapted',
        notes: ['Цель адаптирована'],
      },
    });
    const json = buildCombatPlanJson(plan);
    expect(json).toBe(buildCombatPlanJson(plan));
    const obj = JSON.parse(json);
    expect(obj.schema).toBe(COMBAT_PLAN_BACKUP_SCHEMA);
    expect(obj.schema).toBe('combat-plan-backup-v1');
    expect(obj.plan.id).toBe(plan.id);
    expect(obj.source).toEqual(plan.source);
    expect(typeof obj.explanationSummary).toBe('string');
    expect(obj.explanationSummary).toContain('Основа плана');
    expect(json).not.toMatch(/NaN|undefined/);

    const noExp = JSON.parse(buildCombatPlanJson(plan, { includeExplanations: false }));
    expect('explanationSummary' in noExp).toBe(false);
    expect(noExp.source).toEqual(plan.source);

    const pretty = buildCombatPlanJson(plan, { pretty: true });
    expect(pretty).toContain('\n  "schema"');
    expect(JSON.parse(pretty).plan.id).toBe(plan.id);

    const noSource = JSON.parse(buildCombatPlanJson(makePlan()));
    expect(noSource.source).toBeNull();
  });

  it('buildCombatPlanJson санитизирует NaN/undefined (без литералов в JSON)', () => {
    const plan: any = makePlan();
    plan.rationale = [...plan.rationale, 'битое число', NaN, undefined];
    const json = buildCombatPlanJson(plan, { includeExplanations: false });
    expect(json).not.toMatch(/NaN|undefined/);
    const obj = JSON.parse(json);
    expect(obj.plan.rationale).toContain(null);
  });

  it('parseCombatPlanJson: wrapper и raw plan проходят, план round-trip', () => {
    const plan = makePlan({
      source: { kind: 'ready_template', templateId: 'cb-box-base-8', mode: 'faithful' },
    });
    const parsedWrapper = parseCombatPlanJson(buildCombatPlanJson(plan));
    expect(parsedWrapper.ok).toBe(true);
    if (!parsedWrapper.ok) return;
    expect(parsedWrapper.plan.id).toBe(plan.id);
    expect(parsedWrapper.plan.source).toEqual(plan.source);
    expect(parsedWrapper.plan.weeksData).toEqual(plain(plan.weeksData));
    expect(plain(parsedWrapper.plan)).toEqual(plain(plan));

    const parsedRaw = parseCombatPlanJson(JSON.stringify(plan));
    expect(parsedRaw.ok).toBe(true);
    if (parsedRaw.ok) expect(plain(parsedRaw.plan)).toEqual(plain(plan));

    // Разбор ничего не пишет в Storage.
    expect(localStorage.getItem('he_combat_plan_v1')).toBeNull();
    expect(localStorage.getItem('he_combat_plans_v1')).toBeNull();
  });

  it('parseCombatPlanJson: отклоняет пустоту/битый JSON/плохую форму/дисциплину/недели', () => {
    const plan = makePlan();
    expect(parseCombatPlanJson('').ok).toBe(false);
    expect(parseCombatPlanJson('   ').ok).toBe(false);
    expect(parseCombatPlanJson('{oops').ok).toBe(false);
    expect(parseCombatPlanJson('[]').ok).toBe(false);
    expect(parseCombatPlanJson('{}').ok).toBe(false);
    expect(parseCombatPlanJson(JSON.stringify({ schema: 'other-schema', plan })).ok).toBe(false);
    expect(parseCombatPlanJson(JSON.stringify({ ...plan, weeksData: [] })).ok).toBe(false);
    expect(parseCombatPlanJson(JSON.stringify({ ...plan, discipline: 'chess' })).ok).toBe(false);
    expect(parseCombatPlanJson(JSON.stringify({ ...plan, weeks: 0 })).ok).toBe(false);
    expect(parseCombatPlanJson(JSON.stringify({ ...plan, weeks: 5 })).ok).toBe(false);
    // Вложенная форма: сессия без exercises / упражнение без workSets отклоняются.
    expect(
      parseCombatPlanJson(JSON.stringify({ ...plan, weeks: 1, weeksData: [{ week: 1, sessions: [{}] }] })).ok,
    ).toBe(false);
    expect(
      parseCombatPlanJson(
        JSON.stringify({
          ...plan,
          weeks: 1,
          weeksData: [{ week: 1, sessions: [{ exercises: [{ id: 'bench_bar', sets: 3 }] }] }],
        }),
      ).ok,
    ).toBe(false);
    expect(
      parseCombatPlanJson(
        JSON.stringify({
          ...plan,
          weeks: 1,
          weeksData: [{ week: 1, sessions: [{ exercises: [{ id: 'bench_bar', sets: 3, workSets: [] }] }] }],
        }),
      ).ok,
    ).toBe(false);
    const bad = parseCombatPlanJson('{}');
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.length).toBeGreaterThan(0);
  });

  it('parseCombatPlanJson: не доверяет подделанному validation (минорный PED-гейт и несоответствие сетов)', () => {
    const plan = makePlan();
    const forgedValidation = { ok: true, warnings: [], errors: [] };
    const forgedMinor = {
      ...plan,
      validation: forgedValidation,
      inputSnapshot: { ...plan.inputSnapshot, age: 16, peds: ['testosterone'] },
    };
    const rMinor = parseCombatPlanJson(JSON.stringify(forgedMinor));
    expect(rMinor.ok).toBe(false);
    if (!rMinor.ok) expect(rMinor.error).toContain('План не прошёл проверки безопасности');

    const forgedDoses = {
      ...plan,
      validation: forgedValidation,
      inputSnapshot: { ...plan.inputSnapshot, age: 16, pedDoses: { testosterone: 100 } },
    };
    const rDoses = parseCombatPlanJson(JSON.stringify(forgedDoses));
    expect(rDoses.ok).toBe(false);
    if (!rDoses.ok) expect(rDoses.error).toContain('План не прошёл проверки безопасности');

    const malformedSessions = {
      ...plan,
      validation: forgedValidation,
      weeks: 1,
      weeksData: [
        {
          week: 1,
          phase: 'accumulation',
          sessions: [
            {
              day: 1,
              week: 1,
              sessionTag: 'full_power',
              exercises: [{ id: 'bench_bar', name: 'Жим', sets: 3, reps: '5', rir: 2, weight: 80, workSets: [] }],
            },
          ],
        },
      ],
    };
    const rMalformed = parseCombatPlanJson(JSON.stringify(malformedSessions));
    expect(rMalformed.ok).toBe(false);
    if (!rMalformed.ok) expect(rMalformed.error).toContain('План не прошёл проверки безопасности');
  });

  it('parseCombatPlanJson: legacy-план мигрируется (бокс→boxing, phase gpp→accumulation, id)', () => {
    const legacy: any = {
      discipline: 'Бокс',
      weeks: 1,
      weeksData: [{ week: 1, phase: 'gpp', sessions: [] }],
      inputSnapshot: {},
    };
    const parsed = parseCombatPlanJson(JSON.stringify(legacy));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.plan.discipline).toBe('boxing');
    expect(parsed.plan.weeksData[0].phase).toBe('accumulation');
    expect(typeof parsed.plan.id).toBe('string');
    expect(parsed.plan.id.length).toBeGreaterThan(0);
  });

  it('importCombatPlanJson: сохраняет план и список, не трогает архив коллизий', () => {
    const plan = makePlan();
    const res = importCombatPlanJson(buildCombatPlanJson(plan));
    expect(res.ok).toBe(true);
    expect(loadCombatPlan()?.id).toBe(plan.id);
    expect(loadCombatPlans().map((p) => p.id)).toContain(plan.id);
    expect(localStorage.getItem('he_combat_plan_archive_v1')).toBeNull();

    // Коллизия id с другим содержимым при ручном импорте архив не засоряет.
    saveCombatPlan(plan);
    const otherPhase = plan.weeksData[0].phase === 'accumulation' ? 'power' : 'accumulation';
    const other = {
      ...plan,
      weeksData: plan.weeksData.map((w, i) => (i === 0 ? { ...w, phase: otherPhase } : w)),
    };
    const res2 = importCombatPlanJson(buildCombatPlanJson(other));
    expect(res2.ok).toBe(true);
    expect(JSON.parse(localStorage.getItem('he_combat_plan_archive_v1') || '[]')).toEqual([]);
    expect(loadCombatPlan()?.weeksData[0].phase).toBe(otherPhase);

    const bad = importCombatPlanJson('{broken');
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toContain('JSON');
  });
});
