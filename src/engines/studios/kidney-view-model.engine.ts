/**
 * kidney-view-model.engine.ts — R-05: слой представления «Белок и почки v2».
 *
 * Только визуализация поверх `protein-kidney-tolerance.engine`: расчёты и
 * медицинские пороги не переписываются. Потолки, категории СКФ/альбуминурии,
 * дисклеймер и рекомендации берутся из результата движка.
 *
 * KDIGO-сетка — стандартная матрица риска KDIGO 2024 (6 строк G1, G2, G3a,
 * G3b, G4, G5 × 3 столбца A1–A3 = 18 ячеек; стадия G3 разделена на G3a/G3b,
 * как в GFR_CATEGORY_LABEL): Kidney Int 2024;105(4S):S117–S314, PMID 38490803,
 * DOI 10.1016/j.kint.2023.10.018. Та же матрица используется в
 * `clinical-risk-scores.ts` (KDIGO_HEAT_MAP).
 *
 * ВАЖНО: это не диагноз и не медицинская рекомендация.
 */
import {
  ALBUMINURIA_LABEL,
  GFR_CATEGORY_LABEL,
  type AlbuminuriaCategory,
  type GfrCategory,
  type ProteinKidneyResult,
  type ProteinKidneySnapshot,
} from '../protein-kidney-tolerance.engine';

export type KidneyRisk = 'low' | 'moderate' | 'high' | 'very_high';
export type KidneyTone = 'ok' | 'warn' | 'danger' | 'neutral';

export interface KidneyHeatmapCell {
  gfrCategory: string;
  albuminuria: string;
  label: string;
  risk: 'low' | 'moderate' | 'high' | 'very_high' | 'unknown';
  active: boolean;
}

export interface KidneyTrendPoint {
  date: string;
  egfr: number | null;
  uacr: number | null;
  urea: number | null;
  waterMl: number | null;
  rsl: number | null;
  capG: number | null;
}

export interface KidneyTrends {
  points: KidneyTrendPoint[];
  egfrDelta: number | null;
  uacrDelta: number | null;
  capDelta: number | null;
}

export interface KidneyWhatIfInput {
  proteinGPerDay: number;
  waterMlPerDay?: number;
  weightKg?: number;
  trainingDays?: number;
}

export interface KidneyWhatIfLine {
  id: string;
  label: string;
  value: number;
  unit: string;
  note: string;
  tone: 'ok' | 'warn' | 'danger' | 'neutral';
}

export interface KidneyMealPoint {
  mealLabel: string;
  proteinG: number;
  timeHint?: string;
}

export interface KidneyViewModel {
  hasData: boolean;
  capGPerDay: number | null;
  capGPerKg: number | null;
  statusLabel: string;
  statusTone: 'ok' | 'warn' | 'danger' | 'neutral';
  needsLabs: boolean;
  summary: string;
  heatmap: KidneyHeatmapCell[];
  trends: KidneyTrends;
  proteinMealPlan: KidneyMealPoint[];
  disclaimer: string;
}

type KdigoGfr = 'G1' | 'G2' | 'G3a' | 'G3b' | 'G4' | 'G5';
type KdigoAlb = 'A1' | 'A2' | 'A3';

/**
 * KDIGO 2024 heat map (PMID 38490803): строки — СКФ G1–G5, столбцы — A1–A3.
 * Риск — категория KDIGO (low/moderate/high/very_high), без новых порогов.
 */
const KDIGO_RISK_MATRIX: Array<{ gfr: KdigoGfr; risks: [KidneyRisk, KidneyRisk, KidneyRisk] }> = [
  { gfr: 'G1', risks: ['low', 'moderate', 'high'] },
  { gfr: 'G2', risks: ['low', 'moderate', 'high'] },
  { gfr: 'G3a', risks: ['moderate', 'high', 'very_high'] },
  { gfr: 'G3b', risks: ['high', 'high', 'very_high'] },
  { gfr: 'G4', risks: ['very_high', 'very_high', 'very_high'] },
  { gfr: 'G5', risks: ['very_high', 'very_high', 'very_high'] },
];
const KDIGO_ALB_ORDER: KdigoAlb[] = ['A1', 'A2', 'A3'];

