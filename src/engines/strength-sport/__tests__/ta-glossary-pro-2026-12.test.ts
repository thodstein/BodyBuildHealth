/**
 * ta-glossary-pro-2026-12.test.ts — глоссарий PRO (Волна 7):
 * ≥32 терминов и ≥8 FAQ в 4 новых категориях (rules / sm_events / athletes / evidence),
 * id не пересекаются со старым глоссарием, ключевые факты IWF/стронга/атлетов/доказательности,
 * честные «нет данных» по Robi/BVDG/рекордам, без PMID/URL и медицинских доз, поиск.
 */
import { describe, expect, it } from 'vitest';
import {
  GLOSSARY_PRO_CATEGORIES,
  GLOSSARY_PRO_COUNTS,
  GLOSSARY_PRO_FAQ,
  GLOSSARY_PRO_TERMS,
  glossaryProFaqAsText,
  glossaryProTermAsText,
  searchGlossaryPro,
  type GlossaryProFaq,
  type GlossaryProTerm,
} from '../strength-sport-glossary-pro';
import { EVIDENCE_LEVEL_RU } from '../strength-sport-evidence';
import {
  STRENGTH_GLOSSARY_FAQ,
  STRENGTH_GLOSSARY_TERMS,
} from '../../../ui/screens/strength-sport/StrengthGlossaryCard';

const CATEGORY_IDS = ['rules', 'sm_events', 'athletes', 'evidence'];
const PREFIX_BY_CATEGORY: Record<string, string> = {
  rules: 'rules_',
  sm_events: 'sm_',
  athletes: 'athletes_',
  evidence: 'ev_',
};

function contentText(entry: GlossaryProTerm | GlossaryProFaq): string {
  const head = 'term' in entry ? entry.term : entry.question;
  return [head, entry.definition, entry.note || ''].join(' ').toLowerCase();
}

function fullText(entry: GlossaryProTerm | GlossaryProFaq): string {
  const head = 'term' in entry ? entry.term : entry.question;
  return [head, entry.definition, entry.note || '', entry.categoryLabel, entry.source || ''].join(' ');
}

function byId(id: string): GlossaryProTerm | GlossaryProFaq | undefined {
  return [...GLOSSARY_PRO_TERMS, ...GLOSSARY_PRO_FAQ].find((item) => item.id === id);
}

function idsOf(items: Array<{ id: string }>): string[] {
  return items.map((item) => item.id);
}

