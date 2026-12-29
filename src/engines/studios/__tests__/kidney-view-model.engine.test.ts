import { describe, expect, it } from 'vitest';
import {
  ALBUMINURIA_LABEL,
  GFR_CATEGORY_LABEL,
  calcProteinKidney,
  type ProteinKidneyInput,
  type ProteinKidneyResult,
  type ProteinKidneySnapshot,
} from '../../protein-kidney-tolerance.engine';
import {
  KDIGO_GRID_META,
  buildKidneyTrends,
  buildKidneyViewModel,
  buildKidneyWhatIf,
  buildProteinMealPlan,
} from '../kidney-view-model.engine';

const baseInput = (over: Partial<ProteinKidneyInput> = {}): ProteinKidneyInput => ({
  weightKg: 80,
  heightCm: 180,
  age: 30,
  sex: 'male',
  training: 'resistance',
  goal: 'bulk',
  proteinGPerDay: 144,
  waterMlPerDay: 2800,
  ureaMmolL: 5,
  creatinineUmolL: 80,
  uacrMgMmol: 2,
  urineSg: 1.015,
  urineProteinScore: 0,
  ...over,
});

function cleanResult(over: Partial<ProteinKidneyInput> = {}): ProteinKidneyResult {
  return calcProteinKidney(baseInput(over));
}

function snapshot(over: Partial<ProteinKidneySnapshot> = {}): ProteinKidneySnapshot {
  return {
    date: '2026-01-10',
    proteinGPerKg: 1.8,
    proteinGPerDay: 144,
    capGPerKg: 2.2,
    headroomGPerDay: 32,
    score: 10,
    level: 'low',
    ...over,
  };
}

const cell = (gfr: string, alb: string) => KDIGO_GRID_META.find((c) => c.gfrCategory === gfr && c.albuminuria === alb);

describe('kidney-view-model: без данных — честное «нет данных»', () => {
  it('пустой вход: hasData=false, neutral, needsLabs, без выдуманных чисел', () => {
    const v = buildKidneyViewModel({});
    expect(v.hasData).toBe(false);
    expect(v.capGPerDay).toBeNull();
    expect(v.capGPerKg).toBeNull();
    expect(v.statusTone).toBe('neutral');
    expect(v.needsLabs).toBe(true);
    expect(v.summary).toBe('Нужны данные анализов/ввода — расчёт без них не выдумывается');
    expect(v.proteinMealPlan).toEqual([]);
    // KDIGO 2024: 6 строк СКФ (G1, G2, G3a, G3b, G4, G5) × 3 столбца A1–A3 = 18 ячеек.
    expect(v.heatmap).toHaveLength(18);
    expect(v.heatmap.every((c) => c.active === false)).toBe(true);
    expect(v.trends).toEqual({ points: [], egfrDelta: null, uacrDelta: null, capDelta: null });
    expect(v.disclaimer.length).toBeGreaterThan(10);
    expect(v.statusLabel.length).toBeGreaterThan(0);
  });

  it('только история: hasData=true, но без результата статус neutral и cap=null', () => {
    const v = buildKidneyViewModel({ history: [snapshot()] });
    expect(v.hasData).toBe(true);
    expect(v.statusTone).toBe('neutral');
    expect(v.needsLabs).toBe(true);
    expect(v.capGPerDay).toBeNull();
    expect(v.trends.points).toHaveLength(1);
    expect(v.heatmap.every((c) => c.active === false)).toBe(true);
  });
});

describe('kidney-view-model: KDIGO 2024 сетка 6×3', () => {
  it('18 ячеек (G3a/G3b раздельно), подписи из движка, риски по матрице KDIGO 2024', () => {
    expect(KDIGO_GRID_META).toHaveLength(18);
    expect(new Set(KDIGO_GRID_META.map((c) => `${c.gfrCategory}/${c.albuminuria}`)).size).toBe(18);
    expect(cell('G1', 'A1')?.risk).toBe('low');
    expect(cell('G1', 'A2')?.risk).toBe('moderate');
    expect(cell('G1', 'A3')?.risk).toBe('high');
    expect(cell('G2', 'A1')?.risk).toBe('low');
    expect(cell('G3a', 'A1')?.risk).toBe('moderate');
    expect(cell('G3a', 'A2')?.risk).toBe('high');
    expect(cell('G3a', 'A3')?.risk).toBe('very_high');
    expect(cell('G3b', 'A1')?.risk).toBe('high');
    expect(cell('G3b', 'A2')?.risk).toBe('high');
    expect(cell('G3b', 'A3')?.risk).toBe('very_high');
    expect(cell('G4', 'A1')?.risk).toBe('very_high');
    expect(cell('G4', 'A2')?.risk).toBe('very_high');
    expect(cell('G5', 'A3')?.risk).toBe('very_high');

    const v = buildKidneyViewModel({});
    const g1a1 = v.heatmap.find((c) => c.gfrCategory === 'G1' && c.albuminuria === 'A1')!;
    expect(g1a1.label).toBe(`${GFR_CATEGORY_LABEL.G1} · ${ALBUMINURIA_LABEL.A1}`);
  });
});

