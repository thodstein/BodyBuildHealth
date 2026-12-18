/**
 * ss-wave15-safety-advisory.test.ts — волна 15 (ТА/стронг): движок
 * «боль / красные флаги / возврат» (паритет с BB, без новых медчисел).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  SS_PAIN_LOG_KEY,
  assessPainSS,
  assessRedFlagsSS,
  buildReturnToPlanSS,
  evaluateReturnCriteriaSS,
  scaleUpGateSS,
  type PainCheckInputSS,
  type RedFlagsSS,
  type ReturnCriteriaSSInput,
} from '../strength-sport-safety-advisory.engine';

const CLEAN_FLAGS: RedFlagsSS = { acutePain: false, swelling: false, numbness: false, jointClickPain: false };

const fullCriteria = (o: Partial<ReturnCriteriaSSInput> = {}): ReturnCriteriaSSInput => ({
  painDuringLoad: 3,
  painNextMorning: 2,
  morningStiffness: 'same',
  plyoTolerated: true,
  ...o,
});

const greenPain = (o: Partial<PainCheckInputSS> = {}): PainCheckInputSS => ({
  location: 'patellar',
  during010: 2,
  nextMorning010: 1,
  ...o,
});

const fullGateInput = () => ({
  pain: greenPain(),
  flags: CLEAN_FLAGS,
  returnCriteria: fullCriteria(),
});

describe('SS_PAIN_LOG_KEY и чистота движка', () => {
  it('ключ лога боли — фиксированный', () => {
    expect(SS_PAIN_LOG_KEY).toBe('he_ss_pain_log_v1');
  });

  it('исходник без localStorage/Date/random/document/window', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/engines/strength-sport/strength-sport-safety-advisory.engine.ts'),
      'utf8',
    );
    expect(src).not.toMatch(/localStorage|sessionStorage|Date\.now|new Date\(|Math\.random|document\.|window\./);
  });
});

describe('assessPainSS — правило Silbernagel', () => {
  it('пустой вход → not_tested, но disclaimer/source заполнены', () => {
    const v = assessPainSS({});
    expect(v.tested).toBe(false);
    expect(v.level).toBe('not_tested');
    expect(v.text).toMatch(/не заполнен/);
    expect(v.advice).toBe('');
    expect(v.disclaimer).toMatch(/не диагноз/);
    expect(v.disclaimer).toMatch(/не лечение/);
    expect(v.disclaimer).toMatch(/скрининг/);
    expect(v.disclaimer).toMatch(/врач/);
    expect(v.source).toContain('17307888');
    expect(v.source).toMatch(/JOSPT/);
  });

  it('только location или мусор → not_tested (без падения)', () => {
    expect(assessPainSS({ location: 'achilles' }).level).toBe('not_tested');
    expect(assessPainSS(undefined as never).level).toBe('not_tested');
    expect(assessPainSS(null as never).level).toBe('not_tested');
    expect(assessPainSS('garbage' as never).level).toBe('not_tested');
    expect(assessPainSS({ during010: NaN, nextMorning010: 'abc' as never }).level).toBe('not_tested');
  });

  it('зелёный на границе: 5 днём, 4 утром', () => {
    const v = assessPainSS({ location: 'patellar', during010: 5, nextMorning010: 4 });
    expect(v.tested).toBe(true);
    expect(v.level).toBe('green');
    expect(v.text).toMatch(/Колено/);
    expect(v.text).toMatch(/зелёный/);
    expect(v.text).toMatch(/5\/10 днём, 4\/10 утром/);
    expect(v.advice.length).toBeGreaterThan(10);
    expect(v.disclaimer.length).toBeGreaterThan(10);
    expect(v.source.length).toBeGreaterThan(10);
  });

  it('во время не указано, но есть утро <5 → зелёный с прочерком утром', () => {
    const v = assessPainSS({ during010: 2 });
    expect(v.level).toBe('green');
    expect(v.text).toMatch(/—\/10 утром/);
  });

  it('красный: во время >5 (6/10)', () => {
    const v = assessPainSS({ location: 'achilles', during010: 6, nextMorning010: 2 });
    expect(v.level).toBe('red');
    expect(v.text).toMatch(/Ахилл/);
    expect(v.text).toMatch(/6\/10/);
    expect(v.advice).toMatch(/≤3/);
  });

  it('красный: утро = 5 — правило «<5 на следующее утро»', () => {
    const v = assessPainSS({ during010: 3, nextMorning010: 5 });
    expect(v.level).toBe('red');
    expect(v.text).toMatch(/5\/10 на утро/);
    expect(v.text).toMatch(/≥5/);
  });

  it('утро = 4 ещё не красный', () => {
    expect(assessPainSS({ during010: 3, nextMorning010: 4 }).level).toBe('green');
  });

  it('красный: ночная боль — до цифр', () => {
    const v = assessPainSS({ location: 'shoulder', during010: 1, nextMorning010: 1, nightPain: true });
    expect(v.level).toBe('red');
    expect(v.text).toMatch(/Плечо/);
    expect(v.text).toMatch(/ночная\/резкая/);
  });

  it('красный: резкая боль без цифр — tested=true', () => {
    const v = assessPainSS({ sharp: true });
    expect(v.tested).toBe(true);
    expect(v.level).toBe('red');
    expect(v.text).toMatch(/^Боль:/);
  });

  it('жёлтый: боль растёт от недели к неделе', () => {
    const v = assessPainSS({ location: 'elbow', during010: 3, nextMorning010: 2, weeksRising: true });
    expect(v.level).toBe('yellow');
    expect(v.text).toMatch(/Локоть/);
    expect(v.text).toMatch(/растёт/);
    expect(v.advice).toMatch(/3–7/);
  });

  it('жёлтый: только weeksRising без цифр → tested=true, yellow (не not_tested)', () => {
    const v = assessPainSS({ weeksRising: true });
    expect(v.tested).toBe(true);
    expect(v.level).toBe('yellow');
    expect(v.text).toMatch(/растёт/);
    expect(v.advice).toMatch(/3–7/);
  });

  it('жёлтый: weeksRising при зелёных цифрах (≤5 днём, утро <5) всё равно yellow', () => {
    const v = assessPainSS({ during010: 0, nextMorning010: 0, weeksRising: true });
    expect(v.tested).toBe(true);
    expect(v.level).toBe('yellow');
    expect(v.text).toMatch(/растёт/);
  });

  it('жёлтый: «во время» не замерено — правило неполное', () => {
    const v = assessPainSS({ location: 'lower_back', nextMorning010: 2 });
    expect(v.tested).toBe(true);
    expect(v.level).toBe('yellow');
    expect(v.text).toMatch(/Поясница/);
    expect(v.text).toMatch(/«во время» не замерено/);
    expect(v.advice).toMatch(/Замерь/);
  });

  it('все локации имеют RU-подписи, пустая/неизвестная → «Боль»', () => {
    const cases: Array<[PainCheckInputSS['location'], string]> = [
      ['patellar', 'Колено (связка надколенника)'],
      ['achilles', 'Ахилл'],
      ['elbow', 'Локоть (тендинопатия)'],
      ['shoulder', 'Плечо'],
      ['lower_back', 'Поясница'],
      ['other', 'Другое'],
    ];
    for (const [location, label] of cases) {
      const v = assessPainSS({ location, during010: 1 });
      expect(v.text.startsWith(`${label}:`)).toBe(true);
    }
    expect(assessPainSS({ location: '', during010: 1 }).text.startsWith('Боль:')).toBe(true);
    expect(assessPainSS({ location: null, during010: 1 }).text.startsWith('Боль:')).toBe(true);
    expect(assessPainSS({ location: 'unknown' as never, during010: 1 }).text.startsWith('Боль:')).toBe(true);
  });

  it('клампинг 0..10: 12 → 10 (red), -4 → 0 (green)', () => {
    const high = assessPainSS({ during010: 12 });
    expect(high.level).toBe('red');
    expect(high.text).toMatch(/10\/10/);
    const low = assessPainSS({ during010: -4, nextMorning010: 0 });
    expect(low.level).toBe('green');
    expect(low.text).toMatch(/0\/10 днём, 0\/10 утром/);
  });

  it('строковые/пустые значения не ломают: пустая строка = не замерено', () => {
    const v = assessPainSS({ during010: '' as never, nextMorning010: 2 });
    expect(v.level).toBe('yellow');
    expect(v.text).toMatch(/не замерено/);
    const red = assessPainSS({ during010: 'abc' as never, nightPain: true });
    expect(red.level).toBe('red');
  });

  it('вход не мутируется', () => {
    const input: PainCheckInputSS = {
      location: 'achilles',
      during010: 6,
      nextMorning010: 4,
      weeksRising: true,
      nightPain: false,
      sharp: false,
    };
    const before = JSON.stringify(input);
    assessPainSS(input);
    expect(JSON.stringify(input)).toBe(before);
  });
});

describe('assessRedFlagsSS — скрининг красных флагов', () => {
  it('пусто → активных нет, не заблокировано, «Красных флагов нет»', () => {
    const r = assessRedFlagsSS(CLEAN_FLAGS);
    expect(r.active).toBe(false);
    expect(r.blocked).toBe(false);
    expect(r.items).toEqual([]);
    expect(r.text).toMatch(/Красных флагов нет/);
    expect(r.text).toMatch(/не диагноз/);
    expect(r.text).toMatch(/врач/);
  });

  it('hard-флаги (острая боль / отёк / онемение) → стоп и blocked', () => {
    const acute = assessRedFlagsSS({ ...CLEAN_FLAGS, acutePain: true });
    expect(acute.active).toBe(true);
    expect(acute.blocked).toBe(true);
    expect(acute.items).toEqual(['острая боль']);
    expect(acute.text).toMatch(/Стоп/);
    expect(acute.text).toMatch(/острая боль/);
    expect(acute.text).toMatch(/врач/);

    const swelling = assessRedFlagsSS({ ...CLEAN_FLAGS, swelling: true });
    expect(swelling.blocked).toBe(true);
    expect(swelling.items).toEqual(['отёк']);

    const numb = assessRedFlagsSS({ ...CLEAN_FLAGS, numbness: true });
    expect(numb.blocked).toBe(true);
    expect(numb.items).toEqual(['онемение/покалывание']);
  });

  it('мягкий флаг (щелчки с болью) → осторожно, НЕ blocked', () => {
    const r = assessRedFlagsSS({ ...CLEAN_FLAGS, jointClickPain: true });
    expect(r.active).toBe(true);
    expect(r.blocked).toBe(false);
    expect(r.items).toEqual(['щелчки с болью']);
    expect(r.text).toMatch(/Осторожно/);
    expect(r.text.startsWith('Стоп')).toBe(false);
    expect(r.text).toMatch(/врач/);
  });

  it('hard + soft вместе → blocked и оба пункта в порядке ключей', () => {
    const r = assessRedFlagsSS({ ...CLEAN_FLAGS, acutePain: true, jointClickPain: true });
    expect(r.blocked).toBe(true);
    expect(r.items).toEqual(['острая боль', 'щелчки с болью']);
    expect(r.text).toMatch(/Стоп/);
  });

  it('мусорный/отсутствующий вход не ломает и не даёт ложный стоп', () => {
    for (const bad of [null, undefined, 'garbage', 42, []]) {
      const r = assessRedFlagsSS(bad as never);
      expect(r.active).toBe(false);
      expect(r.blocked).toBe(false);
      expect(r.items).toEqual([]);
    }
    const nonBool = assessRedFlagsSS({ ...CLEAN_FLAGS, acutePain: 'yes' as never });
    expect(nonBool.active).toBe(false);
    expect(nonBool.blocked).toBe(false);
  });

  it('вход не мутируется', () => {
    const flags: RedFlagsSS = { acutePain: true, swelling: false, numbness: false, jointClickPain: true };
    const before = JSON.stringify(flags);
    assessRedFlagsSS(flags);
    expect(JSON.stringify(flags)).toBe(before);
  });
});

describe('buildReturnToPlanSS — 3 ступени возврата', () => {
  it('3 ступени: 0% → 50% (RIR+3) → 100% (по плану)', () => {
    const plan = buildReturnToPlanSS('острая боль');
    expect(plan.stages).toHaveLength(3);
    expect(plan.stages.map((s) => s.stage)).toEqual([1, 2, 3]);
    expect(plan.stages.map((s) => s.action.volumeMult)).toEqual([0, 0.5, 1]);
    expect(plan.stages.map((s) => s.action.rirShift)).toEqual([0, 3, 0]);
    expect(plan.stages[0].volume).toMatch(/0%/);
    expect(plan.stages[1].volume).toMatch(/50%/);
    expect(plan.stages[2].volume).toMatch(/100%/);
    expect(plan.stages[0].rir).toBe('—');
    expect(plan.stages[1].rir).toBe('RIR+3');
    expect(plan.stages[2].rir).toBe('по плану');
    expect(plan.stages[0].title).toMatch(/техника/);
    expect(plan.stages[1].title).toMatch(/половина/);
    expect(plan.stages[2].title).toMatch(/полный возврат/);
  });

  it('ступень 1 банит паттерны жим/тяга/присед/press/row/pull/squat/deadlift, 2–3 — пусто', () => {
    const plan = buildReturnToPlanSS('боль');
    expect(plan.stages[0].action.bannedPatterns).toEqual([
      'жим',
      'тяга',
      'присед',
      'press',
      'row',
      'pull',
      'squat',
      'deadlift',
    ]);
    expect(plan.stages[1].action.bannedPatterns).toEqual([]);
    expect(plan.stages[2].action.bannedPatterns).toEqual([]);
  });

  it('причина попадает в note и text; note ступени 1 зовёт к врачу', () => {
    const plan = buildReturnToPlanSS('ахилл');
    expect(plan.stages[0].note).toContain('Причина: ахилл');
    expect(plan.stages[0].note).toMatch(/Изометрия/);
    expect(plan.stages[0].note).toMatch(/к врачу/);
    expect(plan.stages[1].note).toMatch(/безболезненные/);
    expect(plan.stages[2].note).toMatch(/2 недел/);
    expect(plan.text).toContain('«ахилл»');
    expect(plan.text).toMatch(/техника → 50% → полный объём/);
  });

  it('без причины/пустая/мусор → «флаги»', () => {
    expect(buildReturnToPlanSS().text).toContain('«флаги»');
    expect(buildReturnToPlanSS(null).stages[0].note).toContain('Причина: флаги');
    expect(buildReturnToPlanSS('   ').stages[0].note).toContain('Причина: флаги');
    expect(buildReturnToPlanSS(42 as never).text).toContain('«флаги»');
  });

  it('disclaimer: ручной переход, не автопереход, не диагноз, врач', () => {
    const { disclaimer } = buildReturnToPlanSS('боль');
    expect(disclaimer).toMatch(/не диагноз/);
    expect(disclaimer).toMatch(/не лечение/);
    expect(disclaimer).toMatch(/ручной/);
    expect(disclaimer).toContain('боли нет N дней');
    expect(disclaimer).toMatch(/автопереход/);
    expect(disclaimer).toMatch(/врач/);
  });

  it('каждый вызов возвращает свежие массивы (мутация результата не течёт)', () => {
    const first = buildReturnToPlanSS('боль');
    first.stages[0].action.bannedPatterns.push('hack');
    first.stages[1].action.bannedPatterns.push('hack');
    const second = buildReturnToPlanSS('боль');
    expect(second.stages[0].action.bannedPatterns).toHaveLength(8);
    expect(second.stages[1].action.bannedPatterns).toEqual([]);
    expect(second.stages[0]).not.toBe(first.stages[0]);
  });
});

describe('evaluateReturnCriteriaSS — измеримые критерии выхода', () => {
  const ids = ['pain_load', 'pain_next_morning', 'morning_stiffness', 'plyo'];

  it('пустой/null/undefined вход → все no_data, allMet=false (нет данных ≠ «всё хорошо»)', () => {
    for (const bad of [{}, null, undefined, 'garbage']) {
      const r = evaluateReturnCriteriaSS(bad as never);
      expect(r.criteria).toHaveLength(4);
      expect(r.criteria.map((c) => c.id)).toEqual(ids);
      expect(r.criteria.every((c) => c.state === 'no_data')).toBe(true);
      expect(r.metCount).toBe(0);
      expect(r.filled).toBe(0);
      expect(r.total).toBe(4);
      expect(r.allMet).toBe(false);
      expect(r.blocked).toBe(false);
      expect(r.text).toContain('нет данных');
    }
  });

  it('все 4 критерия met → allMet, без blocked, «обсуждать следующую ступень»', () => {
    const r = evaluateReturnCriteriaSS(fullCriteria());
    expect(r.metCount).toBe(4);
    expect(r.filled).toBe(4);
    expect(r.total).toBe(4);
    expect(r.allMet).toBe(true);
    expect(r.blocked).toBe(false);
    expect(r.text).toMatch(/обсуждать следующую ступень/);
    expect(r.text).toMatch(/переход остаётся за вами/);
  });

  it('граница боли при нагрузке: 5 = met, 6 = not_met', () => {
    expect(evaluateReturnCriteriaSS(fullCriteria({ painDuringLoad: 5 })).criteria[0].state).toBe('met');
    expect(evaluateReturnCriteriaSS(fullCriteria({ painDuringLoad: 6 })).criteria[0].state).toBe('not_met');
    expect(evaluateReturnCriteriaSS(fullCriteria({ painDuringLoad: 0 })).criteria[0].state).toBe('met');
  });

  it('граница утренней боли: 4 = met, 5 = not_met', () => {
    expect(evaluateReturnCriteriaSS(fullCriteria({ painNextMorning: 4 })).criteria[1].state).toBe('met');
    expect(evaluateReturnCriteriaSS(fullCriteria({ painNextMorning: 5 })).criteria[1].state).toBe('not_met');
    expect(evaluateReturnCriteriaSS(fullCriteria({ painNextMorning: 0 })).criteria[1].state).toBe('met');
  });

  it('утренняя скованность: worse = not_met, same/better = met', () => {
    expect(evaluateReturnCriteriaSS(fullCriteria({ morningStiffness: 'worse' })).criteria[2].state).toBe('not_met');
    expect(evaluateReturnCriteriaSS(fullCriteria({ morningStiffness: 'same' })).criteria[2].state).toBe('met');
    expect(evaluateReturnCriteriaSS(fullCriteria({ morningStiffness: 'better' })).criteria[2].state).toBe('met');
  });

  it('плиометрика: false = not_met, true = met', () => {
    expect(evaluateReturnCriteriaSS(fullCriteria({ plyoTolerated: false })).criteria[3].state).toBe('not_met');
    expect(evaluateReturnCriteriaSS(fullCriteria({ plyoTolerated: true })).criteria[3].state).toBe('met');
  });

  it('провал → blocked, allMet=false, текст перечисляет проваленные критерии', () => {
    const r = evaluateReturnCriteriaSS(fullCriteria({ painDuringLoad: 7, plyoTolerated: false }));
    expect(r.allMet).toBe(false);
    expect(r.blocked).toBe(true);
    expect(r.metCount).toBe(2);
    expect(r.text).toContain('Боль при нагрузке');
    expect(r.text).toContain('Плиометрика');
    expect(r.text).toMatch(/СНИЗИТЬ нагрузку/);
  });

  it('частичный ввод: введённые met, но allMet=false, счётчик «2 из 4»', () => {
    const r = evaluateReturnCriteriaSS({ painDuringLoad: 2, painNextMorning: 1 });
    expect(r.metCount).toBe(2);
    expect(r.filled).toBe(2);
    expect(r.allMet).toBe(false);
    expect(r.blocked).toBe(false);
    expect(r.text).toMatch(/Заполнено 2 из 4/);
  });

  it('у критериев есть источник и проверяемое правило', () => {
    const r = evaluateReturnCriteriaSS(fullCriteria());
    for (const c of r.criteria) {
      expect(c.label.length).toBeGreaterThan(3);
      expect(c.source.length).toBeGreaterThan(10);
      expect(c.rule).toMatch(/\d|не растёт/);
    }
    expect(r.criteria[0].source).toContain('17307888');
    expect(r.criteria[1].source).toContain('17307888');
    expect(r.criteria[2].source).toContain('17307888');
    expect(r.criteria[3].source).toContain('PMC8364697');
    expect(r.criteria[0].rule).toMatch(/≤5\/10/);
    expect(r.criteria[1].rule).toMatch(/<5\/10/);
    expect(r.criteria[3].rule).toMatch(/<5\/10/);
  });

  it('note: эвристика, не валидировался, НЕ диагноз/лечение, НЕ автопереход, врач', () => {
    const { note } = evaluateReturnCriteriaSS(fullCriteria());
    expect(note).toContain('эвристика');
    expect(note).toMatch(/не валидировался/i);
    expect(note).toMatch(/НЕ диагноз/);
    expect(note).toMatch(/не лечение/);
    expect(note).toMatch(/НЕ автопереход/);
    expect(note).toMatch(/вручную/);
    expect(note).toMatch(/врач/);
  });

  it('null/пустая строка = no_data, а НЕ 0 → met; настоящий 0 — валидные данные', () => {
    const empty = evaluateReturnCriteriaSS({
      painDuringLoad: null,
      painNextMorning: null,
      morningStiffness: null,
      plyoTolerated: null,
    });
    expect(empty.criteria.every((c) => c.state === 'no_data')).toBe(true);
    expect(empty.filled).toBe(0);
    expect(empty.allMet).toBe(false);

    const blanks = evaluateReturnCriteriaSS({
      painDuringLoad: '' as never,
      painNextMorning: '  ' as never,
      morningStiffness: '' as never,
      plyoTolerated: '' as never,
    });
    expect(blanks.criteria.every((c) => c.state === 'no_data')).toBe(true);

    const zero = evaluateReturnCriteriaSS(fullCriteria({ painDuringLoad: 0, painNextMorning: 0 }));
    expect(zero.criteria[0].state).toBe('met');
    expect(zero.criteria[1].state).toBe('met');
  });

  it('мусорные значения → no_data, не «met» и без падения', () => {
    const r = evaluateReturnCriteriaSS({
      painDuringLoad: NaN,
      painNextMorning: 'abc' as never,
      morningStiffness: 'evil' as never,
      plyoTolerated: 'true' as never,
    });
    expect(r.criteria.map((c) => c.state)).toEqual(['no_data', 'no_data', 'no_data', 'no_data']);
    expect(r.allMet).toBe(false);
    expect(r.blocked).toBe(false);
    const numStr = evaluateReturnCriteriaSS(fullCriteria({ painDuringLoad: '3' as never }));
    expect(numStr.criteria[0].state).toBe('met');
  });

  it('вход не мутируется, criteria — свежий массив на вызов', () => {
    const input = fullCriteria();
    const before = JSON.stringify(input);
    const first = evaluateReturnCriteriaSS(input);
    expect(JSON.stringify(input)).toBe(before);
    first.criteria.push({ ...first.criteria[0], id: 'hack' });
    const second = evaluateReturnCriteriaSS(input);
    expect(second.criteria).toHaveLength(4);
  });
});

describe('scaleUpGateSS — гейт повышения нагрузки', () => {
  it('всё явно зелёное и заполнено → ok, allowed=true, причина текстом', () => {
    const g = scaleUpGateSS(fullGateInput());
    expect(g.level).toBe('ok');
    expect(g.allowed).toBe(true);
    expect(g.reason.length).toBeGreaterThan(10);
    expect(g.reason).toMatch(/Ок/);
    expect(g.reason).toMatch(/не диагноз/);
    expect(g.reason).toMatch(/врач/);
  });

  it('stop: красный уровень боли (во время >5 / ночная боль)', () => {
    const during = scaleUpGateSS({ ...fullGateInput(), pain: greenPain({ during010: 7 }) });
    expect(during.level).toBe('stop');
    expect(during.allowed).toBe(false);
    expect(during.reason).toMatch(/Стоп/);
    expect(during.reason).toMatch(/боль/);

    const night = scaleUpGateSS({ ...fullGateInput(), pain: greenPain({ nightPain: true }) });
    expect(night.level).toBe('stop');
    expect(night.allowed).toBe(false);

    const morning5 = scaleUpGateSS({ ...fullGateInput(), pain: greenPain({ nextMorning010: 5 }) });
    expect(morning5.level).toBe('stop');
  });

  it('stop: hard red flags (острая боль / отёк / онемение)', () => {
    const acute = scaleUpGateSS({ ...fullGateInput(), flags: { ...CLEAN_FLAGS, acutePain: true } });
    expect(acute.level).toBe('stop');
    expect(acute.allowed).toBe(false);
    expect(acute.reason).toMatch(/красные флаги/);
    expect(acute.reason).toMatch(/острая боль/);

    const swelling = scaleUpGateSS({ ...fullGateInput(), flags: { ...CLEAN_FLAGS, swelling: true } });
    expect(swelling.level).toBe('stop');
    const numb = scaleUpGateSS({ ...fullGateInput(), flags: { ...CLEAN_FLAGS, numbness: true } });
    expect(numb.level).toBe('stop');
  });

  it('stop: провал критериев возврата (painDuringLoad 7)', () => {
    const g = scaleUpGateSS({
      ...fullGateInput(),
      returnCriteria: fullCriteria({ painDuringLoad: 7 }),
    });
    expect(g.level).toBe('stop');
    expect(g.allowed).toBe(false);
    expect(g.reason).toMatch(/критерии возврата/);
  });

  it('caution: жёлтая боль (рост по неделям)', () => {
    const g = scaleUpGateSS({
      ...fullGateInput(),
      pain: greenPain({ weeksRising: true }),
    });
    expect(g.level).toBe('caution');
    expect(g.allowed).toBe(true);
    expect(g.reason).toMatch(/Осторожно/);
    expect(g.reason).toMatch(/жёлтый/);
  });

  it('caution: неполный/пустой замер боли (not_tested), не ложный ok', () => {
    const empty = scaleUpGateSS({ ...fullGateInput(), pain: {} });
    expect(empty.level).toBe('caution');
    expect(empty.allowed).toBe(true);
    expect(empty.reason).toMatch(/замер боли/);

    const partial = scaleUpGateSS({
      ...fullGateInput(),
      pain: greenPain({ during010: null, nextMorning010: 2 }),
    });
    expect(partial.level).toBe('caution');
    expect(partial.reason).toMatch(/жёлтый/);
  });

  it('caution: активный мягкий флаг (щелчки с болью), без stop', () => {
    const g = scaleUpGateSS({
      ...fullGateInput(),
      flags: { ...CLEAN_FLAGS, jointClickPain: true },
    });
    expect(g.level).toBe('caution');
    expect(g.allowed).toBe(true);
    expect(g.reason).toMatch(/Осторожно/);
    expect(g.reason).toMatch(/щелчки с болью/);
  });

  it('caution: частичные критерии возврата (не blocked, но allMet=false)', () => {
    const g = scaleUpGateSS({ ...fullGateInput(), returnCriteria: { painDuringLoad: 2 } });
    expect(g.level).toBe('caution');
    expect(g.allowed).toBe(true);
    expect(g.reason).toMatch(/критерии возврата/);
    expect(g.reason).toMatch(/1\/4/);
  });

  it('отсутствие данных → caution, не ложный ok и не stop', () => {
    const cases = [
      {},
      null,
      undefined,
      'garbage',
      { pain: greenPain() },
      { flags: CLEAN_FLAGS },
      { returnCriteria: fullCriteria() },
      { pain: greenPain(), flags: CLEAN_FLAGS },
      { pain: greenPain(), returnCriteria: fullCriteria() },
      { flags: CLEAN_FLAGS, returnCriteria: fullCriteria() },
      { pain: null, flags: null, returnCriteria: null },
    ];
    for (const input of cases) {
      const g = scaleUpGateSS(input as never);
      expect(g.level).toBe('caution');
      expect(g.allowed).toBe(true);
      expect(g.reason.length).toBeGreaterThan(10);
      expect(g.reason).toMatch(/Осторожно/);
    }
    const g = scaleUpGateSS({});
    expect(g.reason).toMatch(/замер боли/);
    expect(g.reason).toMatch(/красные флаги не проверены/);
    expect(g.reason).toMatch(/критерии возврата не проверены/);
  });

  it('stop важнее caution: жёлтая боль + hard-флаг → stop', () => {
    const g = scaleUpGateSS({
      ...fullGateInput(),
      pain: greenPain({ weeksRising: true }),
      flags: { ...CLEAN_FLAGS, acutePain: true },
    });
    expect(g.level).toBe('stop');
    expect(g.allowed).toBe(false);
    expect(g.reason).not.toMatch(/Осторожно/);
  });

  it('вход (включая вложенные объекты) не мутируется', () => {
    const input = fullGateInput();
    const before = JSON.stringify(input);
    scaleUpGateSS(input);
    scaleUpGateSS({ ...input, pain: greenPain({ during010: 8 }) });
    scaleUpGateSS({ ...input, flags: { ...CLEAN_FLAGS, acutePain: true } });
    scaleUpGateSS({ ...input, returnCriteria: fullCriteria({ painDuringLoad: 9 }) });
    expect(JSON.stringify(input)).toBe(before);
  });
});
