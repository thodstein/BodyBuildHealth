/**
 * clinical-risk-scores.test.ts — доказательный клинический слой (Phase 1):
 * 5 блоков (cvd, hepatic, renal, hematocrit, hpg) на канонических порогах
 * приложения и источниках из docs/RISK-V7-MEDICAL-EVIDENCE-2026-12-27.md.
 *
 * Что фиксируем:
 *  - FIB-4 считается каноном (`calcFIB4`), пороги 1.3/2.67; oral AAS (oxan) →
 *    внимание + деталь «17α»;
 *  - KDIGO heat map G×A, пересчёт UACR мг/ммоль → мг/г, CKD-EPI 2021 фолбэк;
 *  - HCT по `HCT_THRESHOLDS`/`HCT_STEPS` для ♂/♀;
 *  - HPG-ось: TT/LH/FSH → вторичный/первичный паттерн;
 *  - SCORE2 (ESC 2021, PMID 34120177): рабочие примеры абстракта, регионы,
 *    границы категорий ESC 2021 (PMID 34458905), недоступность без NaN;
 *  - «нет данных» вместо «нормы», последняя запись по дате, без NaN/Infinity.
 */
import { describe, expect, it } from 'vitest';
import {
  CLINICAL_RISK_DISCLAIMER,
  CLINICAL_RISK_SOURCES,
  SCORE2_CATEGORY_LABEL,
  SCORE2_DM_CATEGORY_LABEL,
  classifyScore2Category,
  classifyScore2DiabetesCategory,
  computeScore2,
  computeScore2Diabetes,
  evaluateClinicalRiskScores,
  ngspToIfccMmolMol,
  type ClinicalRiskBlock,
  type ClinicalRiskBlockId,
  type ClinicalRiskInput,
  type ClinicalRiskResult,
  type Score2Category,
  type Score2DiabetesCategory,
  type Score2Region,
} from '../clinical-risk-scores';
import { calcFIB4 } from '../../core/metabolic-constants';
import { computePrevent } from '../prevent-equations';

type Lab = NonNullable<ClinicalRiskInput['labs']>[number];

const run = (labs: Lab[], extra: Omit<Partial<ClinicalRiskInput>, 'labs'> = {}): ClinicalRiskResult =>
  evaluateClinicalRiskScores({ labs, ...extra });

const blockOf = (result: ClinicalRiskResult, id: ClinicalRiskBlockId): ClinicalRiskBlock => {
  const found = result.blocks.find((b) => b.id === id);
  if (!found) throw new Error(`block ${id} missing`);
  return found;
};

const textOf = (b: ClinicalRiskBlock): string =>
  [b.title, b.value ?? '', b.summary, ...b.details, ...b.evidence].join('\n');

const ast = (value: number, date?: string): Lab => ({ code: 'AST', value, unit: 'U/L', date });
const alt = (value: number, date?: string): Lab => ({ code: 'ALT', value, unit: 'U/L', date });
const plt = (value: number, date?: string): Lab => ({ code: 'PLT', value, unit: '10^9/L', date });

describe('clinical-risk-scores: структура, дисклеймер, источники', () => {
  it('возвращает 5 блоков в фиксированном порядке и полный дисклеймер', () => {
    const res = run([]);
    expect(res.blocks.map((b) => b.id)).toEqual(['cvd', 'hepatic', 'renal', 'hematocrit', 'hpg']);
    expect(res.disclaimer).toBe(CLINICAL_RISK_DISCLAIMER);
    expect(res.disclaimer).toContain('не диагноз, не назначение и не замена врачу');
    expect(res.disclaimer).toContain('У пользователей ААС валидированных прогнозных шкал нет');
    for (const b of res.blocks) {
      expect(b.title.length).toBeGreaterThan(0);
      expect(['ok', 'attention', 'high', 'unknown']).toContain(b.status);
      expect(Array.isArray(b.details)).toBe(true);
      expect(Array.isArray(b.evidence)).toBe(true);
      expect(b.evidence.length).toBeGreaterThan(0);
    }
  });

  it('sources не пусты и содержат ключевые PMID/DOI всех блоков', () => {
    const res = run([]);
    expect(res.sources).toEqual([...CLINICAL_RISK_SOURCES]);
    expect(res.sources.length).toBeGreaterThanOrEqual(10);
    const joined = res.sources.join('\n');
    for (const token of [
      '39945117',
      '10.1161/CIRCULATIONAHA.124.071117',
      '34971806',
      '29521706',
      '38490803',
      '10.1016/j.kint.2023.10.018',
      '35050717',
      '38077826',
      '33887077',
      '26908067',
      '24636400',
    ]) {
      expect(joined).toContain(token);
    }
  });

  it('пустые анализы → все блоки unknown и «нет данных» (не «норма»)', () => {
    const res = run([]);
    for (const b of res.blocks) {
      expect(b.status).toBe('unknown');
      expect(textOf(b).toLowerCase()).toContain('нет данных');
    }
  });

  it('детерминизм и отсутствие NaN/Infinity в сериализации', () => {
    const input: ClinicalRiskInput = {
      labs: [
        { code: 'LDL', value: 4.2, unit: 'mmol/L' },
        { code: 'HDL', value: 0.8, unit: 'mmol/L' },
        { code: 'TG', value: 2.6, unit: 'mmol/L' },
        { code: 'GLU', value: 6.7, unit: 'mmol/L' },
        { code: 'HbA1c', value: 7.2, unit: '%' },
        { code: 'HCT', value: 59, unit: '%' },
        ast(80),
        alt(80),
        plt(100),
        { code: 'CREATININE', value: 180, unit: 'мкмоль/л' },
        { code: 'UACR', value: 600, unit: 'мг/г' },
        { code: 'TT', value: 4, unit: 'nmol/L' },
        { code: 'LH', value: 30, unit: 'mIU/mL' },
        { code: 'FSH', value: 40, unit: 'mIU/mL' },
      ],
      age: 60,
      sex: 'male',
      course: [{ substanceId: 'oxan' }],
    };
    const a = evaluateClinicalRiskScores(input);
    const b = evaluateClinicalRiskScores({ ...input, labs: [...input.labs] });
    expect(a).toEqual(b);
    const json = JSON.stringify(a);
    expect(json).not.toMatch(/NaN|Infinity/);
    const walk = (v: unknown): void => {
      if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
      else if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') Object.values(v as Record<string, unknown>).forEach(walk);
    };
    walk(a);
  });
});

describe('clinical-risk-scores: cvd (популяционный контекст, без «процента риска»)', () => {
  it('содержит PMID 39945117, aHR 3.00/8.90, «не индивидуальный прогноз» и «SCORE2/PREVENT не рассчитаны»', () => {
    const cvd = blockOf(run([]), 'cvd');
    const text = textOf(cvd);
    expect(text).toContain('39945117');
    expect(text).toContain('3.00');
    expect(text).toContain('8.90');
    expect(text).toContain('популяционные данные, не индивидуальный прогноз');
    expect(text).toContain('SCORE2/PREVENT не рассчитаны');
    expect(text).toContain('не валидированы у пользователей ААС');
    expect(text).toContain('DOI 10.1161/CIRCULATIONAHA.124.071117');
    // никакого собственного процента/итоговой шкалы
    expect(cvd.value).not.toMatch(/%/);
    expect(cvd.summary).not.toMatch(/%/);
  });

  it('без факторов риска — unknown «нет данных», контекст всё равно показан', () => {
    const cvd = blockOf(run([]), 'cvd');
    expect(cvd.status).toBe('unknown');
    expect(cvd.summary).toContain('нет данных');
    expect(cvd.details.join('\n')).toContain('39945117');
  });

  it('нормальные ЛПНП/ЛПВП/ТГ/глюкоза/HbA1c → ok по канонам', () => {
    const cvd = blockOf(
      run(
        [
          { code: 'LDL', value: 2.5, unit: 'mmol/L' },
          { code: 'HDL', value: 1.3, unit: 'mmol/L' },
          { code: 'TG', value: 1.0, unit: 'mmol/L' },
          { code: 'GLU', value: 5.0, unit: 'mmol/L' },
          { code: 'HbA1c', value: 5.2, unit: '%' },
        ],
        { sex: 'male' },
      ),
      'cvd',
    );
    expect(cvd.status).toBe('ok');
    expect(cvd.details.join('\n')).toContain('в пределах нормы');
    expect(cvd.details.join('\n')).toContain('ЛПНП');
    expect(cvd.details.join('\n')).toContain('HbA1c');
  });

  it('пограничные ЛПНП 3.5 (3.0–4.0), ТГ 1.9 (1.7–2.3), ЛПВП 0.95 (0.9–1.0) → attention', () => {
    const cvd = blockOf(
      run(
        [
          { code: 'LDL', value: 3.5, unit: 'mmol/L' },
          { code: 'TG', value: 1.9, unit: 'mmol/L' },
          { code: 'HDL', value: 0.95, unit: 'mmol/L' },
        ],
        { sex: 'male' },
      ),
      'cvd',
    );
    expect(cvd.status).toBe('attention');
    expect(cvd.summary).toContain('отклонениями');
    expect(cvd.summary).toContain('ЛПНП');
    expect(cvd.summary).toContain('ЛПВП');
  });

  it('выраженные отклонения (ЛПНП 4.2, HbA1c 6.8, глюкоза 6.5) → high', () => {
    const cvd = blockOf(
      run(
        [
          { code: 'LDL', value: 4.2, unit: 'mmol/L' },
          { code: 'HbA1c', value: 6.8, unit: '%' },
          { code: 'GLU', value: 6.5, unit: 'mmol/L' },
        ],
        { sex: 'male' },
      ),
      'cvd',
    );
    expect(cvd.status).toBe('high');
    expect(cvd.details.join('\n')).toContain('≥4');
    expect(cvd.details.join('\n')).toContain('выше ВГН');
  });

  it('частичные данные (только нормальный ЛПНП) → unknown с перечнем недостающих, а не «в норме»', () => {
    const cvd = blockOf(run([{ code: 'LDL', value: 2.5, unit: 'mmol/L' }], { sex: 'male' }), 'cvd');
    expect(cvd.status).toBe('unknown');
    expect(cvd.summary).toContain('нет данных: ЛПВП, ТГ, глюкоза, HbA1c');
    expect(cvd.details.join('\n')).toContain('нет данных: ЛПВП, ТГ, глюкоза, HbA1c');
  });

  it('пол не указан → оговорка, что нормы взяты по мужскому ряду', () => {
    const cvd = blockOf(run([{ code: 'HDL', value: 1.3, unit: 'mmol/L' }]), 'cvd');
    expect(cvd.details.join('\n')).toContain('Пол не указан');
  });
});

