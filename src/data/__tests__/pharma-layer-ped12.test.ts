/**
 * pharma-layer-ped12.test.ts — PED-12 (2026-12-22): ревизия фарм-слоя по §4.7
 * docs/TA-PLANNER-PED-LAYER-2026-12-21.md.
 *
 * Проверяет, что неподтверждённые утверждения и «доказательные» интервалы/дозы
 * убраны из PHARMA_DB/поддерживающих баз, ПКТ-препараты не маркированы уровнем A,
 * алиас turinabol находится, а проверяемые источники — из верифицированного списка §8.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PHARMA_DB, getPharmaDetail } from '../../core/pharma-database';
import { resolvePedAlias } from '../ped-alias-map';
import { SUPPORT_DOSING } from '../support-dosing';
import { AAS_PROTOCOLS } from '../aas-support-protocols';
import { EVIDENCE_DOSAGES } from '../evidence-dosage-db';
import { PED_CLASS_MATRIX } from '../ped-class-matrix';
import {
  checkDrugInteractions,
  getClassInstructions,
  getCourseRecommendations,
} from '../../engines/pharma-interactions.engine';
import { getSmartAssistantResponse, queryAssistant } from '../../engines/assistant.engine';
import { DRUG_INTERACTIONS } from '../drug-interactions';
import { PHARMA_DETAILS, RECOMMENDATIONS_DB } from '../support-category-data';
import {
  appendMedicalFrame,
  isRxProtocolText,
  MEDICAL_DISCLAIMER_RU,
  MEDICAL_INDIVIDUAL,
  MEDICAL_NO_DATA,
  MEDICAL_SOURCE_NONE,
  medicalStatusLabel,
} from '../medical-protocol-meta';

const ALLOWED_PMIDS = [
  '42696286', // Grant 2026, Society for Endocrinology position statement
  '42644333', // Smit 2026, PCT narrative review
  '24636400', // Rahnema 2014, ASIH
  '34933414', // Huijben 2022, clomiphene SR/MA
  '41066380', // Hohl 2025, clomiphene/enclomiphene SR/MA
  '39486244', // Piatkowski 2024, trenbolone survey
  '42037159', // Bonenti 2026, trenbolone harms
  '33187340', // Patane 2020, nandrolone decanoate review
];

describe('PED-12: нандролон — без неподтверждённых «суставов/коллагена»', () => {
  for (const id of ['npp', 'deca']) {
    it(`${id}: эффекты и механизмы без заявлений о суставах/коллагене`, () => {
      const sub = PHARMA_DB[id]!;
      const effects = (sub.effects || []).map((e) => e.effect).join(' ');
      expect(effects).not.toMatch(/сустав|коллаген/i);
      expect(sub.targetMechanisms || []).not.toContain('COLLAGEN_SYNTHESIS');
    });

    it(`${id}: specialInstructions без интервалов и «для либидо»; каберголин не synergy/conflict`, () => {
      const sub = PHARMA_DB[id]!;
      const si = (sub.specialInstructions || []).join(' ');
      expect(si).not.toMatch(/каждые\s*\d+\s*нед/i);
      expect(si).not.toMatch(/либидо/i);
      expect((sub.linkedSubstances || []).map((l) => l.id)).not.toContain('caberg');
      expect((sub.conflicts || []).map((c) => c.with)).not.toContain('caberg');
    });
  }
});

describe('PED-12: тренболон — без «экстремального роста» и недоказанных интервалов', () => {
  for (const id of ['tren_acet', 'tren_enan', 'tren_hex']) {
    it(`${id}: эффекты без «экстремального роста»`, () => {
      const sub = PHARMA_DB[id]!;
      const effects = (sub.effects || []).map((e) => e.effect).join(' ');
      expect(effects).not.toMatch(/экстремальн/i);
      expect(effects).toMatch(/РКИ у людей нет/i);
    });

    it(`${id}: specialInstructions без «каждые N нед»/«не более N нед»; каберголин убран`, () => {
      const sub = PHARMA_DB[id]!;
      const si = (sub.specialInstructions || []).join(' ');
      expect(si).not.toMatch(/каждые\s*\d+\s*нед/i);
      expect(si).not.toMatch(/не более\s*\d+\s*нед/i);
      expect((sub.linkedSubstances || []).map((l) => l.id)).not.toContain('caberg');
      expect((sub.conflicts || []).map((c) => c.with)).not.toContain('caberg');
    });
  }
});

describe('PED-12: алиас turinabol находится в PHARMA_DB', () => {
  it('trena: имя содержит Turinabol; resolvePedAlias(turinabol) → trena', () => {
    expect(PHARMA_DB.trena?.name).toMatch(/turinabol/i);
    expect(resolvePedAlias('turinabol')).toBe('trena');
  });
});

describe('PED-12: ПКТ-препараты не маркированы уровнем A', () => {
  const pctDrugs = [
    'anastrozole',
    'letrozole',
    'exemestane',
    'tamoxifen',
    'clomiphene',
    'enclomiphene',
    'hcg',
    'cabergoline',
  ];
  for (const id of pctDrugs) {
    it(`${id}: evidenceLevel C + маркеры off-label/низкого качества`, () => {
      const rec = SUPPORT_DOSING[id]!;
      expect(rec.evidenceLevel).toBe('C');
      expect(rec.warnings).toContain('off_label_pct_or_e2_control');
      expect(rec.warnings).toContain('pct_evidence_low_quality_not_routinely_recommended');
    });
  }

  it('AAS_PROTOCOLS: pct-serm и pct-hcg-bridge — уровень C и верифицированные PMID', () => {
    for (const id of ['pct-serm', 'pct-hcg-bridge']) {
      const p = AAS_PROTOCOLS.find((x) => x.id === id)!;
      expect(p.evidenceLevel).toBe('C');
      expect(p.evidenceNote).not.toMatch(/уровень A/i);
      expect(p.source).toMatch(/42696286/);
      expect(p.source).toMatch(/42644333/);
    }
  });

  it('EVIDENCE_DOSAGES: hcg/tamoxifen/анастрозол/каберголин помечают off-label и низкое качество', () => {
    for (const id of ['hcg', 'tamoxifen', 'anastrozole', 'cabergoline']) {
      const e = EVIDENCE_DOSAGES[id]!;
      expect(e.references.length, id).toBeGreaterThan(0);
      expect(e.notes, id).toMatch(/off-label/i);
      expect(e.notes, id).toMatch(/низк/i);
    }
    expect(EVIDENCE_DOSAGES.tamoxifen!.duration).toMatch(/off-label/i);
    expect(EVIDENCE_DOSAGES.tamoxifen!.duration).not.toMatch(/4-6 нед/i);
  });
});

describe('2026-12-23: дозовые/схемные ориентиры с медицинским обрамлением', () => {
  const FRAME_MARKERS = [
    /Показание:/,
    /Статус:/,
    /Противопоказания:/,
    /Мониторинг:/,
    /Доказательность:/,
    /Источник:/,
    /не назначение|самолечение/i,
  ];
  const expectFramed = (text: string, label = '') => {
    for (const re of FRAME_MARKERS) expect(text, `${label} → ${re}`).toMatch(re);
  };
  const entry = (id: string, substanceId: string, doseValue = 250) => ({
    id,
    substanceId,
    doseValue,
    doseUnit: 'mg/wk',
    frequency: '2x/week',
    startWeek: 0,
    endWeek: 12,
  });

  it('ped-class-matrix: freq вернул интервалы, conditional/assayWarnings — пороги в мед-форме', () => {
    const byId: Record<string, (typeof PED_CLASS_MATRIX)[number]> = Object.fromEntries(
      PED_CLASS_MATRIX.map((e) => [e.id, e]),
    );
    expect(byId.testosterone.freq).toContain('каждые 4 нед');
    expect(byId.trenbolone.freq).toMatch(/ежедневно/);
    expect(byId.oral17.freq).toContain('6-8 нед');
    expect(byId.boldenone.freq).toContain('2-4 нед');
    expect(byId.igf.freq).toContain('3р/сут');
    expect(byId.oral17.assayWarnings.join(' ')).toMatch(/2×ВГН/);
    expect(byId.boldenone.conditional.join(' ')).toMatch(/HCT >54%/);
    expect(byId.trenbolone.conditional.join(' ')).toContain('PRL >25');
    expect(byId.gh.conditional.join(' ')).toMatch(/HbA1c >6/);
    expect(byId.gh.assayWarnings.join(' ')).toContain('>4 МЕ');
    expect(byId.t3.assayWarnings.join(' ')).toContain('ТТГ <0.1');
    for (const e of PED_CLASS_MATRIX) {
      expectFramed(e.freq, `${e.id}:freq`);
      for (const str of [...e.conditional, ...e.assayWarnings]) {
        if (/Показание:/.test(str)) expectFramed(str, `${e.id}:cond/assay`);
        else
          expect(str, `${e.id}:cond/assay no bare dose`).not.toMatch(
            /\d+\s*(?:мг|мкг|г|мл|МЕ|Ед|IU|уд\/мин)(?![А-Яа-яЁё])|(?:каждые|каждую|раз в)\s+\d+|[<>≥≤]\s*\d+/i,
          );
      }
    }
  });

  it('pharma-interactions: 19-nor алерт критичен, дозы/схема возвращены в мед-форме', () => {
    const alerts = checkDrugInteractions([
      entry('t', 'test_enan', 750),
      entry('tr', 'tren_ace', 350),
      entry('n', 'nandrolone', 400),
    ] as any);
    const alert = alerts.find(
      (a) => a.type === 'critical' && a.drugs.includes('trenbolone') && a.drugs.includes('nandrolone'),
    );
    expect(alert).toBeTruthy();
    expect(alert!.recommendation).toContain('каберголин 0.25 мг 1–2р/нед');
    expect(alert!.recommendation).toContain('PRL >20–25 нг/мл');
    expect(alert!.recommendation).toContain('каждые 2–4 нед');
    expect(alert!.recommendation).toMatch(/Rx — только по назначению врача/);
    expectFramed(alert!.recommendation, '19-nor alert');
  });

  it('pharma-interactions: boldenone+trenbolone критичен, HCT/кровопускание/добавки в мед-форме', () => {
    const alerts = checkDrugInteractions([entry('b', 'bold_undec', 500), entry('tr', 'tren_ace', 350)] as any);
    const alert = alerts.find(
      (a) => a.type === 'critical' && a.drugs.includes('boldenone') && a.drugs.includes('trenbolone'),
    );
    expect(alert).toBeTruthy();
    expect(alert!.recommendation).toContain('HCT >54%');
    expect(alert!.recommendation).toContain('300–500 мл');
    expect(alert!.recommendation).toContain('каждые 2 нед');
    expect(alert!.recommendation).toContain('L-теанин 200 мг');
    expect(alert!.recommendation).toContain('магний 400 мг');
    expectFramed(alert!.recommendation, 'bold+tren alert');
  });

  it('pharma-interactions: инструкции классов вернули дозы/схемы без «суставов/коллагена» и в мед-форме', () => {
    const course = [
      entry('t', 'test_enan', 500),
      entry('tr', 'tren_acet', 300),
      entry('n', 'deca', 300),
      entry('b', 'bold_undec', 400),
      entry('o', 'methand', 30),
      entry('s', 'ostarine', 10),
      entry('i', 'ins_short', 2),
      entry('p', 'cjc1295', 100),
    ];
    const classes = getClassInstructions(course as any);
    const byId: Record<string, (typeof classes)[number]> = Object.fromEntries(classes.map((c) => [c.classId, c]));
    const testo = byId.testosterone!.instructions.join(' ');
    expect(testo).toContain('≥500 мг/нед');
    expect(testo).toContain('анастрозол 0.25–0.5 мг 2р/нед');
    expect(testo).toContain('телмисартан 40 мг');
    expect(testo).toContain('HCT >54%');
    const tren = byId.trenbolone!.instructions.join(' ');
    expect(tren).toContain('каберголин 0.25 мг 1–2р/нед');
    expect(tren).toContain('NAC 1200–1800 мг');
    const nand = byId.nandrolone!.instructions.join(' ');
    expect(nand).toContain('5–7 дней');
    expect(nand).not.toMatch(/Благоприятен для суставов|синтез коллагена/i);
    expect(byId.oral_17aa!.instructions.join(' ')).toContain('TUDCA 1000 мг');
    expect(byId.insulin!.instructions.join(' ')).toContain('15–30 мин');
    for (const cls of classes) {
      for (const str of [...cls.instructions, ...cls.warnings]) expectFramed(str, cls.classId);
    }
  });
});

describe('PED-12: неподтверждённые T½/пороги/интервалы остаются вне справочников', () => {
  it('drug-interactions: anastrozole+statin без «каждые 4 нед»', () => {
    const rule = DRUG_INTERACTIONS.find((r) => r.a === 'anastrozole' && r.b === '@statin');
    expect(rule).toBeTruthy();
    expect(rule!.action).not.toMatch(/каждые\s*\d+\s*нед/i);
  });

  it('pharma-db: описания и инструкции без неподтверждённых T½/курсов/порогов >100 Ед/л', () => {
    const bad = /T½\s*~|Курс\s+до\s+\d+\s*нед|Курс\s+не\s+более\s+\d+\s*нед|не более\s+\d+\s*нед|>100\s*Ед\/л/i;
    for (const id of Object.keys(PHARMA_DB)) {
      const d = getPharmaDetail(id);
      const text = `${d?.description || ''} ${(d?.specialInstructions || []).join(' ')}`;
      expect(text, id).not.toMatch(bad);
    }
    expect((PHARMA_DB.mesterolone!.specialInstructions || []).join(' ')).not.toMatch(/Курс\s+до\s+\d+/i);
    const dhbDesc = getPharmaDetail('dhb')?.description || '';
    expect(dhbDesc).not.toMatch(/T½\s*~/);
    expect(dhbDesc).toMatch(/не верифицированы для дозирования/i);
  });

  it('class-defaults: описания нандролона/тренболона без неподтверждённых заявлений', () => {
    const nandClass = getPharmaDetail('npp')?.description || '';
    const trenClass = getPharmaDetail('tren_acet')?.description || '';
    expect(nandClass.length).toBeGreaterThan(150);
    expect(trenClass.length).toBeGreaterThan(150);
    expect(`${nandClass} ${trenClass}`).not.toMatch(
      /стимулирует синтез коллагена I\/III|укреплени[ея] суставов|один из мощнейших/i,
    );
  });
});

describe('PED-12: PMID в изменённых источниках — только из верифицированного списка §8', () => {
  it('AAS_PROTOCOLS.source и описания классов не содержат новых PMID', () => {
    const corpus = [
      ...AAS_PROTOCOLS.map((p) => `${p.source} ${p.evidenceNote}`),
      String(EVIDENCE_DOSAGES.hcg?.notes || ''),
      String(EVIDENCE_DOSAGES.tamoxifen?.notes || ''),
      String(EVIDENCE_DOSAGES.anastrozole?.notes || ''),
      String(EVIDENCE_DOSAGES.cabergoline?.notes || ''),
      String(getPharmaDetail('npp')?.description || ''),
      String(getPharmaDetail('tren_acet')?.description || ''),
    ].join(' ');
    const pmids = Array.from(corpus.matchAll(/PMID\s*(\d+)/g)).map((m) => m[1]);
    for (const pmid of pmids) expect(ALLOWED_PMIDS).toContain(pmid);
  });
});

// 2026-12-23: фарм-советы снова содержат дозы/схемы, но каждая такая рекомендация
// обязана нести медицинское обрамление (показание / статус Rx или справочно /
// противопоказания / мониторинг / доказательность / источник / дисклеймер).
// Выдуманные PMID/URL запрещены; внешние источники не добавлялись.
describe('2026-12-23: фарм-советы с дозами/схемами только в медицинской форме', () => {
  const FRAME_MARKERS = [
    /Показание:/,
    /Статус:/,
    /Противопоказания:/,
    /Мониторинг:/,
    /Доказательность:/,
    /Источник:/,
    /не назначение|самолечение/i,
  ];
  const expectFramed = (text: string, label = '') => {
    for (const re of FRAME_MARKERS) expect(text, `${label} → ${re}`).toMatch(re);
  };
  const entry = (id: string, substanceId: string, doseValue = 250) => ({
    id,
    substanceId,
    doseValue,
    doseUnit: 'mg/wk',
    frequency: '2x/week',
    startWeek: 0,
    endWeek: 12,
  });

  it('checkDrugInteractions: все рекомендации в мед-форме, ключевые дозы/схемы восстановлены', () => {
    const courses: Record<string, any[]> = {
      'test+tren+nand': [entry('t', 'test_enan', 750), entry('tr', 'tren_acet', 350), entry('n', 'deca', 400)],
      'bold+tren': [entry('b', 'bold_undec', 500), entry('tr', 'tren_acet', 350)],
      'bold+nand': [entry('b', 'bold_undec', 500), entry('n', 'deca', 300)],
      'orals+high-test': [entry('t', 'test_enan', 600), entry('o', 'methand', 30)],
      'two-orals+tren': [entry('o1', 'methand', 30), entry('o2', 'oxan', 30), entry('tr', 'tren_acet', 300)],
      'multi-sarm': [entry('l', 'lgd', 10), entry('r', 'rad140', 10), entry('s', 's23', 10)],
      'sarm+ai': [entry('s', 'rad140', 10), entry('ai', 'anastrozole', 0.5)],
      'sarm+oral+insulin': [entry('s', 'ostarine', 10), entry('o', 'oxan', 30), entry('i', 'ins_short', 2)],
      'gh+insulin+clen': [entry('g', 'hgh', 4), entry('i', 'ins_short', 2), entry('c', 'clenbuterol', 40)],
      'insulin+bb': [entry('i', 'ins_short', 2), entry('p', 'propranolol', 40)],
      'tren+serotonergic+cyp': [
        entry('tr', 'tren_acet', 350),
        entry('s', 'fluoxetine', 20),
        entry('k', 'ketoconazole', 200),
      ],
      '19nor+anticoag+serm+ai+dht': [
        entry('n', 'deca', 300),
        entry('w', 'warfarin', 5),
        entry('tm', 'tamoxifen', 20),
        entry('ai', 'letrozole', 2.5),
        entry('d', 'drostanolone_prop', 300),
        entry('t', 'test_enan', 300),
      ],
      'high-test+gh+oral': [entry('t', 'test_enan', 800), entry('g', 'cjc1295', 100), entry('o', 'anadrol', 50)],
    };
    const all: string[] = [];
    for (const [name, course] of Object.entries(courses)) {
      const alerts = checkDrugInteractions(course as any);
      expect(alerts.length, name).toBeGreaterThan(0);
      for (const a of alerts) {
        expectFramed(a.recommendation, `${name}:${a.type}:${a.drugs.join('+')}`);
        all.push(a.recommendation);
      }
    }
    const text = all.join(' ');
    for (const marker of [
      'каберголин 0.25 мг 1–2р/нед',
      'TUDCA 1000 мг',
      'NAC 1200 мг',
      'анастрозол 0.25 мг 2р/нед',
      'HCT >54%',
      '300–500 мл',
      'спиронолактон 25 мг/сут',
      'NAC 1800 мг',
      'астаксантин 12 мг',
      'тамоксифен 10–20 мг/сут',
    ]) {
      expect(text, marker).toContain(marker);
    }
    expect(text).toMatch(/аспирин 100 мг\/сут/i);
  });

  it('getClassInstructions: все инструкции/предупреждения в мед-форме, ключевые дозы восстановлены', () => {
    const course = [
      entry('t', 'test_enan', 500),
      entry('tr', 'tren_acet', 300),
      entry('n', 'deca', 300),
      entry('b', 'bold_undec', 400),
      entry('o', 'methand', 30),
      entry('s', 'ostarine', 10),
      entry('i', 'ins_short', 2),
      entry('p', 'cjc1295', 100),
    ];
    const classes = getClassInstructions(course as any);
    expect(classes.length).toBeGreaterThanOrEqual(7);
    for (const cls of classes) {
      for (const str of [...cls.instructions, ...cls.warnings]) expectFramed(str, cls.classId);
    }
    const all = classes.flatMap((c) => [...c.instructions, ...c.warnings]).join(' ');
    for (const marker of [
      'анастрозол 0.25–0.5 мг 2р/нед',
      'телмисартан 40 мг',
      'NAC 1200–1800 мг',
      'TUDCA 1000 мг',
      'NAC 1800 мг',
      'силимарин 280 мг/сут',
      'инсулин — ориентир за 15–30 мин',
      '5 дней приёма / 2 дня отдыха',
    ]) {
      expect(all, marker).toContain(marker);
    }
    expect(all).not.toMatch(/Благоприятен для суставов|синтез коллагена/i);
  });

  it('getCourseRecommendations: все items в мед-форме, курсовые дозы/схемы восстановлены', () => {
    const course = [
      entry('t', 'test_enan', 600),
      entry('tr', 'tren_acet', 300),
      entry('n', 'deca', 300),
      entry('b', 'bold_undec', 400),
      entry('o', 'methand', 30),
    ];
    const recs = getCourseRecommendations(course as any);
    expect(recs.length).toBeGreaterThanOrEqual(4);
    for (const r of recs) for (const it of r.items) expectFramed(it, r.title);
    const all = recs.flatMap((r) => [r.title, ...r.items]).join(' ');
    for (const marker of [
      'TUDCA 500–1000 мг',
      'омега-3 3000 мг',
      '4–6 нед курса',
      'TUDCA 1000 мг',
      'NAC 1800 мг',
      'небиволол 2.5–5 мг',
      'Омега-3 4000 мг',
      'бергамот 500 мг',
      'HCT >54%',
    ]) {
      expect(all, marker).toContain(marker);
    }
    expect(all).toMatch(/аспирин 100 мг\/сут/i);
  });

  it('структура сохранена: типы/drugs алертов, classId/className/monitoring, вопросы/теги ассистента', () => {
    const alerts = checkDrugInteractions([
      entry('t', 'test_enan', 750),
      entry('tr', 'tren_acet', 350),
      entry('n', 'deca', 400),
      entry('b', 'bold_undec', 500),
      entry('o', 'methand', 30),
      entry('o2', 'oxan', 30),
      entry('i', 'ins_short', 2),
      entry('a', 'anastrozole', 0.5),
      entry('w', 'warfarin', 5),
      entry('f', 'fluoxetine', 20),
      entry('k', 'ketoconazole', 200),
      entry('p', 'propranolol', 40),
      entry('r', 'rad140', 10),
      entry('g', 'cjc1295', 100),
    ] as any);
    const byDrugs = (d: string[]) => alerts.find((a) => d.every((x) => a.drugs.includes(x)));
    expect(byDrugs(['trenbolone', 'nandrolone'])?.type).toBe('critical');
    expect(byDrugs(['boldenone', 'trenbolone'])?.type).toBe('critical');
    expect(byDrugs(['boldenone', 'nandrolone'])?.type).toBe('critical');
    expect(byDrugs(['ai'])?.type).toBe('warning');
    expect(byDrugs(['insulin', 'non_selective_beta_blocker'])?.type).toBe('critical');
    expect(byDrugs(['19-nor-aas', 'oral_anticoagulant'])?.type).toBe('critical');
    expect(byDrugs(['trenbolone', 'serotonergic'])?.type).toBe('warning');
    expect(byDrugs(['gh/ghrp', 'insulin'])?.type).toBe('critical');
    // Явный Rx-статус по составу, а не по подстроке: спиронолактон в «высокий тест + GH» — Rx.
    const spiro = alerts.find((a) => a.drugs.includes('gh') && a.drugs.some((d) => d.startsWith('test_')));
    expect(spiro?.recommendation).toContain('спиронолактон 25 мг/сут');
    expect(spiro?.recommendation).toMatch(/Статус: Rx — только по назначению врача/);

    const classes = getClassInstructions([
      entry('t', 'test_enan', 500),
      entry('tr', 'tren_acet', 300),
      entry('n', 'deca', 300),
      entry('b', 'bold_undec', 400),
      entry('o', 'methand', 30),
      entry('s', 'ostarine', 10),
      entry('i', 'ins_short', 2),
      entry('p', 'cjc1295', 100),
    ] as any);
    const expected: Record<string, string> = {
      testosterone: 'Тестостерон и эфиры',
      trenbolone: 'Тренболон',
      nandrolone: 'Нандролон (Дека, НПП)',
      boldenone: 'Болденон (Equipoise, DHB)',
      oral_17aa: 'Оральные 17-α-алкилированные стероиды',
      sarm: 'SARMs (селективные модуляторы андрогенных рецепторов)',
      insulin: 'Инсулин',
      gh_peptides: 'Пептиды — стимуляторы гормона роста',
    };
    expect(classes.map((c) => c.classId).sort()).toEqual(Object.keys(expected).sort());
    for (const c of classes) {
      expect(c.className, c.classId).toBe(expected[c.classId]);
      expect(c.monitoring.length, c.classId).toBeGreaterThan(0);
      for (const x of [...c.instructions, ...c.warnings]) {
        expect(x, `${c.classId}: Rx class`).toMatch(/Статус: Rx — только по назначению врача/);
      }
    }
    // Вопросы/теги ассистента не менялись: 19 пар, поиск работает, HOMA-IR — справочно, не Rx.
    const asrc = readFileSync(resolve(process.cwd(), 'src/engines/assistant.engine.ts'), 'utf8');
    expect((asrc.match(/\n\s+q: '/g) || []).length).toBe(19);
    expect((asrc.match(/\n\s+tags: \[/g) || []).length).toBe(19);
    expect(queryAssistant('RIR тренировки')[0] || '').toMatch(/RIR/);
    const homa = queryAssistant('HOMA-IR')[0] || '';
    expect(homa).toMatch(/Статус: Справочно, не назначение/);
    expect(homa).not.toMatch(/Статус: Rx — только по назначению врача/);
  });

  it('assistant.engine: ответы с дозами в мед-форме; выдуманных PMID/URL/EC50-доз нет', async () => {
    const src = readFileSync(resolve(process.cwd(), 'src/engines/assistant.engine.ts'), 'utf8');
    expect(src).not.toMatch(/https?:\/\//);
    for (const m of src.matchAll(/PMID\s*(\d+)/g)) expect(ALLOWED_PMIDS).toContain(m[1]);
    const framedQueries = [
      'пролактин тренболон',
      'гематокрит 54',
      'печень после оралов',
      'телмисартан профилактика',
      'восстановить тестостерон после курса',
      'ЭХО-КГ на курсе',
      'HOMA-IR',
      'ферритин железо',
      'холестерин ЛПНП',
      'eGFR почки',
      'ПКТ длинные эфиры',
      'эстрогенные побочные эффекты',
      'контроль пролактина',
      'поддержка сердца',
    ];
    for (const q of framedQueries) {
      const top = queryAssistant(q)[0] || '';
      for (const re of FRAME_MARKERS) expect(top, `${q} → ${re}`).toMatch(re);
    }
    const all = framedQueries.map((q) => queryAssistant(q)[0] || '').join(' ');
    expect(all).toMatch(/каберголин 0\.25\s*мг/i);
    for (const marker of [
      '350–450 мл',
      'NAC 600–1200 мг',
      'TUDCA 500–1000 мг',
      'Старт 20–40 мг/сут',
      'кломифен 50→25 мг/день',
      'HCG 500 МЕ 2р/нед',
      'анастрозол 0.25-0.5 мг',
      'CoQ10 100–200 мг',
      '14-18 дней',
      'каждые 12-16 нед',
    ]) {
      expect(all, marker).toContain(marker);
    }
    const ec50 = queryAssistant('EC50 препарата').join('\n');
    expect(ec50).not.toMatch(/EC50\s*≈\s*\d+|100\s*мг\/нед|30-50\s*мг\/нед/);
    const ctxRes = await getSmartAssistantResponse('поддержка сердца', {
      risks: { overall: 80, systems: { cardio: 70 } },
      readiness: { recovery: 30, fatigue: 80, nutrition: 40 },
      courseSubstances: ['methand', 'tren_acet'],
      labAlerts: [{ marker: 'HCT', status: 'high' }],
    });
    for (const re of FRAME_MARKERS) expect(ctxRes.text, `ctx → ${re}`).toMatch(re);
    expect(ctxRes.text).toContain('NAC 1200 мг');
    expect(ctxRes.text).toContain('TUDCA 1000 мг');
    expect(ctxRes.text).toContain('каберголин 0.25мг 1–2р/нед');
    expect(ctxRes.text).toMatch(/обсудите с врачом/i);
  });

  it('pharma-interactions/assistant/ped-class-matrix: нет выдуманных PMID/URL', () => {
    for (const rel of [
      'src/engines/pharma-interactions.engine.ts',
      'src/engines/assistant.engine.ts',
      'src/data/ped-class-matrix.ts',
    ]) {
      const src = readFileSync(resolve(process.cwd(), rel), 'utf8');
      expect(src, rel).not.toMatch(/https?:\/\//);
      for (const m of src.matchAll(/PMID\s*(\d+)/g)) expect(ALLOWED_PMIDS).toContain(m[1]);
    }
  });

  it('support-category-data: AAS/PCT записи без неподтверждённых collagen/joint/T½/доз-режимов', () => {
    const keys = ['test_enan', 'tren_acet', 'oxan', 'anastro', 'caberg', 'clomi', 'deca', 'stan'];
    for (const k of keys) {
      const d = PHARMA_DETAILS[k];
      expect(d, k).toBeTruthy();
      const text = JSON.stringify({
        description: d.description,
        mechanism: d.mechanism,
        synergies: d.synergies,
        sideEffects: d.sideEffects,
      });
      expect(text, k).not.toMatch(
        /синтез коллагена|укреплени[ея] суставов|полувыведения|T½\s*[~=]|золотой стандарт|стандартный препарат пкт|необходим при 19-нор|на 80|80-96|hct\s*>\s*54/i,
      );
      expect(text, k).not.toMatch(/\d+\s*(мг|мкг|МЕ|мл)\b/);
    }
  });
});

// 2026-12-23 (новая вводная): дозы/схемы в RECOMMENDATIONS_DB возвращены, но каждая
// восстановленная запись несёт медицинское обрамление (показание / статус Rx / противопоказания /
// мониторинг / доказательность / источник / дисклеймер). Числа — только из исходного текста.
const RESTORED_CORES: Record<string, string> = {
  REC_LIVER_FATTY_LOW: 'Уменьши сахар и фастфуд, добавь 20–30 минут ходьбы.',
  REC_LIVER_FATTY_MED: 'Убери сахар, добавь омега-3 и NAC, контролируй вес.',
  REC_LIVER_FATTY_HIGH: 'Срочно снижать углеводы, добавить силовые, омега-3, УДХК.',
  REC_LIVER_NASH_MED: 'Добавь NAC, витамин E, контроль веса.',
  REC_LIVER_CHOLESTASIS_MED: 'Убери жирное, добавь УДХК (урсосан).',
  REC_LIVER_ENZYMES_LOW: 'Контроль ферментов через 2 недели, добавить NAC.',
  REC_LIVER_ENZYMES_MED: 'Снизить дозу ААС, добавить гепатопротекторы, контроль через 1 неделю.',
  REC_LIVER_ENZYMES_HIGH: 'Немедленно снизить дозу или отменить гепатотоксичный препарат.',
  REC_KIDNEY_CKD_LOW: 'Пей воду, убери НПВС.',
  REC_KIDNEY_STONES_MED: 'Убери оксалаты, добавь цитрат калия.',
  REC_KIDNEY_PROTEINURIA_LOW: 'Увеличь потребление воды, снизь белок до 2г/кг.',
  REC_HEART_ATHEROSCLEROSIS_HIGH: 'Требуется терапия статинами.',
  REC_HEART_THROMBOSIS_LOW: 'Аспирин 100 мг/день, обильное питьё.',
  REC_HEART_THROMBOSIS_MED: 'Сдача крови, контроль HCT, омега-3.',
  REC_HEART_THROMBOSIS_HIGH: 'HCT >54% (♀ >52%) — кровопускание, антикоагулянты.',
  REC_NEURO_INSOMNIA_LOW: 'Магний L-треонат, мелатонин 0.5 мг.',
  REC_NEURO_AGRESSION_MED: 'Снизить дозу, добавить антиоксиданты, проверить эстрадиол.',
  REC_NEURO_AGRESSION_HIGH: 'Немедленно снизить дозу, консультация психиатра.',
  REC_NEURO_DEPRESSION_HIGH: 'Консультация психиатра, антидепрессанты.',
  REC_ENDO_HPG_LOW: 'ХГЧ 500 МЕ 2р/нед (схема 3/1), контроль ЛГ/ФСГ.',
  REC_ENDO_HPG_MED: 'ХГЧ (500 МЕ 2р/нед, 3/1) + Кломид, контроль тестостерона и эстрадиола.',
  REC_ENDO_HPG_HIGH: 'Длительная ПКТ (Кломид + Тамоксифен), эндокринолог.',
  REC_ENDO_GYNECO_LOW: 'Контроль эстрадиола, при ↑ — АИ.',
  REC_ENDO_GYNECO_MED: 'Анастрозол 0.25-0.5 мг, контроль E2.',
  REC_ENDO_GYNECO_HIGH: 'Хирургическая консультация, тамоксифен.',
  REC_HEMA_POLYCYTHEMIA_MED: 'Кровопускание 450 мл, аспирин.',
  REC_HEMA_POLYCYTHEMIA_HIGH: 'HCT >54% (♀ >52%) — немедленное кровопускание, антикоагулянты.',
  REC_HEMA_THROMBOSIS_LOW: 'Аспирин 100 мг, омега-3.',
  REC_HEMA_THROMBOSIS_MED: 'Аспирин, контроль D-димера.',
  REC_HEMA_THROMBOSIS_HIGH: 'Антикоагулянты, снижение дозы ААС.',
  REC_REPO_ATROPHY_LOW: 'ХГЧ 500 МЕ 2×/нед, 3 нед через 1.',
  REC_REPO_ATROPHY_MED: 'ХГЧ 500 МЕ 2×/нед, 3 нед через 1, контроль объёма.',
  REC_REPO_ATROPHY_HIGH: 'Экстренная ПКТ, консультация андролога.',
  REC_REPO_PROSTATE_MED: 'Финастерид, контроль ПСА каждые 3 месяца.',
  REC_REPO_PROSTATE_HIGH: 'Уролог, биопсия при ПСА >4.',
  REC_JOINT_TENDON_MED: 'Снизь объём, добавить BPC-157, MSM.',
  REC_JOINT_TENDON_HIGH: 'Полный отдых, МРТ, BPC-157, консультация ортопеда.',
  REC_METABOLIC_SYNDROME_HIGH: 'Эндокринолог, метформин, строгая диета.',
  REC_METABOLIC_INSULIN_HIGH: 'Эндокринолог, метформин.',
  REC_NEUROTOX_DOPAMINE_MED: 'Снизить дозу тренболона, добавить антиоксиданты.',
  REC_NEUROTOX_DOPAMINE_HIGH: 'Немедленно отменить тренболон, консультация психиатра.',
  REC_NEUROTOX_GABA_MED: 'Магний L-треонат, фенибут (не более 2 недель).',
  REC_VESSELS_ENDOTHELIUM_MED: 'Омега-3 3г/день, CoQ10, контроль ЛПНП/ЛПВП.',
  REC_VESSELS_ENDOTHELIUM_HIGH: 'Статины, кардиолог, ЭХО-КГ.',
  REC_ORGAN_LIVER: 'Убери алкоголь, добавь NAC.',
  REC_ORGAN_KIDNEYS: 'Пей воду, убери НПВС.',
};

// isRxProtocolText не ловит словоформы «НПВС»/«статинами» (в RX_TERMS другие формы) — явный Rx в записях.
const RESTORED_RX_EXPLICIT = new Set([
  'REC_KIDNEY_CKD_LOW',
  'REC_ORGAN_KIDNEYS',
  'REC_HEART_ATHEROSCLEROSIS_HIGH',
  'REC_VESSELS_ENDOTHELIUM_HIGH',
]);

const RESTORED_RX_IDS = new Set([
  'REC_LIVER_FATTY_HIGH',
  'REC_LIVER_CHOLESTASIS_MED',
  'REC_LIVER_ENZYMES_MED',
  'REC_KIDNEY_CKD_LOW',
  'REC_HEART_ATHEROSCLEROSIS_HIGH',
  'REC_HEART_THROMBOSIS_LOW',
  'REC_HEART_THROMBOSIS_HIGH',
  'REC_NEURO_DEPRESSION_HIGH',
  'REC_ENDO_HPG_LOW',
  'REC_ENDO_HPG_MED',
  'REC_ENDO_HPG_HIGH',
  'REC_ENDO_GYNECO_MED',
  'REC_ENDO_GYNECO_HIGH',
  'REC_HEMA_POLYCYTHEMIA_MED',
  'REC_HEMA_POLYCYTHEMIA_HIGH',
  'REC_HEMA_THROMBOSIS_LOW',
  'REC_HEMA_THROMBOSIS_MED',
  'REC_HEMA_THROMBOSIS_HIGH',
  'REC_REPO_ATROPHY_LOW',
  'REC_REPO_ATROPHY_MED',
  'REC_REPO_PROSTATE_MED',
  'REC_JOINT_TENDON_MED',
  'REC_JOINT_TENDON_HIGH',
  'REC_METABOLIC_SYNDROME_HIGH',
  'REC_METABOLIC_INSULIN_HIGH',
  'REC_NEUROTOX_GABA_MED',
  'REC_VESSELS_ENDOTHELIUM_HIGH',
  'REC_ORGAN_KIDNEYS',
]);

const RESTORED_NON_RX_IDS = new Set([
  'REC_LIVER_FATTY_LOW',
  'REC_LIVER_FATTY_MED',
  'REC_LIVER_NASH_MED',
  'REC_LIVER_ENZYMES_LOW',
  'REC_LIVER_ENZYMES_HIGH',
  'REC_KIDNEY_STONES_MED',
  'REC_KIDNEY_PROTEINURIA_LOW',
  'REC_HEART_THROMBOSIS_MED',
  'REC_NEURO_INSOMNIA_LOW',
  'REC_NEURO_AGRESSION_MED',
  'REC_NEURO_AGRESSION_HIGH',
  'REC_ENDO_GYNECO_LOW',
  'REC_REPO_ATROPHY_HIGH',
  'REC_REPO_PROSTATE_HIGH',
  'REC_NEUROTOX_DOPAMINE_MED',
  'REC_NEUROTOX_DOPAMINE_HIGH',
  'REC_VESSELS_ENDOTHELIUM_MED',
  'REC_ORGAN_LIVER',
]);

describe('2026-12-23: RECOMMENDATIONS_DB — дозы/схемы сохранены в медицинском обрамлении', () => {
  it('86 записей: recId уникальны, порядок и ключевые recId/level сохранены', () => {
    expect(RECOMMENDATIONS_DB).toHaveLength(86);
    expect(new Set(RECOMMENDATIONS_DB.map((r) => r.recId)).size).toBe(86);
    expect(RECOMMENDATIONS_DB[0]!.recId).toBe('REC_LIVER_FATTY_LOW');
    expect(RECOMMENDATIONS_DB[0]!.level).toBe('LOW');
    expect(RECOMMENDATIONS_DB[RECOMMENDATIONS_DB.length - 1]!.recId).toBe('REC_ORGAN_BRAIN');
    const byId = new Map(RECOMMENDATIONS_DB.map((r) => [r.recId, r]));
    const known: Array<[string, string]> = [
      ['REC_LIVER_FATTY_LOW', 'LOW'],
      ['REC_LIVER_ENZYMES_HIGH', 'HIGH'],
      ['REC_HEART_THROMBOSIS_HIGH', 'HIGH'],
      ['REC_ENDO_HPG_MED', 'MEDIUM'],
      ['REC_ENDO_GYNECO_MED', 'MEDIUM'],
      ['REC_HEMA_POLYCYTHEMIA_HIGH', 'HIGH'],
      ['REC_REPO_PROSTATE_MED', 'MEDIUM'],
      ['REC_JOINT_TENDON_HIGH', 'HIGH'],
      ['REC_METABOLIC_INSULIN_HIGH', 'HIGH'],
      ['REC_VESSELS_ENDOTHELIUM_HIGH', 'HIGH'],
      ['REC_ORGAN_LIVER', 'MEDIUM'],
      ['REC_ORGAN_BRAIN', 'MEDIUM'],
    ];
    for (const [id, level] of known) {
      expect(byId.get(id), id).toBeDefined();
      expect(byId.get(id)!.level, id).toBe(level);
    }
    const order = RECOMMENDATIONS_DB.map((r) => r.recId);
    expect(order.indexOf('REC_LIVER_FATTY_LOW')).toBeLessThan(order.indexOf('REC_HEART_THROMBOSIS_HIGH'));
    expect(order.indexOf('REC_HEART_THROMBOSIS_HIGH')).toBeLessThan(order.indexOf('REC_ORGAN_BRAIN'));
  });

  it('46 восстановленных записей: исходное ядро с дозами/схемами/числами сохранено дословно', () => {
    expect(Object.keys(RESTORED_CORES)).toHaveLength(46);
    expect(RESTORED_RX_IDS.size + RESTORED_NON_RX_IDS.size).toBe(46);
    const byId = new Map(RECOMMENDATIONS_DB.map((r) => [r.recId, r]));
    for (const [id, core] of Object.entries(RESTORED_CORES)) {
      const r = byId.get(id);
      expect(r, id).toBeDefined();
      expect(r!.text.startsWith(core), `${id}: ${r!.text}`).toBe(true);
    }
  });

  it('ключевые дозы/схемы/числа возвращены (Аспирин 100 мг/день, ХГЧ 500 МЕ 2р/нед, Анастрозол 0.25-0.5 мг, Кровопускание 450 мл, ...)', () => {
    const textOf = (id: string) => RECOMMENDATIONS_DB.find((r) => r.recId === id)!.text;
    expect(textOf('REC_LIVER_FATTY_LOW')).toContain('20–30 минут ходьбы');
    expect(textOf('REC_LIVER_FATTY_MED')).toContain('омега-3 и NAC');
    expect(textOf('REC_LIVER_FATTY_HIGH')).toContain('УДХК');
    expect(textOf('REC_LIVER_NASH_MED')).toContain('NAC, витамин E');
    expect(textOf('REC_LIVER_CHOLESTASIS_MED')).toContain('УДХК (урсосан)');
    expect(textOf('REC_LIVER_ENZYMES_LOW')).toContain('Контроль ферментов через 2 недели, добавить NAC');
    expect(textOf('REC_LIVER_ENZYMES_MED')).toContain('Снизить дозу ААС');
    expect(textOf('REC_LIVER_ENZYMES_MED')).toContain('контроль через 1 неделю');
    expect(textOf('REC_LIVER_ENZYMES_HIGH')).toContain('отменить гепатотоксичный препарат');
    expect(textOf('REC_KIDNEY_CKD_LOW')).toContain('убери НПВС');
    expect(textOf('REC_KIDNEY_PROTEINURIA_LOW')).toContain('снизь белок до 2г/кг');
    expect(textOf('REC_HEART_ATHEROSCLEROSIS_HIGH')).toContain('терапия статинами');
    expect(textOf('REC_HEART_THROMBOSIS_LOW')).toContain('Аспирин 100 мг/день, обильное питьё');
    expect(textOf('REC_HEART_THROMBOSIS_MED')).toContain('Сдача крови, контроль HCT, омега-3');
    expect(textOf('REC_HEART_THROMBOSIS_HIGH')).toContain('HCT >54% (♀ >52%) — кровопускание, антикоагулянты');
    expect(textOf('REC_NEURO_INSOMNIA_LOW')).toContain('Магний L-треонат, мелатонин 0.5 мг');
    expect(textOf('REC_NEURO_DEPRESSION_HIGH')).toContain('антидепрессанты');
    expect(textOf('REC_ENDO_HPG_LOW')).toContain('ХГЧ 500 МЕ 2р/нед (схема 3/1)');
    expect(textOf('REC_ENDO_HPG_MED')).toContain('ХГЧ (500 МЕ 2р/нед, 3/1) + Кломид');
    expect(textOf('REC_ENDO_HPG_HIGH')).toContain('Кломид + Тамоксифен');
    expect(textOf('REC_ENDO_GYNECO_MED')).toContain('Анастрозол 0.25-0.5 мг, контроль E2');
    expect(textOf('REC_ENDO_GYNECO_HIGH')).toContain('тамоксифен');
    expect(textOf('REC_HEMA_POLYCYTHEMIA_MED')).toContain('Кровопускание 450 мл, аспирин');
    expect(textOf('REC_HEMA_POLYCYTHEMIA_HIGH')).toContain(
      'HCT >54% (♀ >52%) — немедленное кровопускание, антикоагулянты',
    );
    expect(textOf('REC_HEMA_THROMBOSIS_LOW')).toContain('Аспирин 100 мг, омега-3');
    expect(textOf('REC_HEMA_THROMBOSIS_MED')).toContain('Аспирин, контроль D-димера');
    expect(textOf('REC_HEMA_THROMBOSIS_HIGH')).toContain('Антикоагулянты, снижение дозы ААС');
    expect(textOf('REC_REPO_ATROPHY_LOW')).toContain('ХГЧ 500 МЕ 2×/нед, 3 нед через 1');
    expect(textOf('REC_REPO_ATROPHY_MED')).toContain('ХГЧ 500 МЕ 2×/нед, 3 нед через 1, контроль объёма');
    expect(textOf('REC_REPO_PROSTATE_MED')).toContain('Финастерид, контроль ПСА каждые 3 месяца');
    expect(textOf('REC_REPO_PROSTATE_HIGH')).toContain('биопсия при ПСА >4');
    expect(textOf('REC_JOINT_TENDON_MED')).toContain('BPC-157');
    expect(textOf('REC_JOINT_TENDON_HIGH')).toContain('BPC-157');
    expect(textOf('REC_METABOLIC_SYNDROME_HIGH')).toContain('метформин');
    expect(textOf('REC_METABOLIC_INSULIN_HIGH')).toContain('метформин');
    expect(textOf('REC_NEUROTOX_DOPAMINE_MED')).toContain('Снизить дозу тренболона');
    expect(textOf('REC_NEUROTOX_DOPAMINE_HIGH')).toContain('отменить тренболон');
    expect(textOf('REC_NEUROTOX_GABA_MED')).toContain('фенибут (не более 2 недель)');
    expect(textOf('REC_VESSELS_ENDOTHELIUM_MED')).toContain('Омега-3 3г/день');
    expect(textOf('REC_VESSELS_ENDOTHELIUM_HIGH')).toContain('Статины, кардиолог, ЭХО-КГ');
    expect(textOf('REC_ORGAN_LIVER')).toContain('добавь NAC');
    expect(textOf('REC_ORGAN_KIDNEYS')).toContain('убери НПВС');
  });

  it('все 46 восстановленных: в text есть мед-блок (Показание/Статус/Противопоказания/Мониторинг/Доказательность/Источник/Дисклеймер)', () => {
    const byId = new Map(RECOMMENDATIONS_DB.map((r) => [r.recId, r]));
    for (const id of Object.keys(RESTORED_CORES)) {
      const r = byId.get(id)!;
      for (const label of [
        'Показание:',
        'Статус:',
        'Противопоказания:',
        'Мониторинг:',
        'Доказательность:',
        'Источник:',
        'Дисклеймер:',
      ]) {
        expect(r.text, `${id}: ${label}`).toContain(label);
      }
      expect(r.text, id).toMatch(/не назначение|самолечение/);
      expect(r.text, id).toContain(MEDICAL_DISCLAIMER_RU);
      if (r.rx) {
        expect(r.text, id).toContain('Rx — только по назначению врача');
      } else {
        expect(r.text, id).toContain('Справочно, не назначение');
      }
    }
  });

  it('Rx-статус: рецептурные препараты/процедуры помечены Rx, остальные — справочно', () => {
    const byId = new Map(RECOMMENDATIONS_DB.map((r) => [r.recId, r]));
    expect(RESTORED_RX_IDS.size).toBe(28);
    expect(RESTORED_NON_RX_IDS.size).toBe(18);
    for (const id of RESTORED_RX_IDS) {
      const r = byId.get(id)!;
      expect(r.rx, id).toBe(true);
      expect(r.text, id).toContain('Rx — только по назначению врача');
    }
    for (const id of RESTORED_NON_RX_IDS) {
      const r = byId.get(id)!;
      expect(r.rx, id).toBe(false);
      expect(r.text, id).toContain('Справочно, не назначение');
      expect(r.text, id).not.toContain('Rx — только по назначению врача');
    }
  });

  it('структурированные поля восстановленных записей совпадают с мед-блоком text; без выдуманных фактов', () => {
    const byId = new Map(RECOMMENDATIONS_DB.map((r) => [r.recId, r]));
    for (const [id, core] of Object.entries(RESTORED_CORES)) {
      const r = byId.get(id)!;
      expect(r.indication, id).toContain(`«${r.title}»`);
      expect(r.indication, id).toContain(r.riskId);
      expect(r.rx, id).toBeTypeOf('boolean');
      expect(r.rx, id).toBe(RESTORED_RX_EXPLICIT.has(id) || isRxProtocolText(core));
      expect(r.contraindications, id).toBe(MEDICAL_INDIVIDUAL);
      expect(r.monitoring, id).toBe(MEDICAL_INDIVIDUAL);
      expect(r.evidence, id).toBe(MEDICAL_NO_DATA);
      expect(r.source, id).toBe(MEDICAL_SOURCE_NONE);
      expect(r.disclaimer, id).toBe(MEDICAL_DISCLAIMER_RU);
      expect(r.text, id).toContain(`Показание: ${r.indication}`);
      expect(r.text, id).toContain(`Статус: ${medicalStatusLabel(r.rx)}`);
      expect(r.text, id).toContain(`Противопоказания: ${r.contraindications}`);
      expect(r.text, id).toContain(`Мониторинг: ${r.monitoring}`);
      expect(r.text, id).toContain(`Доказательность: ${r.evidence}`);
      expect(r.text, id).toContain(`Источник: ${r.source}`);
      expect(r.text, id).toContain(`Дисклеймер: ${r.disclaimer}`);
      expect(r.text, id).toBe(
        appendMedicalFrame(core, {
          indication: r.indication,
          rx: r.rx,
          contraindications: r.contraindications,
          monitoring: r.monitoring,
          evidence: r.evidence,
          source: r.source,
          disclaimer: r.disclaimer,
        }),
      );
    }
  });

  it('остальные 40 записей: text не раздут мед-суффиксом (блок даёт UI), мед-поля опциональны', () => {
    const restored = new Set(Object.keys(RESTORED_CORES));
    const rest = RECOMMENDATIONS_DB.filter((r) => !restored.has(r.recId));
    expect(rest).toHaveLength(40);
    for (const r of rest) {
      expect(r.text, r.recId).not.toContain('Показание:');
      expect(r.text.length, r.recId).toBeLessThan(250);
    }
  });

  it('RiskOverview: под rec.text рендерится data-rec-medical через formatMedicalFrame с дефолтами', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/ui/screens/RiskScreen_parts/RiskOverview.tsx'), 'utf8');
    expect(src).toContain('data-rec-medical');
    expect(src).toContain('formatMedicalFrame(');
    expect(src).toContain('isRxProtocolText(rec.text)');
    expect(src).toContain('MEDICAL_INDIVIDUAL');
    expect(src).toContain('MEDICAL_NO_DATA');
    expect(src).toContain('MEDICAL_SOURCE_NONE');
    expect(src).toContain('MEDICAL_DISCLAIMER_RU');
  });
});
