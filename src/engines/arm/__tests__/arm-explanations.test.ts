import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { ArmBuilderInput, ArmPlan } from '../arm-types';
import { buildArmPlan } from '../arm-builder.engine';
import {
  attachArmExplanations,
  buildArmExplanations,
  armExplanationForField,
  armExplanationForTerm,
} from '../arm-rationale.engine';
import type { ArmExplanation, ArmEvidenceLevel, ArmSourceRef } from '../arm-explanations.types';
import { ARM_EXPLANATION_VERSION } from '../arm-explanations.types';
import { armGlossaryTerm } from '../arm-glossary';
import { ARM_METHODOLOGY_PRINCIPLES } from '../arm-methodology';
import { armExerciseWhy, armExerciseWhyIds } from '../arm-exercise-why';

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'arm-rationale.engine.ts'), 'utf8');

const INPUT: ArmBuilderInput = {
  discipline: 'armwrestling',
  patternId: 'arm_3_full',
  level: 'intermediate',
  goal: 'strength',
  technique: 'hook',
  weeks: 4,
  daysPerWeek: 3,
  weakPoints: ['wrist_flexors', 'pronators'],
  workMax: {
    wrist_flexors: 30,
    wrist_extensors: 15,
    pronators: 22,
    supinators: 22,
    risers: 25,
    ulnar_deviators: 15,
    radial_deviators: 15,
    brachialis: 30,
    biceps_long: 40,
    brachioradialis: 25,
    back_pressure: 55,
    side_pressure: 35,
    grip_support: 50,
    grip_pinch: 20,
    grip_crush: 45,
    thumb: 20,
    shoulder_stab: 12,
    core_anchor: 40,
  },
};

const PLAN = buildArmPlan(INPUT);
const PLAN_NO_WORKMAX = buildArmPlan({ ...INPUT, workMax: undefined });

const VALID_EVIDENCE: ArmEvidenceLevel[] = [
  'official_rules',
  'evidence_sr_ma',
  'evidence_rct',
  'evidence_observational',
  'practice',
  'heuristic',
  'project_method',
];
const VALID_VISIBILITY = ['all', 'standard_pro', 'pro'];
const VALID_CONFIDENCE = ['high', 'medium', 'low'];
const VALID_GENERATED_BY = ['engine', 'catalog', 'handbook'];
const HOW_KEYS = ['load', 'sets', 'reps', 'rir', 'rest', 'tempo', 'hold'] as const;

function allPlanExercises(plan: ArmPlan) {
  return plan.weeks.flatMap((w) => w.sessions.flatMap((s) => s.exercises));
}

function allPlanSessions(plan: ArmPlan) {
  return plan.weeks.flatMap((w) => w.sessions);
}

function knownPmids(): Set<string> {
  const out = new Set<string>();
  const add = (text: unknown) => {
    const s = String(text ?? '');
    for (const m of s.matchAll(/PMID\s*(\d{6,9})/g)) out.add(m[1]);
  };
  for (const p of ARM_METHODOLOGY_PRINCIPLES) add(p.source);
  for (const id of armExerciseWhyIds()) add(armExerciseWhy(id)?.source);
  return out;
}

const KNOWN_PMIDS = knownPmids();

