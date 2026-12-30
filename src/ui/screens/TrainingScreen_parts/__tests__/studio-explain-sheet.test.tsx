import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { EXPLAIN_LIBRARY, ExplainButton, ExplainSheet, explainFormula } from '../StudioExplainSheet';
import { EVIDENCE_DOSES } from '../../../../engines/mix-evidence-doses.engine';
import { buildSupplementTimeline } from '../../../../engines/studios/supplement-timeline.engine';
import { KDIGO_GRID_META } from '../../../../engines/studios/kidney-view-model.engine';
import { computePeriWorkoutNutrition } from '../../../../engines/nutrition-periworkout.engine';
import { periCaffeineNote } from '../../../../engines/studios/peri-suggestions.engine';
import {
  buildDietBreakPlan,
  calcAdaptiveThermogenesis,
  calcAlcohol,
  calcAPRI,
  calcATRange,
  calcBodyFat,
  calcCarbLoading,
  calcEnergyAvailability,
  calcFIB4,
  calcHematology,
  calcHomaIRWrap,
  calcKBJU,
  calcMaintenanceFinder,
  calcMetSWrapper,
  calcNEATPro,
  calcProteinTimingPro,
  calcQUICKI,
  calcRefeedNeed,
  calcReverseDietAuto,
  calcSteps,
  calcStressLoad,
  calcSweatTestV2,
  calcThyroidImpact,
  calcTyG,
  calcWater,
  countDietBreaks,
} from '../../../../engines/metabolic-hub.engine';
import { HCT_CORRECTION_MARGIN, HCT_STEPS, getLabNorm } from '../../../../engines/lab-norms.engine';
import { calcFLI, calcTEF } from '../../../../core/metabolic-constants';
import { MetabolicHub } from '../../Shared/MetabolicHub';

vi.mock('../../NutritionScreen_parts/ProteinKidneyPanel', () => ({
  uacrToMgMmol: (v: number) => v,
  ProteinKidneyPanel: () => null,
}));

import { StudioProteinKidneySection } from '../StudioProteinKidneySection';

afterEach(() => {
  cleanup();
});

