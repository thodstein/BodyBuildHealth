/**
 * Регрессии аудита 2026-12-22 — «Белок/почки» и «Метаболика».
 *
 * Каждый блок фиксирует исправленный дефект, а не текущую реализацию:
 * - обезвоживание/концентрация мочи больше не «подтверждают» расширение потолка белка;
 * - пороги СКФ считаются по сырому значению, а показывается округлённое;
 * - детям CKD-EPI не считается и шаги прибавки не предлагаются;
 * - "нет данных" не превращается в "низкий риск/норма" (RED-S, алкоголь, гемоглобин/железо);
 * - проекция состава тела не срезает текущий (год 0) FFMI потолком 26.2.
 */
import { describe, expect, it } from 'vitest';
import {
  buildDoctorSummary,
  calcProteinKidney,
  ckdEpi2021,
  loadProteinKidneyHistory,
  PROTEIN_KIDNEY_HISTORY_KEY,
  type ProteinKidneyInput,
} from '../protein-kidney-tolerance.engine';
import {
  calcAlcoholChronic,
  calcBodyCompProjection,
  calcEnergyAvailability,
  calcHematology,
  calcRedsCAT2,
  calcRedsScreening,
} from '../metabolic-hub.engine';

const base = (over: Partial<ProteinKidneyInput> = {}): ProteinKidneyInput => ({
  weightKg: 80,
  heightCm: 180,
  age: 30,
  sex: 'male',
  training: 'resistance',
  goal: 'bulk',
  proteinGPerDay: 144,
  waterMlPerDay: 3500,
  ureaMmolL: 5,
  creatinineUmolL: 80,
  urineSg: 1.015,
  urineProteinScore: 0,
  ...over,
});