describe('clinical-risk-scores: hepatic (FIB-4 + 17α-оральные ААС)', () => {
  it('FIB-4 = calcFIB4(канон): 50/40/50/200 → 1.41, серая зона → attention', () => {
    const expected = calcFIB4(50, 40, 50, 200);
    expect(expected).toBeCloseTo(1.41, 2);
    const hepatic = blockOf(run([ast(40), alt(50), plt(200)], { age: 50, sex: 'male' }), 'hepatic');
    expect(hepatic.value).toBe(`FIB-4 ${expected!.toFixed(2)}`);
    expect(hepatic.value).toBe('FIB-4 1.41');
    expect(hepatic.status).toBe('attention');
    expect(hepatic.summary).toContain('1.41');
    const details = hepatic.details.join('\n');
    expect(details).toContain('FIB-4 — ориентир, не диагноз');
    expect(details).toContain('PMID 34971806');
    expect(details).toContain('17α-алкилированные оральные ААС гепатотоксичны');
    expect(details).toContain('PMID 29521706');
    const evidence = hepatic.evidence.join('\n');
    expect(evidence).toContain('34971806');
    expect(evidence).toContain('29521706');
    expect(evidence).toContain('10.1016/j.cgh.2021.12.034');
  });

  it('точное значение 2.00 (50/56/49/200) — серая зона 1.3–2.67', () => {
    const hepatic = blockOf(run([ast(56), alt(49), plt(200)], { age: 50, sex: 'male' }), 'hepatic');
    expect(calcFIB4(50, 56, 49, 200)).toBe(2);
    expect(hepatic.value).toBe('FIB-4 2.00');
    expect(hepatic.status).toBe('attention');
  });

  it('низкий FIB-4 (<1.3) → ok; высокий (>2.67) → high', () => {
    const low = blockOf(run([ast(20), alt(20), plt(300)], { age: 30, sex: 'male' }), 'hepatic');
    expect(low.value).toBe('FIB-4 0.45');
    expect(low.status).toBe('ok');
    expect(low.summary).toContain('низкая категория');

    const high = blockOf(run([ast(80), alt(80), plt(100)], { age: 60, sex: 'male' }), 'hepatic');
    expect(high.value).toBe('FIB-4 5.37');
    expect(high.status).toBe('high');
    expect(high.summary).toContain('выше порога');
  });

  it('нет AST/ALT/PLT или возраста → unknown «нет данных для FIB-4»', () => {
    for (const labs of [
      [ast(40), alt(50)],
      [ast(40), plt(200)],
      [alt(50), plt(200)],
      [ast(40), alt(50), plt(200)],
    ]) {
      const extra = labs.length === 3 ? {} : { age: 50 };
      const hepatic = blockOf(run(labs, { ...extra, sex: 'male' }), 'hepatic');
      expect(hepatic.status).toBe('unknown');
      expect(hepatic.summary).toContain('нет данных для FIB-4');
      expect(hepatic.value).toBeUndefined();
    }
  });

  it('оральный ААС в курсе (oxan) → деталь «17α» и статус минимум attention', () => {
    const hepatic = blockOf(run([], { course: [{ substanceId: 'oxan' }] }), 'hepatic');
    expect(hepatic.status).toBe('attention');
    const details = hepatic.details.join('\n');
    expect(details).toContain('В курсе оральный ААС (17α-алкилированный)');
    expect(details).toContain('17α');
    expect(hepatic.summary).toContain('нет данных для FIB-4');
  });

  it('оральный ААС поднимает низкий FIB-4 до attention; инъекционный ААС — нет', () => {
    const lowLabs = [ast(20), alt(20), plt(300)];
    const noCourse = blockOf(run(lowLabs, { age: 30, sex: 'male' }), 'hepatic');
    expect(noCourse.status).toBe('ok');

    const inject = blockOf(run(lowLabs, { age: 30, sex: 'male', course: [{ substanceId: 'test_enan' }] }), 'hepatic');
    expect(inject.status).toBe('ok');
    expect(inject.details.join('\n')).not.toContain('В курсе оральный ААС');

    const oral = blockOf(
      run(lowLabs, { age: 30, sex: 'male', course: [{ substanceId: 'oxan', doseValue: 20 }] }),
      'hepatic',
    );
    expect(oral.status).toBe('attention');
    expect(oral.details.join('\n')).toContain('В курсе оральный ААС (17α-алкилированный)');
  });

  it('не-17α оралы (местеролон/провирон, метенолона ацетат) не флагуются как 17α-ААС', () => {
    const lowLabs = [ast(20), alt(20), plt(300)];
    for (const id of ['mesterolone', 'proviron', 'methenolone_acetate']) {
      const low = blockOf(run(lowLabs, { age: 30, sex: 'male', course: [{ substanceId: id }] }), 'hepatic');
      expect(low.status, id).toBe('ok');
      expect(low.details.join('\n'), id).not.toContain('В курсе оральный ААС');
    }
    const noLabs = blockOf(run([], { course: [{ substanceId: 'proviron' }] }), 'hepatic');
    expect(noLabs.status).toBe('unknown');
  });

  it('17α-оралы по канону (methyltestosterone, stanozolol, dianabol, anadrol …) флагуются', () => {
    for (const id of [
      'methyltestosterone',
      'methyltest',
      'stanozolol',
      'dianabol',
      'anadrol',
      'oxandrolone',
      'turinabol',
    ]) {
      const b = blockOf(run([], { course: [{ substanceId: id }] }), 'hepatic');
      expect(b.status, id).toBe('attention');
      expect(b.details.join('\n'), id).toContain('В курсе оральный ААС (17α-алкилированный)');
    }
  });
});

describe('clinical-risk-scores: renal (KDIGO 2024 heat map)', () => {
  it('eGFR 80 + UACR 50 мг/г → G2 · A2 · риск умеренный (attention)', () => {
    const renal = blockOf(
      run(
        [
          { code: 'EGFR', value: 80, unit: 'mL/min' },
          { code: 'UACR', value: 50, unit: 'мг/г' },
        ],
        { sex: 'male' },
      ),
      'renal',
    );
    expect(renal.value).toBe('G2 · A2 · риск умеренный');
    expect(renal.status).toBe('attention');
    expect(renal.summary).toContain('G2 · A2 · риск умеренный');
    expect(renal.evidence.join('\n')).toContain('38490803');
    expect(renal.evidence.join('\n')).toContain('10.1016/j.kint.2023.10.018');
    expect(renal.details.join('\n')).toContain(
      'не валидировано у пользователей ААС; при отсутствии UACR/eGFR — нет данных',
    );
  });

  it('eGFR 40 + UACR 500 мг/г → G3b · A3 · риск очень высокий (high)', () => {
    const renal = blockOf(
      run(
        [
          { code: 'EGFR', value: 40, unit: 'mL/min' },
          { code: 'UACR', value: 500, unit: 'мг/г' },
        ],
        { sex: 'male' },
      ),
      'renal',
    );
    expect(renal.value).toBe('G3b · A3 · риск очень высокий');
    expect(renal.status).toBe('high');
  });

  it('низкий риск G2 · A1 → ok', () => {
    const renal = blockOf(
      run(
        [
          { code: 'EGFR', value: 95, unit: 'mL/min' },
          { code: 'UACR', value: 10, unit: 'мг/г' },
        ],
        { sex: 'male' },
      ),
      'renal',
    );
    expect(renal.value).toBe('G1 · A1 · риск низкий');
    expect(renal.status).toBe('ok');
  });

  it('UACR в мг/ммоль пересчитывается в мг/г каноном (5.65 мг/ммоль = 50 мг/г → A2)', () => {
    const renal = blockOf(
      run(
        [
          { code: 'EGFR', value: 80, unit: 'mL/min' },
          { code: 'UACR', value: 5.65, unit: 'мг/ммоль' },
        ],
        { sex: 'male' },
      ),
      'renal',
    );
    expect(renal.value).toBe('G2 · A2 · риск умеренный');
    expect(renal.status).toBe('attention');
    expect(renal.details.join('\n')).toContain('мг/ммоль');
  });

  it('фолбэк eGFR по креатинину (CKD-EPI 2021): ♂ 40 лет, креатинин 100 мкмоль/л → ~84, G2', () => {
    const renal = blockOf(
      run(
        [
          { code: 'CREATININE', value: 100, unit: 'мкмоль/л' },
          { code: 'UACR', value: 50, unit: 'мг/г' },
        ],
        { age: 40, sex: 'male' },
      ),
      'renal',
    );
    expect(renal.value).toBe('G2 · A2 · риск умеренный');
    expect(renal.status).toBe('attention');
    const details = renal.details.join('\n');
    expect(details).toContain('CKD-EPI 2021');
    expect(details).toMatch(/eGFR 8[0-9](\.\d+)? мл\/мин/);
  });

  it('измеренная СКФ (EGFR) главнее креатинина', () => {
    const renal = blockOf(
      run(
        [
          { code: 'EGFR', value: 80, unit: 'mL/min' },
          { code: 'CREATININE', value: 300, unit: 'мкмоль/л' },
          { code: 'UACR', value: 50, unit: 'мг/г' },
        ],
        { age: 40, sex: 'male' },
      ),
      'renal',
    );
    expect(renal.value).toBe('G2 · A2 · риск умеренный');
    expect(renal.details.join('\n')).toContain('взят из анализа');
    expect(renal.details.join('\n')).not.toContain('CKD-EPI 2021');
  });

  it('eGFR ≥60 без UACR → unknown «нет данных: добавьте UACR» (не «норма»)', () => {
    const renal = blockOf(run([{ code: 'EGFR', value: 85, unit: 'mL/min' }], { sex: 'male' }), 'renal');
    expect(renal.status).toBe('unknown');
    expect(renal.summary).toContain('нет данных: добавьте UACR');
    expect(renal.value).toContain('G2');
    expect(renal.value).toContain('A?');
  });

  it('eGFR <60 без UACR → частичная оценка, статус минимум attention; G3b → high', () => {
    const g3a = blockOf(run([{ code: 'EGFR', value: 50, unit: 'mL/min' }], { sex: 'male' }), 'renal');
    expect(g3a.status).toBe('attention');
    expect(g3a.value).toBe('G3a · A? · риск ≥ умеренный');
    expect(g3a.summary).toContain('нет данных');

    const g3b = blockOf(run([{ code: 'EGFR', value: 35, unit: 'mL/min' }], { sex: 'male' }), 'renal');
    expect(g3b.status).toBe('high');
    expect(g3b.value).toBe('G3b · A? · риск ≥ высокий');
  });

  it('только UACR: A2 → attention, A3 → high, A1 → unknown (нужна СКФ)', () => {
    const a2 = blockOf(run([{ code: 'UACR', value: 50, unit: 'мг/г' }], { sex: 'male' }), 'renal');
    expect(a2.status).toBe('attention');
    expect(a2.value).toBe('G? · A2 · риск ≥ умеренный');
    expect(a2.summary).toContain('нет данных');

    const a3 = blockOf(run([{ code: 'UACR', value: 500, unit: 'мг/г' }], { sex: 'male' }), 'renal');
    expect(a3.status).toBe('high');
    expect(a3.value).toBe('G? · A3 · риск ≥ высокий');

    const a1 = blockOf(run([{ code: 'UACR', value: 10, unit: 'мг/г' }], { sex: 'male' }), 'renal');
    expect(a1.status).toBe('unknown');
    expect(a1.summary).toContain('нет данных');
  });

  it('нет ни eGFR, ни UACR → unknown «нет данных»', () => {
    const renal = blockOf(run([], { age: 40, sex: 'male' }), 'renal');
    expect(renal.status).toBe('unknown');
    expect(renal.summary).toContain('нет данных');
    expect(renal.details.join('\n')).toContain('UACR — нет данных');
  });
});

