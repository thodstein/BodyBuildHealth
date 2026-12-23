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

describe('PED-12: пороги/интервалы не выдаются за доказательные', () => {
  it('ped-class-matrix: freq без «каждые N нед», без PRL >25 / HCT >54%', () => {
    for (const e of PED_CLASS_MATRIX) {
      expect(e.freq, e.id).not.toMatch(/каждые\s*\d+/i);
      expect((e.conditional || []).join(' '), e.id).not.toMatch(/PRL\s*>\s*25/i);
      expect((e.conditional || []).join(' '), e.id).not.toMatch(/HCT\s*>\s*54/i);
    }
  });

  it('pharma-interactions: 19-nor алерт критичен, рекомендация без доз/интервалов/порогов', () => {
    const alerts = checkDrugInteractions([
      {
        id: 't',
        substanceId: 'test_enan',
        doseValue: 750,
        doseUnit: 'mg/wk',
        frequency: '2x/week',
        startWeek: 0,
        endWeek: 12,
      },
      {
        id: 'tr',
        substanceId: 'tren_ace',
        doseValue: 350,
        doseUnit: 'mg/wk',
        frequency: '2x/week',
        startWeek: 0,
        endWeek: 8,
      },
      {
        id: 'n',
        substanceId: 'nandrolone',
        doseValue: 400,
        doseUnit: 'mg/wk',
        frequency: '2x/week',
        startWeek: 0,
        endWeek: 8,
      },
    ]);
    const alert = alerts.find(
      (a) => a.type === 'critical' && a.drugs.includes('trenbolone') && a.drugs.includes('nandrolone'),
    );
    expect(alert).toBeTruthy();
    expect(alert!.recommendation).not.toMatch(/\d+\s*мг|каждые\s*\d+\s*нед|>\s*\d+\s*нг/);
  });

  it('pharma-interactions: boldenone+trenbolone алерт критичен и без HCT>54%/кровопускания/интервала', () => {
    const alerts = checkDrugInteractions([
      {
        id: 'b',
        substanceId: 'bold_undec',
        doseValue: 500,
        doseUnit: 'mg/wk',
        frequency: '2x/week',
        startWeek: 0,
        endWeek: 12,
      },
      {
        id: 'tr',
        substanceId: 'tren_ace',
        doseValue: 350,
        doseUnit: 'mg/wk',
        frequency: '2x/week',
        startWeek: 0,
        endWeek: 8,
      },
    ]);
    const alert = alerts.find(
      (a) => a.type === 'critical' && a.drugs.includes('boldenone') && a.drugs.includes('trenbolone'),
    );
    expect(alert).toBeTruthy();
    expect(`${alert!.mechanism} ${alert!.recommendation}`).not.toMatch(/HCT\s*>\s*54|300-500|каждые\s*\d+\s*нед/i);
  });

  it('pharma-interactions: инструкции класса нандролона/тренболона без «суставов/коллагена» и PRL-интервалов', () => {
    const course = [
      {
        id: 'n',
        substanceId: 'deca',
        doseValue: 200,
        doseUnit: 'mg/wk',
        frequency: '1x/week',
        startWeek: 0,
        endWeek: 10,
      },
      {
        id: 't',
        substanceId: 'tren_acet',
        doseValue: 200,
        doseUnit: 'mg/wk',
        frequency: '2x/week',
        startWeek: 0,
        endWeek: 8,
      },
    ] as any;
    const text = JSON.stringify(getClassInstructions(course));
    expect(text).not.toMatch(/Благоприятен для суставов|синтез коллагена|каждые 2 нед|обязателен контроль пролактина/i);
  });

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

// PED-12 follow-up: фарм-слой — образовательный, а не протокол назначения.
// Запрещаем конкретные дозы (число + единица), расписания/интервалы и пороги с оператором сравнения.
const NUMERIC_ADVICE_RE = new RegExp(
  [
    '\\d+(?:[.,]\\d+)?(?:\\s*[-–—]\\s*\\d+(?:[.,]\\d+)?)?\\s*(?:мг|мкг|г|мл|л|МЕ|Ед|IU|уд/мин)(?![А-Яа-яЁё])',
    '(?:каждые|каждую|раз в)\\s+\\d+',
    '[<>≥≤]\\s*\\d+',
    '\\d+(?:[.,]\\d+)?(?:\\s*[-–—]\\s*\\d+(?:[.,]\\d+)?)?\\s*(?:нед[а-яё]*|дн[а-яё]*|сут[а-яё]*|час[а-яё]*|ч(?![А-Яа-яЁё])|мес[а-яё]*)',
    '\\d+(?:\\s*[-–—]\\s*\\d+)?\\s*(?:р|×|x)\\s*/\\s*(?:нед[а-яё]*|сут[а-яё]*|день|дн[а-яё]*)',
  ].join('|'),
  'i',
);

// Для проверки исходника assistant.engine пороги ловим только с единицей измерения,
// чтобы не реагировать на числовые сравнения в условиях кода (risk > 60 и т.п.).
const ASSISTANT_SOURCE_RE = new RegExp(
  [
    '\\d+(?:[.,]\\d+)?(?:\\s*[-–—]\\s*\\d+(?:[.,]\\d+)?)?\\s*(?:мг|мкг|г|мл|л|МЕ|Ед|IU|уд/мин)(?![А-Яа-яЁё])',
    '(?:каждые|каждую|раз в)\\s+\\d+',
    '[<>≥≤]\\s*\\d+(?:[.,]\\d+)?\\s*(?:%|пг|нг|мкг|мг|Ед|МЕ|IU|мл|л|ммоль|мкмоль|уд)',
    '\\d+(?:[.,]\\d+)?(?:\\s*[-–—]\\s*\\d+(?:[.,]\\d+)?)?\\s*(?:нед[а-яё]*|дн[а-яё]*|сут[а-яё]*|час[а-яё]*|ч(?![А-Яа-яЁё])|мес[а-яё]*)',
    '(?:кломифен|кломифена|HCG|ХГЧ|каберголин|анастрозол|анастазол|тамоксифен|TUDCA|NAC|телмисартан|небиволол)[^.;\\n]{0,40}\\d',
  ].join('|'),
  'i',
);

describe('PED-12 follow-up: фарм-советы без конкретных доз/интервалов/порогов', () => {
  const entry = (id: string, substanceId: string, doseValue = 250) => ({
    id,
    substanceId,
    doseValue,
    doseUnit: 'mg/wk',
    frequency: '2x/week',
    startWeek: 0,
    endWeek: 12,
  });

  it('checkDrugInteractions: мульти-курсы (тест/трен/дека/болд/оралы/SARM/инсулин/GH/клен) без числовых доз/интервалов/порогов', () => {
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
    for (const [name, course] of Object.entries(courses)) {
      const alerts = checkDrugInteractions(course as any);
      expect(alerts.length, name).toBeGreaterThan(0);
      for (const a of alerts) {
        expect(`${a.mechanism} ${a.recommendation}`, `${name}:${a.type}:${a.drugs.join('+')}`).not.toMatch(
          NUMERIC_ADVICE_RE,
        );
      }
    }
  });

  it('getClassInstructions: инструкции и предупреждения всех классов без доз/интервалов/порогов (monitoring не меняем)', () => {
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
      const advice = [...cls.instructions, ...cls.warnings].join(' ');
      expect(advice, cls.classId).not.toMatch(NUMERIC_ADVICE_RE);
    }
  });

  it('getCourseRecommendations: заголовки и items без доз/интервалов/порогов', () => {
    const course = [
      entry('t', 'test_enan', 600),
      entry('tr', 'tren_acet', 300),
      entry('n', 'deca', 300),
      entry('b', 'bold_undec', 400),
      entry('o', 'methand', 30),
    ];
    const recs = getCourseRecommendations(course as any);
    expect(recs.length).toBeGreaterThanOrEqual(4);
    for (const r of recs) {
      expect(`${r.title} ${r.items.join(' ')}`, r.title).not.toMatch(NUMERIC_ADVICE_RE);
    }
  });

  it('assistant.engine: исходник и экспортируемые ответы без доз/интервалов/порогов', async () => {
    const src = readFileSync(resolve(process.cwd(), 'src/engines/assistant.engine.ts'), 'utf8');
    expect(src).not.toMatch(ASSISTANT_SOURCE_RE);
    const queries = [
      'пролактин тренболон',
      'гематокрит 54',
      'печень после оралов',
      'телмисартан профилактика',
      'восстановить тестостерон после курса',
      'ЭХО-КГ на курсе',
      'RIR тренировки',
      'TDEE BMR',
      'HOMA-IR',
      'ферритин железо',
      'холестерин ЛПНП',
      'ГСПГ',
      'eGFR почки',
      'ПКТ длинные эфиры',
      'эстрогенные побочные эффекты',
      'контроль пролактина',
      'поддержка сердца',
      'EC50 препарата',
    ];
    for (const q of queries) {
      const answers = queryAssistant(q).join('\n');
      expect(answers, q).not.toMatch(NUMERIC_ADVICE_RE);
    }
    const ctxRes = await getSmartAssistantResponse('поддержка сердца', {
      risks: { overall: 80, systems: { cardio: 70 } },
      readiness: { recovery: 30, fatigue: 80, nutrition: 40 },
      courseSubstances: ['methand', 'tren_acet'],
      labAlerts: [{ marker: 'HCT', status: 'high' }],
    });
    expect(ctxRes.text).not.toMatch(NUMERIC_ADVICE_RE);
    expect(ctxRes.text).toMatch(/обсудите с врачом/i);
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

  it('ped-class-matrix: conditional/assayWarnings/freq без доз/порогов/«каждые» (маркеры/mechs/labs не трогаем)', () => {
    for (const e of PED_CLASS_MATRIX) {
      expect(e.freq, `${e.id}:freq`).not.toMatch(/каждые|\d/i);
      for (const s of [...e.conditional, ...e.assayWarnings]) {
        expect(s, `${e.id}`).not.toMatch(NUMERIC_ADVICE_RE);
        expect(s, `${e.id}`).not.toMatch(/каждые|ежедневно/i);
      }
    }
  });
});

// PED-12 follow-up: RECOMMENDATIONS_DB — только безопасные/врач-направленные советы,
// без доз/интервалов/порогов и назначений конкретных препаратов/протоколов.
const RECOMMENDATIONS_NUMERIC_RE = new RegExp(
  [
    '\\d+(?:[.,]\\d+)?(?:\\s*[-–—]\\s*\\d+(?:[.,]\\d+)?)?\\s*(?:мг|мкг|г|мл|л|МЕ|Ед|IU|мин|сек|%|табл\\.?)(?![А-Яа-яЁё])',
    '(?:каждые|каждую|раз в)\\s+\\d+',
    '\\d+\\s*раз(?:а)?\\s+в',
    '[<>≥≤]\\s*\\d+',
    '\\d+(?:[.,]\\d+)?(?:\\s*[-–—]\\s*\\d+(?:[.,]\\d+)?)?\\s*(?:нед[а-яё]*|дн[а-яё]*|сут[а-яё]*|час[а-яё]*|ч(?![А-Яа-яЁё])|мес[а-яё]*)',
    '\\d+(?:\\s*[-–—]\\s*\\d+)?\\s*(?:р|×|x)\\s*/\\s*(?:нед[а-яё]*|сут[а-яё]*|день|дн[а-яё]*)',
    '\\d+\\s*/\\s*\\d+',
    'не более\\s+\\d+',
    'ежедневно',
  ].join('|'),
  'i',
);

const RECOMMENDATIONS_PRESCRIPTION_RE = new RegExp(
  [
    'ХГЧ|\\bhCG\\b',
    'анастрозол',
    'кломид|кломифен',
    'каберголин',
    'финастерид',
    'аспирин',
    '\\bNAC\\b',
    'фенибут',
    'мелатонин',
    'L-треонат',
    'гепатопротектор',
    'антикоагулянт',
    'УДХК|урсосан',
    'тамоксифен',
    'статин',
    'метформин',
    'антидепрессант',
    'BPC-157',
    'цитрат калия',
    'НПВС',
    '(?:^|[^А-Яа-яЁё])АИ(?:$|[^А-Яа-яЁё])',
    'сдача крови',
    '(?:длительная|экстренная)\\s+пкт',
    'омега-3\\s*\\d',
    'кровопускание[^.;]{0,20}\\d',
    '(?:снизить|снизь|снижение)\\s+доз',
    'отменить\\s+(?:тренболон|препарат|курс)',
  ].join('|'),
  'i',
);

describe('PED-12 follow-up: RECOMMENDATIONS_DB без доз/интервалов/порогов и назначений препаратов', () => {
  it('все 86 записей: title+text без доз/единиц/интервалов/порогов/ежедневно', () => {
    expect(RECOMMENDATIONS_DB).toHaveLength(86);
    for (const r of RECOMMENDATIONS_DB) {
      expect(`${r.title} ${r.text}`, r.recId).not.toMatch(RECOMMENDATIONS_NUMERIC_RE);
    }
  });

  it('все записи: title+text без конкретных препаратов и протоколов (ХГЧ/анастрозол/кломид/аспирин/NAC/... )', () => {
    for (const r of RECOMMENDATIONS_DB) {
      expect(`${r.title} ${r.text}`, r.recId).not.toMatch(RECOMMENDATIONS_PRESCRIPTION_RE);
    }
  });
});