describe('StudioExplainSheet — библиотека формул', () => {
  it('содержит обязательные темы, формулу, источник и ограничения', () => {
    const keys = [
      'acwr',
      'readiness',
      'e1rm',
      'dots',
      'wilks',
      'ipf_gl',
      'mev',
      'strength_score',
      'symmetry',
      'weekly_review',
      'protein_cap',
    ];
    expect(Object.keys(EXPLAIN_LIBRARY).length).toBeGreaterThanOrEqual(keys.length);
    for (const key of keys) {
      const entry = EXPLAIN_LIBRARY[key];
      expect(entry, key).toBeTruthy();
      expect(entry.id).toBe(key);
      expect(entry.title.length).toBeGreaterThan(0);
      expect(entry.formula.length).toBeGreaterThan(0);
      expect(entry.source.length).toBeGreaterThan(0);
      expect(entry.limitations.length).toBeGreaterThan(0);
    }

    expect(EXPLAIN_LIBRARY.acwr.source).toBe('Williams et al. 2017, EWMA uncoupled; training-load.engine.ts');
    expect(EXPLAIN_LIBRARY.e1rm.source).toBe('estimate1rm.engine.ts, формулы Epley 1985 и др.');
    expect(EXPLAIN_LIBRARY.dots.source).toBe('BVDK 2019; relative-strength.engine.ts');
    expect(EXPLAIN_LIBRARY.wilks.source).toBe('Wilks 1994');
    expect(EXPLAIN_LIBRARY.ipf_gl.source).toBe('IPF GL 2020');
    expect(EXPLAIN_LIBRARY.mev.source).toBe('Israetel et al., MEV/MAV/MRV; volume-canonical.engine.ts');
    expect(EXPLAIN_LIBRARY.strength_score.source).toBe(
      'агрегат перцентилей приложения getStrengthPercentile; orientation, не норма',
    );
    expect(EXPLAIN_LIBRARY.symmetry.source).toBe('calculateRatios/analyzeRatios; performance-analytics.engine.ts');
    expect(EXPLAIN_LIBRARY.weekly_review.source).toBe('эвристика приложения на 7-дневном окне');
    expect(EXPLAIN_LIBRARY.protein_cap.source).toBe('CKD-EPI 2021 / KDIGO 2024; protein-kidney-tolerance.engine.ts');
  });

  it('новые темы (почки, добавки, пери-питание) имеют непустые формулу, источник и ограничения', () => {
    for (const key of ['kidney_stage', 'supplement_dose', 'peri_pre_post']) {
      const entry = EXPLAIN_LIBRARY[key];
      expect(entry, key).toBeTruthy();
      expect(entry.id).toBe(key);
      expect(entry.title.trim().length).toBeGreaterThan(0);
      expect(entry.formula.trim().length).toBeGreaterThan(0);
      expect(entry.source.trim().length).toBeGreaterThan(0);
      expect(entry.limitations.trim().length).toBeGreaterThan(0);
    }

    expect(EXPLAIN_LIBRARY.kidney_stage.title).toBe('Стадия/сетка KDIGO: как читается');
    expect(EXPLAIN_LIBRARY.kidney_stage.source).toContain('kidney-view-model.engine.ts');
    expect(EXPLAIN_LIBRARY.kidney_stage.source).toContain('KDIGO 2024');
    expect(EXPLAIN_LIBRARY.kidney_stage.formula).toContain('G3a');
    expect(EXPLAIN_LIBRARY.kidney_stage.formula).toContain('A1, A2, A3');
    expect(EXPLAIN_LIBRARY.kidney_stage.limitations).toMatch(/не диагноз/i);

    expect(EXPLAIN_LIBRARY.supplement_dose.title).toContain('Откуда дозы');
    expect(EXPLAIN_LIBRARY.supplement_dose.source).toContain('mix-evidence-doses.engine.ts');
    expect(EXPLAIN_LIBRARY.supplement_dose.source).toContain('mix-safety-gates.engine.ts');
    expect(EXPLAIN_LIBRARY.supplement_dose.formula).toContain('EVIDENCE_DOSES');
    expect(EXPLAIN_LIBRARY.supplement_dose.limitations).toMatch(/не назначение/i);

    expect(EXPLAIN_LIBRARY.peri_pre_post.source).toContain('peri-suggestions.engine.ts');
    expect(EXPLAIN_LIBRARY.peri_pre_post.source).toContain('ISSN');
    expect(EXPLAIN_LIBRARY.peri_pre_post.limitations).toMatch(/не назначение/i);

    for (const [key, entry] of Object.entries(EXPLAIN_LIBRARY)) {
      expect(entry.source.trim().length, `${key}: пустой источник`).toBeGreaterThan(0);
      expect(entry.formula.trim().length, `${key}: пустая формула`).toBeGreaterThan(0);
      expect(entry.title.trim().length, `${key}: пустой заголовок`).toBeGreaterThan(0);
    }
  });

  it('темы почек/добавок/пери привязаны к значениям движков (защита от дрейфа формулировок)', () => {
    const gfrCats = [...new Set(KDIGO_GRID_META.map((c) => c.gfrCategory))];
    const albCats = [...new Set(KDIGO_GRID_META.map((c) => c.albuminuria))];
    expect(gfrCats.length).toBeGreaterThan(0);
    expect(albCats.length).toBeGreaterThan(0);
    for (const g of gfrCats) expect(EXPLAIN_LIBRARY.kidney_stage.formula).toContain(g);
    for (const a of albCats) expect(EXPLAIN_LIBRARY.kidney_stage.formula).toContain(a);
    expect(EXPLAIN_LIBRARY.kidney_stage.formula).toContain(`${KDIGO_GRID_META.length} ячеек`);

    const caffeineCap = EVIDENCE_DOSES.caffeine?.capMg;
    expect(caffeineCap).toBeGreaterThan(0);
    expect(EXPLAIN_LIBRARY.supplement_dose.formula).toContain(`${caffeineCap} мг`);
    const caffeineDose = EVIDENCE_DOSES.caffeine.stdMg;
    const defaultTimeline = buildSupplementTimeline({ selectedIds: ['caffeine'] });
    const caffeineItem = defaultTimeline.slots.flatMap((s) => s.items).find((i) => i.id === 'caffeine');
    // Без веса таймлайн считает по дефолтным 80 кг; текст обязан называть этот вес.
    expect(caffeineItem?.dose).toBe(`${Math.round(caffeineDose * 80)} мг`);
    expect(EXPLAIN_LIBRARY.supplement_dose.formula).toContain('80 кг');

    const periPlan = computePeriWorkoutNutrition({
      sessionVolume: 0,
      durationMin: 90,
      bodyWeight: 80,
      sweatRateLPerHr: 1,
    });
    expect(periPlan.intra.sodiumMgPerH).toBeGreaterThan(0);
    expect(EXPLAIN_LIBRARY.peri_pre_post.formula).toContain('sodiumMgPerH');
    expect(EXPLAIN_LIBRARY.peri_pre_post.formula).toMatch(/не медицинская норма/i);
    const caffeineNote = periCaffeineNote({ bodyWeightKg: 80 });
    expect(caffeineNote.text).toContain('3–6 мг/кг');
    expect(EXPLAIN_LIBRARY.peri_pre_post.formula).toContain('3–6 мг/кг');
    expect(EXPLAIN_LIBRARY.peri_pre_post.formula).toContain(`${caffeineCap} мг`);
  });

  it('explainFormula подставляет значения и возвращает null для неизвестной темы', () => {
    const res = explainFormula('acwr', { acute: 420, chronic: 300, ratio: 1.4 });
    expect(res).not.toBeNull();
    expect(res!.formula).toContain('{acute}');
    expect(res!.substitution).toContain('420');
    expect(res!.substitution).toContain('300');
    expect(res!.substitution).toContain('1.4');
    expect(res!.substitution).not.toContain('{acute}');
    expect(res!.substitution).not.toContain('{chronic}');
    expect(res!.substitution).not.toContain('{ratio}');

    expect(explainFormula('unknown-topic')).toBeNull();
    expect(explainFormula('dots')?.substitution).toBe('');
    expect(explainFormula('acwr')?.substitution).toBe('');
  });
});

