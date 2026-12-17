/**
 * ta-methodology-guide-2026-12.test.ts — справочник методики/периодизации/доказательности
 * ТА/стронга (Волна 7): секции, ≥30 пунктов, полный реестр 9 evidence-тегов
 * со сверкой PMID/уровней/текста с strength-sport-evidence.ts, поиск (регистр/ё→е/AND),
 * текстовая версия с оговоркой и без URL/выдуманных PMID.
 */
import { describe, expect, it } from 'vitest';
import { buildPhaseDistribution } from '../strength-sport-progression';
import {
  MG_EVIDENCE_ROWS,
  MG_GUIDE_ITEMS,
  MG_LEVEL_RU,
  MG_SECTIONS,
  listMgEvidenceRows,
  methodologyGuideAsText,
  mgGuideItemAsText,
  searchMgEvidence,
  searchMgGuide,
} from '../strength-sport-methodology-guide.engine';
import {
  EVIDENCE_ACWR,
  EVIDENCE_BAR_PATH,
  EVIDENCE_E1RM,
  EVIDENCE_HRV,
  EVIDENCE_LEVEL_RU,
  EVIDENCE_OPENER,
  EVIDENCE_POSE,
  EVIDENCE_TAPER,
  EVIDENCE_VBT20,
  EVIDENCE_WEIGHT_CUT,
  evidenceTagText,
} from '../strength-sport-evidence';

const EXPECTED_SECTIONS = [
  'phases',
  'intensity',
  'volume',
  'taper',
  'attempts',
  'autoregulation',
  'special',
  'strongman',
  'evidence',
  'beginner',
];

const TAG_BY_ID: Record<string, { constName: string; tag: typeof EVIDENCE_VBT20 }> = {
  VBT20: { constName: 'EVIDENCE_VBT20', tag: EVIDENCE_VBT20 },
  ACWR: { constName: 'EVIDENCE_ACWR', tag: EVIDENCE_ACWR },
  HRV: { constName: 'EVIDENCE_HRV', tag: EVIDENCE_HRV },
  E1RM: { constName: 'EVIDENCE_E1RM', tag: EVIDENCE_E1RM },
  TAPER: { constName: 'EVIDENCE_TAPER', tag: EVIDENCE_TAPER },
  WEIGHT_CUT: { constName: 'EVIDENCE_WEIGHT_CUT', tag: EVIDENCE_WEIGHT_CUT },
  POSE: { constName: 'EVIDENCE_POSE', tag: EVIDENCE_POSE },
  BAR_PATH: { constName: 'EVIDENCE_BAR_PATH', tag: EVIDENCE_BAR_PATH },
  OPENER: { constName: 'EVIDENCE_OPENER', tag: EVIDENCE_OPENER },
};

function pmidsFromSource(src: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of src.matchAll(/\b\d{7,8}\b/g)) {
    if (!seen.has(m[0])) {
      seen.add(m[0]);
      out.push(m[0]);
    }
  }
  return out;
}