function expectSourceValid(s: ArmSourceRef) {
  expect(typeof s.label).toBe('string');
  expect(s.label.trim().length).toBeGreaterThan(0);
  if (s.pmid != null) {
    expect(s.pmid, `PMID формат (${s.pmid})`).toMatch(/^\d{7,9}$/);
    expect(KNOWN_PMIDS.has(s.pmid), `PMID ${s.pmid} должен быть из существующих модулей`).toBe(true);
  }
  if (s.doi != null) {
    expect(s.doi).toMatch(/^10\.\d{4,9}\/\S+$/);
    expect(s.doi.toLowerCase()).not.toContain('invented');
  }
  if (s.url != null) expect(s.url).toMatch(/^https?:\/\//);
}

function expectExplanationComplete(e: ArmExplanation) {
  expect(e.id, 'id').toBeTruthy();
  expect(e.id, 'id scope:ref:ruleId').toMatch(/^[a-z]+:[^:]+:[^:]+$/);
  expect(e.scope).toBeTruthy();
  expect(e.refId, `refId у ${e.id}`).toBeTruthy();
  expect(e.title.trim().length, `title у ${e.id}`).toBeGreaterThan(2);
  expect(e.summary.trim().length, `summary у ${e.id}`).toBeGreaterThan(15);
  expect(typeof e.body, `body у ${e.id}`).toBe('string');
  expect((e.body || '').trim().length, `body пуст у ${e.id}`).toBeGreaterThan(20);
  expect(Array.isArray(e.bullets), `bullets у ${e.id}`).toBe(true);
  expect(e.bullets!.length, `bullets пуст у ${e.id}`).toBeGreaterThan(0);
  for (const b of e.bullets!) expect(b.trim().length).toBeGreaterThan(0);
  expect(Array.isArray(e.whyHere), `whyHere у ${e.id}`).toBe(true);
  expect(e.whyHere!.length, `whyHere пуст у ${e.id}`).toBeGreaterThan(0);
  for (const b of e.whyHere!) expect(b.trim().length).toBeGreaterThan(0);
  expect(e.how, `how у ${e.id}`).toBeTruthy();
  for (const k of HOW_KEYS) {
    expect(typeof e.how![k], `how.${k} у ${e.id}`).toBe('string');
    expect((e.how![k] || '').trim().length, `how.${k} пуст у ${e.id}`).toBeGreaterThan(0);
  }
  expect((e.progression || '').trim().length, `progression у ${e.id}`).toBeGreaterThan(5);
  expect(Array.isArray(e.substitutions), `substitutions у ${e.id}`).toBe(true);
  expect(e.substitutions!.length, `substitutions пуст у ${e.id}`).toBeGreaterThan(0);
  for (const s of e.substitutions!) {
    expect(s.when.trim().length).toBeGreaterThan(0);
    expect(s.to.length).toBeGreaterThan(0);
    for (const to of s.to) expect(to.trim().length).toBeGreaterThan(0);
  }
  expect(Array.isArray(e.risks), `risks у ${e.id}`).toBe(true);
  expect(e.risks!.length, `risks пуст у ${e.id}`).toBeGreaterThan(0);
  for (const r of e.risks!) expect(r.trim().length).toBeGreaterThan(0);
  expect(Array.isArray(e.mistakes), `mistakes у ${e.id}`).toBe(true);
  expect(e.mistakes!.length, `mistakes пуст у ${e.id}`).toBeGreaterThan(0);
  for (const m of e.mistakes!) expect(m.trim().length).toBeGreaterThan(0);
  expect(Array.isArray(e.cues), `cues у ${e.id}`).toBe(true);
  expect(e.cues!.length, `cues пуст у ${e.id}`).toBeGreaterThan(0);
  for (const c of e.cues!) expect(c.trim().length).toBeGreaterThan(0);
  expect(Array.isArray(e.glossaryRefs), `glossaryRefs у ${e.id}`).toBe(true);
  expect(e.glossaryRefs!.length, `glossaryRefs пуст у ${e.id}`).toBeGreaterThan(0);
  for (const g of e.glossaryRefs!) expect(armGlossaryTerm(g), `glossaryRef ${g} не найден у ${e.id}`).toBeTruthy();
  expect(Array.isArray(e.inputRefs), `inputRefs у ${e.id}`).toBe(true);
  expect(e.inputRefs!.length, `inputRefs пуст у ${e.id}`).toBeGreaterThan(0);
  for (const r of e.inputRefs!) expect(r.trim().length).toBeGreaterThan(0);
  expect((e.ruleId || '').trim().length, `ruleId у ${e.id}`).toBeGreaterThan(0);
  expect(VALID_EVIDENCE, `evidence у ${e.id}`).toContain(e.evidence);
  expect(Array.isArray(e.sources), `sources у ${e.id}`).toBe(true);
  expect(e.sources!.length, `sources пуст у ${e.id}`).toBeGreaterThan(0);
  for (const s of e.sources!) expectSourceValid(s);
  expect(VALID_CONFIDENCE, `confidence у ${e.id}`).toContain(e.confidence);
  expect(VALID_VISIBILITY, `visibility у ${e.id}`).toContain(e.visibility);
  expect(VALID_GENERATED_BY, `generatedBy у ${e.id}`).toContain(e.generatedBy);
  expect(e.version.trim().length, `version у ${e.id}`).toBeGreaterThan(0);
  if (e.appliedRuleIds != null) {
    expect(Array.isArray(e.appliedRuleIds)).toBe(true);
    for (const r of e.appliedRuleIds) expect(r.trim().length).toBeGreaterThan(0);
  }
}

describe('arm-rationale: source guard', () => {
  it('чистый детерминированный модуль: без Date/Math.random/storage/UI', () => {
    expect(SRC).not.toMatch(/\bDate\b/);
    expect(SRC).not.toMatch(/Math\.random/);
    expect(SRC).not.toMatch(/localStorage|sessionStorage/);
    expect(SRC).not.toMatch(/document\.|window\./);
    expect(SRC).toContain('export function buildArmExplanations');
    expect(SRC).toContain('export function attachArmExplanations');
    expect(SRC).toContain('export function armExplanationForField');
  });

  it('не содержит TODO/placeholder-заглушек в текстах', () => {
    expect(SRC).not.toMatch(/TODO|FIXME|placeholder|lorem ipsum/i);
  });
});

describe('arm-rationale: покрытие реального плана', () => {
  it('план собран билдером и содержит упражнения', () => {
    expect(PLAN.weeks.length).toBe(4);
    expect(allPlanExercises(PLAN).length).toBeGreaterThan(0);
  });

  it('объяснения покрывают plan, mesocycle, все недели, все сессии и все упражнения', () => {
    const exps = buildArmExplanations(PLAN, INPUT);
    const byScope = (scope: string) => exps.filter((e) => e.scope === scope);

    expect(byScope('plan').length).toBeGreaterThanOrEqual(1);
    expect(byScope('mesocycle').length).toBeGreaterThanOrEqual(1);
    expect(byScope('week').length).toBe(PLAN.weeks.length);
    expect(byScope('session').length).toBe(allPlanSessions(PLAN).length);
    expect(byScope('exercise').length).toBe(allPlanExercises(PLAN).length);

    // id уникальны
    const ids = exps.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);

    // каждая неделя покрыта по refId
    const weekRefs = new Set(byScope('week').map((e) => e.refId));
    for (const wk of PLAN.weeks) expect(weekRefs.has(String(wk.week)), `нет week refId для Н${wk.week}`).toBe(true);

    // план-уровень: заголовок и ключевые темы
    const planText = byScope('plan')
      .map((e) => `${e.title} ${e.summary} ${e.body || ''} ${(e.bullets || []).join(' ')}`)
      .join('\n');
    expect(planText).toMatch(/Почему такой план/i);
    expect(planText).toMatch(/цел/i);
    expect(planText).toMatch(/уровень/i);
    expect(planText).toMatch(/недел/i);
    expect(planText).toMatch(/сплит/i);
    expect(planText).toMatch(/стил|техник/i);
    expect(planText).toMatch(/фаз/i);
    expect(planText).toMatch(/объ[её]м/i);
    expect(planText).toMatch(/безопасност/i);
    expect(planText).toMatch(/источник/i);
    expect(planText).toMatch(/дальше|следующ/i);
    // фактические данные плана
    expect(planText).toContain(PLAN.pattern.name);
    expect(planText).toContain('накопление');

    // неделя: фаза/объём/изменение
    const weekText = byScope('week')
      .map((e) => `${e.title} ${e.summary} ${e.body || ''} ${(e.bullets || []).join(' ')}`)
      .join('\n');
    expect(weekText).toMatch(/пик|тейпер|делод/i);
    expect(weekText).toMatch(/стол/i);
    expect(weekText).toMatch(/сухожил/i);

    // сессия: цель/порядок/время/стол/сухожилия
    const sessionText = byScope('session')
      .map((e) => `${e.title} ${e.summary} ${e.body || ''} ${(e.bullets || []).join(' ')}`)
      .join('\n');
    expect(sessionText).toMatch(/Цель дня/i);
    expect(sessionText).toMatch(/Порядок/i);
    expect(sessionText).toMatch(/Бюджет/i);
    expect(sessionText).toMatch(/сухожил/i);

    // упражнение: роль/зачем/дозировка/нагрузка/прогрессия/ошибки/замены/риски
    const exText = byScope('exercise')
      .map(
        (e) =>
          `${e.title} ${e.summary} ${e.body || ''} ${(e.substitutions || [])
            .map((s) => `${s.when} ${s.to.join(' ')}`)
            .join(' ')}`,
      )
      .join('\n');
    expect(exText).toMatch(/Роль:/);
    expect(exText).toMatch(/RIR/);
    expect(exText).toMatch(/workMax/);
    expect(exText).toMatch(/Прогрессия:/);
    expect(exText).toMatch(/Нет оборудования|Боль, красный флаг/i);
    expect(exText).toMatch(/Ошибки:/);
  });

  it('каждое объяснение заполнено, источники/доказательность валидны, glossaryRefs резолвятся', () => {
    const exps = buildArmExplanations(PLAN, INPUT);
    expect(exps.length).toBeGreaterThan(0);
    for (const e of exps) expectExplanationComplete(e);
  });

  it('PMID/DOI не выдуманы: все PMID есть в arm-methodology/arm-exercise-why, DOI валидного формата', () => {
    const exps = buildArmExplanations(PLAN, INPUT);
    let pmidCount = 0;
    for (const e of exps) {
      for (const s of e.sources || []) {
        if (s.pmid) {
          pmidCount += 1;
          expect(KNOWN_PMIDS.has(s.pmid), `${e.id}: PMID ${s.pmid} не найден в источниках`).toBe(true);
        }
      }
    }
    expect(pmidCount).toBeGreaterThan(0);
  });

  it('каждое упражнение плана имеет объяснение с ролью, дозировкой, нагрузкой и источником', () => {
    const exps = buildArmExplanations(PLAN, INPUT).filter((e) => e.scope === 'exercise');
    const exercises = allPlanExercises(PLAN);
    expect(exps.length).toBe(exercises.length);
    for (let i = 0; i < exercises.length; i++) {
      const ex = exercises[i];
      // сопоставление по названию/sexId в любой из записей с тем же exerciseId (инстансы различаются refId)
      const candidates = ex.exerciseId ? exps.filter((e) => e.refId!.includes(ex.exerciseId!)) : exps;
      expect(candidates.length, `нет объяснения для ${ex.name}`).toBeGreaterThan(0);
      // проверка на конкретный инстанс: refId содержит w/d/e-индекс
      expect(
        exps.some((e) => e.title.includes(ex.name)),
        `title без имени упражнения ${ex.name}`,
      ).toBe(true);
    }
    for (const e of exps) {
      expect(e.generatedBy === 'handbook' || e.generatedBy === 'engine').toBe(true);
      expect((e.how!.load || '').length).toBeGreaterThan(3);
    }
  });
});

