/**
 * pharma-layer-ped12.test.ts — PED-12 (2026-12-22): ревизия фарм-слоя по §4.7
 * docs/TA-PLANNER-PED-LAYER-2026-12-21.md.
 *
 * Проверяет, что неподтверждённые утверждения и «доказательные» интервалы/дозы
 * убраны из PHARMA_DB/поддерживающих баз, ПКТ-препараты не маркированы уровнем A,
 * алиас turinabol находится, а проверяемые источники — из верифицированного списка §8.
 */
import { describe, expect, it } from 'vitest';
import { PHARMA_DB, getPharmaDetail } from '../../core/pharma-database';
import { resolvePedAlias } from '../ped-alias-map';
import { SUPPORT_DOSING } from '../support-dosing';
import { AAS_PROTOCOLS } from '../aas-support-protocols';
import { EVIDENCE_DOSAGES } from '../evidence-dosage-db';
import { PED_CLASS_MATRIX } from '../ped-class-matrix';
import { checkDrugInteractions, getClassInstructions } from '../../engines/pharma-interactions.engine';
import { DRUG_INTERACTIONS } from '../drug-interactions';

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