describe('StudioExplainSheet — рендер и закрытие', () => {
  it('ExplainButton открывает диалог с заголовком/источником и закрывается по Escape и кнопке', () => {
    render(<ExplainButton topic="acwr" />);
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Как считается?' }));
    const dialog = screen.getByRole('dialog', { name: EXPLAIN_LIBRARY.acwr.title });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByText(EXPLAIN_LIBRARY.acwr.source)).toBeInTheDocument();
    expect(screen.getByText(EXPLAIN_LIBRARY.acwr.limitations)).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Как считается?' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('кнопка у карточки KDIGO открывает пояснение kidney_stage', () => {
    const { container } = render(<StudioProteinKidneySection />);
    expect(container.querySelector('.tstudio-kidney-grid')).not.toBeNull();

    const btn = screen.getByRole('button', { name: 'Как читается сетка KDIGO' });
    const worksheet = btn.closest('.tstudio-worksheet');
    expect(worksheet).not.toBeNull();
    expect(worksheet?.textContent).toContain('KDIGO-сетка');
    expect(worksheet?.querySelector('.tstudio-kidney-grid')).not.toBeNull();

    fireEvent.click(btn);
    const dialog = screen.getByRole('dialog', { name: EXPLAIN_LIBRARY.kidney_stage.title });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getByText('Формула')).toBeInTheDocument();
    expect(within(dialog).getByText(EXPLAIN_LIBRARY.kidney_stage.source)).toBeInTheDocument();
    expect(within(dialog).getByText(EXPLAIN_LIBRARY.kidney_stage.limitations)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Закрыть' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Откуда потолок белка' }));
    expect(screen.getByRole('dialog', { name: EXPLAIN_LIBRARY.protein_cap.title })).toBeInTheDocument();
  });

  it('показывает подстановку values и честный текст для неизвестной темы', () => {
    render(<ExplainSheet open onClose={() => {}} topic="acwr" values={{ acute: 420, chronic: 300, ratio: 1.4 }} />);
    expect(screen.getByText(/420 \/ 300 = 1\.4/)).toBeInTheDocument();
    cleanup();

    render(<ExplainSheet open onClose={() => {}} topic="unknown-topic" />);
    expect(screen.getByText('Описание формулы пока не добавлено.')).toBeInTheDocument();
  });
});

/* ── R-08: темы «Метаболики» (16 режимов) + drift-проверки констант движка ── */

const METABOLIC_MODES = [
  'maintenance',
  'steps',
  'neat',
  'at',
  'break',
  'water',
  'fat',
  'sweat',
  'hematology',
  'kbju',
  'protein',
  'alcohol',
  'ea',
  'cortisol',
  'thyroid',
  'mets',
] as const;

