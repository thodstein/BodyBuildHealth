import { describe, expect, it } from 'vitest';
import {
  ARM_RECOMMENDATION_SECTION_DEFS,
  buildArmRecommendations,
  type ArmRecommendationsInput,
  type ArmRecommendationsResult,
} from '../arm-recommendations.engine';
import { ARM_PLAN_SCORE_KEYS, ARM_PLAN_SCORE_LABELS, scoreArmPlan } from '../arm-plan-score.engine';
import type { ArmSetFeedbackRow } from '../arm-set-feedback.engine';
import { assessArmReadiness, ARM_READINESS_THRESHOLDS } from '../arm-readiness.engine';
import { armPainMonitor } from '../arm-pain-monitor.engine';
import { buildWafStartCard } from '../arm-waf.engine';
import { buildArmPlan } from '../arm-builder.engine';
import type { ArmPlan } from '../arm-types';
import { finalizeArmPlan } from '../arm-finalize.engine';
import { SourceFileReader } from './helpers/source-reader';

const weakPlan = {
  level: 'intermediate',
  discipline: 'armwrestling',
  goal: 'strength',
  weeks: [
    {
      week: 1,
      sessions: [
        {
          day: 1,
          sessionTag: 'TablePronation',
          exercises: [
            {
              exerciseId: 'pronation_cable',
              name: 'Пронация',
              muscle: 'pronators',
              sets: 1,
              repsRange: [8, 10],
              rir: 2,
            },
          ],
        },
      ],
    },
  ],
};

const behindRow: ArmSetFeedbackRow = {
  week: 1,
  exerciseName: 'Пронация',
  muscle: 'pronators',
  plannedSets: 4,
  doneSets: 4,
  missedSets: 0,
  targetRir: 2,
  actualRir: 0,
  deltaRir: -2,
  status: 'behind',
  suggestion: 'Факт тяжелее плана — вес не повышать, добавить RIR+1.',
};

const missedRow: ArmSetFeedbackRow = {
  week: 1,
  exerciseName: 'Сгибание кисти',
  muscle: 'wrist_flexors',
  plannedSets: 4,
  doneSets: 2,
  missedSets: 2,
  targetRir: 2,
  actualRir: 2,
  status: 'missed',
  suggestion: 'Не все плановые сеты выполнены — добрать объём, проверить восстановление.',
};

const noDataRow: ArmSetFeedbackRow = {
  week: 1,
  exerciseName: 'Пронация',
  muscle: 'pronators',
  plannedSets: 4,
  doneSets: 0,
  missedSets: 4,
  targetRir: 2,
  status: 'no_data',
  suggestion: 'Нет данных дневника по упражнению за неделю — оценивать выполнение нельзя.',
};

const onTrackRow: ArmSetFeedbackRow = {
  week: 1,
  exerciseName: 'Пронация',
  muscle: 'pronators',
  plannedSets: 4,
  doneSets: 4,
  missedSets: 0,
  targetRir: 2,
  actualRir: 2,
  deltaRir: 0,
  status: 'on_track',
  suggestion: 'Подходы и RIR в целевом коридоре (±1 от плана) — продолжать по плану.',
};

function findItem(res: ArmRecommendationsResult, id: string) {
  return res.items.find((item) => item.id === id);
}

