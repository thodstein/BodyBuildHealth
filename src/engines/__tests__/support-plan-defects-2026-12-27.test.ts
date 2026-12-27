/**
 * support-plan-defects-2026-12-27.test.ts — регрессии по аудиту support-plan:
 *
 * 1) P1: `hydrateState` терял единицы сводки профиля (`settings.labs.summary`).
 *    `TT: 600 ng/dL` читался как 600 нмоль/л, `GLU: 90 mg/dL` — как 90 ммоль/л,
 *    `HGB: 15 g/dL` — как 15 г/л. Теперь адаптер приводит записи тем же
 *    читателем плоского списка (`readFlatLabs`), что и калькулятор/«Анализы».
 * 2) P2: `buildTzInput` оставлял только первую строку одного канонического
 *    вещества; разбитый курс 250×1–8 + 500×9–16 терял дозу 500 и окно до 16.
 *    Склейка теперь как в `courseToTzDrugs`: доза max, старт min, конец max,
 *    открытый конец поглощает явный.
 * 3) P2: женский гейт каберголина в `calculateSupportTZ` держал литерал 30 нг/мл,
 *    хотя канон женского ВГН пролактина — `FEMALE_HORMONE_ULN_READ.PRL.high`
 *    (37.7 нг/мл). Женщина с PRL 33 не должна считаться подтверждённой.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { hydrateState, calculateSupportTZ } from '../support-plan/engine';
import { buildTzInput } from '../support-plan/engine-helpers';
import { currentLabSlice } from '../support-plan/lab-slice';
import { labValuesForEngine } from '../support-plan/mapper-ctx';
import { getLabNorm, FEMALE_HORMONE_ULN_READ } from '../lab-norms.engine';
import { PRL_NG_TO_MIU, TT_NMOL_TO_NG_DL } from '../../core/constants';
import { DEFAULT_STATE } from '../../ui/screens/Calculator/Calc.types';
import type { CalculatorState } from '../support-plan/types';

describe('P1: hydrateState — сводка профиля сохраняет единицы и приводит к канону', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('TT 600 ng/dL, GLU 90 mg/dL, HGB 15 g/dL, E2 500 pg/mL, PRL 300 mIU/L → значения движка', () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        settings: {
          personal: { weight: 80, age: 30, sex: 'male' },
          labs: {
            status: 'partial',
            summary: {
              TT: { value: 600, date: '2026-12-01', unit: 'ng/dL' },
              GLU: { value: 90, date: '2026-12-01', unit: 'mg/dL' },
              HGB: { value: 15, date: '2026-12-01', unit: 'g/dL' },
              E2: { value: 500, date: '2026-12-01', unit: 'pg/mL' },
              PRL: { value: 300, date: '2026-12-01', unit: 'mIU/L' },
            },
          },
        },
      }),
    );
    const h = hydrateState();
    const values = labValuesForEngine(currentLabSlice(h.labs), 'male', 30);
    expect(values['TESTOSTERONE']).toBeCloseTo(600 / TT_NMOL_TO_NG_DL, 1);
    expect(values['GLUCOSE']).toBeCloseTo(90 / 18.018, 2);
    expect(values['HEMOGLOBIN']).toBe(150);
    // Единица сохранена: E2 500 пг/мл не угадывается как пмоль/л (иначе 136.2).
    expect(values['ESTRADIOL']).toBeCloseTo(500, 1);
    expect(values['PROLACTIN']).toBeCloseTo(300 / PRL_NG_TO_MIU, 1);
    const fp = h.labs?.fullPanel as any;
    expect(fp?.units?.panelBiochem).toBeTruthy();
  });

  it('OCR-сводка, уже приведённая к единице каталога, читается идемпотентно', () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        settings: {
          personal: { weight: 80, age: 30, sex: 'male' },
          labs: {
            status: 'partial',
            summary: {
              TT: { value: 600, date: '2026-12-01', unit: 'ng/dL' },
              GLU: { value: 4.995, date: '2026-12-01', unit: 'mmol/L' },
              HGB: { value: 150, date: '2026-12-01', unit: 'g/L' },
            },
          },
        },
      }),
    );
    const values = labValuesForEngine(currentLabSlice(hydrateState().labs), 'male', 30);
    expect(values['TESTOSTERONE']).toBeCloseTo(20.8, 1);
    expect(values['GLUCOSE']).toBeCloseTo(4.995, 2);
    expect(values['HEMOGLOBIN']).toBe(150);
  });
});

describe('P2: buildTzInput — склейка разбитого курса и дублей как courseToTzDrugs', () => {
  const stateWithAas = (aas: any[]): CalculatorState =>
    ({
      ...DEFAULT_STATE,
      profile: { ...DEFAULT_STATE.profile, sex: 'male' },
      pharma: { ...DEFAULT_STATE.pharma, phase: 'course', aas },
    }) as CalculatorState;
  const drugsOf = (aas: any[]) => buildTzInput(stateWithAas(aas), [])!.drugs!;

  it('разбитый курс 250 мг 1–8 + 500 мг 9–16 → одна запись: доза max 500, окно 1–16', () => {
    const aas = [
      { id: 'test_enan', doseMgWeek: 250, weeks: 8, startWeek: 1, endWeek: 8 },
      { id: 'test_enan', doseMgWeek: 500, weeks: 8, startWeek: 9, endWeek: 16 },
    ];
    const drugs = drugsOf(aas);
    expect(drugs).toHaveLength(1);
    expect(drugs[0]).toMatchObject({ drugName: 'test_enan', dose: 500, startWeek: 1, endWeek: 16 });
    const input = buildTzInput(stateWithAas(aas), [])!;
    expect(input.combinations).toBe(1);
  });

  it('алиасы одного вещества и дубли строк склеиваются, доза не занижается', () => {
    const drugs = drugsOf([
      { id: 'tren_ace', doseMgWeek: 100, weeks: 4, startWeek: 1, endWeek: 4 },
      { id: 'tren_acet', doseMgWeek: 200, weeks: 4, startWeek: 5, endWeek: 8 },
      { id: 'tren_acet', doseMgWeek: 200, weeks: 4, startWeek: 5, endWeek: 8 },
    ]);
    expect(drugs).toHaveLength(1);
    expect(drugs[0]).toMatchObject({ drugName: 'tren_acet', dose: 200, startWeek: 1, endWeek: 8 });
  });

  it('открытый конец (endWeek undefined) поглощает явный конец', () => {
    const drugs = drugsOf([
      { id: 'test_enan', doseMgWeek: 400, weeks: 12, startWeek: 1, endWeek: 6 },
      { id: 'test_enan', doseMgWeek: 500, weeks: 12, startWeek: 3 },
    ]);
    expect(drugs).toHaveLength(1);
    expect(drugs[0]).toMatchObject({ dose: 500, startWeek: 1 });
    expect(drugs[0].endWeek).toBeUndefined();
  });
});

describe('P2: женский гейт каберголина — канон ВГН пролактина, а не литерал 30', () => {
  /**
   * Legacy-ветка `calculateSupportTZ` (предупреждение о неназначенном каберголине)
   * выполняется только при недоступном едином плане. Геттер `oda.jointPain` роняет
   * первый вызов `buildMapperCtx` (как битый профиль), дальше отдаёт 'none' — так
   * проверяется именно гейт движка, а не текст предупреждения из resolvePlan.
   */
  const stateWithFemalePrl = (prl: string): CalculatorState => {
    let reads = 0;
    const oda = {
      ...DEFAULT_STATE.oda,
      get jointPain() {
        if (reads++ === 0) throw new Error('force legacy fallback');
        return 'none';
      },
    };
    return {
      ...DEFAULT_STATE,
      profile: { ...DEFAULT_STATE.profile, sex: 'female', age: 28 },
      pharma: {
        ...DEFAULT_STATE.pharma,
        phase: 'course',
        aas: [{ id: 'tren_enan', doseMgWeek: 250, weeks: 12 }],
        hasCaber: false,
      },
      oda,
      labs: {
        ...DEFAULT_STATE.labs,
        fullPanel: { date: '2026-12-01', panelSex: { Prolactin: prl } } as any,
      },
    } as CalculatorState;
  };

  it('канон: женский ВГН PRL 37.7 нг/мл и 33 — норма', () => {
    expect(getLabNorm('PRL', 'female')!.uln).toBeCloseTo(FEMALE_HORMONE_ULN_READ.PRL.high, 5);
    expect(33).toBeLessThan(FEMALE_HORMONE_ULN_READ.PRL.high);
  });

  it('женщина PRL 33 не считается подтверждённой гиперпролактинемией (предупреждение 19-nor есть)', () => {
    const res = calculateSupportTZ(stateWithFemalePrl('33'));
    expect(res.selectedSubstances).not.toContain('cabergoline');
    expect((res.protocolWarnings || []).join('\n')).toContain('КАБЕРГОЛИН НЕ НАЗНАЧЕН');
  });

  it('женщина PRL 45 (> 37.7) — подтверждённый уровень: legacy-предупреждение не выставляется', () => {
    const res = calculateSupportTZ(stateWithFemalePrl('45'));
    expect(res.selectedSubstances).not.toContain('cabergoline');
    expect((res.protocolWarnings || []).join('\n')).not.toContain('КАБЕРГОЛИН НЕ НАЗНАЧЕН');
  });
});