export const KDIGO_GRID_META: {
  gfrCategory: string;
  albuminuria: string;
  risk: 'low' | 'moderate' | 'high' | 'very_high';
}[] = KDIGO_RISK_MATRIX.flatMap((row) =>
  row.risks.map((risk, i) => ({ gfrCategory: row.gfr, albuminuria: KDIGO_ALB_ORDER[i]!, risk })),
);

/** Дисклеймер движка (та же формулировка, если результата ещё нет). */
const DEFAULT_KIDNEY_DISCLAIMER =
  'Инструмент для самонаблюдения и планирования, не диагноз. При СКФ <60, стойкой протеинурии, гематурии, мочевине >12 или любых симптомах — врач/нефролог. Не отменяйте назначения самостоятельно.';

const EMPTY_SUMMARY = 'Нужны данные анализов/ввода — расчёт без них не выдумывается';

const round1 = (v: number): number => Math.round(v * 10) / 10;

const numText = (v: number): string => String(round1(v));

const finite = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

const firstFinite = (...vals: unknown[]): number | null => {
  for (const v of vals) {
    const n = finite(v);
    if (n != null) return n;
  }
  return null;
};

const firstNonNeg = (...vals: unknown[]): number | null => {
  for (const v of vals) {
    const n = finite(v);
    if (n != null && n >= 0) return n;
  }
  return null;
};

const firstPositive = (...vals: unknown[]): number | null => {
  for (const v of vals) {
    const n = finite(v);
    if (n != null && n > 0) return n;
  }
  return null;
};

const LEVEL_TONE: Record<ProteinKidneyResult['level'], KidneyTone> = {
  low: 'ok',
  moderate: 'warn',
  elevated: 'warn',
  high: 'danger',
  critical: 'danger',
};

function deltaOf(points: KidneyTrendPoint[], pick: (p: KidneyTrendPoint) => number | null): number | null {
  const values: number[] = [];
  for (const p of points) {
    const v = pick(p);
    if (v != null) values.push(v);
  }
  if (values.length === 0) return null;
  return round1(values[values.length - 1]! - values[0]!);
}