describe('kidney-view-model: результат движка', () => {
  it('чистые анализы: потолок/статус/активная ячейка/план приёмов из результата', () => {
    const r = cleanResult();
    const v = buildKidneyViewModel({ result: r, mealsCount: 4 });

    expect(v.hasData).toBe(true);
    expect(v.capGPerDay).toBe(r.capGPerDay);
    expect(v.capGPerKg).toBe(r.capGPerKg);
    expect(v.statusLabel).toBe(r.levelLabel);
    expect(v.statusTone).toBe('ok');
    expect(v.needsLabs).toBe(r.toleranceAssessed ? false : true);
    expect(v.summary).toContain(r.utilization.label);
    expect(v.summary).toContain(String(r.capGPerDay));
    expect(v.disclaimer).toBe(r.disclaimer);

    const active = v.heatmap.filter((c) => c.active);
    expect(active).toHaveLength(1);
    expect(active[0]).toMatchObject({ gfrCategory: r.gfrCategory, albuminuria: r.albuminuriaCategory });

    expect(v.proteinMealPlan).toHaveLength(4);
    expect(v.proteinMealPlan.reduce((s, p) => s + p.proteinG, 0)).toBe(Math.round(r.capGPerDay));
  });

  it('без анализов (result есть, но labs отсутствуют): needsLabs=true, активной ячейки нет', () => {
    const r = calcProteinKidney({
      weightKg: 80,
      age: 30,
      sex: 'male',
      training: 'resistance',
      goal: 'bulk',
      proteinGPerDay: 144,
    });
    expect(r.toleranceAssessed).toBe(false);
    const v = buildKidneyViewModel({ result: r });
    expect(v.hasData).toBe(true);
    expect(v.needsLabs).toBe(true);
    expect(v.heatmap.some((c) => c.active)).toBe(false);
    expect(v.proteinMealPlan).toHaveLength(r.recommendedMeals);
  });
});

describe('kidney-view-model: тренды по истории', () => {
  it('сортирует по дате, маппит поля, считает дельты latest − earliest non-null', () => {
    const older = snapshot({
      date: '2026-01-10',
      egfr: 92,
      uacrMgMmol: 2.5,
      ureaMmolL: 5,
      capGPerKg: 2.2,
    });
    const newer = snapshot({
      date: '2026-02-10',
      egfr: 88,
      uacrMgMmol: 3.4,
      ureaMmolL: 6.1,
      capGPerKg: 1.8,
    });
    // Расширенные поля читаются, только если снимок их реально несёт.
    const withExtras = {
      ...older,
      waterMlPerDay: 2600,
      rslMOsmPerDay: 900,
    } as ProteinKidneySnapshot;

    const t = buildKidneyTrends([newer, withExtras]);
    expect(t.points.map((p) => p.date)).toEqual(['2026-01-10', '2026-02-10']);
    expect(t.points[0]).toMatchObject({
      egfr: 92,
      uacr: 2.5,
      urea: 5,
      waterMl: 2600,
      rsl: 900,
      capG: 2.2,
    });
    expect(t.points[1]).toMatchObject({
      egfr: 88,
      uacr: 3.4,
      urea: 6.1,
      waterMl: null,
      rsl: null,
      capG: 1.8,
    });
    expect(t.egfrDelta).toBe(-4);
    expect(t.uacrDelta).toBe(0.9);
    expect(t.capDelta).toBe(-0.4);
  });

  it('пропуски безопасны: null в точке, дельты по крайним не-null', () => {
    const list: ProteinKidneySnapshot[] = [
      snapshot({ date: '2026-01-01', egfr: undefined }),
      snapshot({ date: '2026-01-02', egfr: 90 }),
      snapshot({ date: '2026-01-03', egfr: 85, uacrMgMmol: undefined }),
    ];
    const t = buildKidneyTrends(list);
    expect(t.points[0].egfr).toBeNull();
    expect(t.points[1].egfr).toBe(90);
    expect(t.points[2].egfr).toBe(85);
    expect(t.egfrDelta).toBe(-5);
    expect(t.uacrDelta).toBeNull();
    expect(t.capDelta).toBe(0);
  });

  it('пустая история → пустые points и null-дельты', () => {
    expect(buildKidneyTrends([])).toEqual({ points: [], egfrDelta: null, uacrDelta: null, capDelta: null });
  });
});

