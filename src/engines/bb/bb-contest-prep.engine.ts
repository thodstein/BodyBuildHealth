/**
 * bb-contest-prep.engine.ts — BB Contest Prep: единая система тапера ББ (пикинг к шоу).
 *
 * Покрывает обе стороны пикинга:
 *   1. ТРЕНИРОВОЧНЫЙ ТАПЕР — недельные множители объёма/интенсивности/RIR из
 *      Библиотеки методик (peaking-protocols.engine: bb 4 нед / classic WF / pl),
 *      накладывается на последние weeksOut недель сгенерированного BB-плана.
 *   2. НУТРИЦИОННАЯ ПИК-НЕДЕЛЯ (7 дней, день 7 = шоу) — ккал/БЖУ/клетчатка,
 *      вода (л), натрий (мг), калий (мг), тренировка по дням D-6..D-0,
 *      позирование, добавки, почасовой таймлайн дня шоу.
 *
 * В бодибилдинге пик-неделя — это прежде всего еда (карбс/вода/натрий),
 * тренировки вспомогательны (деплеция гликогена → отдых → памп).
 *
 * Источники: Helms MAAS (peak week), Schoenfeld 2021, практика соревновательного
 * ББ (front/back-load протоколы), Bosquet 2005 (объём ↓, интенсивность сохраняется).
 *
 * Чистый движок: без UI-импортов, все функции детерминированы, входы валидируются.
 */

import { getPeakingProtocol, type PeakingProtocol } from '../peaking-protocols.engine';
import { icsProperty } from '../ics-format';
import { localIsoDate } from '../../core/local-date';
import { ruCount, ruAdjCount, RU_DAYS, RU_WEEKS, RU_ADJ_COMPLETED } from '../ru-plural';
import type { BBPlan } from './bb-builder.engine';
import { reconcileSchemeCommentsIn } from './bb-scheme-comment-reconcile';
import {
  buildAdaptiveTaper,
  buildTaperModifiers,
  estimateTrainingExperience,
  glycogenAdjustedDose,
  type TrainingExperienceData,
} from './bb-taper-adaptive.engine';
// PRO-2 P6: тип записей восстановления + маркеры/памятка для экспорта (value-импорт
// безопасен: bb-prep-post-show-log ни от кого не зависит, циклов нет).
import { postShowRecoveryMarkers, postShowComedownNotes, type PostShowWeekEntry } from './bb-prep-post-show-log.engine';

// ═══════════════════════════════════════════════════════════════════════════
// Типы
// ═══════════════════════════════════════════════════════════════════════════

/** Категории ББ (id совпадают с planner-categories.ts — единая система id). */
export type BBContestCategory =
  | 'mens_physique' | 'classic_physique' | 'mens_bb' | 'bb_212'
  | 'bikini' | 'figure' | 'wellness' | 'womens_physique' | 'womens_bb';

export type CarbLoadStrategy = 'front' | 'moderate' | 'back' | 'undulating' | 'linear' | 'direct';
/** WaterStrategy: legacy 'classic'/'moderate'/'minimal' kept for compat, canonical is 'stable'|'tapered'|'high' */
export type WaterStrategy = 'classic' | 'moderate' | 'minimal' | 'stable' | 'tapered' | 'high';
/** SodiumStrategy: legacy 'constant'/'cut_*' kept for compat, canonical is 'stable'|'tapered' */
export type SodiumStrategy = 'constant' | 'cut_2d' | 'cut_3d' | 'stable' | 'tapered';
export type ExperienceLevel = 'beginner' | 'intermediate' | 'advanced';

/** Специализация к соревнованиям — упор на мышцу/группу, которую подтягиваем к пику. */
export type ContestSpecialization =
  | 'none'
  | 'chest' | 'back' | 'shoulders' | 'arms'
  | 'biceps' | 'triceps'
  | 'quads' | 'hamstrings' | 'glutes' | 'calves'
  | 'abs' | 'traps';

export const CONTEST_SPECIALIZATION_LABELS: Record<ContestSpecialization, string> = {
  none: 'Без специализации',
  chest: 'Грудь',
  back: 'Спина',
  shoulders: 'Плечи',
  arms: 'Руки (бицепс+трицепс)',
  biceps: 'Бицепс',
  triceps: 'Трицепс',
  quads: 'Квадрицепс',
  hamstrings: 'Бицепс бедра',
  glutes: 'Ягодицы',
  calves: 'Икры',
  abs: 'Пресс',
  traps: 'Трапеции',
};

/** Соревнование в календаре подготовки (поддержка нескольких стартов). */
export interface ContestEventEntry {
  id: string;
  name: string;
  date?: string;              // ISO yyyy-mm-dd (если нет — используется showDate/неделя макроцикла)
  priority?: 'A' | 'B' | 'C'; // A — главный старт, B — контрольный, C — тренировочный
}

export interface PEDContext {
  testMg?: number;
  trenMg?: number;
  nandMg?: number;
  ghIU?: number;
  insulinIU?: number;
  diuretic?: boolean;
  t3Mcg?: number;
  anavarMg?: number;
}

export interface BBContestPrepConfig {
  // ── Атлет ──
  sex: 'male' | 'female';
  category: BBContestCategory;
  weightKg: number;                 // 40..200
  heightCm?: number;                // см — для BSA/воды (fallback 170/164)
  bodyFatPct?: number;              // текущий % жира — оценка готовности к пику
  age?: number;                     // лет — влияет на targetBodyFat/recovery/GFR
  experienceLevel: ExperienceLevel;
  enhanced: boolean;                // курс/натурал (карбс-толерантность, диуретики)
  prepCount: number;                // сколько пиков уже пройдено (0 → консервативно)
  pedContext?: PEDContext;          // дозозависимые PED (GH→вода+20%, tren→Na+500, diuretic→blocked)
  prepWeeks?: number;               // недель подготовки (вынесено в профиль, иначе 12)
  /** День менструального цикла 1..35 — для лютеиновой задержки воды (female). */
  cycleDay?: number;
  /** Использована ли пробная пик-неделя (trial peak) — разблокирует aggressive стратегии. */
  hasTrialPeak?: boolean;

  // ── Тайминг ──
  showDate: string;                 // ISO yyyy-mm-dd (день 7 пик-недели; при соревнованиях — fallback)
  weeksOut: number;                 // 1..4 — сколько последних недель плана покрывает тапер

  // ── Соревнования и специализация ──
  competitions?: ContestEventEntry[];  // несколько стартов (пик-неделя строится под ГЛАВНЫЙ)
  mainCompetitionId?: string;          // id главного соревнования (иначе авто: A > B > первое)
  specialization?: ContestSpecialization; // упор на мышцу к соревнованиям (объём щадится в тапере, добивка в пик-неделе)

  // ── Стратегии ──
  trainingProtocol: PeakingProtocol;   // кривая тапера из Библиотеки (bb/classic/pl)
  carbLoadStrategy: CarbLoadStrategy;  // front/moderate/back/undulating/linear (8-12 г/кг total)
  waterStrategy: WaterStrategy;        // stable (рекомендовано)/tapered/high(classic, gated)
  sodiumStrategy: SodiumStrategy;      // stable (рекомендовано)/tapered (мягкий -30% за 48ч)

  // ── Адаптивный тапер (P0-1: тренированность) ──
  /** Данные о тренированности (из дневника тренировок / профиля). */
  experience?: TrainingExperienceData;
  /** Уровень гликогена 1-10 (1 = сильно истощён) — коррекция карб-дозы (Burke 2011). */
  glycogenLevel?: number;

  // ── Безопасность и предпочтения ──
  contraindications?: string[];     // kidney/heart/hypertension → force minimal+constant
  allergens?: string[];             // из профиля питания (для mealNotes)
  preferLowFiberCarbs?: boolean;    // рисовые хлебцы/белый рис вместо овсянки/бобовых
  creatineStrategy?: 'continue' | 'stop';
  schedule?: { wake: string; stage: string };  // для таймлайна шоу-дня (HH:mm)
  /** Явное подтверждение агрессивных модов (classic water / cut_* натрия). Без него — стабильные. */
  confirmedManipulation?: boolean;
}

/** Неделя тренировочного тапера (из Библиотеки методик, усечённая до weeksOut). */
export interface TrainingTaperWeek {
  weekOffset: number;   // -N .. -1 (относительно недели шоу)
  label: string;
  volumePct: number;    // множитель объёма (сетов)
  intensityPct: number; // множитель веса
  rirMin: number;
  rirMax: number;
  focus: string;
  deloadBefore: boolean;
}

export type PeakDayPhase =
  | 'deplete_1' | 'deplete_2' | 'deplete_3'
  | 'load_1' | 'load_2' | 'load_3' | 'load_4'
  | 'peak' | 'peak_2' | 'show';

export interface PeakWeekDayPlan {
  day: number;              // 1..7 (7 = show day)
  date: string;             // ISO дата дня
  phase: PeakDayPhase;
  phaseLabel: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  /** PRO-3 Э3: сработал безопасный пол ккал дня (макро-левер: жир→угли). */
  kcalFloorApplied?: boolean;
  fiberMaxG: number;
  waterLiters: number;
  sodiumMg: number;
  potassiumMg: number;
  training: { type: string; minutes: number; details: string[] };
  cardioSteps: number;
  posingMinutes: number;
  sleepHours: number;
  supplementNotes: string[];
  mealNotes: string[];
}

export interface ShowTimelineItem { time: string; action: string; detail: string; }

export interface BBContestPrepResult {
  config: BBContestPrepConfig;
  taper: TrainingTaperWeek[];
  peakWeek: PeakWeekDayPlan[];
  showTimeline: ShowTimelineItem[];
  /** Соревнования (сортированы по дате/приоритету) и главное из них. */
  competitions: ContestEventEntry[];
  mainCompetition: ContestEventEntry | null;
  readiness: {
    targetBf: number | null;
    gap: number | null;
    verdict: 'on_track' | 'behind' | 'ahead';
    note: string;
  };
  warnings: string[];
  rationale: string[];
}

export interface ConfigValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  /** Принудительные безопасные моды (противопоказания). */
  forced: Partial<BBContestPrepConfig>;
}

/** BB-план с маркером наложенного тапера (идемпотентность, мульти-соревнования). */
export interface BBPlanWithPrep extends BBPlan {
  contestPrep?: {
    showDate: string;
    protocol: PeakingProtocol;
    weeksOut: number;
    waterMode?: BBContestPrepConfig['waterStrategy'];
    sodiumMode?: BBContestPrepConfig['sodiumStrategy'];
    appliedAt: string;
    /** 1-индекс недель плана, к которым уже применён тапер/пик-неделя. */
    appliedWeeks?: number[];
  };
}

/** База для оверлея на план питания (значения «без пик-недели»). */
export interface PeakNutritionBase {
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  waterMl: number;
  sodiumMg: number;
}

/** Абсолютные цели дня пик-недели (приоритет над cycling). */
export interface PeakNutritionTargets {
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  fiberMaxG: number;
  waterMl: number;
  sodiumMg: number;
  potassiumMg: number;
  phase: PeakDayPhase | null;
  phaseLabel: string;
  note: string;
}

// ═══════════════════════════════════════════════════════════════════════════
// Таблицы категорий (профессиональный контент)
// ═══════════════════════════════════════════════════════════════════════════

interface CategoryProfile {
  label: string;
  sex: 'male' | 'female';
  /** Целевой % жира для stage condition (Escalante 2021, скорректировано под судейство 2024). */
  targetBodyFatPct: number;
  /** Гликогеновая загрузка: г/кг/день по стратегиям (LEGACY — сохранён для compat, canonical — CARB_TOTAL_BUDGET). */
  carbLoadGPerKg: { front: [number, number]; moderate: [number, number]; back: [number, number] };
  /** Суммарный карб-бюджет загрузки за 36-48ч (г/кг) — Escalante 8-12г/кг total, не в день! */
  carbTotalBudgetGPerKg: [number, number];
  /** Карбс деплеции, г/кг/день (современно 1.2-1.8, не 0.7 — Homer 2024). */
  depleteCarbsGPerKg: number;
  /** Белок, г/кг/день (постоянный всю пик-неделю). */
  proteinGPerKg: number;
  /** Мягкая категория — не пересушивать (bikini/wellness). */
  light: boolean;
}

/** PRO-модель 2025: суммарный карб-бюджет за загрузку (36-48ч), а не в день. Escalante 8-12 total. */
export const CATEGORY_PROFILES: Record<BBContestCategory, CategoryProfile> = {
  mens_bb:          { label: 'Bodybuilding (открытая)', sex: 'male',   targetBodyFatPct: 5,  carbLoadGPerKg: { front: [7, 8], moderate: [6, 7], back: [4, 5] }, carbTotalBudgetGPerKg: [9, 12], depleteCarbsGPerKg: 1.2, proteinGPerKg: 2.5, light: false },
  bb_212:           { label: '212 Olympia',             sex: 'male',   targetBodyFatPct: 5,  carbLoadGPerKg: { front: [7, 8], moderate: [6, 7], back: [4, 5] }, carbTotalBudgetGPerKg: [9, 12], depleteCarbsGPerKg: 1.2, proteinGPerKg: 2.5, light: false },
  classic_physique: { label: 'Classic Physique',        sex: 'male',   targetBodyFatPct: 6,  carbLoadGPerKg: { front: [7, 8], moderate: [6, 7], back: [4, 5] }, carbTotalBudgetGPerKg: [8, 11], depleteCarbsGPerKg: 1.3, proteinGPerKg: 2.4, light: false },
  mens_physique:    { label: "Men's Physique",          sex: 'male',   targetBodyFatPct: 7,  carbLoadGPerKg: { front: [5, 6], moderate: [4, 5], back: [3, 4] }, carbTotalBudgetGPerKg: [6, 9], depleteCarbsGPerKg: 1.5, proteinGPerKg: 2.3, light: false },
  womens_bb:        { label: "Women's Bodybuilding",    sex: 'female', targetBodyFatPct: 8,  carbLoadGPerKg: { front: [5, 6], moderate: [4, 5], back: [3, 4] }, carbTotalBudgetGPerKg: [6, 9], depleteCarbsGPerKg: 1.4, proteinGPerKg: 2.2, light: false },
  womens_physique:  { label: "Women's Physique",        sex: 'female', targetBodyFatPct: 9,  carbLoadGPerKg: { front: [5, 6], moderate: [4, 5], back: [3, 4] }, carbTotalBudgetGPerKg: [5, 8], depleteCarbsGPerKg: 1.5, proteinGPerKg: 2.2, light: false },
  figure:           { label: 'Figure',                  sex: 'female', targetBodyFatPct: 11, carbLoadGPerKg: { front: [4, 5], moderate: [3, 4], back: [2, 3] }, carbTotalBudgetGPerKg: [4.5, 7], depleteCarbsGPerKg: 1.6, proteinGPerKg: 2.2, light: false },
  bikini:           { label: 'Bikini',                  sex: 'female', targetBodyFatPct: 13, carbLoadGPerKg: { front: [3, 4], moderate: [2.5, 3], back: [2, 2.5] }, carbTotalBudgetGPerKg: [3.5, 5.5], depleteCarbsGPerKg: 1.8, proteinGPerKg: 2.0, light: true },
  wellness:         { label: 'Wellness',                sex: 'female', targetBodyFatPct: 14, carbLoadGPerKg: { front: [3, 4], moderate: [2.5, 3], back: [2, 2.5] }, carbTotalBudgetGPerKg: [3.5, 5.5], depleteCarbsGPerKg: 1.8, proteinGPerKg: 2.0, light: true },
};

/** Распределение суммарного карб-бюджета по load-дням (сумма=1.0). Pro: 5 стратегий, включая undulating. */
export const CARB_DISTRIBUTION: Record<CarbLoadStrategy, number[]> = {
  front: [0.42, 0.35, 0.23],          // ранняя загрузка 42% → 35% → 23% (время на коррекцию)
  moderate: [0.25, 0.35, 0.40],       // классика нарастающая 25-35-40 (mid)
  back: [0.35, 0.65],                 // поздняя 35-65 на 2 дня загрузки (load_1, load_2; сумма = 1.0)
  undulating: [0.30, 0.20, 0.50],     // волна 30-20-50 для непредсказуемых
  linear: [0.33, 0.33, 0.34],         // ровно
  // PRO-3 Э5 (Homer 2024: деплеция НЕ обязательна для суперкомпенсации): загрузка с дня 1
  // без деплеции-дней, 36–48 ч нагрузки ранним фронт-лоадом (гликоген держится до 5 дней).
  direct: [0.30, 0.28, 0.24, 0.18],
};

/** Фазы пик-недели по стратегии (PRO-3 Э5: 'direct' — без деплеции). */
export const PHASES_BY_STRATEGY: Record<CarbLoadStrategy, PeakDayPhase[]> = {
  front: ['deplete_1', 'deplete_2', 'load_1', 'load_2', 'load_3', 'peak', 'show'],
  moderate: ['deplete_1', 'deplete_2', 'deplete_3', 'load_1', 'load_2', 'load_3', 'show'],
  back: ['deplete_1', 'deplete_2', 'deplete_3', 'load_1', 'load_2', 'peak', 'show'],
  undulating: ['deplete_1', 'deplete_2', 'deplete_3', 'load_1', 'load_2', 'load_3', 'show'],
  linear: ['deplete_1', 'deplete_2', 'deplete_3', 'load_1', 'load_2', 'load_3', 'show'],
  // 4 дня плавной загрузки (D-6…D-3) + 2 дня пика (D-2, D-1) + шоу — 7 дней без деплеции.
  direct: ['load_1', 'load_2', 'load_3', 'load_4', 'peak', 'peak_2', 'show'],
};

export const CONTEST_CATEGORY_LABELS: Record<BBContestCategory, string> = Object.fromEntries(
  (Object.keys(CATEGORY_PROFILES) as BBContestCategory[]).map(k => [k, CATEGORY_PROFILES[k].label]),
) as Record<BBContestCategory, string>;

/** Канонические мышцы BB-планов, на которые влияет специализация. */
const SPEC_TO_MUSCLES: Record<Exclude<ContestSpecialization, 'none'>, string[]> = {
  chest: ['chest'],
  back: ['back'],
  shoulders: ['shoulders', 'delt_front', 'delt_mid', 'delt_rear'],
  arms: ['biceps', 'triceps', 'forearms'],
  biceps: ['biceps'],
  triceps: ['triceps'],
  quads: ['quads'],
  hamstrings: ['hamstrings'],
  glutes: ['glutes'],
  calves: ['calves'],
  abs: ['abs'],
  traps: ['traps'],
};

/** Совпадает ли мышца упражнения со специализацией. */
export function muscleMatchesSpecialization(muscle: string | null | undefined, spec: ContestSpecialization | undefined): boolean {
  if (!spec || spec === 'none') return false;
  const targets = SPEC_TO_MUSCLES[spec] ?? [];
  const m = String(muscle || '').toLowerCase();
  return targets.some(t => m === t || m.includes(t) || t.includes(m));
}

/** Главное соревнование: явный id → авто (A > B > первое) → null. */
export function resolveMainCompetition(cfg: BBContestPrepConfig): ContestEventEntry | null {
  const comps = Array.isArray(cfg.competitions) ? cfg.competitions : [];
  if (comps.length === 0) return null;
  if (cfg.mainCompetitionId) {
    const found = comps.find(c => c.id === cfg.mainCompetitionId);
    if (found) return found;
  }
  return comps.find(c => c.priority === 'A')
    ?? comps.find(c => c.priority === 'B')
    ?? comps[0]
    ?? null;
}

/** Дата главного шоу: дата главного соревнования или showDate. */
export function resolveShowDate(cfg: BBContestPrepConfig): string {
  const main = resolveMainCompetition(cfg);
  if (main?.date && isValidIsoDate(main.date)) return main.date;
  return cfg.showDate;
}

export const PHASE_LABELS_RU: Record<PeakDayPhase, string> = {
  deplete_1: 'Деплеция 1',
  deplete_2: 'Деплеция 2',
  deplete_3: 'Деплеция 3',
  load_1: 'Загрузка 1',
  load_2: 'Загрузка 2',
  load_3: 'Загрузка 3',
  load_4: 'Загрузка 4',
  peak: 'Пик',
  peak_2: 'Пик 2 (D-1)',
  show: 'Шоу',
};

/** Визуальные цвета фаз пик-недели (единые для всех UI-поверхностей). */
export const PEAK_PHASE_COLORS: Record<PeakDayPhase, string> = {
  deplete_1: '#f59e0b',
  deplete_2: '#f59e0b',
  deplete_3: '#f59e0b',
  load_1: '#22c55e',
  load_2: '#22c55e',
  load_3: '#22c55e',
  load_4: '#22c55e',
  peak: '#a855f7',
  peak_2: '#a855f7',
  show: '#fbbf24',
};

/** Вода по дням (л) — множители от базы. PRO: stable/tapered/high с гликоген-связкой. */
export const WATER_DAY_MULT: Record<string, number[]> = {
  // Legacy aliases
  classic: [1, 1, 1, 1, 0.6, 0.35, 0.03],
  moderate: [1, 1, 1, 1, 1, 0.5, 0.1],
  minimal: [1, 1, 1, 1, 1, 1, 0.15],
  // Canonical PRO (Escalante 2021): stable держит, tapered мягко таперит, high = классика gated
  stable: [1, 1, 1, 1, 1, 1, 0.85],       // без Manipulation: 35 мл/кг → 30 мл/кг на сцене (не 0.25л!)
  tapered: [1, 1, 1, 1, 0.85, 0.60, 0.45], // 100мл/кг load → 85%→60%→45% (3.6л→2.7л→1.9л при 4.2л базе)
  high: [1, 1, 1, 1, 0.6, 0.35, 0.03],     // классика, gated behind trial+confirm
};

/** Натрий по дням (мг). PRO: stable + tapered (-30% за 48ч), legacy cut_* deprecated. */
export const SODIUM_DAY_MG: Record<string, [number, number, number, number, number, number, number]> = {
  constant: [2800, 2800, 2800, 2800, 2800, 2800, 2000],
  stable:   [2800, 2800, 2800, 2800, 2800, 2600, 2000], // держим, шоу - бамп опционально отдельно
  tapered:  [3000, 3000, 3000, 3000, 3000, 2100, 1900], // мягкий -30% за 48ч (BellyProof/TeamUSA)
  cut_2d:   [3000, 3000, 3000, 3000, 3000, 800, 600],   // legacy deprecated
  cut_3d:   [3000, 3000, 3000, 3000, 1500, 500, 500],   // legacy deprecated
};

export const KNOWN_CONTRAINDICATIONS = [
  'kidney', 'heart', 'hypertension', 'diabetes', 'pregnancy', 'lactation', 'pylorus', 'eating_disorder', 'bipolar', 'seizures', 'electrolyte',
];

// ═══════════════════════════════════════════════════════════════════════════
// Утилиты
// ═══════════════════════════════════════════════════════════════════════════

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const round1 = (v: number): number => Math.round(v * 10) / 10;

export function isValidIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return false;
  // Use UTC to avoid timezone shifts and auto-rollover (2026-02-31 → 2026-03-03 must be invalid)
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Alias maps for legacy strategies (compat). */
export function canonicalWaterStrategy(s: string): WaterStrategy {
  const v = String(s || '').toLowerCase();
  if (v === 'minimal' || v === 'stable') return 'stable';
  if (v === 'moderate' || v === 'tapered') return 'tapered';
  if (v === 'classic' || v === 'high') return 'high';
  return 'stable';
}
export function canonicalSodiumStrategy(s: string): SodiumStrategy {
  const v = String(s || '').toLowerCase();
  if (v === 'constant' || v === 'stable') return 'stable';
  if (v === 'tapered') return 'tapered';
  if (v === 'cut_2d' || v === 'cut_3d') return 'tapered';
  return 'stable';
}
export function canonicalCarbStrategy(s: string): CarbLoadStrategy {
  const v = String(s || '').toLowerCase();
  if (['front','moderate','back','undulating','linear','direct'].includes(v)) return v as CarbLoadStrategy;
  return 'moderate';
}

/** Carb tolerance multiplier from PED/context (insulin/GH enhances glycogen capacity +20-30%). */
export function carbToleranceMult(cfg: BBContestPrepConfig): number {
  let m = 1;
  const ped = cfg.pedContext;
  if (ped?.insulinIU && ped.insulinIU > 0) m += 0.20;
  if (ped?.ghIU && ped.ghIU > 4) m += 0.15;
  else if (ped?.ghIU && ped.ghIU > 0) m += 0.08;
  if (cfg.enhanced) m += 0.05;
  return clamp(m, 1, 1.35);
}

/** Detect luteal-phase water retention risk (female). Supports variable 21–35 day cycles. */
export function isLutealPhase(cycleDay?: number, cycleLength?: number): boolean {
  if (cycleDay == null || !Number.isFinite(cycleDay)) return false;
  const d = Math.round(cycleDay);
  const len = cycleLength != null && Number.isFinite(cycleLength) ? clamp(Math.round(cycleLength), 21, 35) : 28;
  const lutealStart = Math.max(12, len - 14);
  const upper = cycleLength != null ? len : 35;
  return d >= lutealStart && d <= upper;
}

/**
 * Локальное «сегодня» в ISO (без UTC-сдвигов).
 *
 * Реализация одна — `core/local-date.localIsoDate`. Второй независимый
 * форматтер жил здесь и расходился с каноном при правках; экспорт оставлен
 * ради существующих вызовов, новые места импортируют `localIsoDate`.
 */
export const isoToday: () => string = localIsoDate;

function stablePlanHash(value: string): string {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(36);
}

function defaultContestPrepPlanId(cfg: BBContestPrepConfig, prepWeeks: number, taperWeeks: number): string {
  const identity = [
    cfg.sex, cfg.category, cfg.showDate, prepWeeks, taperWeeks,
    cfg.carbLoadStrategy, cfg.waterStrategy, cfg.sodiumStrategy,
    cfg.specialization ?? '', cfg.schedule?.wake ?? '', cfg.schedule?.stage ?? '',
  ].join('|');
  return `bbprep_${stablePlanHash(identity)}`;
}

/** Таймзона-безопасная арифметика ISO-дат (без toISOString-сдвигов). */
export function isoAddDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