describe('clinical-risk-scores: hematocrit (канон HCT_THRESHOLDS/HCT_STEPS)', () => {
  it('♂ 55% → high «порог коррекции/флеботомии (54%)»', () => {
    const hct = blockOf(run([{ code: 'HCT', value: 55, unit: '%' }], { sex: 'male' }), 'hematocrit');
    expect(hct.status).toBe('high');
    expect(hct.value).toBe('55%');
    expect(hct.summary).toBe('порог коррекции/флеботомии (54%)');
    expect(hct.details.join('\n')).toContain('51%');
    expect(hct.details.join('\n')).toContain('54%');
  });

  it('♀ 50% → attention «эритроцитоз (порог 48%)»', () => {
    const hct = blockOf(run([{ code: 'HCT', value: 50, unit: '%' }], { sex: 'female' }), 'hematocrit');
    expect(hct.status).toBe('attention');
    expect(hct.summary).toBe('эритроцитоз (порог 48%)');
  });

  it('♂ 45% → ok «в пределах порога эритроцитоза (порог 51%)»', () => {
    const hct = blockOf(run([{ code: 'HCT', value: 45, unit: '%' }], { sex: 'male' }), 'hematocrit');
    expect(hct.status).toBe('ok');
    expect(hct.summary).toBe('в пределах порога эритроцитоза (порог 51%)');
  });

  it('граничные и выраженные значения: 51 ♂ → attention, 58 ♂ → high «выраженный эритроцитоз», 52 ♀ → high', () => {
    const m51 = blockOf(run([{ code: 'HCT', value: 51, unit: '%' }], { sex: 'male' }), 'hematocrit');
    expect(m51.status).toBe('attention');
    expect(m51.summary).toBe('эритроцитоз (порог 51%)');

    const m58 = blockOf(run([{ code: 'HCT', value: 58, unit: '%' }], { sex: 'male' }), 'hematocrit');
    expect(m58.status).toBe('high');
    expect(m58.summary).toBe('выраженный эритроцитоз');

    const f52 = blockOf(run([{ code: 'HCT', value: 52, unit: '%' }], { sex: 'female' }), 'hematocrit');
    expect(f52.status).toBe('high');
    expect(f52.summary).toBe('порог коррекции/флеботомии (52%)');
  });

  it('нет HCT → unknown «нет данных»; evidence про OR 1.35, HAARLEM и «не вероятность тромбоза»', () => {
    const hct = blockOf(run([], { sex: 'male' }), 'hematocrit');
    expect(hct.status).toBe('unknown');
    expect(hct.summary).toBe('нет данных');
    const ev = hct.evidence.join('\n');
    expect(ev).toContain('35050717');
    expect(ev).toContain('OR 1.35 (1.13–1.61)');
    expect(ev).toContain('38077826');
    expect(ev).toContain('HAARLEM');
    expect(ev).toContain('не вероятность тромбоза; обсудите с врачом');
  });

  it('данные OR 1.35 помечены как популяционные ТЗТ (не ААС-когорта)', () => {
    const hct = blockOf(run([{ code: 'HCT', value: 45, unit: '%' }], { sex: 'male' }), 'hematocrit');
    expect(hct.details.join('\n')).toContain('популяционные ТЗТ');
    expect(hct.evidence.join('\n')).toContain('не ААС-когорта');
  });
});

describe('clinical-risk-scores: hpg (TT / LH / FSH)', () => {
  const tt = (value: number, unit = 'nmol/L'): Lab => ({ code: 'TT', value, unit });
  const lh = (value: number): Lab => ({ code: 'LH', value, unit: 'mIU/mL' });
  const fsh = (value: number): Lab => ({ code: 'FSH', value, unit: 'mIU/mL' });

  it('низкий TT + не повышенные LH/FSH → вторичный паттерн, attention', () => {
    const hpg = blockOf(run([tt(8), lh(3), fsh(4)], { sex: 'male' }), 'hpg');
    expect(hpg.status).toBe('attention');
    expect(hpg.summary).toContain('паттерн вторичного (гипогонадотропного) гипогонадизма');
    expect(hpg.summary).toContain('восстановление может занимать месяцы и быть неполным');
    expect(hpg.details.join('\n')).toContain('не диагноз, интерпретация врачом');
  });

  it('низкий TT + высокий LH → первичный паттерн, high', () => {
    const hpg = blockOf(run([tt(8), lh(20), fsh(4)], { sex: 'male' }), 'hpg');
    expect(hpg.status).toBe('high');
    expect(hpg.summary).toBe('паттерн первичного гипогонадизма — требуется эндокринолог.');
  });

  it('низкий TT + высокий FSH → первичный паттерн, high', () => {
    const hpg = blockOf(run([tt(8), lh(3), fsh(25)], { sex: 'male' }), 'hpg');
    expect(hpg.status).toBe('high');
    expect(hpg.summary).toContain('паттерн первичного гипогонадизма');
  });

  it('TT в норме (20 нмоль/л) → ok «тестостерон в пределах нормы (по канону)»', () => {
    const hpg = blockOf(run([tt(20)], { sex: 'male' }), 'hpg');
    expect(hpg.status).toBe('ok');
    expect(hpg.summary).toBe('тестостерон в пределах нормы (по канону).');
  });

  it('низкий TT без LH/FSH → attention «низкий тестостерон» + «нет данных»', () => {
    const hpg = blockOf(run([tt(8)], { sex: 'male' }), 'hpg');
    expect(hpg.status).toBe('attention');
    expect(hpg.summary).toContain('низкий тестостерон');
    expect(hpg.summary).toContain('нет данных');
    expect(hpg.details.join('\n')).toContain('ЛГ — нет данных');
    expect(hpg.details.join('\n')).toContain('ФСГ — нет данных');
  });

  it('низкий TT + только ФСГ (без ЛГ) → «паттерн не определить», не вторичный', () => {
    const hpg = blockOf(run([tt(8), fsh(4)], { sex: 'male' }), 'hpg');
    expect(hpg.status).toBe('attention');
    expect(hpg.summary).toContain('паттерн не определить: нет данных ЛГ');
    expect(hpg.summary).not.toContain('вторичного');
  });

  it('низкий TT + только ЛГ (без ФСГ) → «паттерн не определить», не вторичный', () => {
    const hpg = blockOf(run([tt(8), lh(3)], { sex: 'male' }), 'hpg');
    expect(hpg.status).toBe('attention');
    expect(hpg.summary).toContain('паттерн не определить: нет данных ФСГ');
    expect(hpg.summary).not.toContain('вторичного');
  });

  it('низкий TT + только повышенный ФСГ (без ЛГ) → первичный паттерн, high', () => {
    const hpg = blockOf(run([tt(8), fsh(25)], { sex: 'male' }), 'hpg');
    expect(hpg.status).toBe('high');
    expect(hpg.summary).toContain('первичного');
  });

  it('без TT → unknown «нет данных»', () => {
    const hpg = blockOf(run([lh(3), fsh(4)], { sex: 'male' }), 'hpg');
    expect(hpg.status).toBe('unknown');
    expect(hpg.summary).toBe('нет данных');
  });

  it('♀: оговорка, что женские границы ЛГ/ФСГ в каноне не заданы отдельно', () => {
    const hpg = blockOf(run([tt(1.0), lh(5), fsh(6)], { sex: 'female' }), 'hpg');
    expect(hpg.details.join('\n')).toContain('Женские границы ЛГ/ФСГ в каноне не заданы отдельно');
  });

  it('единицы: TT 231 нг/дл конвертируется в ~8 нмоль/л и трактуется как низкий', () => {
    const hpg = blockOf(run([tt(231, 'ng/dL'), lh(3), fsh(4)], { sex: 'male' }), 'hpg');
    expect(hpg.status).toBe('attention');
    expect(hpg.summary).toContain('паттерн вторичного');
    expect(hpg.value).toContain('TT 8');
    expect(hpg.value).toContain('нмоль/л');
  });

  it('женские нормы TT (0.3–2.5 нмоль/л): 1.0 → ok', () => {
    const hpg = blockOf(run([tt(1.0)], { sex: 'female' }), 'hpg');
    expect(hpg.status).toBe('ok');
  });

  it('evidence содержит PMID 33887077, 26908067, 24636400', () => {
    const ev = blockOf(run([tt(20)], { sex: 'male' }), 'hpg').evidence.join('\n');
    expect(ev).toContain('33887077');
    expect(ev).toContain('26908067');
    expect(ev).toContain('24636400');
    expect(ev).toContain('10.1111/and.14062');
  });
});

