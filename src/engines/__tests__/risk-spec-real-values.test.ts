import { describe, expect, it } from 'vitest';
import {
  calculateTzSpecRisk,
  calculateTzSpecRiskTimeline,
  getMiFromLab,
  riskLabCoverage,
} from '../risk-engine-tz-spec';

function baseInput(overrides: Partial<Parameters<typeof calculateTzSpecRisk>[0]> = {}) {
  return {
    drugClass: 'aas' as const,
    drugName: 'test_enan',
    dose: 500,
    duration: 12,
    form: 'inject' as const,
    combinations: 1,
    labCoverage: riskLabCoverage({}),
    labValues: {},
    supportSubstances: [],
    drugs: [{ drugClass: 'aas' as const, drugName: 'test_enan', dose: 500, form: 'inject' as const }],
    ...overrides,
  };
}

describe('механизм-модель: реальные m_i и E механизмов (а не обратная развёртка)', () => {
  it('m_i в результате = фактический getMiFromLab, E = D×T×F×C (а не только T)', () => {
    const risk = calculateTzSpecRisk(baseInput());
    const cardio = risk.organs.find((o) => o.id === 'cardio')!;
    const cv1 = cardio.mechanisms.find((m) => m.id === 'cv1')!;
    // test_enan 500 мг/нед: doseFactor=1.25, duration 12 нед → T=1.4; combos=1 → C=1; inject → F=1
    expect(cv1.m_i).toBe(getMiFromLab('cv1', {}, 1.25, 4, 500));
    expect(cv1.m_i).toBe(1); // раньше «обратная развёртка» показывала 2 при фактическом m_i=1
    expect(cv1.E_i).toBeCloseTo(1.75, 2);
    expect(cv1.E_i).toBeGreaterThan(1.4); // раньше E_i было равно T=1.4
  });

  it('rep5 без D: E = T×F×C (без дозового множителя)', () => {
    const risk = calculateTzSpecRisk(baseInput());
    const rep = risk.organs.find((o) => o.id === 'reproductive')!;
    const rep5 = rep.mechanisms.find((m) => m.id === 'rep5')!;
    expect(rep5.E_i).toBeCloseTo(1.4, 2);
    expect(rep5.m_i).toBe(getMiFromLab('rep5', {}, 1.25, 2, 500));
  });

  it('на двух препаратах m_i механизма — реальное m_i лидера, а не сумма/отношение', () => {
    const input = baseInput({
      combinations: 2,
      drugs: [
        { drugClass: 'aas' as const, drugName: 'test_enan', dose: 500, form: 'inject' as const },
        { drugClass: 'aas' as const, drugName: 'tren_enan', dose: 300, form: 'inject' as const },
      ],
    });
    const risk = calculateTzSpecRisk(input);
    for (const organ of risk.organs) {
      for (const m of organ.mechanisms) {
        expect(m.m_i).toBeGreaterThanOrEqual(0);
        expect(m.m_i).toBeLessThanOrEqual(3);
        expect(Number.isInteger(m.m_i)).toBe(true);
        if (m.raw > 0) expect(m.E_i).toBeGreaterThan(0);
      }
    }
    const cv1 = risk.organs.find((o) => o.id === 'cardio')!.mechanisms.find((m) => m.id === 'cv1')!;
    expect([1, 2, 3]).toContain(cv1.m_i);
    // Лидер по вкладу — тренаболон 300 мг/нед: D=1.25×doseModifier(1.5), T=1.4, C=1.2 → E=3.15.
    expect(cv1.E_i).toBeCloseTo(3.15, 2);
    expect(cv1.m_i).toBe(Math.max(getMiFromLab('cv1', {}, 1.25, 4, 500), getMiFromLab('cv1', {}, 1.25 * 1.5, 4, 300)));
  });

  it('главный расчёт учитывает startWeek/endWeek препарата (T как в таймлайне)', () => {
    const staggered = calculateTzSpecRisk(
      baseInput({
        duration: 12,
        drugs: [
          {
            drugClass: 'aas',
            drugName: 'test_enan',
            dose: 500,
            form: 'inject',
            startWeek: 1,
            endWeek: 4,
          },
        ],
      }),
    );
    const explicit = calculateTzSpecRisk(
      baseInput({
        duration: 12,
        drugs: [
          {
            drugClass: 'aas',
            drugName: 'test_enan',
            dose: 500,
            form: 'inject',
            effDuration: 4,
          },
        ],
      }),
    );
    const wholeCourse = calculateTzSpecRisk(baseInput({ duration: 12 }));
    expect(staggered.overallAfter).toBe(explicit.overallAfter);
    expect(staggered.overallAfter).toBeLessThan(wholeCourse.overallAfter);
  });
});

