/**
 * lab-analysis-direction.test.ts — направление отклонения задаёт механизм.
 *
 * Было: один `LAB_MECHANISM_MAP` на маркер, поэтому высокий тестостерон получал
 * «дефицит андрогенов», низкая глюкоза — «инсулинорезистентность», а высокий и
 * низкий фермент печени читались одинаково. Теперь ветвь выбирается по стороне
 * (`low`/`high`), а отсутствие ветви означает «в эту сторону не интерпретируем».
 */
import { describe, it, expect } from 'vitest';
import { interpretLabs } from '../lab-analysis.engine';

const one = (code: string, value: number, extra: Record<string, unknown> = {}) => [{ code, value, ...extra } as any];
const find = (code: string, value: number, sex?: 'male' | 'female', extra: Record<string, unknown> = {}) =>
  interpretLabs(one(code, value, extra), sex).interpretations.find((i) => i.code === code);

describe('направление: половые гормоны', () => {
  it('женский тестостерон 7 нмоль/л — избыток андрогенов, не дефицит', () => {
    const r = find('TESTOSTERONE_TOTAL', 7, 'female');
    expect(r?.status).toBe('high');
    expect(r?.mechanism).toBe('ANDROGEN_EXCESS');
    expect(r?.risk).toBe('HORMONE_HIGH_T');
    expect(r?.mechanism).not.toBe('ANDROGEN_DEFICIT');
    expect(r?.risk).not.toBe('HORMONE_LOW_T');
  });

  it('мужской низкий тестостерон — по-прежнему дефицит андрогенов', () => {
    const r = find('TESTOSTERONE_TOTAL', 5, 'male');
    expect(r?.status).toBe('low');
    expect(r?.mechanism).toBe('ANDROGEN_DEFICIT');
    expect(r?.risk).toBe('HORMONE_LOW_T');
  });

  it('женский E2 20 пг/мл — дефицит эстрогенов', () => {
    const r = find('ESTRADIOL', 20, 'female');
    expect(r?.status).toBe('low');
    expect(r?.mechanism).toBe('ESTROGEN_DEFICIT');
    expect(r?.risk).toBe('HORMONE_LOW_E2');
  });

  it('мужской E2 60 пг/мл — ароматизация повышена', () => {
    const r = find('ESTRADIOL', 60, 'male');
    expect(r?.status).toBe('high');
    expect(r?.mechanism).toBe('AROMATIZATION_UP');
    expect(r?.risk).toBe('HORMONE_HIGH_E2');
  });

  it('мужской высокий ЛГ 20 — первичный гипогонадизм, низкий 0.5 — подавление оси', () => {
    const high = find('LH', 20, 'male');
    expect(high?.status).toBe('critical_high');
    expect(high?.mechanism).toBe('PRIMARY_HYPOGONADISM');
    expect(high?.risk).toBe('HORMONE_HIGH_GONADOTROPIN');
    const low = find('LH', 0.5, 'male');
    expect(low?.status).toBe('low');
    expect(low?.mechanism).toBe('HPTA_SUPPRESSION');
    expect(low?.risk).toBe('HORMONE_LOW_T');
  });

  it('женский низкий ЛГ — подавление оси, высокий без фазы — без мужской механики', () => {
    const low = find('LH', 0.5, 'female');
    expect(low?.status).toBe('low');
    expect(low?.mechanism).toBe('HPTA_SUPPRESSION');
    expect(find('LH', 60, 'female')).toBeUndefined();
  });

  it('мужской высокий ФСГ — первичный гипогонадизм, женский высокий без фазы — без вывода', () => {
    const high = find('FSH', 15, 'male');
    expect(high?.status).toBe('high');
    expect(high?.mechanism).toBe('PRIMARY_HYPOGONADISM');
    expect(high?.risk).toBe('HORMONE_HIGH_GONADOTROPIN');
    expect(find('FSH', 40, 'female')).toBeUndefined();
  });
});