describe('StudioExplainSheet — Метаболика: 16 тем режимов', () => {
  it('у каждого из 16 режимов есть тема metabolic_<mode> с непустыми полями и заголовком «— как считается»', () => {
    const titles: Record<(typeof METABOLIC_MODES)[number], string> = {
      maintenance: 'Поиск нормы — как считается',
      steps: 'Шаги — как считается',
      neat: 'NEAT — как считается',
      at: 'AT — как считается',
      break: 'Diet break — как считается',
      water: 'Вода — как считается',
      fat: 'Жир — как считается',
      sweat: 'Пот — как считается',
      hematology: 'Кровь — как считается',
      kbju: 'КБЖУ — как считается',
      protein: 'Белок — как считается',
      alcohol: 'Алко — как считается',
      ea: 'EA — как считается',
      cortisol: 'Stress — как считается',
      thyroid: 'Щитовидка — как считается',
      mets: 'MetS — как считается',
    };
    for (const mode of METABOLIC_MODES) {
      const key = `metabolic_${mode}`;
      const entry = EXPLAIN_LIBRARY[key];
      expect(entry, key).toBeTruthy();
      expect(entry.id).toBe(key);
      expect(entry.title).toBe(titles[mode]);
      expect(entry.formula.trim().length, `${key}: формула`).toBeGreaterThan(40);
      expect(entry.source.trim().length, `${key}: источник`).toBeGreaterThan(10);
      expect(entry.source, `${key}: движок`).toContain('metabolic-hub.engine.ts');
      expect(entry.limitations.trim().length, `${key}: ограничения`).toBeGreaterThan(40);
      expect(entry.limitations, `${key}: дисклеймер`).toMatch(/не диагноз|не назначение|ориентир/i);
    }
  });

  it('drift: вода — IOM 35/33/30 мл/кг и реальные поля calcWater', () => {
    const m35 = calcWater({ weight: 80, height: 180, age: 30, sex: 'male' });
    const f33 = calcWater({ weight: 70, height: 168, age: 30, sex: 'female' });
    const m30 = calcWater({ weight: 80, height: 180, age: 65, sex: 'male' });
    const m60 = calcWater({ weight: 80, height: 180, age: 60, sex: 'male' });
    const f61 = calcWater({ weight: 70, height: 168, age: 61, sex: 'female' });
    expect(m35.iomPerKg).toBe(35);
    expect(f33.iomPerKg).toBe(33);
    expect(m30.iomPerKg).toBe(30);
    // Переключение 35/33 → 30 идёт по возрасту >60 лет, а не по объёму в литрах.
    expect(m60.iomPerKg, '60 лет включительно — ещё 35 мл/кг').toBe(35);
    expect(f61.iomPerKg, 'старше 60 лет — 30 мл/кг').toBe(30);
    expect(m35.note).toContain('IOM 35мл/кг');
    expect(f33.note).toContain('IOM 33мл/кг');
    expect(m30.note).toContain('IOM 30мл/кг');
    const formula = EXPLAIN_LIBRARY.metabolic_water.formula;
    for (const part of [
      '35 мл/кг (муж., ≤60 лет)',
      '33 мл/кг (жен., ≤60 лет)',
      '30 мл/кг (>60 лет)',
      '0.85',
      '+600 мл',
      '−150 мл',
      '× 80 мл/ч',
      '+300 мл',
      'Na 900 мг/л',
      'K 180 мг/л',
      'Mg 12 мг/л',
    ]) {
      expect(formula, `вода: ${part}`).toContain(part);
    }
    // Регресс P2: в скобках возраст в годах, не литры.
    expect(formula).not.toMatch(/[≤>]60\s*л(?!ет)/);
    expect(formula).not.toContain('18-30л');
  });

  it('drift: шаги — PAL 1.25–2.4, DLW ±12%, пороги шагов и цель −18%/+10%', () => {
    const base = {
      weight: 83,
      height: 180,
      age: 30,
      sex: 'male' as const,
      bodyFat: 15,
      bodyFatAuthoritative: true,
      trainingDays: 4,
      cardioMin: 90,
      profession: 'sedentary' as const,
      activityLevel: 'medium' as const,
    };
    const s0 = calcSteps({ ...base, steps: 4000 });
    const s1 = calcSteps({ ...base, steps: 12000 });
    expect(s1.tdeeNat).toBeGreaterThan(s0.tdeeNat);
    expect(s1.pal).toBeGreaterThan(s0.pal);
    expect(s0.dlwBand.low).toBe(Math.round(s0.tdeeNat * 0.88));
    expect(s0.dlwBand.high).toBe(Math.round(s0.tdeeNat * 1.12));
    const formula = EXPLAIN_LIBRARY.metabolic_steps.formula;
    for (const part of [
      '1.40/1.55/1.75',
      '0.04 × дни/нед',
      'кап 0.24',
      '× 0.03, кап 0.15',
      '7500 → +0.02',
      '10000 → +0.04',
      '15000 → +0.06',
      '1.25–2.4',
      'DLW ±12%',
      '3000, 22000',
      '0.025, 0.07',
      '−18%',
      '400–750',
      '+10%',
      '250–450',
    ]) {
      expect(formula, `шаги: ${part}`).toContain(part);
    }
  });

  it('drift: КБЖУ — белок 2.8/2.6/2.4 по % жира, кап 3.1 г/кг LBM, TEF calcTEF', () => {
    const mk = (bodyFat: number) => ({
      weight: 80,
      height: 180,
      age: 30,
      sex: 'male' as const,
      bodyFat,
      bodyFatAuthoritative: true,
      goal: 'cut' as const,
      trainingDays: 3,
      activityLevel: 'medium' as const,
      steps: 5000,
    });
    const cut10 = calcKBJU(mk(10));
    const cut15 = calcKBJU(mk(15));
    const cut20 = calcKBJU(mk(20));
    expect(cut10.nat.protPerKg).toBe(2.8);
    expect(cut15.nat.protPerKg).toBe(2.6);
    expect(cut20.nat.protPerKg).toBe(2.4);
    expect(calcTEF(100, 200, 50, 50)).toBe(
      Math.round(100 * 4 * 0.25 + 200 * 4 * 0.07 + 50 * 9 * 0.03 + 50 * 7.1 * 0.15),
    );
    expect(cut10.tefNat).toBe(calcTEF(cut10.nat.p, cut10.nat.c, cut10.nat.f, undefined));
    const formula = EXPLAIN_LIBRARY.metabolic_kbju.formula;
    for (const part of [
      '2.8/2.6/2.4',
      '−18%',
      '400–750',
      '+10%',
      '250–450',
      '3.1 г/кг LBM',
      '1.5 г/кг',
      'P×4×0.25 + C×4×0.07 + F×9×0.03 + алкоголь×7.1×0.15',
      '14 г/1000 ккал',
    ]) {
      expect(formula, `кбжу: ${part}`).toContain(part);
    }
  });

  it('drift: жир — Navy-формулы, FFMI 26.2 Helms, Deurenberg', () => {
    const fat = calcBodyFat({ weight: 80, height: 180, age: 30, sex: 'male', bodyFat: 15, bodyFatAuthoritative: true });
    expect(fat.current).toBe(15);
    expect(fat.natLimit).toBe(26.2);
    const navy = calcBodyFat({ weight: 80, height: 180, age: 30, sex: 'male', waist: 84, neck: 39 });
    expect(navy.navy).not.toBeNull();
    expect(navy.navy!.toFixed(1)).toBe(navy.army!.toFixed(1));
    const formula = EXPLAIN_LIBRARY.metabolic_fat.formula;
    for (const part of [
      '86.01',
      '70.041',
      '36.76',
      '163.205',
      '97.684',
      '78.387',
      '495 / density − 450',
      '6.1 × (1.8 − рост)',
      '26.2',
      '1.2 × BMI',
    ]) {
      expect(formula, `жир: ${part}`).toContain(part);
    }
  });

  it('drift: Stress — веса 4.5/5.5/4, кофеин 4/8, алкоголь 5/9, зоны 38/62/78', () => {
    const base = { weight: 80, height: 180, age: 30, sex: 'male' as const, stress: 5, sleepHours: 7, sleepQuality: 3 };
    expect(calcStressLoad(base).nat).toBe(50);
    expect(calcStressLoad({ ...base, stress: 7 }).nat - 50).toBe(9); // 2 × 4.5
    expect(calcStressLoad({ ...base, sleepHours: 5 }).nat - 50).toBe(11); // 2 × 5.5
    expect(calcStressLoad({ ...base, caffeineMg: 500 }).nat - 50).toBe(4);
    expect(calcStressLoad({ ...base, caffeineMg: 700 }).nat - 50).toBe(8);
    expect(calcStressLoad({ ...base, alcoholG: 60 }).nat - 50).toBe(5);
    expect(calcStressLoad({ ...base, alcoholG: 80 }).nat - 50).toBe(9);
    const formula = EXPLAIN_LIBRARY.metabolic_cortisol.formula;
    for (const part of [
      '(стресс − 5) × 4.5',
      '(7 − сон) × 5.5',
      '(3 − качество сна) × 4',
      '>300 мг +4, >600 мг +8',
      '>30 г +5, >60 г +9',
      'clamp 8–96',
      '<38',
      '38–62',
      '63–78',
      '>78',
    ]) {
      expect(formula, `стресс: ${part}`).toContain(part);
    }
  });

  it('drift: Кровь — HCT_STEPS 51/54/58 и 48/52/56, внимание ♂ 48 / ♀ 44, HGB = HCT×3.4', () => {
    expect(HCT_STEPS.male).toEqual([51, 54, 58]);
    expect(HCT_STEPS.female).toEqual([48, 52, 56]);
    const maleAttention = (getLabNorm('HCT', 'male')?.uln ?? 0) - HCT_CORRECTION_MARGIN;
    const femaleAttention = (getLabNorm('HCT', 'female')?.uln ?? 0) - HCT_CORRECTION_MARGIN;
    expect(maleAttention).toBe(48);
    expect(femaleAttention).toBe(44);
    expect(calcHematology({ weight: 80, sex: 'male', hct: 55 }).zone).toBe('stop');
    expect(calcHematology({ weight: 80, sex: 'female', hct: 49 }).zone).toBe('phlebotomy');
    expect(calcHematology({ weight: 80, sex: 'male', hct: 50 }).hgbEstimated).toBe(170);
    const formula = EXPLAIN_LIBRARY.metabolic_hematology.formula;
    for (const part of [
      '>51',
      '>54',
      '>58',
      '>48 / >52 / >56',
      '♂ 48, ♀ 44',
      'HCT × 3.4',
      'кап ≤15 мг',
      '15–18 мг',
      '1.0–1.25',
    ]) {
      expect(formula, `кровь: ${part}`).toContain(part);
    }
  });

  it('drift: EA — пороги Mountjoy 25/30 и 40/45, EEE net ×0.85, тоннаж ×80 / сессии ×380', () => {
    const maleLow = calcEnergyAvailability({
      weight: 80,
      height: 180,
      sex: 'male',
      bodyFat: 15,
      intakeKcal: 1500,
      eeeKcal: 500,
    });
    expect(maleLow.zone).toBe('low');
    expect(maleLow.zoneLabel).toContain('LEA <25');
    const femaleLow = calcEnergyAvailability({
      weight: 60,
      height: 165,
      sex: 'female',
      bodyFat: 25,
      intakeKcal: 1500,
      eeeKcal: 500,
    });
    expect(femaleLow.zone).toBe('low');
    expect(femaleLow.zoneLabel).toContain('LEA <30');
    const maleOpt = calcEnergyAvailability({
      weight: 80,
      height: 180,
      sex: 'male',
      bodyFat: 15,
      intakeKcal: 3500,
      eeeKcal: 300,
    });
    expect(maleOpt.zone).toBe('optimal');
    expect(maleOpt.zoneLabel).toContain('≥40');
    const femaleOpt = calcEnergyAvailability({
      weight: 60,
      height: 165,
      sex: 'female',
      bodyFat: 25,
      intakeKcal: 3000,
      eeeKcal: 300,
    });
    expect(femaleOpt.zone).toBe('optimal');
    expect(femaleOpt.zoneLabel).toContain('≥45');
    const formula = EXPLAIN_LIBRARY.metabolic_ea.formula;
    for (const part of [
      '× 0.85',
      'LEA <25 (♂) / <30 (♀)',
      '≥40 (♂) / ≥45 (♀)',
      '× 80 ккал/т',
      '× 380 ккал',
      '× 7 ккал/мин',
    ]) {
      expect(formula, `EA: ${part}`).toContain(part);
    }
  });

  it('drift: Алко — 7.1 ккал/г, TEF 15%, блок жира 22/45/73%, units = г×дни/8 и 14 units/нед', () => {
    const alc = calcAlcohol(50, 80);
    expect(alc.kcal).toBe(Math.round(50 * 7.1));
    expect(alc.tef).toBe(Math.round(Math.round(50 * 7.1) * 0.15));
    expect(calcAlcohol(10).fatOxidationBlockedPct).toBe(22);
    expect(calcAlcohol(40).fatOxidationBlockedPct).toBe(45);
    expect(calcAlcohol(70).fatOxidationBlockedPct).toBe(73);
    const formula = EXPLAIN_LIBRARY.metabolic_alcohol.formula;
    for (const part of [
      '× 7.1',
      '15%',
      '>0 → 22%',
      '>30 г → 45%',
      '>60 г → 73%',
      '× 1.2%',
      'г × дни/8',
      '14 units/нед',
    ]) {
      expect(formula, `алко: ${part}`).toContain(part);
    }
  });

  it('drift: Белок — лейцин 2.5 г, потолок 0.55/0.60 г/кг, pre-sleep 35/40 г, Morton 0.40 г/кг', () => {
    const p = calcProteinTimingPro(160, 80, 4, 'mixed', 30);
    expect(p.perMeal).toBe(40);
    expect(p.leucThreshold).toBe(2.5);
    expect(p.ceiling).toBe(0.55);
    expect(p.preSleepG).toBe(35);
    const aged = calcProteinTimingPro(160, 80, 4, 'whey', 65);
    expect(aged.ceiling).toBe(0.6);
    expect(aged.preSleepG).toBe(35);
    const heavy = calcProteinTimingPro(160, 95, 4, 'mixed', 30);
    expect(heavy.preSleepG).toBe(40);
    const formula = EXPLAIN_LIBRARY.metabolic_protein.formula;
    for (const part of ['2.5 г', '0.55 г/кг', '0.60', '0.40 г/кг/приём', '35 г', '40 г', '0.11', 'DIAAS']) {
      expect(formula, `белок: ${part}`).toContain(part);
    }
  });

  it('drift: Поиск нормы — Hall 9400/1800, AT ×0.3, окно ≤14 и порог ≥7 взвешиваний', () => {
    const today = Date.parse('2026-11-04T00:00:00Z');
    const day = (i: number) => new Date(today - (13 - i) * 86400000).toISOString().slice(0, 10);
    const wh = Array.from({ length: 14 }, (_, i) => ({
      date: day(i),
      kg: Math.round((85 - i * (0.5 / 7)) * 100) / 100,
    }));
    const m = calcMaintenanceFinder(wh, 2500, 20);
    expect(m).not.toBeNull();
    expect(m!.tdee).toBeGreaterThan(2500); // тренд вниз при 2500 → расход выше
    expect(m!.density).toBeGreaterThan(3500);
    expect(m!.atKcal).toBeGreaterThan(0);
    expect(calcMaintenanceFinder(wh.slice(0, 6), 2500, 20)).toBeNull();
    const formula = EXPLAIN_LIBRARY.metabolic_maintenance.formula;
    for (const part of [
      'p × 9400 + (1 − p) × 1800',
      '0.015',
      '≤14',
      '≥7',
      '× 0.3',
      'R² >0.6',
      '≥14 д',
      'R² >0.35',
      '≥10 д',
    ]) {
      expect(formula, `поиск нормы: ${part}`).toContain(part);
    }
  });

  it('drift: NEAT — Levine стоя×40, fidget ±90/40, ходьба шаги×0.04×вес/70, пол 80 ккал', () => {
    const neat = calcNEATPro({ weight: 80, steps: 10000, standingHours: 2, fidgetLevel: 2, profession: 'sedentary' });
    expect(neat.standing).toBe(80);
    expect(neat.walking).toBe(Math.round(10000 * 0.04 * (80 / 70)));
    expect(neat.total).toBe(neat.sitting + neat.standing + neat.fidget + neat.walking);
    const formula = EXPLAIN_LIBRARY.metabolic_neat.formula;
    for (const part of ['× 1800', '120', '× 40', '+90', '−40', '× 0.04 × (вес/70)', '80 ккал']) {
      expect(formula, `NEAT: ${part}`).toContain(part);
    }
  });

  it('drift: AT — Trexler ×8 кап 120, полоса 5–15%, persistent 0.6×mid, reverse 150/100/60', () => {
    const at = calcAdaptiveThermogenesis({
      weight: 80,
      height: 180,
      age: 30,
      sex: 'male',
      bodyFat: 15,
      deficitKcal: 500,
      weeksInDeficit: 4,
    });
    expect(at.atKcal).toBe(32); // 4 нед × 8
    const range = calcATRange({ tdee: 3000, deficitKcal: 500, weeksInDeficit: 4 });
    expect(range.low).toBe(150); // 5%
    expect(range.high).toBe(450); // 15%
    expect(range.persistent).toBe(0);
    const range12 = calcATRange({ tdee: 3000, deficitKcal: 500, weeksInDeficit: 12 });
    expect(range12.persistent).toBe(Math.round(range12.mid * 0.6));
    expect(calcReverseDietAuto(2000, 2600, -0.4)[0].kcal).toBe(2150);
    expect(calcReverseDietAuto(2000, 2600, 0.3)[0].kcal).toBe(2060);
    expect(calcReverseDietAuto(2000, 2600, 0)[0].kcal).toBe(2100);
    const formula = EXPLAIN_LIBRARY.metabolic_at.formula;
    for (const part of [
      'min(250',
      '× 8, 0, 120',
      '>300',
      '5–15%',
      '5% TDEE',
      '15% TDEE',
      '10% TDEE',
      '0.6 × mid',
      '+150',
      '+60',
      '+100',
    ]) {
      expect(formula, `AT: ${part}`).toContain(part);
    }
  });

  it('drift: Diet break — 6 нед → 2 нед maintenance, refeed 15/24% и EA<30 → +25%, carb load 6–12 г/кг', () => {
    const plan = buildDietBreakPlan(8, { breakEvery: 6, breakWeeks: 2 });
    expect(plan.filter((w) => w.phase === 'deficit')).toHaveLength(8);
    expect(plan.filter((w) => w.phase === 'maintenance')).toHaveLength(2);
    expect(plan).toHaveLength(10);
    expect(countDietBreaks(8)).toBe(1);
    expect(countDietBreaks(6)).toBe(0);
    expect(calcRefeedNeed(6, 12, null, 'male').needed).toBe(true);
    expect(calcRefeedNeed(6, 20, null, 'male').needed).toBe(false);
    expect(calcRefeedNeed(6, 20, null, 'female').needed).toBe(true);
    expect(calcRefeedNeed(6, 12, null, 'male').carbBoostPct).toBe(25);
    expect(calcRefeedNeed(3, 20, 28, 'male').needed).toBe(true); // EA <30
    expect(calcCarbLoading(80, 3).dailyG).toBe(800);
    expect(calcCarbLoading(80, 2).dailyG).toBe(640);
    expect(calcCarbLoading(80, 1).dailyG).toBe(480);
    const formula = EXPLAIN_LIBRARY.metabolic_break.formula;
    for (const part of [
      '6 нед дефицита → 2 нед maintenance',
      'floor((нед − 1) / 6)',
      '<15% (♂) / <24% (♀)',
      'EA <30',
      '+25%',
      '6–12 г/кг',
    ]) {
      expect(formula, `diet break: ${part}`).toContain(part);
    }
  });

  it('drift: Щитовидка — Kim 0.022/0.88/1.18/0.95, HOMA-IR 22.5 и 18.018, зоны 1.4/2.5', () => {
    expect(calcThyroidImpact(17, 1).mult).toBe(1);
    expect(calcThyroidImpact(20, 1).mult).toBeCloseTo(1.066, 3);
    expect(calcThyroidImpact(5, 1).mult).toBe(0.88);
    expect(calcThyroidImpact(undefined, 5).mult).toBe(0.95);
    expect(calcThyroidImpact(20, 5).mult).toBe(0.95);
    expect(calcHomaIRWrap(90, 5).zone).toBe('optimal');
    expect(calcHomaIRWrap(100, 10).zone).toBe('attention');
    expect(calcHomaIRWrap(110, 10).zone).toBe('ir');
    expect(calcHomaIRWrap(100, undefined).homa).toBeNull();
    const formula = EXPLAIN_LIBRARY.metabolic_thyroid.formula;
    for (const part of [
      '× 0.022',
      '0.88, 1.18',
      '×0.95',
      '×0.88',
      '/ 22.5',
      '/ 18.018',
      '<1.4',
      '1.4–2.5',
      '≥2.5',
      'null',
    ]) {
      expect(formula, `щитовидка: ${part}`).toContain(part);
    }
  });

  it('drift: Пот — (до−после+выпито)/часы, ACSM 0.7/1.0/1.4 и 0.75/1.0/1.5/1.9, электролиты 180/12', () => {
    const measured = calcSweatTestV2({
      preKg: 80,
      postKg: 79.2,
      fluidL: 0.5,
      hours: 1,
      sodiumMgPerL: 900,
      weightKg: 80,
    });
    expect(measured).not.toBeNull();
    expect(measured!.measured).toBe(true);
    expect(measured!.rateLPerH).toBe(1.3);
    expect(measured!.elect.sodiumMg).toBe(Math.round(1.3 * 900));
    expect(measured!.elect.chlorideMg).toBe(Math.round(Math.round(1.3 * 900) * 1.5));
    expect(measured!.elect.potassiumMg).toBe(Math.round(1.3 * 180));
    expect(measured!.elect.magnesiumMg).toBe(Math.round(1.3 * 12));
    expect(measured!.plan.preMl).toBe(480); // clamp(80×6, 300, 600)
    expect(measured!.plan.duringMlPerH).toBe(975); // 75% от 1300
    expect(measured!.plan.postMl).toBe(975); // 150% − during
    const estimate = calcSweatTestV2({
      hours: 2,
      sodiumMgPerL: 900,
      weightKg: 80,
      intensity: 'moderate',
      environment: 'temperate',
    });
    expect(estimate!.measured).toBe(false);
    // 1.0 (средне) × 1.0 (умеренно) × 80/70 (вес) = 1.14 л/ч
    expect(estimate!.rateLPerH).toBe(Math.round(1.0 * 1.0 * (80 / 70) * 100) / 100);
    const formula = EXPLAIN_LIBRARY.metabolic_sweat.formula;
    for (const part of [
      '(вес до − вес после + выпито, л) / часы',
      '0.1–3.5 л/ч',
      'легко 0.7 / средне 1.0 / тяжело 1.4',
      'прохладно 0.75 / умеренно 1.0 / жара 1.5 / жара+влажность 1.9',
      '1.15',
      '0.4–2.4',
      '×0.6',
      'K 180 мг/л',
      'Mg 12 мг/л',
      '300–600 мл',
      '75% потерь, 300–1200 мл/ч',
      '150% потерь',
      '≥4 ч',
      '≥900 мл/ч',
      '<600 мг/л',
    ]) {
      expect(formula, `пот: ${part}`).toContain(part);
    }
  });

  it('drift: MetS — ATP III пороги, TyG/FIB-4/APRI/QUICKI и FLI Bedogni', () => {
    const mets = calcMetSWrapper({
      waistCm: 103,
      tgMgDl: 160,
      hdlMgDl: 35,
      systolic: 135,
      diastolic: 85,
      glucoseMgDl: 105,
      sex: 'male',
    });
    expect(mets.score).toBe(5);
    expect(mets.hasMetS).toBe(true);
    expect(mets.criteria.join(' ')).toContain('Талия ≥102');
    const metsF = calcMetSWrapper({ waistCm: 89, hdlMgDl: 45, sex: 'female' });
    expect(metsF.criteria.join(' ')).toContain('Талия ≥88');
    expect(metsF.criteria.join(' ')).toContain('HDL <50');
    expect(calcTyG(150, 100)).toBe(Math.round(Math.log((150 * 100) / 2) * 100) / 100);
    expect(calcFIB4(40, 30, 25, 200)).toBe(Math.round(((40 * 30) / (200 * Math.sqrt(25))) * 100) / 100);
    expect(calcAPRI(40, 200)).toBe(0.5);
    expect(calcQUICKI(100, 10)).toBe(Math.round((1 / (Math.log10(100) + Math.log10(10))) * 1000) / 1000);
    expect(calcFLI({ bmi: 25, waistCm: 90, tgMgDl: 150, ggt: 30 })).toBeGreaterThan(0);
    const formula = EXPLAIN_LIBRARY.metabolic_mets.formula;
    for (const part of [
      '≥102 см (♂) / ≥88 (♀)',
      '≥150 мг/дл',
      '<40 (♂) / <50 (♀)',
      '≥130/85',
      '≥100 мг/дл',
      'ln(ТГ × глюкоза / 2)',
      '(возраст × AST) / (PLT × √ALT)',
      '(AST / AST_ULN / PLT) × 100',
      '1 / (log10(глюкоза) + log10(инсулин))',
      '0.953 × ln(ТГ)',
      '− 15.745',
      '3.5',
    ]) {
      expect(formula, `MetS: ${part}`).toContain(part);
    }
  });
});