export function buildKidneyTrends(history: ProteinKidneySnapshot[]): KidneyTrends {
  const list = Array.isArray(history) ? history : [];
  const points: KidneyTrendPoint[] = list
    .filter((s) => !!s && typeof s === 'object' && typeof s.date === 'string')
    .map((s) => {
      const raw = s as unknown as Record<string, unknown>;
      return {
        date: s.date,
        egfr: finite(s.egfr),
        uacr: finite(s.uacrMgMmol),
        urea: finite(s.ureaMmolL),
        // ProteinKidneySnapshot не хранит воду/RSL отдельными полями: читаем, если снимок их несёт, иначе null.
        waterMl: firstFinite(raw.waterMl, raw.waterMlPerDay),
        rsl: firstFinite(raw.rsl, raw.rslMOsmPerDay),
        // capG — потолок г/кг из снимка (capGPerKg); дневной грамм в ProteinKidneySnapshot не сохраняется.
        capG: firstFinite(raw.capG, s.capGPerKg),
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  return {
    points,
    egfrDelta: deltaOf(points, (p) => p.egfr),
    uacrDelta: deltaOf(points, (p) => p.uacr),
    capDelta: deltaOf(points, (p) => p.capG),
  };
}

const MEAL_LABELS: Record<number, string[]> = {
  1: ['Приём пищи'],
  2: ['Завтрак', 'Ужин'],
  3: ['Завтрак', 'Обед', 'Ужин'],
  4: ['Завтрак', 'Обед', 'Перекус', 'Ужин'],
};

function mealLabels(n: number): string[] {
  const preset = MEAL_LABELS[n];
  if (preset) return [...preset];
  return Array.from({ length: n }, (_, i) => `Приём ${i + 1}`);
}

/**
 * План белка по приёмам: делит дневной потолок из движка на 1–8 приёмов
 * (по умолчанию 4). Остаток от деления уходит в последний приём, сумма = потолок.
 */
export function buildProteinMealPlan(capGPerDay: number, mealsCount = 4): KidneyMealPoint[] {
  const cap = finite(capGPerDay);
  if (cap == null || cap <= 0) return [];
  const rawMeals = finite(mealsCount);
  const n = Math.min(8, Math.max(1, rawMeals == null ? 4 : Math.round(rawMeals)));
  const total = Math.round(cap);
  if (total <= 0) return [];
  const base = Math.floor(total / n);
  const labels = mealLabels(n);
  const points: KidneyMealPoint[] = [];
  let used = 0;
  for (let i = 0; i < n; i++) {
    const grams = i === n - 1 ? Math.max(0, total - used) : base;
    used += grams;
    points.push({ mealLabel: labels[i]!, proteinG: grams });
  }
  return points;
}

function buildSummary(result: ProteinKidneyResult): string {
  return `${result.levelLabel}. ${result.utilization.label}. Белок ${result.proteinGPerDay} г/сут (${result.proteinGPerKg} г/кг), потолок ${result.capGPerDay} г/сут (${result.capGPerKg} г/кг).`;
}

export function buildKidneyViewModel(input: {
  result?: ProteinKidneyResult | null;
  history?: ProteinKidneySnapshot[];
  mealsCount?: number;
}): KidneyViewModel {
  const result = input.result ?? null;
  const history = Array.isArray(input.history) ? input.history : [];
  const hasData = !!result || history.length > 0;
  const trends = buildKidneyTrends(history);

  const heatmap: KidneyHeatmapCell[] = KDIGO_GRID_META.map((meta) => ({
    gfrCategory: meta.gfrCategory,
    albuminuria: meta.albuminuria,
    label: `${GFR_CATEGORY_LABEL[meta.gfrCategory as GfrCategory]} · ${ALBUMINURIA_LABEL[meta.albuminuria as AlbuminuriaCategory]}`,
    risk: meta.risk,
    active: !!result && result.gfrCategory === meta.gfrCategory && result.albuminuriaCategory === meta.albuminuria,
  }));

  const capGPerDay = result ? finite(result.capGPerDay) : null;
  const capGPerKg = result ? finite(result.capGPerKg) : null;
  const statusLabel = result ? result.levelLabel : 'Нет данных анализов';
  const statusTone: KidneyTone = result ? (LEVEL_TONE[result.level] ?? 'neutral') : 'neutral';
  const needsLabs = result ? !result.toleranceAssessed : true;
  const summary = result ? buildSummary(result) : EMPTY_SUMMARY;
  const proteinMealPlan =
    result && capGPerDay != null && capGPerDay > 0
      ? buildProteinMealPlan(capGPerDay, input.mealsCount ?? result.recommendedMeals)
      : [];

  return {
    hasData,
    capGPerDay,
    capGPerKg,
    statusLabel,
    statusTone,
    needsLabs,
    summary,
    heatmap,
    trends,
    proteinMealPlan,
    disclaimer: result?.disclaimer ?? DEFAULT_KIDNEY_DISCLAIMER,
  };
}

/**
 * What-If — только сравнение введённых значений с уже посчитанными полями
 * движка. Новые медицинские нормы воды/белка/тренировок здесь не вводятся.
 */
export function buildKidneyWhatIf(
  base: { result?: ProteinKidneyResult | null; weightKg?: number; waterMlPerDay?: number },
  input: KidneyWhatIfInput,
): KidneyWhatIfLine[] {
  const result = base.result ?? null;
  const lines: KidneyWhatIfLine[] = [];

  // Белок vs потолок движка.
  const proteinRaw = finite(input.proteinGPerDay);
  const protein = proteinRaw != null ? Math.max(0, proteinRaw) : 0;
  const cap = result ? finite(result.capGPerDay) : null;
  let proteinTone: KidneyTone = 'neutral';
  let proteinNote =
    'Потолок не рассчитан: сначала введите данные в «Белок и почки» — без результата движка сравнение не выдумывается.';
  if (result && cap != null && cap > 0) {
    const capPerKg = finite(result.capGPerKg);
    const capText = capPerKg != null ? `${numText(cap)} г/сут (${numText(capPerKg)} г/кг)` : `${numText(cap)} г/сут`;
    if (protein > cap + 1e-9) {
      proteinTone = 'danger';
      proteinNote = `Введено ${numText(protein)} г/сут — выше потолка ${capText} на ${numText(protein - cap)} г/сут. Это сценарное сравнение, пороги движка не пересчитываются.`;
    } else if (protein > cap * 0.9) {
      proteinTone = 'warn';
      proteinNote = `Введено ${numText(protein)} г/сут — близко к потолку ${capText} (${Math.round((protein / cap) * 100)}% потолка).`;
    } else {
      proteinTone = 'ok';
      proteinNote = `Введено ${numText(protein)} г/сут — в пределах потолка ${capText}; запас ${numText(cap - protein)} г/сут.`;
    }
  }
  lines.push({
    id: 'protein',
    label: 'Белок vs потолок',
    value: round1(protein),
    unit: 'г/сут',
    note: proteinNote,
    tone: proteinTone,
  });

  // Вода: ориентир — только target из движка, если он есть; иначе нейтральная подсказка.
  const water = firstNonNeg(input.waterMlPerDay, base.waterMlPerDay, result?.waterActualMl);
  const waterTarget = result ? finite(result.waterTargetMl) : null;
  let waterNote: string;
  if (water != null && waterTarget != null && waterTarget > 0) {
    waterNote = `Введено ${numText(water)} мл/сут; ориентир расчёта движка — ${numText(waterTarget)} мл/сут (по весу и осмолярной нагрузке). Это не медицинская норма: при ХБП объём индивидуальный, обсудите с врачом.`;
  } else if (water != null) {
    waterNote = `Введено ${numText(water)} мл/сут; ориентир — по индивидуальному плану.`;
  } else {
    waterNote = 'Вода не указана; ориентир — по индивидуальному плану.';
  }
  lines.push({
    id: 'water',
    label: 'Вода',
    value: water != null ? round1(water) : 0,
    unit: 'мл/сут',
    note: waterNote,
    tone: 'neutral',
  });

  // Вес: движок сам пересчитывает потолок г/кг × вес, здесь только отображение.
  const weight = firstPositive(input.weightKg, base.weightKg, result?.weightKg);
  lines.push({
    id: 'weight',
    label: 'Вес',
    value: weight != null ? round1(weight) : 0,
    unit: 'кг',
    note:
      weight != null
        ? `Вес ${numText(weight)} кг используется движком для потолка белка (г/кг); пересчёт — в «Белок и почки», здесь без новых порогов.`
        : 'Вес не указан.',
    tone: 'neutral',
  });

  // Дни тренировок: без числового порога — только напоминание обсудить с врачом при ХБП.
  const daysRaw = finite(input.trainingDays);
  const days = daysRaw != null && daysRaw >= 0 ? Math.round(daysRaw) : null;
  lines.push({
    id: 'training_days',
    label: 'Дни тренировок',
    value: days ?? 0,
    unit: 'дн/нед',
    note:
      days != null
        ? `${days} дн/нед. Дни тренировок не меняют медицинские пороги движка; при ХБП обсудите нагрузку и белок с врачом.`
        : 'Дни тренировок не указаны; при ХБП обсудите нагрузку и белок с врачом.',
    tone: 'neutral',
  });

  return lines;
}