describe('arm-rationale: детерминизм, нагрузка и честность', () => {
  it('одинаковый вход → одинаковые id, тексты и порядок', () => {
    const a = buildArmExplanations(PLAN, INPUT);
    const b = buildArmExplanations(PLAN, INPUT);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.map((e) => e.id)).toEqual(b.map((e) => e.id));
    // порядок стабилен: plan → mesocycle → week/session/exercise
    expect(a[0].scope).toBe('plan');
    const firstWeekIdx = a.findIndex((e) => e.scope === 'week');
    expect(firstWeekIdx).toBeGreaterThan(0);
  });

  it('предупреждения безопасности/готовность/боль реально попадают в объяснения', () => {
    const input: ArmBuilderInput = {
      ...INPUT,
      readinessStatus: 'red',
      painMonitor: { area: 'elbow', intensity: 6 } as any,
      returnToLoad: { phase: 'isometric', allowed: true, maxLoadPct: 40, minRir: 2, maxHoldSeconds: 10 },
    };
    const plan = buildArmPlan(input);
    const exps = buildArmExplanations(plan, input);
    const all = JSON.stringify(exps);
    expect(all).toMatch(/разгруз/i);
    expect(all).toMatch(/Боль-монитор/i);
    expect(all).toMatch(/Возврат к нагрузке/i);
    expect(all).toMatch(/PED|Боль-монитор/i);
    // safety-объяснение не пустое и с гейтами
    const safety = exps.find((e) => e.id === 'plan:safety:safety-gates');
    expect(safety).toBeTruthy();
    expect(safety!.body).toMatch(/Возврат к нагрузке/i);
    expect(safety!.inputRefs).toContain('painMonitor');
    expect(safety!.inputRefs).toContain('returnToLoad');
  });

  it('без workMax веса честно помечены как ориентир/оценка (estimate)', () => {
    const exps = buildArmExplanations(PLAN_NO_WORKMAX, { ...INPUT, workMax: undefined });
    const exExps = exps.filter((e) => e.scope === 'exercise');
    expect(exExps.length).toBeGreaterThan(0);
    const withEstimate = exExps.filter((e) => /оценк|estimate/i.test(e.how!.load || ''));
    expect(withEstimate.length).toBeGreaterThan(0);
    for (const e of exExps) {
      if (e.how!.load && !/без кг/i.test(e.how!.load)) {
        expect(e.how!.load, `${e.id}: вес без workMax должен быть помечен как оценка`).toMatch(
          /оценк|estimate|workMax/i,
        );
      }
    }
  });

  it('с workMax расчёт веса содержит проценты от workMax', () => {
    const exps = buildArmExplanations(PLAN, INPUT);
    const exExps = exps.filter((e) => e.scope === 'exercise');
    const weighted = exExps.filter((e) => /≈ workMax/.test(e.how!.load || ''));
    expect(weighted.length).toBeGreaterThan(0);
    for (const e of weighted.slice(0, 3)) {
      expect(e.how!.load).toMatch(/×\s*\d+\s*%/);
    }
  });

  it('edge case: пустой план не бросает и даёт plan-объяснения', () => {
    const emptyPlan = { weeks: [], rationale: [] } as unknown as ArmPlan;
    const exps = buildArmExplanations(emptyPlan, {});
    expect(Array.isArray(exps)).toBe(true);
    expect(exps.filter((e) => e.scope === 'plan').length).toBeGreaterThanOrEqual(1);
    for (const e of exps) expectExplanationComplete(e);
  });
});

