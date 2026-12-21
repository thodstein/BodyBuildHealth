/**
 * ss-w23-plan-explanations.test.ts — unit-тесты движка пояснений L0–L5 (W3B / E1).
 * Проверки: API, детерминизм/иммутабельность, содержание уровней, честные пробелы,
 * decisionTrace, ручные правки, цикл, maxNodes, формат текста, source-guard.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { exerciseWhy } from '../strength-sport-exercise-why';
import {
  buildStrengthPlanExplanations,
  explainPlan,
  explainWeek,
  explainDay,
  explainExercise,
  explainSet,
  formatPlanExplanationsText,
  type StrengthSportExplanationNode,
} from '../strength-sport-plan-explanations.engine';
import type { StrengthSportInput, StrengthSportPlan } from '../strength-sport.types';

const ALLOWED_LEVELS = ['plan', 'week', 'day', 'exercise', 'set', 'source'];
const ALLOWED_EVIDENCE = ['high', 'moderate', 'low', 'very_low', 'expert', 'heuristic', 'no_data'];
const ALLOWED_UNCERTAINTY = ['expert', 'heuristic', 'no_data', 'derived'];
const ALLOWED_PROVENANCE = ['derived', 'trace', 'manual'];

function assertValidNode(n: StrengthSportExplanationNode): void {
  expect(n && typeof n === 'object').toBe(true);
  expect(typeof n.id).toBe('string');
  expect(n.id.length).toBeGreaterThan(0);
  expect(ALLOWED_LEVELS).toContain(n.level);
  expect(typeof n.title).toBe('string');
  expect(n.title.length).toBeGreaterThan(0);
  expect(typeof n.summary).toBe('string');
  expect(n.summary.length).toBeGreaterThan(0);
  expect(Array.isArray(n.details)).toBe(true);
  expect(n.details.length).toBeGreaterThan(0);
  for (const d of n.details) {
    expect(typeof d).toBe('string');
    expect(d.trim().length).toBeGreaterThan(0);
  }
  expect(Array.isArray(n.source)).toBe(true);
  expect(n.source.length).toBeGreaterThan(0);
  for (const s of n.source) {
    expect(typeof s).toBe('string');
    expect(s.trim().length).toBeGreaterThan(0);
  }
  expect(n.evidence).toBeTruthy();
  expect(ALLOWED_EVIDENCE).toContain(n.evidence!.level);
  expect(typeof n.evidence!.source).toBe('string');
  expect(n.evidence!.source.trim().length).toBeGreaterThan(0);
  expect(n.uncertainty).toBeTruthy();
  expect(ALLOWED_UNCERTAINTY).toContain(n.uncertainty!.level);
  expect(typeof n.uncertainty!.note).toBe('string');
  expect(n.uncertainty!.note.trim().length).toBeGreaterThan(0);
  expect(ALLOWED_PROVENANCE).toContain(n.provenance);
  if (n.dataGaps !== undefined) {
    expect(Array.isArray(n.dataGaps)).toBe(true);
    for (const g of n.dataGaps) expect(typeof g === 'string' && g.trim().length > 0).toBe(true);
  }
}

function nodeText(n: StrengthSportExplanationNode): string {
  return [n.title, n.summary, ...n.details, ...(n.dataGaps || [])].join('\n');
}

function mkInput(over: Partial<StrengthSportInput> = {}): StrengthSportInput {
  return {
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 6,
    daysPerWeek: 3,
    workMax: { snatch: 80, cleanJerk: 100, backSquat: 140, deadlift: 180 },
    ...over,
  };
}

const baseInput = mkInput();
const basePlan = buildStrengthSportPlan(baseInput);

const cycleInput: StrengthSportInput = {
  mode: 'weightlifting',
  goal: 'strength',
  level: 'intermediate',
  weeks: 8,
  daysPerWeek: 5,
  workMax: { snatch: 80, cleanJerk: 100, backSquat: 140, deadlift: 180 },
};
const cyclePlan = buildSSCyclePlan('ss-ta-general-8', cycleInput, { cycleMode: 'faithful' });

describe('strength-sport-plan-explanations (W3B/E1)', () => {
  it('L0–L3: детерминизм, стабильные id, вход не мутируется, состав узлов', () => {
    const before = JSON.stringify(basePlan);
    const snap = basePlan.inputSnapshot!;
    const snapBefore = JSON.stringify(snap);
    const a = buildStrengthPlanExplanations(basePlan);
    const b = buildStrengthPlanExplanations(basePlan, snap);
    expect(a).toEqual(b);
    expect(JSON.stringify(basePlan)).toBe(before);
    expect(JSON.stringify(snap)).toBe(snapBefore);

    const ids = a.map((n) => n.id);
    expect(ids[0]).toBe('plan');
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('week:1');
    expect(ids).toContain('week:4');
    expect(ids).toContain('day:1:1');
    expect(ids).toContain('ex:1:1:0:0');

    expect(a.filter((n) => n.level === 'plan').length).toBe(1);
    expect(a.filter((n) => n.level === 'week').length).toBe(basePlan.weeksData.length);
    const daysExpected = basePlan.weeksData.reduce((acc, w) => acc + w.sessions.length, 0);
    expect(a.filter((n) => n.level === 'day').length).toBe(daysExpected);
    expect(a.some((n) => n.level === 'exercise')).toBe(true);
    expect(a.some((n) => n.level === 'set')).toBe(false);
    a.forEach(assertValidNode);
  });

  it('L0: план — режим/сплит/бюджет/ПЭД без доз/safety/rationale, происхождение не записано', () => {
    const l0 = explainPlan(basePlan);
    const text = nodeText(l0);
    expect(l0.id).toBe('plan');
    expect(l0.level).toBe('plan');
    expect(l0.title).toContain('Тяжёлая атлетика');
    expect(l0.title).toContain('6 нед × 3 дн');
    expect(text).toContain('mrvMult = 1.00');
    expect(text).toContain('дозы не назначаются');
    expect(text).toContain('ПЭД не меняет объём (нет ААС-специфичных РКИ)');
    expect(text).toContain('происхождение не записано');
    expect(text).toContain('ТА 3×/нед');
    expect(text).toMatch(new RegExp(`weeklyBudget = ${basePlan.weeklyBudget}`));
    expect(text).toContain('Recovery ×');
    expect(text).toContain('safety');
    expect(text).not.toMatch(/\b\d+(?:[.,]\d+)?\s*(?:мг|mg|мкг|mcg|iu|ме)\b/i);
    expect(text).not.toContain('pedDoses');
    expect(l0.provenance).toBe('trace');
    assertValidNode(l0);
  });

  it('L0: ПЭД-контекст enhanced без доз — дозы из входа не протекают в текст', () => {
    const pedPlan = buildStrengthSportPlan(
      mkInput({
        level: 'enhanced',
        peds: ['sample-substance'],
        pedDoses: { 'sample-substance': 500 },
        courseIntensity: 'heavy',
      }),
    );
    const l0 = explainPlan(pedPlan);
    const text = nodeText(l0);
    expect(text).toContain('mrvMult = 1.00');
    expect(text).toContain('дозы не назначаются');
    expect(text).toContain('нет ААС-специфичных РКИ');
    expect(text).not.toContain('500');
    expect(text).not.toMatch(/\b\d+(?:[.,]\d+)?\s*(?:мг|mg|мкг|mcg|iu|ме)\b/i);
    assertValidNode(l0);
  });

  it('L1: делод-неделя 4 показывает фактическую цепочку pct 0.60 × вес ×0.6 и rationale/пробелы', () => {
    const w4 = explainWeek(basePlan, 4);
    const text = nodeText(w4);
    expect(w4.id).toBe('week:4');
    expect(w4.level).toBe('week');
    expect(w4.ref?.week).toBe(4);
    expect(basePlan.weeksData[3].phase).toBe('deload');
    expect(text).toContain('делод');
    expect(text).toMatch(/pct\s+0\.60\s*×\s*вес\s*×0\.6/);
    expect(text).toContain('1096-1099');
    expect(text).toContain('volumeTag не задан');
    expect(w4.provenance).toBe('trace');
    expect((w4.dataGaps || []).join(' ')).toContain('decisionTrace');
    assertValidNode(w4);

    const w1 = explainWeek(basePlan, 1);
    const t1 = nodeText(w1);
    expect(w1.summary).toContain('накопление');
    expect(t1).toContain('phaseSource=phaseForWeek');
    expect(t1).toContain('autoDeload=false');
    // Legacy-неделя без trace по-прежнему восстанавливает формулу phaseForWeek/autoDeloadWeeks.
    const legacyPlan = JSON.parse(JSON.stringify(basePlan)) as any;
    delete legacyPlan.decisionTrace;
    expect(nodeText(explainWeek(legacyPlan, 1))).toContain('autoDeloadWeeks');
    assertValidNode(w1);

    const missing = explainWeek(basePlan, 99);
    expect(missing.uncertainty?.level).toBe('no_data');
    expect(missing.dataGaps?.length).toBeGreaterThan(0);
    assertValidNode(missing);
  });

  it('L1: по одной неделе на неделю плана, поля совпадают с планом', () => {
    const nodes = buildStrengthPlanExplanations(basePlan).filter((n) => n.level === 'week');
    expect(nodes.length).toBe(basePlan.weeksData.length);
    nodes.forEach((n, i) => {
      const wk = basePlan.weeksData[i];
      expect(n.id).toBe(`week:${wk.week}`);
      const text = nodeText(n);
      expect(text).toContain(`totalSets=${wk.totalSets}`);
      expect(text).toContain(`totalTonnage=${wk.totalTonnage}`);
      expect(text).toContain(wk.phase);
      expect(text).toContain(String(wk.sessions.length));
      assertValidNode(n);
    });
  });

  it('L2: день — sessionTag, мышцы SS_TAG_MUSCLES, фокус SS_SESSION_FOCUS, характер, делод-день «лёг»', () => {
    const wk1 = basePlan.weeksData[0];
    const sess = wk1.sessions[0];
    const d = explainDay(basePlan, 1, sess.day);
    const text = nodeText(d);
    expect(d.id).toBe(`day:1:${sess.day}`);
    expect(d.level).toBe('day');
    expect(d.ref?.week).toBe(1);
    expect(d.ref?.day).toBe(sess.day);
    expect(text).toContain(sess.sessionTag);
    expect(text).toContain('SS_TAG_MUSCLES');
    expect(text).toContain('SS_SESSION_FOCUS');
    expect(text).toContain('quads');
    expect(text).toContain(`упражнений: ${sess.exercises.length}`);
    expect(d.provenance).toBe('trace');
    assertValidNode(d);

    const wk4 = basePlan.weeksData[3];
    const s4 = wk4.sessions[0];
    const d4 = explainDay(basePlan, 4, s4.day);
    expect(s4.character).toBe('лёг');
    expect(d4.title).toContain('лёг');
    expect(d4.summary).toContain('делод');
    assertValidNode(d4);

    const missing = explainDay(basePlan, 1, 99);
    expect(missing.uncertainty?.level).toBe('no_data');
    expect(missing.dataGaps?.length).toBeGreaterThan(0);
    assertValidNode(missing);
  });

  it('L3: упражнение — exerciseWhy what/why/mistakes, техника/альтернативы, source+evidence, честный gap по selections', () => {
    const sess = basePlan.weeksData[0].sessions[0];
    const ex = sess.exercises[0];
    const why = exerciseWhy(ex.id);
    expect(why).not.toBeNull();
    const node = explainExercise(basePlan, 1, sess.day, 0);
    const text = nodeText(node);
    expect(node.id).toBe(`ex:1:${sess.day}:0:0`);
    expect(node.level).toBe('exercise');
    expect(node.ref?.exerciseId).toBe(ex.id);
    expect(node.ref?.exerciseIndex).toBe(0);
    expect(node.ref?.occurrence).toBe(0);
    expect(node.summary).toContain(why!.what);
    expect(text).toContain(why!.why);
    expect(text).toContain(why!.mistakes);
    expect(text).toContain('exerciseWhy.what');
    expect(text).toContain('техника');
    expect(text).toContain('альтернативы');
    expect(node.source).toContain(why!.source);
    expect(node.evidence).toBeTruthy();
    expect(ALLOWED_EVIDENCE).toContain(node.evidence!.level);
    expect(text).toContain('decisionTrace.selections');
    expect(text).toContain('пул ');
    expect(node.provenance).toBe('trace');
    expect(node.handEdited).toBeUndefined();
    expect(node.dataGaps?.join(' ') || '').not.toContain('decisionTrace.selections');
    assertValidNode(node);

    // Legacy-план без trace: честный gap и ссылка на POOL_BY_TAG/selectDiverse.
    const legacy = JSON.parse(JSON.stringify(basePlan)) as any;
    delete legacy.decisionTrace;
    const legacyNode = explainExercise(legacy, 1, sess.day, 0);
    const legacyText = nodeText(legacyNode);
    expect(legacyText).toContain('decisionTrace.selections');
    expect(legacyText).toContain('POOL_BY_TAG');
    expect(legacyNode.provenance).toBe('derived');
    expect(legacyNode.dataGaps?.join(' ')).toContain('decisionTrace');
    assertValidNode(legacyNode);

    const missing = explainExercise(basePlan, 1, sess.day, 999);
    expect(missing.uncertainty?.level).toBe('no_data');
    assertValidNode(missing);
  });

  it('L4: вес/повторы/RIR соответствуют сету; формула сходится с фактическим весом (обычная и делод)', () => {
    const sess = basePlan.weeksData[0].sessions[0];
    const ex = sess.exercises[0];
    const ws = ex.workSets[0];
    const node = explainSet(basePlan, 1, sess.day, 0, 0);
    const text = nodeText(node);
    expect(node.id).toBe(`set:1:${sess.day}:0:0:0`);
    expect(node.level).toBe('set');
    expect(node.ref?.exerciseId).toBe(ex.id);
    expect(node.ref?.setIndex).toBe(0);
    expect(node.title).toContain(`${ws.weight} кг`);
    expect(node.summary).toContain(`${ws.weight} кг =`);
    expect(node.summary).toContain(`повторы ${ws.reps}`);
    expect(node.summary).toContain(`RIR: ${ws.rir}`);
    expect(text).toContain('basePmFor');
    expect(text).toContain('pctForSS');
    expect(text).toContain('2.5');
    expect(text).toContain('Формула (шаг 3, база)');
    expect(node.handEdited).toBeUndefined();
    expect(node.provenance).toBe('trace');
    expect(node.dataGaps?.join(' ') || '').not.toContain('decisionTrace отсутствует');
    assertValidNode(node);

    const wk4 = basePlan.weeksData[3];
    const s4 = wk4.sessions[0];
    const ex4 = s4.exercises[0];
    const ws4 = ex4.workSets[0];
    const n4 = explainSet(basePlan, 4, s4.day, 0, 0);
    const t4 = nodeText(n4);
    expect(t4).toContain('делод');
    expect(t4).toContain('×0.6');
    expect(n4.summary).toContain(`${ws4.weight} кг =`);
    expect(n4.handEdited).toBeUndefined();
    assertValidNode(n4);

    const missing = explainSet(basePlan, 1, sess.day, 0, 999);
    expect(missing.uncertainty?.level).toBe('no_data');
    assertValidNode(missing);
  });

  it('L4: отсутствие rir → «нет данных», RIR/RPE не выдумываются', () => {
    const clone = JSON.parse(JSON.stringify(basePlan)) as StrengthSportPlan;
    const sess = clone.weeksData[0].sessions[0];
    delete (sess.exercises[0].workSets[0] as any).rir;
    const node = explainSet(clone, 1, sess.day, 0, 0);
    const text = nodeText(node);
    expect(node.summary).toContain('RIR: нет данных');
    expect(text).toContain('RIR отсутствует');
    expect(text).toContain('не вычисляются и не выдумываются');
    expect(node.dataGaps?.join(' ')).toContain('rir');
    expect(text).not.toMatch(/RIR:\s*0\b/);
    assertValidNode(node);
  });

  it('L4: ручная правка веса без trace → нет ложного handEdited, provenance derived, dataGaps', () => {
    const clone = JSON.parse(JSON.stringify(basePlan)) as StrengthSportPlan;
    delete (clone as any).decisionTrace;
    const sess = clone.weeksData[0].sessions[0];
    const ws = sess.exercises[0].workSets[0];
    const original = ws.weight;
    ws.weight = original + 12.5;
    const node = explainSet(clone, 1, sess.day, 0, 0);
    const text = nodeText(node);
    expect(node.handEdited).toBeUndefined();
    expect(node.provenance).toBe('derived');
    expect(text).toContain('расчётная трассировка (decisionTrace) недоступна');
    expect(node.summary).toContain(`${original + 12.5} кг`);
    expect(node.summary).toContain('RIR:');
    expect(node.dataGaps?.join(' ')).toMatch(/недоступна|≠/);
    expect(text).not.toContain('изменено вручную');
    assertValidNode(node);
  });

  it('L4: ручная правка без trace на делод-неделе тоже не ставит handEdited', () => {
    const clone = JSON.parse(JSON.stringify(basePlan)) as StrengthSportPlan;
    delete (clone as any).decisionTrace;
    const sess = clone.weeksData[3].sessions[0];
    const ws = sess.exercises[0].workSets[0];
    ws.weight = (ws.weight || 0) + 10;
    const node = explainSet(clone, 4, sess.day, 0, 0);
    expect(node.handEdited).toBeUndefined();
    expect(node.provenance).toBe('derived');
    expect(nodeText(node)).toContain('расчётная трассировка (decisionTrace) недоступна');
    assertValidNode(node);
  });

  it('legacy без source/inputSnapshot: «происхождение не записано», честные пробелы, без падений', () => {
    const clone = JSON.parse(JSON.stringify(basePlan)) as any;
    delete clone.source;
    delete clone.inputSnapshot;
    delete clone.decisionTrace;
    const l0 = explainPlan(clone);
    const t0 = nodeText(l0);
    expect(t0).toContain('происхождение не записано');
    expect(t0).toContain('inputSnapshot отсутствует');
    expect(l0.dataGaps?.join(' ')).toContain('inputSnapshot');
    assertValidNode(l0);

    const exNode = explainExercise(clone, 1, 1, 0);
    assertValidNode(exNode);
    expect(exNode.dataGaps?.join(' ')).toContain('inputSnapshot');

    const setNode = explainSet(clone, 1, 1, 0, 0);
    assertValidNode(setNode);
    expect(setNode.provenance).toBe('derived');
    expect(setNode.handEdited).toBeUndefined();
    const ts = nodeText(setNode);
    expect(ts).toContain('inputSnapshot отсутствует');
    expect(ts).toContain('расчётная трассировка (decisionTrace) недоступна');
  });

  it('decisionTrace: selections/phase/volume используются; ручная правка с trace → handEdited + provenance manual', () => {
    const clone = JSON.parse(JSON.stringify(basePlan)) as any;
    const sess = clone.weeksData[0].sessions[0];
    const chosen = sess.exercises.map((e: any) => e.id);
    clone.decisionTrace = {
      v: 1,
      weeks: clone.weeksData.map((w: any) => ({
        week: w.week,
        phaseSource: w.week === 4 ? 'autoDeload' : 'phaseForWeek',
        autoDeload: w.week === 4,
        volume: { before: 100, requested: 100, target: 100, after: 100, sources: [] },
      })),
      selections: [
        {
          week: 1,
          day: sess.day,
          tag: sess.sessionTag,
          pool: 12,
          afterFilters: 7,
          chosen,
          focus: null,
          weakPoints: [],
        },
      ],
      modifiers: [],
    };

    const tw = explainWeek(clone, 4);
    expect(tw.provenance).toBe('trace');
    expect(tw.details.join(' ')).toContain('decisionTrace.weeks');
    expect(tw.details.join(' ')).toContain('autoDeload=true');
    expect(tw.details.join(' ')).toContain('decisionTrace.weeks.volume');
    assertValidNode(tw);

    const tx = explainExercise(clone, 1, sess.day, 0);
    expect(tx.provenance).toBe('trace');
    const txText = nodeText(tx);
    expect(txText).toContain('пул 12 → после фильтров 7');
    expect(txText).not.toContain('decisionTrace.selections для недели 1, дня');
    assertValidNode(tx);

    const ts = explainSet(clone, 1, sess.day, 0, 0);
    expect(ts.provenance).toBe('trace');
    expect(ts.handEdited).toBeUndefined();
    assertValidNode(ts);

    const actualBefore = sess.exercises[0].workSets[0].weight;
    sess.exercises[0].workSets[0].weight = actualBefore + 5;
    const manual = explainSet(clone, 1, sess.day, 0, 0);
    expect(manual.handEdited).toBe(true);
    expect(manual.provenance).toBe('manual');
    expect(manual.summary).toMatch(/изменено вручную \(расчётное .* кг\)/);
    expect(manual.summary).toContain(`${actualBefore} кг`);
    expect(manual.summary).toContain(`${actualBefore + 5} кг`);
    expect(manual.uncertainty?.level).toBe('derived');
    assertValidNode(manual);

    // kind=manual в modifiers тоже даёт manual, даже если расчёт не совпал
    const clone2 = JSON.parse(JSON.stringify(basePlan)) as any;
    const s2 = clone2.weeksData[0].sessions[0];
    const ex2 = s2.exercises[0];
    ex2.workSets[0].weight = 100;
    clone2.decisionTrace = {
      v: 1,
      weeks: [],
      selections: [],
      modifiers: [{ week: 1, day: s2.day, exerciseId: ex2.id, occurrence: 0, kind: 'manual', value: 100 }],
    };
    const manual2 = explainSet(clone2, 1, s2.day, 0, 0);
    expect(manual2.handEdited).toBe(true);
    expect(manual2.provenance).toBe('manual');
    expect(nodeText(manual2)).toContain('decisionTrace.modifiers');
    assertValidNode(manual2);
  });

  it('includeSets: true добавляет L4; explainSet доступен всегда; без флага L4 нет', () => {
    const small = buildStrengthSportPlan(mkInput({ weeks: 2, daysPerWeek: 2 }));
    const def = buildStrengthPlanExplanations(small);
    expect(def.some((n) => n.level === 'set')).toBe(false);
    const withSets = buildStrengthPlanExplanations(small, null, { includeSets: true });
    const sets = withSets.filter((n) => n.level === 'set');
    let expectedSets = 0;
    for (const wk of small.weeksData)
      for (const s of wk.sessions) for (const e of s.exercises) expectedSets += e.workSets.length;
    expect(sets.length).toBe(expectedSets);
    expect(sets[0].id).toMatch(/^set:1:\d+:\d+:\d+:\d+$/);
    withSets.forEach(assertValidNode);

    const node = explainSet(small, 1, small.weeksData[0].sessions[0].day, 0, 0);
    expect(node.level).toBe('set');
    assertValidNode(node);
  });

  it('maxNodes ограничивает список и помечает обрезку в dataGaps; 0 → пусто', () => {
    const all = buildStrengthPlanExplanations(basePlan);
    expect(all.length).toBeGreaterThan(5);
    const limited = buildStrengthPlanExplanations(basePlan, null, { maxNodes: 5 });
    expect(limited.length).toBe(5);
    expect(limited[0].id).toBe('plan');
    expect(limited[limited.length - 1].dataGaps?.join(' ')).toContain('maxNodes');
    limited.forEach(assertValidNode);
    expect(buildStrengthPlanExplanations(basePlan, null, { maxNodes: 0 })).toEqual([]);
  });

  it('formatPlanExplanationsText: заголовок/уровень/summary/details/Источник, стабильно, без доз', () => {
    const nodes = buildStrengthPlanExplanations(basePlan, null, { includeSets: true });
    const text = formatPlanExplanationsText(nodes);
    expect(text).toContain('Источник:');
    expect(text).toContain('[L0 · план]');
    expect(text).toContain('[L1 · неделя]');
    expect(text).toContain('[L2 · день]');
    expect(text).toContain('[L3 · упражнение]');
    expect(text).toContain('[L4 · сет/вес]');
    expect(text).toContain(explainPlan(basePlan).title);
    expect(formatPlanExplanationsText(nodes)).toBe(text);
    expect(formatPlanExplanationsText([])).toBe('');
    expect(text).not.toMatch(/\b\d+(?:[.,]\d+)?\s*(?:мг|mg|мкг|mcg|iu|ме)\b/i);
    expect(text).not.toContain('undefined');
    expect(text).not.toContain('NaN');
  });

  it('цикл ss-ta-general-8 faithful: L0–L4, детерминизм, вес сета совпадает, честные пробелы', () => {
    const before = JSON.stringify(cyclePlan);
    const nodes = buildStrengthPlanExplanations(cyclePlan);
    expect(JSON.stringify(cyclePlan)).toBe(before);
    expect(nodes.length).toBeGreaterThan(10);
    nodes.forEach(assertValidNode);

    const l0 = explainPlan(cyclePlan);
    const t0 = nodeText(l0);
    expect(t0).toContain('ss-ta-general-8');
    expect(t0).toContain('faithful');
    expect(t0).toContain('mrvMult = 1.00');
    expect(t0).toContain('дозы не назначаются');
    expect(l0.provenance).toBe('trace');
    assertValidNode(l0);

    const w1 = explainWeek(cyclePlan, 1);
    expect(w1.details.join(' ')).toContain('decisionTrace.weeks');
    expect(w1.details.join(' ')).toContain('phaseSource=template');
    expect(w1.provenance).toBe('trace');
    assertValidNode(w1);

    const sess = cyclePlan.weeksData[0].sessions[0];
    const ex = sess.exercises[0];
    const ws = ex.workSets[0];
    const why = exerciseWhy(ex.id);
    expect(why).not.toBeNull();
    const exNode = explainExercise(cyclePlan, 1, sess.day, 0);
    expect(exNode.summary).toContain(why!.what);
    assertValidNode(exNode);

    const setNode = explainSet(cyclePlan, 1, sess.day, 0, 0);
    const ts = nodeText(setNode);
    expect(setNode.title).toContain(`${ws.weight} кг`);
    expect(setNode.summary).toContain(`${ws.weight} кг`);
    expect(ts).toContain('цикл');
    expect(ts).toContain('pct');
    expect(setNode.handEdited).toBeUndefined();
    expect(setNode.provenance).toBe('trace');
    expect(setNode.dataGaps?.join(' ') || '').not.toContain('decisionTrace отсутствует');
    assertValidNode(setNode);
  });

  it('тейпер (goal peaking, taperWeeks 1): множители WL_TAPER из существующих правил', () => {
    const peakPlan = buildStrengthSportPlan(mkInput({ weeks: 6, goal: 'peaking', taperWeeks: 1 }));
    const w6 = explainWeek(peakPlan, 6);
    const t6 = nodeText(w6);
    expect(w6.title).toContain('тейпер');
    expect(t6).toContain('WL_TAPER');
    expect(t6).toContain('×0.9');
    expect(w6.evidence?.level).toBe('low');
    assertValidNode(w6);

    const sess = peakPlan.weeksData[5].sessions[0];
    const ws = sess.exercises[0].workSets[0];
    const n = explainSet(peakPlan, 6, sess.day, 0, 0);
    expect(n.summary).toContain(`${ws.weight} кг =`);
    expect(n.handEdited).toBeUndefined();
    expect(n.evidence?.level).toBe('low');
    assertValidNode(n);
  });

  it('дубли exerciseId различаются occurrence и стабильными id', () => {
    const clone = JSON.parse(JSON.stringify(basePlan)) as StrengthSportPlan;
    const sess = clone.weeksData[0].sessions[0];
    const id0 = sess.exercises[0].id;
    const beforeCount = sess.exercises.filter((e) => e.id === id0).length;
    sess.exercises.push(JSON.parse(JSON.stringify(sess.exercises[0])));
    const nodes = buildStrengthPlanExplanations(clone);
    const dup = nodes.filter(
      (n) => n.level === 'exercise' && n.ref?.week === 1 && n.ref?.day === sess.day && n.ref?.exerciseId === id0,
    );
    expect(dup.length).toBe(beforeCount + 1);
    expect(new Set(dup.map((n) => n.id)).size).toBe(dup.length);
    expect(dup[dup.length - 1].ref?.occurrence).toBe(beforeCount);
    expect(dup[dup.length - 1].id).toBe(`ex:1:${sess.day}:${sess.exercises.length - 1}:${beforeCount}`);
    const setNode = explainSet(clone, 1, sess.day, sess.exercises.length - 1, 0);
    expect(setNode.ref?.occurrence).toBe(beforeCount);
    assertValidNode(setNode);
  });

  it('производительность: 16×6 план — L0–L3 без квадратичных проходов, ≤ 100 мс', () => {
    const big = buildStrengthSportPlan(mkInput({ weeks: 16, daysPerWeek: 6, level: 'enhanced' }));
    expect(big.weeksData.length).toBe(16);
    const t0 = performance.now();
    const nodes = buildStrengthPlanExplanations(big);
    const elapsed = performance.now() - t0;
    expect(nodes.filter((n) => n.level === 'plan').length).toBe(1);
    expect(nodes.filter((n) => n.level === 'week').length).toBe(big.weeksData.length);
    const days = big.weeksData.reduce((acc, w) => acc + w.sessions.length, 0);
    expect(nodes.filter((n) => n.level === 'day').length).toBe(days);
    expect(elapsed).toBeLessThan(100);
    nodes.slice(0, 20).forEach(assertValidNode);
  });

  it('source-guard: в файле движка нет литералов PMID/DOI/http, у всех узлов источник и валидный evidence', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/engines/strength-sport/strength-sport-plan-explanations.engine.ts'),
      'utf8',
    );
    expect(src).not.toMatch(/PMID|DOI|https?:\/\//);
    const nodes = buildStrengthPlanExplanations(basePlan, null, { includeSets: true });
    for (const n of nodes) {
      assertValidNode(n);
      expect(n.source.every((s) => typeof s === 'string' && s.trim().length > 0)).toBe(true);
      expect(n.summary + '\n' + n.details.join('\n')).not.toMatch(/\b\d+(?:[.,]\d+)?\s*(?:мг|mg|мкг|mcg|iu|ме)\b/i);
    }
  });
});