describe('clinical-risk-scores: последняя запись по дате и устойчивость к мусору', () => {
  it('из двух записей одного кода побеждает более поздняя дата (FIB-4)', () => {
    const labs: Lab[] = [
      ast(80, '2026-01-01'),
      alt(80, '2026-01-01'),
      plt(100, '2026-01-01'),
      ast(20, '2026-06-01'),
      alt(20, '2026-06-01'),
      plt(300, '2026-06-01'),
    ];
    const hepatic = blockOf(run(labs, { age: 30, sex: 'male' }), 'hepatic');
    expect(hepatic.value).toBe('FIB-4 0.45');
    expect(hepatic.status).toBe('ok');
  });

  it('запись без даты считается старше датированной', () => {
    const labs: Lab[] = [
      ast(80), // без даты → старая
      alt(20, '2026-05-01'),
      plt(300, '2026-05-01'),
      ast(20, '2026-05-01'), // датированная новее
    ];
    const hepatic = blockOf(run(labs, { age: 30, sex: 'male' }), 'hepatic');
    expect(hepatic.value).toBe('FIB-4 0.45');
    expect(hepatic.status).toBe('ok');
  });

  it('последняя HCT по дате: старое 60% перекрыто новым 45% → ok', () => {
    const hct = blockOf(
      run(
        [
          { code: 'HCT', value: 60, unit: '%', date: '2026-01-01' },
          { code: 'HCT', value: 45, unit: '%', date: '2026-03-01' },
        ],
        { sex: 'male' },
      ),
      'hematocrit',
    );
    expect(hct.status).toBe('ok');
    expect(hct.value).toBe('45%');
  });

  it('битые значения не роняют расчёт и не дают NaN/Infinity', () => {
    const labs: Lab[] = [
      { code: 'HCT', value: Number.NaN },
      { code: 'AST', value: Infinity },
      { code: 'ALT', value: undefined },
      { code: 'PLT', value: Number.NaN },
      { code: 'CREATININE', value: -100 },
      { code: 'UACR', value: -5, unit: 'мг/г' },
      { code: 'TT', value: Number.POSITIVE_INFINITY },
      { code: 'HbA1c', value: 0, unit: '%' },
      { code: 'EGFR', value: 0 },
    ];
    const res = run(labs, { age: Number.NaN, sex: 'male', course: [{ substanceId: '' }] });
    for (const b of res.blocks) {
      expect(['ok', 'attention', 'high', 'unknown']).toContain(b.status);
    }
    // HCT/EGRF/креатинин/глюкоза невалидны → соответствующие блоки «нет данных»
    expect(blockOf(res, 'hematocrit').status).toBe('unknown');
    expect(blockOf(res, 'renal').status).toBe('unknown');
    expect(blockOf(res, 'hpg').status).toBe('unknown');
    expect(JSON.stringify(res)).not.toMatch(/NaN|Infinity/);
  });

  it('без возраста FIB-4 и CKD-EPI не считаются, но остальное работает', () => {
    const res = run(
      [
        { code: 'HCT', value: 55, unit: '%' },
        ast(40),
        alt(50),
        plt(200),
        { code: 'CREATININE', value: 100, unit: 'мкмоль/л' },
      ],
      { sex: 'male' },
    );
    expect(blockOf(res, 'hepatic').status).toBe('unknown');
    expect(blockOf(res, 'renal').status).toBe('unknown');
    expect(blockOf(res, 'hematocrit').status).toBe('high');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// SCORE2 (ESC 2021): SCORE2 working group, Eur Heart J 2021;42(25):2439-2454,
// PMID 34120177, DOI 10.1093/eurheartj/ehab309; категории — Visseren et al.,
// 2021 ESC Guidelines, Eur Heart J 2021;42(34):3227-3337, PMID 34458905,
// DOI 10.1093/eurheartj/ehab484.
// ─────────────────────────────────────────────────────────────────────────────

describe('clinical-risk-scores: SCORE2 (computeScore2, рабочие примеры и регионы)', () => {
  // Пример из абстракта: 50-летний курильщик, САД 140, ОХС 5.5, ЛПВП 1.3 ммоль/л.
  const example = { age: 50, smoker: true, sbp: 140, totalChol: 5.5, hdl: 1.3 } as const;

  it('4 рабочих примера из абстракта SCORE2 (точность ±0.05 п.п.) и категории ESC 2021', () => {
    const cases: Array<['male' | 'female', Score2Region, number, Score2Category]> = [
      ['male', 'low', 5.9, 'high'],
      ['male', 'very_high', 14.0, 'very_high'],
      ['female', 'low', 4.2, 'low_to_moderate'],
      ['female', 'very_high', 13.7, 'very_high'],
    ];
    for (const [sex, region, expected, category] of cases) {
      const res = computeScore2({ ...example, sex, region });
      expect(res.status, `${sex}/${region}`).toBe('ok');
      if (res.status !== 'ok') throw new Error('unreachable');
      expect(Math.abs(res.riskPct - expected), `${sex}/${region}`).toBeLessThanOrEqual(0.05);
      expect(res.riskPct, `${sex}/${region}`).toBe(expected);
      expect(res.category, `${sex}/${region}`).toBe(category);
      expect(JSON.stringify(res)).not.toMatch(/NaN|Infinity/);
    }
  });

  it('все 8 пар пол×регион (таблица рекалибровки SCORE2) дают согласованные значения', () => {
    const table: Record<'male' | 'female', Record<Score2Region, number>> = {
      male: { low: 5.9, moderate: 7.6, high: 8.1, very_high: 14.0 },
      female: { low: 4.2, moderate: 5.1, high: 6.9, very_high: 13.7 },
    };
    for (const sex of ['male', 'female'] as const) {
      for (const region of ['low', 'moderate', 'high', 'very_high'] as const) {
        const res = computeScore2({ ...example, sex, region });
        expect(res.status, `${sex}/${region}`).toBe('ok');
        if (res.status === 'ok') expect(res.riskPct, `${sex}/${region}`).toBe(table[sex][region]);
      }
    }
  });

  it('возраст 39 → unavailable (ниже 40); 40 и 69 считаются; 70 → SCORE2-OP (нужен флаг диабета)', () => {
    const age39 = computeScore2({ ...example, sex: 'male', region: 'low', age: 39 });
    expect(age39.status).toBe('unavailable');
    if (age39.status === 'unavailable') {
      expect(age39.missing).toEqual([]);
      expect(age39.reason).toContain('40–69');
      expect(age39.reason).toContain('SCORE2-OP');
    }

    // 70+ — SCORE2-OP: диабет становится предиктором модели, без явного флага — «нет данных».
    const age70NoFlag = computeScore2({ ...example, sex: 'male', region: 'low', age: 70 });
    expect(age70NoFlag.status).toBe('unavailable');
    if (age70NoFlag.status === 'unavailable') {
      expect(age70NoFlag.missing).toEqual(['диабет (да/нет)']);
    }
    const age70 = computeScore2({ ...example, sex: 'male', region: 'low', age: 70, diabetes: false });
    expect(age70.status).toBe('ok');

    const age69 = computeScore2({ ...example, sex: 'male', region: 'low', age: 69 });
    expect(age69.status).toBe('ok');
    if (age69.status === 'ok') {
      expect(Number.isFinite(age69.riskPct)).toBe(true);
      expect(age69.category).toBe('very_high');
    }
    expect(computeScore2({ ...example, sex: 'male', region: 'low', age: 40 }).status).toBe('ok');
  });

  it('без входов → unavailable, missing: русские подписи всех 7 полей в фиксированном порядке', () => {
    const res = computeScore2({});
    expect(res.status).toBe('unavailable');
    if (res.status === 'unavailable') {
      expect(res.missing).toEqual([
        'возраст 40 и старше',
        'пол',
        'статус курения',
        'САД',
        'общий холестерин (ОХС)',
        'ЛПВП',
        'регион риска SCORE2',
      ]);
      expect(res.reason).toContain('нет данных');
      for (const label of res.missing) expect(res.reason).toContain(label);
    }
  });

  it('частичные пропуски: регион / курение / пол / САД / ОХС / ЛПВП', () => {
    const cases: Array<[Parameters<typeof computeScore2>[0], string]> = [
      [{ ...example, sex: 'male' }, 'регион риска SCORE2'],
      [{ age: 50, sex: 'male', sbp: 140, totalChol: 5.5, hdl: 1.3, region: 'low' }, 'статус курения'],
      [{ age: 50, smoker: true, sbp: 140, totalChol: 5.5, hdl: 1.3, region: 'low' }, 'пол'],
      [{ age: 50, sex: 'male', smoker: true, totalChol: 5.5, hdl: 1.3, region: 'low' }, 'САД'],
      [{ age: 50, sex: 'male', smoker: true, sbp: 140, hdl: 1.3, region: 'low' }, 'общий холестерин (ОХС)'],
      [{ age: 50, sex: 'male', smoker: true, sbp: 140, totalChol: 5.5, region: 'low' }, 'ЛПВП'],
    ];
    for (const [input, label] of cases) {
      const res = computeScore2(input);
      expect(res.status, label).toBe('unavailable');
      if (res.status === 'unavailable') {
        expect(res.missing, label).toEqual([label]);
        expect(res.reason, label).toContain(label);
      }
    }
  });

  it('САД вне 60–260 → unavailable с причиной; границы 60 и 260 считаются', () => {
    for (const sbp of [59, 261, 0, -120]) {
      const res = computeScore2({ ...example, sex: 'male', region: 'low', sbp });
      expect(res.status, String(sbp)).toBe('unavailable');
      if (res.status === 'unavailable') {
        expect(res.missing, String(sbp)).toEqual([]);
        expect(res.reason, String(sbp)).toContain('САД');
        expect(res.reason, String(sbp)).toContain('60–260');
      }
    }
    for (const sbp of [60, 260]) {
      expect(computeScore2({ ...example, sex: 'male', region: 'low', sbp }).status, String(sbp)).toBe('ok');
    }
  });

  it('ОХС/ЛПВП: нечисловые или ≤0 → missing; ОХС ≤ ЛПВП → unavailable с причиной', () => {
    const invalidCases: Array<[Parameters<typeof computeScore2>[0], string]> = [
      [{ ...example, sex: 'male', region: 'low', totalChol: 0 }, 'общий холестерин (ОХС)'],
      [{ ...example, sex: 'male', region: 'low', totalChol: -3 }, 'общий холестерин (ОХС)'],
      [{ ...example, sex: 'male', region: 'low', totalChol: Number.NaN }, 'общий холестерин (ОХС)'],
      [{ ...example, sex: 'male', region: 'low', hdl: -1 }, 'ЛПВП'],
      [{ ...example, sex: 'male', region: 'low', hdl: Number.POSITIVE_INFINITY }, 'ЛПВП'],
    ];
    for (const [input, label] of invalidCases) {
      const res = computeScore2(input);
      expect(res.status, label).toBe('unavailable');
      if (res.status === 'unavailable') expect(res.missing, label).toEqual([label]);
    }

    for (const [totalChol, hdl] of [
      [1.3, 1.3],
      [1.0, 1.3],
      [5.5, 5.5],
    ]) {
      const res = computeScore2({ ...example, sex: 'male', region: 'low', totalChol, hdl });
      expect(res.status, `${totalChol}/${hdl}`).toBe('unavailable');
      if (res.status === 'unavailable') {
        expect(res.missing, `${totalChol}/${hdl}`).toEqual([]);
        expect(res.reason, `${totalChol}/${hdl}`).toContain('ОХС');
        expect(res.reason, `${totalChol}/${hdl}`).toContain('ЛПВП');
      }
    }
  });

  it('никогда не возвращает NaN/Infinity (включая крайние и битые входы)', () => {
    const inputs: Array<Parameters<typeof computeScore2>[0]> = [
      { ...example, sex: 'male', region: 'low', age: 69, sbp: 260, totalChol: 50, hdl: 0.1 },
      { ...example, sex: 'female', region: 'very_high', age: 40, sbp: 60, totalChol: 0.2, hdl: 0.1 },
      { ...example, sex: 'male', region: 'high', age: 55, sbp: 120, totalChol: 1000, hdl: 0.5 },
      { ...example, sex: 'female', region: 'moderate', age: 65, sbp: 200, totalChol: 3, hdl: 2.9 },
      {
        age: Number.NaN,
        sex: 'male',
        smoker: false,
        sbp: Number.NaN,
        totalChol: Number.NaN,
        hdl: Number.NaN,
        region: 'low',
      },
    ];
    for (const input of inputs) {
      const res = computeScore2(input);
      expect(JSON.stringify(res)).not.toMatch(/NaN|Infinity/);
      if (res.status === 'ok') {
        expect(Number.isFinite(res.riskPct)).toBe(true);
        expect(res.riskPct).toBeGreaterThan(0);
        expect(res.riskPct).toBeLessThanOrEqual(100);
      } else {
        expect(Array.isArray(res.missing)).toBe(true);
        expect(res.reason.length).toBeGreaterThan(0);
        expect(res.reason).not.toMatch(/NaN|Infinity/);
      }
    }
  });

  it('classifyScore2Category: границы ESC 2021 (низкий–умеренный / высокий / очень высокий)', () => {
    // 50–69 лет: <5% низкий–умеренный, 5–<10% высокий, ≥10% очень высокий.
    expect(classifyScore2Category(50, 4.9)).toBe('low_to_moderate');
    expect(classifyScore2Category(50, 5.0)).toBe('high');
    expect(classifyScore2Category(50, 9.9)).toBe('high');
    expect(classifyScore2Category(50, 10.0)).toBe('very_high');
    expect(classifyScore2Category(69, 5.0)).toBe('high');
    // <50 лет: <2.5% низкий–умеренный, 2.5–<7.5% высокий, ≥7.5% очень высокий.
    expect(classifyScore2Category(49, 2.4)).toBe('low_to_moderate');
    expect(classifyScore2Category(49, 2.5)).toBe('high');
    expect(classifyScore2Category(49, 7.4)).toBe('high');
    expect(classifyScore2Category(49, 7.5)).toBe('very_high');
    expect(classifyScore2Category(40, 2.5)).toBe('high');
  });

  it('границы категорий через computeScore2: 4.9 vs 5.0 (50 лет) и 7.4 vs 7.5 (<50 лет)', () => {
    // 50 лет, ♂, low, не курит: 4.9% → низкий–умеренный; 5.0% → высокий.
    expect(
      computeScore2({ age: 50, sex: 'male', smoker: false, sbp: 160, totalChol: 6.0, hdl: 1.2, region: 'low' }),
    ).toEqual({ status: 'ok', riskPct: 4.9, category: 'low_to_moderate' });
    expect(
      computeScore2({ age: 50, sex: 'male', smoker: false, sbp: 140, totalChol: 7.0, hdl: 1.0, region: 'low' }),
    ).toEqual({ status: 'ok', riskPct: 5.0, category: 'high' });
    // 49 лет, ♂, low, курит: 7.4% → высокий; 7.5% → очень высокий.
    expect(
      computeScore2({ age: 49, sex: 'male', smoker: true, sbp: 150, totalChol: 6.5, hdl: 1.3, region: 'low' }),
    ).toEqual({ status: 'ok', riskPct: 7.4, category: 'high' });
    expect(
      computeScore2({ age: 49, sex: 'male', smoker: true, sbp: 140, totalChol: 7.0, hdl: 1.2, region: 'low' }),
    ).toEqual({ status: 'ok', riskPct: 7.5, category: 'very_high' });
  });
});

describe('clinical-risk-scores: cvd + SCORE2 (интеграция)', () => {
  const score2Labs: Lab[] = [
    { code: 'CHOL', value: 5.5, unit: 'mmol/L' },
    { code: 'HDL', value: 1.3, unit: 'mmol/L' },
  ];
  const normalFactorLabs: Lab[] = [
    { code: 'CHOL', value: 5.5, unit: 'mmol/L' },
    { code: 'LDL', value: 2.5, unit: 'mmol/L' },
    { code: 'HDL', value: 1.3, unit: 'mmol/L' },
    { code: 'TG', value: 1.0, unit: 'mmol/L' },
    { code: 'GLU', value: 5.0, unit: 'mmol/L' },
    { code: 'HbA1c', value: 5.2, unit: '%' },
  ];
  // Низкий риск для ♀ 40 лет: CHOL 4.0, HDL 1.6, САД 110, не курит, регион low → 0.5%.
  const lowBase = { age: 40, sex: 'female' as const, smoker: false, sbp: 110, score2Region: 'low' as const };
  const lowLabs: Lab[] = [
    { code: 'CHOL', value: 4.0, unit: 'mmol/L' },
    { code: 'LDL', value: 2.5, unit: 'mmol/L' },
    { code: 'HDL', value: 1.6, unit: 'mmol/L' },
    { code: 'TG', value: 1.0, unit: 'mmol/L' },
    { code: 'GLU', value: 5.0, unit: 'mmol/L' },
    { code: 'HbA1c', value: 5.2, unit: '%' },
  ];

  it('рабочий пример ♂ 50 low: value «SCORE2 5.9% · высокий риск», входы + оговорка, статус attention', () => {
    const cvd = blockOf(run(score2Labs, { age: 50, sex: 'male', smoker: true, sbp: 140, score2Region: 'low' }), 'cvd');
    expect(cvd.value).toBe('SCORE2 5.9% · высокий риск');
    expect(cvd.value?.startsWith('SCORE2 5.9%')).toBe(true);
    expect(cvd.value).toContain('высокий риск');
    // Факторы: только ЛПВП в норме, остальные не измерены → unknown уступает SCORE2 (high → attention).
    expect(cvd.status).toBe('attention');

    const details = cvd.details.join('\n');
    expect(details).toContain('Входные данные SCORE2');
    expect(details).toContain('возраст 50');
    expect(details).toContain('пол ♂');
    expect(details).toContain('курение да');
    expect(details).toContain('САД 140 мм рт. ст.');
    expect(details).toContain('ОХС 5.5 ммоль/л');
    expect(details).toContain('ЛПВП 1.3 ммоль/л');
    expect(details).toContain('регион риска низкий');
    expect(details).toContain('SCORE2 — популяционная оценка ESC 2021');
    expect(details).toContain('не валидирована у пользователей ААС');
    expect(details).toContain('применима к 40–69 годам без ССЗ и диабета');
    expect(details).toContain('PREVENT не рассчитан: нет данных (');
    expect(details).not.toContain('SCORE2/PREVENT не рассчитаны');
    expect(details).not.toContain('SCORE2 не рассчитан:');

    expect(cvd.summary).toContain(
      'SCORE2: 5.9% (высокий риск; не валидирована у пользователей ААС); PREVENT не рассчитан.',
    );
    expect(cvd.summary).not.toContain('SCORE2/PREVENT не рассчитаны');
  });

  it('♀ 50 very_high → «SCORE2 13.7% · очень высокий риск» (high); ♀ 50 low → «SCORE2 4.2% · низкий–умеренный риск» (статус unknown при неполных факторах)', () => {
    const femaleVeryHigh = blockOf(
      run(score2Labs, { age: 50, sex: 'female', smoker: true, sbp: 140, score2Region: 'very_high' }),
      'cvd',
    );
    expect(femaleVeryHigh.value).toBe('SCORE2 13.7% · очень высокий риск');
    expect(femaleVeryHigh.status).toBe('high');

    const femaleLow = blockOf(
      run(score2Labs, { age: 50, sex: 'female', smoker: true, sbp: 140, score2Region: 'low' }),
      'cvd',
    );
    expect(femaleLow.value).toBe('SCORE2 4.2% · низкий–умеренный риск');
    // Частичные факторы (unknown): низкий–умеренный SCORE2 не делает блок «в норме».
    expect(femaleLow.status).toBe('unknown');
  });

  it('♂ 50 very_high → «SCORE2 14.0% · очень высокий риск» (high)', () => {
    const cvd = blockOf(
      run(score2Labs, { age: 50, sex: 'male', smoker: true, sbp: 140, score2Region: 'very_high' }),
      'cvd',
    );
    expect(cvd.value).toBe('SCORE2 14.0% · очень высокий риск');
    expect(cvd.status).toBe('high');
  });

  it('статус: все 5 нормальных факторов + SCORE2 низкий–умеренный → ok; высокий → attention; очень высокий → high', () => {
    const low = blockOf(run(lowLabs, lowBase), 'cvd');
    expect(low.value).toBe('SCORE2 0.5% · низкий–умеренный риск');
    expect(low.status).toBe('ok');
    expect(low.summary).toContain(
      'SCORE2: 0.5% (низкий–умеренный риск; не валидирована у пользователей ААС); PREVENT не рассчитан.',
    );

    const moderate = blockOf(
      run(normalFactorLabs, { age: 50, sex: 'male', smoker: true, sbp: 140, score2Region: 'low' }),
      'cvd',
    );
    expect(moderate.value).toBe('SCORE2 5.9% · высокий риск');
    expect(moderate.status).toBe('attention');

    const high = blockOf(
      run(normalFactorLabs, { age: 50, sex: 'male', smoker: true, sbp: 140, score2Region: 'very_high' }),
      'cvd',
    );
    expect(high.value).toBe('SCORE2 14.0% · очень высокий риск');
    expect(high.status).toBe('high');
  });

  it('статус: факторы attention/high не понижаются при SCORE2 низкий–умеренный (max)', () => {
    const replaceLdl = (value: number): Lab[] => [
      ...lowLabs.filter((l) => l.code !== 'LDL'),
      { code: 'LDL', value, unit: 'mmol/L' },
    ];
    const attention = blockOf(run(replaceLdl(3.5), lowBase), 'cvd');
    expect(attention.value).toBe('SCORE2 0.5% · низкий–умеренный риск');
    expect(attention.status).toBe('attention');

    const high = blockOf(run(replaceLdl(4.2), lowBase), 'cvd');
    expect(high.value).toBe('SCORE2 0.5% · низкий–умеренный риск');
    expect(high.status).toBe('high');
  });

  it('CHOL/ЛПВП в мг/дл пересчитываются каноном (212.7 / 50.3 мг/дл ≈ 5.5 / 1.3 ммоль/л) → 5.9%', () => {
    const cvd = blockOf(
      run(
        [
          { code: 'CHOL', value: 212.7, unit: 'mg/dL' },
          { code: 'HDL', value: 50.3, unit: 'mg/dL' },
        ],
        { age: 50, sex: 'male', smoker: true, sbp: 140, score2Region: 'low' },
      ),
      'cvd',
    );
    expect(cvd.value).toBe('SCORE2 5.9% · высокий риск');
    expect(cvd.status).toBe('attention');
  });

  it('SCORE2 не рассчитан (нет курения/САД/региона/ОХС/ЛПВП): прежний текст и статус + строка причины', () => {
    const cvd = blockOf(run([], { age: 50, sex: 'male' }), 'cvd');
    expect(cvd.value).toBe('SCORE2/PREVENT: нет данных');
    expect(cvd.status).toBe('unknown');
    expect(cvd.summary).toContain('SCORE2/PREVENT не рассчитаны.');

    const details = cvd.details.join('\n');
    expect(details).toContain('SCORE2 не рассчитан: нет данных (');
    expect(details).toContain('статус курения');
    expect(details).toContain('САД');
    expect(details).toContain('общий холестерин (ОХС)');
    expect(details).toContain('ЛПВП');
    expect(details).toContain('регион риска SCORE2');
    // Возраст и пол заданы — их в строке причины нет.
    const reasonLine = cvd.details.find((d) => d.startsWith('SCORE2 не рассчитан:')) ?? '';
    expect(reasonLine).toBe(
      'SCORE2 не рассчитан: нет данных (статус курения, САД, общий холестерин (ОХС), ЛПВП, регион риска SCORE2).',
    );
  });

  it('возраст 70 → SCORE2-OP (нет флага диабета → причина); возраст 30 → вне диапазона 40–69/70+', () => {
    const age70 = blockOf(
      run(score2Labs, { age: 70, sex: 'male', smoker: true, sbp: 140, score2Region: 'low' }),
      'cvd',
    );
    expect(age70.value).toBe('SCORE2/PREVENT: нет данных');
    expect(age70.status).toBe('unknown');
    expect(age70.summary).toContain('SCORE2/PREVENT не рассчитаны.');
    expect(age70.details.join('\n')).toContain('SCORE2-OP не рассчитан: нет данных (диабет (да/нет)).');

    const age30 = blockOf(
      run(score2Labs, { age: 30, sex: 'male', smoker: true, sbp: 140, score2Region: 'low' }),
      'cvd',
    );
    expect(age30.value).toBe('SCORE2/PREVENT: нет данных');
    expect(age30.details.join('\n')).toContain(
      'SCORE2 не рассчитан: возраст 30 — SCORE2 применим к возрасту 40–69 лет, SCORE2-OP — 70 лет и старше.',
    );
  });

  it('САД 300 → причина вне диапазона 60–260, без процента в value', () => {
    const cvd = blockOf(run(score2Labs, { age: 50, sex: 'male', smoker: true, sbp: 300, score2Region: 'low' }), 'cvd');
    expect(cvd.value).toBe('SCORE2/PREVENT: нет данных');
    expect(cvd.value).not.toContain('%');
    expect(cvd.details.join('\n')).toContain(
      'SCORE2 не рассчитан: САД 300 мм рт. ст. вне допустимого диапазона 60–260.',
    );
  });

  it('факторы в норме, но нет данных для SCORE2 → статус по факторам остаётся ok', () => {
    const cvd = blockOf(run(normalFactorLabs, { age: 50, sex: 'male' }), 'cvd');
    expect(cvd.value).toBe('SCORE2/PREVENT: нет данных');
    expect(cvd.status).toBe('ok');
    expect(cvd.summary).toContain('факторы ССЗ-риска по канону в пределах нормы');
    expect(cvd.summary).toContain('SCORE2/PREVENT не рассчитаны.');
    const details = cvd.details.join('\n');
    expect(details).toContain('SCORE2 не рассчитан: нет данных (');
    expect(details).toContain('статус курения');
    expect(details).toContain('САД');
    expect(details).toContain('регион риска SCORE2');
    expect(details).not.toContain('общий холестерин (ОХС)');
  });

  it('CVD_EVIDENCE: строка рекомендаций ESC 2021 (PMID 34458905, DOI 10.1093/eurheartj/ehab484) + прежние SCORE2/PREVENT', () => {
    const ev = blockOf(run([]), 'cvd').evidence.join('\n');
    expect(ev).toContain(
      '2021 ESC Guidelines on cardiovascular disease prevention in clinical practice. Eur Heart J 2021;42:3227-3337. PMID 34458905. DOI 10.1093/eurheartj/ehab484 — категории риска SCORE2.',
    );
    expect(ev).toContain('PMID 34120177');
    expect(ev).toContain('PMID 37947094');
  });
});

describe('clinical-risk-scores: SCORE2 — критерии исключения, архивные анализы, источники', () => {
  const example = {
    age: 50,
    sex: 'male' as const,
    smoker: true,
    sbp: 140,
    totalChol: 5.5,
    hdl: 1.3,
    region: 'low' as const,
  };
  const fullLabs: Lab[] = [
    { code: 'CHOL', value: 5.5, unit: 'mmol/L' },
    { code: 'HDL', value: 1.3, unit: 'mmol/L' },
  ];

  it('диабет → SCORE2 не применима (отдельная модель SCORE2-Diabetes), в блоке cvd — строка SCORE2-Diabetes', () => {
    const res = computeScore2({ ...example, diabetes: true });
    expect(res.status).toBe('unavailable');
    if (res.status === 'unavailable') {
      expect(res.missing).toEqual([]);
      expect(res.reason).toContain('диабете');
      expect(res.reason).toContain('SCORE2-Diabetes');
    }
    const cvd = blockOf(
      run(fullLabs, {
        age: 50,
        sex: 'male',
        smoker: true,
        sbp: 140,
        score2Region: 'low',
        diabetes: true,
      }),
      'cvd',
    );
    expect(cvd.value).toBe('SCORE2/PREVENT: нет данных');
    expect(cvd.details.join('\n')).toContain(
      'SCORE2-Diabetes не рассчитана: нет данных (возраст диагностики диабета, HbA1c, eGFR).',
    );
  });

  it('установленные ССЗ → unavailable с причиной (модель первичной профилактики)', () => {
    const res = computeScore2({ ...example, establishedCvd: true });
    expect(res.status).toBe('unavailable');
    if (res.status === 'unavailable') {
      expect(res.reason).toContain('установленных ССЗ');
      expect(res.reason).toContain('первичной профилактики');
    }
    const cvd = blockOf(
      run(fullLabs, {
        age: 50,
        sex: 'male',
        smoker: true,
        sbp: 140,
        score2Region: 'low',
        establishedCvd: true,
      }),
      'cvd',
    );
    expect(cvd.value).toBe('SCORE2/PREVENT: нет данных');
    expect(cvd.details.join('\n')).toContain(
      'SCORE2 не рассчитан: SCORE2/SCORE2-OP не применимы при установленных ССЗ',
    );
  });

  it('архивная запись анализа (archived: true) не участвует в расчёте', () => {
    const archivedNewer: Lab[] = [
      { code: 'CHOL', value: 7.9, unit: 'mmol/L', date: '2026-12-20', archived: true },
      { code: 'HDL', value: 0.7, unit: 'mmol/L', date: '2026-12-20', archived: true },
      { code: 'CHOL', value: 5.5, unit: 'mmol/L', date: '2026-01-10' },
      { code: 'HDL', value: 1.3, unit: 'mmol/L', date: '2026-01-10' },
    ];
    const cvd = blockOf(
      run(archivedNewer, { age: 50, sex: 'male', smoker: true, sbp: 140, score2Region: 'low' }),
      'cvd',
    );
    expect(cvd.value).toBe('SCORE2 5.9% · высокий риск');

    // Только архивные записи → данных нет, SCORE2 не рассчитан.
    const onlyArchived: Lab[] = [
      { code: 'CHOL', value: 5.5, unit: 'mmol/L', date: '2026-12-20', archived: true },
      { code: 'HDL', value: 1.3, unit: 'mmol/L', date: '2026-12-20', archived: true },
    ];
    const empty = blockOf(
      run(onlyArchived, { age: 50, sex: 'male', smoker: true, sbp: 140, score2Region: 'low' }),
      'cvd',
    );
    expect(empty.value).toBe('SCORE2/PREVENT: нет данных');
  });

  it('некорректные типы входа в рантайме (регион/курение/пол) → unavailable, не падение', () => {
    const badRegion = computeScore2({ ...example, region: 'bogus' as unknown as 'low' });
    expect(badRegion.status).toBe('unavailable');
    if (badRegion.status === 'unavailable') expect(badRegion.reason).toContain('регион риска SCORE2');
    const badSmoker = computeScore2({ ...example, smoker: 'yes' as unknown as boolean });
    expect(badSmoker.status).toBe('unavailable');
    if (badSmoker.status === 'unavailable') expect(badSmoker.reason).toContain('статус курения');
    const badSex = computeScore2({ ...example, sex: 'other' as unknown as 'male' });
    expect(badSex.status).toBe('unavailable');
  });

  it('CLINICAL_RISK_SOURCES содержит ESC 2021 guideline (PMID 34458905) и SCORE2-OP (PMID 34120185)', () => {
    const joined = CLINICAL_RISK_SOURCES.join('\n');
    expect(joined).toContain('34458905');
    expect(joined).toContain('10.1093/eurheartj/ehab484');
    expect(joined).toContain('34120185');
    expect(joined).toContain('10.1093/eurheartj/ehab312');
    expect(joined).toContain('категории риска SCORE2');
  });

  it('SCORE2_CATEGORY_LABEL: названия категорий по ESC 2021', () => {
    expect(SCORE2_CATEGORY_LABEL).toEqual({
      low_to_moderate: 'низкий–умеренный риск',
      high: 'высокий риск',
      very_high: 'очень высокий риск',
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// SCORE2-OP (70+): SCORE2-OP working group, Eur Heart J 2021;42(25):2455-2467,
// PMID 34120185, DOI 10.1093/eurheartj/ehab312 (Supplementary Methods Table 3);
// сверено с dvicencio/RiskScorescvd 0.4.0 (MIT) — 10 примеров.
// ─────────────────────────────────────────────────────────────────────────────

describe('clinical-risk-scores: SCORE2-OP (70+, диабет — предиктор)', () => {
  const cases: Array<[Score2Region, 'male' | 'female', boolean, number, number, number, number, Score2Category]> = [
    ['low', 'male', true, 140, 5.5, 1.3, 18.6, 'very_high'],
    ['low', 'female', true, 140, 5.5, 1.3, 15.2, 'very_high'],
    ['low', 'male', false, 140, 5.5, 1.3, 13.3, 'high'],
    ['low', 'female', false, 110, 5, 2, 6.1, 'low_to_moderate'],
    ['moderate', 'male', true, 140, 5.5, 1.3, 23.9, 'very_high'],
    ['moderate', 'female', true, 140, 5.5, 1.3, 20.0, 'very_high'],
    ['high', 'male', true, 140, 6, 1.3, 29.2, 'very_high'],
    ['high', 'female', true, 110, 5, 2, 19.0, 'very_high'],
    ['very_high', 'male', true, 140, 6, 1.3, 40.8, 'very_high'],
    ['very_high', 'female', true, 140, 6, 1.3, 46.2, 'very_high'],
  ];

  it('10 примеров Supplementary Methods Table 3 / ESC-калькулятора (75 лет)', () => {
    for (const [region, sex, smoker, sbp, totalChol, hdl, expected, category] of cases) {
      const res = computeScore2({ age: 75, sex, smoker, sbp, totalChol, hdl, region, diabetes: false });
      expect(res.status, `${region}/${sex}`).toBe('ok');
      if (res.status !== 'ok') throw new Error('unreachable');
      expect(res.riskPct, `${region}/${sex}`).toBe(expected);
      expect(res.category, `${region}/${sex}`).toBe(category);
    }
  });

  it('диабет в 75 лет — предиктор SCORE2-OP (риск выше), а в 50 лет — критерий исключения SCORE2', () => {
    const base = {
      age: 75,
      sex: 'male' as const,
      smoker: true,
      sbp: 140,
      totalChol: 5.5,
      hdl: 1.3,
      region: 'low' as const,
    };
    const noDm = computeScore2({ ...base, diabetes: false });
    const dm = computeScore2({ ...base, diabetes: true });
    expect(noDm.status).toBe('ok');
    expect(dm.status).toBe('ok');
    if (noDm.status === 'ok' && dm.status === 'ok') expect(dm.riskPct).toBeGreaterThan(noDm.riskPct);

    const youngDm = computeScore2({ ...base, age: 50, diabetes: true });
    expect(youngDm.status).toBe('unavailable');
    if (youngDm.status === 'unavailable') expect(youngDm.reason).toContain('SCORE2-Diabetes');
  });

  it('classifyScore2Category: 70+ границы 7.5 / 15 (ESC 2021)', () => {
    expect(classifyScore2Category(70, 7.4)).toBe('low_to_moderate');
    expect(classifyScore2Category(70, 7.5)).toBe('high');
    expect(classifyScore2Category(70, 14.9)).toBe('high');
    expect(classifyScore2Category(70, 15.0)).toBe('very_high');
    expect(classifyScore2Category(89, 7.5)).toBe('high');
  });

  it('интеграция: 75 ♂ low, курит, САД 140, ОХС 5.5, ЛПВП 1.3, диабет false → «SCORE2-OP 18.6% · очень высокий риск», статус high', () => {
    const cvd = blockOf(
      run(
        [
          { code: 'CHOL', value: 5.5, unit: 'mmol/L' },
          { code: 'HDL', value: 1.3, unit: 'mmol/L' },
        ],
        { age: 75, sex: 'male', smoker: true, sbp: 140, score2Region: 'low', diabetes: false },
      ),
      'cvd',
    );
    expect(cvd.value).toBe('SCORE2-OP 18.6% · очень высокий риск');
    expect(cvd.status).toBe('high');
    const details = cvd.details.join('\n');
    expect(details).toContain('Входные данные SCORE2-OP:');
    expect(details).toContain('диабет нет');
    expect(details).toContain('SCORE2-OP — популяционная оценка ESC 2021 для 70 лет и старше');
    expect(cvd.summary).toContain('SCORE2-OP: 18.6% (очень высокий риск; не валидирована у пользователей ААС)');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// PREVENT (AHA 2023/2024): Circulation 2023;148(24):1982-2004 (PMID 37947094),
// Circulation 2024;149(6):430-449 (PMID 37947085); коэффициенты сверены с
// preventr 0.12.2 (MIT) и её тестовыми значениями total CVD 10y/30y.
// ─────────────────────────────────────────────────────────────────────────────

describe('clinical-risk-scores: PREVENT (10 и 30 лет, общее ССЗ)', () => {
  // Входы теста preventr `estimate_risk_partial`: 50 лет, САД 160 (на терапии),
  // ОХС 200 мг/дл = 5.172 ммоль/л, ЛПВП 45 мг/дл = 1.1637 ммоль/л, без статинов,
  // диабет, не курит, eGFR 90, ИМТ 35.
  const base = {
    age: 50,
    sbp: 160,
    bpTreat: true,
    totalCholMmol: 200 * 0.02586,
    hdlMmol: 45 * 0.02586,
    statin: false,
    diabetes: true,
    smoking: false,
    egfr: 90,
    bmi: 35,
  };

  it('валидационные значения preventr: base / +HbA1c / +UACR / full (♀ и ♂; 10 и 30 лет)', () => {
    const expected: Array<
      ['male' | 'female', Partial<typeof base>, 'base' | 'hba1c' | 'uacr' | 'full', number, number]
    > = [
      ['female', {}, 'base', 14.7, 53.0],
      ['female', { hba1cPct: 9.2 }, 'hba1c', 18.1, 55.7],
      ['female', { uacrMgG: 92 }, 'uacr', 18.1, 56.5],
      ['female', { hba1cPct: 9.2, uacrMgG: 92, sdiDecile: 3 }, 'full', 18.1, 53.9],
      ['male', {}, 'base', 16.3, 51.4],
      ['male', { hba1cPct: 9.2 }, 'hba1c', 18.5, 52.5],
      ['male', { uacrMgG: 92 }, 'uacr', 19.5, 53.5],
      ['male', { hba1cPct: 9.2, uacrMgG: 92, sdiDecile: 3 }, 'full', 18.5, 50.9],
    ];
    for (const [sex, extra, model, r10, r30] of expected) {
      const res = computePrevent({ ...base, sex, ...extra });
      expect(res.status, `${sex}/${model}`).toBe('ok');
      if (res.status !== 'ok') throw new Error('unreachable');
      expect(res.model, `${sex}/${model}`).toBe(model);
      expect(res.risk10Pct, `${sex}/${model}`).toBe(r10);
      expect(res.risk30Pct, `${sex}/${model}`).toBe(r30);
    }
  });

  it('оба маркера без SDI → full с членом «Missing SDI»; маркеры вне диапазона игнорируются (base)', () => {
    const fullNoSdi = computePrevent({ ...base, sex: 'female', hba1cPct: 9.2, uacrMgG: 92 });
    expect(fullNoSdi.status).toBe('ok');
    if (fullNoSdi.status === 'ok') {
      expect(fullNoSdi.model).toBe('full');
      expect(fullNoSdi.risk10Pct).toBe(20.9);
      expect(fullNoSdi.risk30Pct).toBe(57.8);
    }
    const ignored = computePrevent({ ...base, sex: 'female', hba1cPct: 20, uacrMgG: 0 });
    expect(ignored.status).toBe('ok');
    if (ignored.status === 'ok') expect(ignored.model).toBe('base');
  });

  it('вне диапазонов 30–79 лет и входов — unavailable с причиной; пропуски — списком', () => {
    const young = computePrevent({ ...base, age: 29, sex: 'female' });
    expect(young.status).toBe('unavailable');
    if (young.status === 'unavailable') {
      expect(young.missing).toEqual([]);
      expect(young.reason).toContain('30–79');
    }
    const old = computePrevent({ ...base, age: 80, sex: 'female' });
    expect(old.status).toBe('unavailable');
    if (old.status === 'unavailable') expect(old.reason).toContain('30–79');

    const sbpBad = computePrevent({ ...base, sbp: 181, sex: 'female' });
    expect(sbpBad.status).toBe('unavailable');
    if (sbpBad.status === 'unavailable') expect(sbpBad.reason).toContain('90–180');

    const empty = computePrevent({});
    expect(empty.status).toBe('unavailable');
    if (empty.status === 'unavailable') {
      expect(empty.missing).toEqual([
        'возраст 30–79',
        'пол',
        'САД',
        'терапия АГ',
        'общий холестерин (ОХС)',
        'ЛПВП',
        'статины',
        'диабет',
        'статус курения',
        'eGFR',
        'ИМТ',
      ]);
    }

    const badLipids = computePrevent({ ...base, sex: 'female', totalCholMmol: 1.0, hdlMmol: 1.2 });
    expect(badLipids.status).toBe('unavailable');
    if (badLipids.status === 'unavailable') expect(badLipids.reason).toContain('ОХС');
  });

  it('интеграция: 55 ♂ без ССЗ-шкал, но с полными входами PREVENT → value «PREVENT 10 лет …», детали и статус по факторам', () => {
    const labs: Lab[] = [
      { code: 'CHOL', value: 5.0, unit: 'mmol/L' },
      { code: 'HDL', value: 1.2, unit: 'mmol/L' },
      { code: 'EGFR', value: 90, unit: 'mL/min' },
    ];
    const cvd = blockOf(
      run(labs, {
        age: 55,
        sex: 'male',
        smoker: false,
        sbp: 130,
        diabetes: false,
        bmi: 25,
        bpTreat: false,
        statin: false,
      }),
      'cvd',
    );
    expect(cvd.value).toBe('PREVENT 10 лет 4.8% · 30 лет 25.2%');
    const details = cvd.details.join('\n');
    expect(details).toContain('PREVENT (базовая): 10-летний риск общего ССЗ 4.8%, 30-летний — 25.2%.');
    expect(details).toContain('терапия АГ нет');
    expect(details).toContain('eGFR 90 мл/мин/1.73 м²');
    expect(details).toContain('ИМТ 25 кг/м²');
    expect(details).toContain('PREVENT — популяционная оценка AHA 2023/2024');
    // SCORE2 без региона/статуса курения не рассчитан; статус — по факторам (ЛПВП в норме, остальные — нет данных).
    expect(cvd.status).toBe('unknown');
    expect(cvd.summary).toContain(
      'SCORE2 не рассчитана; PREVENT: 10 лет 4.8%, 30 лет 25.2% (не валидирована у пользователей ААС).',
    );
  });

  it('интеграция: SCORE2 и PREVENT одновременно; HbA1c и UACR расширяют модель до full', () => {
    const labs: Lab[] = [
      { code: 'CHOL', value: 5.5, unit: 'mmol/L' },
      { code: 'LDL', value: 2.5, unit: 'mmol/L' },
      { code: 'HDL', value: 1.3, unit: 'mmol/L' },
      { code: 'TG', value: 1.0, unit: 'mmol/L' },
      { code: 'GLU', value: 5.0, unit: 'mmol/L' },
      { code: 'HbA1c', value: 5.2, unit: '%' },
      { code: 'EGFR', value: 100, unit: 'mL/min' },
      { code: 'UACR', value: 10, unit: 'мг/г' },
    ];
    const cvd = blockOf(
      run(labs, {
        age: 50,
        sex: 'male',
        smoker: true,
        sbp: 140,
        score2Region: 'low',
        diabetes: false,
        bmi: 26,
        bpTreat: false,
        statin: false,
      }),
      'cvd',
    );
    expect(cvd.value).toBe('SCORE2 5.9% · высокий риск');
    expect(cvd.status).toBe('attention');
    const details = cvd.details.join('\n');
    expect(details).toContain('PREVENT (+HbA1c +UACR)');
    expect(details).toContain('10-летний риск общего ССЗ');
    expect(cvd.summary).toContain('SCORE2: 5.9% (высокий риск; не валидирована у пользователей ААС); PREVENT: 10 лет ');
  });

  it('CLINICAL_RISK_SOURCES и CVD_EVIDENCE: SCORE2-OP и PREVENT (PMID/DOI) без «не встроен»', () => {
    const src = CLINICAL_RISK_SOURCES.join('\n');
    expect(src).not.toMatch(/не встроен/i);
    expect(src).toContain('34120185');
    expect(src).toContain('37947094');
    expect(src).toContain('37947085');
    expect(src).toContain('10.1161/CIRCULATIONAHA.123.067626');
    const ev = blockOf(run([]), 'cvd').evidence.join('\n');
    expect(ev).toContain('PMID 34120185');
    expect(ev).toContain('PMID 37947085');
    expect(blockOf(run([]), 'cvd').details.join('\n')).not.toMatch(/не встроен/i);
  });

  it('установленные ССЗ → PREVENT не применим (причина), даже при полных входах', () => {
    const res = computePrevent({ ...base, sex: 'female', establishedCvd: true });
    expect(res.status).toBe('unavailable');
    if (res.status === 'unavailable') {
      expect(res.missing).toEqual([]);
      expect(res.reason).toContain('установленных ССЗ');
      expect(res.reason).toContain('первичной профилактики');
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// SCORE2-Diabetes (ESC 2023): Eur Heart J 2023;44(28):2544-2556 (PMID 37247330,
// DOI 10.1093/eurheartj/ehad260); категории — 2023 ESC Guidelines для СД
// (PMID 37622663, DOI 10.1093/eurheartj/ehad192); 16 значений из Structured
// Graphical Abstract статьи сверены с RiskScorescvd 0.4.0 (MIT).
// ─────────────────────────────────────────────────────────────────────────────

describe('clinical-risk-scores: SCORE2-Diabetes (40–69 лет, СД 2 типа)', () => {
  /** HbA1c в % (NGSP), соответствующая значению IFCC в ммоль/моль. */
  const hba1cPctFor = (mmolMol: number): number => 0.09148 * mmolMol + 2.152;
  const baseDm = {
    age: 60,
    sex: 'male' as const,
    smoker: false,
    sbp: 140,
    totalChol: 5.5,
    hdl: 1.3,
    diabetes: true,
    diabetesAge: 60,
    hba1cPct: hba1cPctFor(50),
    egfr: 90,
  };

  it('ngspToIfccMmolMol: IFCC–NGSP master equation (7.0% ≈ 53 ммоль/моль, 6.5% ≈ 48)', () => {
    expect(ngspToIfccMmolMol(0.09148 * 50 + 2.152)).toBeCloseTo(50, 9);
    expect(Math.round(ngspToIfccMmolMol(7.0))).toBe(53);
    expect(Math.round(ngspToIfccMmolMol(6.5))).toBe(48);
  });

  it('16 значений Structured Graphical Abstract: 4 региона × пол × 2 профиля', () => {
    const first = [
      ['low', 'male', 8.4, 'moderate'],
      ['low', 'female', 6.1, 'moderate'],
      ['moderate', 'male', 11.0, 'high'],
      ['moderate', 'female', 7.6, 'moderate'],
      ['high', 'male', 12.5, 'high'],
      ['high', 'female', 11.1, 'high'],
      ['very_high', 'male', 20.3, 'very_high'],
      ['very_high', 'female', 20.6, 'very_high'],
    ] as const;
    const second = [
      ['low', 'male', 12.9, 'high'],
      ['low', 'female', 9.8, 'moderate'],
      ['moderate', 'male', 17.2, 'high'],
      ['moderate', 'female', 12.7, 'high'],
      ['high', 'male', 21.0, 'very_high'],
      ['high', 'female', 20.4, 'very_high'],
      ['very_high', 'male', 31.2, 'very_high'],
      ['very_high', 'female', 34.0, 'very_high'],
    ] as const;
    for (const [region, sex, expected, category] of first) {
      const res = computeScore2Diabetes({ ...baseDm, region, sex });
      expect(res.status, `${region}/${sex}`).toBe('ok');
      if (res.status !== 'ok') throw new Error('unreachable');
      expect(res.riskPct, `${region}/${sex}`).toBe(expected);
      expect(res.category, `${region}/${sex}`).toBe(category);
    }
    for (const [region, sex, expected, category] of second) {
      const res = computeScore2Diabetes({
        ...baseDm,
        region,
        sex,
        diabetesAge: 50,
        hba1cPct: hba1cPctFor(70),
        egfr: 60,
      });
      expect(res.status, `${region}/${sex} #2`).toBe('ok');
      if (res.status !== 'ok') throw new Error('unreachable');
      expect(res.riskPct, `${region}/${sex} #2`).toBe(expected);
      expect(res.category, `${region}/${sex} #2`).toBe(category);
    }
  });

  it('категории 2023 ESC для СД: <5 низкий, 5–<10 умеренный, 10–<20 высокий, ≥20 очень высокий', () => {
    const cases: Array<[number, Score2DiabetesCategory]> = [
      [4.9, 'low'],
      [5.0, 'moderate'],
      [9.9, 'moderate'],
      [10.0, 'high'],
      [19.9, 'high'],
      [20.0, 'very_high'],
    ];
    for (const [pct, cat] of cases) expect(classifyScore2DiabetesCategory(pct), String(pct)).toBe(cat);
    expect(SCORE2_DM_CATEGORY_LABEL).toEqual({
      low: 'низкий риск',
      moderate: 'умеренный риск',
      high: 'высокий риск',
      very_high: 'очень высокий риск',
    });
  });

  it('исключения: без диабета, установленные ССЗ, возраст вне 40–69, диагностика позже текущего возраста', () => {
    const noDm = computeScore2Diabetes({ ...baseDm, region: 'low', diabetes: false });
    expect(noDm.status).toBe('unavailable');
    if (noDm.status === 'unavailable') expect(noDm.reason).toContain('только при сахарном диабете 2 типа');

    const cvd = computeScore2Diabetes({ ...baseDm, region: 'low', establishedCvd: true });
    expect(cvd.status).toBe('unavailable');
    if (cvd.status === 'unavailable') expect(cvd.reason).toContain('установленных ССЗ');

    for (const age of [39, 70]) {
      const res = computeScore2Diabetes({ ...baseDm, region: 'low', age });
      expect(res.status, String(age)).toBe('unavailable');
      if (res.status === 'unavailable') {
        expect(res.missing).toEqual([]);
        expect(res.reason).toContain('40–69');
      }
    }
    const badDmAge = computeScore2Diabetes({ ...baseDm, region: 'low', diabetesAge: 65 });
    expect(badDmAge.status).toBe('unavailable');
    if (badDmAge.status === 'unavailable') expect(badDmAge.reason).toContain('возраст диагностики диабета');
  });

  it('пропуски → missing списком; ОХС ≤ ЛПВП и HbA1c вне диапазона → причина', () => {
    const empty = computeScore2Diabetes({ diabetes: true });
    expect(empty.status).toBe('unavailable');
    if (empty.status === 'unavailable') {
      expect(empty.missing).toEqual([
        'возраст 40–69',
        'пол',
        'статус курения',
        'САД',
        'общий холестерин (ОХС)',
        'ЛПВП',
        'регион риска SCORE2',
        'возраст диагностики диабета',
        'HbA1c',
        'eGFR',
      ]);
      expect(empty.reason).toContain('нет данных');
    }
    const badLipids = computeScore2Diabetes({ ...baseDm, region: 'low', totalChol: 1.2, hdl: 1.3 });
    expect(badLipids.status).toBe('unavailable');
    if (badLipids.status === 'unavailable') expect(badLipids.reason).toContain('ЛПВП');
    const badHba1c = computeScore2Diabetes({ ...baseDm, region: 'low', hba1cPct: 2.0 });
    expect(badHba1c.status).toBe('unavailable');
    if (badHba1c.status === 'unavailable') expect(badHba1c.reason).toContain('HbA1c');
  });

  it('никогда не возвращает NaN/Infinity', () => {
    const inputs: Array<Parameters<typeof computeScore2Diabetes>[0]> = [
      { ...baseDm, region: 'low', age: 40, egfr: 15, hba1cPct: 3 },
      { ...baseDm, region: 'very_high', age: 69, sbp: 260, egfr: 140, hba1cPct: 18 },
      { diabetes: true, age: Number.NaN, sex: 'female', region: 'low' },
    ];
    for (const input of inputs) {
      const res = computeScore2Diabetes(input);
      expect(JSON.stringify(res)).not.toMatch(/NaN|Infinity/);
      if (res.status === 'ok') {
        expect(res.riskPct).toBeGreaterThan(0);
        expect(res.riskPct).toBeLessThanOrEqual(100);
      }
    }
  });

  it('интеграция: 60 ♂, СД 2 типа, возраст диагностики 60, HbA1c 50 ммоль/моль, eGFR 90, moderate → «SCORE2-Diabetes 11.0% · высокий риск» (статус high: HbA1c выше ВГН)', () => {
    const cvd = blockOf(
      run(
        [
          { code: 'CHOL', value: 5.5, unit: 'mmol/L' },
          { code: 'HDL', value: 1.3, unit: 'mmol/L' },
          { code: 'HbA1c', value: hba1cPctFor(50), unit: '%' },
          { code: 'EGFR', value: 90, unit: 'mL/min' },
        ],
        {
          age: 60,
          sex: 'male',
          smoker: false,
          sbp: 140,
          score2Region: 'moderate',
          diabetes: true,
          diabetesAge: 60,
        },
      ),
      'cvd',
    );
    expect(cvd.value).toBe('SCORE2-Diabetes 11.0% · высокий риск');
    // HbA1c 50 ммоль/моль ≈ 6.7% выше ВГН канона → фактор high, статус блока high.
    expect(cvd.status).toBe('high');
    const details = cvd.details.join('\n');
    expect(details).toContain('Входные данные SCORE2-Diabetes:');
    expect(details).toContain('диабет 2 типа да (возраст диагностики 60)');
    expect(details).toContain('= 50 ммоль/моль');
    expect(details).toContain('eGFR 90 мл/мин/1.73 м²');
    expect(details).toContain('SCORE2-Diabetes — популяционная оценка ESC 2023');
    expect(cvd.summary).toContain('SCORE2-Diabetes: 11.0% (высокий риск; не валидирована у пользователей ААС)');
  });

  it('интеграция: 60 ♀, диагностика в 50, HbA1c 70 ммоль/моль, eGFR 60, low → 9.8% · умеренный риск (статус high: HbA1c выше ВГН)', () => {
    const cvd = blockOf(
      run(
        [
          { code: 'CHOL', value: 5.5, unit: 'mmol/L' },
          { code: 'HDL', value: 1.3, unit: 'mmol/L' },
          { code: 'HbA1c', value: hba1cPctFor(70), unit: '%' },
          { code: 'EGFR', value: 60, unit: 'mL/min' },
        ],
        {
          age: 60,
          sex: 'female',
          smoker: false,
          sbp: 140,
          score2Region: 'low',
          diabetes: true,
          diabetesAge: 50,
        },
      ),
      'cvd',
    );
    expect(cvd.value).toBe('SCORE2-Diabetes 9.8% · умеренный риск');
    expect(cvd.status).toBe('high');
  });

  it('CLINICAL_RISK_SOURCES: SCORE2-Diabetes и 2023 ESC Guidelines для СД (PMID/DOI) и IFCC–NGSP', () => {
    const src = CLINICAL_RISK_SOURCES.join('\n');
    expect(src).toContain('37247330');
    expect(src).toContain('10.1093/eurheartj/ehad260');
    expect(src).toContain('37622663');
    expect(src).toContain('10.1093/eurheartj/ehad192');
    expect(src).toContain('14709644');
    expect(src).toContain('10.1161/CIR.0000000000001491');
  });
});