describe('MetabolicHub — кнопка «Как считается?» у каждого из 16 режимов', () => {
  it('каждая пилюля открывает ExplainSheet со своей темой metabolic_<mode>', () => {
    const { container } = render(<MetabolicHub />);
    const pills = Array.from(container.querySelectorAll('.mh-mode')) as HTMLElement[];
    expect(pills).toHaveLength(16);
    const opened = new Set<string>();
    for (const pill of pills) {
      fireEvent.click(pill);
      fireEvent.click(screen.getByRole('button', { name: 'Как считается?' }));
      const dialog = screen.getByRole('dialog');
      const heading = within(dialog).getByRole('heading').textContent || '';
      const entry = Object.values(EXPLAIN_LIBRARY).find((e) => e.title === heading);
      expect(entry, `для «${heading}» нет записи библиотеки`).toBeTruthy();
      expect(entry!.id.startsWith('metabolic_'), heading).toBe(true);
      expect(within(dialog).getByText(entry!.source)).toBeInTheDocument();
      expect(within(dialog).getByText(entry!.limitations)).toBeInTheDocument();
      opened.add(entry!.id);
      fireEvent.click(within(dialog).getByRole('button', { name: 'Закрыть' }));
      expect(screen.queryByRole('dialog')).toBeNull();
    }
    expect([...opened].sort()).toEqual(METABOLIC_MODES.map((m) => `metabolic_${m}`).sort());
  });
});