describe('направление: глюкоза и инсулин', () => {
  it('глюкоза 2.5 — гипогликемия, не инсулинорезистентность', () => {
    const r = find('GLUCOSE', 2.5);
    expect(r?.status).toBe('low');
    expect(r?.mechanism).toBe('HYPOGLYCEMIA');
    expect(r?.risk).toBe('HORMONE_LOW_GLUCOSE');
    expect(r?.mechanism).not.toBe('INSULIN_RESISTANCE');
  });

  it('глюкоза 8 — инсулинорезистентность', () => {
    const r = find('GLUCOSE', 8);
    expect(r?.status).toBe('critical_high');
    expect(r?.mechanism).toBe('INSULIN_RESISTANCE');
    expect(r?.risk).toBe('HORMONE_INSULIN_RESISTANCE');
  });

  it('инсулин 1 — дефицит инсулина, 12 — инсулинорезистентность', () => {
    const low = find('INSULIN', 1);
    expect(low?.status).toBe('low');
    expect(low?.mechanism).toBe('INSULIN_DEFICIENCY');
    expect(low?.risk).toBe('HORMONE_LOW_INSULIN');
    const high = find('INSULIN', 12);
    expect(high?.status).toBe('high');
    expect(high?.mechanism).toBe('INSULIN_RESISTANCE');
    expect(high?.risk).toBe('HORMONE_INSULIN_RESISTANCE');
  });
});

describe('направление: низкий органный маркер не означает повреждение', () => {
  it('низкие АЛТ 3 и креатинин 45 не дают интерпретации', () => {
    expect(find('ALT', 3)).toBeUndefined();
    expect(find('CREATININE', 45)).toBeUndefined();
  });

  it('высокий АЛТ 80 остаётся повреждением гепатоцитов', () => {
    const r = find('ALT', 80, 'male');
    expect(r?.status).toBe('high');
    expect(r?.mechanism).toBe('HEPATOCYTE_DAMAGE');
    expect(r?.risk).toBe('LIVER_ENZYMES_HIGH');
  });

  it('высокий ЛПВП 2.2 у мужчины — защитный, без интерпретации', () => {
    expect(find('HDL', 2.2, 'male')).toBeUndefined();
  });

  it('низкий ЛПВП 0.6 — дислипидемия и низкий ЛПВП', () => {
    const r = find('HDL', 0.6, 'male');
    expect(r?.status).toBe('low');
    expect(r?.mechanism).toBe('LIPID_DYSREGULATION');
    expect(r?.risk).toBe('BLOOD_LOW_HDL');
  });

  it('женские границы: FT 8 — вирилизация, HDL 1.1 — низкий, RBC 5.4/6.1/3.6 по женскому ряду', () => {
    const ft = find('TESTOSTERONE_FREE', 8, 'female');
    expect(ft?.status).toBe('high');
    expect(ft?.mechanism).toBe('ANDROGEN_EXCESS');
    expect(find('TESTOSTERONE_FREE', 3, 'female')).toBeUndefined();

    const hdl = find('HDL', 1.1, 'female');
    expect(hdl?.status).toBe('low');
    expect(hdl?.mechanism).toBe('LIPID_DYSREGULATION');
    expect(find('HDL', 1.3, 'female')).toBeUndefined();
    expect(find('HDL', 1.1, 'male')).toBeUndefined();

    const rbcHi = find('ERYTHROCYTES', 5.4, 'female');
    expect(rbcHi?.status).toBe('high');
    expect(rbcHi?.mechanism).toBe('ERYTHROPOIESIS_UP');
    expect(find('ERYTHROCYTES', 6.1, 'female')?.status).toBe('critical_high');
    const rbcLo = find('ERYTHROCYTES', 3.6, 'female');
    expect(rbcLo?.status).toBe('low');
    expect(rbcLo?.mechanism).toBe('ERYTHROPOIESIS_DOWN');
    expect(find('ERYTHROCYTES', 4.2, 'female')).toBeUndefined();
  });
});

describe('направление: кровь и железо', () => {
  it('гемоглобин 190 — сгущение крови, 100 — анемия', () => {
    const high = find('HEMOGLOBIN', 190, 'male');
    expect(high?.mechanism).toBe('ERYTHROPOIESIS_UP');
    expect(high?.risk).toBe('BLOOD_THICK');
    const low = find('HEMOGLOBIN', 100, 'male');
    expect(low?.mechanism).toBe('ERYTHROPOIESIS_DOWN');
    expect(low?.risk).toBe('BLOOD_ANEMIA');
  });

  it('ферритин 10 — дефицит железа, 600 — перегрузка железом', () => {
    const low = find('FERRITIN', 10);
    expect(low?.mechanism).toBe('IRON_DEFICIENCY');
    expect(low?.risk).toBe('IRON_DEFICIENCY');
    const high = find('FERRITIN', 600);
    expect(high?.mechanism).toBe('IRON_OVERLOAD');
    expect(high?.risk).toBe('IRON_OVERLOAD');
  });
});