describe('Белок/почки — регрессии 2026-12-22', () => {
  it('мало воды при 4.5 г/кг блокирует расширение потолка (а не «чистые почки»)', () => {
    const lowWater = calcProteinKidney(base({ proteinGPerDay: 360, waterMlPerDay: 2800 }));
    expect(lowWater.hydrationStatus).toBe('dehydrated');
    expect(lowWater.capGPerKg).toBeLessThanOrEqual(2.2);
    expect(lowWater.toleranceVerified).toBe(false);
    expect(lowWater.increasePaused).toBe(true);
    expect(lowWater.pauseReason).toMatch(/вод|гидрат|обезвож/i);

    const enoughWater = calcProteinKidney(base({ proteinGPerDay: 360, waterMlPerDay: 4500 }));
    expect(enoughWater.hydrationStatus).toBe('good');
    expect(enoughWater.capGPerKg).toBe(5);
    expect(enoughWater.toleranceVerified).toBe(true);
  });

  it('порог СКФ 90 проверяется по сырому значению, а в выдаче — округлённое до 0.1', () => {
    // найдём креатинин, при котором сырая CKD-EPI ниже 90, а округление до целого дало бы 90
    let cr: number | null = null;
    for (let c = 70; c <= 110; c += 0.1) {
      const raw = ckdEpi2021(Math.round(c * 10) / 10, 40, 'male');
      if (raw > 89.95 && raw < 90) {
        cr = Math.round(c * 10) / 10;
        break;
      }
    }
    expect(cr, 'не нашли граничный креатинин').not.toBeNull();
    const r = calcProteinKidney(base({ age: 40, creatinineUmolL: cr! }));
    expect(r.egfrRaw).toBeLessThan(90);
    // Показ округляется вниз до 0.1: «90» не должно противоречить G2 и порогу <90
    expect(r.egfr).toBeLessThan(90);
    expect(r.egfr).toBeGreaterThanOrEqual(89.9);
    expect(r.gfrCategory).toBe('G2');
    // Сырая <90 → чистой почка для расширения не считается
    expect(r.toleranceVerified).toBe(false);
    expect(r.capGPerKg).toBeLessThan(3);
  });

  it('без SG/воды/диуреза концентрация — unknown, а не «низкий риск»', () => {
    const r = calcProteinKidney(base({ urineSg: undefined, waterMlPerDay: undefined, urineVolume24hMl: undefined }));
    expect(r.concentrationRisk).toBe('unknown');
    expect(r.hydrationStatus).toBe('unknown');
    expect(r.toleranceVerified).toBe(false);
    expect(r.capGPerKg).toBeLessThanOrEqual(2.2);
  });

  it('A2 (UACR 10 мг/ммоль) при 1.2 г/кг: потолок 1.3, но прибавка не рекомендуется до повтора', () => {
    const r = calcProteinKidney(base({ proteinGPerDay: 96, uacrMgMmol: 10 }));
    expect(r.albuminuriaCategory).toBe('A2');
    expect(r.capGPerKg).toBe(1.3);
    expect(r.utilization.status).toBe('partial');
    expect(r.increaseAllowed).toBe(false);
    expect(r.steps).toHaveLength(0);
  });

  it('ребёнок (16 лет): CKD-EPI не считается, потолок не расширяется, шагов прибавки нет', () => {
    const r = calcProteinKidney(base({ age: 16, creatinineUmolL: 80 }));
    expect(r.egfrSource).toBe('none');
    expect(r.egfr).toBeUndefined();
    expect(r.egfrRaw).toBeUndefined();
    expect(r.toleranceVerified).toBe(false);
    expect(r.canIncreaseToTolerance).toBe(false);
    expect(r.steps).toHaveLength(0);
  });

  it('мочевина 13 без креатинина по-прежнему просит пересдачу через 2–3 дня', () => {
    const r = calcProteinKidney(base({ ureaMmolL: 13, creatinineUmolL: undefined }));
    expect(r.retest.afterDays).toBeLessThanOrEqual(3);
    expect(r.capGPerKg).toBeLessThanOrEqual(1.2);
  });

  it('вне диапазона данные не дают «расширения» и попадают в сводку врачу', () => {
    const r = calcProteinKidney(base({ proteinGPerDay: 600 }));
    expect(r.dataIssues.some((d) => d.code === 'protein')).toBe(true);
    expect(r.toleranceVerified).toBe(false);
    const txt = buildDoctorSummary(base({ proteinGPerDay: 600 }), r);
    expect(txt).toContain('Проверить данные');
    expect(txt).toContain('вне диапазона');
    expect(txt).toMatch(/мужской/);
    expect(txt).not.toMatch(/undefined|NaN/);
  });

  it('сводка врачу не пишет «в пределах потолка переносимости», если выше пользы без подтверждения', () => {
    const input = base({ proteinGPerDay: 200, urineProteinScore: undefined, urineProteinGL: undefined });
    const r = calcProteinKidney(input);
    expect(r.status).toBe('above_benefit');
    expect(r.toleranceVerified).toBe(false);
    const txt = buildDoctorSummary(input, r);
    expect(txt).toContain('переносимость выше не подтверждена');
    expect(txt).not.toContain('в пределах потолка переносимости');
  });

  it('история: битые записи отбрасываются, валидная остаётся', () => {
    localStorage.setItem(
      PROTEIN_KIDNEY_HISTORY_KEY,
      JSON.stringify([
        {
          date: '2026-12-01',
          score: 20,
          proteinGPerKg: 2,
          proteinGPerDay: 160,
          capGPerKg: 3,
          headroomGPerDay: 0,
          level: 'moderate',
        },
        {
          date: 'not-a-date',
          score: 10,
          proteinGPerKg: 2,
          proteinGPerDay: 160,
          capGPerKg: 3,
          headroomGPerDay: 0,
          level: 'low',
        },
        {
          date: '2026-12-02',
          score: 'NaN',
          proteinGPerKg: 2,
          proteinGPerDay: 160,
          capGPerKg: 3,
          headroomGPerDay: 0,
          level: 'low',
        },
        {
          date: '2026-12-03',
          score: 15,
          proteinGPerKg: 2,
          proteinGPerDay: 160,
          capGPerKg: 3,
          headroomGPerDay: 0,
          level: 'nonsense',
        },
        null,
      ]),
    );
    const h = loadProteinKidneyHistory();
    expect(h).toHaveLength(1);
    expect(h[0]!.date).toBe('2026-12-01');
  });
});