describe('methodology guide: секции и пункты', () => {
  it('10 секций в заданном порядке, непустые, уникальные', () => {
    expect(MG_SECTIONS.map((s) => s.id)).toEqual(EXPECTED_SECTIONS);
    expect(new Set(MG_SECTIONS.map((s) => s.id)).size).toBe(MG_SECTIONS.length);
    for (const section of MG_SECTIONS) {
      expect(section.title.trim().length, section.id).toBeGreaterThan(0);
      expect(section.subtitle.trim().length, section.id).toBeGreaterThan(0);
      expect(
        MG_GUIDE_ITEMS.some((item) => item.section === section.id),
        `секция ${section.id} без пунктов`,
      ).toBe(true);
    }
  });

  it('≥30 пунктов (36), уникальные id, непустые поля, валидные секции/уровни', () => {
    expect(MG_GUIDE_ITEMS.length).toBeGreaterThanOrEqual(30);
    const ids = MG_GUIDE_ITEMS.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    const sectionIds = new Set(MG_SECTIONS.map((s) => s.id));
    for (const item of MG_GUIDE_ITEMS) {
      expect(item.title.trim().length, item.id).toBeGreaterThan(3);
      expect(item.body.trim().length, item.id).toBeGreaterThan(20);
      expect(item.source.trim().length, item.id).toBeGreaterThan(10);
      expect(sectionIds.has(item.section), item.id).toBe(true);
      if (item.level !== undefined) {
        expect(MG_LEVEL_RU[item.level], `${item.id}.level`).toBeTruthy();
      }
    }
  });

  it('источники конкретны, без URL и без PMID/7–8-значных чисел в тексте пунктов', () => {
    for (const item of MG_GUIDE_ITEMS) {
      const haystack = `${item.title} ${item.body} ${item.source}`;
      expect(haystack, item.id).not.toMatch(/https?:\/\//i);
      expect(haystack, item.id).not.toContain('doi.org');
      expect(haystack, item.id).not.toMatch(/\b\d{7,8}\b/);
      expect(item.source, item.id).toMatch(/(\.ts(:\d|$)|docs\/|§)/);
    }
  });

  it('MG_LEVEL_RU покрывает 6 уровней доказательности + method/no_data', () => {
    for (const lv of ['high', 'moderate', 'low', 'very_low', 'expert', 'heuristic'] as const) {
      expect(MG_LEVEL_RU[lv]).toBe(EVIDENCE_LEVEL_RU[lv]);
    }
    expect(MG_LEVEL_RU.method).toContain('методический ориентир');
    expect(MG_LEVEL_RU.no_data).toContain('нет данных');
  });
});

describe('methodology guide: реестр доказательности (9 тегов)', () => {
  it('ровно 9 строк, id/constName/label/level/levelText/text/source совпадают с evidence.ts', () => {
    expect(MG_EVIDENCE_ROWS).toHaveLength(9);
    expect(MG_EVIDENCE_ROWS.map((r) => r.id).sort()).toEqual(Object.keys(TAG_BY_ID).sort());
    expect(listMgEvidenceRows()).toEqual(MG_EVIDENCE_ROWS);

    for (const row of MG_EVIDENCE_ROWS) {
      const spec = TAG_BY_ID[row.id];
      expect(spec, row.id).toBeTruthy();
      expect(row.constName).toBe(spec.constName);
      expect(row.level).toBe(spec.tag.level);
      expect(row.levelText).toBe(EVIDENCE_LEVEL_RU[spec.tag.level]);
      expect(row.text).toBe(evidenceTagText(spec.tag));
      expect(row.source).toBe('strength-sport-evidence.ts');
      expect(row.label.trim().length).toBeGreaterThan(3);
      expect(row.honesty.trim().length).toBeGreaterThan(10);
    }
  });

  it('PMIDs ровно те, что в source исходных тегов (сверка программно, не по памяти)', () => {
    for (const row of MG_EVIDENCE_ROWS) {
      const spec = TAG_BY_ID[row.id];
      const expected = pmidsFromSource(spec.tag.source);
      expect(row.pmids, row.id).toEqual(expected);
      expect(row.pmids.length, row.id).toBeGreaterThan(0);
      for (const pmid of row.pmids) {
        expect(spec.tag.source, `${row.id}: ${pmid}`).toContain(pmid);
        expect(pmid).toMatch(/^\d{7,8}$/);
      }
    }
    // Никаких PMID вне реестра: объединение совпадает с PMID всех 9 тегов.
    const allFromTags = new Set<string>();
    for (const { tag } of Object.values(TAG_BY_ID)) {
      for (const p of pmidsFromSource(tag.source)) allFromTags.add(p);
    }
    const allFromRows = new Set<string>();
    for (const row of MG_EVIDENCE_ROWS) {
      for (const p of row.pmids) allFromRows.add(p);
    }
    expect([...allFromRows].sort()).toEqual([...allFromTags].sort());
  });

  it('оговорки честные: эвристика/РКИ нет/не мед. рекомендация/не прогноз', () => {
    const byId = Object.fromEntries(MG_EVIDENCE_ROWS.map((r) => [r.id, r]));
    expect(byId.VBT20.honesty.toLowerCase()).toContain('эвристика');
    expect(byId.VBT20.honesty.toLowerCase()).toContain('не автоправка');
    expect(byId.ACWR.honesty.toLowerCase()).toContain('рки в та нет');
    expect(byId.HRV.honesty.toLowerCase()).toContain('advisory');
    expect(byId.E1RM.honesty.toLowerCase()).toContain('не персональный прогноз');
    expect(byId.TAPER.honesty.toLowerCase()).toContain('рки в соревновательной та нет');
    expect(byId.TAPER.honesty.toLowerCase()).toContain('пик не гарантируется');
    expect(byId.WEIGHT_CUT.honesty.toLowerCase()).toContain('не медицинская рекомендация');
    expect(byId.POSE.honesty.toLowerCase()).toContain('не диагноз');
    expect(byId.BAR_PATH.honesty.toLowerCase()).toContain('единого «идеального» барпаса нет');
    expect(byId.OPENER.honesty.toLowerCase()).toContain('не персональный прогноз');
  });
});

describe('methodology guide: поиск', () => {
  it('пустой/пробельный запрос → []', () => {
    expect(searchMgGuide('')).toEqual([]);
    expect(searchMgGuide('   ')).toEqual([]);
    expect(searchMgEvidence('')).toEqual([]);
    expect(searchMgEvidence('  ')).toEqual([]);
  });

  it('«тейпер» находит пункты про тейпер, регистр не важен', () => {
    const lower = searchMgGuide('тейпер');
    expect(lower.length).toBeGreaterThan(0);
    expect(lower.some((item) => item.section === 'taper')).toBe(true);
    expect(searchMgGuide('ТЕЙПЕР').map((i) => i.id)).toEqual(lower.map((i) => i.id));
    for (const item of lower) {
      expect(`${item.title} ${item.body} ${item.source}`.toLowerCase()).toContain('тейпер');
    }
  });

  it('«20» находит 20-кг правило и 20% VBT; AND по словам сужает выдачу', () => {
    const twenty = searchMgGuide('20');
    expect(twenty.length).toBeGreaterThan(0);
    expect(twenty.some((i) => i.id === 'attempts-iwf-rules')).toBe(true);
    expect(twenty.some((i) => i.id === 'auto-vbt-hrv')).toBe(true);

    const andQuery = searchMgGuide('20 кг');
    expect(andQuery.length).toBeGreaterThan(0);
    expect(andQuery.length).toBeLessThanOrEqual(twenty.length);
    expect(andQuery.some((i) => i.id === 'attempts-iwf-rules')).toBe(true);
    for (const item of andQuery) {
      const hay = `${item.title} ${item.body} ${item.source}`.toLowerCase();
      expect(hay).toContain('20');
      expect(hay).toContain('кг');
    }
    expect(searchMgGuide('тейпер qqqzzz')).toEqual([]);
  });

  it('ё→е и limit', () => {
    const e = searchMgGuide('объем');
    const yo = searchMgGuide('объём');
    expect(e.length).toBeGreaterThan(0);
    expect(e.map((i) => i.id)).toEqual(yo.map((i) => i.id));
    const all = searchMgGuide('тейпер');
    expect(searchMgGuide('тейпер', { limit: 2 }).map((i) => i.id)).toEqual(all.slice(0, 2).map((i) => i.id));
    expect(searchMgGuide('тейпер', { limit: 0 })).toEqual([]);
  });

  it('поиск по реестру доказательности фильтрует строки (HRV и пусто)', () => {
    const hrv = searchMgEvidence('hrv');
    expect(hrv.map((r) => r.id)).toEqual(['HRV']);
    expect(searchMgEvidence('тейпер').map((r) => r.id)).toEqual(['TAPER']);
    expect(searchMgEvidence('zzzz')).toEqual([]);
  });
});

describe('methodology guide: текстовая версия', () => {
  it('содержит все секции/пункты/реестр и оговорку, без http/doi.org', () => {
    const text = methodologyGuideAsText();
    expect(text.length).toBeGreaterThan(1000);
    for (const section of MG_SECTIONS) expect(text, section.id).toContain(section.title);
    for (const item of MG_GUIDE_ITEMS) expect(text, item.id).toContain(item.title);
    for (const row of MG_EVIDENCE_ROWS) {
      expect(text, row.id).toContain(row.label);
      for (const pmid of row.pmids) expect(text, `${row.id} ${pmid}`).toContain(`PMID ${pmid}`);
    }
    expect(text).toContain('методический ориентир');
    expect(text).toContain('не медицинская рекомендация');
    expect(text).toContain('Реестр доказательности');
    expect(text).not.toMatch(/https?:\/\//i);
    expect(text).not.toContain('doi.org');
  });
});

describe('methodology guide: mgGuideItemAsText (копирование одного пункта)', () => {
  it('каждый пункт: непустой текст с title/body/source и уровнем из MG_LEVEL_RU при наличии', () => {
    for (const item of MG_GUIDE_ITEMS) {
      const text = mgGuideItemAsText(item);
      expect(text.length, item.id).toBeGreaterThan(0);
      expect(text, item.id).toContain(item.title);
      expect(text, item.id).toContain(item.body);
      expect(text, item.id).toContain(item.source);
      if (item.level) expect(text, item.id).toContain(MG_LEVEL_RU[item.level]);
    }
    const sample = MG_GUIDE_ITEMS.find((i) => i.id === 'attempts-iwf-rules')!;
    expect(mgGuideItemAsText(sample)).toContain('20-кг правило');
  });

  it('детерминизм, без PMID-идентификаторов/http/doi.org; null/undefined → пустая строка', () => {
    for (const item of MG_GUIDE_ITEMS) {
      const text = mgGuideItemAsText(item);
      expect(text, item.id).toBe(mgGuideItemAsText(item));
      // Существующий body пункта evidence-registry упоминает слово «PMID» как термин —
      // проверяем отсутствие именно идентификаторов (7–8 цифр), а не подстроки.
      if (item.id === 'evidence-registry') {
        expect(text, item.id).not.toMatch(/PMID\s*[:#№]?\s*\d/i);
      } else {
        expect(text, item.id).not.toMatch(/PMID/i);
      }
      expect(text, item.id).not.toMatch(/\b\d{7,8}\b/);
      expect(text, item.id).not.toMatch(/https?:\/\//i);
      expect(text, item.id).not.toContain('doi.org');
    }
    expect(mgGuideItemAsText(null)).toBe('');
    expect(mgGuideItemAsText(undefined)).toBe('');
  });
});

describe('methodology guide: сверка с формулами и таблицей тейпера', () => {
  it('фазы совпадают с buildPhaseDistribution (technique 10 → 5/4/1; strongman 12 → 3/3/2/3/1), без устаревших процентов', () => {
    const tech = buildPhaseDistribution(10, 'technique', 'weightlifting');
    expect(tech.filter((p) => p === 'accumulation').length).toBe(5);
    expect(tech.filter((p) => p === 'intensification').length).toBe(4);
    expect(tech.filter((p) => p === 'deload').length).toBe(1);
    const sm = buildPhaseDistribution(12, 'strength', 'strongman');
    expect(sm.filter((p) => p === 'accumulation').length).toBe(3);
    expect(sm.filter((p) => p === 'intensification').length).toBe(3);
    expect(sm.filter((p) => p === 'integration').length).toBe(2);
    expect(sm.filter((p) => p === 'peaking').length).toBe(3);
    expect(sm.filter((p) => p === 'deload').length).toBe(1);
    const item = MG_GUIDE_ITEMS.find((x) => x.id === 'phases-goal-modes')!;
    expect(item.body).toContain('buildPhaseDistribution');
    expect(item.body).toContain('5/4/1');
    expect(item.body).toContain('3/3/2/3/1');
    expect(item.body).not.toContain('60%');
    expect(item.body).not.toContain('25% / Strength');
    expect(item.body).not.toContain('20%');
    const taper = MG_GUIDE_ITEMS.find((x) => x.id === 'taper-wl')!;
    expect(taper.body).toContain('TAPER_CESSATION_DAYS');
    expect(taper.body).not.toContain('за 4 дня');
    const corridors = MG_GUIDE_ITEMS.find((x) => x.id === 'intensity-corridors')!;
    expect(corridors.body).toContain('OHS/присед 0.65–0.70');
  });
});