describe('направление: щитовидная железа', () => {
  it('свободный Т4 35 пмоль/л — гипертиреоз, 6 — гипотиреоз', () => {
    const high = find('FREE_T4', 35, undefined, { unit: 'pmol/L' });
    expect(high?.mechanism).toBe('THYROID_DYSFUNCTION');
    expect(high?.risk).toBe('HORMONE_HYPER');
    const low = find('FREE_T4', 6, undefined, { unit: 'pmol/L' });
    expect(low?.mechanism).toBe('THYROID_DYSFUNCTION');
    expect(low?.risk).toBe('HORMONE_HYPO');
  });

  it('ТТГ 12 — гипотиреоз, 0.1 — гипертиреоз', () => {
    const high = find('TSH', 12);
    expect(high?.mechanism).toBe('THYROID_DYSFUNCTION');
    expect(high?.risk).toBe('HORMONE_HYPO');
    const low = find('TSH', 0.1);
    expect(low?.mechanism).toBe('THYROID_DYSFUNCTION');
    expect(low?.risk).toBe('HORMONE_HYPER');
  });
});

describe('направление: остальные правила', () => {
  it('пролактин 400 — высокий с риском HORMONE_HIGH_PRL, низкий 20 — без интерпретации', () => {
    const high = find('PROLACTIN', 400, 'male');
    expect(high?.status).toBe('high');
    expect(high?.mechanism).toBe('DOPAMINE_DOWN');
    expect(high?.risk).toBe('HORMONE_HIGH_PRL');
    expect(find('PROLACTIN', 20, 'male')).toBeUndefined();
  });

  it('лейкоциты: низкие — иммуносупрессия, высокие — активация иммунитета', () => {
    const low = find('LEUKOCYTES', 3);
    expect(low?.mechanism).toBe('IMMUNE_SUPPRESSION');
    expect(low?.risk).toBe('IMMUNE_LOW');
    const high = find('LEUKOCYTES', 11);
    expect(high?.mechanism).toBe('IMMUNE_ACTIVATION');
    expect(high?.risk).toBe('IMMUNE_CHRONIC_INFLAMMATION');
  });

  it('тромбоциты: низкие — риск кровотечения, высокие — сдвиг свёртывания', () => {
    const low = find('THROMBOCYTES', 100);
    expect(low?.mechanism).toBe('CLOTTING_DOWN');
    expect(low?.risk).toBe('BLEEDING_RISK');
    const high = find('THROMBOCYTES', 600);
    expect(high?.mechanism).toBe('CLOTTING_SHIFT');
    expect(high?.risk).toBe('BLOOD_CLOTS');
  });

  it('гематокрит и эритроциты: низкие — анемия, высокие — сгущение', () => {
    const hctLow = find('HEMATOCRIT', 30, 'male');
    expect(hctLow?.mechanism).toBe('ERYTHROPOIESIS_DOWN');
    expect(hctLow?.risk).toBe('BLOOD_ANEMIA');
    const hctHigh = find('HEMATOCRIT', 55, 'male');
    expect(hctHigh?.mechanism).toBe('BLOOD_VISCOSITY');
    expect(hctHigh?.risk).toBe('BLOOD_THICK');
    const rbcLow = find('ERYTHROCYTES', 3, 'male');
    expect(rbcLow?.mechanism).toBe('ERYTHROPOIESIS_DOWN');
    expect(rbcLow?.risk).toBe('BLOOD_ANEMIA');
    const rbcHigh = find('ERYTHROCYTES', 7, 'male');
    expect(rbcHigh?.mechanism).toBe('ERYTHROPOIESIS_UP');
    expect(rbcHigh?.risk).toBe('BLOOD_THICK');
  });

  it('электролиты сохраняют общий механизм для обеих сторон', () => {
    const kHigh = find('POTASSIUM', 6.5);
    expect(kHigh?.mechanism).toBe('ELECTROLYTE_IMBALANCE');
    expect(kHigh?.risk).toBe('ELECTROLYTE_POTASSIUM');
    const kLow = find('POTASSIUM', 3);
    expect(kLow?.mechanism).toBe('ELECTROLYTE_IMBALANCE');
    expect(kLow?.risk).toBe('ELECTROLYTE_POTASSIUM');
    const naLow = find('SODIUM', 125);
    expect(naLow?.mechanism).toBe('ELECTROLYTE_IMBALANCE');
    expect(naLow?.risk).toBe('ELECTROLYTE_SODIUM');
  });
});
