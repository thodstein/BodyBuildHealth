/**
 * ta-rules-pro-2026-12.test.ts — справочник правил соревнований ТА (IWF Rules Pro, Волна 7):
 * секции/id, ключевые числа синхронизированы с константами движков (попытки, карточка,
 * диски, Sinclair, тейпер, взвешивание, день старта), Robi/BVDG/рекорды — только «нет данных»
 * без коэффициентов, нет PMID/URL; поиск (регистр/ё→е/AND/пустой/limit), taRulesAsText.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  TA_RULES_ROWS,
  TA_RULES_SECTIONS,
  TA_RULES_VERSION_NOTE,
  TA_RULE_EVIDENCE_LABEL,
  getTaRule,
  searchTaRules,
  taRuleAsText,
  taRuleEvidenceLabel,
  taRulesAsText,
  type TaRulesSectionId,
} from '../strength-sport-ta-rules.engine';
import {
  IWF_ENTRY_TOTAL_MARGIN_KG,
  IWF_MIN_INCREMENT_KG,
  WL_STRATEGY_PCT_LABEL,
  nextAttemptAfterMake,
} from '../strength-sport-attempts.engine';
import {
  IWF_CARD_SOURCE,
  IWF_FINAL_CALL_SEC,
  IWF_MAX_WEIGHT_CHANGES,
  IWF_TIME_ALLOWANCE_FOLLOWING_SELF_SEC,
  IWF_TIME_ALLOWANCE_SEC,
  attemptCardLine,
} from '../strength-sport-ta-card.engine';
import { BAR_FEMALE_KG, BAR_MALE_KG, COLLAR_KG, IWF_PLATES_KG } from '../strength-sport-plates.engine';
import { SINCLAIR_2528_MEN, SINCLAIR_2528_WOMEN, SINCLAIR_CURRENT_CYCLE } from '../strength-sport-ta-progress.engine';
import { TAPER_CESSATION_DAYS, WL_TAPER, taperLengthDaysFor } from '../strength-sport-taper.engine';
import { WEIGHT_CUT_DISCLAIMER, getWeighInTypeForDisciplineSS } from '../strength-sport-weight-cut.engine';
import { buildMeetDayPlan } from '../strength-sport-ta-meet-day.engine';

const ENGINE_SOURCE = readFileSync(resolve(__dirname, '..', 'strength-sport-ta-rules.engine.ts'), 'utf8');

function requireRow(id: string) {
  const row = getTaRule(id);
  expect(row, `строка ${id}`).toBeTruthy();
  return row!;
}

function rowText(id: string): string {
  const row = requireRow(id);
  return [row.title, row.body, row.detail || ''].join(' ');
}

function searchableText(row: { title: string; body: string; detail?: string; sectionTitle: string }): string {
  return [row.title, row.body, row.detail || '', row.sectionTitle].join(' ').toLowerCase().replace(/ё/g, 'е');
}

const REQUIRED_ROW_IDS = [
  'cat_senior_men',
  'cat_senior_women',
  'cat_old_2025_2026',
  'cat_youth_13_17',
  'cat_la28',
  'cat_masters',
  'attempts_3_3',
  'attempt_min_increment',
  'attempt_after_make',
  'attempt_20kg_rule',
  'attempt_min_bar_weight',
  'attempt_total_both_lifts',
  'attempt_strategy_repo',
  'timer_allowance',
  'timer_final_call',
  'timer_weight_changes',
  'timer_decrease',
  'weigh_in_window',
  'weigh_in_weight_cut',
  'scoring_sinclair',
  'scoring_gamx',
  'scoring_qpoints_qmasters',
  'scoring_robi_bvdg_records',
  'equipment_bar',
  'equipment_collars',
  'equipment_plates',
  'taper_cessation',
  'meet_day_warmup',
  'meet_day_break_after_snatch',
  'limits_source_availability',
  'limits_not_covered',
  'limits_equipment_other',
];

describe('TA rules engine: структура справочника', () => {
  it('обязательные секции в стабильном порядке, у каждой есть строки', () => {
    const expectedSections: TaRulesSectionId[] = [
      'categories',
      'attempts',
      'timers',
      'weigh_in',
      'scoring',
      'equipment',
      'taper_and_meet',
      'limits',
    ];
    expect(TA_RULES_SECTIONS.map((s) => s.id)).toEqual(expectedSections);
    for (const section of TA_RULES_SECTIONS) {
      expect(section.title.length, section.id).toBeGreaterThan(3);
      expect(section.subtitle.length, section.id).toBeGreaterThan(5);
      expect(
        TA_RULES_ROWS.some((row) => row.section === section.id),
        `строки секции ${section.id}`,
      ).toBe(true);
    }
  });

  it('строки валидны, id уникальны, sectionTitle совпадает, порядок сгруппирован по секциям', () => {
    expect(TA_RULES_ROWS.length).toBeGreaterThanOrEqual(30);
    const sectionById = new Map(TA_RULES_SECTIONS.map((s) => [s.id, s]));
    const order = new Map(TA_RULES_SECTIONS.map((s, i) => [s.id, i]));
    const ids = TA_RULES_ROWS.map((row) => row.id);
    expect(new Set(ids).size).toBe(ids.length);

    let prevOrder = 0;
    for (const row of TA_RULES_ROWS) {
      expect(sectionById.has(row.section), row.id).toBe(true);
      expect(row.sectionTitle, row.id).toBe(sectionById.get(row.section)!.title);
      expect(row.title.length, row.id).toBeGreaterThan(3);
      expect(row.body.length, row.id).toBeGreaterThan(10);
      expect(row.source.length, row.id).toBeGreaterThan(5);
      expect(String(row.evidence).length, row.id).toBeGreaterThan(0);
      const idx = order.get(row.section)!;
      expect(idx, `порядок ${row.id}`).toBeGreaterThanOrEqual(prevOrder);
      prevOrder = idx;
    }
  });

  it('обязательные id на месте; getTaRule возвращает строку или undefined', () => {
    for (const id of REQUIRED_ROW_IDS) {
      expect(getTaRule(id), id).toBeTruthy();
    }
    expect(getTaRule('zzzz_no_such_rule')).toBeUndefined();
    expect(REQUIRED_ROW_IDS.length).toBeLessThanOrEqual(TA_RULES_ROWS.length);
  });

  it('подписи evidence: official/repo/no_data + fallback', () => {
    expect(taRuleEvidenceLabel('official')).toBe('официальное правило (выдержка репо)');
    expect(taRuleEvidenceLabel('no_data')).toBe('нет данных');
    expect(taRuleEvidenceLabel('repo')).toBe(TA_RULE_EVIDENCE_LABEL.repo);
    expect(taRuleEvidenceLabel('custom')).toBe('custom');
    expect(taRuleEvidenceLabel('')).toBe('');
  });
});

describe('TA rules engine: числа синхронизированы с константами движков', () => {
  it('попытки: шаг 1 кг, +1 кг после успеха, 20-кг правило, 3+3, эвристика стратегий', () => {
    expect(IWF_MIN_INCREMENT_KG).toBe(1);
    expect(IWF_ENTRY_TOTAL_MARGIN_KG).toBe(20);

    expect(rowText('attempts_3_3')).toContain('3 + 3');
    expect(rowText('attempt_min_increment')).toContain(`${IWF_MIN_INCREMENT_KG} кг`);
    expect(rowText('attempt_after_make')).toContain(`${IWF_MIN_INCREMENT_KG} кг`);
    expect(rowText('attempt_after_make')).toContain(`100 → ${nextAttemptAfterMake(100)} кг`);
    expect(rowText('attempt_20kg_rule')).toContain(`${IWF_ENTRY_TOTAL_MARGIN_KG} кг`);
    expect(rowText('attempt_20kg_rule')).toContain('≥ заявленного тотала');
    expect(rowText('attempt_strategy_repo')).toContain(WL_STRATEGY_PCT_LABEL.conservative);
    expect(rowText('attempt_strategy_repo')).toContain(WL_STRATEGY_PCT_LABEL.balanced);
    expect(rowText('attempt_strategy_repo')).toContain(WL_STRATEGY_PCT_LABEL.aggressive);
  });

  it('таймеры и карточка: 60/120 с, 30 с, 2 изменения, строка карточки и IWF_CARD_SOURCE', () => {
    expect(IWF_TIME_ALLOWANCE_SEC).toBe(60);
    expect(IWF_TIME_ALLOWANCE_FOLLOWING_SELF_SEC).toBe(120);
    expect(IWF_FINAL_CALL_SEC).toBe(30);
    expect(IWF_MAX_WEIGHT_CHANGES).toBe(2);

    const allowance = rowText('timer_allowance');
    expect(allowance).toContain(`${IWF_TIME_ALLOWANCE_SEC} с`);
    expect(allowance).toContain(`${IWF_TIME_ALLOWANCE_FOLLOWING_SELF_SEC} с`);
    expect(allowance).toContain(attemptCardLine());
    expect(allowance).toContain(attemptCardLine({ followingSelf: true }));
    expect(requireRow('timer_allowance').source).toContain(IWF_CARD_SOURCE);

    expect(rowText('timer_final_call')).toContain(`${IWF_FINAL_CALL_SEC} с`);
    expect(requireRow('timer_final_call').source).toContain(IWF_CARD_SOURCE);

    const changes = rowText('timer_weight_changes');
    expect(changes).toContain(`${IWF_MAX_WEIGHT_CHANGES} изменения`);
    expect(changes).toContain(`${IWF_FINAL_CALL_SEC} с`);
    expect(changes).toContain(`+${IWF_MIN_INCREMENT_KG} кг`);
    expect(requireRow('timer_weight_changes').source).toContain(IWF_CARD_SOURCE);
  });

  it('взвешивание 2 ч: weight-cut возвращает same_day_2h, в строке — 2 ч/1 ч и дисклеймер', () => {
    const mode = getWeighInTypeForDisciplineSS('weightlifting');
    expect(mode).toBe('same_day_2h');
    const windowText = rowText('weigh_in_window');
    expect(windowText).toContain('2 ч');
    expect(windowText).toContain('1 ч');
    expect(windowText).toContain(mode);
    expect(rowText('weigh_in_weight_cut')).toContain(WEIGHT_CUT_DISCLAIMER);
  });

  it('оборудование/диски: гриф 20/15, замки 2×2.5, набор IWF_PLATES_KG', () => {
    expect(BAR_MALE_KG).toBe(20);
    expect(BAR_FEMALE_KG).toBe(15);
    expect(COLLAR_KG).toBe(2.5);
    expect(IWF_PLATES_KG).toEqual([25, 20, 15, 10, 5, 2.5, 1.5, 1, 0.5]);

    const bar = rowText('equipment_bar');
    expect(bar).toContain(`${BAR_MALE_KG} кг`);
    expect(bar).toContain(`${BAR_FEMALE_KG} кг`);
    const collars = rowText('equipment_collars');
    expect(collars).toContain(`${COLLAR_KG} кг`);
    expect(collars).toContain(`${COLLAR_KG * 2} кг`);
    expect(rowText('equipment_plates')).toContain(IWF_PLATES_KG.join(' / '));
  });

  it('Sinclair 2025–2028: коэффициенты A/b и цикл берутся из ta-progress', () => {
    const text = rowText('scoring_sinclair');
    expect(text).toContain(SINCLAIR_CURRENT_CYCLE);
    expect(text).toContain(`A=${SINCLAIR_2528_MEN.A}`);
    expect(text).toContain(`b=${SINCLAIR_2528_MEN.B}`);
    expect(text).toContain(`A=${SINCLAIR_2528_WOMEN.A}`);
    expect(text).toContain(`b=${SINCLAIR_2528_WOMEN.B}`);
  });

  it('тейпер/cessation и разминка синхронизированы с taper/ta-meet-day', () => {
    const taper = rowText('taper_cessation');
    expect(taper).toContain(`×${WL_TAPER[1].volumeMult}`);
    expect(taper).toContain(`×${WL_TAPER[1].intensityPctMult}`);
    expect(taper).toContain(`×${WL_TAPER[2].volumeMult}`);
    expect(taper).toContain(`×${WL_TAPER[2].intensityPctMult}`);
    expect(taper).toContain(`${taperLengthDaysFor('weightlifting', 'male')} д`);
    expect(taper).toContain(`${taperLengthDaysFor('weightlifting', 'female')} д`);
    expect(taper).toContain(`${TAPER_CESSATION_DAYS.snatch} д`);
    expect(taper).toContain(`${TAPER_CESSATION_DAYS.clean_and_jerk} д`);
    expect(taper).toContain(`${TAPER_CESSATION_DAYS.front_squat} д`);
    expect(taper).toContain(`${TAPER_CESSATION_DAYS.back_squat} д`);

    const expectedTimeline = buildMeetDayPlan({ snatchOpener: 100, cleanJerkOpener: 120 })
      .snatch.map((s) => s.minutesBefore)
      .join(' → ');
    expect(rowText('meet_day_warmup')).toContain(expectedTimeline);
  });

  it('факты из docs §6.9: мин. вес штанги 26/21, ≥1+1 в тотале, 10-мин перерыв, youth/LA28/Masters', () => {
    const minBar = rowText('attempt_min_bar_weight');
    expect(minBar).toContain('26');
    expect(minBar).toContain('21');
    expect(requireRow('attempt_min_bar_weight').source).toContain('docs/TA-PLANNER-AUDIT-2026-11.md §6.9');

    const total = rowText('attempt_total_both_lifts');
    expect(total).toContain('≥1');
    expect(total).toContain('рывок');
    expect(total).toContain('толчок');
    expect(requireRow('attempt_total_both_lifts').source).toContain('docs/TA-PLANNER-AUDIT-2026-11.md §6.9');

    const brk = rowText('meet_day_break_after_snatch');
    expect(brk).toContain('10');
    expect(brk).toContain('минут');
    expect(requireRow('meet_day_break_after_snatch').source).toContain('docs/TA-PLANNER-AUDIT-2026-11.md §6.9');

    expect(rowText('cat_senior_men')).toContain('60 / 65 / 70 / 75 / 85 / 95 / 110 / +110');
    expect(rowText('cat_senior_women')).toContain('49 / 53 / 57 / 61 / 69 / 77 / 86 / +86');
    expect(rowText('cat_youth_13_17')).toContain('55/60/65/70/75/85/95/+95');
    expect(rowText('cat_youth_13_17')).toContain('45/49/53/57/61/69/77/+77');
    expect(rowText('cat_la28')).toContain('65/75/85/95/110/+110');
    expect(rowText('cat_la28')).toContain('53/61/69/77/86/+86');
    expect(rowText('cat_la28')).toContain('нет данных');
    expect(rowText('cat_masters')).toContain('M35-39');
    expect(rowText('cat_masters')).toContain('Q-Masters');
  });
});

describe('TA rules engine: честные границы (Robi/BVDG/рекорды, PMID/URL)', () => {
  it('Robi/BVDG — только одна строка «нет данных» без коэффициентов', () => {
    const robi = requireRow('scoring_robi_bvdg_records');
    expect(robi.evidence).toBe('no_data');
    expect(robi.body).toContain('Robi');
    expect(robi.body).toContain('BVDG');
    expect(robi.body).toContain('нет данных');
    expect(robi.body).not.toMatch(/\d/);

    const mentionRows = TA_RULES_ROWS.filter((row) =>
      /Robi|BVDG/i.test([row.title, row.body, row.detail || '', row.source].join(' ')),
    );
    expect(mentionRows.map((row) => row.id)).toEqual(['scoring_robi_bvdg_records']);
  });

  it('любое упоминание рекордов — только в no_data-строке с «нет данных»', () => {
    const recordRows = TA_RULES_ROWS.filter((row) => /рекорд/i.test([row.title, row.body, row.detail || ''].join(' ')));
    expect(recordRows.length).toBeGreaterThan(0);
    for (const row of recordRows) {
      expect(row.evidence, row.id).toBe('no_data');
      expect([row.title, row.body, row.detail || ''].join(' '), row.id).toContain('нет данных');
    }
  });

  it('нет PMID и http-URL ни в движке, ни в строках; version note честный', () => {
    expect(ENGINE_SOURCE).not.toMatch(/PMID/i);
    expect(ENGINE_SOURCE).not.toMatch(/https?:\/\//i);
    expect(ENGINE_SOURCE).not.toMatch(/ROBI_COEFF|calcRobi/);
    for (const row of TA_RULES_ROWS) {
      const text = [row.title, row.body, row.detail || '', row.source].join(' ');
      expect(text, row.id).not.toMatch(/PMID/i);
      expect(text, row.id).not.toMatch(/https?:\/\//i);
    }
    expect(TA_RULES_VERSION_NOTE).toContain('проверены 28.11.2026');
    expect(TA_RULES_VERSION_NOTE).toContain('Robi/BVDG/рекорды — нет данных');
    expect(TA_RULES_VERSION_NOTE).toContain('не официальный документ федерации');
    expect(TA_RULES_VERSION_NOTE).not.toMatch(/https?:\/\//i);
  });
});

describe('TA rules engine: поиск и текст для печати', () => {
  it('пустой запрос → []; неизвестный → []', () => {
    expect(searchTaRules('')).toEqual([]);
    expect(searchTaRules('   ')).toEqual([]);
    expect(searchTaRules('zzzz_no_such')).toEqual([]);
  });

  it('поиск «20» и «карточк» находит нужные строки, регистр/ё→е не важны', () => {
    const twenty = searchTaRules('20');
    expect(twenty.length).toBeGreaterThan(0);
    expect(twenty.length).toBeLessThan(TA_RULES_ROWS.length);
    expect(twenty.some((r) => r.id === 'attempt_20kg_rule')).toBe(true);

    const card = searchTaRules('карточк');
    expect(card.length).toBeGreaterThan(0);
    expect(card.some((r) => r.id === 'timer_weight_changes')).toBe(true);
    for (const row of card) expect(searchableText(row), row.id).toContain('карточк');

    expect(searchTaRules('КАРТОЧКА').map((r) => r.id)).toEqual(searchTaRules('карточка').map((r) => r.id));
    expect(searchTaRules('объем').some((r) => r.id === 'taper_cessation')).toBe(true);
    expect(searchTaRules('SINCLAIR').some((r) => r.id === 'scoring_sinclair')).toBe(true);
  });

  it('AND по словам: «20 правило» — подмножество обоих запросов', () => {
    const andRows = searchTaRules('20 правило');
    expect(andRows.some((r) => r.id === 'attempt_20kg_rule')).toBe(true);
    const twentyIds = new Set(searchTaRules('20').map((r) => r.id));
    const ruleIds = new Set(searchTaRules('правило').map((r) => r.id));
    for (const row of andRows) {
      expect(twentyIds.has(row.id), row.id).toBe(true);
      expect(ruleIds.has(row.id), row.id).toBe(true);
      const text = searchableText(row);
      expect(text, row.id).toContain('20');
      expect(text, row.id).toContain('правило');
    }
  });

  it('limit ограничивает выдачу; 0 → пусто', () => {
    const full = searchTaRules('кг');
    expect(full.length).toBeGreaterThan(2);
    const limited = searchTaRules('кг', { limit: 2 });
    expect(limited.map((r) => r.id)).toEqual(full.slice(0, 2).map((r) => r.id));
    expect(searchTaRules('кг', { limit: 0 })).toEqual([]);
  });

  it('taRulesAsText: version note, «нет данных», все секции и источники', () => {
    const text = taRulesAsText();
    expect(text).toContain(TA_RULES_VERSION_NOTE);
    expect(text).toContain('нет данных');
    expect(text).toContain('Robi');
    expect(text).toContain('BVDG');
    expect(text).toContain(taRuleEvidenceLabel('official'));
    expect(text).toContain(taRuleEvidenceLabel('no_data'));
    for (const section of TA_RULES_SECTIONS) {
      expect(text, section.id).toContain(`== ${section.title} ==`);
    }
    const sample = requireRow('attempt_20kg_rule');
    expect(text).toContain(sample.title);
    expect(text).toContain(sample.body);
    expect(text).toContain(sample.source);
    expect(text).not.toMatch(/https?:\/\//i);
  });
});

describe('TA rules engine: taRuleAsText (копирование одной строки)', () => {
  it('каждая строка: непустой текст с title/body/source/evidence, detail при наличии', () => {
    for (const row of TA_RULES_ROWS) {
      const text = taRuleAsText(row);
      expect(text.length, row.id).toBeGreaterThan(0);
      expect(text, row.id).toContain(row.title);
      expect(text, row.id).toContain(row.body);
      expect(text, row.id).toContain(row.source);
      expect(text, row.id).toContain(taRuleEvidenceLabel(row.evidence));
      if (row.detail) expect(text, row.id).toContain(row.detail);
    }
    const sample = requireRow('attempt_20kg_rule');
    const sampleText = taRuleAsText(sample);
    expect(sampleText).toContain('≥ заявленного тотала');
    expect(sampleText).toContain(taRuleEvidenceLabel('official'));
  });

  it('детерминизм, без PMID/http/doi.org; null/undefined → пустая строка', () => {
    for (const row of TA_RULES_ROWS) {
      const text = taRuleAsText(row);
      expect(text, row.id).toBe(taRuleAsText(row));
      expect(text, row.id).not.toMatch(/PMID/i);
      expect(text, row.id).not.toMatch(/https?:\/\//i);
      expect(text, row.id).not.toContain('doi.org');
    }
    expect(taRuleAsText(null)).toBe('');
    expect(taRuleAsText(undefined)).toBe('');
  });
});
