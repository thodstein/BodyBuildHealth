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

// isRxProtocolText не ловит «НПВС»/«статинами» из-за \b с кириллицей — явный Rx в записях.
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
