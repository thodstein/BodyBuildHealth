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
  isCombatPlanShape,
  parseCombatPlanJson,
} from '../combat-storage';
import { loadCombatPlan, loadCombatPlans, saveCombatPlan } from '../combat-storage';
import type { CombatPlan, CombatWeek } from '../combat.types';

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
const withoutValidation = (p: any) => {
  const { validation: _validation, ...rest } = plain(p);
  return rest;
};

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
    expect(withoutValidation(parsedWrapper.plan)).toEqual(withoutValidation(plan));
    expect(parsedWrapper.plan.validation?.ok).toBe(true);

    const parsedRaw = parseCombatPlanJson(JSON.stringify(plan));
    expect(parsedRaw.ok).toBe(true);
    if (parsedRaw.ok) expect(withoutValidation(parsedRaw.plan)).toEqual(withoutValidation(plan));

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

  it('isCombatPlanShape: дырки в неделях/сессиях/упражнениях/workSets отбраковываются', () => {
    const valid = makePlan();
    expect(isCombatPlanShape(valid)).toBe(true);
    const mutate = (fn: (p: any) => void) => {
      const p = plain(valid);
      fn(p);
      return p;
    };
    const exMut = (fn: (ex: any) => void) => mutate((p) => fn(p.weeksData[0].sessions[0].exercises[0]));

    expect(isCombatPlanShape(mutate((p) => (p.weeksData[0].week = 1.5)))).toBe(false);
    expect(isCombatPlanShape(mutate((p) => delete p.weeksData[0].sessions[0].day))).toBe(false);
    expect(isCombatPlanShape(exMut((ex) => (ex.workSets = [null])))).toBe(false);
    expect(isCombatPlanShape(exMut((ex) => (ex.workSets = [{ weight: '80', reps: 5, rir: 2 }])))).toBe(false);
    expect(isCombatPlanShape(exMut((ex) => (ex.workSets = [{ weight: 80, reps: 5 }])))).toBe(false);
    expect(isCombatPlanShape(exMut((ex) => (ex.sets = NaN)))).toBe(false);
    expect(
      parseCombatPlanJson(
        JSON.stringify(
          mutate((p) => {
            p.weeks = 1;
            p.weeksData = [
              {
                week: 1,
                phase: 'accumulation',
                sessions: [
                  {
                    day: 1,
                    week: 1,
                    sessionTag: 'full_power',
                    character: 'тяж',
                    exercises: [
                      {
                        id: 'bench_bar',
                        name: 'Жим',
                        sets: 1,
                        reps: '5',
                        rir: 2,
                        weight: 80,
                        workSets: [null],
                      },
                    ],
                  },
                ],
              },
            ];
          }),
        ),
      ).ok,
    ).toBe(false);
  });

  it('parseCombatPlanJson: source и wrapper source санитизируются (никаких object/array notes)', () => {
    const plan = makePlan();
    const parsed = parseCombatPlanJson(
      JSON.stringify({
        ...plan,
        source: {
          kind: 'strange',
          templateId: '  cb-combat-8  ',
          templateName: { bad: true },
          author: ['bad'],
          mode: { bad: true },
          notes: ['ок', { bad: true }, 42, '   ', 'ещё'],
          unknownField: 'drop-me',
        },
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.plan.source).toEqual({
      kind: 'data',
      templateId: 'cb-combat-8',
      notes: ['ок', 'ещё'],
    });
    expect(parsed.plan.source).not.toHaveProperty('unknownField');

    const { source: _source, ...noPlanSource } = plan;
    const wrapper = parseCombatPlanJson(
      JSON.stringify({
        schema: COMBAT_PLAN_BACKUP_SCHEMA,
        plan: noPlanSource,
        source: {
          kind: 'ready_template',
          templateName: '  Из обёртки  ',
          author: { bad: true },
          notes: 'not-an-array',
          extra: 1,
        },
      }),
    );
    expect(wrapper.ok).toBe(true);
    if (wrapper.ok) {
      expect(wrapper.plan.source).toEqual({ kind: 'ready_template', templateName: 'Из обёртки' });
      expect(Array.isArray(wrapper.plan.source?.notes)).toBe(false);
    }

    const badSource = parseCombatPlanJson(JSON.stringify({ ...plan, source: ['bad'] }));
    expect(badSource.ok).toBe(true);
    if (badSource.ok) expect(badSource.plan.source).toBeUndefined();
  });

  it('parseCombatPlanJson: пересборка inputSnapshot блокирует подделанные жёсткие гейты', () => {
    const plan = makePlan();
    const forged = { ok: true, warnings: [], errors: [] };
    const snap: any = plan.inputSnapshot;
    const hardSpar = { hardSparSessions: 1, techSparSessions: 0, wrestlingSessions: 0 };
    const cases: [string, any][] = [
      [
        'age15 teen manipulation',
        {
          ...snap,
          age: 15,
          goal: 'weight_cut',
          bodyweight: 60,
          weightCutKg: 3,
          weightCutProtocol: {
            targetLossKg: 3,
            weeksOut: 6,
            waterMode: 'load_cut',
            sodiumMode: 'stable',
            carbMode: 'stable',
          },
          sparringLoad: { ...hardSpar },
        },
      ],
      ['age16 peds', { ...snap, age: 16, peds: ['testosterone'] }],
      ['age16 pedDoses off', { ...snap, age: 16, pedDoses: { testosterone: 100 }, pedPhase: 'off' }],
      [
        'hard weight cut',
        {
          ...snap,
          goal: 'weight_cut',
          bodyweight: 80,
          weightCutKg: 9,
          startDate: '2027-01-01',
          weightCutProtocol: {
            targetLossKg: 9,
            weeksOut: 1,
            waterMode: 'load_cut',
            sodiumMode: 'moderate_cut',
            carbMode: 'deplete_reload',
            confirmedManipulation: false,
          },
        },
      ],
      ['invalid taper', { ...snap, goal: 'camp', fightDate: '2027-02-30', startDate: '2027-01-01', taperWeeks: 2 }],
      ['concussion block', { ...snap, concussionHistory: 2 }],
      ['unfinished RTP + hard spar', { ...snap, rtpIncomplete: true, sparringLoad: { ...hardSpar } }],
    ];
    for (const [name, inputSnapshot] of cases) {
      const res = parseCombatPlanJson(JSON.stringify({ ...plan, validation: forged, inputSnapshot }));
      expect(res.ok, name).toBe(false);
      if (!res.ok) expect(res.error, name).toContain('План не прошёл проверки безопасности');
    }
  });

  it('parseCombatPlanJson: legacy без inputSnapshot валидируется структурно и отклоняет errors', () => {
    const legacyOk: any = {
      discipline: 'Бокс',
      weeks: 1,
      weeksData: [{ week: 1, phase: 'gpp', sessions: [] }],
    };
    const ok = parseCombatPlanJson(JSON.stringify(legacyOk));
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    expect(ok.plan.discipline).toBe('boxing');
    expect(ok.plan.weeksData[0].phase).toBe('accumulation');
    expect(ok.plan.validation?.ok).toBe(true);
    expect(ok.plan.validation?.errors).toEqual([]);
    expect(Array.isArray(ok.plan.validation?.warnings)).toBe(true);

    const legacyBad = JSON.stringify({
      discipline: 'boxing',
      weeks: 1,
      weeksData: [
        {
          week: 1,
          phase: 'gpp',
          sessions: [
            {
              day: 1,
              week: 1,
              sessionTag: 'full_power',
              character: 'тяж',
              exercises: [{ id: 'bench_bar', name: 'Жим', sets: 3, reps: '5', rir: 2, weight: 80, workSets: [] }],
            },
          ],
        },
      ],
    });
    const bad = parseCombatPlanJson(legacyBad);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toContain('План не прошёл проверки безопасности');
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
    const otherPhase: CombatWeek['phase'] = plan.weeksData[0].phase === 'accumulation' ? 'power' : 'accumulation';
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