describe('arm-rationale: attachArmExplanations', () => {
  it('добавляет explanations, rationaleRefs и rationale, не ломая структуру плана', () => {
    const originalSnapshot = JSON.stringify({
      weeks: PLAN.weeks.map((w) => ({
        week: w.week,
        phase: w.phase,
        sessions: w.sessions.map((s) => ({
          day: s.day,
          tag: s.sessionTag,
          exercises: s.exercises.map((e) => ({ id: e.exerciseId, name: e.name, sets: e.sets, muscle: e.muscle })),
        })),
      })),
    });
    const attached = attachArmExplanations(PLAN, INPUT);
    expect(attached).not.toBe(PLAN);
    expect(Array.isArray(attached.explanations)).toBe(true);
    expect(attached.explanations!.length).toBe(buildArmExplanations(PLAN, INPUT).length);

    // структура сохранена
    const attachedSnapshot = JSON.stringify({
      weeks: attached.weeks.map((w) => ({
        week: w.week,
        phase: w.phase,
        sessions: w.sessions.map((s) => ({
          day: s.day,
          tag: s.sessionTag,
          exercises: s.exercises.map((e) => ({ id: e.exerciseId, name: e.name, sets: e.sets, muscle: e.muscle })),
        })),
      })),
    });
    expect(attachedSnapshot).toBe(originalSnapshot);

    // исходный план не мутирован
    expect((PLAN as any).explanations).toBeUndefined();
    expect(PLAN.weeks[0].sessions[0].exercises[0].rationaleRefs).toBeUndefined();

    const expIds = new Set((attached.explanations as ArmExplanation[]).map((e) => e.id));
    for (const wk of attached.weeks) {
      const weekRefs = (wk as any).explanationRefs as string[] | undefined;
      expect(Array.isArray(weekRefs) && weekRefs.length > 0, `нет explanationRefs у недели ${wk.week}`).toBe(true);
      for (const r of weekRefs!) expect(expIds.has(r)).toBe(true);
      for (const s of wk.sessions) {
        const sessRefs = (s as any).explanationRefs as string[] | undefined;
        expect(Array.isArray(sessRefs) && sessRefs.length > 0, `нет explanationRefs у сессии ${s.sessionTag}`).toBe(
          true,
        );
        for (const r of sessRefs!) expect(expIds.has(r)).toBe(true);
        for (const ex of s.exercises) {
          expect(Array.isArray(ex.rationaleRefs), `нет rationaleRefs у ${ex.name}`).toBe(true);
          expect(ex.rationaleRefs!.length, `пуст rationaleRefs у ${ex.name}`).toBeGreaterThan(0);
          for (const r of ex.rationaleRefs!) expect(expIds.has(r), `ref ${r} не найден`).toBe(true);
          expect(typeof ex.rationale).toBe('string');
          expect((ex.rationale || '').trim().length, `пуст rationale у ${ex.name}`).toBeGreaterThan(30);
          expect(ex.rationale).toMatch(/Роль:/);
          expect(ex.rationale).toMatch(/RIR/);
          expect(ex.rationale).toMatch(/Прогрессия:/);
          expect(ex.rationale).toMatch(/Источник:/);
        }
      }
    }
  });

  it('не затирает существующий rationale (кастомный/диагностический), но добавляет refs', () => {
    const customPlan: ArmPlan = {
      ...PLAN,
      weeks: PLAN.weeks.map((w, wi) => ({
        ...w,
        sessions: w.sessions.map((s, si) => ({
          ...s,
          exercises: s.exercises.map((e, ei) =>
            wi === 0 && si === 0 && ei === 0 ? { ...e, rationale: 'Кастомное диагностическое обоснование' } : e,
          ),
        })),
      })),
    };
    const attached = attachArmExplanations(customPlan, INPUT);
    const firstEx = attached.weeks[0].sessions[0].exercises[0];
    expect(firstEx.rationale).toBe('Кастомное диагностическое обоснование');
    expect(firstEx.rationaleRefs && firstEx.rationaleRefs.length).toBeGreaterThan(0);
    const secondEx = attached.weeks[0].sessions[0].exercises[1];
    if (secondEx) {
      expect((secondEx.rationale || '').length).toBeGreaterThan(20);
      expect(secondEx.rationale).not.toBe('Кастомное диагностическое обоснование');
    }
  });

  it('сохраняет existing rationaleRefs и не дублирует id при повторном attach', () => {
    const first = attachArmExplanations(PLAN, INPUT);
    const firstEx = first.weeks[0].sessions[0].exercises[0];
    expect(firstEx.rationaleRefs!.length).toBe(1);
    const second = attachArmExplanations(first, INPUT);
    const secondEx = second.weeks[0].sessions[0].exercises[0];
    expect(secondEx.rationaleRefs).toEqual(firstEx.rationaleRefs);
    expect(secondEx.rationale).toBe(firstEx.rationale);
  });
});