describe('таймлайн: PK-непрерывность, полный хвост и floors вне активных недель', () => {
  it('хвост энантата по канону DRUG_DB — 3×1 нед (168 ч), последняя неделя 15', () => {
    const series = calculateTzSpecRiskTimeline(
      baseInput({
        duration: 12,
        drugs: [
          {
            drugClass: 'aas',
            drugName: 'test_enan',
            dose: 500,
            form: 'inject',
            startWeek: 0,
            endWeek: 12,
          },
        ],
      }),
    );
    expect(series[series.length - 1].week).toBe(15);
  });

  it('после отмены риск/концентрация не скачут вверх (короткий курс длинного эфира)', () => {
    const series = calculateTzSpecRiskTimeline(
      baseInput({
        duration: 1,
        drugs: [
          {
            drugClass: 'aas',
            drugName: 'test_undec',
            dose: 500,
            form: 'inject',
            startWeek: 1,
            endWeek: 1,
          },
        ],
      }),
    );
    const w1 = series.find((w) => w.week === 1)!;
    const w2 = series.find((w) => w.week === 2)!;
    expect(w2.drugConcentrations.test_undec).toBeLessThan(w1.drugConcentrations.test_undec);
    expect(w2.overallAfter).toBeLessThanOrEqual(w1.overallAfter);
  });

  it('после отмены (неделя 7 при курсе 1–4) effDuration зафиксирован на 4, а не растёт до w', () => {
    const base = baseInput({
      duration: 4,
      drugs: [
        {
          drugClass: 'aas',
          drugName: 'test_enan',
          dose: 500,
          form: 'inject',
          startWeek: 1,
          endWeek: 4,
        },
      ],
    });
    const series = calculateTzSpecRiskTimeline(base);
    const w7 = series.find((w) => w.week === 7)!;
    expect(w7).toBeTruthy();
    const conc = w7.drugConcentrations.test_enan;
    expect(conc).toBeGreaterThan(0.02);

    const manual = (effDuration: number) =>
      calculateTzSpecRisk({
        ...base,
        duration: 4,
        combinations: 1,
        drugs: [
          {
            drugClass: 'aas',
            drugName: 'test_enan',
            dose: 500,
            form: 'inject',
            concFactor: conc,
            effDuration,
          },
        ],
      });

    const rawPercents = (res: ReturnType<typeof manual>) =>
      Object.fromEntries(res.organs.map((o) => [o.id, o.rawPercent]));

    expect(w7.overallAfter).toBe(manual(4).overallAfter);
    expect(w7.organPercents).toEqual(rawPercents(manual(4)));
    expect(w7.organPercents).not.toEqual(rawPercents(manual(7)));
  });

  it('недели до старта курса всё равно учитывают lab-floors (ALT 300 → печень не 0)', () => {
    const labs = { ALT: 300 };
    const series = calculateTzSpecRiskTimeline(
      baseInput({
        duration: 8,
        labValues: labs,
        labCoverage: riskLabCoverage(labs),
        drugs: [
          {
            drugClass: 'aas',
            drugName: 'test_enan',
            dose: 500,
            form: 'inject',
            startWeek: 5,
            endWeek: 8,
          },
        ],
      }),
    );
    const w1 = series.find((w) => w.week === 1)!;
    expect(w1.activeDrugs).toEqual([]);
    expect(w1.organAfterPercents.hepatic).toBeGreaterThanOrEqual(50);
    expect(w1.overallAfter).toBeGreaterThan(0);
  });
});