describe('Глоссарий PRO: структура, категории и поля', () => {
  it('4 новые категории и счётчики: ≥32 терминов, ≥8 FAQ', () => {
    expect(GLOSSARY_PRO_CATEGORIES.map((c) => c.id)).toEqual(CATEGORY_IDS);
    for (const c of GLOSSARY_PRO_CATEGORIES) {
      expect(c.label.trim().length, c.id).toBeGreaterThan(2);
    }

    expect(GLOSSARY_PRO_TERMS.length).toBeGreaterThanOrEqual(32);
    expect(GLOSSARY_PRO_FAQ.length).toBeGreaterThanOrEqual(8);
    expect(GLOSSARY_PRO_COUNTS).toEqual({
      terms: GLOSSARY_PRO_TERMS.length,
      faq: GLOSSARY_PRO_FAQ.length,
    });

    const termsByCat = (cat: string) => GLOSSARY_PRO_TERMS.filter((t) => t.category === cat);
    expect(termsByCat('rules').length).toBeGreaterThanOrEqual(10);
    expect(termsByCat('sm_events').length).toBeGreaterThanOrEqual(8);
    expect(termsByCat('athletes').length).toBeGreaterThanOrEqual(5);
    expect(termsByCat('evidence').length).toBeGreaterThanOrEqual(6);

    for (const cat of CATEGORY_IDS) {
      expect(GLOSSARY_PRO_FAQ.filter((f) => f.category === cat).length, `FAQ категории ${cat}`).toBeGreaterThan(0);
    }
  });

  it('все поля терминов и FAQ заполнены, категории/подписи/префиксы id согласованы', () => {
    const categoryLabelById = new Map(GLOSSARY_PRO_CATEGORIES.map((c) => [c.id, c.label]));
    const all = [...GLOSSARY_PRO_TERMS, ...GLOSSARY_PRO_FAQ];
    const ids = idsOf(all);
    expect(new Set(ids).size, 'уникальные id').toBe(ids.length);

    for (const item of GLOSSARY_PRO_TERMS) {
      for (const field of ['id', 'term', 'category', 'categoryLabel', 'definition', 'source'] as const) {
        expect(typeof item[field], `${item.id}.${field}`).toBe('string');
        expect(item[field]!.trim().length, `${item.id}.${field}`).toBeGreaterThan(0);
      }
      expect(item.definition.length, item.id).toBeGreaterThan(20);
      expect(item.term.length, item.id).toBeGreaterThan(1);
      expect(item.categoryLabel, item.id).toBe(categoryLabelById.get(item.category));
      expect(item.id.startsWith(PREFIX_BY_CATEGORY[item.category]), item.id).toBe(true);
      if (item.note !== undefined) expect(item.note.trim().length, `${item.id}.note`).toBeGreaterThan(0);
    }

    for (const item of GLOSSARY_PRO_FAQ) {
      for (const field of ['id', 'question', 'category', 'categoryLabel', 'definition', 'source'] as const) {
        expect(typeof item[field], `${item.id}.${field}`).toBe('string');
        expect(item[field]!.trim().length, `${item.id}.${field}`).toBeGreaterThan(0);
      }
      expect(item.question.length, item.id).toBeGreaterThan(5);
      expect(item.definition.length, item.id).toBeGreaterThan(20);
      expect(item.categoryLabel, item.id).toBe(categoryLabelById.get(item.category));
      expect(item.id.startsWith('faq_'), item.id).toBe(true);
      if (item.note !== undefined) expect(item.note.trim().length, `${item.id}.note`).toBeGreaterThan(0);
    }
  });

  it('id не пересекаются со старым глоссарием (STRENGTH_GLOSSARY_TERMS / _FAQ)', () => {
    const oldIds = new Set([...STRENGTH_GLOSSARY_TERMS, ...STRENGTH_GLOSSARY_FAQ].map((e) => e.id));
    expect(oldIds.size).toBeGreaterThan(0);
    for (const item of [...GLOSSARY_PRO_TERMS, ...GLOSSARY_PRO_FAQ]) {
      expect(oldIds.has(item.id), `коллизия id ${item.id}`).toBe(false);
    }
  });
});