describe('arm-recommendations: сигналы → приоритетные рекомендации', () => {
  it('детерминизм: одинаковый вход даёт одинаковый результат', () => {
    const input: ArmRecommendationsInput = {
      plan: weakPlan,
      setFeedback: [behindRow, missedRow],
      readiness: assessArmReadiness({ sleepHours: 4 }),
      acwr: ARM_READINESS_THRESHOLDS.acwrBlock + 0.2,
      pain: armPainMonitor({ painDuring: 7, painNextMorning: 2 }),
      waf: { sex: 'female', ageYears: 65, bodyWeightKg: 65 },
      discipline: 'armwrestling',
    };
    const a = buildArmRecommendations(input);
    const b = buildArmRecommendations(input);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.items.length).toBeGreaterThan(0);
  });

  it('пустой/null/undefined вход → честные data-gap пункты, без throw', () => {
    for (const empty of [undefined, null, {}]) {
      const res = buildArmRecommendations(empty as any);
      expect(res.items.length).toBeGreaterThan(0);
      expect(res.items.every((item) => item.section === 'data')).toBe(true);
      expect(res.items.every((item) => item.severity === 'info' && item.priority === 3)).toBe(true);
      expect(res.items.map((item) => item.id)).toEqual([
        'data-acwr',
        'data-pain',
        'data-plan',
        'data-readiness',
        'data-set-feedback',
        'data-waf',
      ]);
      expect(res.items.every((item) => item.text.length > 0 && item.source.length > 0)).toBe(true);
      expect(res.sections).toHaveLength(1);
      expect(res.sections[0].id).toBe('data');
      expect(res.summary.length).toBeGreaterThanOrEqual(2);
      expect(res.summary.length).toBeLessThanOrEqual(3);
      expect(res.summary[0]).toContain('info 6');
      expect(res.summary[1]).toMatch(/^ИНФО: /);
      expect(res.summary[1]).not.toMatch(/^INFO: /);
    }
  });

  it('все сигналы в норме → честный all-clear info (не «данных для разбора не найдено»)', () => {
    const rawPlan = buildArmPlan({
      discipline: 'armwrestling',
      patternId: 'arm_3_full',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks: 4,
    } as any);
    const plan = finalizeArmPlan(rawPlan, { level: 'intermediate' });
    const healthy: ArmRecommendationsInput = {
      plan,
      setFeedback: [onTrackRow],
      readiness: assessArmReadiness({ sleepHours: 8 }),
      acwr: 1.0,
      pain: armPainMonitor({ painBefore: 2, painDuring: 3, painNextMorning: 2 }),
      waf: { sex: 'male', ageYears: 30, bodyWeightKg: 80 },
      discipline: 'armwrestling',
    };
    const res = buildArmRecommendations(healthy);
    const clear = findItem(res, 'all-clear');
    expect(clear).toBeTruthy();
    expect(clear!.section).toBe('plan');
    expect(clear!.severity).toBe('info');
    expect(clear!.priority).toBe(3);
    expect(clear!.source).toBe('arm-recommendations');
    expect(clear!.text).toMatch(/Сигналы в норме/);
    expect(res.items).toHaveLength(1);
    expect(res.items.some((item) => /данных для разбора не найдено/.test(item.text))).toBe(false);
    expect(res.summary[0]).toMatch(/Сигналы в норме/);
    expect(res.summary.join(' ')).not.toMatch(/данных для разбора не найдено/);
    expect(res.summary.length).toBeGreaterThanOrEqual(2);
    expect(res.summary.length).toBeLessThanOrEqual(3);
    expect(res.sections.map((section) => section.id)).toEqual(['plan']);
  });

  it('битый/мусорный вход не бросает и остаётся валидным результатом', () => {
    const bad: any[] = [
      {
        plan: 'x',
        setFeedback: 'x',
        readiness: 'x',
        acwr: NaN,
        pain: {},
        waf: {},
      },
      { plan: { weeks: [{}] } },
      { plan: { weeks: [] } },
      { setFeedback: [null, 1, { status: 'behind' }] },
      { readiness: { status: 'red', reasons: 'nope', recommendation: null } },
      { acwr: Infinity },
      { acwr: -1 },
      { acwr: 'abc' },
      { pain: { verdict: 'deload' } },
      { pain: { verdict: 'weird' } },
      { waf: { ageYears: 'bad', bodyWeightKg: 'bad', sex: 'other' } },
    ];
    for (const input of bad) {
      const res = buildArmRecommendations(input);
      expect(Array.isArray(res.items)).toBe(true);
      expect(Array.isArray(res.summary)).toBe(true);
      expect(Array.isArray(res.sections)).toBe(true);
      for (const item of res.items) {
        expect(item.text.length).toBeGreaterThan(0);
        expect(item.source.length).toBeGreaterThan(0);
        expect([1, 2, 3]).toContain(item.priority);
        expect(['stop', 'warn', 'info']).toContain(item.severity);
      }
    }
  });

  it('weak/fair план → plan-пункты из scoreArmPlan (подшкалы и метки движка)', () => {
    const score = scoreArmPlan(weakPlan as unknown as ArmPlan);
    expect(['weak', 'fair']).toContain(score.band);
    const res = buildArmRecommendations({ plan: weakPlan });
    const band = findItem(res, 'plan-band');
    expect(band).toBeTruthy();
    expect(band!.section).toBe('plan');
    expect(band!.severity).toBe('warn');
    expect(band!.priority).toBe(2);
    expect(band!.source).toBe('arm-plan-score');
    expect(band!.text).toContain(`${score.score}/100`);
    expect(band!.text).toContain(score.band);
    const planItems = res.items.filter((item) => item.section === 'plan');
    expect(planItems.length).toBeGreaterThanOrEqual(2);
    for (const item of planItems) {
      expect(item.source).toBe('arm-plan-score');
    }
    const subItem = planItems.find(
      (item) => item.id.startsWith('plan-') && item.id !== 'plan-band' && item.id !== 'plan-warning',
    );
    expect(subItem).toBeTruthy();
    const key = subItem!.id.replace(/^plan-/, '') as keyof typeof ARM_PLAN_SCORE_LABELS;
    expect(ARM_PLAN_SCORE_KEYS).toContain(key);
    expect(subItem!.text).toContain(ARM_PLAN_SCORE_LABELS[key]);
  });

  it('setFeedback behind → technique warn, missed → volume warn, сводка armSetFeedbackSummary', () => {
    const res = buildArmRecommendations({ setFeedback: [behindRow, missedRow] });
    const behind = findItem(res, 'sets-behind');
    expect(behind).toBeTruthy();
    expect(behind!.section).toBe('technique');
    expect(behind!.severity).toBe('warn');
    expect(behind!.priority).toBe(2);
    expect(behind!.source).toBe('arm-set-feedback');
    expect(behind!.text).toContain('Пронация');
    expect(behind!.text).toContain('выполнено');
    expect(behind!.text).toContain(behindRow.suggestion);

    const missed = findItem(res, 'sets-missed');
    expect(missed).toBeTruthy();
    expect(missed!.section).toBe('volume');
    expect(missed!.severity).toBe('warn');
    expect(missed!.source).toBe('arm-set-feedback');
    expect(missed!.text).toContain('Сгибание кисти');
    expect(missed!.text).toContain('недобрано 2');
    expect(missed!.text).toContain(missedRow.suggestion);
  });

  it('setFeedback только no_data → sets-no-data data gap (не пустой behind/missed)', () => {
    const res = buildArmRecommendations({ setFeedback: [noDataRow] });
    expect(findItem(res, 'sets-behind')).toBeUndefined();
    expect(findItem(res, 'sets-missed')).toBeUndefined();
    const gap = findItem(res, 'sets-no-data');
    expect(gap).toBeTruthy();
    expect(gap!.section).toBe('data');
    expect(gap!.severity).toBe('info');
    expect(gap!.text).toContain('дневник');
  });

  it('readiness red → stop/recovery первым; yellow → warn/recovery; unknown → data gap', () => {
    const red = buildArmRecommendations({ readiness: assessArmReadiness({ sleepHours: 4 }) });
    const redItem = findItem(red, 'readiness-red');
    expect(redItem).toBeTruthy();
    expect(redItem!.section).toBe('recovery');
    expect(redItem!.severity).toBe('stop');
    expect(redItem!.priority).toBe(1);
    expect(redItem!.source).toBe('arm-readiness');
    expect(redItem!.text).toContain('Сон 4');
    expect(red.items[0].id).toBe('readiness-red');

    const yellow = buildArmRecommendations({ readiness: assessArmReadiness({ sleepHours: 5.5 }) });
    const yellowItem = findItem(yellow, 'readiness-yellow');
    expect(yellowItem).toBeTruthy();
    expect(yellowItem!.section).toBe('recovery');
    expect(yellowItem!.severity).toBe('warn');
    expect(yellowItem!.priority).toBe(2);
    expect(yellowItem!.text).toContain('Сон 5.5');

    const unknown = buildArmRecommendations({ readiness: assessArmReadiness({}) });
    expect(findItem(unknown, 'readiness-red')).toBeUndefined();
    expect(findItem(unknown, 'readiness-yellow')).toBeUndefined();
    expect(findItem(unknown, 'data-readiness')).toBeTruthy();
  });

  it('ACWR danger/caution → volume warn через armAcwrZoneFor; ok → без пункта', () => {
    const danger = buildArmRecommendations({ acwr: ARM_READINESS_THRESHOLDS.acwrBlock + 0.2 });
    const dangerItem = findItem(danger, 'acwr-danger');
    expect(dangerItem).toBeTruthy();
    expect(dangerItem!.section).toBe('volume');
    expect(dangerItem!.severity).toBe('warn');
    expect(dangerItem!.priority).toBe(2);
    expect(dangerItem!.source).toBe('arm-acwr');
    expect(dangerItem!.text).toContain('danger');
    expect(dangerItem!.text).toContain(String(ARM_READINESS_THRESHOLDS.acwrBlock + 0.2));

    const caution = buildArmRecommendations({ acwr: ARM_READINESS_THRESHOLDS.acwrCaution + 0.05 });
    const cautionItem = findItem(caution, 'acwr-caution');
    expect(cautionItem).toBeTruthy();
    expect(cautionItem!.section).toBe('volume');
    expect(cautionItem!.severity).toBe('warn');
    expect(cautionItem!.text).toContain('caution');

    const ok = buildArmRecommendations({ acwr: 1.0 });
    expect(ok.items.filter((item) => item.section === 'volume')).toHaveLength(0);
    expect(findItem(ok, 'data-acwr')).toBeUndefined();
  });

  it('pain deload/stop/caution → safety; no_data/ok → data gap или тишина', () => {
    const stop = buildArmRecommendations({ pain: armPainMonitor({ nightPain: true }) });
    const stopItem = findItem(stop, 'pain-stop');
    expect(stopItem).toBeTruthy();
    expect(stopItem!.section).toBe('safety');
    expect(stopItem!.severity).toBe('stop');
    expect(stopItem!.priority).toBe(1);
    expect(stopItem!.source).toBe('arm-pain-monitor');
    expect(stopItem!.text).toContain('ночная боль');

    const deload = buildArmRecommendations({ pain: armPainMonitor({ painDuring: 7, painNextMorning: 2 }) });
    const deloadItem = findItem(deload, 'pain-deload');
    expect(deloadItem).toBeTruthy();
    expect(deloadItem!.section).toBe('safety');
    expect(deloadItem!.severity).toBe('warn');
    expect(deloadItem!.priority).toBe(2);
    expect(deloadItem!.text).toContain('боль во время: 7/10');

    const caution = buildArmRecommendations({ pain: armPainMonitor({ painNextMorning: 2 }) });
    const cautionItem = findItem(caution, 'pain-caution');
    expect(cautionItem).toBeTruthy();
    expect(cautionItem!.section).toBe('safety');
    expect(cautionItem!.severity).toBe('warn');

    const noData = buildArmRecommendations({ pain: armPainMonitor({}) });
    expect(findItem(noData, 'pain-stop')).toBeUndefined();
    expect(findItem(noData, 'data-pain')).toBeTruthy();

    const ok = buildArmRecommendations({ pain: armPainMonitor({ painBefore: 2, painDuring: 3, painNextMorning: 2 }) });
    expect(ok.items.filter((item) => item.section === 'safety')).toHaveLength(0);
    expect(findItem(ok, 'data-pain')).toBeUndefined();
  });

  it('WAF: eligibility (возраст <14), approx (женские 60+), multiEntry — заметки из buildWafStartCard', () => {
    const youngInput = { sex: 'male', ageYears: 13, bodyWeightKg: 40 };
    const youngCard = buildWafStartCard(youngInput);
    const young = buildArmRecommendations({ waf: youngInput });
    const eligibility = findItem(young, 'waf-eligibility');
    expect(eligibility).toBeTruthy();
    expect(eligibility!.section).toBe('plan');
    expect(eligibility!.severity).toBe('warn');
    expect(eligibility!.source).toBe('arm-waf-2026');
    expect(eligibility!.text).toContain(youngCard.eligibilityNote!);
    const youngMulti = findItem(young, 'waf-multi-entry');
    expect(youngMulti).toBeTruthy();
    expect(youngMulti!.text).toBe(youngCard.multiEntryNote);

    const seniorFemale = { sex: 'female', ageYears: 65, bodyWeightKg: 65 };
    const card = buildWafStartCard(seniorFemale);
    const res = buildArmRecommendations({ waf: seniorFemale });
    const approx = findItem(res, 'waf-approx');
    expect(approx).toBeTruthy();
    expect(approx!.section).toBe('plan');
    expect(approx!.severity).toBe('info');
    expect(approx!.priority).toBe(3);
    expect(approx!.source).toBe('arm-waf-2026');
    expect(approx!.text).toBe(card.approxNote);
    expect(findItem(res, 'waf-multi-entry')).toBeTruthy();

    // Senior без упрощений/заметок — WAF-пунктов нет, пробел не пишется
    const senior = buildArmRecommendations({ waf: { sex: 'male', ageYears: 30, bodyWeightKg: 80 } });
    expect(senior.items.filter((item) => item.id.startsWith('waf-'))).toHaveLength(0);

    // WAF не передан → честный data gap
    const missing = buildArmRecommendations({});
    expect(findItem(missing, 'data-waf')).toBeTruthy();
    expect(findItem(missing, 'data-waf')!.source).toBe('arm-waf-2026');
  });

  it('сортировка: priority → severity → id; секции в фиксированном порядке, все пункты разложены', () => {
    const res = buildArmRecommendations({
      plan: weakPlan,
      setFeedback: [behindRow, missedRow],
      readiness: assessArmReadiness({ sleepHours: 4 }),
      acwr: ARM_READINESS_THRESHOLDS.acwrBlock + 0.2,
      pain: armPainMonitor({ nightPain: true }),
      waf: { sex: 'male', ageYears: 13, bodyWeightKg: 40 },
      discipline: 'armwrestling',
    });
    expect(res.items.length).toBeGreaterThan(4);
    for (let i = 1; i < res.items.length; i++) {
      const prev = res.items[i - 1];
      const cur = res.items[i];
      expect(prev.priority).toBeLessThanOrEqual(cur.priority);
      if (prev.priority === cur.priority) {
        expect(prev.severity).toBe(cur.severity);
        expect(prev.id <= cur.id).toBe(true);
      }
    }
    // stop-пункты идут раньше warn/info
    const firstWarn = res.items.findIndex((item) => item.priority > 1);
    const firstInfo = res.items.findIndex((item) => item.priority > 2);
    if (firstWarn >= 0) expect(res.items.findIndex((item) => item.priority === 1)).toBeLessThan(firstWarn);
    if (firstInfo >= 0) expect(res.items.findIndex((item) => item.priority === 2)).toBeLessThan(firstInfo);

    const sectionIds = res.sections.map((section) => section.id);
    const expectedOrder = ARM_RECOMMENDATION_SECTION_DEFS.map((def) => def.id).filter((id) => sectionIds.includes(id));
    expect(sectionIds).toEqual(expectedOrder);
    expect(sectionIds).toEqual(['safety', 'recovery', 'volume', 'technique', 'plan']);
    const flattened = res.sections.flatMap((section) => section.items);
    expect(flattened.map((item) => item.id).sort()).toEqual(res.items.map((item) => item.id).sort());
    expect(new Set(flattened.map((item) => item.id)).size).toBe(res.items.length);
    for (const section of res.sections) {
      expect(section.items.length).toBeGreaterThan(0);
      expect(section.items.every((item) => item.section === section.id)).toBe(true);
      for (let i = 1; i < section.items.length; i++) {
        const prev = section.items[i - 1];
        const cur = section.items[i];
        expect(prev.priority < cur.priority || (prev.priority === cur.priority && prev.id <= cur.id)).toBe(true);
      }
    }
    // сводка: 2–3 строки, первая — счётчики
    expect(res.summary.length).toBeGreaterThanOrEqual(2);
    expect(res.summary.length).toBeLessThanOrEqual(3);
    expect(res.summary[0]).toContain(`Рекомендаций ARM: ${res.items.length}`);
    const sevRu: Record<string, string> = { stop: 'СТОП', warn: 'ВНИМАНИЕ', info: 'ИНФО' };
    expect(res.summary[1]).toContain(`${sevRu[res.items[0].severity]}:`);
    expect(res.summary[1]).not.toMatch(/^(STOP|WARN|INFO):/);
  });

  it('источники — из движков; без Date/Math.random/storage и выдуманных порогов (source guard)', () => {
    const src = new SourceFileReader('src/engines/arm/arm-recommendations.engine.ts').text;
    expect(src).not.toMatch(/Date\.now\s*\(/);
    expect(src).not.toMatch(/new\s+Date\s*\(/);
    expect(src).not.toMatch(/Math\.random\s*\(/);
    expect(src).not.toMatch(/localStorage|sessionStorage/);
    // пороги/дефолты не дублируются в движке — только через импортированные движки
    expect(src).not.toMatch(/\b(?:1\.3|1\.5|0\.3|85|65|45|30|80)\b/);
    expect(src).toMatch(/scoreArmPlan\s*\(/);
    expect(src).toMatch(/armAcwrZoneFor\s*\(/);
    expect(src).toMatch(/armSetFeedbackSummary\s*\(/);
    expect(src).toMatch(/buildWafStartCard\s*\(/);
    expect(src).toContain("from './arm-plan-score.engine'");
    expect(src).toContain("from './arm-set-feedback.engine'");
    expect(src).toContain("from './arm-readiness.engine'");
    expect(src).toContain("from './arm-acwr.engine'");
    expect(src).toContain("from './arm-pain-monitor.engine'");
    expect(src).toContain("from './arm-waf.engine'");
  });
});