describe('Метаболика — честность «нет данных» и граничные значения', () => {
  it('алкоголь с дозой, но без дней — unknown, а не «низкий риск»', () => {
    const r = calcAlcoholChronic(40, 0);
    expect(r.known).toBe(false);
    expect(r.risk).toBe('unknown');
    expect(r.note).toMatch(/дн/i);
    const zero = calcAlcoholChronic(0, 0);
    expect(zero.known).toBe(true);
  });

  it('RED-S скрининг без данных — серый и неполный, а не зелёный «низкий риск»', () => {
    const r = calcRedsScreening({ ea: null, sex: 'male' });
    expect(r.risk).toBe('unknown');
    expect(r.color).toBe('#94a3b8');
    expect(r.note).toMatch(/неполн/i);
  });

  it('CAT2: аменорея и LEAF — только женщины, низкий тестостерон и LEAM — только мужчины', () => {
    const maleWithLeaf = calcRedsCAT2({ ea: 50, sex: 'male', leafScore: 12 });
    expect(maleWithLeaf.primary).toBe(0);
    const femaleWithLeaf = calcRedsCAT2({ ea: 50, sex: 'female', leafScore: 12 });
    expect(femaleWithLeaf.primary).toBe(1);
    const femaleWithLeam = calcRedsCAT2({ ea: 50, sex: 'female', leamScore: 12 });
    expect(femaleWithLeam.primary).toBe(0);
    const maleWithLeam = calcRedsCAT2({ ea: 50, sex: 'male', leamScore: 12 });
    expect(maleWithLeam.primary).toBe(1);
    const maleWithAmenorrhea = calcRedsCAT2({ ea: 50, sex: 'male', menstrualFlag: true });
    expect(maleWithAmenorrhea.primary).toBe(0);
    const femaleWithAmenorrhea = calcRedsCAT2({ ea: 50, sex: 'female', menstrualFlag: true });
    expect(femaleWithAmenorrhea.primary).toBe(1);
    const femaleWithLowT = calcRedsCAT2({ ea: 50, sex: 'female', lowTestosterone: true });
    expect(femaleWithLowT.primary).toBe(0);
    const maleWithLowT = calcRedsCAT2({ ea: 50, sex: 'male', lowTestosterone: true });
    expect(maleWithLowT.primary).toBe(1);
  });

  it('EA: NaN/отрицательный EEE дают «нет данных», а не расчёт с выдуманным EEE', () => {
    const nan = calcEnergyAvailability({ weight: 80, height: 180, bodyFat: 15, intakeKcal: 2600, eeeKcal: NaN });
    expect(nan.ea).toBeNull();
    expect(nan.zone).toBe('unknown');
    const neg = calcEnergyAvailability({ weight: 80, height: 180, bodyFat: 15, intakeKcal: 2600, eeeKcal: -100 });
    expect(neg.ea).toBeNull();
    expect(neg.zone).toBe('unknown');
  });

  it('гематология без HCT: железо — unknown (не «норма»)', () => {
    const h = calcHematology({ weight: 80 });
    expect(h.ironRec).toBe('unknown');
    expect(h.ironRecLabel).toMatch(/нет данных/i);
    expect(h.ironRecShort).toMatch(/нет данных/i);
  });

  it('проекция состава тела: год 0 не срезается потолком FFMI 26.2, годы клампятся 0–10, мусорный режим → hold_bf', () => {
    const high = calcBodyCompProjection({ weight: 100, height: 180, bodyFat: 5, years: 0, mode: 'hold_bf' });
    expect(high).toHaveLength(1);
    expect(high[0]!.ffmi).toBeGreaterThan(26.2);
    const clamped = calcBodyCompProjection({ weight: 85, height: 180, bodyFat: 18, years: 99, mode: 'hold_weight' });
    expect(clamped.length).toBe(11);
    expect(clamped[clamped.length - 1]!.year).toBe(10);
    const bogus = calcBodyCompProjection({
      weight: 85,
      height: 180,
      bodyFat: 18,
      years: 2,
      mode: 'bogus' as any,
    });
    const holdBf = calcBodyCompProjection({ weight: 85, height: 180, bodyFat: 18, years: 2, mode: 'hold_bf' });
    expect(bogus.map((p) => p.weight)).toEqual(holdBf.map((p) => p.weight));
  });
});
