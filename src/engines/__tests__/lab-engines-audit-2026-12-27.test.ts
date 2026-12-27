/**
 * lab-engines-audit-2026-12-27.test.ts — регрессии по дефектам лабораторных движков:
 *  - lab-pharma: единицы бланка vs норма каталога, фазы course/bridge/post_pct/fertility;
 *  - lab-diary: регистр кода нормы (HbA1c) и пересчёт единиц (GLU 90 мг/дл);
 *  - labs-overdue: канонизация ключей панели (HCT, Hemoglobin, Total T, …) и «<5»/«5,2»;
 *  - lab-analysis: лютеиновый прогестерон 10 нмоль/л = 3.14 нг/мл < 5 → низкий;
 *  - labs-schedule: триггеры oral_17aa/testosterone для anadrol/superdrol/sustanon/test_susp и алиасов.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import type { CourseEntry, LabPoint } from '../../core/types';
import { REQUIRED_LABS_PER_PHASE } from '../../core/constants';
import { analyzeLabDrugCorrelation } from '../lab-pharma-correlation.engine';
import { getLabDiary, importLabsToDiary, syncLabsToDiary } from '../lab-diary.engine';
import { computeOverdueSystems } from '../labs-overdue';
import { interpretLabs } from '../lab-analysis.engine';
import { getActiveDrugTriggers, getDrugSpecificLabs } from '../labs-schedule.engine';
import { getPharmaLabMarkers } from '../../data/pharma-lab-marker-map';

const lab = (code: string, value: number, unit = ''): LabPoint =>
  ({ id: `${code}-${value}`, code, name: code, value, unit, date: '2026-12-20', phase: 'mid' }) as LabPoint;

const course = (substanceId: string, startWeek = 1, endWeek = 12): CourseEntry =>
  ({
    id: substanceId,
    substanceId,
    doseValue: 500,
    doseUnit: 'mg/wk',
    frequency: '2x/wk',
    startWeek,
    endWeek,
  }) as CourseEntry;

describe('lab-pharma: единицы бланка приводятся к единице нормы каталога', () => {
  const c = [course('test_enan')];

  it('TT 30 нмоль/л (865 нг/дл) — норма, а не ложное «низко»', () => {
    expect(analyzeLabDrugCorrelation([lab('TT', 30, 'nmol/L')], c, 'on_cycle', 'male')).toEqual([]);
    const low = analyzeLabDrugCorrelation([lab('TT', 0.5, 'nmol/L')], c, 'on_cycle', 'male').find(
      (a) => a.marker === 'TT',
    );
    expect(low?.actualStatus).toBe('low');
    expect(low?.value).toBeCloseTo(14.42, 1);
    expect(low?.unit).toBe('ng/dL');
  });

  it('HGB 15 г/дл (150 г/л) — норма, а не ложное «низко»', () => {
    expect(
      analyzeLabDrugCorrelation([lab('HGB', 15, 'g/dL')], c, 'on_cycle', 'male').some((a) => a.marker === 'HGB'),
    ).toBe(false);
  });

  it('непересчитываемая единица (TT в U/L) пропускается без ложного алерта', () => {
    expect(analyzeLabDrugCorrelation([lab('TT', 200, 'U/L')], c, 'on_cycle', 'male')).toEqual([]);
  });

  it('граница «>1000» TT — доказанно высокий; «>5» сторону не доказывает и пропускается', () => {
    const highLab = { ...lab('TT', 1000, 'ng/dL'), bound: '>' as const };
    expect(
      analyzeLabDrugCorrelation([highLab], c, 'on_cycle', 'male').find((a) => a.marker === 'TT')?.actualStatus,
    ).toBe('high');
    const lowBoundLab = { ...lab('TT', 5, 'ng/dL'), bound: '>' as const };
    expect(analyzeLabDrugCorrelation([lowBoundLab], c, 'on_cycle', 'male').some((a) => a.marker === 'TT')).toBe(false);
  });
});

describe('lab-pharma: canonical phase handling', () => {
  it('course — тот же on_cycle: HCT 50 на курсе выше суженного ULN 49.4', () => {
    const c = [course('test_enan')];
    const on = analyzeLabDrugCorrelation([lab('HCT', 50, '%')], c, 'on_cycle', 'male').find((a) => a.marker === 'HCT');
    const coursePhase = analyzeLabDrugCorrelation([lab('HCT', 50, '%')], c, 'course', 'male').find(
      (a) => a.marker === 'HCT',
    );
    expect(on?.actualStatus).toBe('high');
    expect(coursePhase?.actualStatus).toBe('high');
    expect(coursePhase?.expectedRange[1]).toBeCloseTo(on!.expectedRange[1], 5);
    expect(coursePhase?.drugCause).toContain('test_enan');
  });

  it('finished drugs (endWeek < 0) не считаются активными в bridge/post_pct/fertility', () => {
    const finished = [course('test_enan', 1, -2)];
    for (const phase of ['bridge', 'post_pct', 'fertility']) {
      const alert = analyzeLabDrugCorrelation([lab('HCT', 60, '%')], finished, phase, 'male').find(
        (a) => a.marker === 'HCT',
      );
      expect(alert?.drugCause ?? []).not.toContain('test_enan');
      expect(alert?.severity).toBe('low');
    }
  });

  it('алиас препарата (winny → stan) даёт причинность маркера', () => {
    const alert = analyzeLabDrugCorrelation([lab('ALT', 120, 'U/L')], [course('winny')], 'course').find(
      (a) => a.marker === 'ALT',
    );
    expect(alert?.actualStatus).toBe('high');
    expect(alert?.drugCause).toContain('winny');
  });
});

describe('lab-pharma/labs-schedule: канонические id PHARMA_DB (sustanon/test_susp/tamoxifen/clomiphene/anastrozole)', () => {
  it('sustanon + HCT 50 on_cycle → HCT alert с причиной sustanon, без «неизвестный препарат»', () => {
    for (const id of ['sustanon', 'sustanon_250', 'test_susp', 'test_suspension']) {
      const alert = analyzeLabDrugCorrelation([lab('HCT', 50, '%')], [course(id)], 'on_cycle', 'male').find(
        (a) => a.marker === 'HCT',
      );
      expect(alert, id).toBeTruthy();
      expect(alert?.actualStatus, id).toBe('high');
      expect(alert?.drugCause, id).toContain(id);
      expect(alert?.drugCause, id).not.toContain('неизвестный препарат');
      expect(alert?.severity, id).not.toBe('low');
    }
  });

  it('tamoxifen/clomiphene/anastrozole дают те же маркеры и причинность, что легаси-ключи', () => {
    expect(getPharmaLabMarkers('sustanon')).toEqual(getPharmaLabMarkers('test_mix'));
    expect(getPharmaLabMarkers('test_susp')).toEqual(getPharmaLabMarkers('test_suspension'));
    expect(getPharmaLabMarkers('tamoxifen')).toEqual(getPharmaLabMarkers('tamox'));
    expect(getPharmaLabMarkers('clomiphene')).toEqual(getPharmaLabMarkers('clomi'));
    expect(getPharmaLabMarkers('anastrozole')).toEqual(getPharmaLabMarkers('anastro'));

    const tamoxAlert = analyzeLabDrugCorrelation([lab('HDL', 0.5, 'mmol/L')], [course('tamoxifen')], 'on_cycle', 'male').find(
      (a) => a.marker === 'HDL',
    );
    expect(tamoxAlert?.actualStatus).toBe('low');
    expect(tamoxAlert?.drugCause).toContain('tamoxifen');

    const clomiAlert = analyzeLabDrugCorrelation([lab('LH', 0.2, 'mIU/mL')], [course('clomiphene')], 'on_cycle', 'male').find(
      (a) => a.marker === 'LH',
    );
    expect(clomiAlert?.actualStatus).toBe('low');
    expect(clomiAlert?.drugCause).toContain('clomiphene');

    const anastroAlert = analyzeLabDrugCorrelation([lab('E2', 80, 'pg/mL')], [course('anastrozole')], 'on_cycle', 'male').find(
      (a) => a.marker === 'E2',
    );
    expect(anastroAlert?.actualStatus).toBe('high');
    expect(anastroAlert?.drugCause).toContain('anastrozole');
  });
});

describe('lab-diary: нормы без учёта регистра и пересчёт единиц', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {}
    try {
      localStorage.removeItem('he_lab_diary');
    } catch {}
  });

  it('HbA1c 8 % получает норму HBA1C и считается отклонением', () => {
    importLabsToDiary([{ id: '1', code: 'HbA1c', name: 'HbA1c', value: 8, unit: '%', date: '2026-12-01' }], {
      HBA1C: { lln: 4.0, uln: 5.7 },
    });
    const day = getLabDiary()[0];
    expect(day.markers[0].lln).toBe(4.0);
    expect(day.markers[0].uln).toBe(5.7);
    expect(day.markers[0].inRange).toBe(false);
    expect(day.abnormalCount).toBe(1);
  });

  it('syncLabsToDiary: HbA1c 8 % (код в смешанном регистре) — отклонение', () => {
    syncLabsToDiary([{ id: '1', code: 'HbA1c', name: 'HbA1c', value: 8, unit: '%', date: '2026-12-01' }], 'male', {
      complete: true,
    });
    const day = getLabDiary()[0];
    expect(day.markers[0].inRange).toBe(false);
    expect(day.abnormalCount).toBe(1);
  });

  it('GLU 90 мг/дл — норма, значение приведено к ммоль/л', () => {
    syncLabsToDiary([{ id: '2', code: 'GLU', name: 'Глюкоза', value: 90, unit: 'mg/dL', date: '2026-11-02' }], 'male', {
      complete: true,
    });
    const marker = getLabDiary()[0].markers[0];
    expect(marker.unit).toBe('mmol/L');
    expect(marker.value).toBeCloseTo(4.995, 2);
    expect(marker.lln).toBe(3.9);
    expect(marker.uln).toBe(5.6);
    expect(marker.inRange).toBe(true);
    expect(getLabDiary()[0].abnormalCount).toBe(0);
  });

  it('несовместимая единица не даёт ложного «в норме»/«отклонения»', () => {
    importLabsToDiary([{ id: '3', code: 'GLU', name: 'Глюкоза', value: 90, unit: 'U/L', date: '2026-11-03' }], {
      GLU: { lln: 3.9, uln: 5.6 },
    });
    const marker = getLabDiary()[0].markers[0];
    expect(marker.inRange).toBeUndefined();
    expect(marker.lln).toBeUndefined();
    expect(marker.uln).toBeUndefined();
  });
});

describe('labs-overdue: канонизация ключей панели и мягкое чтение чисел', () => {
  it('полностью заполненный baseline-бланк (HCT, Hemoglobin, Total T, ALT …, «<5», «5,2») — просроченных нет', () => {
    const aliases: Record<string, string> = {
      HCT: 'HCT',
      HGB: 'Hemoglobin',
      TT: 'Total T',
      E2: 'E2',
      PRL: 'Prolactin',
      GLU: 'Glucose',
      INS: 'Insulin',
      TG: 'Triglycerides',
      FT3: 'T3 free',
      FT4: 'T4 free',
      BIL: 'Bilirubin',
      UA: 'Uric acid',
      NA: 'Sodium',
      K: 'Potassium',
      VITD: 'Vitamin D (25-OH)',
      PSA: 'PSA total',
      APO_B: 'ApoB',
      LP_A: 'Lp(a)',
      HOMOCYSTEINE: 'Homocysteine',
      HbA1c: 'HbA1c',
    };
    const panel: Record<string, string> = {};
    for (const code of REQUIRED_LABS_PER_PHASE.baseline) {
      panel[aliases[code] ?? code] = '10';
    }
    panel.ALT = '<5';
    panel.Glucose = '5,2';
    panel.HbA1c = '5.2';
    panel.HCT = '45';
    panel.Hemoglobin = '150';
    panel['Total T'] = '500';

    const overdue = computeOverdueSystems({
      fullPanel: { panelBiochem: panel, panelUrinalysis: panel },
      phase: 'baseline',
      maxSystems: 99,
    });
    expect(overdue.flatMap((s) => s.markers)).toEqual([]);
  });
});

describe('lab-analysis: лютеиновый прогестерон в нмоль/л', () => {
  const luteal = { phase: 'luteal' as const, cycleDay: 21, cycleLength: 28, label: 'Лютеиновая' };

  it('PROGESTERONE 10 нмоль/л = 3.14 нг/мл < 5 → низкий (ановуляция)', () => {
    const res = interpretLabs([lab('PROGESTERONE', 10, 'nmol/L')], 'female', luteal as any);
    const prog = res.interpretations.find((i) => i.code === 'PROGESTERONE');
    expect(prog?.status).toBe('low');
    expect(prog?.mechanism).toBe('ANOVULATION');
    expect(prog?.value).toBeCloseTo(3.14, 2);
  });

  it('PROGESTERONE 20 нмоль/л = 6.29 нг/мл — в лютеиновом коридоре (5–20)', () => {
    const res = interpretLabs([lab('PROGESTERONE', 20, 'nmol/L')], 'female', luteal as any);
    expect(res.interpretations.find((i) => i.code === 'PROGESTERONE')).toBeUndefined();
  });
});

describe('labs-schedule: триггеры oral_17aa/testosterone и алиасы id', () => {
  const entries = (id: string) => [{ substanceId: id } as unknown as CourseEntry];

  it('anadrol и superdrol → oral_17aa: ALB/TP/BIL/DBIL/ALP + УЗИ ОБП', () => {
    for (const id of ['anadrol', 'superdrol', 'oxymetholone', 'oximetholone', 'dbol', 'winny']) {
      const triggers = getActiveDrugTriggers(entries(id));
      const oral = triggers.find((t) => t.substanceClass === 'oral_17aa');
      expect(oral, id).toBeTruthy();
      for (const l of ['ALB', 'TP', 'BIL', 'DBIL', 'ALP']) expect(oral!.extraLabs).toContain(l);
      expect(oral!.extraDiagnostics).toContain('usg_obp');
    }
  });

  it('sustanon и test_susp → testosterone-триггеры (включая алиас sustanon_250)', () => {
    for (const id of ['sustanon', 'test_susp', 'sustanon_250', 'sustanon250', 'test_suspension']) {
      const triggers = getActiveDrugTriggers(entries(id));
      const testTriggers = triggers.filter((t) => t.substanceClass === 'testosterone');
      expect(testTriggers.length, id).toBe(3);
      expect(testTriggers.map((t) => t.triggerPD).sort()).toEqual(['aromatization', 'hct_impact', 'lipid_impact']);
    }
  });

  it('tamoxifen/clomiphene → pct_serm; anastrozole/letrozole → pct_aromatase (печень/ось + DEXA)', () => {
    for (const id of ['tamoxifen', 'clomiphene', 'tamox', 'clomi']) {
      const serm = getActiveDrugTriggers(entries(id)).find((t) => t.substanceClass === 'pct_serm');
      expect(serm, id).toBeTruthy();
      for (const l of ['ALT', 'AST', 'GGT', 'LH', 'FSH', 'TT', 'E2']) expect(serm!.extraLabs, id).toContain(l);
      const labs = getDrugSpecificLabs(entries(id));
      expect(labs.labs, id).toEqual(expect.arrayContaining(['ALT', 'LH', 'FSH']));
    }
    for (const id of ['anastrozole', 'anastro', 'letrozole']) {
      const ai = getActiveDrugTriggers(entries(id)).find((t) => t.substanceClass === 'pct_aromatase');
      expect(ai, id).toBeTruthy();
      expect(ai!.extraDiagnostics, id).toContain('dexa');
      for (const l of ['E2', 'TT', 'SHBG', 'B12', 'FOL', 'CA', 'ALP']) expect(ai!.extraLabs, id).toContain(l);
      const labs = getDrugSpecificLabs(entries(id));
      expect(labs.diagnostics, id).toContain('dexa');
      expect(labs.labs, id).toContain('ALP');
    }
  });
});