/** Разница в календарных днях: bIso − aIso (положительно, если b позже). */
export function isoDiffDays(aIso: string, bIso: string): number {
  const a = new Date(`${aIso}T00:00:00`);
  const b = new Date(`${bIso}T00:00:00`);
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

function daysBetween(aIso: string, bIso: string): number {
  return isoDiffDays(aIso, bIso);
}

function timeMinus(timeStr: string, minutes: number): string {
  const [h, m] = timeStr.split(':').map(Number);
  const d = new Date(2000, 0, 1, Number.isFinite(h) ? h : 7, Number.isFinite(m) ? m : 0);
  d.setMinutes(d.getMinutes() - minutes);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function hasContraindication(cfg: BBContestPrepConfig, id: string): boolean {
  const list = (cfg.contraindications || []).map(c => c.trim().toLowerCase());
  const patterns: Record<string, RegExp> = {
    kidney: /kidney|kidneys|почк/,
    heart: /heart|серд/,
    hypertension: /hypertension|гипертон|давлен|blood.?pressure/,
    diabetes: /diabetes|диабет/,
    pregnancy: /pregnan|беремен/,
    lactation: /lactat|грудн.*корм|кормлен/,
    pylorus: /pylorus|пилор/,
    eating_disorder: /eating.?disorder|пищев|анорекс|булим/,
    bipolar: /bipolar|биполяр/,
    seizures: /seizure|обморок|судорог|syncope|epileps|эпилепс/,
    electrolyte: /electrolyte|электролит|гипонатрием|hyp[o]?natr/,
  };
  const re = patterns[id];
  return re ? list.some(c => re.test(c)) : false;
}

// ═══════════════════════════════════════════════════════════════════════════
// Валидация
// ═══════════════════════════════════════════════════════════════════════════

export function validateBBContestPrepConfig(
  cfg: BBContestPrepConfig,
  opts?: { allowPastShow?: boolean },
): ConfigValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const forced: Partial<BBContestPrepConfig> = {};

  if (!cfg) { errors.push('Конфиг отсутствует.'); return { ok: false, errors, warnings, forced }; }

  const profile = CATEGORY_PROFILES[cfg.category];
  if (!profile) errors.push(`Неизвестная категория: ${cfg.category}`);
  else if (profile.sex !== cfg.sex) errors.push(`Категория «${profile.label}» не соответствует полу «${cfg.sex}».`);

  if (!Number.isFinite(cfg.weightKg) || cfg.weightKg < 40 || cfg.weightKg > 200) {
    errors.push(`Вес ${cfg.weightKg} кг вне диапазона 40–200.`);
  }
  if (cfg.bodyFatPct != null && (!Number.isFinite(cfg.bodyFatPct) || cfg.bodyFatPct < 3 || cfg.bodyFatPct > 60)) {
    errors.push(`% жира ${cfg.bodyFatPct} вне диапазона 3–60.`);
  }
  if (!isValidIsoDate(cfg.showDate)) errors.push(`Дата шоу «${cfg.showDate}» некорректна (нужно ISO yyyy-mm-dd).`);
  else {
    const daysToShow = daysBetween(isoToday(), cfg.showDate);
    if (daysToShow < 0 && !(opts?.allowPastShow && daysToShow >= -120)) {
      errors.push('Дата шоу в прошлом.');
    }
  }
  if (!Number.isInteger(cfg.weeksOut) || cfg.weeksOut < 1 || cfg.weeksOut > 4) errors.push(`weeksOut ${cfg.weeksOut} вне диапазона 1–4.`);
  if (!['bb', 'classic', 'pl'].includes(cfg.trainingProtocol)) errors.push(`Неизвестный тренировочный протокол: ${cfg.trainingProtocol}`);
  if (!['front', 'moderate', 'back', 'undulating', 'linear', 'direct'].includes(cfg.carbLoadStrategy)) errors.push(`Неизвестная карб-стратегия: ${cfg.carbLoadStrategy}`);
  if (!['classic', 'moderate', 'minimal', 'stable', 'tapered', 'high'].includes(cfg.waterStrategy)) errors.push(`Неизвестная водная стратегия: ${cfg.waterStrategy}`);
  if (!['constant', 'cut_2d', 'cut_3d', 'stable', 'tapered'].includes(cfg.sodiumStrategy)) errors.push(`Неизвестная натриевая стратегия: ${cfg.sodiumStrategy}`);
  if (!['beginner', 'intermediate', 'advanced'].includes(cfg.experienceLevel)) errors.push(`Неизвестный уровень: ${cfg.experienceLevel}`);
  if (!Number.isFinite(cfg.prepCount) || cfg.prepCount < 0) errors.push(`prepCount ${cfg.prepCount} некорректен.`);
  if (cfg.schedule && (cfg.schedule.wake != null || cfg.schedule.stage != null)) {
    const okTime = (t?: string) => t == null || /^\d{2}:\d{2}$/.test(t);
    if (!okTime(cfg.schedule.wake) || !okTime(cfg.schedule.stage)) errors.push('schedule.wake/stage должны быть в формате HH:mm.');
  }
  // ── Соревнования и специализация ──
  const comps = Array.isArray(cfg.competitions) ? cfg.competitions : [];
  const compIds = new Set<string>();
  for (const c of comps) {
    if (!c || typeof c.id !== 'string' || !c.id.trim() || typeof c.name !== 'string' || !c.name.trim()) {
      errors.push('Каждое соревнование должно иметь id и название.');
      continue;
    }
    if (compIds.has(c.id)) errors.push(`Дублирующийся id соревнования: ${c.id}`);
    compIds.add(c.id);
    if (c.date != null && !isValidIsoDate(c.date)) errors.push(`Дата соревнования «${c.name}» некорректна (нужно ISO yyyy-mm-dd).`);
    if (c.priority != null && !['A', 'B', 'C'].includes(c.priority)) errors.push(`Приоритет соревнования «${c.name}» должен быть A/B/C.`);
  }
  if (cfg.mainCompetitionId && !compIds.has(cfg.mainCompetitionId)) {
    errors.push(`Главное соревнование ${cfg.mainCompetitionId} не найдено в списке.`);
  }
  if (comps.length > 0 && !cfg.mainCompetitionId && !comps.some(c => c.priority === 'A')) {
    warnings.push('💡 Укажите главное соревнование (или приоритет A) — пик-неделя строится под главный старт.');
  }
  if (comps.filter(c => c.priority === 'A').length > 1) {
    warnings.push('⚠ Несколько соревнований с приоритетом A — выберите одно главное (mainCompetitionId).');
  }
  if (cfg.specialization != null && !(cfg.specialization in CONTEST_SPECIALIZATION_LABELS)) {
    errors.push(`Неизвестная специализация: ${cfg.specialization}`);
  }

  // ── Принудительные безопасные моды по противопоказаниям ──
  for (const id of KNOWN_CONTRAINDICATIONS) {
    if (!hasContraindication(cfg, id)) continue;
    const labelMap: Record<string,string> = { kidney:'почки', heart:'сердце', hypertension:'гипертония', diabetes:'диабет', pregnancy:'беременность', lactation:'грудное вскармливание', pylorus:'стритоз', eating_disorder:'РПП', bipolar:'биполярное расстройство', seizures:'судороги', electrolyte:'электролиты' };
    const label = labelMap[id] ?? id;
    warnings.push(`⚠ Противопоказание (${label}): агрессивные водные/натриевые манипуляции опасны.`);
    const canonWater = canonicalWaterStrategy(cfg.waterStrategy);
    const canonSodium = canonicalSodiumStrategy(cfg.sodiumStrategy);
    if (canonWater !== 'stable') {
      forced.waterStrategy = 'stable';
      warnings.push('Водная стратегия принудительно переведена в «stable» (без load/cut).');
    }
    if (canonSodium !== 'stable') {
      forced.sodiumStrategy = 'stable';
      warnings.push('Натриевая стратегия принудительно переведена в «stable» (натрий не трогаем).');
    }
    if (cfg.carbLoadStrategy !== 'moderate' && cfg.carbLoadStrategy !== 'linear') {
      forced.carbLoadStrategy = 'moderate';
      warnings.push('Карб-загрузка принудительно переведена в «moderate» (умеренная).');
    }
  }
  // Диуретик — всегда force stable, даже без явных противопоказаний в списке
  if (cfg.pedContext?.diuretic) {
    if (canonicalWaterStrategy(cfg.waterStrategy) !== 'stable') {
      forced.waterStrategy = 'stable';
      warnings.push('⛔ Диуретик указан: водная стратегия принудительно «stable» — манипуляции с водой запрещены без врача.');
    }
    if (canonicalSodiumStrategy(cfg.sodiumStrategy) !== 'stable') {
      forced.sodiumStrategy = 'stable';
      warnings.push('⛔ Диуретик указан: натрий принудительно «stable».');
    }
  }

  // ── Рекомендательные warnings ──
  if (cfg.experienceLevel === 'beginner' || cfg.prepCount === 0) {
    warnings.push('💡 Первый пик (или новичок): минимум манипуляций — вода minimal, натрий constant, карбс moderate. Нарабатывайте опыт, не рискуйте формой.');
  }
  // PRO-3 Э5 (Homer 2024 RCT: эффект на грани ошибки, ответ индивидуален): direct — для опытных.
  if (canonicalCarbStrategy(cfg.carbLoadStrategy) === 'direct' && (cfg.experienceLevel === 'beginner' || cfg.prepCount === 0)) {
    warnings.push('⚠ Загрузка «без деплеции» (direct) — для опытных с trial-прогоном: новичку безопаснее moderate/front после репетиции (Homer 2024 RCT).');
  }
  if (cfg.sex === 'female') {
    warnings.push('⚠ Женщины: вода не ниже 1.5–2 л/день, натрий не ниже 800 мг — риск гипонатриемии выше при меньшей массе.');
  }
  if (cfg.sex === 'female' && cfg.bodyFatPct != null && cfg.bodyFatPct < 14) {
    warnings.push(`⚠ RED-S: % жира ${cfg.bodyFatPct}% при подготовке — риск нарушений цикла и костного здоровья; контроль энергии/железа и мед-оценка (темп ≤ 0.5%/нед).`);
  }
  if (profile && profile.light) {
    warnings.push(`⚠ Категория «${profile.label}»: не пересушивать — судьи хотят мягкую сухость, агрессивные water/sodium-протоколы ломают look.`);
  }
  if (profile && cfg.bodyFatPct != null && cfg.bodyFatPct - profile.targetBodyFatPct > 2) {
    warnings.push(`⚠ Готовность: % жира ${cfg.bodyFatPct}% при цели ~${profile.targetBodyFatPct}% — до сухости не дожато. Карб-загрузка даст залив: выбирайте moderate/back и мягкий water cut.`);
  }
  if (cfg.enhanced && canonicalWaterStrategy(cfg.waterStrategy) === 'high') {
    warnings.push('⚠ Курс + классический water cut: диуретики — ТОЛЬКО по назначению врача. Контроль K/Mg обязателен (судороги, аритмия).');
  }
  if (canonicalWaterStrategy(cfg.waterStrategy) === 'high') {
    warnings.push('⚠ Классический water load/cut — экстремальная манипуляция: контроль электролитов (K+ 3000–4700 мг, Mg 300–400 мг), риск гипонатриемии/судорог.');
    if (!cfg.confirmedManipulation) warnings.push('⛔ High water требует явного подтверждения (confirmedManipulation) и пробного пика — иначе будет применён stable.');
    if (!cfg.hasTrialPeak) warnings.push('💡 High water без пробного пика опасен: сделайте trial peak за 21-28 дней.');
  }
  if (canonicalWaterStrategy(cfg.waterStrategy) === 'tapered' && !cfg.confirmedManipulation) {
    warnings.push('💡 Tapered вода — умеренная манипуляция: убедитесь что кондиция позволяет, иначе выбирайте stable.');
  }
  // SGLT1 guard: натрий срезается во время карб-загрузки — дросселирует SGLT1
  const canonNa = canonicalSodiumStrategy(cfg.sodiumStrategy);
  const isLoadingStrategy = ['front','moderate','back','undulating','linear','direct'].includes(cfg.carbLoadStrategy);
  if (isLoadingStrategy && canonNa !== 'stable') {
    warnings.push('⚠ SGLT1: натрий срезается во время карб-загрузки — глюкоза (SGLT1) требует Na для транспорта. Держите натрий stable до D-1.');
  }
  if (isLutealPhase(cfg.cycleDay)) {
    warnings.push('ℹ️ Лютеиновая фаза (15-28 день цикла): задержка воды +0.5-1кг ожидается — вода не ниже 2.5л, натрий не ниже 2000мг.');
  }

  return { ok: errors.length === 0, errors, warnings, forced };
}

/** Применить force-моды к конфигу (не меняет входной объект). */
export function applyForcedModes(cfg: BBContestPrepConfig): BBContestPrepConfig {
  const { forced } = validateBBContestPrepConfig(cfg);
  return { ...cfg, ...forced };
}

// ═══════════════════════════════════════════════════════════════════════════
// PRO-2 P1: гейт агрессивных водных манипуляций (back-compat: движок НЕ форсит,
// гейт применяется на UI-поверхностях сборки; см. BbAutoConstructor: high без
// trial блокируется до сборки). high/classic вода без trial И без confirm =
// locked → stable. Tapered вода/натрий — только warning (умеренная манипуляция).
// ═══════════════════════════════════════════════════════════════════════════

/** Запрошена ли агрессивная водная манипуляция (high/classic load+cut). */
export function manipulationRequestedHighWater(cfg: BBContestPrepConfig): boolean {
  return canonicalWaterStrategy(cfg.waterStrategy) === 'high';
}

/** PRO-2 P1: заблокирована ли high-манипуляция без обоих обязательных подтверждений. */
export function manipulationLockedFor(cfg: BBContestPrepConfig): boolean {
  if (!manipulationRequestedHighWater(cfg)) return false;
  return cfg.hasTrialPeak !== true || cfg.confirmedManipulation !== true;
}

export function applyManipulationGate(cfg: BBContestPrepConfig): BBContestPrepConfig {
  if (!manipulationLockedFor(cfg)) return cfg;
  return { ...cfg, waterStrategy: 'stable' as WaterStrategy };
}

export function contestPrepRequiresReview(cfg: BBContestPrepConfig): boolean {
  if (professionalReviewConditions(cfg.contraindications).length > 0) return true;
  return cfg.sex === 'female' && cfg.bodyFatPct != null && cfg.bodyFatPct < 14;
}

export function contestPrepSafetyBlocked(cfg: BBContestPrepConfig): boolean {
  const water = canonicalWaterStrategy(cfg.waterStrategy);
  const sodium = canonicalSodiumStrategy(cfg.sodiumStrategy);
  const manipulationRequested = water !== 'stable' || sodium !== 'stable';
  return (contestPrepRequiresReview(cfg) && manipulationRequested) || manipulationLockedFor(cfg);
}

export function applyContestPrepSafetyGate(cfg: BBContestPrepConfig): BBContestPrepConfig {
  const forced = applyForcedModes(cfg);
  if (!contestPrepSafetyBlocked(forced)) return forced;
  return { ...forced, waterStrategy: 'stable' as WaterStrategy, sodiumStrategy: 'stable' as SodiumStrategy };
}


export function manipulationLockNote(cfg: BBContestPrepConfig): string | null {
  const gate = applyForcedModes(cfg);
  if (contestPrepRequiresReview(gate) && (canonicalWaterStrategy(gate.waterStrategy) !== 'stable' || canonicalSodiumStrategy(gate.sodiumStrategy) !== 'stable')) {
    return '🔒 Водно-натриевые манипуляции закрыты до профессиональной оценки состояния здоровья.';
  }
  if (manipulationLockedFor(gate)) {
    return '🔒 High water/load+cut требует и успешного trial peak, и явного подтверждения.';
  }
  return null;
}

// ═══════════════════════════════════════════════════════════════════════════
// Тренировочный тапер (canonical BB-кривая; PL/classic — из Библиотеки методик)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Каноническая BB-кривая тапера (современный подход, Bosquet 2005 + Helms 2022):
 * объём снижается (90% → 60%), ИНТЕНСИВНОСТЬ сохраняется (95% → 85%),
 * RIR 2–4 (никакого автоматического RIR 0 и отказных серий),
 * без новых упражнений и тяжёлых эксцентрических нагрузок.
 */
const BB_TAPER_CURVE: Array<Pick<TrainingTaperWeek, 'label' | 'volumePct' | 'intensityPct' | 'rirMin' | 'rirMax' | 'focus' | 'deloadBefore'>> = [
  { label: 'Подводящая', volumePct: 0.90, intensityPct: 0.95, rirMin: 2, rirMax: 3, focus: 'Объём слегка снижен, рабочие веса сохраняются, без отказа', deloadBefore: true },
  { label: 'Taper-2', volumePct: 0.85, intensityPct: 0.95, rirMin: 2, rirMax: 3, focus: 'Снижение объёма (80–90%), интенсивность сохраняется, RIR 2–3', deloadBefore: false },
  { label: 'Taper-1', volumePct: 0.70, intensityPct: 0.90, rirMin: 2, rirMax: 4, focus: 'Объём 60–75%, вес в разумных пределах, RIR 2–4', deloadBefore: false },
  { label: 'Финал', volumePct: 0.60, intensityPct: 0.85, rirMin: 2, rirMax: 4, focus: 'Минимум объёма, памп-акцент, без отказа', deloadBefore: false },
];

/** Per-muscle тапер-мультипликаторы (проф-уровень): ноги/спина режутся раньше, грудь/дельты дольше держат объём. */
export const PER_MUSCLE_TAPER_MULT: Record<string, number[]> = {
  quads: [0.90, 0.75, 0.55, 0.45],
  hamstrings: [0.90, 0.75, 0.55, 0.45],
  glutes: [0.90, 0.75, 0.55, 0.45],
  calves: [0.90, 0.75, 0.55, 0.45],
  legs: [0.90, 0.75, 0.55, 0.45],
  back: [0.85, 0.70, 0.60, 0.50],
  back_width: [0.85, 0.70, 0.60, 0.50],
  back_thickness: [0.85, 0.70, 0.60, 0.50],
  chest: [0.95, 0.85, 0.70, 0.60],
  shoulders: [0.95, 0.85, 0.70, 0.60],
  delt_front: [0.95, 0.85, 0.70, 0.60],
  delt_mid: [0.95, 0.85, 0.70, 0.60],
  delt_rear: [0.95, 0.85, 0.70, 0.60],
  biceps: [0.95, 0.85, 0.70, 0.60],
  triceps: [0.95, 0.85, 0.70, 0.60],
  abs: [0.95, 0.85, 0.70, 0.60],
  traps: [0.95, 0.85, 0.70, 0.60],
};

export function getPerMuscleTaperMult(muscle: string, weekIdx: number): number {
  const key = muscle.toLowerCase();
  const arr = PER_MUSCLE_TAPER_MULT[key] || PER_MUSCLE_TAPER_MULT.chest;
  return arr[Math.min(weekIdx, arr.length - 1)] ?? 0.60;
}

export function buildTrainingTaper(cfg: BBContestPrepConfig, opts?: { volumeMult?: number; skipConfigModifiers?: boolean; allowPastShow?: boolean }): TrainingTaperWeek[] {
  const v = validateBBContestPrepConfig(cfg, { allowPastShow: opts?.allowPastShow });
  if (!v.ok) return [];
  const eff = applyContestPrepSafetyGate(cfg);
  const source = eff.trainingProtocol === 'bb'
    ? BB_TAPER_CURVE
    : getPeakingProtocol(eff.trainingProtocol).weeks;
  const mods = opts?.skipConfigModifiers ? {} : buildTaperModifiers({ cfg: eff, experience: eff.experience });
  const weeksOut = mods.taperLength ?? eff.weeksOut;
  const selected = source.slice(-weeksOut);
  const n = selected.length;
  const vm = Number(opts?.volumeMult) && (opts?.volumeMult as number) > 0 ? Math.min(1, opts!.volumeMult as number) : 1;
  const volM = (mods.volumeMult ?? 1) * vm;
  const intM = mods.intensityMult ?? 1;
  const rirS = mods.rirShift ?? 0;
  return selected.map((w, i) => ({
    weekOffset: -(n - i),
    label: w.label,
    volumePct: Math.round(w.volumePct * volM * 100) / 100,
    intensityPct: Math.round(w.intensityPct * intM * 100) / 100,
    rirMin: Math.max(0, w.rirMin + rirS),
    rirMax: Math.max(0, w.rirMax + rirS),
    focus: w.focus,
    deloadBefore: w.deloadBefore,
  }));
}

/**
 * Фаза 3.12: адаптивный тапер по усталости/ACWR/sRPE (аналог PL lms-taper-coach).
 * Раньше длительность тапера была жёстко cfg.weeksOut (1-4). Теперь рекомендация
 * удлиняет тапер/снижает объём при высокой усталости, ACWR danger, sRPE-перегрузке.
 */
export interface BBTaperRecommendation {
  weeksOut: number;
  volumeMult: number;
  reasons: string[];
}

/** sRPE (Foster): монотонность = mean/sd, strain = totalLoad × monotony (или sum(RPE) для 1..10). */
export function sRPEAdjustment(sessions?: Array<{ sRPE?: number; loadAU?: number; durationMin?: number }>): { monotony: number; strain: number; mean: number; isRpeScale: boolean } {
  if (!sessions || sessions.length === 0) return { monotony: 0, strain: 0, mean: 0, isRpeScale: true };
  const vals = sessions
    .map(s => {
      const rpe = Number(s.sRPE);
      const dur = Number(s.durationMin);
      const explicitAu = Number(s.loadAU);
      if (Number.isFinite(explicitAu) && explicitAu > 0) return { val: explicitAu, isRpe: false };
      if (Number.isFinite(rpe) && rpe > 0 && Number.isFinite(dur) && dur > 0) return { val: rpe * dur, isRpe: false };
      if (Number.isFinite(rpe) && rpe > 0) return { val: rpe, isRpe: rpe <= 10 };
      return null;
    })
    .filter((v): v is { val: number; isRpe: boolean } => v !== null);
  if (vals.length < 3) return { monotony: 0, strain: 0, mean: 0, isRpeScale: true };
  const nums = vals.map(v => v.val);
  const isRpeScale = vals.every(v => v.isRpe);
  const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
  const variance = nums.reduce((a, b) => a + (b - mean) ** 2, 0) / nums.length;
  const sd = Math.sqrt(variance);
  const monotony = sd > 0 ? Math.min(4, mean / sd) : (mean > 0 ? 2 : 0);
  const totalLoad = nums.reduce((a, b) => a + b, 0);
  const fosterStrain = isRpeScale ? totalLoad : totalLoad * monotony;
  return { monotony: Math.round(monotony * 100) / 100, strain: Math.round(fosterStrain), mean: Math.round(mean * 100) / 100, isRpeScale };
}

export function recommendBBTaperConfig(input: {
  fatigue?: number;
  /** `null` = ACWR не измерен (нет sRPE-данных) — не 0 и не норма (ядро P3-5). */
  acwrRatio?: number | null;
  recentSessions?: Array<{ sRPE?: number; loadAU?: number; durationMin?: number }>;
  baseWeeksOut?: number;
}): BBTaperRecommendation {
  const reasons: string[] = [];
  let weeksOut = Math.min(4, Math.max(1, Math.round(input.baseWeeksOut ?? 2)));
  let volumeMult = 1;
  const fatigue = Number(input.fatigue);
  if (Number.isFinite(fatigue)) {
    if (fatigue >= 80) { weeksOut = Math.max(weeksOut, 3); reasons.push('Высокая усталость — taper 3 нед'); }
    else if (fatigue >= 60) { weeksOut = Math.max(weeksOut, 2); reasons.push('Умеренная усталость — taper ≥2 нед'); }
  }
  // Ядро P3-5 (аудит 2026-11): `null` = ACWR не измерен. `Number(null) === 0` давало
  // ложный «недогруз» и сокращало taper по несуществующему измерению.
  const acwr = input.acwrRatio == null ? null : Number(input.acwrRatio);
  if (acwr != null && Number.isFinite(acwr)) {
    if (acwr > 1.5) { weeksOut = Math.max(weeksOut, 3); volumeMult *= 0.85; reasons.push(`ACWR ${acwr.toFixed(2)} — опасная зона: taper удлинён, объём −15%`); }
    else if (acwr > 1.3) { weeksOut = Math.max(weeksOut, 3); reasons.push(`ACWR ${acwr.toFixed(2)} — зона осторожности: taper 3 нед`); }
    else if (acwr < 0.8) { weeksOut = Math.min(weeksOut, 2); reasons.push(`ACWR ${acwr.toFixed(2)} — недогруз: taper 2 нед`); }
  }
  const srpe = sRPEAdjustment(input.recentSessions);
  const sessCount = (input.recentSessions ?? []).filter(s => Number(s.sRPE) > 0 || Number(s.loadAU) > 0).length;
  // AU-шкала (RPE×мин): Foster strain > 2000 или монотонность >= 2.0 при высоком RPE.
  // Для чистых 1–10 RPE без длительности: требуется ≥4 сессии и mean >= 8.5 (3 одинаковые сессии RPE 8 не дают ложную перегрузку).
  const overloadByAu = !srpe.isRpeScale && (srpe.strain > 2000 || (srpe.monotony >= 2 && srpe.mean >= 8));
  const overloadByRpe = srpe.isRpeScale && ((sessCount >= 4 && srpe.monotony >= 2 && srpe.mean >= 8.5) || srpe.mean >= 9.5);
  if (overloadByAu || overloadByRpe) {
    weeksOut = Math.max(weeksOut, 3);
    volumeMult *= 0.9;
    reasons.push(`sRPE: mean ${srpe.mean}, monotony ${srpe.monotony} — перегрузка: taper 3 нед, объём −10%`);
  }
  return { weeksOut: Math.min(4, Math.max(1, weeksOut)), volumeMult, reasons };
}

/** Применить адаптивную рекомендацию к конфигу тапера — идемпотентный хелпер:
 *  UI применяет рекомендацию к своим стейтам (weeksOut/volume) напрямую.
 *  PRO-3 Э12: тонкая обёртка удалена (не давала ничего сверх `rec.weeksOut`). */

// ═══════════════════════════════════════════════════════════════════════════
// Пик-неделя: 7 дней (день 7 = шоу)
// ═══════════════════════════════════════════════════════════════════════════

// Кэш buildPeakWeek: пик-неделя вызывается per-day из hot path планировщика
// (nutritionTargetsForPrepDate для каждого дня плана) — повторные сборки
// с одинаковыми ключами не пересчитываются.
const _peakWeekCache = new Map<string, PeakWeekDayPlan[]>();
function peakWeekCacheKey(eff: BBContestPrepConfig): string {
  // Фаза 3.17: ключ должен покрывать ВСЕ поля, влияющие на buildPeakWeek, иначе
  // два конфига, различающиеся bodyFatPct/pedContext/cycleDay/specialization/
  // hasTrialPeak/heightCm/confirmedManipulation, получали закэшированный результат.
  const parts: Array<string | number | boolean | null | undefined> = [
    eff.sex, eff.category, eff.weightKg, eff.carbLoadStrategy, eff.waterStrategy, eff.sodiumStrategy,
    eff.bodyFatPct, eff.heightCm, eff.cycleDay, eff.hasTrialPeak, eff.experienceLevel, eff.prepCount,
    eff.enhanced ? 1 : 0,
    eff.confirmedManipulation, eff.preferLowFiberCarbs, eff.creatineStrategy,
    eff.pedContext?.ghIU, eff.pedContext?.trenMg, eff.pedContext?.testMg, eff.pedContext?.nandMg,
    eff.pedContext?.insulinIU, eff.pedContext?.t3Mcg, eff.pedContext?.anavarMg, eff.pedContext?.diuretic ? 1 : 0,
    eff.specialization,
    eff.allergens?.join(',') ?? '',
    eff.showDate,
    eff.schedule?.stage ?? '', eff.schedule?.wake ?? '',
    // 26.09.2026 (аудит): contraindications и glycogenLevel влияют на buildPeakWeek
    // (safety-gate форсит stable-моды; glycogen корректирует бюджет). Без них два
    // конфига с разными противопоказаниями получали ОДИН кэш-результат (напр. tapered
    // для пациента с почками). Ключ дополнен — кэш не смешивает разные конфиги.
    eff.contraindications?.slice().sort().join(',') ?? '',
    eff.glycogenLevel ?? '',
  ];
  return parts.map(p => String(p ?? '')).join('|');
}
function peakWeekCached(eff: BBContestPrepConfig, carbDoseGPerKg?: number): PeakWeekDayPlan[] {
  const key = `${peakWeekCacheKey(eff)}|dose:${carbDoseGPerKg ?? ''}`;
  const hit = _peakWeekCache.get(key);
  if (hit) return hit;
  const built = buildPeakWeek(eff, carbDoseGPerKg != null ? { carbDoseGPerKg } : undefined);
  if (_peakWeekCache.size >= 32) {
    const firstKey = _peakWeekCache.keys().next().value;
    if (firstKey) _peakWeekCache.delete(firstKey);
  }
  _peakWeekCache.set(key, built);
  return built;
}

interface DayTraining {
  type: string;
  minutes: number;
  details: string[];
}

/** PRO peak-week training: per-group last-hard (ноги D-6 → спина D-5 → верх D-4 → руки памп D-2);
 * объём −40–60%, RIR 2–3, без отказа и новых движений (Homer 2024, weightlifting-обзор 2026). */
const TRAINING_BY_PHASE: Record<PeakDayPhase, DayTraining> = {
  deplete_1: {
    type: 'Верх + низ лёгкий (последний низ D-6)',
    minutes: 35,
    details: [
      '2 круга верх (жим/тяга/плечи) + 1 круг низ лёгко — 8-12 повт, ~60% веса, RIR 2-3, пауза 90 сек',
      'Ноги сегодня в последний раз (дальше — только прогулки и позы). Без отказа и без новых упражнений (Homer 2024 без брутальной деплеции)',
      'Цель — лёгкое опорожнение гликогена, не ЦНС-краш',
    ],
  },
  deplete_2: {
    type: 'Верх лёгкий (низ — отдых)',
    minutes: 35,
    details: [
      '2 круга: жим/тяги/плечи — 8-12 повт, ~60%, RIR 2-3. Низ НЕ трогаем (last hard ног был D-6)',
      'Техника приоритет, не памп. При признаках перегруза — пропустите',
    ],
  },
  deplete_3: {
    type: 'Верх памп / прогулка (низ и спина — отдых)',
    minutes: 20,
    details: [
      '1 круг верх памп 12-15 повт, 50% веса, RIR 3 (спина и низ уже отдыхают: last hard D-5/D-6)',
      'Альтернатива — прогулка 30 мин + позирование 15 мин',
    ],
  },
  load_1: { type: 'Отдых', minutes: 0, details: ['Без тренировки — гликоген наполняется. Лёгкая прогулка 20 мин + позирование 20 мин.'] },
  load_2: { type: 'Отдых', minutes: 0, details: ['Полный покой. Позирование 25 мин, растяжка, сон 8-9ч.'] },
  load_3: { type: 'Отдых', minutes: 0, details: ['Полный покой. Прогон обязательной программы 15 мин, ранний сон.'] },
  load_4: { type: 'Отдых', minutes: 0, details: ['Полный покой (поздняя загрузка). Позирование 20 мин, вода по плану.'] },
  peak: { type: 'Отдых / лёгкий памп 10 мин', minutes: 10, details: ['Только если «плоско»: 1 круг верх лёгкий 12-15 повт, 50%. Иначе — покой.'] },
  peak_2: { type: 'Отдых / лёгкий памп 10 мин', minutes: 10, details: ['D-1: покой или 1 круг верх 12-15 повт, 50% (только при «плоско»). Угли малыми порциями, вода по плану.'] },
  show: {
    type: 'Памп-рутина backstage',
    minutes: 20,
    details: [
      'Резинки/отжимания/лёгкие гантели: 12-15 повт, 2 круга, без отказа, пауза 60 сек',
      'Цель — налить мышцы кровью, не утомить. Между выходами — глотки воды, хлебцы 20г',
    ],
  },
};

const POSING_BY_DAY: Record<number, number> = { 1: 20, 2: 20, 3: 25, 4: 30, 5: 30, 6: 45, 7: 60 };
const STEPS_BY_DAY: Record<number, number> = { 1: 12000, 2: 12000, 3: 10000, 4: 9000, 5: 8000, 6: 6000, 7: 4000 };

// ═══════════════════════════════════════════════════════════════════════════
// PRO-2 P4: последний тяжёлый день по группам (ноги раньше верха —
// weightlifting-обзор 2026: deadlift 6–8д, squat 5–6.5д, bench 3–5д до старта;
// в BB-терминах: ноги D-6, спина D-5, грудь/дельты D-4, руки — только памп D-2).
// Тапер держит вес (≥85%), делод роняет всё — разные инструменты (Bell 2025).
// ═══════════════════════════════════════════════════════════════════════════

/** Последний тяжёлый день группы (D-N до шоу; памп-дни — отдельно). */
export const LAST_HARD_BY_GROUP: Record<string, string> = {
  legs: 'D-6 — последний тяжёлый низ (присед-паттерн/RDL), дальше только прогулки и позы',
  quads: 'D-6 — последний тяжёлый низ (присед-паттерн/RDL), дальше только прогулки и позы',
  hamstrings: 'D-6 — последний тяжёлый низ (присед-паттерн/RDL), дальше только прогулки и позы',
  glutes: 'D-6 — последний тяжёлый низ (присед-паттерн/RDL), дальше только прогулки и позы',
  calves: 'D-6 — последний тяжёлый низ, дальше только прогулки и позы',
  back: 'D-5 — последняя тяжёлая спина (тяги без отказа, RIR 2–3)',
  back_width: 'D-5 — последняя тяжёлая спина (тяги без отказа, RIR 2–3)',
  back_thickness: 'D-5 — последняя тяжёлая спина (тяги без отказа, RIR 2–3)',
  chest: 'D-4 — последний умеренный верх (памп 12–15, ~60%), дальше отдых',
  shoulders: 'D-4 — последний умеренный верх (памп 12–15, ~60%), дальше отдых',
  delt_front: 'D-4 — последний умеренный верх (памп 12–15, ~60%), дальше отдых',
  delt_mid: 'D-4 — последний умеренный верх (памп 12–15, ~60%), дальше отдых',
  delt_rear: 'D-4 — последний умеренный верх (памп 12–15, ~60%), дальше отдых',
  biceps: 'D-2 — только памп 1 круг 12–15 повт, 50% (без тяжёлой работы)',
  triceps: 'D-2 — только памп 1 круг 12–15 повт, 50% (без тяжёлой работы)',
  forearms: 'D-2 — только памп 1 круг 12–15 повт, 50% (без тяжёлой работы)',
  abs: 'D-2 — только памп 1 круг 12–15 повт, 50% (без тяжёлой работы)',
  traps: 'D-4 — последний умеренный верх (памп 12–15, ~60%), дальше отдых',
};

/** Последний тяжёлый день мышцы (канонический ключ → строка; неизвестная → верх D-4). */
export function lastHardDayForMuscle(muscle: string | null | undefined): string {
  const key = String(muscle || '').toLowerCase();
  return LAST_HARD_BY_GROUP[key]
    ?? LAST_HARD_BY_GROUP[['quads', 'hamstrings', 'glutes', 'calves'].includes(key) ? 'legs' : 'chest']
    ?? LAST_HARD_BY_GROUP.chest;
}

/** Explainer «тапер ≠ делод» для шага contest (строка, без новой математики). */
export const TAPER_VS_DELOAD_NOTE =
  '📉 Тапер держит вес (≥85%) и режет только объём — готовность к сцене. Делод роняет всё (вес ×0.6, RIR+3) — восстановление внутри цикла. У вас наложен тапер (Bell 2025).';

// ═══════════════════════════════════════════════════════════════════════════
// PRO-2 P4-wire: per-group last-hard в сессиях пик-недели (не только чипы).
// si 0..6 → день D-6..D-0 (sessionDN = 6 − si). Сессия, чья доминантная группа
// уже прошла свой last-hard, уходит в отдых (ноги D-6, спина D-5, верх D-4);
// руки/пресс — памп без ограничений (памп-дни и так покой по фазам).
// ═══════════════════════════════════════════════════════════════════════════

type PeakFamily = 'legs' | 'back' | 'chest' | 'arms';

/** Последний «день N» (D-N) группы: позже этого дня группа не тренируется. */
export const LAST_HARD_DN: Record<PeakFamily, number> = {
  legs: 6,   // ноги: только D-6, дальше прогулки/позы
  back: 5,   // спина: по D-5 включительно
  chest: 4,  // грудь/дельты/трапы: по D-4 включительно (памп)
  arms: 0,   // руки/пресс: памп до сцены, жёсткого last-hard нет
};

const LEGS_SET = ['legs', 'quads', 'hamstrings', 'glutes', 'calves'];
const BACK_SET = ['back', 'back_width', 'back_thickness'];
const CHEST_SET = ['chest', 'shoulders', 'delt_front', 'delt_mid', 'delt_rear', 'traps'];

/** Семья мышцы для last-hard (неизвестная → null = без ограничений, back-compat). */
export function peakFamilyOf(muscle: string | null | undefined): PeakFamily | null {
  const m = String(muscle || '').toLowerCase();
  if (!m) return null;
  if (LEGS_SET.includes(m)) return 'legs';
  if (BACK_SET.includes(m)) return 'back';
  if (CHEST_SET.includes(m)) return 'chest';
  if (['biceps', 'triceps', 'forearms', 'abs'].includes(m)) return 'arms';
  return null;
}

/** Доминантная семья сессии (мода мышц упражнений; пустая → null). */
export function dominantPeakFamily(session: { exercises?: Array<{ muscle?: string }> }): PeakFamily | null {
  const counts = new Map<PeakFamily, number>();
  for (const e of session.exercises ?? []) {
    const f = peakFamilyOf((e as { muscle?: string })?.muscle);
    if (f) counts.set(f, (counts.get(f) ?? 0) + 1);
  }
  let best: PeakFamily | null = null;
  let bestN = 0;
  for (const [f, n] of counts) {
    if (n > bestN) { best = f; bestN = n; }
  }
  return best;
}

const PEAK_FAMILY_RU: Record<PeakFamily, string> = {
  legs: 'ноги', back: 'спина', chest: 'верх', arms: 'руки',
};

export function buildPeakWeek(cfg: BBContestPrepConfig, opts?: { carbDoseGPerKg?: number; glycogenLevel?: number; allowPastShow?: boolean }): PeakWeekDayPlan[] {
  const v = validateBBContestPrepConfig(cfg, { allowPastShow: opts?.allowPastShow });
  if (!v.ok) return [];
  const eff = applyContestPrepSafetyGate(cfg);
  const profile = CATEGORY_PROFILES[eff.category];
  const isFemale = eff.sex === 'female';
  const w = eff.weightKg;
  // Strategy canonicalization (legacy compat)
  const strat = canonicalCarbStrategy(eff.carbLoadStrategy) as CarbLoadStrategy;
  const phases = PHASES_BY_STRATEGY[strat] ?? PHASES_BY_STRATEGY.moderate;

  const proteinG = Math.round(w * profile.proteinGPerKg);
  const potassiumMg = isFemale ? 3500 : 4000;

  // ── PRO CARB MODEL: total budget 8-12 г/кг total за 36-48ч, распределённый по стратегии ──
  // Escalante 2021: 8-12 total, не в день. Ранее было 21-24 total — гарантированный spill.
  const tolMult = carbToleranceMult(eff);
  const [budgetMin, budgetMax] = profile.carbTotalBudgetGPerKg;
  // Бюджет total = среднее * вес * tolerance, кламп по категории
  const budgetMidPerKg = (budgetMin + budgetMax) / 2;
  const rawBudget = w * budgetMidPerKg * tolMult;
  // P0-3: гликоген-коррекция дозы (Burke 2011): низкий гликоген → +15% бюджета
  const glycAdj = glycogenAdjustedDose(1, opts?.glycogenLevel ?? eff.glycogenLevel);
  const adjRawBudget = Math.round(rawBudget * glycAdj);
  // PRO-2 P2: явная доза из trial (trialCarbDoseGPerKg) приоритетнее среднего —
  // кламп по категории сохраняется (без trial путь байт-в-байт).
  const dosePerKg = opts?.carbDoseGPerKg != null && Number.isFinite(opts.carbDoseGPerKg)
    ? clamp(opts.carbDoseGPerKg, budgetMin, budgetMax)
    : null;
  const totalBudget = dosePerKg != null
    ? Math.round(w * dosePerKg)
    // 26.09.2026 (аудит): используем adjRawBudget (glycogenAdjustedDose), а не rawBudget —
    // прежний код считал adjRawBudget и НЕ применял (glycogenLevel не влиял на бюджет).
    // При нормальном гликогене glycAdj=1 → байт-в-байт с прежним поведением.
    : clamp(adjRawBudget, Math.round(w * budgetMin), Math.round(w * budgetMax * tolMult));
  const distribution = CARB_DISTRIBUTION[strat] ?? CARB_DISTRIBUTION.moderate;
  // load-дни: распределить бюджет по долям; деплеция — мягкая 1.2-1.8 г/кг (Homer 2024 без брутальной деплеции)
  // Для новичков/без trial — повышенная деплеция (не ниже 1.5 для light), для опытных с trial — можно 0.9
  const depleteBase = profile.depleteCarbsGPerKg;
  // Если нет trial и beginner — поднимаем деплецию до минимум 1.5 для safety (не резать до 0.7)
  const depleteBoost = (!eff.hasTrialPeak && (eff.experienceLevel === 'beginner' || eff.prepCount === 0)) ? 0.6 : 0;
  const depleteCarbs = clamp(Math.round(w * (depleteBase + depleteBoost)), isFemale ? 60 : 80, isFemale ? 140 : 180);
  // Peak/show — умеренные остатки, не загрузка: peak 1.8-2.2, show 1.4-1.8 (как было, но от tolerance)
  const peakCarbs = clamp(Math.round(w * (isFemale ? 1.8 : 2.2) * Math.min(1.1, tolMult)), 90, 260);
  const showCarbs = clamp(Math.round(w * (isFemale ? 1.4 : 1.8) * Math.min(1.1, tolMult)), 80, 220);
  // Маппинг load_1..N на долю бюджета (нормализация гарантирует распределение 100% бюджета)
  const loadBudgets: Record<string, number> = {};
  const loadPhases = phases.filter(p => p.startsWith('load'));
  const rawShares = loadPhases.map((_, i) => distribution[i] ?? (1 / Math.max(1, loadPhases.length)));
  const shareSum = rawShares.reduce((a, b) => a + b, 0);
  loadPhases.forEach((p, i) => {
    const share = shareSum > 0 ? rawShares[i] / shareSum : (1 / Math.max(1, loadPhases.length));
    loadBudgets[p] = Math.round(totalBudget * share);
  });

  const carbsForPhase = (phase: PeakDayPhase): number => {
    if (phase.startsWith('deplete')) return depleteCarbs;
    if (loadBudgets[phase] != null) return loadBudgets[phase];
    if (phase === 'peak' || phase === 'peak_2') return peakCarbs;
    if (phase === 'show') return showCarbs;
    return depleteCarbs;
  };

  // ── PRO WATER MODEL: stable/tapered/high с учётом роста, leanMass/BSA, luteal, GH ──
  const height = eff.heightCm && eff.heightCm > 120 && eff.heightCm < 230 ? eff.heightCm : (isFemale ? 164 : 178);
  const leanMass = eff.bodyFatPct ? w * (1 - eff.bodyFatPct / 100) : w * 0.85;
  // Du Bois BSA = 0.007184 * W^0.425 * H^0.725, упрощённая: sqrt(W*H/3600)
  const bsa = Math.sqrt((w * height) / 3600);
  const canonWater = canonicalWaterStrategy(eff.waterStrategy);
  // База: stable 35мл/кг (~2.8л при 80кг), tapered 55мл/кг (~4.4л), high 100мл/кг (~8л)
  const waterFactorMap: Record<string, number> = { stable: 0.035, tapered: 0.055, high: 0.10, classic: 0.10, moderate: 0.055, minimal: 0.035 };
  const factor = waterFactorMap[canonWater] ?? 0.035;
  let waterBase = clamp(round1(w * factor), canonWater === 'high' ? 5.5 : 2.2, canonWater === 'high' ? 10 : canonWater === 'tapered' ? 6.5 : 4.2);
  // Коррекция по leanMass/BSA: худым — меньше, высоким — кап по BSA (не лить 10л при 60кг)
  if (leanMass < 52) waterBase = Math.max(2.0, round1(waterBase * 0.82));
  if (bsa > 2.15) waterBase = Math.min(waterBase, canonWater === 'high' ? 9 : 5.5);
  if (bsa < 1.55) waterBase = Math.min(waterBase, 4.0);
  // PRO-2 P3: high-кап 8 л базы (наблюдаемый потолок Mitchell: >10 л без trial — мусор;
  // Escalante 4–12 л — верх только с trial+confirm, кап держит внутри коридора).
  if (canonWater === 'high') waterBase = Math.min(waterBase, 8);
  // Luteal phase: +0.5л воды, не резать ниже 2.5л (TeamUSA)
  const lutealBoost = isLutealPhase(eff.cycleDay) ? 0.5 : 0;
  if (lutealBoost > 0) waterBase = round1(waterBase + lutealBoost);
  // PED-коррекция GH>4 → +15% удержания → +0.6л базы для компенсации
  if (eff.pedContext?.ghIU && eff.pedContext.ghIU > 4) waterBase = round1(waterBase * 1.15);
  // legacy compat key mapping
  const waterKey = canonWater === 'stable' ? 'stable' : canonWater === 'tapered' ? 'tapered' : 'high';
  const waterMults = WATER_DAY_MULT[waterKey] ?? WATER_DAY_MULT.stable;
  // Гликоген-водная связка: каждый г гликогена 2.7-3г воды интра (Escalante). Карб-загрузка тащит ~1.0-1.5л интра.
  // Питьевую воду не надо резать сильнее — иначе плоско. Добавляем +300мл на load-дни для транспорта (SGLT1).
  const glycogenWaterBoost = (carbs: number) => Math.round(carbs * 0.0008 * 10) / 10; // ~0.8мл/г карб ≈ 0.3л при 400г

  // ── PRO SODIUM MODEL: stable vs tapered -30% за 48ч, SGLT1-guard ──
  const canonNa = canonicalSodiumStrategy(eff.sodiumStrategy);
  const naKey = canonNa === 'tapered' ? 'tapered' : 'stable';
  const naRow = [...(SODIUM_DAY_MG[naKey] ?? SODIUM_DAY_MG.stable)];
  // Tren → потоотделение: +15% Na в последние 3 дня (мягче чем было 20%)
  if (eff.pedContext?.trenMg && eff.pedContext.trenMg > 200) {
    for (let i = 4; i < naRow.length; i++) naRow[i] = Math.round(naRow[i] * 1.15);
  }
  // SGLT1 guard: Na не резать ниже 2600 во время load-дней (иначе глюкоза не всасывается)
  // Применение ниже в цикле дней — кламп.
  const naFloor = (profile.light || isFemale) ? 900 : 700;
  const showNaFloor = isLutealPhase(eff.cycleDay) ? 1200 : 900;
  // Для luteal — пол floor выше, не срезать сильно
  if (isLutealPhase(eff.cycleDay)) {
    for (let i=5;i<7;i++) naRow[i] = Math.max(naRow[i], 2100);
  }

  // PRO FIBER (PRO-2 P3, Escalante/Rale): дни 1–2 (D-6…D-5) ≤20г, дни 3–6
  // (D-4…D-1, включая загрузку) 10–13г, шоу ≤10г. Загрузка НЕ исключение:
  // клетчатка во время load тормозит SGLT1-транспорт и дует живот.
  const fiberFor = (phase: PeakDayPhase): number =>
    phase.startsWith('deplete') ? 20 : phase === 'show' ? 10 : 12;

  const fatGPerKg = (phase: PeakDayPhase): number => {
    if (phase.startsWith('deplete')) return profile.light ? 0.75 : 0.85;
    // Load — жир минимум, чтобы не замедлять карбы (BellyProof): <50г, для light <40г
    return profile.light ? 0.35 : 0.30;
  };

  const days: PeakWeekDayPlan[] = phases.map((phase, idx) => {
    const day = idx + 1;
    let carbsG = carbsForPhase(phase);
    let fatG = Math.max(profile.light ? 25 : 30, Math.round(w * fatGPerKg(phase)));
    // На load — жир кап 45г (не больше), иначе SGLT1 и гликоген страдает
    if (phase.startsWith('load')) fatG = Math.min(fatG, profile.light ? 38 : 45);
    let kcal = Math.round(proteinG * 4 + carbsG * 4 + fatG * 9);
    // PRO-3 Э3: безопасный пол ккал пик-дня (Ж 1200 / М 1400, масштаб 20 ккал/кг).
    // У лёгкой женщины деплеция/шоу-день уходили <1000 ккал без предупреждения (риск слабости
    // на сцене). Формула ккал сохраняется: поднимаем жир до дневного капа, затем угли.
    // PRO-3 Э3: безопасный пол ккал применяется к СЦЕНЕ (шоу и D-1 peak) — окно риска
    // слабости/обморока. Деплеция/загрузка остаются в карб-бюджете категории (Escalante
    // 3.5–12 г/кг total; пол на них ломал бы научные полосы бюджета).
    const kcalFloor = (phase === 'show' || phase === 'peak' || phase === 'peak_2')
      ? Math.max(isFemale ? 1200 : 1400, Math.round(w * 20))
      : 0;
    let kcalFloorApplied = false;
    if (kcalFloor > 0 && kcal < kcalFloor) {
      kcalFloorApplied = true;
      // На шоу/пике жир не добавляем (ЖКТ/спилл) — поднимаем угли (быстрый гликоген-топап).
      carbsG += Math.ceil((kcalFloor - kcal) / 4);
      kcal = Math.round(proteinG * 4 + carbsG * 4 + fatG * 9);
    }
    // Вода: база * мульт + гликоген-бонус на load (SGLT1 транспорт требует воды) + luteal guard
    let waterLiters = waterBase * waterMults[idx];
    if (phase.startsWith('load')) waterLiters += glycogenWaterBoost(carbsG);
    // SGLT1 guard floor: на load-днях вода не ниже 2.2л, иначе карбы не всосутся
    if (phase.startsWith('load')) waterLiters = Math.max(waterLiters, isFemale ? 2.0 : 2.2);
    // Женщины ≥1.5 л/день, мужчины ≥1.2 л/день на show (защита от гипогидратации/гипонатриемии).
    waterLiters = round1(Math.max(isFemale ? 1.5 : 1.2, waterLiters));
    // Натрий: SGLT1 floor — на load не ниже 2600 (если tapered) / 2200 (если stable+карбы)
    let sodiumMg = naRow[idx];
    if (phase.startsWith('load') && sodiumMg < 2600 && canonNa === 'tapered') sodiumMg = 2600;
    if (phase.startsWith('load') && sodiumMg < 2200) sodiumMg = 2200;
    sodiumMg = Math.max(day === 7 ? showNaFloor : naFloor, sodiumMg);

    const carbSource = cfg.preferLowFiberCarbs
      ? 'Низковолокнистые карбс: белый рис, рисовые хлебцы, картофель, мёд, джем'
      : 'Карбс: белый рис, картофель, хлебцы, фрукты малыми порциями';

    const mealNotes: string[] = [];
    // PRO meal guidance with low-FODMAP / familiar foods guard
    const lowFodmapNote = 'Низкий FODMAP: избегать бобовые/лук/капуста/чеснок — вздутие. Только знакомые продукты из prep.';
    if (phase.startsWith('deplete')) {
      mealNotes.push(`Белок ${proteinG} г на 4–5 приёмов. Карбс ${carbsG} г — умеренно (не 0.7г/кг!). Только вокруг тренировки + овощи 1-2 порции.`);
      mealNotes.push(`Овощи: огурец/салат/цукини — низкообъёмные, клетчатка ≤${fiberFor(phase)}г. ${lowFodmapNote}`);
      // SGLT1 hint
      if (canonNa !== 'stable') mealNotes.push('SGLT1: натрий держите стабильно во время деплеции — не резать, иначе карбы не всосутся на загрузке.');
    } else if (phase.startsWith('load')) {
      const budgetNote = `Бюджет загрузки ${totalBudget}г total (${CARB_DISTRIBUTION[strat]?.map(v=>Math.round(v*100)+'%').join('/') ?? ''}), сегодня ${carbsG}г/${totalBudget}г.`;
      mealNotes.push(`${carbSource}. ${carbsG} г карбс на 6–7 малых приёмов каждые 2–2.5 ч. ${budgetNote}`);
      mealNotes.push(`Жиры минимум (${fatG} г) — <45г, клетчатка ≤${fiberFor(phase)}г. ${lowFodmapNote}`);
      mealNotes.push('Вода стабильна на загрузке — карбы сами тащат воду интра (2.7-3г/г гликогена). Не резать воду во время карб-лоада.');
      // PRO-3 Э5 (Homer 2024): фронт-лоад/без деплеции — суперкомпенсация стоит до 5 дней.
      if (strat === 'front' || strat === 'direct') {
        mealNotes.push('Гликоген держится до 5 дней после суперкомпенсации — ранняя загрузка ок, суетиться в D-1 не нужно (Homer 2024).');
      }
    } else if (phase === 'peak' || phase === 'peak_2') {
      mealNotes.push(`Умеренные карбс ${carbsG}г, вода ${waterLiters}л (не резать до 0.25!). Последняя проверка: фото фронт/тыл. При заливе — не соль, а -150г карб и +0.3л вода.`);
      mealNotes.push(`Клетчатка ≤${fiberFor(phase)}г. ${lowFodmapNote}`);
    } else {
      mealNotes.push(`Завтрак за 2.5 ч до выхода: рисовые хлебцы 40г + мёд 20г + ½ банана + кофе при привычке. Всего ${carbsG}г карбс на шоу-день (≈${Math.round(carbsG/w*10)/10}г/кг).`);
      mealNotes.push(`Далее ${Math.round(carbsG/4)}г карбс каждые 1.5-2 ч (хлебцы/мармелад/рис). Вода ${waterLiters}л глотками, соль щепотка перед пампом (если stable). Клетчатка ≤${fiberFor(phase)}г.`);
      if (day === 7 && canonWater === 'high') mealNotes.push('High water: на сцене глотки, не залпом — риск гипонатриемии.');
      // PRO-3 Э5 (Homer 2024): Na шоу-дня — спекулятивно, только после триала.
      if (day === 7) mealNotes.push('Na шоу-дня: концентрированный натрий перед выходом может усилить памп/васкуляризацию (спекулятивно, Homer 2024) — повышайте только если прогоняли с trial; иначе держите привычный уровень.');
    }
    if (cfg.allergens?.length) mealNotes.push(`Исключить аллергены: ${cfg.allergens.join(', ')}.`);
    if (eff.hasTrialPeak === false && eff.experienceLevel === 'beginner') mealNotes.push('Первый пик без trial — держите stable воду/натрий, не экспериментируйте.');
    // Женская грамотность пик-недели (лёгкие категории bikini/wellness/figure):
    if (isFemale) {
      if (phase.startsWith('deplete')) mealNotes.push('Женщины: железо — красное мясо/печень/шпинат (дефицит типичен для сушки).');
      if (phase.startsWith('load') || phase === 'peak' || phase === 'peak_2') mealNotes.push('Женщины: кальций 1000–1200 мг/день (молочные/обогащённые) — защита костей при низком % жира.');
      if (phase !== 'show' && isLutealPhase(eff.cycleDay)) mealNotes.push('Лютеиновая фаза активна: вода +0.5л и натрий ≥2100мг уже учтены, не усиливайте дефицит.');
      else if (phase !== 'show') mealNotes.push('Женщины: в лютеиновую фазу (15-28 день) возможна задержка воды +0.5–1 кг — это норма, не усиливайте дефицит.');
      if (day === 7) mealNotes.push(`Женщины: вода не ниже 1.5 л на шоу; натрий не ниже ${showNaFloor} мг — профилактика гипонатриемии.`);
    }
    // Carb tolerance note for enhanced
    if (tolMult > 1.15 && phase.startsWith('load')) mealNotes.push(`Курс/PED: карб-толерантность ×${tolMult.toFixed(2)} (инсулин/GH) — бюджет повышен, spill-контроль фото каждые 4ч.`);

    const supplementNotes: string[] = [];
    supplementNotes.push(`Магний 300–400 мг/день (анти-судороги), калий ${potassiumMg} мг — не снижать.`);
    if (cfg.creatineStrategy === 'stop') supplementNotes.push('Креатин прекращён за 2 нед (по выбору). Современный консенсус: отмена не обязательна — не влияет на подкожную воду.');
    else supplementNotes.push('Креатин продолжаем — на подкожную воду не влияет.');
    if (phase === 'deplete_1') {
      supplementNotes.push('Никаких новых добавок в пик-неделю. Витамин C/рыбий жир — как обычно.');
      supplementNotes.push('Диуретики — только по назначению врача. Самодеятельность опасна.');
    }
    if (phase === 'show') supplementNotes.push('Соль пакетик за 30–60 мин до выхода (только продвинутые, при постоянном натрии) — васкулярность.');
    if (kcalFloorApplied) {
      mealNotes.push(`⚠ Пол ккал: день поднят до безопасного минимума ${kcalFloor} ккал (жир→угли) — не урезайте ниже, риск слабости/обморока на сцене (IOC REDs).`);
    }

    return {
      day,
      date: isoAddDays(eff.showDate, idx - 6),
      phase,
      phaseLabel: PHASE_LABELS_RU[phase],
      kcal,
      proteinG,
      carbsG,
      fatG,
      kcalFloorApplied: kcalFloorApplied || undefined,
      fiberMaxG: fiberFor(phase),
      waterLiters,
      sodiumMg,
      potassiumMg,
      training: TRAINING_BY_PHASE[phase],
      cardioSteps: STEPS_BY_DAY[day] ?? 8000,
      posingMinutes: POSING_BY_DAY[day] ?? 30,
      sleepHours: day === 7 ? 8 : 9,
      supplementNotes,
      mealNotes,
    };
  });

  return days;
}

/** PRO spill риск: оценивает залив (carb >10г/кг + вода stable + light). */
export function spillRiskScore(cfg: BBContestPrepConfig): { level: 'low'|'medium'|'high'; note: string } {
  const profile = CATEGORY_PROFILES[cfg.category];
  if (!profile) return { level:'low', note:'' };
  const gap = cfg.bodyFatPct != null ? cfg.bodyFatPct - profile.targetBodyFatPct : 0;
  const canonWater = canonicalWaterStrategy(cfg.waterStrategy);
  const budgetMax = profile.carbTotalBudgetGPerKg[1];
  const isHighBudget = budgetMax >= 9;
  const isLight = profile.light;
  if (gap > 3 && isHighBudget && canonWater === 'stable' && (cfg.carbLoadStrategy==='back' || cfg.carbLoadStrategy==='front' || cfg.carbLoadStrategy==='direct')) {
    return { level:'high', note:`Залив high: BF +${gap.toFixed(1)}% к цели + бюджет ${budgetMax}г/кг + ${cfg.carbLoadStrategy} → берите moderate/linear и trial.` };
  }
  if (gap > 2 && isLight) return { level:'medium', note:`Залив medium: BF +${gap.toFixed(1)}% + light категория → moderate/linear, stable вода.` };
  return { level:'low', note:'Риск залива низкий.' };
}

/** Short cycle flag 4-6 нед → другой каскад (linear без final_preparation). */
export function isShortCycle(totalWeeks: number): boolean { return totalWeeks>=4 && totalWeeks<=6; }

// ═══════════════════════════════════════════════════════════════════════════
// Таймлайн дня шоу
// ═══════════════════════════════════════════════════════════════════════════

export function buildShowTimeline(cfg: BBContestPrepConfig): ShowTimelineItem[] {
  const wake = cfg.schedule?.wake || '07:00';
  const stage = cfg.schedule?.stage || '12:00';
  const wakeAnchor = timeMinus(stage, 150);
  const toMinutes = (hhmm: string): number => {
    const [h, m] = hhmm.split(':').map(Number);
    return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
  };
  const wakeTime = toMinutes(wake) < toMinutes(stage) ? (toMinutes(wake) <= toMinutes(wakeAnchor) ? wake : wakeAnchor) : wakeAnchor;
  const steps: Array<[number, string, string, string?]> = [
    [150, 'Подъём', 'Лёгкий завтрак: рисовые хлебцы + мёд/джем, ½ банана, сывороточный изолят при голоде. Кофе — при привычке.', wakeTime],
    [120, 'Завтрак окончен', 'Первый перекус карбс (рисовые хлебцы). Вода глотками.'],
    [90, 'Грим / укладка', 'Финализация внешнего вида, загар/грумминг.'],
    [60, 'Backstage', 'Вода глотками. При постоянном натрии: щепотка соли (продвинутые) — васкулярность.'],
    [45, 'Памп-рутина', 'Резинки, отжимания, лёгкие гантели 15–20 повт × 2 круга. Цель — налить мышцы.'],
    [30, 'Финальный карбс', 'Рисовые хлебцы + мёд. Проверка поз перед зеркалом.'],
    [15, 'Прогон позирования', 'Обязательная программа: удержание каждой позы 3–5 сек.'],
    [0, 'Выход на сцену', 'Улыбка, контроль дыхания, фиксация поз. Вы готовы.'],
  ];
  return steps.map(([min, action, detail, explicitTime]) => ({
    time: explicitTime ?? timeMinus(stage, min),
    action,
    detail,
  }));
}

/**
 * Э5: структурированный чек-лист шоу D-10…D-0 (исполнение, не только расписание).
 * dayOffset — дней до шоу (0 = show day). Даты детерминированы от showDate.
 */
export interface ShowChecklistItem {
  id: string;
  dayOffset: number;
  date: string;   // ISO
  label: string;
  detail?: string;
}

export function buildShowChecklist(showDate: string): ShowChecklistItem[] {
  if (!isValidIsoDate(showDate)) return [];
  const items: Array<[string, number, string, string?]> = [
    ['music', 10, '🎵 Музыка и позы под счёт', 'Прогон обязательной программы под музыку, удержание поз 3–5 сек.'],
    ['tan_test', 7, '🤎 Тест tan на патче', 'Проба автозагара на скрытом участке — проверка оттенка и аллергии.'],
    ['walkthrough', 6, '🚶 Walkthrough сцены', 'Выход/уходы, точки остановок, работа с судьями (если доступно — на площадке).'],
    ['hair_legs', 5, '💈 Волосы / ноги', 'Стрижка, бритьё/эпиляция ног и торса — не позже D-5 (раздражение должно сойти).'],
    ['tan_1', 3, '🤎 Tan: первый слой', 'Первый слой за 2–3 дня; сон в тёмном белье, без душа утром.'],
    ['checkin_d3', 3, '📸 Чек-ин D-3', 'Вес утром, фото (фронт/бок/спина), fullness/вода 1–5 — ввод в live-adjust ниже.'],
    ['tan_2', 2, '🤎 Tan: второй слой', 'Второй слой за 1–2 дня; контроль складок/ладоней.'],
    ['checkin_d2', 2, '📸 Чек-ин D-2', 'Вес + фото; при spill — карбс −100 г (см. live-adjust).'],
    ['food_bag', 1, '🎒 Сумка + еда на утро', 'Костюм, очки, еда (рисовые хлебцы/мёд/банан), вода, соль, полотенца, билет, документы.'],
    ['checkin_d1', 1, '📸 Чек-ин D-1 (live-adjust)', 'Утренние fullness/вода/spill → live-adjust: карбс/вода/Na на день. Фото через 3–4 ч.'],
    ['water_d1', 1, '💧 Вода D-1 по плану', 'По протоколу пик-недели; глотки после обеда (classic) или стабильно (stable).'],
    ['pump', 0, '💪 Памп-рутина backstage', 'Резинки/отжимания/лёгкие гантели 15–20 повт × 2 круга за 45 мин до выхода.'],
    ['stage_food', 0, '🍚 Карбс на сцене', 'Рисовые хлебцы + мёд малыми порциями между выходами; вода глотками.'],
  ];
  return items.map(([id, dayOffset, label, detail]) => ({
    id, dayOffset, label, detail,
    date: isoAddDays(showDate, -dayOffset),
  }));
}

/** Ключ персиста чек-листа шоу. */
export const SHOW_CHECKLIST_STORAGE_KEY = 'he_prep_show_checklist';

export function loadShowChecklist(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(SHOW_CHECKLIST_STORAGE_KEY);
    const p = JSON.parse(raw || '{}') as unknown;
    if (!p || typeof p !== 'object') return {};
    const out: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(p as Record<string, unknown>)) {
      if (typeof k === 'string' && typeof v === 'boolean') out[k] = v;
    }
    return out;
  } catch { return {}; }
}