describe('kidney-view-model: What-If (только сравнение с движком)', () => {
  const r = cleanResult();

  it('белок выше потолка → danger; >90% → warn; в пределах → ok', () => {
    expect(r.capGPerDay).toBe(240);
    const over = buildKidneyWhatIf({ result: r }, { proteinGPerDay: 250 });
    const proteinOver = over.find((l) => l.id === 'protein')!;
    expect(proteinOver.tone).toBe('danger');
    expect(proteinOver.value).toBe(250);
    expect(proteinOver.unit).toBe('г/сут');
    expect(proteinOver.note).toContain('240');

    const near = buildKidneyWhatIf({ result: r }, { proteinGPerDay: 220 }).find((l) => l.id === 'protein')!;
    expect(near.tone).toBe('warn');

    const ok = buildKidneyWhatIf({ result: r }, { proteinGPerDay: 150 }).find((l) => l.id === 'protein')!;
    expect(ok.tone).toBe('ok');
    expect(ok.note).toContain('240');
  });

  it('без результата: белок neutral, вода/вес/тренировки — нейтральные подсказки без порогов', () => {
    const lines = buildKidneyWhatIf({}, { proteinGPerDay: 200 });
    expect(lines.map((l) => l.id)).toEqual(['protein', 'water', 'weight', 'training_days']);
    expect(lines.every((l) => l.tone === 'neutral')).toBe(true);
    expect(lines.find((l) => l.id === 'protein')!.note).toContain('не выдумывается');
    const days = lines.find((l) => l.id === 'training_days')!;
    expect(days.note).toContain('врач');
    expect(days.note).toContain('ХБП');
  });

  it('вода сравнивается только с ориентиром движка (без новой нормы), вода/вес/дни отображаются', () => {
    const lines = buildKidneyWhatIf(
      { result: r, weightKg: 82, waterMlPerDay: 2000 },
      { proteinGPerDay: 150, waterMlPerDay: 2500, weightKg: 82, trainingDays: 4 },
    );
    const water = lines.find((l) => l.id === 'water')!;
    expect(water.tone).toBe('neutral');
    expect(water.value).toBe(2500);
    expect(water.note).toContain(String(r.waterTargetMl));
    expect(water.note).toContain('не медицинская норма');

    const weight = lines.find((l) => l.id === 'weight')!;
    expect(weight.value).toBe(82);
    expect(weight.unit).toBe('кг');

    const days = lines.find((l) => l.id === 'training_days')!;
    expect(days.value).toBe(4);
    expect(days.unit).toBe('дн/нед');
    expect(days.note).toContain('врач');
  });

  it('детерминирован и не мутирует вход', () => {
    const base = { result: r, weightKg: 80, waterMlPerDay: 2500 };
    const input = { proteinGPerDay: 220, waterMlPerDay: 2300, weightKg: 80, trainingDays: 3 };
    const snapBase = JSON.stringify(base);
    const snapInput = JSON.stringify(input);
    const a = buildKidneyWhatIf(base, input);
    const b = buildKidneyWhatIf(base, input);
    expect(b).toEqual(a);
    expect(JSON.stringify(base)).toBe(snapBase);
    expect(JSON.stringify(input)).toBe(snapInput);
  });
});

describe('kidney-view-model: план белка по приёмам', () => {
  it('4 приёма делят потолок, остаток уходит в последний приём, сумма = потолок', () => {
    expect(buildProteinMealPlan(160, 4).map((p) => p.proteinG)).toEqual([40, 40, 40, 40]);
    const uneven = buildProteinMealPlan(150, 4);
    expect(uneven.map((p) => p.proteinG)).toEqual([37, 37, 37, 39]);
    expect(uneven.reduce((s, p) => s + p.proteinG, 0)).toBe(150);
    expect(uneven[3].mealLabel).toBe('Ужин');
  });

  it('mealsCount клампится в 1–8; без значения — 4; некорректный потолок → []', () => {
    expect(buildProteinMealPlan(160).map((p) => p.proteinG)).toEqual([40, 40, 40, 40]);
    expect(buildProteinMealPlan(160, 0)).toHaveLength(1);
    expect(buildProteinMealPlan(160, 99)).toHaveLength(8);
    const eight = buildProteinMealPlan(160, 99);
    expect(eight.reduce((s, p) => s + p.proteinG, 0)).toBe(160);
    expect(buildProteinMealPlan(160, Number.NaN)).toHaveLength(4);
    expect(buildProteinMealPlan(100, -3).reduce((s, p) => s + p.proteinG, 0)).toBe(100);
    expect(buildProteinMealPlan(0, 4)).toEqual([]);
    expect(buildProteinMealPlan(-10, 4)).toEqual([]);
    expect(buildProteinMealPlan(Number.NaN, 4)).toEqual([]);
  });
});