describe('Глоссарий PRO: ключевые факты и честные границы', () => {
  it('правила IWF: 20 кг, 3+3, 1 кг, таймеры, 2 изменения, взвешивание 2 ч, диски, Sinclair/GAMX/Q', () => {
    const checks: Array<[string, string[]]> = [
      ['rules_20kg', ['20 кг', 'заявленного тотала', 'entry total']],
      ['rules_attempts_opener', ['3 + 3', 'opener', '1 кг', '92/97/102']],
      ['rules_min_increment', ['1 кг', '+1 кг', 'кратен 1 кг']],
      ['rules_card_timers', ['1 мин', '2 мин', '30 с', 'последний вызов']],
      ['rules_weight_changes', ['2 изменения', '30 с', '+1 кг', 'таймер']],
      ['rules_weigh_in', ['2 часа', '1 час', 'iwf']],
      ['rules_bar_plates', ['20 кг', '15 кг', '2.5 кг', '25/20/15']],
      ['rules_min_bar', ['26 кг', '21 кг']],
      ['rules_total_break', ['10-минутный', 'одного успешного рывка', 'одного успешного толчка']],
      ['rules_categories_2026', ['60/65/70/75/85/95/110/+110', '49/53/57/61/69/77/86/+86', '01.08.2026']],
      ['rules_la28', ['la28', '65/75/85/95/110/+110', '53/61/69/77/86/+86', 'нет данных']],
      ['rules_sinclair', ['sinclair', '2025–2028', '0.700767819', '0.674107991', '2021–2024']],
      ['rules_gamx', ['gamx', '22.04.2026', 'bccg', 'gamx-u']],
      ['rules_q_points', ['q-points', '90-го перцентиля', 'нет данных']],
      ['rules_q_masters', ['q-masters', '30 лет', 'imwa', 'sinclair']],
    ];
    for (const [id, needles] of checks) {
      const item = byId(id);
      expect(item, id).toBeTruthy();
      const text = contentText(item!);
      for (const needle of needles) expect(text, `${id}: ${needle}`).toContain(needle.toLowerCase());
    }
  });

  it('стронг: форматы, ивенты, пресеты, отсутствие единого регламента, безопасность', () => {
    const checks: Array<[string, string[]]> = [
      ['sm_event_classes', ['7 классов', '38 ивентов', 'event_meta', 'loading_race']],
      ['sm_format_max', ['максимальный вес', 'max', 'stepkg']],
      ['sm_format_reps', ['reps_60s', 'reps_75s', 'повторений']],
      ['sm_format_medley', ['medley', 'medley_distance', 'medley_time', 'цепочка']],
      ['sm_format_loading_race', ['loading_race', 'загрузки', 'планку']],
      ['sm_format_ladder', ['ladderweights', 'минимум 3 веса']],
      ['sm_format_hold', ['hold', 'удержание', '90 с']],
      ['sm_format_carry', ['carry', 'переноска', '20–40 м']],
      ['sm_events_overhead', ['log_press', 'axle_press', 'circus_db_press', 'viking_press']],
      ['sm_events_carries', ['yoke_walk', 'farmers_walk_heavy', 'husafell_carry', 'conan_wheel']],
      ['sm_events_stones', ['atlas_stone_load', 'sandbag', 'keg', 'loading_race']],
      ['sm_events_pull_push', ['truck_pull', 'tire_flip', 'vehicle_weight_events', 'не оценивает']],
      ['sm_contest_presets', ['8 примеров', 'uss_105', 'masters_105', 'минимум 3 веса']],
      ['sm_rules_unified', ['единого', 'нет данных', 'организатор', '38 ивентов']],
      ['sm_safety_axial', ['≥3×bw', '350 н·м', 'не диагноз', 'не медицинский допуск']],
      ['sm_safety_biceps_grip', ['дистального бицепса', 'hook/straps', '≥90%', 'support']],
    ];
    for (const [id, needles] of checks) {
      const item = byId(id);
      expect(item, id).toBeTruthy();
      const text = contentText(item!);
      for (const needle of needles) expect(text, `${id}: ${needle}`).toContain(needle.toLowerCase());
    }
  });

  it('атлеты: скрининг не диагноз, ферритин/RED-S, фазы, Masters, Youth, весогонка, ПФМТ', () => {
    const checks: Array<[string, string[]]> = [
      ['athletes_female_screening', ['не диагноз', 'скрининг', '36.6–54.1%', 'только врач']],
      ['athletes_female_iron_reds', ['ферритин <40', 'red-s', 'врач', 'не диагноз']],
      ['athletes_female_cycle', ['es −0.06', '2.5/5', 'авторегуляция', 'не фазовая норма']],
      ['athletes_masters', ['35', '5-летние', 'q-masters', '5–9 дней', '40–45%']],
      ['athletes_masters_result', ['0.947', '0.952', '0.723', '0.604', 'не экстраполируются']],
      ['athletes_youth', ['13–17', '55/60/65/70/75/85/95/+95', '45/49/53/57/61/69/77/+77', 'gamx-u', 'q-youth']],
      ['athletes_weight_cut', ['не медицинская рекомендация', '2 часа', '>8 кг', '1.5 кг/нед']],
      ['athletes_pelvic_floor', ['36.6–54.1%', '67.9%', 'не норма', 'пфмт', 'нет данных']],
    ];
    for (const [id, needles] of checks) {
      const item = byId(id);
      expect(item, id).toBeTruthy();
      const text = contentText(item!);
      for (const needle of needles) expect(text, `${id}: ${needle}`).toContain(needle.toLowerCase());
    }
  });

  it('доказательность: 6 уровней EVIDENCE_LEVEL_RU, VBT/ACWR/HRV/e1RM, РКИ-пробел, нет данных', () => {
    for (const [level, label] of Object.entries(EVIDENCE_LEVEL_RU)) {
      const item = byId(`ev_${level}`);
      expect(item, `уровень ${level}`).toBeTruthy();
      expect(contentText(item!), `подпись уровня ${level}`).toContain(label.toLowerCase());
    }

    const checks: Array<[string, string[]]> = [
      ['ev_vbt', ['vbt', '20%', 'эвристика', 'не является автоправкой']],
      ['ev_acwr', ['acwr', '21 день', 'heuristic', 'не диагноз']],
      ['ev_hrv', ['hrv', 'advisory', 'не автоправка']],
      ['ev_e1rm', ['e1rm', '2.6–4.1 кг', 'не персональный прогноз']],
      ['ev_rct_gap', ['рки', 'нет данных', 'настройки', 'не гарантия']],
      ['ev_no_data', ['нет данных', 'не считается нулём', 'не заменяется выдуманным']],
      ['ev_source_ref', ['источник', 'репозитория', 'нет данных']],
      ['ev_fed_unavailable', ['нет данных', 'robi', 'bvdg', 'рекорд', 'sinclair']],
    ];
    for (const [id, needles] of checks) {
      const item = byId(id);
      expect(item, id).toBeTruthy();
      const text = contentText(item!);
      for (const needle of needles) expect(text, `${id}: ${needle}`).toContain(needle.toLowerCase());
    }
  });

  it('FAQ: opener/20 кг, 2 изменения/таймеры, Robi/BVDG, единый регламент, medley, шкалы, heuristic/expert, медицина', () => {
    const checks: Array<[string, string[]]> = [
      ['faq_opener_20kg', ['opener', '20 кг', '3 + 3', 'заявленного тотала']],
      ['faq_weight_changes_timers', ['2 изменения', '30 с', '1 мин', '2 мин', '+1 кг']],
      ['faq_robi_bvdg_records', ['нет данных', 'robi', 'bvdg', 'рекорд']],
      ['faq_sm_unified_rules', ['нет данных', 'единого', 'организатор']],
      ['faq_medley_loading_ladder', ['medley', 'loading race', 'ladder', 'минимум 3 веса']],
      ['faq_sinclair_gamx_q', ['sinclair', 'gamx', 'q-points', 'q-masters']],
      ['faq_heuristic_expert', ['expert', 'heuristic', 'не автоправка', '6 уровней']],
      ['faq_no_medical_advice', ['нет', 'не медицинская рекомендация', 'врач']],
      ['faq_youth_masters', ['masters', 'youth 13–17', 'q-masters', 'q-youth']],
      ['faq_weight_cut_2h', ['2 ч', '1 ч', 'не медицинская рекомендация', 'врач']],
    ];
    for (const [id, needles] of checks) {
      const item = byId(id);
      expect(item, id).toBeTruthy();
      expect('question' in item!).toBe(true);
      const text = contentText(item!);
      for (const needle of needles) expect(text, `${id}: ${needle}`).toContain(needle.toLowerCase());
    }
  });

  it('честность: в текстах нет PMID/URL/doi.org и медицинских доз', () => {
    const allText = [...GLOSSARY_PRO_TERMS, ...GLOSSARY_PRO_FAQ].map(fullText).join('\n');
    expect(allText).not.toMatch(/PMID/i);
    expect(allText).not.toMatch(/https?:\/\//i);
    expect(allText).not.toMatch(/www\./i);
    expect(allText).not.toMatch(/doi\.org/i);
    expect(allText).not.toMatch(/doi\s*:/i);
    expect(allText).not.toMatch(/мг\s*\/\s*(кг|день|сут)/i);
    expect(allText).not.toMatch(/мкг/i);
    expect(allText).not.toMatch(/мл\s*\/\s*кг/i);
    expect(allText).not.toMatch(/ед\s*\/\s*(кг|день)/i);
    expect(allText).not.toMatch(/\bмг\b/i);
    // «Нет данных» реально присутствует, а не только в названии теста.
    expect(allText).toContain('нет данных');
  });
});

describe('Глоссарий PRO: текстовые форматтеры термина/FAQ', () => {
  it('glossaryProTermAsText: каждый термин — term/categoryLabel/definition/source, note при наличии', () => {
    for (const term of GLOSSARY_PRO_TERMS) {
      const text = glossaryProTermAsText(term);
      expect(text.length, term.id).toBeGreaterThan(0);
      expect(text, term.id).toContain(term.term);
      expect(text, term.id).toContain(term.categoryLabel);
      expect(text, term.id).toContain(term.definition);
      expect(text, term.id).toContain(term.source!);
      if (term.note) expect(text, term.id).toContain(term.note);
    }
  });

  it('glossaryProTermAsText: детерминизм, без PMID/http/doi.org; null/undefined → пустая строка', () => {
    for (const term of GLOSSARY_PRO_TERMS) {
      const text = glossaryProTermAsText(term);
      expect(text, term.id).toBe(glossaryProTermAsText(term));
      expect(text, term.id).not.toMatch(/PMID/i);
      expect(text, term.id).not.toMatch(/https?:\/\//i);
      expect(text, term.id).not.toContain('doi.org');
    }
    expect(glossaryProTermAsText(null)).toBe('');
    expect(glossaryProTermAsText(undefined)).toBe('');
  });

  it('glossaryProFaqAsText: каждый FAQ — question/categoryLabel/definition/source, note при наличии', () => {
    for (const faq of GLOSSARY_PRO_FAQ) {
      const text = glossaryProFaqAsText(faq);
      expect(text.length, faq.id).toBeGreaterThan(0);
      expect(text, faq.id).toContain(faq.question);
      expect(text, faq.id).toContain(faq.categoryLabel);
      expect(text, faq.id).toContain(faq.definition);
      expect(text, faq.id).toContain(faq.source!);
      if (faq.note) expect(text, faq.id).toContain(faq.note);
    }
  });

  it('glossaryProFaqAsText: детерминизм, без PMID/http/doi.org; null/undefined → пустая строка', () => {
    for (const faq of GLOSSARY_PRO_FAQ) {
      const text = glossaryProFaqAsText(faq);
      expect(text, faq.id).toBe(glossaryProFaqAsText(faq));
      expect(text, faq.id).not.toMatch(/PMID/i);
      expect(text, faq.id).not.toMatch(/https?:\/\//i);
      expect(text, faq.id).not.toContain('doi.org');
    }
    expect(glossaryProFaqAsText(null)).toBe('');
    expect(glossaryProFaqAsText(undefined)).toBe('');
  });
});

describe('Глоссарий PRO: поиск searchGlossaryPro', () => {
  it('поиск по нескольким словам — AND по токенам; лишние пробелы/порядок слов не мешают', () => {
    const res = searchGlossaryPro('sinclair gamx');
    expect(res.isEmpty).toBe(false);
    expect([...idsOf(res.terms), ...idsOf(res.faq)].length).toBeGreaterThan(0);
    expect(searchGlossaryPro('  sinclair   gamx  ')).toEqual(res);
    expect(searchGlossaryPro('gamx sinclair').isEmpty).toBe(false);
    expect(searchGlossaryPro('sinclair zzzznotfound').isEmpty).toBe(true);
  });

  it('пустой/пробельный запрос возвращает всё; total совпадает со счётчиками', () => {
    for (const q of ['', '   ']) {
      const res = searchGlossaryPro(q);
      expect(res.terms.length).toBe(GLOSSARY_PRO_TERMS.length);
      expect(res.faq.length).toBe(GLOSSARY_PRO_FAQ.length);
      expect(res.totalTerms).toBe(GLOSSARY_PRO_TERMS.length);
      expect(res.totalFaq).toBe(GLOSSARY_PRO_FAQ.length);
      expect(res.isEmpty).toBe(false);
    }
  });

  it('«20 кг», «medley», «Sinclair», «нет данных» находят ожидаемые записи', () => {
    const q20 = searchGlossaryPro('20 кг');
    expect(idsOf(q20.terms)).toContain('rules_20kg');
    expect(idsOf(q20.faq)).toContain('faq_opener_20kg');
    expect(q20.isEmpty).toBe(false);

    const medley = searchGlossaryPro('medley');
    expect(idsOf(medley.terms)).toContain('sm_format_medley');
    expect(idsOf(medley.faq)).toContain('faq_medley_loading_ladder');

    const sinclair = searchGlossaryPro('Sinclair');
    expect(idsOf(sinclair.terms)).toContain('rules_sinclair');
    expect(idsOf(sinclair.faq)).toContain('faq_sinclair_gamx_q');

    const noData = searchGlossaryPro('нет данных');
    expect(idsOf(noData.terms)).toEqual(expect.arrayContaining(['ev_no_data', 'ev_fed_unavailable', 'rules_la28']));
    expect(idsOf(noData.faq)).toEqual(expect.arrayContaining(['faq_robi_bvdg_records', 'faq_sm_unified_rules']));
    expect(noData.isEmpty).toBe(false);
  });

  it('регистр не важен, ё→е нормализуется, неизвестный запрос → пустой результат', () => {
    const upper = searchGlossaryPro('SINCLAIR');
    expect(idsOf(upper.terms)).toContain('rules_sinclair');
    expect(idsOf(searchGlossaryPro('МеДиЛи').terms)).toContain('sm_format_medley');

    const yo = searchGlossaryPro('жесткое правило');
    expect(idsOf(yo.terms)).toContain('rules_20kg');
    expect(idsOf(searchGlossaryPro('ЖЁСТКОЕ ПРАВИЛО').terms)).toContain('rules_20kg');

    const none = searchGlossaryPro('zzzz-нет-такого');
    expect(none.terms).toEqual([]);
    expect(none.faq).toEqual([]);
    expect(none.isEmpty).toBe(true);
    expect(none.totalTerms).toBe(GLOSSARY_PRO_TERMS.length);
    expect(none.totalFaq).toBe(GLOSSARY_PRO_FAQ.length);
  });
});