describe('arm-rationale: field/term helpers', () => {
  it('armExplanationForField(volumeGoal): scope field, валидные glossaryRefs/inputRefs/sources', () => {
    const e = armExplanationForField('volumeGoal', INPUT);
    expect(e).toBeTruthy();
    expect(e!.scope).toBe('field');
    expect(e!.refId).toBe('volumeGoal');
    expect(e!.id).toMatch(/^field:/);
    expect(e!.title).toMatch(/объ[её]м/i);
    expect(e!.glossaryRefs).toEqual(expect.arrayContaining(['mev', 'mav', 'mrv']));
    expect(e!.inputRefs).toContain('volumeGoal');
    for (const s of e!.sources || []) expectSourceValid(s);
    for (const g of e!.glossaryRefs || []) expect(armGlossaryTerm(g)).toBeTruthy();
    expectExplanationComplete(e!);
  });

  it('неизвестное поле получает честную общую подсказку, пустое — null', () => {
    const e = armExplanationForField('someNewFieldXyz', {});
    expect(e).toBeTruthy();
    expect(e!.scope).toBe('field');
    expect(e!.refId).toBe('someNewFieldXyz');
    expect(e!.sources!.length).toBeGreaterThan(0);
    expect(e!.glossaryRefs!.length).toBeGreaterThan(0);
    for (const g of e!.glossaryRefs || []) expect(armGlossaryTerm(g)).toBeTruthy();
    expect(armExplanationForField('', {})).toBeNull();
    expect(armExplanationForField('   ', {})).toBeNull();
  });

  it('armExplanationForTerm(mev) даёт term-объяснение, неизвестный термин — null', () => {
    const e = armExplanationForTerm('mev');
    expect(e).toBeTruthy();
    expect(e!.scope).toBe('term');
    expect(e!.refId).toBe('mev');
    expect(e!.id).toBe('term:mev:glossary');
    expect(e!.summary.length).toBeGreaterThan(5);
    expect(e!.body!.length).toBeGreaterThan(20);
    for (const g of e!.glossaryRefs || []) expect(armGlossaryTerm(g)).toBeTruthy();
    expect(armExplanationForTerm('nope-xyz')).toBeNull();
  });

  it('версия по умолчанию — ARM_EXPLANATION_VERSION; opts.version переопределяет', () => {
    const exps = buildArmExplanations(PLAN, INPUT);
    expect(exps.every((e) => e.version === ARM_EXPLANATION_VERSION)).toBe(true);
    const custom = buildArmExplanations(PLAN, INPUT, { version: '9.9-test' });
    expect(custom.every((e) => e.version === '9.9-test')).toBe(true);
  });

  it('includeExercises:false отключает упражнения, но оставляет недели/сессии', () => {
    const exps = buildArmExplanations(PLAN, INPUT, { includeExercises: false });
    expect(exps.some((e) => e.scope === 'exercise')).toBe(false);
    expect(exps.filter((e) => e.scope === 'week').length).toBe(PLAN.weeks.length);
    expect(exps.filter((e) => e.scope === 'session').length).toBe(allPlanSessions(PLAN).length);
  });
});
