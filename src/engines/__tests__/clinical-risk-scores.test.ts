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
 *  - «нет данных» вместо «нормы», последняя запись по дате, без NaN/Infinity.
 */
import { describe, expect, it } from 'vitest';
import {
  CLINICAL_RISK_DISCLAIMER,
  CLINICAL_RISK_SOURCES,
  evaluateClinicalRiskScores,
  type ClinicalRiskBlock,
  type ClinicalRiskBlockId,
  type ClinicalRiskInput,
  type ClinicalRiskResult,
} from '../clinical-risk-scores';
import { calcFIB4 } from '../../core/metabolic-constants';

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