export function toggleShowChecklistItem(showDate: string, id: string): Record<string, boolean> {
  const key = `${showDate}_${id}`;
  const cur = loadShowChecklist();
  const next = { ...cur, [key]: !cur[key] };
  try { localStorage.setItem(SHOW_CHECKLIST_STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  return next;
}

/**
 * Фаза 3.13: последний тяжёлый день + прайминг для ББ (аналог PL LAST_HEAVY_DAYS).
 * ББ-тапер раньше имел только мягкую деплецию 60% без координаты последней тяжёлой
 * сессии и без прайминга. Здесь:
 *  - определяем последнюю тяжёлую сессию крупных групп в окне тапера (до пик-недели);
 *  - для D-2/D-1 добавляем прайминг-сеты 50-70% (3×3-5) на паттерн дня — CNS-активация
 *    без утомления (Pritchett 2009).
 */
export interface LastHeavyCoord {
  weekOffset: number;
  sessionIndex: number;
  character: string;
  totalWorkingSets: number;
}
export function coordinateLastHeavyDay(plan: BBPlan): LastHeavyCoord | null {
  if (!plan?.weeks?.length) return null;
  let best: LastHeavyCoord | null = null;
  plan.weeks.forEach((w, wi) => {
    if ((w as any).peakWeek) return;
    (w.sessions || []).forEach((s, si) => {
      if (s.character !== 'тяж') return;
      const working = s.exercises.filter((e: any) => !(e as any).warmupActivator).reduce((a, e) => a + (e.sets || 0), 0);
      if (!best || working >= best.totalWorkingSets) {
        best = { weekOffset: w.week ?? wi, sessionIndex: si, character: s.character, totalWorkingSets: working };
      }
    });
  });
  return best;
}

/**
 * Фаза 3.13: добавить прайминг-сеты (50-70% от workMax, 3×3-5, RIR 3) в последние
 * 2 сессии перед шоу (D-2/D-1). НЕ добавляет новые упражнения — прикрепляет прайминг
 * к существующему primary упражнению сессии как отдельные лёгкие сеты.
 */
export function addPeakPriming(plan: BBPlan, workMax: Record<string, number>): { plan: BBPlan; added: number } {
  if (!plan?.weeks?.length) return { plan, added: 0 };
  let added = 0;
  const weeks = plan.weeks.map(w => {
    if (!(w as any).peakWeek) return w;
    const sessions = w.sessions.map((s, si) => {
      if ((s.exercises || []).some((e: any) => e?.priming === true)) return s;
      // Последние 2 сессии пик-недели (D-2/D-1), которые не отдых.
      const restOfWeeks = w.sessions.length;
      if (si < restOfWeeks - 2) return s;
      const primable = (s.exercises || []).find((e: any) => !(e as any).warmupActivator && (e as any).role === 'primary');
      if (!primable) return s;
      const muscle = (primable as any).muscle || 'chest';
      const wm = workMax[muscle] || 80;
      const primeWeight = Math.max(20, Math.round(wm * 0.6 / 2.5) * 2.5);
      // Дробим: прайминг-сеты 3×3-5 лёгкие, добавляем в начало (CNS-активация).
      const exercises = [
        {
          ...(primable as any),
          name: (primable as any).name,
          muscle,
          role: 'primary',
          character: s.character,
          sets: 3,
          repsRange: [3, 5] as [number, number],
          rir: 3,
          tempoSpec: '2-0-1-0',
          restSeconds: 90,
          warmupActivator: false,
          priming: true,
          comment: `🧠 Прайминг (D-${restOfWeeks - si}): ${primeWeight} кг 3×3-5 @50-70% 1RM, RIR 3 — CNS-активация без утомления`,
          workSets: Array.from({ length: 3 }, () => ({ reps: 4, rir: 3, weight: primeWeight, tempo: '2-0-1-0', restSeconds: 90 })),
        },
        ...s.exercises,
      ];
      added++;
      return { ...s, exercises };
    });
    return { ...w, sessions };
  });
  return { plan: { ...plan, weeks }, added };
}

/**
 * Фаза 3.18: двух-шоу секвенирование + overreach-неделя перед тапером.
 * - overreach: неделя ПЕРЕД началом тапера получает +10-15% объёма (суперкомпенсация,
 *   фаза функционального overreaching → отвечает на тапер);
 * - возвращает массив тапер-окон по числу шоу (applyTrainingTaperToBBPlan и так
 *   идемпотентен per-week — координируем только overreach-вставку).
 */
export function planTwoShowSequence(
  plan: BBPlan,
  shows: Array<{ weekNumber: number }>,
  opts?: { overreachPct?: number },
): { plan: BBPlan; applied: number; notes: string[] } {
  if (!plan?.weeks?.length || !shows?.length) return { plan, applied: 0, notes: [] };
  const overreachMult = 1 + (opts?.overreachPct ?? 0.12);
  const applied: number[] = [];
  const notes: string[] = [];
  const weeks = plan.weeks.map((w, wi) => {
    // Overreach-неделя = за 2 недели до шоу (одна неделя перед taper-окном).
    if (shows.some(s => s.weekNumber === wi + 3)) {
      if ((w as any).deload || String((w as any).phase || '').toLowerCase() === 'deload') return w;
      applied.push(wi + 1);
      return {
        ...w,
        sessions: w.sessions.map(s => ({
          ...s,
          exercises: s.exercises.map((e: any) => {
            if ((e as any).warmupActivator || (e as any).priming) return e;
            const newSets = Math.max(2, Math.round((e.sets || 0) * overreachMult));
            const baseWs = e.workSets || [];
            const tpl = baseWs[baseWs.length - 1] ?? { reps: (e.repsRange?.[0] ?? 10), rir: e.rir ?? 2, weight: 0, restSeconds: e.restSeconds ?? 90 };
            const workSets = Array.from({ length: newSets }, (_, wi) => ({ ...(baseWs[wi] ?? tpl) }));
            return { ...e, sets: newSets, workSets, comment: (e.comment || '') + ` | ⚡ Overreach перед тапером ×${overreachMult.toFixed(2)}` };
          }),
        })),
      };
    }
    return w;
  });
  // H/I: overreach УВЕЛИЧИВАЕТ сеты (×1.12) уже после билдера — обещание схемы
  // объёма в комментарии приводится к факту (это как раз случай роста).
  reconcileSchemeCommentsIn(weeks, { reason: (a, m) => `overreach перед тапером: ${a} из ${m} сетов` });
  if (applied.length) notes.push(`Overreach-недели перед тапером: ${applied.join(', ')} (объём ×${overreachMult.toFixed(2)})`);
  return { plan: { ...plan, weeks }, applied: applied.length, notes };
}


// (PRO-3 Э12: buildPreTaperCascade/PreTaperCascadeDay удалены — противоречат stable-дефолту
// (PRO-2) и не имели UI-потребителя; 0 ссылок в src/ui.)

export function computeReadiness(cfg: BBContestPrepConfig): BBContestPrepResult['readiness'] {
  const profile = CATEGORY_PROFILES[cfg.category];
  if (!profile) {
    return { targetBf: null, gap: null, verdict: 'on_track', note: 'Категория неизвестна — готовность не оценивается.' };
  }
  if (cfg.bodyFatPct == null) {
    return { targetBf: profile.targetBodyFatPct, gap: null, verdict: 'on_track', note: '% жира не указан — готовность не оценивается. Укажите текущий % жира.' };
  }
  const gap = Math.round((cfg.bodyFatPct - profile.targetBodyFatPct) * 10) / 10;
  if (gap <= 0.5) {
    return { targetBf: profile.targetBodyFatPct, gap, verdict: 'ahead', note: `Уже на цели (или суше): минимум манипуляций, карб-загрузка без риска залива.` };
  }
  if (gap <= 2) {
    return { targetBf: profile.targetBodyFatPct, gap, verdict: 'on_track', note: `До цели ${gap}% — по графику. Стандартный протокол подойдёт.` };
  }
  return {
    targetBf: profile.targetBodyFatPct, gap, verdict: 'behind',
    note: `До цели ${gap}% — сушка не дожата. Карб-загрузка даст залив: moderate/back + мягкий water cut.`,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Сборка полного результата
// ═══════════════════════════════════════════════════════════════════════════

export function buildBBContestPrep(rawCfg: BBContestPrepConfig, opts?: { carbDoseGPerKg?: number }): BBContestPrepResult {
  const v = validateBBContestPrepConfig(rawCfg);
  if (!v.ok) {
    throw new Error(`Некорректный конфиг тапера ББ: ${v.errors.join(' ')}`);
  }
  const base = applyContestPrepSafetyGate(rawCfg);
  const showDate = resolveShowDate(base);
  const cfg: BBContestPrepConfig = { ...base, showDate };
  const profile = CATEGORY_PROFILES[cfg.category];
  const taper = buildTrainingTaper(cfg);
  // PRO-2 P2: персональная доза trial (без неё — средний коридора, back-compat).
  const peakWeek = buildPeakWeek(cfg, opts?.carbDoseGPerKg != null ? { carbDoseGPerKg: opts.carbDoseGPerKg } : undefined);
  const showTimeline = buildShowTimeline(cfg);
  const readiness = computeReadiness(cfg);

  const competitions = [...(Array.isArray(cfg.competitions) ? cfg.competitions : [])].sort((a, b) => {
    if (a.date && b.date && a.date !== b.date) return a.date < b.date ? -1 : 1;
    const pr = { A: 0, B: 1, C: 2 };
    return (pr[a.priority ?? 'C'] ?? 2) - (pr[b.priority ?? 'C'] ?? 2);
  });
  const mainCompetition = resolveMainCompetition(cfg);
  const spec = cfg.specialization;

  const warnings = [...v.warnings];
  if (peakWeek.some(d => d.kcalFloorApplied)) {
    warnings.push('⚠ Пик-день поднят до безопасного минимума ккал (пол Ж 1200 / М 1400, масштаб 20 ккал/кг) — не урезайте ниже (риск слабости/обморока на сцене).');
  }
  const rationale = [
    `🏁 Тапер ББ: категория ${profile.label} (${cfg.sex}), вес ${cfg.weightKg} кг, шоу ${cfg.showDate}.`,
    `📉 Тренировки: протокол «${getPeakingProtocol(cfg.trainingProtocol).name}», последние ${cfg.weeksOut} нед (${taper.map(t => `${t.label} ${Math.round(t.volumePct * 100)}%`).join(' → ')}).`,
    `🍚 Карбс: ${cfg.carbLoadStrategy} (деплеция ${peakWeek.filter(d => d.phase.startsWith('deplete')).length} дн → загрузка ${peakWeek.filter(d => d.phase.startsWith('load')).length} дн).`,
    `💧 Вода: ${cfg.waterStrategy}; 🧂 натрий: ${cfg.sodiumStrategy}; калий ${peakWeek[0]?.potassiumMg ?? 3500} мг — не снижается.`,
    `🎭 Позирование ${POSING_BY_DAY[1]}–${POSING_BY_DAY[7]} мин/день; день шоу — памп-рутина backstage.`,
  ];
  if (opts?.carbDoseGPerKg != null) {
    rationale.push(`🧪 Доза trial: ${opts.carbDoseGPerKg} г/кг total (персональная, вместо среднего коридора).`);
  }
  if (competitions.length > 0) {
    rationale.push(`🏁 Соревнования (${competitions.length}): ${competitions.map(c => `${c.name}${c.priority ? ` [${c.priority}]` : ''}`).join(', ')}.`);
    if (mainCompetition) rationale.push(`⭐ Главный старт: «${mainCompetition.name}»${mainCompetition.date ? ` (${mainCompetition.date})` : ''} — пик-неделя и тапер строятся под него.`);
  }
  if (spec && spec !== 'none') {
    rationale.push(`⭐ Специализация: ${CONTEST_SPECIALIZATION_LABELS[spec]} — объём целевой мышцы щадится в тапере и добивается в памп-сессиях пик-недели.`);
  }
  if (cfg.enhanced) rationale.push('💉 На курсе: карбс-толерантность выше; диуретики — только врач.');

  return { config: cfg, taper, peakWeek, showTimeline, competitions, mainCompetition, readiness, warnings, rationale };
}

// ═══════════════════════════════════════════════════════════════════════════
// Пик-неделя по реальной дате (анкоринг вместо offset % 7)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * День пик-недели для конкретной даты. null — дата вне окна [шоу−6, шоу].
 * День 1 = D-6, день 7 = шоу.
 * PRO-2 P2: opts.carbDoseGPerKg — персональная доза trial (в ключе кэша).
 */
export function peakWeekDayForDate(dateIso: string, cfg: BBContestPrepConfig, opts?: { carbDoseGPerKg?: number; allowPastShow?: boolean }): PeakWeekDayPlan | null {
  if (!isValidIsoDate(dateIso)) return null;
  const v = validateBBContestPrepConfig(cfg, { allowPastShow: opts?.allowPastShow ?? true });
  if (!v.ok) return null;
  const showDate = resolveShowDate(cfg);
  const diff = daysBetween(dateIso, showDate); // дней от date до шоу
  if (diff < 0 || diff > 6) return null;
  const peakWeek = peakWeekCached({ ...cfg, showDate }, opts?.carbDoseGPerKg);
  // diff = дней от date до шоу: 0 → шоу (день 7), 6 → день 1 (D-6).
  return peakWeek[6 - diff] ?? null;
}

/**
 * Абсолютные цели питания на день (приоритет над cycling).
 * Вне пик-недели возвращает базу без изменений (note = null).
 */
export function computePeakWeekNutritionTargets(
  dateIso: string,
  base: PeakNutritionBase,
  cfg: BBContestPrepConfig,
  opts?: { carbDoseGPerKg?: number },
  /** PRO-3 Э6/D16: скорректированный день (recarb visualAdjust) — приоритетнее пересчёта. */
  dayOverride?: PeakWeekDayPlan | null,
): PeakNutritionTargets {
  const day = dayOverride !== undefined ? dayOverride : peakWeekDayForDate(dateIso, cfg, opts);
  if (!day) {
    return {
      kcal: base.kcal, proteinG: base.proteinG, fatG: base.fatG, carbsG: base.carbsG,
      fiberMaxG: 60, waterMl: base.waterMl, sodiumMg: base.sodiumMg, potassiumMg: 3500,
      phase: null, phaseLabel: '', note: '',
    };
  }
  return {
    kcal: day.kcal,
    proteinG: day.proteinG,
    fatG: day.fatG,
    carbsG: day.carbsG,
    fiberMaxG: day.fiberMaxG,
    waterMl: Math.round(day.waterLiters * 1000),
    sodiumMg: day.sodiumMg,
    potassiumMg: day.potassiumMg,
    phase: day.phase,
    phaseLabel: day.phaseLabel,
    note: `🏁 Пик-неделя D-${7 - day.day} (${day.phaseLabel}): карбс ${day.carbsG} г, жиры ${day.fatG} г, вода ${day.waterLiters} л, натрий ${day.sodiumMg} мг. ${day.training.type === 'Отдых' ? 'Тренировка: отдых.' : `Тренировка: ${day.training.type.toLowerCase()}.`}`,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Оверлеи на BB-план
// ═══════════════════════════════════════════════════════════════════════════

function weekVolume(wk: BBPlan['weeks'][number]): number {
  let v = 0;
  for (const s of wk.sessions) for (const e of s.exercises) v += (e.sets || 0);
  return v;
}

/**
 * Преобразовать сессию в пик-недельную (памп/деплеция) по порядковому номеру.
 *
 * Фаза 3.14: читает РЕАЛЬНЫЕ фазы стратегии из PHASES_BY_STRATEGY, а не всегда
 * «3 деплеции». Для 'front' (2 деплеции) и 'back' дни load/peak получают ОТДЫХ,
 * а не 3-ю/4-ю деплецию. Только deplete_* фазы — тренировка, остальные — покой.
 * si 0..6 → день D-6..show; вне 7 дней — отдых.
 */
function toPeakWeekSession(
  session: BBPlan['weeks'][number]['sessions'][number],
  si: number,
  cfg: BBContestPrepConfig,
  peakWeek: PeakWeekDayPlan[],
): any {
  const strat = canonicalCarbStrategy(cfg.carbLoadStrategy) as CarbLoadStrategy;
  const phases = PHASES_BY_STRATEGY[strat] ?? PHASES_BY_STRATEGY.moderate;
  const dayPhase = phases[si];
  const isDeplete = !!dayPhase && dayPhase.startsWith('deplete');
  // День не из окна пик-недели или не деплеция (load/peak/show) → отдых.
  if (si >= phases.length || !isDeplete) {
    return {
      ...session,
      exercises: [],
      peakWeekRest: true,
      comment: `🎭 Пик-неделя (${dayPhase ? (PHASE_LABELS_RU[dayPhase] ?? dayPhase) : 'день вне окна'}): отдых. Позирование ${POSING_BY_DAY[Math.min(7, si + 1)] ?? 60} мин, растяжка${dayPhase?.startsWith('load') ? ' — гликоген наполняется, без тренировки.' : '.'}`,
    };
  }
  // PRO-2 P4-wire: per-group last-hard — группа после своего D-N отдыхает.
  const sessionDN = 6 - si;
  const fam = dominantPeakFamily(session);
  const hardDN = fam ? LAST_HARD_DN[fam] : null;
  if (fam && hardDN != null && sessionDN < hardDN) {
    return {
      ...session,
      exercises: [],
      peakWeekRest: true,
      peakWeekLastHardRest: true,
      comment: `🎭 Пик-неделя (${PHASE_LABELS_RU[dayPhase] ?? dayPhase}): отдых — ${PEAK_FAMILY_RU[fam]}: последний тяжёлый был D-${hardDN} (per-group last-hard). Позирование ${POSING_BY_DAY[Math.min(7, si + 1)] ?? 60} мин, прогулка.`,
    };
  }
  const training = peakWeek[Math.min(si, 2)]?.training ?? TRAINING_BY_PHASE.deplete_3;
  const exercises = session.exercises.map(e => {
    const isSpec = muscleMatchesSpecialization((e as any).muscle, cfg.specialization);
    // PRO-4 Э1b: идемпотентность force-пересборки. База пик-конверсии хранится в
    // `peakWeekBase` — иначе повторная сборка (force при смене настроек/даты) брала
    // уже пиковые сеты (−20% каждый раз) и уже урезанный вес (×0.6 каждый раз).
    const pkBase = (e as any).peakWeekBase as { sets?: number; workSets?: any[] } | undefined;
    const baseSets0 = pkBase?.sets ?? (e.sets || 3);
    const baseWorkSets = pkBase?.workSets ?? e.workSets;
    const baseSets = Math.max(2, Math.round(baseSets0 * 0.8)) + (isSpec ? 2 : 0); // ⭐ спец-добивка в пик-неделе
    const finalSets = Math.min(5, baseSets);
    const template: any = (baseWorkSets || [])[0] || { reps: 15, rir: 2, weight: 0 };
    return {
      ...e,
      peakWeekBase: { sets: baseSets0, workSets: baseWorkSets },
      sets: finalSets,
      repsRange: [15, 20] as [number, number],
      rir: 2,
      tempoSpec: '2-1-1-0',
      restSeconds: 60,
      warmupSets: [],
      workSets: Array.from({ length: finalSets }, (_, i) => ({
        ...(baseWorkSets?.[i % Math.max(1, (baseWorkSets || []).length)] ?? template),
        reps: 15,
        rir: 2,
        weight: Math.round((baseWorkSets?.[i % Math.max(1, (baseWorkSets || []).length)]?.weight ?? template.weight ?? 0) * 0.6 * 10) / 10,
        tempo: '2-1-1-0',
        restSeconds: 60,
      })),
      comment: `🎭 Пик-неделя (${training.type.toLowerCase()}): памп 15–20 повт, без отказа, ~60% веса.${isSpec ? ' ⭐ Спец-добивка (целевая мышца).' : ''} [Peak week: ${training.type}]`,
      rationale: `Пик-неделя: деплеция гликогена, памп-режим.${isSpec ? ' Специализация: приоритет целевой мышцы.' : ''} ${training.details[0] ?? ''}`,
    };
  });
  return { ...session, exercises, peakWeekTraining: true };
}

/**
 * Наложить тренировочный тапер (кривая Библиотеки) на недели плана, предшествующие
 * неделе шоу, и превратить неделю шоу в пик-неделю. НЕ мутирует исходный план.
 * Идемпотентен per-week: недели, уже обработанные тапером/пик-неделей, пропускаются,
 * поэтому можно накладывать тапер на НЕСКОЛЬКО недель шоу (несколько соревнований).
 * `opts.weekNumber` — 1-индекс недели шоу (по умолчанию последняя; клампится к краям).
 */
export function applyTrainingTaperToBBPlan(
  plan: BBPlan,
  rawCfg: BBContestPrepConfig,
  opts?: { weekNumber?: number; force?: boolean; carbDoseGPerKg?: number; taperWeeks?: number },
): BBPlanWithPrep {
  if (!plan || !Array.isArray(plan.weeks) || plan.weeks.length === 0) return plan as BBPlanWithPrep;
  const v = validateBBContestPrepConfig(rawCfg);
  if (!v.ok) return plan as BBPlanWithPrep;
  const gateLocked = contestPrepSafetyBlocked(rawCfg);
  const highLocked = canonicalWaterStrategy(rawCfg.waterStrategy) === 'high' && (rawCfg.hasTrialPeak !== true || rawCfg.confirmedManipulation !== true);
  const base = applyContestPrepSafetyGate(rawCfg);
  const cfg: BBContestPrepConfig = { ...base, showDate: resolveShowDate(base) };
  const existing = (plan as BBPlanWithPrep).contestPrep;
  const force = opts?.force === true;

  const hasExplicitTaperWeeks = opts?.taperWeeks != null && Number.isFinite(opts.taperWeeks);
  const effectiveCfgForTaper = hasExplicitTaperWeeks
    ? { ...cfg, weeksOut: clamp(Math.round(opts!.taperWeeks!), 1, 4) }
    : cfg;
  const taper = buildTrainingTaper(effectiveCfgForTaper);
  const n = taper.length;
  const weeks = plan.weeks.map(w => ({ ...w, sessions: w.sessions.map(s => ({ ...s, exercises: s.exercises.map(e => ({ ...e, workSets: (e.workSets || []).map(ws => ({ ...ws })) })) })) })) as any[];
  const total = weeks.length;
  const endIdx = clamp((opts?.weekNumber ?? total) - 1, 0, total - 1);
  const startIdx = hasExplicitTaperWeeks
    ? Math.max(0, endIdx - n)
    : Math.max(0, endIdx - n + 1);
  const windowLen = endIdx - startIdx + 1;
  const taperCount = hasExplicitTaperWeeks ? Math.max(0, endIdx - startIdx) : windowLen;
  const usedTaper = taper.slice(Math.max(0, n - taperCount));
  const perMuscleOffset = Math.max(0, 4 - taperCount);
  const appliedWeeks: number[] = [];

  const weekAlreadyPrepped = (wk: any): boolean =>
    wk.peakWeek === true || (typeof wk.prepProtocol === 'string' && wk.prepProtocol.length > 0 && !wk.prepProtocol.startsWith('Пропущена'));

  // F0 fix: кэшируем исходные объёмы до мутирования — иначе isDeload сравнивает с уже порезанным
  const origVolumes = weeks.map(w => { try { return weekVolume(w as any); } catch { return 0; } });
  for (let i = 0; i < windowLen; i++) {
    const idx = startIdx + i;
    if (idx === endIdx) continue;
    const wk = weeks[idx];
    const t = usedTaper[i];
    if (!t) break;
    // Без force: идемпотентно пропускаем уже наложенные недели (другое соревнование).
    if (weekAlreadyPrepped(wk) && !force) {
      // PRO-4 Э1: legacy-нормализация — недели, размеченные старыми версиями тапера
      // (prepProtocol без contestPhase), добирают единый маркер фаз (паритет с
      // applyContestPrepToBBPlan/applyPeakWeekOverlayToBBPlan).
      if (!wk.contestPhase && wk.taper === true && wk.peakWeek !== true) wk.contestPhase = 'taper';
      continue;
    }
    // С force: НЕ пересобираем недели с НАШИМ prepProtocol — у них нет базового объёма
    // (умножение поверх уже порезанного = накопление кривой ×0.85×0.85). Границы фаз
    // пересобираются в applyContestPrepToBBPlan: новые недели окна получают taper,
    // старые сохраняют корректную кривую. Пик-неделя пересобирается отдельным блоком.
    const ourProtocol = typeof wk.prepProtocol === 'string' ? wk.prepProtocol : '';
    const isOurPrep = ourProtocol.length > 0 && !ourProtocol.startsWith('Пропущена');
    if (isOurPrep && force) continue;
    // Авто-taper'нутые недели (taper:true без prepProtocol) — следы финализатора
    // (applyTaperToFinalWeeks): это уже сбалансированный taper по Bosquet (0.75/0.5,
    // RIR +1/+2) — не трогаем (не deload, но и не пересобираем).
    const autoTaperMarked = wk.taper === true && !isOurPrep && !wk.peakWeek;
    if (autoTaperMarked) continue;

    // Guard: не резать уже разгруженные недели (anti-двойное снижение, как PL-taper).
    const isDeload = wk.deload === true || wk.phase === 'deload'
      || (idx > 0 && origVolumes[idx] < origVolumes[idx - 1] * 0.6);
    if (isDeload) {
      wk.phase = wk.phase ?? 'deload';
      wk.taper = true;
      wk.contestPhase = 'taper'; // PRO-4 Э1: контур фаз работает и в overlay-пути (SRCBB/Macrocycle)
      wk.prepProtocol = `Пропущена (разгрузка) — ${t.label}`;
      continue;
    }

    const rirClamp = (r: number): number => clamp(r, t.rirMin, t.rirMax);

    for (const s of wk.sessions) {
      s.exercises = s.exercises.map((e: any) => {
        const isSpec = muscleMatchesSpecialization(e.muscle, cfg.specialization);
        const muscleKey = String(e.muscle || '').toLowerCase();
        const perMuscleBase = getPerMuscleTaperMult(muscleKey, perMuscleOffset + i);
        // ⭐ Специализация щадится +18% (кап 1.0), per-muscle уже учитывает ноги/спину раньше
        const specMult = isSpec ? Math.min(1, perMuscleBase * 1.18) : perMuscleBase;
        const effMult = Math.max(0.35, specMult);
        const newSets = Math.max(2, Math.round((e.sets || 0) * effMult));
        const source = e.workSets || [];
        const template = source[source.length - 1] || { reps: (e.repsRange?.[0] ?? 10), rir: e.rir, weight: 0 };
        const workSets = Array.from({ length: newSets }, (_, si) => ({
          ...(source[si] || template),
          weight: Math.round((source[si]?.weight ?? template.weight) * t.intensityPct * 10) / 10,
          rir: rirClamp(source[si]?.rir ?? template.rir),
        }));
        return {
          ...e,
          sets: newSets,
          rir: rirClamp(e.rir),
          workSets,
          comment: `${e.comment || ''} 📉 Тапер: ${t.label} (объём ${Math.round(effMult * 100)}% per-muscle, вес ${Math.round(t.intensityPct * 100)}%).${isSpec ? ' ⭐ Спец щадится.' : ''}`,
        };
      });
    }
    wk.phase = 'peaking';
    wk.taper = true;
    wk.contestPhase = 'taper'; // PRO-4 Э1: единый маркер фаз (UI-таблица, plan-quality, isMonotonicTaper)
    wk.prepProtocol = `${getPeakingProtocol(cfg.trainingProtocol).name} — ${t.label}`;
    appliedWeeks.push(idx + 1);
  }

  // Неделя шоу → пик-неделя (памп/деплеция, отдых).
  if (windowLen > 0) {
    const wk = weeks[endIdx];
    // PRO-4 Э1: нормализация legacy-пика (peakWeek=true без contestPhase) — единый формат.
    if (wk.peakWeek === true && !force && wk.contestPhase !== 'peak_week') {
      wk.contestPhase = 'peak_week';
    }
    // Guard только против ПРОШЛЫХ применений (peakWeek) при !force; с force —
    // пересобираем пик-неделю по актуальным настройкам (обновление плана).
    if (wk.peakWeek !== true || force) {
      // PRO-2 P2: пик-неделя строится с персональной дозой trial (без неё — коридор по умолчанию).
      const peakWeek = buildPeakWeek(cfg, opts?.carbDoseGPerKg != null ? { carbDoseGPerKg: opts.carbDoseGPerKg } : undefined);
      wk.phase = 'peaking';
      wk.taper = true;
      wk.peakWeek = true;
      wk.contestPhase = 'peak_week'; // PRO-4 Э1
      wk.sessions = wk.sessions.map((s: any, si: number) => toPeakWeekSession(s, si, cfg, peakWeek));
      wk.prepProtocol = `Пик-неделя: ${PHASES_BY_STRATEGY[cfg.carbLoadStrategy].map(p => PHASE_LABELS_RU[p]).join(' → ')}`;
      if (!appliedWeeks.includes(endIdx + 1)) appliedWeeks.push(endIdx + 1);
    }
  }

  // I: тапер ББ режет объём после билдера — цифра схемы в комментарии = факт.
  reconcileSchemeCommentsIn(weeks, { reason: (a, m) => `тапер ББ: ${a} из ${m} сетов` });

  const applied = appliedWeeks.length > 0;
  const result = {
    ...plan,
    weeks,
    rationale: applied
      ? [
          ...(plan.rationale || []),
          `🏁 Тапер ББ наложен (нед ${appliedWeeks.join(', ')}): «${getPeakingProtocol(cfg.trainingProtocol).name}» (${cfg.weeksOut} нед) + пик-неделя (шоу ${cfg.showDate}).`,
          `🍚 Питание пик-недели: ${cfg.carbLoadStrategy} загрузка, вода ${cfg.waterStrategy}, натрий ${cfg.sodiumStrategy} — см. блок «Питание → Тапер ББ».`,
          ...(gateLocked ? ['🔒 Safety gate: вода и натрий переведены в stable из-за противопоказаний/ограничений.'] : highLocked ? ['🔒 High water без trial/подтверждения → stable: агрессивная манипуляция заблокирована и в этом пути (сначала trial peak за 21–28 дней).'] : []),
        ]
      : plan.rationale,
  };
  (result as BBPlanWithPrep).contestPrep = {
    showDate: existing?.showDate ?? cfg.showDate,
    protocol: cfg.trainingProtocol,
    weeksOut: cfg.weeksOut,
    waterMode: cfg.waterStrategy,
    sodiumMode: cfg.sodiumStrategy,
    appliedAt: new Date().toISOString(),
    appliedWeeks: [...(existing?.appliedWeeks ?? []), ...appliedWeeks],
  };
  return result as BBPlanWithPrep;
}

/**
 * Оверлей только пик-недели (без недельного тапера) — на конкретную неделю плана
 * (по умолчанию финальная; `opts.weekNumber` — 1-индекс, клампится к краям).
 * Идемпотентен per-week — можно накладывать на несколько недель шоу.
 * Э1: единый формат маркеров — неделя всегда несёт И `peakWeek=true`, И
 * `contestPhase='peak_week'` (паритет с applyContestPrepToBBPlan).
 * PRO-2 P2-доводка: `opts.carbDoseGPerKg` — доза trial в пик-неделю оверлея.
 */
export function applyPeakWeekOverlayToBBPlan(
  plan: BBPlan,
  rawCfg: BBContestPrepConfig,
  opts?: { weekNumber?: number; carbDoseGPerKg?: number; force?: boolean },
): BBPlanWithPrep {
  if (!plan || !Array.isArray(plan.weeks) || plan.weeks.length === 0) return plan as BBPlanWithPrep;
  const v = validateBBContestPrepConfig(rawCfg);
  if (!v.ok) return plan as BBPlanWithPrep;
  const gateLocked2 = contestPrepSafetyBlocked(rawCfg);
  const highLocked = canonicalWaterStrategy(rawCfg.waterStrategy) === 'high' && (rawCfg.hasTrialPeak !== true || rawCfg.confirmedManipulation !== true);
  const base = applyContestPrepSafetyGate(rawCfg);
  const cfg: BBContestPrepConfig = { ...base, showDate: resolveShowDate(base) };
  const existing = (plan as BBPlanWithPrep).contestPrep;

  const weeks = plan.weeks.map(w => ({ ...w, sessions: w.sessions.map(s => ({ ...s, exercises: s.exercises.map(e => ({ ...e, workSets: (e.workSets || []).map(ws => ({ ...ws })) })) })) })) as any[];
  const targetIdx = clamp((opts?.weekNumber ?? weeks.length) - 1, 0, weeks.length - 1);
  const target = weeks[targetIdx];
  let applied = false;
  // 26.09.2026 (аудит): добавлен `force` — повторное наложение с изменённым конфигом
  // (доза/стратегия/вода) больше не игнорируется (прежний guard «первое наложение
  // навсегда»). Исходные сессии сохраняются в `__peakOverlayBase`, чтобы force-пересборка
  // НЕ компаундила сокращение объёма (паритет с taper-путём `peakWeekBase`).
  if (target.peakWeek !== true || opts?.force === true) {
    const baseSessions = ((target as any).__peakOverlayBase || target.sessions) as any[];
    (target as any).__peakOverlayBase = baseSessions;
    // PRO-2 P2-доводка: оверлей Macrocycle-пути тоже берёт дозу trial (без неё — коридор).
    const peakWeek = buildPeakWeek(cfg, opts?.carbDoseGPerKg != null ? { carbDoseGPerKg: opts.carbDoseGPerKg } : undefined);
    target.phase = 'peaking';
    target.deload = false;
    target.taper = true;
    target.peakWeek = true;
    target.contestPhase = 'peak_week';
    target.sessions = baseSessions.map((s: any, si: number) => toPeakWeekSession(s, si, cfg, peakWeek));
    target.prepProtocol = `Пик-неделя: ${PHASES_BY_STRATEGY[cfg.carbLoadStrategy].map(p => PHASE_LABELS_RU[p]).join(' → ')}${opts?.carbDoseGPerKg != null ? ` · доза trial ${opts.carbDoseGPerKg} г/кг` : ''}`;
    applied = true;
  } else if (target.contestPhase !== 'peak_week') {
    // Нормализация legacy-разметки (только peakWeek=true): доводим до единого формата.
    target.contestPhase = 'peak_week';
  }

  const result = {
    ...plan,
    weeks,
    rationale: applied
      ? [
          ...(plan.rationale || []),
          `🎭 Пик-неделя наложена на неделю ${targetIdx + 1} (шоу ${cfg.showDate}): деплеция → загрузка → отдых → памп.`,
          ...(gateLocked2 ? ['🔒 Safety gate: вода и натрий переведены в stable из-за противопоказаний/ограничений.'] : highLocked ? ['🔒 High water без trial/подтверждения → stable: манипуляция заблокирована (trial peak за 21–28 дней).'] : []),
        ]
      : plan.rationale,
  };
  (result as BBPlanWithPrep).contestPrep = {
    showDate: existing?.showDate ?? cfg.showDate,
    protocol: cfg.trainingProtocol,
    weeksOut: cfg.weeksOut,
    waterMode: cfg.waterStrategy,
    sodiumMode: cfg.sodiumStrategy,
    appliedAt: new Date().toISOString(),
    appliedWeeks: [...(existing?.appliedWeeks ?? []), ...(applied ? [targetIdx + 1] : [])],
  };
  return result as BBPlanWithPrep;
}

// ═══════════════════════════════════════════════════════════════════════════
// Применение фаз contest prep к BB-плану (Этап 3: разметка недель, привязка к дате)
// ═══════════════════════════════════════════════════════════════════════════

/** Фаза недели в контексте contest prep (пишется в wk.contestPhase). */
export type BBWeekPrepPhase = 'preparation' | 'final_preparation' | 'taper' | 'peak_week';

export interface ContestPrepApplyOpts {
  prepWeeks?: number;      // недели подготовки (включая финальную), дефолт 12
  taperWeeks?: number;     // недели тапера (1-4), дефолт cfg.weeksOut
  weekNumber?: number;     // неделя шоу (1-index), дефолт последняя
  force?: boolean;         // перезаписать уже наложенный taper/пик актуальными настройками
  /** Режим подготовки: множитель объёма недель подготовки. 1.0 — сохранение
   *  (объём как в плане, RIR 1–3, без отказа); 0.85 — поддерживающий объём
   *  при дефиците (Helms 2022). По умолчанию 1.0. */
  prepVolumeMult?: number;
  /** PRO-2 P2: персональная доза загрузки trial (г/кг total) — в пик-неделю плана. */
  carbDoseGPerKg?: number;
}

/**
 * Единое применение contest prep к BB-плану — НАКЛАДЫВАЕТ фазы ПОВЕРХ
 * существующего плана, не переделывая цикл:
 * 1) taper (applyTrainingTaperToBBPlan) на последние taperWeeks + пик-неделя;
 * 2) финальная подготовка (последние 2 нед подготовки): объём ×0.9, RIR 2–3,
 *    интенсивность сохраняется, спец-мышца щадится, deload не трогается;
 * 3) разметка недель фазами (wk.contestPhase: preparation/final_preparation/taper/peak_week);
 * 4) метаданные phases (BBContestPrepPlan.phases) для календаря.
 * ПОДГОТОВКА = все недели плана до финальной/тапера БЕЗ изменений (объём 100%).
 * Если план короче prepWeeks+taper+пик — НЕ достраивается (весь цикл не сдвигается):
 * предупреждение + усечённая подготовка; расширять только явно (extendBBPlanPreparation).
 * НЕ мутирует входной план. Идемпотентен per-week и по длине.
 */
export function applyContestPrepToBBPlan(
  plan: BBPlan,
  rawCfg: BBContestPrepConfig,
  opts: ContestPrepApplyOpts = {},
): BBPlanWithPrep {
  if (!plan || !Array.isArray(plan.weeks) || plan.weeks.length === 0) return plan as BBPlanWithPrep;
  const v = validateBBContestPrepConfig(rawCfg);
  if (!v.ok) return plan as BBPlanWithPrep;
  const base = applyContestPrepSafetyGate(rawCfg);
  const cfg: BBContestPrepConfig = { ...base, showDate: resolveShowDate(base) };
  const taperWeeks = Math.min(4, Math.max(1, Math.round(opts.taperWeeks ?? cfg.weeksOut)));
  const prepWeeks = Math.max(1, Math.round(opts.prepWeeks ?? 12));
  const needed = prepWeeks + taperWeeks + 1;

  // 1) Taper + пик-неделя на последние taperWeeks + 1 (пик) недель.
  //    force=true: повторное наложение ОБНОВЛЯЕТ уже размеченные недели (изменения настроек).
  const tapered = applyTrainingTaperToBBPlan(
    plan,
    { ...rawCfg, showDate: cfg.showDate, weeksOut: taperWeeks },
    { weekNumber: opts.weekNumber, force: opts.force === true, carbDoseGPerKg: opts.carbDoseGPerKg, taperWeeks },
  ) as BBPlanWithPrep;
  const weeks = tapered.weeks as any[];
  const total = weeks.length;
  const endIdx = clamp((opts.weekNumber ?? total) - 1, 0, total - 1);
  // 0-index: taper занимает недели [taperStart0, endIdx - 1], пик = endIdx.
  // 26.09.2026 (аудит): фактическая длина тапера (adaptive) может отличаться от запрошенной
  // (новичок/40+ → 4 нед вместо 2). Берём НАЧАЛО тапера из разметки taper-движка
  // (contestPhase='taper'), а не из taperWeeks — иначе фазы разъезжались: неделя получала
  // и taper-срез, и final-prep ×0.9 (двойной срез), либо taper-метку без среза.
  let taperStart0 = Math.max(0, endIdx - taperWeeks);
  for (let i = 0; i < endIdx; i++) {
    const w = weeks[i] as any;
    if (w && w.contestPhase === 'taper') { taperStart0 = i; break; }
  }
  const prepEnd0 = taperStart0 - 1;
  const finalStart0 = Math.max(0, prepEnd0 - 1);

  const byIdx = new Map<number, BBWeekPrepPhase>();
  for (let i = 0; i < total; i++) {
    let phase: BBWeekPrepPhase;
    if (i === endIdx) phase = 'peak_week';
    else if (i >= taperStart0) phase = 'taper';
    else if (prepEnd0 >= 0 && i >= finalStart0) phase = 'final_preparation';
    else phase = 'preparation';
    byIdx.set(i, phase);
  }

  for (let i = 0; i < total; i++) {
    weeks[i] = { ...weeks[i], contestPhase: byIdx.get(i) ?? 'preparation' };
  }

  // Аудит Sep 2026 (фазы-фикс): внутренние deload-флаги билдера (последняя
  // неделя = делод) больше не теряются на слаб/spec-путях и «просачивались»
  // в пик-неделю/тапер prep-плана. Prep владеет семантикой недели: пик и
  // тапер — не делоды (свои протоколы), сбрасываем чужой флаг.
  for (const wk of weeks) {
    if (wk.contestPhase === 'peak_week' || wk.contestPhase === 'taper') {
      if ((wk as any).deload) (wk as any).deload = false;
    }
  }

  // 2.5) РЕЖИМ ПОДГОТОВКИ (тренировочная логика недель подготовки):
  //   - RIR 1–3 (никакого авто-отказа RIR 0 из интенсификации mass-плана);
  //   - отказные интенсив-техники (dropset/rest_pause/myo_rep/negative) убираются;
  //   - объём по выбору: 1.0 = как в плане (сохранение), 0.85 = поддерживающий
  //     при дефиците (Helms 2022: объём снижают, силу сохраняют);
  //   - веса (интенсивность) сохраняются;
  //   - deload-недели не трогаются; идемпотентно (метка prepProtocol 'Подготовка').
  const prepVolumeMult = Math.min(1, Math.max(0.75, Number(opts.prepVolumeMult) || 1));
  for (let i = 0; i < finalStart0; i++) {
    const wk = weeks[i];
    if (!wk) continue;
    if (wk.deload === true || wk.phase === 'deload') continue; // разгрузка остаётся
    const prepMark = String(wk.prepProtocol || '');
    if (prepMark.startsWith('Подготовка') && !(opts.force === true)) continue; // идемпотентно
    for (const s of wk.sessions) {
      s.exercises = s.exercises.map((e: any) => {
        const baseSets = (e as any)._baseSets ?? e.sets;
        (e as any)._baseSets = baseSets; // база для пересчёта при force (без накопления)
        const newSets = prepVolumeMult < 1 ? Math.max(2, Math.round(baseSets * prepVolumeMult)) : e.sets;
        const rir = clamp(Number(e.rir) || 2, 1, 3);
        const workSets = (e.workSets || []).map((w: any) => ({ ...w, rir, technique: undefined }));
        return {
          ...e,
          sets: newSets,
          rir,
          workSets: newSets >= workSets.length ? workSets : workSets.slice(0, newSets),
          comment: prepMark.startsWith('Подготовка')
            ? e.comment
            : `${e.comment || ''} 🏁 Режим подготовки: RIR 1–3, без отказа${prepVolumeMult < 1 ? `, объём ×${Math.round(prepVolumeMult * 100)}%` : ''}, веса сохраняются.`,
        };
      });
    }
    wk.prepProtocol = `Подготовка: RIR 1–3, без отказа${prepVolumeMult < 1 ? `, объём ×${Math.round(prepVolumeMult * 100)}%` : ''}`;
  }

  // 3) Финальная подготовка: объём ×0.9, RIR 2–3, интенсивность сохраняется,
  //    спец-мышца щадится (×1.25 к множителю, ≤1.0), deload не трогаем.
  //    Идемпотентна: недели с prepProtocol (уже модулированы ранее) пропускаются,
  //    иначе повторный force-пересбор (смена даты/недель) режет объём ×0.9×0.9.
  const FINAL_PREP_VOLUME = 0.9;
  for (let i = finalStart0; i <= prepEnd0; i++) {
    const wk = weeks[i];
    if (!wk) continue;
    if (wk.deload === true || wk.phase === 'deload') continue; // anti-двойной deload
    if (typeof wk.prepProtocol === 'string' && wk.prepProtocol.startsWith('Финальная подготовка')) continue; // уже модулирована
    for (const s of wk.sessions) {
      s.exercises = s.exercises.map((e: any) => {
        const isSpec = muscleMatchesSpecialization(e.muscle, cfg.specialization);
        const mult = Math.max(0.4, isSpec ? Math.min(1, FINAL_PREP_VOLUME * 1.25) : FINAL_PREP_VOLUME);
        const newSets = Math.max(2, Math.round((e.sets || 0) * mult));
        const rir = clamp((Number(e.rir) || 2) + 1, 2, 4);
        const source = e.workSets || [];
        const workSets = source.slice(0, newSets).map((ws: any) => ({ ...ws, rir }));
        return { ...e, sets: newSets, rir, workSets, comment: `${e.comment || ''} 📉 Финальная подготовка: объём ×${Math.round(mult * 100)}%, RIR 2–3, вес сохраняется.${isSpec ? ' ⭐ Спец: щадится.' : ''}` };
      });
    }
    wk.phase = wk.phase || 'accumulation';
    wk.prepProtocol = 'Финальная подготовка: объём ×0.9, RIR 2–3';
  }

  const usedPrep = Math.max(1, prepEnd0 + 1); // фактическое число недель подготовки в плане
  const actualTaper = Math.max(1, endIdx - taperStart0);
  const phases = computePrepPhaseRanges(usedPrep, actualTaper, cfg.showDate, true);

  const warnings: string[] = [];
  const notes: string[] = [];
  if (total > needed) {
    notes.push(`📈 План длиннее минимума подготовки (${total} нед): первые ${total - needed} нед — подготовка, дальше по фазам.`);
  }
  if (usedPrep < prepWeeks) {
    warnings.push(`⚠ План (${total} нед) короче полной подготовки ${prepWeeks}+${taperWeeks}+пик: подготовка усечена до ${usedPrep} нед. Добавьте недели подготовки (➕) или увеличьте длительность плана — весь цикл не переделывается автоматически.`);
  }

  // I: режим подготовки (prepVolumeMult ×0.75…1) и финальная ×0.9 меняют сеты
  // после билдера — цифра схемы в комментарии приводится к факту.
  reconcileSchemeCommentsIn(weeks, { reason: (a, m) => `режим подготовки: ${a} из ${m} сетов` });

  const result = {
    ...tapered,
    weeks,
    rationale: [
      ...(tapered.rationale || []),
      `🗓 Contest prep: подготовка ${usedPrep} нед (объём 100%, не изменена) → финальная ×0.9/RIR 2–3 → taper ${taperWeeks} нед (объём 85%→60%, интенсивность сохраняется, RIR 2–4) → пик-неделя (шоу ${cfg.showDate}).`,
      ...notes,
    ],
  } as BBPlanWithPrep;
  (result as any).contestPrep = {
    ...(result.contestPrep ?? {}),
    phases,
    warnings,
    showDate: cfg.showDate,
  };
  return result as BBPlanWithPrep;
}

/**
 * Расширить ТОЛЬКО подготовительный блок плана (пик и тапер не трогаются):
 * дублирует последнюю неделю подготовки перед началом тапера.
 * Завершённые недели (contestPhase недели с прошлой датой) не копируются.
 */
export function extendBBPlanPreparation(plan: BBPlanWithPrep, addWeeks: number): BBPlanWithPrep {
  if (!plan || !Array.isArray(plan.weeks) || plan.weeks.length === 0) return plan;
  const add = Math.max(1, Math.round(addWeeks));
  const weeks = plan.weeks as any[];
  const total = weeks.length;
  const endIdx = total - 1;
  const meta = (plan as any).contestPrep as { phases?: PrepPhaseRange[]; showDate?: string; weeksOut?: number } | undefined;
  const taperWeeks = prepTaperWeeksOf(plan);
  const taperStart = Math.max(1, endIdx - taperWeeks);
  const prepIdx = taperStart - 1;
  const template = weeks[prepIdx] ?? weeks[Math.max(0, taperStart - 2)] ?? weeks[0];
  if (!template) return plan;
  const clone = (w: any) => ({
    ...w,
    week: w.week,
    sessions: w.sessions.map((s: any) => ({
      ...s,
      exercises: s.exercises.map((e: any) => ({ ...e, workSets: (e.workSets || []).map((ws: any) => ({ ...ws })) })),
    })),
  });
  const inserted: any[] = [];
  for (let k = 0; k < add; k++) {
    const c = clone(template);
    c.contestPhase = 'preparation';
    c.taper = false;
    c.peakWeek = false;
    c.prepProtocol = undefined;
    inserted.push(c);
  }
  const newWeeks = [...weeks.slice(0, prepIdx), ...inserted, ...weeks.slice(prepIdx)];
  const showDate = meta?.showDate || (plan as any).contestPrep?.showDate;
  const retagged = retagPrepWeeks(newWeeks, taperWeeks, showDate, meta?.phases);
  const result = { ...plan, weeks: retagged.weeks } as BBPlanWithPrep;
  (result as any).contestPrep = { ...(plan as any).contestPrep, phases: retagged.phases, showDate };
  return result;
}

/**
 * Сократить ТОЛЬКО подготовительный блок плана (пик и тапер не трогаются):
 * убирает последние недели подготовки ПЕРЕД началом тапера — зеркально
 * `extendBBPlanPreparation`. Раньше «➖ неделя» в prep-панели сокращала лишь
 * prep-план (и писала «Подготовка сокращена»), а тренировочный план оставался
 * прежней длины: недели продолжали жить в плане, их фазы больше не совпадали с
 * подготовкой и «сокращение» видел только редактор подготовки.
 *
 * Одну неделю подготовки оставляем всегда (пик и тапер удалять нельзя), поэтому
 * на плане «тапер + пик» функция — no-op. Возвращает тот же объект, если удалять
 * нечего.
 */
export function shrinkBBPlanPreparation(plan: BBPlanWithPrep, removeWeeks: number): BBPlanWithPrep {
  if (!plan || !Array.isArray(plan.weeks) || plan.weeks.length === 0) return plan;
  const remove = Math.max(1, Math.round(Math.abs(removeWeeks)));
  const weeks = plan.weeks as any[];
  const total = weeks.length;
  const meta = (plan as any).contestPrep as { phases?: PrepPhaseRange[]; showDate?: string; weeksOut?: number } | undefined;
  const taperWeeks = prepTaperWeeksOf(plan);
  const taperStart = Math.max(1, total - 1 - taperWeeks);
  const prepCount = taperStart;                    // недели [0, taperStart) — подготовка
  const removable = Math.max(0, prepCount - 1);    // минимум 1 неделя подготовки остаётся
  const drop = Math.min(remove, removable);
  if (drop <= 0) return plan;
  const newWeeks = [...weeks.slice(0, prepCount - drop), ...weeks.slice(prepCount)];
  const showDate = meta?.showDate || (plan as any).contestPrep?.showDate;
  const retagged = retagPrepWeeks(newWeeks, taperWeeks, showDate, meta?.phases);
  const result = { ...plan, weeks: retagged.weeks } as BBPlanWithPrep;
  (result as any).contestPrep = { ...(plan as any).contestPrep, phases: retagged.phases, showDate };
  return result;
}

/** Длина тапера в плане: из фаз prep-метаданных, иначе из `weeksOut` (1–4). */
function prepTaperWeeksOf(plan: BBPlanWithPrep): number {
  const meta = (plan as any).contestPrep as { phases?: PrepPhaseRange[]; weeksOut?: number } | undefined;
  const taperPhases = (meta?.phases ?? []).filter(p => p.key === 'taper' || p.key === 'peak_week');
  return taperPhases.length > 0
    ? Math.max(1, taperPhases.filter(p => p.key === 'taper').reduce((s, p) => s + (p.weekEnd - p.weekStart + 1), 0) || 1)
    : Math.max(1, Math.min(4, (plan as any).contestPrep?.weeksOut ?? 3));
}

/**
 * Перенумеровать недели и разметить фазы после вставки/удаления недель подготовки.
 * Диапазоны фаз пересчитываются от даты шоу (как это делает `applyContestPrepToBBPlan`);
 * без даты остаются прежние диапазоны — тем же правилом живёт `extendBBPlanPreparation`.
 */
function retagPrepWeeks(
  newWeeks: any[],
  taperWeeks: number,
  showDate: string | undefined,
  fallbackPhases: PrepPhaseRange[] | undefined,
): { weeks: any[]; phases: PrepPhaseRange[] } {
  const total = newWeeks.length;
  const phases = showDate
    ? computePrepPhaseRanges(Math.max(1, total - taperWeeks - 1), taperWeeks, showDate, true)
    : (fallbackPhases ?? []);
  newWeeks.forEach((w, i) => {
    w.week = i + 1;
    const phase = phases.find(p => i + 1 >= p.weekStart && i + 1 <= p.weekEnd);
    if (!phase) return;
    w.contestPhase = phase.key === 'final_preparation' ? 'final_preparation' : phase.key === 'taper' ? 'taper' : phase.key === 'peak_week' ? 'peak_week' : 'preparation';
    if (phase.key === 'peak_week') w.peakWeek = true;
  });
  return { weeks: newWeeks, phases };
}

// ═══════════════════════════════════════════════════════════════════════════
// Сериализация и legacy
// ═══════════════════════════════════════════════════════════════════════════

export function serializeBBPrepConfig(cfg: BBContestPrepConfig): string {
  return JSON.stringify(cfg);
}

/** Безопасное чтение: валидация формы + отсев мусора (как loadDesigns). */
export function deserializeBBPrepConfig(str: string | null | undefined): BBContestPrepConfig | null {
  if (!str) return null;
  let raw: unknown;
  try { raw = JSON.parse(str); } catch { return null; }
  if (!raw || typeof raw !== 'object') return null;
  const c = raw as Record<string, unknown>;
  const cfg: BBContestPrepConfig = {
    sex: c.sex === 'female' ? 'female' : 'male',
    category: (c.category as BBContestCategory) || 'mens_physique',
    weightKg: Number(c.weightKg),
    heightCm: c.heightCm != null && Number.isFinite(Number(c.heightCm)) ? clamp(Number(c.heightCm), 120, 230) : undefined,
    bodyFatPct: c.bodyFatPct == null ? undefined : Number(c.bodyFatPct),
    cycleDay: c.cycleDay != null && Number.isFinite(Number(c.cycleDay)) ? clamp(Math.round(Number(c.cycleDay)), 1, 35) : undefined,
    hasTrialPeak: c.hasTrialPeak === true ? true : undefined,
    experienceLevel: (c.experienceLevel as ExperienceLevel) || 'intermediate',
    enhanced: !!c.enhanced,
    prepCount: Number.isFinite(Number(c.prepCount)) ? Math.max(0, Math.round(Number(c.prepCount))) : 0,
    age: c.age != null && Number.isFinite(Number(c.age)) ? clamp(Number(c.age), 14, 90) : undefined,
    prepWeeks: c.prepWeeks != null && Number.isFinite(Number(c.prepWeeks)) ? clamp(Math.round(Number(c.prepWeeks)), 1, 52) : undefined,
    pedContext: c.pedContext && typeof c.pedContext === 'object' ? c.pedContext as PEDContext : undefined,
    showDate: String(c.showDate || ''),
    weeksOut: Number.isInteger(Number(c.weeksOut)) ? clamp(Number(c.weeksOut), 1, 4) : 3,
    trainingProtocol: (['bb', 'classic', 'pl'] as const).includes(c.trainingProtocol as PeakingProtocol) ? (c.trainingProtocol as PeakingProtocol) : 'bb',
    carbLoadStrategy: (['front', 'moderate', 'back', 'undulating', 'linear', 'direct'] as const).includes(c.carbLoadStrategy as CarbLoadStrategy) ? (c.carbLoadStrategy as CarbLoadStrategy) : 'moderate',
    waterStrategy: (['classic', 'moderate', 'minimal', 'stable', 'tapered', 'high'] as const).includes(c.waterStrategy as WaterStrategy) ? (c.waterStrategy as WaterStrategy) : 'stable',
    sodiumStrategy: (['constant', 'cut_2d', 'cut_3d', 'stable', 'tapered'] as const).includes(c.sodiumStrategy as SodiumStrategy) ? (c.sodiumStrategy as SodiumStrategy) : 'stable',
    contraindications: Array.isArray(c.contraindications) ? c.contraindications.filter((x): x is string => typeof x === 'string') : undefined,
    allergens: Array.isArray(c.allergens) ? c.allergens.filter((x): x is string => typeof x === 'string') : undefined,
    preferLowFiberCarbs: !!c.preferLowFiberCarbs,
    creatineStrategy: c.creatineStrategy === 'stop' ? 'stop' : c.creatineStrategy === 'continue' ? 'continue' : undefined,
    confirmedManipulation: c.confirmedManipulation === true ? true : undefined,
    competitions: Array.isArray(c.competitions)
      ? c.competitions
          .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
          .map(x => ({
            id: String(x.id ?? ''),
            name: String(x.name ?? ''),
            date: x.date != null ? String(x.date) : undefined,
            priority: x.priority === 'A' || x.priority === 'B' || x.priority === 'C' ? x.priority : undefined,
          }))
      : undefined,
    mainCompetitionId: c.mainCompetitionId != null ? String(c.mainCompetitionId) : undefined,
    specialization: (c.specialization != null && (c.specialization as string) in CONTEST_SPECIALIZATION_LABELS)
      ? (c.specialization as ContestSpecialization)
      : undefined,
    schedule: (c.schedule && typeof c.schedule === 'object' && (c.schedule as any).stage)
      ? { wake: String((c.schedule as any).wake || '07:00'), stage: String((c.schedule as any).stage || '12:00') }
      : undefined,
  };
  const v = validateBBContestPrepConfig(cfg, { allowPastShow: true });
  if (!v.ok) return null;
  return cfg;
}

const LEGACY_CATEGORY_MAP: Record<string, BBContestCategory> = {
  mens_physique: 'mens_physique',
  classic_physique: 'classic_physique',
  classic: 'classic_physique',
  mens_bb: 'mens_bb',
  open: 'mens_bb',
  bb_212: 'bb_212',
  bikini: 'bikini',
  figure: 'figure',
  wellness: 'wellness',
  womens_physique: 'womens_physique',
  womens_bb: 'womens_bb',
};

/**
 * Нормализовать категорию из произвольного источника (профиль bbCategory,
 * legacy id «classic»/«open» и т.п.) в канонический id движка с проверкой пола.
 */
export function normalizeContestCategory(raw: string | null | undefined, sex: 'male' | 'female'): BBContestCategory {
  const key = String(raw || '').trim().toLowerCase();
  const mapped = LEGACY_CATEGORY_MAP[key];
  if (mapped && CATEGORY_PROFILES[mapped].sex === sex) return mapped;
  return sex === 'female' ? 'bikini' : 'mens_physique';
}

/**
 * Back-compat: старые поля профиля (goals.peakWeek + goals.peakShowDay ISO +
 * goals.bbCategory) → консервативный дефолтный конфиг.
 * Возвращает null, если пик-неделя не была включена или дата шоу в прошлом.
 */
export function legacyConfigFromProfile(
  goals: { peakWeek?: boolean; peakShowDay?: string; bbCategory?: string } | null | undefined,
  personal: { weight?: number; sex?: string } | null | undefined,
): BBContestPrepConfig | null {
  if (!goals || goals.peakWeek !== true || !goals.peakShowDay) return null;
  if (!isValidIsoDate(goals.peakShowDay)) return null;
  const today = isoToday();
  if (daysBetween(today, goals.peakShowDay) < -1) return null; // шоу уже прошло

  const sex: 'male' | 'female' = personal?.sex === 'female' ? 'female' : 'male';
  const mapped = LEGACY_CATEGORY_MAP[String(goals.bbCategory || '')];
  const category: BBContestCategory =
    mapped && CATEGORY_PROFILES[mapped]?.sex === sex
      ? mapped
      : (sex === 'female' ? 'bikini' : 'mens_physique');

  return {
    sex,
    category,
    weightKg: clamp(Number(personal?.weight) || 80, 40, 200),
    heightCm: Number((personal as any)?.height) > 120 ? Number((personal as any).height) : undefined,
    experienceLevel: 'intermediate',
    enhanced: false,
    prepCount: 0,
    showDate: goals.peakShowDay,
    weeksOut: 3,
    trainingProtocol: 'bb',
    carbLoadStrategy: 'moderate',
    waterStrategy: 'stable',
    sodiumStrategy: 'stable',
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// BBContestPrepPlan — единая версионированная модель contest prep
// (Этап 2: preparation / taper / peakWeek / showDay разделены, safety, версии)
// ═══════════════════════════════════════════════════════════════════════════

export type PrepPhaseKey =
  | 'preparation' | 'final_preparation' | 'taper' | 'peak_week' | 'show_day' | 'post_show';

export type PrepPlanStatus = 'draft' | 'active' | 'completed' | 'cancelled';

/** Вода: стабильная (безопасно, по умолчанию) / умеренная модуляция. classic запрещён по умолчанию. */
export type PrepWaterMode = 'stable' | 'moderate';
/** Натрий: стабильный (по умолчанию) / умеренная модуляция. cut_* запрещён по умолчанию. */
export type PrepSodiumMode = 'stable' | 'moderate';
/** Карб-загрузка: консервативная / умеренная / высокая. */
export type PrepCarbMode = 'conservative' | 'moderate' | 'high';
/** Стратегия пик-недели: только тестированная / консервативная / умеренная / высокая. */
export type PrepPeakStrategy = 'tested' | 'conservative' | 'moderate' | 'high';

/** Диапазон недель фазы (1-index, включительно) с датами. */
export interface PrepPhaseRange {
  key: PrepPhaseKey;
  label: string;
  weekStart: number;
  weekEnd: number;
  dateStart: string;   // ISO yyyy-mm-dd
  dateEnd: string;     // ISO (последний день фазы)
  note: string;
  color: string;
}

export interface BBContestPrepPlan {
  id: string;
  version: number;            // версия СХЕМЫ (миграции)
  algorithmVersion: number;   // версия алгоритма (пересчёт результатов)
  status: PrepPlanStatus;
  config?: BBContestPrepConfig;
  createdAt: string;          // ISO datetime
  updatedAt: string;          // ISO datetime
  source: 'bb_auto' | 'planner' | 'macrocycle' | 'legacy';

  showDate: string;
  category: BBContestCategory;
  sex: 'male' | 'female';

  preparation: {
    startDate: string;
    weeks: number;                    // включая «финальную подготовку»
    finalWeeks: number;               // последние N недель подготовки = финальная (обычно 2)
    targetRatePctPerWeek: number;     // 0.25..0.75 % массы тела в неделю
    startingWeightKg: number;
    currentCalories: number;
    stepsPerDay: number;
    cardioMinutesPerWeek: number;
    /** Множитель объёма недель подготовки (1.0 = сохранение / 0.85 = поддерживающий при дефиците). */
    volumeMult?: number;
    /** PRO-3 Э7 (Campbell 2021): 2-дневный рефид в финальной подготовке (дефолт '1d'). */
    refeedPattern?: '1d' | '2d';
    /** PRO-3 Э7: даты diet-break, синхронизированные с deload-неделями плана (ICECAP). */
    breakDates?: string[];
  };

  taper: {
    enabled: boolean;
    weeks: number;                    // 1..4
    volumeProfile: number[];          // множители объёма (от ранней недели к поздней)
    intensityProfile: number[];       // множители веса (интенсивность сохраняется)
    rirProfile: Array<[number, number]>;
  };

  peakWeek: {
    enabled: boolean;
    strategy: PrepPeakStrategy;
    waterMode: PrepWaterMode;
    sodiumMode: PrepSodiumMode;
    carbMode: PrepCarbMode;
    /**
     * PRO-3 Э4: lossless карбс-стратегия (undulating/linear больше не теряются в carbMode).
     * Опционально — старые планы читаются через carbMode-маппинг (back-compat).
     */
    carbLoadStrategy?: CarbLoadStrategy;
    /**
     * PRO-2 P2: персональная доза загрузки (г/кг total, из trialCarbDoseGPerKg).
     * Опционально — без неё buildPeakWeek идёт по среднему коридора (back-compat).
     */
    carbDoseGPerKg?: number;
    /**
     * PRO-3 Э6/D16: визуал утреннего чек-ина D-3…D-1 ('flat'/'spill') — пересчёт оставшихся
     * load-дней применяется к ЖИВЫМ целям рациона (recarbDaysForPlan), а не в localStorage.
     */
    visualAdjust?: { visual: 'flat' | 'full' | 'spill'; at: string };
  };

  phases: PrepPhaseRange[];

  trainingPlanId?: string;
  nutritionPlanId?: string;
  testPeakWeekId?: string;
  /**
   * PRO-2 P5: трек восстановления post-show. 'recovery' (дефолт) — сразу к
   * maintenance нового веса (Helms/Buechel: adherence + гормоны + RMR);
   * 'reverse' (opt-in) — медленная обратная диета +100/нед (восстановление медленнее).
   * Опционально — старые планы читаются как recovery.
   */
  postShowTrack?: 'recovery' | 'reverse';

  safety: {
    contraindications: string[];
    warnings: string[];
    requiresReview: boolean;   // requiresProfessionalReview
    blockedProtocol: boolean;  // автоматический peak-протокол ограничен/отключён
  };

  /** Число завершённых недель от старта — не пересчитываются без подтверждения. */
  frozenWeeks?: number;
  /** История корректировок (ступени калорий/кардио) — причина каждой правки. */
  adjustments?: PrepAdjustment[];
}

export const PREP_PLAN_VERSION = 3;
export const PREP_ALGORITHM_VERSION = 3;

export const PREP_PHASE_LABELS: Record<PrepPhaseKey, string> = {
  preparation: 'Подготовка',
  final_preparation: 'Финальная подготовка',
  taper: 'Taper',
  peak_week: 'Peak week',
  show_day: 'Show day',
  post_show: 'Post-show',
};

export const PREP_PHASE_COLORS: Record<PrepPhaseKey, string> = {
  preparation: '#3b82f6',
  final_preparation: '#8b5cf6',
  taper: '#f59e0b',
  peak_week: '#ec4899',
  show_day: '#fbbf24',
  post_show: '#22c55e',
};

/** Расширенный список противопоказаний, при которых нужен requiresReview. */
const PROFESSIONAL_REVIEW_CONDITIONS: Array<{ id: string; label: string; re: RegExp }> = [
  { id: 'kidney', label: 'заболевания почек', re: /kidney|kidneys|почк/ },
  { id: 'heart', label: 'сердечно-сосудистые заболевания', re: /heart|серд/ },
  { id: 'hypertension', label: 'гипертония', re: /hypertension|гипертон|давлен|blood.?pressure/ },
  { id: 'diabetes', label: 'диабет', re: /diabet|диабет/ },
  { id: 'pregnancy', label: 'беременность', re: /pregnan|беремен/ },
  { id: 'lactation', label: 'грудное вскармливание', re: /lactat|грудн.*корм|кормлен/ },
  { id: 'pylorus', label: 'стритоз', re: /pylorus|пилор/ },
  { id: 'eating_disorder', label: 'расстройство пищевого поведения', re: /eating.?disorder|пищев(?:ого|ое).?(?:расстройств|поведен)|анорекс|булим|ортодекс/ },
  { id: 'bipolar', label: 'биполярное расстройство', re: /bipolar|биполяр/ },
  { id: 'seizures', label: 'обмороки или судороги', re: /seizure|обморок|судорог|syncope|epileps|эпилепс/ },
  { id: 'electrolyte', label: 'нарушения электролитов', re: /electrolyte|электролит|гипонатрием|hyp[o]?natr/ },
];

/** Какие условия требуют профессионального сопровождения (requiresReview). */
export function professionalReviewConditions(contraindications: string[] | undefined): string[] {
  const list = (contraindications || []).map(c => String(c).trim().toLowerCase()).filter(Boolean);
  if (list.length === 0) return [];
  return PROFESSIONAL_REVIEW_CONDITIONS
    .filter(c => list.some(s => c.re.test(s)))
    .map(c => c.label);
}

/** Диапазоны недель всех фаз prep-плана. totalWeeks = prepWeeks + taperWeeks + peak(1). */
export function computePrepPhaseRanges(
  prepWeeks: number,
  taperWeeks: number,
  showDate: string,
  peakEnabled: boolean,
): PrepPhaseRange[] {
  const pw = Math.max(1, Math.min(52, Math.round(prepWeeks)));
  const tw = Math.min(4, Math.max(1, Math.round(taperWeeks)));
  const total = pw + tw + (peakEnabled ? 1 : 0);
  const finalW = pw >= 4 ? 2 : 0;
  const phases: PrepPhaseRange[] = [];

  const push = (key: PrepPhaseKey, wStart: number, wEnd: number, note: string) => {
    if (wEnd < wStart || wStart < 1) return;
    const weeksFromEnd = total - wEnd;
    const dateEnd = isoAddDays(showDate, -7 * weeksFromEnd);
    const len = wEnd - wStart + 1;
    const dateStart = isoAddDays(dateEnd, -(7 * len - 1));
    phases.push({ key, label: PREP_PHASE_LABELS[key], weekStart: wStart, weekEnd: wEnd, dateStart, dateEnd, note, color: PREP_PHASE_COLORS[key] });
  };

  if (finalW > 0) {
    push('preparation', 1, pw - finalW,
      'Сушка и сохранение массы: дефицит 0.25–0.75%/нед, объём стабилен, кардио/шаги по плану.');
    push('final_preparation', pw - finalW + 1, pw,
      'Финал подготовки: дефицит смягчается, объём снижается умеренно, позирование 20–30 мин/день.');
  } else {
    push('preparation', 1, pw, 'Подготовка: дефицит 0.25–0.75%/нед, объём стабилен.');
  }
  push('taper', pw + 1, pw + tw,
    'Taper: объём снижается (объём 80–90% → 60–75%), интенсивность сохраняется, RIR 2–4, без отказа, без новых упражнений.');
  if (peakEnabled) {
    push('peak_week', total, total,
      'Peak week: 7 дней к сцене — деплеция/загрузка по протоколу, лёгкий памп, вода и натрий стабильны (если не подтверждена модуляция).');
    // Show day — сам день шоу (одна дата, внутри недели пика).
    const showRange: PrepPhaseRange = {
      key: 'show_day',
      label: PREP_PHASE_LABELS.show_day,
      weekStart: total,
      weekEnd: total,
      dateStart: showDate,
      dateEnd: showDate,
      note: 'Show day: выход на сцену, памп-рутина backstage, карбс малыми порциями.',
      color: PREP_PHASE_COLORS.show_day,
    };
    phases.push(showRange);
  }
  push('post_show', total + 1, total + 1,
    'Post-show: восстановление — питание на поддерживающем уровне, лёгкие тренировки, контроль веса.');
  // PRO-3 Э8: окно post-show — 12 недель (Buechel 2026: восстановление 1–6 мес;
  // кривая и живые цели ведут до plateau, а не замирают на 4-й неделе).
  const ps = phases.find(p => p.key === 'post_show');
  if (ps) {
    ps.dateEnd = isoAddDays(showDate, 84);
    ps.note = 'Post-show (12 нед): recovery — острый подъём к maintenance+300, далее +75/нед до капа +800 (regain 10–15% за 1–6 мес); reverse +100/нед (opt-in, Silva 2025: не лучше по RCT). Белок 2 г/кг, вода/натрий стабильны.';
  }

  return phases;
}

/** Оценка текущих калорий подготовки: поддерживающие − дефицит на цель.
 *  PRO-3 Э12: пол по полу (Ж 1400 / М 1200 — RED-S) и кап дефицита ≤30% поддержания
 *  (защита от сохранённых конфигов с темпом >1%/нед). Без sex — прежнее поведение (1200). */
export function estimatePrepCalories(weightKg: number, targetRatePctPerWeek: number, referenceKcal?: number, sex?: 'male' | 'female'): number {
  const maintenance = referenceKcal && referenceKcal > 1200 ? referenceKcal : Math.round(weightKg * 31);
  const rate = clamp(Number(targetRatePctPerWeek) || 0.5, 0.1, 1.5);
  const rawDeficit = Math.round((rate / 100) * weightKg * 7700 / 7);
  const deficit = Math.min(rawDeficit, Math.round(maintenance * 0.30));
  return Math.max(sex === 'female' ? 1400 : 1200, maintenance - deficit);
}

/** Минимально безопасные жиры (г/кг): 0.6–0.8 — жиры не обнуляются в последние дни. */
export function prepFatFloorGPerKg(sex: 'male' | 'female'): number {
  return sex === 'female' ? 0.8 : 0.6;
}

/** PRO-3 Э2: база натрия дня подготовки (мг) — единый источник для живых целей,
 *  display-таблиц и превью (раньше живой контекст слал 3500, движок/таблицы — 2800). */
export const PREP_SODIUM_BASE_MG = 2800;

/** PRO-3 Э2/D15: поддержание дня подготовки (рефид / diet-break) — clean-оценка без
 *  planner-модов: калории дефицита + дефицит по целевому темпу (0.25–0.75%/нед). */
export function prepMaintenanceKcal(plan: BBContestPrepPlan): number {
  const w = plan.preparation.startingWeightKg;
  const rate = clamp(Number(plan.preparation.targetRatePctPerWeek) || 0.5, 0.1, 1.5);
  const deficit = Math.round((rate / 100) * w * 7700 / 7);
  return Math.max(plan.sex === 'female' ? 1400 : 1200, Math.round(plan.preparation.currentCalories + deficit));
}

/** Собрать единый версионированный план contest prep из конфига. */
export interface BuildPrepPlanOpts {
  id?: string;
  source?: BBContestPrepPlan['source'];
  status?: BBContestPrepPlan['status'];
  prepWeeks?: number;
  taperWeeks?: number;
  currentCalories?: number;
  stepsPerDay?: number;
  cardioMinutesPerWeek?: number;
  targetRatePctPerWeek?: number;
  /** Множитель объёма недель подготовки (1.0 / 0.85). */
  prepVolumeMult?: number;
  trainingPlanId?: string;
  nutritionPlanId?: string;
  testPeakWeekId?: string;
  /** PRO-2 P5: трек post-show (дефолт 'recovery'). */
  postShowTrack?: 'recovery' | 'reverse';
  /** PRO-2 P2: персональная доза загрузки trial (г/кг total) — в plan.peakWeek. */
  carbDoseGPerKg?: number;
  /** PRO-3 Э4: lossless карбс-стратегия (undulating/linear) — в plan.peakWeek. */
  carbLoadStrategy?: CarbLoadStrategy;
  /** PRO-3 Э7: 2-дневный рефид в финальной подготовке (Campbell 2021). */
  refeedPattern?: '1d' | '2d';
}

export function buildBBContestPrepPlan(rawCfg: BBContestPrepConfig, opts: BuildPrepPlanOpts = {}): BBContestPrepPlan {
  const v = validateBBContestPrepConfig(rawCfg);
  if (!v.ok) throw new Error(`Некорректный конфиг contest prep: ${v.errors.join(' ')}`);
  const prepWeeks = clamp(Number(opts.prepWeeks) || Number(rawCfg.prepWeeks) || 12, 1, 52);
  const taperWeeks = clamp(Number(opts.taperWeeks) || rawCfg.weeksOut, 1, 4);
  const planId = opts.id ?? defaultContestPrepPlanId(rawCfg, prepWeeks, taperWeeks);
  const trial = opts.testPeakWeekId ? latestTestPeakWeek(planId) : null;
  const hasSuccessfulTrial = trial?.verdict === 'tested_ok';
  const base = applyContestPrepSafetyGate({ ...rawCfg, hasTrialPeak: hasSuccessfulTrial });
  const showDate = resolveShowDate(base);
  const cfg: BBContestPrepConfig = { ...base, showDate };

  // prepWeeks выносится в профиль (cfg.prepWeeks) — приоритет opts > cfg > 12
  const taperCurve = buildTrainingTaper({ ...cfg, weeksOut: taperWeeks });
  const effTaperWeeks = taperCurve.length || taperWeeks;
  const phases = computePrepPhaseRanges(prepWeeks, effTaperWeeks, showDate, true);

  const conditionLabels = professionalReviewConditions(cfg.contraindications);
  // PRO-3 Э3: RED-S-риск (женщина, %жира <14) → requiresReview: Triad 2025 update отменил порог EA,
  // но кости/цикл/щитовидка требуют сопровождения; это предпросмотр, не блокировка сама по себе.
  const redsRisk = cfg.sex === 'female' && cfg.bodyFatPct != null && cfg.bodyFatPct < 14;
  if (redsRisk) conditionLabels.push('риск RED-S (женщина, %жира <14)');
  const requiresReview = conditionLabels.length > 0;
  const confirmed = rawCfg.confirmedManipulation === true;
  const canonWaterReq = canonicalWaterStrategy(rawCfg.waterStrategy);
  const canonNaReq = canonicalSodiumStrategy(rawCfg.sodiumStrategy);
  const manipulationRequested = canonWaterReq !== 'stable' || canonNaReq !== 'stable';
  const requestCfg = { ...rawCfg, hasTrialPeak: hasSuccessfulTrial };
  const blockedProtocol = contestPrepSafetyBlocked(requestCfg);
  const allowedManipulation = confirmed && !blockedProtocol;
  const highWithoutTrial = canonWaterReq === 'high' && (!hasSuccessfulTrial || !confirmed);

  const warnings = [...v.warnings];
  if (redsRisk) {
    warnings.push('⚠ RED-S: %жира <14 у женщины — медицинский контроль (цикл/кости/щитовидка) и EA ≥30 ккал/кг FFM; минимум 1400 ккал/день (IOC REDs / Triad 2025).');
  }
  if (blockedProtocol) {
    warnings.push('⛔ Автоматический пик-протокол ограничен: при противопоказаниях требуются стабильные вода и натрий и сопровождение врача/тренера.');
  }
  if (manipulationRequested && !confirmed) {
    warnings.push('⚠ Агрессивные режимы (water load/cut, срезание натрия) требуют явного подтверждения: используются стабильные вода и натрий.');
  }
  if (highWithoutTrial && manipulationRequested) {
    warnings.push('⛔ High water/tapered без пробного пика (trial peak) заблокирован: сделайте репетицию за 21-28 дней.');
  }
  if (canonWaterReq === 'high' && confirmed && hasSuccessfulTrial && !blockedProtocol) {
    warnings.push('⚠ Классический water load/cut подтверждён успешным trial peak: контроль электролитов обязателен, диуретики — только по назначению врача.');
  }
  // PED-дозозависимые корректировки
  const ped = cfg.pedContext;
  if (ped) {
    if (ped.diuretic) {
      warnings.push('⛔ Диуретик указан — water load/cut требует врачебного контроля, GFR/электролиты обязательны.');
    }
    if (ped.ghIU && ped.ghIU > 4) {
      warnings.push(`⚠ GH ${ped.ghIU} IU — риск задержки воды: пик-вода скорректирована (+15%).`);
    }
    if (ped.trenMg && ped.trenMg > 200) {
      warnings.push(`⚠ Tren ${ped.trenMg} мг — потоотделение ↑, Na +15% в последние 3 дня пик-недели.`);
    }
  }
  // Возраст
  if (cfg.age && cfg.age > 40) {
    warnings.push(`ℹ️ Возраст ${cfg.age}: целевой % жира +1, более щадящее восстановление в тапере, контроль GFR.`);
  }

  const now = new Date().toISOString();
  const startDate = phases[0]?.dateStart ?? isoAddDays(showDate, -(7 * (prepWeeks + effTaperWeeks)));
  // Женский темп осторожнее по умолчанию (0.4%/нед vs 0.5%): меньше жировой ткани,
  // выше риск RED-S и потери массы при агрессивном дефиците (Helms 2022).
  const targetRate = clamp(Number(opts.targetRatePctPerWeek) || (cfg.sex === 'female' ? 0.4 : 0.5), 0.25, 0.75);

  const effectiveStoredWater: WaterStrategy = !allowedManipulation
    ? 'stable'
    : highWithoutTrial && canonicalWaterStrategy(cfg.waterStrategy) === 'high'
      ? 'stable'
      : cfg.waterStrategy;
  const effectiveStoredSodium: SodiumStrategy = !allowedManipulation ? 'stable' : cfg.sodiumStrategy;

  const plan: BBContestPrepPlan = {
    id: planId,
    version: PREP_PLAN_VERSION,
    algorithmVersion: PREP_ALGORITHM_VERSION,
    status: opts.status ?? 'active',
    config: {
      ...cfg,
      waterStrategy: effectiveStoredWater,
      sodiumStrategy: effectiveStoredSodium,
      prepWeeks,
      weeksOut: effTaperWeeks,
      hasTrialPeak: hasSuccessfulTrial,
    },
    createdAt: now,
    updatedAt: now,
    source: opts.source ?? 'bb_auto',
    showDate,
    category: cfg.category,
    sex: cfg.sex,
    preparation: {
      startDate,
      weeks: prepWeeks,
      finalWeeks: prepWeeks >= 4 ? 2 : 0,
      targetRatePctPerWeek: targetRate,
      startingWeightKg: cfg.weightKg,
      currentCalories: opts.currentCalories ?? estimatePrepCalories(cfg.weightKg, targetRate, undefined, cfg.sex),
      stepsPerDay: opts.stepsPerDay ?? 8000,
      cardioMinutesPerWeek: opts.cardioMinutesPerWeek ?? 0,
      volumeMult: opts.prepVolumeMult != null ? Math.min(1, Math.max(0.75, opts.prepVolumeMult)) : undefined,
      refeedPattern: opts.refeedPattern,
    },
    taper: {
      enabled: taperWeeks > 0,
      // 26.09.2026 (аудит): длина тапера = фактическая (adaptive), а не запрошенная —
      // иначе печать «нед N» считала `weeks - i` и давала 2,1,0,-1 при расхождении.
      weeks: taperCurve.length || taperWeeks,
      volumeProfile: taperCurve.map(t => t.volumePct),
      intensityProfile: taperCurve.map(t => t.intensityPct),
      rirProfile: taperCurve.map(t => [t.rirMin, t.rirMax]),
    },
    peakWeek: {
      enabled: true,
      // Стратегия по опыту: новичок/первый пик — консервативная, продвинутый — умеренная,
      // тестированный протокол — через resolvePeakStrategy (testPeakWeekId).
      strategy: highWithoutTrial || blockedProtocol ? 'conservative'
        : trial?.verdict === 'tested_ok' ? 'tested'
        : trial?.verdict === 'conservative' ? 'moderate'
        : cfg.experienceLevel === 'advanced' && cfg.prepCount > 0 ? 'moderate'
        : 'conservative',
      waterMode: allowedManipulation && canonicalWaterStrategy(cfg.waterStrategy) !== 'stable' ? 'moderate' : 'stable',
      sodiumMode: allowedManipulation && canonicalSodiumStrategy(cfg.sodiumStrategy) !== 'stable' ? 'moderate' : 'stable',
      carbMode: cfg.carbLoadStrategy === 'front' || cfg.carbLoadStrategy === 'direct' ? 'high' : cfg.carbLoadStrategy === 'back' ? 'conservative' : cfg.carbLoadStrategy === 'undulating' ? 'moderate' : cfg.carbLoadStrategy === 'linear' ? 'moderate' : 'moderate',
      // PRO-3 Э4: каноническая стратегия хранится как есть (lossless round-trip).
      carbLoadStrategy: opts.carbLoadStrategy ?? cfg.carbLoadStrategy,
      // PRO-2 P2: доза trial едет в плане (питание и пик-неделя читают её отсюда).
      carbDoseGPerKg: opts.carbDoseGPerKg != null && Number.isFinite(opts.carbDoseGPerKg)
        ? Math.min(12, Math.max(3, opts.carbDoseGPerKg))
        : undefined,
    },
    phases,
    trainingPlanId: opts.trainingPlanId,
    nutritionPlanId: opts.nutritionPlanId,
    testPeakWeekId: opts.testPeakWeekId,
    postShowTrack: opts.postShowTrack === 'reverse' ? 'reverse' : 'recovery',
    safety: {
      contraindications: [...(cfg.contraindications || [])],
      warnings,
      requiresReview,
      blockedProtocol,
    },
  };
  plan.peakWeek.strategy = resolvePeakStrategy(plan, trial);
  return plan;
}

/** Пересчитать фазы плана (после изменения даты/длительности). */
export function replanBBContestPrep(plan: BBContestPrepPlan, showDate: string, prepWeeks?: number, taperWeeks?: number): BBContestPrepPlan {
  const pw = prepWeeks ?? plan.preparation.weeks;
  const tw = taperWeeks ?? plan.taper.weeks;
  const baseCfg = plan.config ? { ...plan.config, showDate, prepWeeks: pw, weeksOut: tw } : undefined;
  const taper = baseCfg ? buildTrainingTaper({ ...baseCfg, showDate, weeksOut: tw }) : [];
  const effTw = taper.length || tw;
  const phases = computePrepPhaseRanges(pw, effTw, showDate, plan.peakWeek.enabled);
  const startDate = phases[0]?.dateStart ?? plan.preparation.startDate;
  const config = baseCfg ? { ...baseCfg, weeksOut: effTw } : plan.config;
  return {
    ...plan,
    showDate,
    phases,
    config,
    updatedAt: new Date().toISOString(),
    preparation: { ...plan.preparation, weeks: pw, finalWeeks: pw >= 4 ? 2 : 0, startDate },
    taper: {
      ...plan.taper,
      // 26.09.2026 (аудит): фактическая длина (adaptive) — паритет с volumeProfile.
      weeks: effTw,
      volumeProfile: taper.map(t => t.volumePct),
      intensityProfile: taper.map(t => t.intensityPct),
      rirProfile: taper.map(t => [t.rirMin, t.rirMax]),
    },
  };
}

/**
 * Перенос даты шоу. Завершённые недели (frozenWeeks от старта) не пересчитываются
 * без подтверждения: если новый календарь меняет фазы внутри замороженной зоны,
 * возвращается warning + frozenOverridden=true (пересчёт всё же происходит,
 * UI обязан спросить подтверждение).
 */
export function shiftBBContestPrepShowDate(plan: BBContestPrepPlan, newShowDate: string): { plan: BBContestPrepPlan; changedFrozen: boolean; warnings: string[] } {
  if (!isValidIsoDate(newShowDate)) return { plan, changedFrozen: false, warnings: ['Некорректная дата шоу.'] };
  if (daysBetween(isoToday(), newShowDate) < 0) return { plan, changedFrozen: false, warnings: ['Дата шоу в прошлом — план не изменён.'] };
  const prev = plan;
  const next = replanBBContestPrep(plan, newShowDate);
  let changedFrozen = false;
  const frozen = prev.frozenWeeks ?? 0;
  if (frozen > 0) {
    // Завершённые недели (weekStart ≤ frozen) не должны менять СВОИ даты при пересчёте.
    for (const p of next.phases) {
      if (p.weekStart > frozen) break;
      const prevPhase = prev.phases.find(q => q.key === p.key);
      if (prevPhase && prevPhase.dateStart !== p.dateStart) { changedFrozen = true; break; }
    }
  }
  const warnings: string[] = [];
  if (changedFrozen) warnings.push(`⚠ Перенос шоу меняет фазы внутри первых ${ruAdjCount(frozen, RU_ADJ_COMPLETED, RU_WEEKS)} — пересчёт требует подтверждения.`);
  return { plan: next, changedFrozen, warnings };
}

/** Добавить/убрать недели ТОЛЬКО в подготовительный блок (пик и тапер не трогаются). */
export function addPrepWeeks(plan: BBContestPrepPlan, delta: number): BBContestPrepPlan {
  const pw = Math.max(1, Math.min(52, plan.preparation.weeks + Math.round(delta)));
  return replanBBContestPrep(plan, plan.showDate, pw, plan.taper.weeks);
}

/** Фаза конкретной недели плана (1-index) или null. */
export function prepPhaseForWeek(plan: BBContestPrepPlan, week1: number): PrepPhaseRange | null {
  return plan.phases.find(p => week1 >= p.weekStart && week1 <= p.weekEnd) ?? null;
}

// (PRO-3 Э12: prepPlanCompleted удалён — 0 потребителей; статус «шоу позади» = daysBetween > 7 в месте вызова)

export function serializeBBContestPrepPlan(plan: BBContestPrepPlan): string {
  return JSON.stringify(plan);
}

/** Безопасное чтение: валидация формы + миграция старых схем. */
export function deserializeBBContestPrepPlan(str: string | null | undefined): BBContestPrepPlan | null {
  if (!str) return null;
  let raw: unknown;
  try { raw = JSON.parse(str); } catch { return null; }
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  if (typeof p.id !== 'string' || !Array.isArray(p.phases) || !p.preparation || typeof p.preparation !== 'object') return null;
  if (p.version == null || !Number.isFinite(Number(p.version))) return null;
  if (!p.taper || typeof p.taper !== 'object' || !p.peakWeek || typeof p.peakWeek !== 'object') return null;
  const prep = p.preparation as Record<string, unknown>;
  const tp = p.taper as Record<string, unknown>;
  const pk = p.peakWeek as Record<string, unknown>;
  const sf = p.safety && typeof p.safety === 'object' ? p.safety as Record<string, unknown> : undefined;
  const plan = p as unknown as BBContestPrepPlan;
  const legacyConfig: BBContestPrepConfig = {
    sex: p.sex === 'female' ? 'female' : 'male',
    category: (p.category as BBContestCategory) in CATEGORY_PROFILES ? (p.category as BBContestCategory) : 'mens_physique',
    weightKg: Number(prep.startingWeightKg) || 80,
    experienceLevel: 'intermediate',
    enhanced: false,
    prepCount: 0,
    showDate: String(p.showDate || ''),
    weeksOut: Number.isInteger(Number(tp.weeks)) ? clamp(Number(tp.weeks), 1, 4) : 3,
    trainingProtocol: 'bb',
    carbLoadStrategy: canonicalCarbStrategy(String(pk.carbLoadStrategy || pk.carbMode || 'moderate')),
    waterStrategy: pk.waterMode === 'moderate' ? 'tapered' : 'stable',
    sodiumStrategy: pk.sodiumMode === 'moderate' ? 'tapered' : 'stable',
    contraindications: Array.isArray(sf?.contraindications) ? sf.contraindications.filter((x): x is string => typeof x === 'string') : undefined,
  };
  const config = plan.config && typeof plan.config === 'object' ? plan.config : legacyConfig;
  const v = validateBBContestPrepConfig(config, { allowPastShow: true });
  if (!v.ok) return null;
  const version = Number(p.version);
  if (version >= 3 && !plan.config) return null;
  plan.config = config;
  if (version < 3) {
    plan.version = PREP_PLAN_VERSION;
    plan.algorithmVersion = PREP_ALGORITHM_VERSION;
    (plan as any).migratedFromV1 = true;
  }
  return plan;
}

/**
 * Единая точка чтения сохранённого prep-состояния из профиля:
 * новый план (goals.bbContestPrepPlan) → legacy конфиг (goals.bbPeakConfig) →
 * legacy поля (goals.peakWeek + peakShowDay). Возвращает план или null.
 */
export function planFromStored(
  storedPlan: string | null | undefined,
  storedConfig: string | null | undefined,
  goals?: { peakWeek?: boolean; peakShowDay?: string; bbCategory?: string } | null,
  personal?: { weight?: number; sex?: string } | null,
  opts?: BuildPrepPlanOpts,
): BBContestPrepPlan | null {
  const fromPlan = deserializeBBContestPrepPlan(storedPlan);
  if (fromPlan) return fromPlan;
  const cfg = storedConfig ? deserializeBBPrepConfig(storedConfig) : null;
  if (cfg) return buildBBContestPrepPlan(cfg, opts);
  const legacy = legacyConfigFromProfile(goals, personal);
  if (legacy) return buildBBContestPrepPlan(legacy, opts);
  return null;
}

// ═══════════════════════════════════════════════════════════════════════════
// Питание: дневные цели для ЛЮБОЙ даты подготовки + адаптер в MealPlanInput
// (Этап 5: пик-неделя — абсолютные цели; подготовка — дефицит по targetRate,
//  белок 2.2-2.5 г/кг, жиры ≥ floor, вода/натрий стабильны)
// ═══════════════════════════════════════════════════════════════════════════

/** A6: локальная форма адаптера (meal-plan-generator.engine УДАЛЁН — мёртвый движок;
 *  реальная генерация — IndividualPlan/meal-plan-engine.buildDayPlan). */
export interface MealPlanInput {
  targetKcal: number;
  targetProtein: number;
  targetFat: number;
  targetCarbs: number;
  days: number;
  preferences?: {
    excludePork?: boolean;
    excludeFish?: boolean;
    excludeDairy?: boolean;
    highCarb?: boolean;
  };
}

/** Обратная проекция плана в конфиг (для переиспользования функций пик-недели). */
export function configFromPlan(plan: BBContestPrepPlan, trialOverride?: TestPeakWeekResult | null): BBContestPrepConfig {
  const cfg: BBContestPrepConfig = plan.config ? { ...plan.config } : {
    sex: plan.sex,
    category: plan.category,
    weightKg: plan.preparation.startingWeightKg,
    heightCm: (plan as any).heightCm,
    experienceLevel: 'intermediate',
    enhanced: false,
    prepCount: 0,
    showDate: plan.showDate,
    weeksOut: plan.taper.weeks,
    trainingProtocol: 'bb',
    carbLoadStrategy: 'moderate' as CarbLoadStrategy,
    waterStrategy: 'stable' as WaterStrategy,
    sodiumStrategy: 'stable' as SodiumStrategy,
    contraindications: plan.safety.contraindications,
  };
  cfg.sex = plan.sex;
  cfg.category = plan.category;
  cfg.showDate = plan.showDate;
  cfg.weeksOut = plan.taper.weeks;
  cfg.prepWeeks = plan.preparation.weeks;
  cfg.carbLoadStrategy = plan.peakWeek.carbLoadStrategy
    ?? (plan.peakWeek.carbMode === 'high' ? 'front' : plan.peakWeek.carbMode === 'conservative' ? 'back' : 'moderate');
  if (!plan.config) {
    cfg.waterStrategy = String(plan.peakWeek.waterMode) === 'high' ? 'high' : plan.peakWeek.waterMode === 'moderate' ? 'tapered' : 'stable';
    cfg.sodiumStrategy = plan.peakWeek.sodiumMode === 'moderate' ? 'tapered' : 'stable';
  }
  if (plan.safety.blockedProtocol || (plan.config != null && cfg.confirmedManipulation !== true)) {
    cfg.waterStrategy = 'stable';
    cfg.sodiumStrategy = 'stable';
  }
  let trial = trialOverride;
  if (trial === undefined) trial = plan.testPeakWeekId ? latestTestPeakWeek(plan.id) : null;
  if (trial?.verdict === 'tested_ok') return applyTrialToPeakConfig({ ...cfg, hasTrialPeak: true }, trial);
  cfg.hasTrialPeak = false;
  return cfg;
}

/**
 * Фаза 3.16: применить результат успешного trial (verdict='tested_ok') к финальному
 * конфигу пик-недели. Подставляет проверенную карб-стратегию (spill→back, flat→front,
 * непредсказуемый→undulating, ровный→linear) и помечает протокол испытанным (hasTrialPeak),
 * что снижает деплецию и разрешает подтверждённые значения в buildPeakWeek.
 */
export function applyTrialToPeakConfig(cfg: BBContestPrepConfig, t: TestPeakWeekResult | null | undefined): BBContestPrepConfig {
  if (!t || t.verdict !== 'tested_ok') return cfg;
  const next: BBContestPrepConfig = { ...cfg, hasTrialPeak: true };
  const rec = recommendCarbStrategyFromTrial(t);
  if (rec && canonicalCarbStrategy(next.carbLoadStrategy) !== rec) {
    next.carbLoadStrategy = rec;
  }
  return next;
}

/** Фаза плана по дате (из plan.phases). */
export function prepPhaseForDate(plan: BBContestPrepPlan, dateIso: string): PrepPhaseRange | null {
  if (!isValidIsoDate(dateIso)) return null;
  return plan.phases.find(p => dateIso >= p.dateStart && dateIso <= p.dateEnd) ?? null;
}

/**
 * Э3: детерминированный календарь рефид-дней подготовки — единый источник для
 * живого рациона (nutritionTargetsForPrepDate) и display-таблицы
 * buildPrepNutritionPlan. Правило: последний день каждой 3-й недели подготовки
 * + последний день каждой недели финальной подготовки. Тапер/пик — без рефидов.
 */
export function prepRefeedDates(plan: BBContestPrepPlan): string[] {
  const out: string[] = [];
  try {
    const start = plan.preparation.startDate;
    if (!isValidIsoDate(start)) return out;
    // PRO-2 P7: единый источник — diet-break дни исключаются здесь же.
    const breaks = new Set(prepDietBreaks(plan));
    // PRO-3 Э7: 2-дневный рефид (Campbell 2021 — сохраняет FFM/RMR) — в ФИНАЛЬНОЙ
    // подготовке последние ДВА дня недели (замена, не добавка — не двойной бонус).
    const twoDay = plan.preparation.refeedPattern === '2d';
    for (const p of plan.phases) {
      if (p.key !== 'preparation' && p.key !== 'final_preparation') continue;
      const startIdx = isoDiffDays(start, p.dateStart);
      const endIdx = isoDiffDays(start, p.dateEnd);
      for (let d = Math.max(0, startIdx); d <= endIdx; d++) {
        const dayInWeek = ((d % 7) + 7) % 7;
        const isRefeedDay = p.key === 'final_preparation' && twoDay
          ? (dayInWeek === 5 || dayInWeek === 6)
          : dayInWeek === 6; // рефид — последний день 7-дневки
        if (!isRefeedDay) continue;
        const weekIdx = Math.floor(d / 7) + 1;
        if (p.key === 'final_preparation' || weekIdx % 3 === 0) {
          const iso = isoAddDays(start, d);
          if (!breaks.has(iso)) out.push(iso);
        }
      }
    }
  } catch { /* ignore */ }
  return out;
}

/** Рефид-день ли эта дата (только preparation/final_preparation). */
export function isPrepRefeedDay(dateIso: string, plan: BBContestPrepPlan): boolean {
  if (!isValidIsoDate(dateIso)) return false;
  const phase = prepPhaseForDate(plan, dateIso);
  if (!phase || (phase.key !== 'preparation' && phase.key !== 'final_preparation')) return false;
  // PRO-2 P7: diet-break дни — не рефиды (не двойной бонус).
  if (isPrepDietBreakDay(dateIso, plan)) return false;
  return prepRefeedDates(plan).includes(dateIso);
}

// ═══════════════════════════════════════════════════════════════════════════
// PRO-2 P7: diet-break длинного препа (препы ≥16 нед — 7 дней на поддержании
// каждые 8 нед, блоком в конце 8-й/16-й/24-й недели; выравнивание по 8-недельным
// блокам ≈ типичный тайминг делода. Синк с конкретными deload-неделями BB-плана —
// на UI-стороне (бейдж недели), здесь — детерминированный календарь дат.
// ═══════════════════════════════════════════════════════════════════════════

/** Даты diet-break (7-дневные окна на поддержании, только длинные препы).
 *  PRO-3 Э7: если `plan.preparation.breakDates` заданы (синк с deload-неделями плана) —
 *  приоритет у них; иначе детерминированный календарь каждые 8 нед. */
export function prepDietBreaks(plan: BBContestPrepPlan): string[] {
  const out: string[] = [];
  try {
    const stored = plan.preparation.breakDates;
    if (Array.isArray(stored) && stored.length > 0) return stored.filter(isValidIsoDate);
    const prepWeeks = Math.round(plan.preparation.weeks || 0);
    if (prepWeeks < 16) return out;
    const start = plan.preparation.startDate;
    if (!isValidIsoDate(start)) return out;
    for (let s = 8; s <= prepWeeks; s += 8) {
      for (let d = (s - 1) * 7; d < s * 7; d++) out.push(isoAddDays(start, d));
    }
  } catch { /* ignore */ }
  return out;
}

/**
 * PRO-3 Э7 (ICECAP: брейк синхронизировать с тяжёлыми неделями): сдвигает каждое
 * брейк-окно на DELOAD-неделю плана в пределах ±1 недели (детерминировано; без
 * deload рядом — окно остаётся календарным). Сохраняет результат в
 * `preparation.breakDates` — живые цели/таблица читают его через prepDietBreaks.
 */
export function syncPrepDietBreaksWithPlan(
  plan: BBContestPrepPlan,
  weeks: Array<{ week?: number; deload?: boolean; phase?: string }>,
): BBContestPrepPlan {
  try {
    const prepWeeks = Math.round(plan.preparation.weeks || 0);
    if (prepWeeks < 16) return plan;
    const start = plan.preparation.startDate;
    if (!isValidIsoDate(start)) return plan;
    const deloadWeeks = new Set<number>();
    (weeks || []).forEach((w, i) => {
      const wk = Number(w?.week) > 0 ? Number(w?.week) : i + 1;
      if (w?.deload === true || w?.phase === 'deload') deloadWeeks.add(wk);
    });
    if (deloadWeeks.size === 0) return plan;
    const dates: string[] = [];
    for (let s = 8; s <= prepWeeks; s += 8) {
      let target = s;
      for (const cand of [s, s - 1, s + 1]) {
        if (cand >= 1 && deloadWeeks.has(cand)) { target = cand; break; }
      }
      for (let d = (target - 1) * 7; d < target * 7; d++) dates.push(isoAddDays(start, d));
    }
    if (dates.length === 0) return plan;
    return { ...plan, updatedAt: new Date().toISOString(), preparation: { ...plan.preparation, breakDates: dates } };
  } catch {
    return plan;
  }
}

/** Diet-break день ли эта дата (только preparation/final_preparation). */
export function isPrepDietBreakDay(dateIso: string, plan: BBContestPrepPlan): boolean {
  if (!isValidIsoDate(dateIso)) return false;
  const phase = prepPhaseForDate(plan, dateIso);
  if (!phase || (phase.key !== 'preparation' && phase.key !== 'final_preparation')) return false;
  return prepDietBreaks(plan).includes(dateIso);
}

/**
 * Единая точка расчёта дневных целей питания на ЛЮБУЮ дату contest prep.
 * - пик-неделя (≤ 7 дней до шоу): абсолютные цели buildPeakWeek;
 * - подготовка/тапер: дефицит по plan.preparation (калории ступенчатые,
 *   белок из профиля категории, жиры ≥ безопасный минимум, вода/натрий стабильны);
 * - Э3: рефид-дни (калории до поддержания дня, жиры на полу) + карб-волна
 *   под тяжёлые дни (угли +15%) / отдых (−10%), фибра по формуле 14 г/1000 ккал;
 * - вне окна: база без изменений.
 */
export function nutritionTargetsForPrepDate(
  dateIso: string,
  plan: BBContestPrepPlan,
  base: PeakNutritionBase,
  opts?: { isHeavyTrainDay?: boolean; postShowTrack?: 'recovery' | 'reverse' },
): PeakNutritionTargets {
  // PRO-2 P2: пик-неделя читает персональную дозу из плана (без неё — коридор по умолчанию).
  const peakCfg = configFromPlan(plan);
  const peakDose = plan.peakWeek.carbDoseGPerKg != null
    ? { carbDoseGPerKg: plan.peakWeek.carbDoseGPerKg }
    : undefined;
  const day = peakWeekDayForDate(dateIso, peakCfg, peakDose);
  if (day) {
    // PRO-3 Э6/D16: визуал утреннего чек-ина (visualAdjust) применяется к ЖИВЫМ целям дня
    // (flat → +75 г / spill → −100 г по load-дням), а не только к подписи.
    const va = plan.peakWeek.visualAdjust;
    if (va && va.visual !== 'full') {
      const adjusted = recarbDaysForPlan(plan).find(d => d.day === day.day) ?? day;
      return computePeakWeekNutritionTargets(dateIso, base, peakCfg, peakDose, adjusted);
    }
    return computePeakWeekNutritionTargets(dateIso, base, peakCfg, peakDose);
  }
  const phase = prepPhaseForDate(plan, dateIso);
  const potassiumMg = plan.sex === 'female' ? 3500 : 4000;
  if (!phase) {
    return {
      kcal: base.kcal, proteinG: base.proteinG, fatG: base.fatG, carbsG: base.carbsG,
      fiberMaxG: 60, waterMl: base.waterMl, sodiumMg: base.sodiumMg, potassiumMg,
      phase: null, phaseLabel: '', note: '',
    };
  }
  if (phase.key === 'post_show') {
    // PRO-2 P5 + PRO-3 Э8: трек восстановления — recovery (дефолт) vs reverse (opt-in).
    // Источник: opts > план > recovery. Кривая 12 нед (раньше замирала на 4-й).
    const track = opts?.postShowTrack ?? plan.postShowTrack ?? 'recovery';
    const post = buildPostShowPlan(plan);
    const daysAfter = Math.max(0, isoDiffDays(plan.showDate, dateIso));
    const curve = track === 'reverse' ? postShowReverseDiet(plan) : postShowRecoveryDiet(plan);
    const level = curve[Math.min(curve.length - 1, Math.floor(daysAfter / 7))] ?? curve[0];
    const floor = plan.sex === 'female' ? 1400 : 1200;
    return {
      kcal: Math.max(floor, level.kcal),
      proteinG: level.proteinG,
      fatG: level.fatG,
      carbsG: level.carbsG,
      fiberMaxG: Math.min(70, Math.max(25, Math.round(level.kcal * 0.014))),
      waterMl: Math.round(post.waterLiters * 1000),
      sodiumMg: base.sodiumMg,
      potassiumMg,
      phase: null,
      phaseLabel: PREP_PHASE_LABELS.post_show,
      note: `🔄 Post-show (${track}): ${level.kcal} ккал · Б/У/Ж ${level.proteinG}/${level.carbsG}/${level.fatG} г, вода/натрий стабильны. ${level.note} ${post.weightCheck}`,
    };
  }
  const profile = CATEGORY_PROFILES[plan.category];
  const w = plan.preparation.startingWeightKg;
  const isFemale = plan.sex === 'female';
  const proteinG = Math.round(w * clamp(profile?.proteinGPerKg ?? 2.2, 1.8, 2.8));
  const fatFloor = prepFatFloorGPerKg(plan.sex);
  const fatG = Math.max(isFemale ? 40 : 30, Math.round(w * fatFloor));
  // Ступенчатая коррекция калорий по фазе: финальная подготовка −2-3%, тапер — поддержание + posing TDEE.
  const phaseMult = phase.key === 'final_preparation' ? 0.97 : phase.key === 'taper' ? 1.0 : 1.0;
  // PRO TDEE: позирование 3ккал/мин + шаги 0.04ккал/шаг (20мин позинг ≈60ккал, 8000 шагов ≈320ккал)
  const posingExtra = phase.key === 'taper' ? 60 : phase.key === 'final_preparation' ? 30 : 0;
  // Женский калорийный пол выше (RED-S / энергетическая доступность): минимум 1400 ккал.
  let kcal = Math.max(isFemale ? 1400 : 1200, Math.round(plan.preparation.currentCalories * phaseMult + posingExtra));
  let carbsG = Math.max(50, Math.round((kcal - proteinG * 4 - fatG * 9) / 4));
  // Э3: рефид и карб-волна (только preparation/final_preparation).
  // PRO-2 P7: diet-break имеет приоритет над рефидом (не двойной бонус).
  let waveNote = '';
  const isPrepPhase = phase.key === 'preparation' || phase.key === 'final_preparation';
  if (isPrepPhase && isPrepDietBreakDay(dateIso, plan)) {
    // PRO-3 Э2/D15: чистое поддержание дня (не max с planner-модифицированной базой —
    // иначе рефид/тяжёлый/-компенсация протекали в брейк-день).
    kcal = Math.max(kcal, prepMaintenanceKcal(plan));
    carbsG = Math.max(50, Math.round((kcal - proteinG * 4 - fatG * 9) / 4));
    waveNote = ' 🏖 Diet break: неделя на поддержании дня — гормоны/психика восстанавливаются, дефицит продолжится.';
  } else if (isPrepPhase && isPrepRefeedDay(dateIso, plan)) {
    kcal = Math.max(kcal, prepMaintenanceKcal(plan));
    carbsG = Math.max(50, Math.round((kcal - proteinG * 4 - fatG * 9) / 4));
    waveNote = ' 🔄 Рефид-день: калории до поддержания дня, карбс на гликоген/лептин, жиры на полу.';
  } else if (isPrepPhase && opts?.isHeavyTrainDay === true) {
    const up = Math.round(carbsG * 1.15);
    kcal += (up - carbsG) * 4;
    carbsG = up;
    waveNote = ' 🏋️ Тяжёлый день: угли +15% на гликоген и восстановление.';
  } else if (isPrepPhase && opts?.isHeavyTrainDay === false) {
    const down = Math.max(50, Math.round(carbsG * 0.9));
    kcal = Math.max(isFemale ? 1400 : 1200, kcal - (carbsG - down) * 4);
    carbsG = down;
    waveNote = ' 🌙 Лёгкий день/отдых: угли −10%, дефицит держится карбсами.';
  }
  const basePhaseNote = phase.key === 'taper'
    ? 'Объём снижается, калории стабильны — усталость падает, катаболизм не нужен.'
    : phase.key === 'final_preparation'
      ? 'Финал подготовки: лёгкий дефицит сохраняется, белок и жиры не режутся.'
      : 'Подготовка: дефицит 0.25–0.75%/нед по среднему весу за 7 дней, вода и натрий стабильны.';
  // Женская грамотность: RED-S, железо, кальций, цикл (задержка воды в лютеиновую фазу).
  const femaleNotes = isFemale
    ? [
        'Женщины: минимум 1400 ккал/день — при энергетической доступности <30 ккал/кг FFM риск RED-S/аменореи.',
        'Железо: красное мясо/печень/шпинат 2–3 раза в неделю — дефицит железа типичен для женской сушки.',
        'Кальций 1000–1200 мг/день (молочные/обогащённые) — защита костей при низком % жира.',
        'Цикл: в лютеиновую фазу возможна задержка воды +0.5–1 кг — не паникуйте, анализируйте среднее за 7 дней.',
      ].join(' ')
    : '';
  const phaseNote = `${basePhaseNote}${femaleNotes ? ' ' + femaleNotes : ''}${waveNote}`;
  return {
    kcal,
    proteinG,
    fatG,
    carbsG,
    fiberMaxG: Math.min(70, Math.max(25, Math.round(kcal * 0.014))),
    waterMl: base.waterMl,
    sodiumMg: base.sodiumMg,
    potassiumMg,
    phase: null,
    phaseLabel: phase.label,
    note: `🗓 ${phase.label}: ${kcal} ккал · Б/У/Ж ${proteinG}/${carbsG}/${fatG} г · 💧 ${(base.waterMl / 1000).toFixed(1)} л · Na ${base.sodiumMg} мг (стабильно) · K ${potassiumMg} мг. ${phaseNote}`,
  };
}

/** Адаптер целей дня → MealPlanInput генератора меню (цепочка: план → меню). */
export function prepToMealPlanInput(
  t: PeakNutritionTargets,
  opts?: { days?: number; excludePork?: boolean; excludeFish?: boolean; excludeDairy?: boolean; highCarb?: boolean },
): MealPlanInput {
  return {
    targetKcal: Math.max(800, t.kcal),
    targetProtein: Math.max(40, t.proteinG),
    targetFat: Math.max(20, t.fatG),
    targetCarbs: Math.max(20, t.carbsG),
    days: opts?.days ?? 1,
    preferences: {
      excludePork: opts?.excludePork,
      excludeFish: opts?.excludeFish,
      excludeDairy: opts?.excludeDairy,
      highCarb: opts?.highCarb,
    },
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Test Peak Week (Этап 7): проверка реакции без изменения основного плана
// ═══════════════════════════════════════════════════════════════════════════

export interface TestPeakWeekResult {
  id: string;
  planId: string;
  createdAt: string;
  showDate: string;
  /** Оценки 1-5 (плохо → отлично). */
  responses: {
    carbTolerance: number;    // переносимость углеводов
    digestion: number;        // пищеварение
    fullness: number;         // наполненность
    waterRetention: number;   // задержка воды (5 = вода ушла, 1 = сильно заливает)
    pump: number;             // пампинг
    sleep: number;            // сон
  };
  weightDeltaKg: number;      // изменение веса за тестовую неделю
  notes?: string;
  /** Итоговый вердикт для основной пик-недели. */
  verdict: 'tested_ok' | 'conservative' | 'adjust';
  recommendation: string;
}

export const TEST_PEAK_WEEK_STORAGE_KEY = 'he_bb_test_peak_weeks';

/** Прогноз результата тестовой пик-недели по ответам (детерминированный расчёт). */
export function scoreTestPeakWeek(
  responses: TestPeakWeekResult['responses'],
  weightDeltaKg: number,
): { verdict: TestPeakWeekResult['verdict']; recommendation: string } {
  const avg = (responses.carbTolerance + responses.digestion + responses.fullness + responses.pump) / 4;
  if (responses.waterRetention >= 4 && avg >= 3.5 && Math.abs(weightDeltaKg) <= 1.5) {
    return { verdict: 'tested_ok', recommendation: 'Протокол отработал стабильно: карб-загрузка и модуляция подходят. Используйте ту же схему на основной пик-неделе (strategy: tested).' };
  }
  if (responses.waterRetention <= 2 || avg <= 2 || weightDeltaKg > 2) {
    return { verdict: 'adjust', recommendation: 'Схема не подошла: залив или плохая переносимость. На основной пик-неделе — консервативный режим: стабильные вода/натрий, умеренные карбс, без агрессивных манипуляций.' };
  }
  return { verdict: 'conservative', recommendation: 'Результат смешанный: на основной пик-неделе выбирайте умеренные настройки и тестируйте ещё раз за 3-4 недели до шоу.' };
}

function isTestPeakWeekResult(value: unknown): value is TestPeakWeekResult {
  if (!value || typeof value !== 'object') return false;
  const t = value as Partial<TestPeakWeekResult>;
  if (typeof t.id !== 'string' || typeof t.planId !== 'string' || typeof t.createdAt !== 'string' || typeof t.showDate !== 'string') return false;
  if (typeof t.weightDeltaKg !== 'number' || !Number.isFinite(t.weightDeltaKg)) return false;
  if (t.verdict !== 'tested_ok' && t.verdict !== 'conservative' && t.verdict !== 'adjust') return false;
  if (!t.responses || typeof t.responses !== 'object') return false;
  return (['carbTolerance', 'digestion', 'fullness', 'waterRetention', 'pump', 'sleep'] as const)
    .every((key) => typeof t.responses![key] === 'number' && Number.isFinite(t.responses![key]));
}

function loadTestPeakWeekResults(): TestPeakWeekResult[] {
  try {
    const raw = localStorage.getItem(TEST_PEAK_WEEK_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isTestPeakWeekResult).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 10);
  } catch { return []; }
}

let _testPeakWeekSeq = 0;

/** Сохранить результат тестовой пик-недели (не меняет основной план). */
export function saveTestPeakWeekResult(
  planId: string,
  showDate: string,
  responses: TestPeakWeekResult['responses'],
  weightDeltaKg: number,
  notes?: string,
): TestPeakWeekResult | null {
  const scored = scoreTestPeakWeek(responses, weightDeltaKg);
  const seq = (_testPeakWeekSeq = (_testPeakWeekSeq + 1) % 46656).toString(36);
  const result: TestPeakWeekResult = {
    id: `testpw_${Date.now().toString(36)}_${showDate.replace(/[^0-9]/g, '').slice(-4) || '0000'}_${String(planId).length.toString(36)}_${seq}`,
    planId,
    createdAt: new Date().toISOString(),
    showDate,
    responses,
    weightDeltaKg,
    notes,
    verdict: scored.verdict,
    recommendation: scored.recommendation,
  };
  try {
    const list = loadTestPeakWeekResults();
    localStorage.setItem(TEST_PEAK_WEEK_STORAGE_KEY, JSON.stringify([result, ...list].slice(0, 10)));
    return result;
  } catch { return null; }
}

/** Последний тест для плана (для strategy: 'tested'). */
export function latestTestPeakWeek(planId: string): TestPeakWeekResult | null {
  return loadTestPeakWeekResults().find(t => t.planId === planId) ?? null;
}

/** Стратегия пик-недели с учётом тестового прогона текущего плана. */
export function resolvePeakStrategy(plan: BBContestPrepPlan, trialOverride?: TestPeakWeekResult | null): PrepPeakStrategy {
  const trial = trialOverride === undefined ? (plan.testPeakWeekId ? latestTestPeakWeek(plan.id) : null) : trialOverride;
  if (trial?.verdict === 'tested_ok') return 'tested';
  if (trial?.verdict === 'adjust') return 'conservative';
  if (trial?.verdict === 'conservative') return 'moderate';
  if (plan.safety.blockedProtocol || plan.safety.requiresReview) return 'conservative';
  return plan.peakWeek.strategy === 'tested' ? 'conservative' : plan.peakWeek.strategy;
}

/** PRO: Рекомендация стратегии загрузки из trial peak (spill vs flat). */
export function recommendCarbStrategyFromTrial(t: TestPeakWeekResult | null): CarbLoadStrategy {
  if (!t) return 'moderate';
  const wr = t.responses.waterRetention; // 1=заливает, 5=сухо
  const ft = t.responses.fullness;       // 1=плоско, 5=переполнено
  const ct = t.responses.carbTolerance;
  if (wr <= 2 || t.weightDeltaKg > 2 || ft >= 4) return 'back';      // spill-склонный → поздняя лёгкая загрузка
  if (wr >= 4 && ft <= 2) return 'front';                             // flat-склонный → ранняя
  if (ct <= 2 || wr === 3) return 'undulating';                       // непредсказуемый → волна
  if (Math.abs(t.weightDeltaKg) <= 1 && wr >= 3) return 'linear';
  return 'moderate';
}

// ═══════════════════════════════════════════════════════════════════════════
// PRO-2 P2: персональная доза загрузки из trial (Homer 2024: 3–12 г/кг,
// титрация по trial + визуал; категорийный коридор — жёсткий кап).
// ═══════════════════════════════════════════════════════════════════════════

/**
 * PRO-2 P2: доза карб-загрузки (г/кг total за 36–48ч) по итогам trial.
 * spill-склонный (wr≤2 / Δ>2 / переполнен) → низ коридора категории;
 * flat-склонный (wr≥4 + плоско) → верх; середина — в остальных случаях.
 * Без trial → середина коридора (совпадает с дефолтом buildPeakWeek).
 */
export function trialCarbDoseGPerKg(
  t: TestPeakWeekResult | null | undefined,
  category: BBContestCategory,
  _sex: 'male' | 'female',
): number {
  void _sex;
  const profile = CATEGORY_PROFILES[category] ?? CATEGORY_PROFILES.mens_physique;
  const [lo, hi] = profile.carbTotalBudgetGPerKg;
  const mid = Math.round(((lo + hi) / 2) * 10) / 10;
  if (!t) return mid;
  const wr = t.responses.waterRetention;
  const ft = t.responses.fullness;
  if (wr <= 2 || t.weightDeltaKg > 2 || ft >= 4) return lo;
  if (wr >= 4 && ft <= 2) return hi;
  return mid;
}

/** PRO: Проверка монотонности тапера (каждая неделя ≤ предыдущей). */
export function isMonotonicTaper(weeks: Array<{ contestPhase?: string; sessions: Array<{ exercises: Array<{ sets: number }> }> }>): boolean {
  const taperWeeks = weeks.filter(w => w.contestPhase === 'taper');
  for (let i = 1; i < taperWeeks.length; i++) {
    const prev = taperWeeks[i - 1].sessions.reduce((a,s)=>a+s.exercises.reduce((b,e)=>b+e.sets,0),0);
    const cur = taperWeeks[i].sessions.reduce((a,s)=>a+s.exercises.reduce((b,e)=>b+e.sets,0),0);
    if (cur > prev) return false;
  }
  return true;
}

/** PRO: Live-adjust карточка утром D-1 (flat/spill чек-лист). */
export interface LiveAdjustAdvice {
  status: 'flat' | 'spill' | 'on_track';
  carbDelta: number;
  waterDelta: number;
  sodiumDelta: number;
  note: string;
}
export function liveAdjustForPeakDay(flatScore: number, spillScore: number, waterRetention: number): LiveAdjustAdvice {
  // flatScore 1-5 (1=плоско), spillScore 1-5 (5=залито), waterRetention 1-5 (для UI 5=вода ушла, legacy ≤2=залито)
  if (flatScore <= 2 || (waterRetention >= 4 && flatScore <= 3)) {
    return { status: 'flat', carbDelta: 75, waterDelta: 0.3, sodiumDelta: 400, note: 'Плоско: +75г карб +0.3л вода +400мг Na, +1 круг пампа верх, фото через 3ч.' };
  }
  if (spillScore >= 4 || (waterRetention <= 2 && flatScore >= 3)) {
    return { status: 'spill', carbDelta: -100, waterDelta: -0.4, sodiumDelta: 0, note: 'Залито: -100г карб, -0.4л вода, +20 мин ходьба, без соли, фото через 4ч.' };
  }
  return { status: 'on_track', carbDelta: 0, waterDelta: 0, sodiumDelta: 0, note: 'На треке: держите план, глотки воды, позирование.' };
}

// ═══════════════════════════════════════════════════════════════════════════
// PRO-2 P2-доводка: live-пересчёт ОСТАВШИХСЯ load-дней по визуалу (D-3…D-1).
// Разовая дельта liveAdjustForPeakDay (±) распределяется по переданным load-дням
// (только load-фазы трогаем, остальные дни — байт-в-байт, вход не мутирует).
// ккал всегда = формула Б/У/Ж (инвариант), карбс ≥ 0. Пустой вход → пустой выход.
// ═══════════════════════════════════════════════════════════════════════════

/** Визуал атлета утром чек-ина: плоско / норма / залито. */
export type PeakVisual = 'flat' | 'full' | 'spill';

export function recarbLoadFromVisual(
  days: PeakWeekDayPlan[],
  visual: PeakVisual,
  opts?: { flatDeltaG?: number; spillDeltaG?: number },
): PeakWeekDayPlan[] {
  if (!Array.isArray(days) || days.length === 0) return [];
  const total = visual === 'flat'
    ? (opts?.flatDeltaG ?? 75)
    : visual === 'spill'
      ? (opts?.spillDeltaG ?? -100)
      : 0;
  if (total === 0) return days.map(d => ({ ...d }));
  const loads = days.filter(d => d.phase.startsWith('load'));
  if (loads.length === 0) return days.map(d => ({ ...d }));
  // Делим нацело: остаток — на последний load-день (детерминировано).
  const per = Math.trunc(total / loads.length);
  const rem = total - per * loads.length;
  let li = 0;
  return days.map(d => {
    if (!d.phase.startsWith('load')) return { ...d };
    const delta = per + (li === loads.length - 1 ? rem : 0);
    li += 1;
    const carbsG = Math.max(0, d.carbsG + delta);
    return {
      ...d,
      carbsG,
      kcal: Math.round(d.proteinG * 4 + carbsG * 4 + d.fatG * 9),
      mealNotes: [...d.mealNotes, `🔄 Live-пересчёт (${visual}): ${delta >= 0 ? '+' : ''}${delta}г карбс к этому дню.`],
    };
  });
}

/**
 * PRO-3 Э6/D16: 7 дней пик-недели с применённым визуалом (plan.peakWeek.visualAdjust).
 * Единый источник для ЖИВЫХ целей рациона: flat → +75 г / spill → −100 г на оставшиеся
 * load-дни (не на прошедшие — функция детерминирована и не знает «сегодня»;
 * UI применяет к текущей дате, дневник/рацион читают день по дате).
 * Без visualAdjust или при 'full' — базовая неделя (байт-в-байт).
 */
export function recarbDaysForPlan(plan: BBContestPrepPlan): PeakWeekDayPlan[] {
  const cfg = configFromPlan(plan);
  const dose = plan.peakWeek.carbDoseGPerKg != null ? { carbDoseGPerKg: plan.peakWeek.carbDoseGPerKg } : undefined;
  const days = buildPeakWeek(cfg, { ...dose, allowPastShow: true });
  const visual = plan.peakWeek.visualAdjust?.visual;
  if (!visual || visual === 'full') return days;
  const allLoads = days.filter(d => d.phase.startsWith('load'));
  const at = plan.peakWeek.visualAdjust?.at;
  const futureLoads = at ? allLoads.filter(d => d.date >= at) : allLoads;
  const loads = futureLoads.length > 0 ? futureLoads : allLoads;
  const adjusted = recarbLoadFromVisual(loads, visual);
  const byDay = new Map(adjusted.map(d => [d.day, d]));
  return days.map(d => byDay.get(d.day) ?? d);
}

// ═══════════════════════════════════════════════════════════════════════════
// Адаптация подготовки по весу (Этап 3.2-3.3): ступенчатые корректировки,
// ОДНА переменная за раз, анализ среднего веса за 7+ дней (не 2-3 дня),
// taper/пик — без агрессивных изменений.
// ═══════════════════════════════════════════════════════════════════════════

export type PrepWeightStatus =
  | 'no_data'       // недостаточно замеров для анализа
  | 'on_track'      // темп в целевом диапазоне
  | 'too_fast'      // теряет быстрее цели (или недобор/болезнь)
  | 'too_slow'      // плато/медленнее цели
  | 'taper';        // taper/пик — корректировки не агрессивны

export interface PrepWeightAdvice {
  lastWeight: number | null;
  lastDate: string | null;
  measurements: number;              // замеров за последние 14 дней
  avg7d: number | null;              // средний вес за последние 7 дней
  avgPrev7d: number | null;          // средний вес за 7 дней до этого
  delta7d: number | null;            // кг (avg7 − avgPrev)
  delta14d: number | null;           // кг (avg7 − avg за [today-20..today-14])
  weeklyRatePct: number | null;      // фактическая скорость %/нед
  targetRatePctPerWeek: number;
  currentCalories: number;
  phase: PrepPhaseKey | null;        // фаза на referenceDate
  status: PrepWeightStatus;
  /** Прогресс к целевому весу (0-100+; null без цели/старта). */
  progressToTargetPct: number | null;
  recommendation: string;
  /** Ступень коррекции калорий (0 если не рекомендовано). */
  adjustCalories: number;
  /** Ступень коррекции кардио, мин/нед (0 если не рекомендовано). ВЗАИМНО ИСКЛЮЧАЕТ калории. */
  adjustCardioMin: number;
}

const PREP_WEIGHT_MIN_MEASUREMENTS = 2; // минимум замеров в окне для среднего

function meanWeights(entries: Array<{ date: string; weight: number }>, fromIso: string, toIso: string): number | null {
  const vals = entries
    .filter(e => e && e.date >= fromIso && e.date <= toIso && Number.isFinite(e.weight) && e.weight > 30)
    .map(e => e.weight);
  if (vals.length < PREP_WEIGHT_MIN_MEASUREMENTS) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

/**
 * Ступенчатая адаптация подготовки по фактической динамике веса.
 * Вход: лог веса (любой порядок — сортируется внутри), единый prep-план.
 * Анализ только СРЕДНИХ за 7-дневные окна (не реагирует на 2-3-дневные
 * колебания воды/натрия/стресса). Рекомендует менять ОДНУ переменную за раз.
 */
export function prepWeightAdvice(
  log: Array<{ date: string; weight: number }>,
  plan: BBContestPrepPlan,
  opts?: { referenceDate?: string; targetWeightKg?: number },
): PrepWeightAdvice {
  const ref = opts?.referenceDate && isValidIsoDate(opts.referenceDate) ? opts.referenceDate : isoToday();
  const sorted = [...(Array.isArray(log) ? log : [])]
    .filter(e => e && isValidIsoDate(e.date) && Number.isFinite(e.weight) && e.weight > 30)
    .sort((a, b) => a.date.localeCompare(b.date));

  const targetRate = clamp(plan.preparation.targetRatePctPerWeek, 0.25, 0.75);
  const last = sorted.length > 0 ? sorted[sorted.length - 1] : null;

  const avg7d = meanWeights(sorted, isoAddDays(ref, -6), ref);
  const avgPrev7d = meanWeights(sorted, isoAddDays(ref, -13), isoAddDays(ref, -7));
  const avgPrev14d = meanWeights(sorted, isoAddDays(ref, -20), isoAddDays(ref, -14));
  const delta7d = avg7d != null && avgPrev7d != null ? Math.round((avg7d - avgPrev7d) * 100) / 100 : null;
  const delta14d = avg7d != null && avgPrev14d != null ? Math.round((avg7d - avgPrev14d) * 100) / 100 : null;
  const weightRef = avg7d ?? last?.weight ?? plan.preparation.startingWeightKg;
  // weeklyRatePct — в ПРОЦЕНТАХ массы тела в неделю (например −0.5 = −0.5%/нед).
  const weeklyRatePct = delta7d != null && weightRef > 0
    ? Math.round((delta7d / weightRef) * 100 * 100) / 100
    : null;

  const measurements = sorted.filter(e => e.date >= isoAddDays(ref, -13)).length;
  const phase = prepPhaseForDate(plan, ref);

  const base: PrepWeightAdvice = {
    lastWeight: last?.weight ?? null,
    lastDate: last?.date ?? null,
    measurements,
    avg7d, avgPrev7d, delta7d, delta14d,
    weeklyRatePct,
    targetRatePctPerWeek: targetRate,
    currentCalories: plan.preparation.currentCalories,
    phase: phase?.key ?? null,
    status: 'no_data' as PrepWeightStatus,
    progressToTargetPct: null,
    recommendation: '',
    adjustCalories: 0,
    adjustCardioMin: 0,
  };

  // Прогресс к целевому весу.
  const targetW = opts?.targetWeightKg != null && opts.targetWeightKg > 30 ? opts.targetWeightKg : null;
  if (targetW != null && avg7d != null) {
    const start = plan.preparation.startingWeightKg;
    if (Math.abs(start - targetW) > 0.5) {
      base.progressToTargetPct = Math.round(clamp(((start - avg7d) / (start - targetW)) * 100, 0, 150));
    }
  }

  // ── Taper / пик: не корректируем агрессивно.
  if (phase?.key === 'taper' || phase?.key === 'peak_week' || phase?.key === 'show_day') {
    base.status = 'taper';
    base.recommendation = 'Taper/пик-неделя: калории и кардио НЕ меняем — усталость снижается, темп уже не критичен. При полном застое допустима только мягкая ступень (−100 ккал) при полном соблюдении плана и шагов.';
    base.adjustCalories = 0;
    base.adjustCardioMin = 0;
    return base;
  }

  // ── Недостаточно данных.
  if (delta7d == null || measurements < 2 || avg7d == null) {
    base.status = 'no_data';
    base.recommendation = `Записывайте вес 3-4 раза в неделю (утро, натощак). Анализ — по среднему за 7 дней: сейчас замеров за 14 дней: ${measurements}.`;
    return base;
  }

  // Целевые границы: 0.25–0.75 %/нед (по умолчанию) — допускаем ±30%.
  const slowBound = -(targetRate * 0.55);
  const fastBound = -(targetRate * 1.3);
  const lossPerWeek = weeklyRatePct ?? 0; // отрицательно = потеря

  const steps = [
    '1) Проверьте соблюдение плана (калории, шаги, кардио).',
    '2) Проверьте средние шаги и пищеварение (натрий/запоры/соль).',
    '3) Меняйте ОДНУ переменную за раз и оценивайте эффект минимум 5-7 дней.',
  ].join(' ');

  if (lossPerWeek < fastBound) {
    // Слишком быстро.
    base.status = 'too_fast';
    const femaleFastCycleNote = plan.sex === 'female'
      ? ' Учтите фазу цикла: сброс воды после менструации может ускорять отвес — проверьте среднее за 14 дней.'
      : '';
    base.recommendation = `Темп ${(Math.abs(lossPerWeek)).toFixed(2)}%/нед — быстрее цели (${targetRate}%/нед).${femaleFastCycleNote} Стресс/сон? ${steps} Шаг: +150 ккал ИЛИ −20 мин кардио/нед (одна переменная).`;
    base.adjustCalories = 150;
    base.adjustCardioMin = -20;
    return base;
  }
  if (lossPerWeek > slowBound) {
    // Слишком медленно / плато / прибавка.
    base.status = 'too_slow';
    const femaleCycleNote = plan.sex === 'female'
      ? ' Учтите фазу цикла: задержка воды в лютеиновую фазу может маскировать реальную потерю — проверьте среднее за 14 дней, не усиливайте дефицит.'
      : '';
    const directionNote = lossPerWeek > 0
      ? `Прибавка +${lossPerWeek.toFixed(2)}%/нед вместо снижения (−${targetRate}%/нед)`
      : `Темп ${(Math.abs(lossPerWeek)).toFixed(2)}%/нед — медленнее цели (${targetRate}%/нед)`;
    base.recommendation = `${directionNote}${delta14d != null && Math.abs(delta14d) < 0.3 ? ', плато 2+ недели' : ''}.${femaleCycleNote} ${steps} Шаг: калории −150…−200 ИЛИ кардио +15…20 мин/нед (одна переменная).`;
    base.adjustCalories = -175;
    base.adjustCardioMin = 20;
    return base;
  }
  base.status = 'on_track';
  base.recommendation = `Темп ${(Math.abs(lossPerWeek)).toFixed(2)}%/нед — в целевом диапазоне (0.25–0.75%/нед). Коррекции не нужны: продолжайте по плану.`;
  return base;
}

// ═══════════════════════════════════════════════════════════════════════════
// Post-show: контроль восстановления после соревнования
// (фаза post_show в календаре — здесь конкретный план питания/тренировок)
// ═══════════════════════════════════════════════════════════════════════════

export interface PostShowPlan {
  durationDays: number;       // 7–14
  kcal: number;               // поддерживающий уровень (после дефицита подготовки)
  proteinG: number;
  waterLiters: number;        // стабильно
  notes: string[];            // питание/добавки
  training: string[];         // тренировки
  weightCheck: string;
}

/**
 * Э7: обратная диета post-show — понедельная кривая возврата калорий.
 * Нед 1 = поддержание (buildPostShowPlan), далее +100 ккал/нед (≈ +25 г углей),
 * кап — поддержание +300. Белок 2 г/кг, жиры на полу, вода/натрий стабильны.
 */
export interface ReverseDietWeek {
  week: 1 | 2 | 3 | 4;
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  note: string;
}

/** Определить актуальный вес сцены (приоритет: явный stageWeightKg / лог веса → startingWeightKg). */
export function resolveStageWeightKg(
  plan: BBContestPrepPlan,
  opts?: { stageWeightKg?: number; weightLog?: Array<{ weightKg?: number; weight?: number }> },
): number {
  if (opts?.stageWeightKg != null && Number.isFinite(opts.stageWeightKg) && opts.stageWeightKg > 30) {
    return opts.stageWeightKg;
  }
  const log = opts?.weightLog;
  if (Array.isArray(log) && log.length > 0) {
    const last = log[log.length - 1];
    const lw = Number(last?.weightKg ?? last?.weight);
    if (Number.isFinite(lw) && lw > 30) return lw;
  }
  const planStage = Number((plan as any)?.preparation?.stageWeightKg);
  if (Number.isFinite(planStage) && planStage > 30) return planStage;
  return plan.preparation.startingWeightKg;
}

export function postShowReverseDiet(
  plan: BBContestPrepPlan,
  opts?: { referenceCalories?: number; stageWeightKg?: number; weightLog?: Array<{ weightKg?: number; weight?: number }> },
): ReverseDietWeek[] {
  const w = resolveStageWeightKg(plan, opts);
  const post = buildPostShowPlan(plan, opts);
  const fatG = Math.max(30, Math.round(w * prepFatFloorGPerKg(plan.sex)));
  const proteinG = post.proteinG;
  const cap = Math.round(w * 33);
  return ([1, 2, 3, 4] as const).map(week => {
    const kcal = Math.min(cap, post.kcal + (week - 1) * 100);
    const carbsG = Math.max(50, Math.round((kcal - proteinG * 4 - fatG * 9) / 4));
    return {
      week, kcal, proteinG, fatG, carbsG,
      note: week === 1
        ? 'Обратная диета: нед 1/4 — поддержание, белок 2 г/кг, вес +1–2 кг (гликоген/вода) — норма.'
        : `Обратная диета: нед ${week}/4 — +${(week - 1) * 100} ккал к поддержанию (угли +${(week - 1) * 25} г/нед).`,
    };
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// PRO-2 P5: recovery diet post-show (дефолт; Helms 2025, Buechel 2025, Chappell
// 2021). Нед 1 = СРАЗУ maintenance нового веса (≈ финал препа +300–500 ккал:
// гликоген/вода возвращаются), далее +75/нед к offseason-цели, кап —
// maintenance +300. Цель regain 5–10% stage weight. Reverse остаётся opt-in
// (postShowReverseDiet) — медленнее восстанавливает RMR/гормоны/цикл.
// ═══════════════════════════════════════════════════════════════════════════

export interface RecoveryDietWeek {
  /** 1..12 — окно восстановления (Buechel 2026: 1–6 мес; кривая ведёт до plateau). */
  week: number;
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  note: string;
}

/**
 * PRO-3 Э8 (Buechel 2026 Delphi, Silva 2025, AUT 2026): recovery — неделя 1 «острый»
 * подъём (maintenance+300), далее +75/нед до капа +800 (плавный набор к offseason,
 * regain 10–15% веса сцены за 1–6 мес). Женский калорийный пол 1400 (RED-S).
 * Раньше кривая замирала на 4-й неделе и цель была 5–10% — устарело.
 */
export function postShowRecoveryDiet(
  plan: BBContestPrepPlan,
  opts?: { referenceCalories?: number; stageWeightKg?: number; weightLog?: Array<{ weightKg?: number; weight?: number }> },
): RecoveryDietWeek[] {
  const w = resolveStageWeightKg(plan, opts);
  const post = buildPostShowPlan(plan, opts);
  const fatG = Math.max(plan.sex === 'female' ? 40 : 30, Math.round(w * prepFatFloorGPerKg(plan.sex)));
  const proteinG = post.proteinG;
  const cap = post.kcal + 800;
  const floor = plan.sex === 'female' ? 1400 : 1200;
  return Array.from({ length: 12 }, (_, i) => {
    const week = i + 1;
    const kcal = Math.max(floor, Math.min(cap, post.kcal + 300 + (week - 1) * 75));
    const carbsG = Math.max(50, Math.round((kcal - proteinG * 4 - fatG * 9) / 4));
    return {
      week, kcal, proteinG, fatG, carbsG,
      note: week === 1
        ? 'Recovery: нед 1/12 — острый подъём до maintenance+300 (гликоген/вода вернутся, вес +1–3 кг — норма, голод спадёт). Цель regain 10–15% веса сцены за 1–6 мес (Buechel 2026).'
        : `Recovery: нед ${week}/12 — плавный набор к offseason (кап +800 ккал); восстановление — активная фаза 1–6 мес с мультисистемным контролем (сон/голод/цикл/сила).`,
    };
  });
}

/** Активная post-show кривая по треку плана (recovery — дефолт). */
export function activePostShowCurve(plan: BBContestPrepPlan): Array<ReverseDietWeek | RecoveryDietWeek> {
  return plan.postShowTrack === 'reverse' ? postShowReverseDiet(plan) : postShowRecoveryDiet(plan);
}

/**
 * План восстановления после шоу: питание на поддерживающем уровне,
 * стабильные вода/натрий, лёгкий возврат к тренировкам, контроль веса.
 * НЕ возвращает резких протоколов — пост-шоу не место для манипуляций.
 */
export function buildPostShowPlan(
  plan: BBContestPrepPlan,
  opts?: { referenceCalories?: number; stageWeightKg?: number; weightLog?: Array<{ weightKg?: number; weight?: number }> },
): PostShowPlan {
  const w = resolveStageWeightKg(plan, opts);
  // Поддержание ≈ калории дефицита + 300–400 (дефицит ~0.5%/нед ≈ 400 ккал у 80 кг).
  const maintenance = Math.max(
    (opts?.referenceCalories && opts.referenceCalories > 1200 ? opts.referenceCalories : plan.preparation.currentCalories) + 300,
    Math.round(w * 26),
  );
  const proteinG = Math.round(w * 2.0);
  return {
    // PRO-3 Э8: окно восстановления 12 нед (Buechel 2026: 1–6 мес; regain 10–15%).
    durationDays: 84,
    kcal: maintenance,
    proteinG,
    waterLiters: 3,
    notes: [
      `Калории на поддерживающем уровне (~${maintenance} ккал/день): неделя 1 — острый подъём к maintenance+300, далее плавный набор (кривая ниже), не уходите в профицит одним скачком.`,
      'Белок 2.0 г/кг сохраняется первые 1–2 недели — восстановление мышц после пик-недели.',
      'Вода и натрий стабильны: никаких резких манипуляций после шоу.',
      'Креатин и привычные добавки можно возвращать без ограничений.',
      'Цель восстановления: regain 10–15% веса сцены за 1–6 мес, маркеры — сон ≥7 ч, голод ≤3, возврат цикла/либидо, сила ≥95% (Buechel 2026; AUT 2026: восстановление — активная фаза с мультисистемным контролем).',
      'Не начинайте новый преп раньше, чем восстановление завершено (1–6 мес; некоторые атлеты — раз в 1–2 года).',
    ],
    training: [
      'Неделя 1: лёгкие full-body сессии 2–3×/нед (50–60% веса), ходьба/лёгкое кардио — удовольствие, не результат.',
      'Неделя 2: постепенный возврат к обычной схеме (объём +10–15%/нед), без отказных серий в первые дни.',
      'Позирование можно прекратить или оставить 10–15 мин/день по желанию.',
    ],
    weightCheck: `Контроль веса: допустимо +1–2 кг в первую неделю (гликоген/вода — норма). Если рост >2 кг за неделю — скорректируйте калории на −150 и оцените через 5–7 дней.`,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Печать сводки contest prep (HTML, XSS-безопасно)
// ═══════════════════════════════════════════════════════════════════════════

function escHtml(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Полная HTML-сводка contest prep для печати (фазы/тапер/пик-неделя/шоу-день/post-show). */
/** RED-S/железо-сигналы для женской подготовки (только предупреждения, без авто-изменений). */
export function prepNutritionSignals(plan: BBContestPrepPlan): string[] {
  if (plan.sex !== 'female') return [];
  const signals: string[] = [];
  const rate = plan.preparation.targetRatePctPerWeek;
  if (rate > 0.5) {
    signals.push(`RED-S: темп ${rate}%/нед выше безопасного 0.5% — риск низкой энергетической доступности; рекомендуемый темп 0.4–0.5%/нед (IOC REDs).`);
  }
  signals.push('Железо: дефицит типичен на женской сушке — красное мясо/печень/шпинат, контроль ферритина.');
  signals.push('Кальций: 1000–1200 мг/день — защита костей при низком % жира.');
  signals.push('Цикл: лютеиновая фаза — задержка воды +0.5–1 кг; анализ по среднему за 7 дней, не паниковать.');
  return signals;
}

export function buildContestPrepPrintHtml(plan: BBContestPrepPlan, extra?: { compliance?: PrepTrainingCompliance; postShowLog?: PostShowWeekEntry[]; monitor?: string[]; emergency?: string[] }): string {
  const profile = CATEGORY_PROFILES[plan.category];
  const post = buildPostShowPlan(plan);
  const cfg = configFromPlan(plan);
  const peakWeek = buildPeakWeek(cfg, {
    ...(plan.peakWeek.carbDoseGPerKg != null ? { carbDoseGPerKg: plan.peakWeek.carbDoseGPerKg } : {}),
    allowPastShow: true,
  });
  const strategy = resolvePeakStrategy(plan);
  const timeline = buildShowTimeline(cfg);
  const rows = (arr: string[]): string => arr.map(n => `<li>${escHtml(n)}</li>`).join('');

  return `<!DOCTYPE html>
<html lang="ru"><head><meta charset="utf-8">
<title>🏁 Contest Prep — ${escHtml(plan.showDate)}</title>
<style>
  body{font-family:system-ui,sans-serif;margin:24px;color:#111;font-size:12px;line-height:1.5}
  h1{font-size:18px;margin:0 0 4px}h2{font-size:13px;margin:16px 0 6px;border-bottom:1px solid #ddd;padding-bottom:3px}
  table{border-collapse:collapse;width:100%;margin:6px 0}
  th,td{border:1px solid #ccc;padding:4px 8px;text-align:left;font-size:11px}
  th{background:#f4f4f5}.muted{color:#666;font-size:11px}.warn{color:#b91c1c;font-size:11px}
  ul{margin:4px 0 8px;padding-left:18px}li{margin:2px 0}
</style></head><body>
<h1>🏁 Contest Prep — бодибилдинг</h1>
<div class="muted">Шоу: ${escHtml(plan.showDate)} · ${escHtml(profile?.label ?? plan.category)} · ${plan.sex === 'female' ? 'жен' : 'муж'} · ${plan.preparation.startingWeightKg} кг · темп ${plan.preparation.targetRatePctPerWeek}%/нед</div>
<div class="muted">Подготовка ${plan.preparation.weeks} нед (финал ${plan.preparation.finalWeeks}) · taper ${plan.taper.weeks} нед · пик-неделя 7 дн · ${plan.preparation.currentCalories} ккал · ${plan.preparation.stepsPerDay} шагов · кардио ${plan.preparation.cardioMinutesPerWeek} мин/нед</div>
<div class="muted">Стратегия пика: ${escHtml(strategy)}${plan.peakWeek.carbDoseGPerKg != null ? ` · trial-доза ${plan.peakWeek.carbDoseGPerKg} г/кг` : ''}</div>

<h2>🗺 Фазы</h2>
<table><tr><th>Фаза</th><th>Недели</th><th>Даты</th><th>Задача</th></tr>
${plan.phases.map(p => `<tr><td><b>${escHtml(p.label)}</b></td><td>${p.key === 'show_day' ? 'день шоу' : p.key === 'post_show' ? 'после шоу' : `${p.weekStart}–${p.weekEnd}`}</td><td>${p.dateStart} — ${p.dateEnd}</td><td>${escHtml(p.note)}</td></tr>`).join('')}
</table>

<h2>📉 Кривая taper (объём ↓, интенсивность сохраняется, RIR 2–4)</h2>
<table><tr><th>Неделя</th><th>Объём</th><th>Интенсивность (вес)</th><th>RIR</th></tr>
${plan.taper.volumeProfile.map((v, i) => `<tr><td>${plan.taper.weeks - i}</td><td>${Math.round(v * 100)}%</td><td>${Math.round(plan.taper.intensityProfile[i] * 100)}%</td><td>${plan.taper.rirProfile[i]?.[0]}–${plan.taper.rirProfile[i]?.[1]}</td></tr>`).join('')}
</table>

<h2>💧 Carb Budget & SGLT1 (PRO)</h2>
<div class="muted">Бюджет загрузки: ${(() => { const loads=peakWeek.filter(d=>d.phase.startsWith('load')); const total=loads.reduce((a,d)=>a+d.carbsG,0); const perKg=(total/plan.preparation.startingWeightKg).toFixed(1); const dist=loads.map(d=>d.carbsG).join('/'); return `total ${total}г (${perKg}г/кг) — распределение ${dist}г`; })()} · SGLT1: натрий держать stable до D-1, иначе карбы не всосутся. Гликоген тащит 2.7-3г воды/г. FODMAP low: рис/хлебцы/картофель/мёд/джем — без бобовых/лука/капусты.</div>

<h2>🍚 Пик-неделя (по дням)</h2>
<table><tr><th>День</th><th>Фаза</th><th>Ккал</th><th>Б/У/Ж</th><th>💧 Вода</th><th>Na мг</th><th>🏋️ Тренировка</th><th>🎭 Позы</th></tr>
${peakWeek.map(d => `<tr><td>${d.day === 7 ? '🎬 Show' : `Д${d.day}`}</td><td>${escHtml(d.phaseLabel)}</td><td>${d.kcal}</td><td>${d.proteinG}/${d.carbsG}/${d.fatG}</td><td>${d.waterLiters} л</td><td>${d.sodiumMg}</td><td>${escHtml(d.training.type)}</td><td>${d.posingMinutes}'</td></tr>`).join('')}
</table>

<h2>🎬 Таймлайн Show Day</h2>
<table><tr><th>Время</th><th>Действие</th><th>Детали</th></tr>
${timeline.map(t => `<tr><td>${t.time}</td><td><b>${escHtml(t.action)}</b></td><td>${escHtml(t.detail)}</td></tr>`).join('')}
</table>

<h2>🔄 Post-show (${ruCount(post.durationDays, RU_DAYS)})</h2>
<ul>${rows(post.notes)}</ul>
<div class="muted">🏋️ ${escHtml(post.training.join(' '))}</div>
<div class="muted">⚖️ ${escHtml(post.weightCheck)}</div>
${(() => {
  const log = (extra?.postShowLog ?? []).filter(e => e && Number.isInteger(e.week));
  if (log.length === 0) return '';
  const last = [...log].sort((a, b) => a.week - b.week)[log.length - 1];
  const m = postShowRecoveryMarkers(last, resolveStageWeightKg(plan));
  return `<h2>🔄 Восстановление post-show (лог ${m.recoveredCount}/5)</h2>` +
    `<table><tr><th>Нед</th><th>Дата</th><th>Вес</th><th>Сон</th><th>Голод</th><th>Цикл</th><th>Сила %</th></tr>` +
    [...log].sort((a, b) => a.week - b.week).map(e =>
      `<tr><td>${e.week}</td><td>${escHtml(e.dateIso)}</td><td>${e.weightKg ?? '—'}</td>` +
      `<td>${e.sleepH ?? '—'}</td><td>${e.hunger1_5 ?? '—'}</td><td>${escHtml(e.cycle ?? '—')}</td>` +
      `<td>${e.strengthReturnPct ?? '—'}</td></tr>`).join('') +
    `</table><div class="muted">Маркеры: вес +10% ${m.weightRegained ? '✓' : '—'} · сон ${m.sleepOk ? '✓' : '—'} · голод ${m.hungerOk ? '✓' : '—'} · цикл ${m.cycleOk ? '✓' : '—'} · сила ${m.strengthOk ? '✓' : '—'}</div>` +
    `<ul>${rows(postShowComedownNotes())}</ul>`;
})()}

<h2>⚖️ Адаптация по весу</h2>
<div class="muted">Анализ средних за 7 дней; целевой темп ${plan.preparation.targetRatePctPerWeek}%/нед. Одна переменная за раз: калории ±150–175 ИЛИ кардио ±20 мин/нед. В taper/пик корректировки запрещены.</div>

${extra?.compliance ? `<h2>📈 Выполнение тренировок (план vs факт)</h2>
<table><tr><th>Нед</th><th>Фаза</th><th>План</th><th>Факт</th><th>%</th><th>Статус</th></tr>
${extra.compliance.weeks.map(c => `<tr><td>${c.week}</td><td>${escHtml(c.phase ? PREP_PHASE_LABELS[c.phase] : '—')}</td><td>${c.plannedSets}</td><td>${c.actualSets}</td><td>${Math.round(c.pct * 100)}%</td><td>${c.status}</td></tr>`).join('')}
</table>
<div class="muted">Итого: ${Math.round(extra.compliance.overallPct * 100)}% от плана · завершено недель ${extra.compliance.completedWeeks}/${extra.compliance.elapsedWeeks}. ${escHtml(extra.compliance.recommendation)}</div>` : ''}

${plan.sex === 'female' ? `<h2>♀ Питание и RED-S (женская подготовка)</h2><ul>${rows(prepNutritionSignals(plan))}</ul>` : ''}
${plan.safety.warnings.length > 0 ? `<h2>⚠️ Предупреждения</h2><ul>${rows(plan.safety.warnings)}</ul>` : ''}
${plan.safety.requiresReview ? `<div class="warn">🩺 Требуется профессиональное сопровождение: ${escHtml(plan.safety.contraindications.join(', '))}. Агрессивные режимы отключены.</div>` : ''}
${(plan.adjustments?.length ?? 0) > 0 ? `<h2>📝 История корректировок</h2><table><tr><th>Дата</th><th>Причина</th><th>Ккал</th><th>Кардио</th><th>Источник</th></tr>${(plan.adjustments ?? []).map(a => `<tr><td>${escHtml(a.date)}</td><td>${escHtml(a.reason)}</td><td>${a.caloriesDelta > 0 ? '+' : ''}${a.caloriesDelta}</td><td>${a.cardioDelta > 0 ? '+' : ''}${a.cardioDelta}</td><td>${escHtml(a.source)}</td></tr>`).join('')}</table>` : ''}
${extra?.monitor && extra.monitor.length > 0 ? `<h2>📓 Монитор пик-недели (PRO-4)</h2><ul>${rows(extra.monitor)}</ul>` : ''}
${extra?.emergency && extra.emergency.length > 0 ? `<h2>🚑 Экстренная карточка шоу-дня (PRO-4)</h2><ul>${rows(extra.emergency)}</ul><div class="warn">При спутанности/судорогах/боли в груди — немедленно медицинская помощь; это не «плохая форма».</div>` : ''}
<div class="muted" style="margin-top:16px">Расчёт не заменяет работу с врачом и тренером. Диуретики и фармакология не назначаются.</div>
</body></html>`;
}

// ═══════════════════════════════════════════════════════════════════════════
// История корректировок (P2): каждая ступень калорий/кардио фиксируется
// с датой, причиной и источником — видно «почему» (раздел 8 плана).
// ═══════════════════════════════════════════════════════════════════════════

export interface PrepAdjustment {
  date: string;            // ISO yyyy-mm-dd
  reason: string;
  caloriesDelta: number;   // ккал (0 если не менялись)
  cardioDelta: number;     // мин/нед (0 если не менялись)
  weightStatus: string;    // статус адаптации (on_track/too_fast/too_slow/...)
  source: 'user' | 'auto';
}

/** Добавить запись в историю корректировок плана (не мутирует входной объект). */
export function recordPrepAdjustment(
  plan: BBContestPrepPlan,
  adjustment: Omit<PrepAdjustment, 'date'> & { date?: string },
): BBContestPrepPlan {
  const entry: PrepAdjustment = {
    date: adjustment.date ?? isoToday(),
    reason: adjustment.reason,
    caloriesDelta: adjustment.caloriesDelta,
    cardioDelta: adjustment.cardioDelta,
    weightStatus: adjustment.weightStatus,
    source: adjustment.source,
  };
  return {
    ...plan,
    updatedAt: new Date().toISOString(),
    adjustments: [...(plan.adjustments ?? []), entry].slice(-20),
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Экспорт для тренера: ICS-календарь фаз и JSON-снапшот (P3)
// ═══════════════════════════════════════════════════════════════════════════

function icsEscape(s: string): string {
  return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

/** Фазы contest prep → .ics (события на каждый день фазы; show day — отдельно; RFC 5545 UID/DTSTAMP/folding). */
export function buildPrepIcs(plan: BBContestPrepPlan): string {
  const now = new Date();
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const dtStamp = `${now.getUTCFullYear()}${pad2(now.getUTCMonth() + 1)}${pad2(now.getUTCDate())}T${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}${pad2(now.getUTCSeconds())}Z`;
  const uidBase = String(plan.id || plan.showDate || 'prep').replace(/[^A-Za-z0-9_-]/g, '_');
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BodyBuildHealth//ContestPrep//RU',
    'CALSCALE:GREGORIAN',
  ];
  for (const p of plan.phases) {
    if (p.key === 'show_day') continue; // отдельным событием ниже
    const start = p.dateStart.replace(/-/g, '');
    const end = isoAddDays(p.dateEnd, 1).replace(/-/g, '');
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:prep-${uidBase}-${p.key}-${start}@bodybuildhealth`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART;VALUE=DATE:${start}`);
    lines.push(`DTEND;VALUE=DATE:${end}`);
    lines.push(icsProperty('SUMMARY', `🏁 ${p.label} (contest prep)`));
    lines.push(icsProperty('DESCRIPTION', p.note || ''));
    lines.push('END:VEVENT');
  }
  // Show day — одно событие.
  lines.push('BEGIN:VEVENT');
  lines.push(`UID:prep-${uidBase}-show-${plan.showDate.replace(/-/g, '')}@bodybuildhealth`);
  lines.push(`DTSTAMP:${dtStamp}`);
  lines.push(`DTSTART;VALUE=DATE:${plan.showDate.replace(/-/g, '')}`);
  lines.push(`DTEND;VALUE=DATE:${isoAddDays(plan.showDate, 1).replace(/-/g, '')}`);
  lines.push(icsProperty('SUMMARY', '🎬 Show day'));
  lines.push(icsProperty('DESCRIPTION', `${CONTEST_CATEGORY_LABELS[plan.category] ?? plan.category} — выход на сцену`));
  lines.push('END:VEVENT');
  // Э5: чек-лист шоу (tan/чек-ины/сумка) — отдельными событиями, старые события целы.
  for (const item of buildShowChecklist(plan.showDate)) {
    const safeId = String(item.id || item.date).replace(/[^A-Za-z0-9_-]/g, '_');
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:prep-${uidBase}-chk-${safeId}@bodybuildhealth`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART;VALUE=DATE:${item.date.replace(/-/g, '')}`);
    lines.push(`DTEND;VALUE=DATE:${isoAddDays(item.date, 1).replace(/-/g, '')}`);
    lines.push(icsProperty('SUMMARY', `📋 ${item.label}`));
    lines.push(icsProperty('DESCRIPTION', item.detail ?? ''));
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

/** JSON-снапшот плана для тренера (компактный, без лишних полей). */
export function buildPrepCoachJson(plan: BBContestPrepPlan, opts?: { postShowLog?: PostShowWeekEntry[] }): string {
  return JSON.stringify({
    id: plan.id,
    showDate: plan.showDate,
    category: plan.category,
    sex: plan.sex,
    status: plan.status,
    preparation: plan.preparation,
    taper: plan.taper,
    peakWeek: { ...plan.peakWeek, resolvedStrategy: resolvePeakStrategy(plan) },
    config: plan.config ?? configFromPlan(plan),
    trial: plan.testPeakWeekId ? latestTestPeakWeek(plan.id) : null,
    phases: plan.phases.map(p => ({ key: p.key, label: p.label, weekStart: p.weekStart, weekEnd: p.weekEnd, dateStart: p.dateStart, dateEnd: p.dateEnd })),
    adjustments: plan.adjustments ?? [],
    safety: plan.safety,
    // PRO-2 P6: лог восстановления едет тренеру вместе со снапшотом.
    postShowLog: opts?.postShowLog ?? [],
    updatedAt: plan.updatedAt,
  }, null, 2);
}

// ═══════════════════════════════════════════════════════════════════════════
// Э8: недельный отчёт тренеру (чек-ины + сила-тренд + протокол) — HTML и CSV
// ═══════════════════════════════════════════════════════════════════════════

export interface PrepWeeklyReportCheckin {
  week: number;
  date?: string;
  weightAvg?: number;
  waistCm?: number;
  sleepAvg?: number;
  /** PRO-3 Э10: средние шаги/день за неделю. */
  stepsAvg?: number;
  sessionsDone?: number;
  psyche?: number;
  advice?: string;
  note?: string;
}

export interface PrepWeeklyReportInput {
  checkins: PrepWeeklyReportCheckin[];
  strengthDowns: Array<{ exercise: string; before: number; after: number; deltaPct: number }>;
}

/** HTML-отчёт тренеру: недели (фаза/даты/чек-ины) + сила-тренд + протокол + safety + история. */
export function buildPrepWeeklyReportHtml(plan: BBContestPrepPlan, extra?: PrepWeeklyReportInput): string {
  const checkins = extra?.checkins ?? [];
  const byWeek = new Map<number, PrepWeeklyReportCheckin>();
  for (const c of checkins) {
    if (Number.isFinite(c.week)) byWeek.set(c.week, c);
  }
  const total = Math.max(1, Math.min(52, Math.round(plan.preparation.weeks + plan.taper.weeks + 1)));
  const strategy = resolvePeakStrategy(plan);
  const rows: string[] = [];
  for (let w = 1; w <= total; w++) {
    const dateStart = isoAddDays(plan.preparation.startDate, (w - 1) * 7);
    const dateEnd = isoAddDays(plan.preparation.startDate, w * 7 - 1);
    const ph = prepPhaseForDate(plan, dateStart);
    const c = byWeek.get(w);
    rows.push(
      `<tr><td>${w}</td><td>${escHtml(dateStart)} – ${escHtml(dateEnd)}</td>` +
      `<td>${escHtml(ph?.label ?? '')}</td>` +
      `<td>${c?.weightAvg ?? '—'}</td><td>${c?.waistCm ?? '—'}</td>` +
      `<td>${c?.sleepAvg ?? '—'}</td><td>${c?.stepsAvg ?? '—'}</td><td>${c?.sessionsDone ?? '—'}</td>` +
      `<td>${c?.psyche ?? '—'}</td><td>${escHtml(c?.advice ?? '—')}</td></tr>`,
    );
  }
  const downs = (extra?.strengthDowns ?? []).map(
    s => `<li>${escHtml(s.exercise)}: e1RM ${s.before} → ${s.after} кг (${s.deltaPct}%)</li>`,
  ).join('');
  const adjustments = (plan.adjustments ?? []).map(a => {
    const d = Number(a.caloriesDelta) || 0;
    return `<li>${escHtml(a.date)}: ${escHtml(a.reason)} (${d > 0 ? '+' : ''}${d} ккал)</li>`;
  }).join('');
  const safety = plan.safety.warnings.map(w => `<li>${escHtml(w)}</li>`).join('');
  return `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>Отчёт prep ${escHtml(plan.showDate)}</title></head><body>` +
    `<h1>🏁 Contest prep — отчёт тренеру (шоу ${escHtml(plan.showDate)}, ${escHtml(CONTEST_CATEGORY_LABELS[plan.category] ?? plan.category)})</h1>` +
    `<p>Подготовка ${plan.preparation.weeks} нед · тапер ${plan.taper.weeks} нед · темп ${plan.preparation.targetRatePctPerWeek}%/нед · ${plan.preparation.currentCalories} ккал</p>` +
    `<h2>📊 Недели и чек-ины</h2>` +
    `<table border="1" cellpadding="4" cellspacing="0"><thead><tr><th>Нед</th><th>Даты</th><th>Фаза</th><th>Вес ср</th><th>Талия</th><th>Сон</th><th>Шаги</th><th>Сесс</th><th>Пси</th><th>Статус</th></tr></thead><tbody>${rows.join('')}<tr><td>Show</td><td>${escHtml(plan.showDate)}</td><td>Show day</td><td colspan="7">Выход на сцену</td></tr></tbody></table>` +
    (downs ? `<h2>📉 Сила-тренд (падение на дефиците)</h2><ul>${downs}</ul>` : '') +
    `<h2>🎭 Протокол пика</h2><p>Стратегия: ${escHtml(strategy)} · вода ${escHtml(plan.peakWeek.waterMode)} · натрий ${escHtml(plan.peakWeek.sodiumMode)}</p>` +
    (safety ? `<h2>⚠ Safety</h2><ul>${safety}</ul>` : '') +
    (adjustments ? `<h2>📝 История корректировок</h2><ul>${adjustments}</ul>` : '') +
    `</body></html>`;
}

function escCsvCell(v: unknown): string {
  const s = String(v ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** CSV чек-инов недель (неделя/дата/вес/талия/сон/шаги/сессии/психика/статус/заметка). */
export function buildPrepCheckinsCsv(checkins: PrepWeeklyReportCheckin[]): string {
  const hasNotes = checkins.some(c => c.note != null && c.note !== '');
  const head = hasNotes
    ? ['week', 'date', 'weightAvg', 'waistCm', 'sleepAvg', 'stepsAvg', 'sessionsDone', 'psyche', 'advice', 'note']
    : ['week', 'date', 'weightAvg', 'waistCm', 'sleepAvg', 'stepsAvg', 'sessionsDone', 'psyche', 'advice'];
  const lines = [head.join(',')];
  for (const c of [...checkins].sort((a, b) => a.week - b.week)) {
    const cells: unknown[] = [c.week, c.date ?? '', c.weightAvg ?? '', c.waistCm ?? '', c.sleepAvg ?? '', c.stepsAvg ?? '', c.sessionsDone ?? '', c.psyche ?? '', c.advice ?? ''];
    if (hasNotes) cells.push(c.note ?? '');
    lines.push(cells.map(escCsvCell).join(','));
  }
  return lines.join('\n');
}

// ═══════════════════════════════════════════════════════════════════════════
// План vs Факт тренировок (P3-4): выполнение недель prep по дневнику
// ═══════════════════════════════════════════════════════════════════════════

export interface PrepTrainingWeekCompliance {
  week: number;
  phase: PrepPhaseKey | null;
  dateStart: string;
  dateEnd: string;
  plannedSets: number;
  actualSets: number;
  pct: number; // 0..1+ (факт/план)
  status: 'upcoming' | 'done' | 'partial' | 'missed';
}

export interface PrepTrainingCompliance {
  weeks: PrepTrainingWeekCompliance[];
  /** Факт/план по ПРОШЕДШИМ неделям (0..1+). */
  overallPct: number;
  completedWeeks: number;
  elapsedWeeks: number;
  recommendation: string;
}

/**
 * Выполнение тренировочных недель contest prep по дневнику:
 * факт-сеты (sessions[].totalSets в диапазоне дат недели) против плановых
 * сетов недели. Недели в будущем — 'upcoming', не учитываются в overall.
 */
export function prepTrainingCompliance(
  plan: BBContestPrepPlan,
  bbWeeks: Array<{ week: number; contestPhase?: string; plannedSets: number }>,
  sessions: Array<{ date: string; totalSets?: number }>,
): PrepTrainingCompliance {
  const today = isoToday();
  const phaseByWeek = new Map<number, PrepPhaseKey>();
  const datesByWeek = new Map<number, { start: string; end: string }>();
  for (const p of plan.phases) {
    if (p.key === 'show_day' || p.key === 'post_show') continue;
    // Каждая неделя фазы — свой 7-дневный диапазон (иначе все недели фазы
    // получают одни даты и факт-сеты считаются по всей фазе разом).
    for (let w = p.weekStart; w <= p.weekEnd; w++) {
      const offset = (w - p.weekStart) * 7;
      phaseByWeek.set(w, p.key);
      datesByWeek.set(w, { start: isoAddDays(p.dateStart, offset), end: isoAddDays(p.dateStart, offset + 6) });
    }
  }
  const weekDates = (week: number): { start: string; end: string } => {
    const d = datesByWeek.get(week);
    return d ?? { start: '', end: '' };
  };

  const weeks: PrepTrainingWeekCompliance[] = bbWeeks
    .filter(w => w.week >= 1)
    .map(w => {
      const { start, end } = weekDates(w.week);
      const actualSets = sessions
        .filter(s => s && start && end && s.date >= start && s.date <= end)
        .reduce((a, s) => a + (Number(s.totalSets) || 0), 0);
      const plannedSets = w.plannedSets || 0;
      const pct = plannedSets > 0 ? actualSets / plannedSets : (actualSets > 0 ? 1 : 0);
      let status: PrepTrainingWeekCompliance['status'];
      if (!start || start > today) status = 'upcoming';
      else if (plannedSets === 0) status = actualSets > 0 ? 'done' : 'missed';
      else if (pct >= 0.9) status = 'done';
      else if (pct >= 0.5) status = 'partial';
      else status = 'missed';
      return {
        week: w.week,
        phase: phaseByWeek.get(w.week) ?? null,
        dateStart: start,
        dateEnd: end,
        plannedSets,
        actualSets,
        pct: Math.round(pct * 100) / 100,
        status,
      };
    })
    .sort((a, b) => a.week - b.week);

  const elapsed = weeks.filter(w => w.status !== 'upcoming');
  const elapsedPlanned = elapsed.reduce((a, w) => a + w.plannedSets, 0);
  const elapsedActual = elapsed.reduce((a, w) => a + w.actualSets, 0);
  const overallPct = elapsedPlanned > 0 ? Math.round((elapsedActual / elapsedPlanned) * 100) / 100 : 0;
  const completedWeeks = elapsed.filter(w => w.status === 'done').length;

  let recommendation: string;
  if (elapsed.length === 0) {
    recommendation = 'Подготовка ещё не началась — записывайте тренировки в дневник, чтобы видеть выполнение по неделям.';
  } else if (overallPct >= 1) {
    recommendation = `Выполнение ${Math.round(overallPct * 100)}% от плана: подготовка идёт по графику. Следите за RIR (2–3) и весом по средним 7 дней.`;
  } else if (overallPct >= 0.7) {
    recommendation = `Выполнение ${Math.round(overallPct * 100)}%: несколько недель недобраны. Не повышайте калории/объём — верните дисциплину, RIR 2–3.`;
  } else {
    recommendation = `Выполнение ${Math.round(overallPct * 100)}%: пропущены тренировки (${elapsed.length - completedWeeks} из ${elapsed.length} недель). При дефиците пропуски ускоряют потерю мышц — вернитесь к плану, объём не добавляйте.`;
  }

  return { weeks, overallPct, completedWeeks, elapsedWeeks: elapsed.length, recommendation };
}

