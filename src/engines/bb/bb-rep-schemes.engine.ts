/**
 * bb-rep-schemes.engine.ts — библиотека схем повторений (канон для ББ-АВТО).
 *
 * Объединяет научные диапазоны + практические методики бодибилдинга в одну таблицу.
 * Ранее repRange брался только из PHASE_CONFIGS (periodization) и был одинаков для
 * всех PED-профилей. Теперь схема выбирается через schemeFor(goal, focus, phase, pedProfile, level).
 *
 * Источники:
 *  - Schoenfeld 2017 meta: 6-30 повт эквивалентны при RIR 0-3, если сеты до отказа ≈
 *  - Helms 2022 EBP, Israetel RP MEV/MAV/MRV
 *  - GVT (Poliquin 10×10), FST-7 (Hany Rambod), Gironda 8×8, Myo-reps (Borge Fagerli)
 *  - DC Training (DoggCrapp) rest-pause 11-15 RP + extreme stretch
 *  - Fortitude Training (Scott Stevenson) Muscle Rounds, BFR (Loenneke 2012) 30-15-15-15
 *  - Cluster (Haff), Lengthened partials (Wolf 2023), Meadows Mountain Dog (pre-exhaust)
 *
 * Волна 5.5 (BB-AUTO-EXHAUSTIVE-PRO): философия схем — ТАЙМ-ЭФФЕКТИВНОСТЬ и
 * управляемость утомления, не превосходство. Sødal 2023 (PMID 37523092): drop-set ≈
 * традиционные подходы (between-group SMD 0.155, p=0.392 — разницы нет);
 * Havers 2026 / Tsartsapakis 2026: rest-pause — небольшой плюс;
 * Enes 2025: темп/схема минимально влияют при равном усилии до отказа. Схема
 * выбирается по времени, комфорту суставов и профилю атлета, а не как «лучшая».
 */
import type { BBPhase } from '../periodization';
import type { BBTrainingFocus } from './bb-goal-types';

export type RepSchemeId =
  | 'strength_5x5'
  | 'hypertrophy_8_12'
  | 'pump_15_20'
  | 'myo_reps'
  | 'dc_rp'
  | 'fst7'
  | 'gvt'
  | 'gironda_8x8'
  | 'bfr'
  | 'lengthened_partial'
  | 'cluster'
  | 'fortitude_mr';

export interface RepScheme {
  id: RepSchemeId;
  name: string;
  nameRu: string;
  repRange: [number, number];
  rir: number;
  restSec: number;
  tempo: string;
  techniques: string[];
  description: string;
  evidence: string;
  /** PED-подсказка: для каких профилей схема особенно эффективна. */
  pedHint?: Array<'AAS' | 'GH' | 'insulin' | 'MGF' | 'IGF1'>;
  /** Уровень доступа. */
  minLevel?: 'beginner' | 'intermediate' | 'advanced' | 'enhanced';
  /**
   * Фаз-гейт (аудит 2026-10): схема применяется ТОЛЬКО к неделям этих фаз.
   * dc_rp — методика интенсификации (DoggCrapp blast), cluster — пика;
   * применение к accumulation-неделям было багом: план с intensification в
   * хвосте выбирал dc_rp по «репрезентативной» фазе плана и накладывал его
   * на ВСЕ недели (accumulation W1–W3 получали DC-разметку).
   */
  phaseGate?: BBPhase[];
}

export const REP_SCHEMES: Record<RepSchemeId, RepScheme> = {
  strength_5x5: {
    id: 'strength_5x5',
    name: 'Strength 5×5',
    nameRu: 'Сила 5×5',
    repRange: [3, 6],
    rir: 1,
    restSec: 180,
    tempo: '2-1-1-0',
    techniques: ['rest_pause_cluster'],
    description: 'Тяжёлые 3-6 повт, RIR 1, отдых 180с. База для силы.',
    evidence: 'Schoenfeld 2017 strength 1-6 reps',
  },
  hypertrophy_8_12: {
    id: 'hypertrophy_8_12',
    name: 'Hypertrophy 8-12',
    nameRu: 'Гипертрофия 8-12',
    repRange: [8, 12],
    rir: 2,
    restSec: 90,
    tempo: '3-1-1-0',
    techniques: [],
    description: 'Классика 8-12, RIR 2, 90с. Оптимум для натуралов.',
    evidence: 'Schoenfeld 2017 8-12 optimal',
  },
  pump_15_20: {
    id: 'pump_15_20',
    name: 'Pump 15-20',
    nameRu: 'Памп 15-20',
    repRange: [15, 20],
    rir: 2,
    restSec: 75,
    tempo: '3-0-1-1',
    techniques: ['dropset'],
    description: 'Памп 15-20, RIR 1-2, 75с (Robinson 2024: RIR≤2, Singer 2024: >60с отдых сохраняет объём нагрузки).',
    evidence: 'Robinson 2024 / Singer 2024',
    pedHint: ['GH', 'insulin'],
  },
  myo_reps: {
    id: 'myo_reps',
    name: 'Myo-reps 15+4×4',
    nameRu: 'Myo-reps',
    repRange: [12, 20],
    rir: 1,
    restSec: 15,
    tempo: '2-1-1-0',
    techniques: ['myo_reps'],
    description:
      'Активация 12-20 + мини-сеты 4×4 с 15с паузой. Тайм-эффективность: меньше полных подходов, стимул сопоставим (Sødal 2023).',
    evidence: 'Borge Fagerli Myo-reps',
    pedHint: ['MGF', 'IGF1', 'GH'],
  },
  dc_rp: {
    id: 'dc_rp',
    name: 'DC Rest-Pause 11-15',
    nameRu: 'DC Rest-Pause',
    repRange: [11, 15],
    rir: 0,
    restSec: 20,
    tempo: '3-1-1-0',
    techniques: ['rest_pause', 'extreme_stretch'],
    description: 'DC: 1 сет 11-15 RP (7+4+3 с 15с паузами) + extreme stretch 60-90с.',
    evidence: 'DoggCrapp DC Training',
    minLevel: 'advanced',
    pedHint: ['AAS'],
    phaseGate: ['intensification'],
  },
  fst7: {
    id: 'fst7',
    name: 'FST-7 7×12',
    nameRu: 'FST-7',
    repRange: [8, 12],
    rir: 2,
    restSec: 40,
    tempo: '2-1-1-0',
    techniques: ['fst7'],
    description: 'FST-7: 7×12, 40с, памп-изоляция (Hany Rambod).',
    evidence: 'FST-7 Hany Rambod',
  },
  gvt: {
    id: 'gvt',
    name: 'GVT 10×10',
    nameRu: 'GVT 10×10',
    repRange: [10, 10],
    rir: 2,
    restSec: 75,
    tempo: '3-1-1-0',
    techniques: ['gvt'],
    description:
      'GVT: 10×10, 75с, 60% 1RM. Высокообъёмный блок — плотность по времени; превосходства над классикой нет (Schoenfeld 2017: 6-30 повт эквивалентны при равном усилии).',
    evidence: 'Poliquin GVT',
  },
  gironda_8x8: {
    id: 'gironda_8x8',
    name: 'Gironda 8×8',
    nameRu: 'Gironda 8×8',
    repRange: [8, 8],
    rir: 2,
    restSec: 45,
    tempo: '2-1-1-0',
    techniques: ['gironda'],
    description: 'Gironda 8×8, 45с. Плотность.',
    evidence: 'Vince Gironda',
  },
  bfr: {
    id: 'bfr',
    name: 'BFR 30-15-15-15',
    nameRu: 'BFR окклюзия',
    repRange: [15, 30],
    rir: 2,
    restSec: 30,
    tempo: '2-1-1-0',
    techniques: ['bfr'],
    description: 'BFR 20-30% 1RM, 30/15/15/15, 30с. Гипертрофия без нагрузки на суставы.',
    evidence: 'Loenneke 2012 BFR',
    pedHint: ['GH', 'insulin'],
  },
  lengthened_partial: {
    id: 'lengthened_partial',
    name: 'Lengthened Partials 8-12',
    nameRu: 'Lengthened partials',
    repRange: [8, 12],
    rir: 2,
    restSec: 90,
    tempo: '3-2-1-0',
    techniques: ['lengthened_partials'],
    description: 'Частичные в растянутой позиции 8-12. Растяжение-медиатор.',
    evidence: 'Wolf 2023 long-length partials',
    pedHint: ['GH', 'MGF'],
  },
  cluster: {
    id: 'cluster',
    name: 'Cluster 4×2 87%',
    nameRu: 'Кластер 4×2',
    repRange: [2, 4],
    rir: 1,
    restSec: 15,
    tempo: '2-0-1-0',
    techniques: ['rest_pause_cluster'],
    description: 'Кластер 4×2 на 87% 1RM, 15с. Сила+объём.',
    evidence: 'Haff cluster training',
    minLevel: 'advanced',
    pedHint: ['AAS'],
    phaseGate: ['peaking'],
  },
  fortitude_mr: {
    id: 'fortitude_mr',
    name: 'Fortitude Muscle Round',
    nameRu: 'Fortitude MR',
    repRange: [6, 6],
    rir: 1,
    restSec: 10,
    tempo: '2-1-1-0',
    techniques: ['myo_reps', 'rest_pause'],
    description: 'Fortitude MR: 4×6 с 10с паузами (Stevenson). Плотность+техника.',
    evidence: 'Scott Stevenson Fortitude',
    minLevel: 'advanced',
  },
};

export interface SchemeForInput {
  goal?: string;
  focus?: BBTrainingFocus;
  phase?: BBPhase;
  pedProfile?: {
    hasAAS?: boolean;
    hasGH?: boolean;
    hasInsulin?: boolean;
    hasMGF?: boolean;
    hasIGF1?: boolean;
    ghPlusInsulin?: boolean;
    pedPhase?: 'proliferation' | 'differentiation' | 'both';
  };
  level?: string;
  character?: 'тяж' | 'памп' | 'лёг';
  /**
   * Явный DC-гейт вызывающего. `undefined` сохраняет legacy-поведение для
   * чистых тестов/рекомендаций; builder всегда передаёт boolean, чтобы режим
   * DC включался только при dcMode + AAS ≥ 750.
   */
  dcAllowed?: boolean;
  /** Явный BFR-гейт вызывающего (`builder` передаёт `!!input.bfrMode`, без флага — BFR не навязывается принудительно). */
  bfrAllowed?: boolean;
}

/**
 * Выбор схемы повторений по контексту.
 * Приоритет: пед-подсказка > характер дня > фаза > фокус > дефолт.
 */
export function schemeFor(input: SchemeForInput): RepSchemeId {
  const { focus, phase, pedProfile, character, level } = input;
  const isAdv = level === 'advanced' || level === 'enhanced';

  // P0/P1-8: GH+insulin pump window — приоритетно для памп-дней (в intensification — BFR только при явном bfrAllowed !== false)
  if (pedProfile?.ghPlusInsulin && phase === 'intensification' && character === 'памп' && input.bfrAllowed !== false)
    return 'bfr';
  if (pedProfile?.ghPlusInsulin && character === 'памп') return 'pump_15_20';

  // MGF/IGF1 — фазировка (bb-ped-phasing.engine): MGF = пролиферация
  // сателлитов (myo-reps/lengthened + повреждение/стретч, Goldspink 2003),
  // IGF1 = дифференцировка (памп 12-20 + углеводное окно). MGF-only
  // поведение байт-в-байт прежнее; IGF1-only памп → pump_15_20.
  const mgfOnly = !!pedProfile?.hasMGF && !pedProfile?.hasIGF1;
  const igfOnly = !!pedProfile?.hasIGF1 && !pedProfile?.hasMGF;
  const pedPhase = pedProfile?.pedPhase;
  const proliferating = mgfOnly || (pedProfile?.hasMGF && pedProfile?.hasIGF1 && pedPhase !== 'differentiation');
  const differentiating = igfOnly || (pedProfile?.hasMGF && pedProfile?.hasIGF1 && pedPhase === 'differentiation');
  if (proliferating && character === 'памп') return 'myo_reps';
  if (differentiating && character === 'памп') return 'pump_15_20';
  if (proliferating && phase === 'accumulation') return 'lengthened_partial';

  // AAS heavy — DC / cluster для тяж. DC — только при явном разрешении
  // вызывающего (builder: dcMode + AAS ≥ 750). Иначе любая доза AAS
  // автоматически превращала intensification в 1-сетовый rest-pause.
  if (pedProfile?.hasAAS && isAdv && character === 'тяж' && phase === 'intensification' && input.dcAllowed !== false)
    return 'dc_rp';
  if (pedProfile?.hasAAS && character === 'тяж' && phase === 'peaking') return 'cluster';

  // GH solo — BFR (только если разрешён явно) или lengthened_partial для суставов
  if (pedProfile?.hasGH && !pedProfile?.hasInsulin && character === 'памп') {
    return input.bfrAllowed !== false ? 'bfr' : 'lengthened_partial';
  }

  // Характер дня
  if (character === 'тяж') {
    if (focus === 'strength') return 'strength_5x5';
    if (phase === 'peaking') return 'cluster';
    return 'hypertrophy_8_12';
  }
  if (character === 'памп') {
    if (phase === 'deload') return 'pump_15_20';
    return 'hypertrophy_8_12';
  }
  if (character === 'лёг') return 'pump_15_20';

  // Фаза
  if (phase === 'accumulation') return 'hypertrophy_8_12';
  if (phase === 'intensification') return isAdv ? 'fortitude_mr' : 'hypertrophy_8_12';
  if (phase === 'peaking') return 'strength_5x5';
  if (phase === 'deload') return 'pump_15_20';

  // Фокус
  if (focus === 'strength') return 'strength_5x5';
  if (focus === 'endurance') return 'pump_15_20';
  return 'hypertrophy_8_12';
}

export function schemeToLoading(scheme: RepScheme): { reps: number; rir: number; restSec: number; tempo: string } {
  const reps = Math.round((scheme.repRange[0] + scheme.repRange[1]) / 2);
  return { reps, rir: scheme.rir, restSec: scheme.restSec, tempo: scheme.tempo };
}

/** Короткое описание схемы для UI/rationale. */
export function schemeLabel(id: RepSchemeId): string {
  const s = REP_SCHEMES[id];
  return s ? `${s.nameRu} (${s.repRange[0]}-${s.repRange[1]} · RIR${s.rir} · ${s.restSec}с)` : id;
}

/** Целевой тип упражнения для применения схемы: тяж-primary (сила) или памп-accessory (памп/GVT). */
export type SchemeTarget = 'heavy_primary' | 'pump_accessory';

/** Волна-3.3: порядок уровней для гейта minLevel (ниже — недоступно).
 *  Уровень неизвестен (легаси-вызовы без level) — не блокируем: гейт
 *  применяется только когда уровень явно передан. */
const LEVEL_ORDER: Record<string, number> = { beginner: 0, intermediate: 1, advanced: 2, enhanced: 3 };
export function levelMeetsMin(level: string | undefined, minLevel: string | undefined): boolean {
  if (!minLevel) return true;
  if (level == null || level === '') return true;
  return (LEVEL_ORDER[String(level).toLowerCase()] ?? 1) >= (LEVEL_ORDER[minLevel] ?? 0);
}

/**
 * Волна-3.5: ЕДИНЫЙ BFR-протокол (Loenneke 2012): 4 сета 30-15-15-15 на 25%
 * workMax, отдых 30с, темп 2-1-1-0. Используется и `applySchemeToPlan`
 * (scheme='bfr'), и builder-блоком `input.bfrMode` — одно представление
 * вместо прежних «всем сетам reps=23».
 */
export function applyBfrPattern(ex: any, workMaxValue: number): void {
  if ((ex as any).__bfrApplied || String(ex.comment || '').includes('BFR 30-15-15-15')) return;
  const existingWeight = Number(ex.workSets?.[0]?.weight || 0);
  const bfrW =
    existingWeight > 0
      ? Math.max(5, Math.round(existingWeight * 0.35 * 10) / 10)
      : Math.max(5, Math.round(workMaxValue * 0.25 * 10) / 10);
  const reps = [30, 15, 15, 15];
  ex.sets = 4;
  ex.repsRange = [15, 30];
  ex.rir = 2;
  ex.restSeconds = 30;
  ex.tempoSpec = '2-1-1-0';
  (ex as any).__bfrApplied = true;
  ex.workSets = reps.map((r, i) => ({
    reps: r,
    rir: i === 3 ? 1 : 2,
    weight: bfrW,
    tempo: '2-1-1-0',
    restSeconds: 30,
  }));
  if (!String(ex.comment || '').includes('BFR')) {
    ex.comment = `${ex.comment || ''} | 🩸 BFR 30-15-15-15 @${bfrW}кг (20-30% 1RM, 30с)`.trim().replace(/^\|\s*/, '');
  }
}

/**
 * Волна 5.3 (BB-AUTO-EXHAUSTIVE-PRO): единый widowmaker-детектор.
 * Структурный тег `techniqueTag='widowmaker'` ставит финализатор; комментарий —
 * legacy-фолбэк для планов из storage (тег появился в 5.3). Потребители
 * (rep-схемы не переписывают widowmaker; финализатор не дублирует его) читают
 * helper, а не парсят комментарий каждый сам.
 */
export function isWidowmakerExercise(ex: any): boolean {
  return ex?.techniqueTag === 'widowmaker' || String(ex?.comment || '').includes('widowmaker');
}

/**
 * Применяет rep-схему к реальной загрузке упражнений плана.
 * Это закрывает «декоративность» схем: раньше schemeFor давал только строку rationale,
 * теперь repsRange/rir/rest/tempo/workSets перезаписываются выбранной схемой.
 *
 * Ограничения безопасности:
 *  - применяется ТОЛЬКО к целевым упражнениям (тяж-primary / памп-accessory);
 *  - НЕ трогает разминочные (warmupActivator) и делод-недели;
 *  - сохраняется кап 5 сетов (не увеличивает sets — только переписывает loading существующих сетов);
 *  - вес пересчитывается через weightForRepMax от workMax мышцы (Brzycki + RIR-adj + intensityMult);
 *  - deload-фаза и warmup-активаторы исключены.
 */
export function applySchemeToPlan(
  plan: any,
  scheme: RepScheme | null,
  target: SchemeTarget,
  opts: {
    weightForRepMax: (reps: number, workMax: number, rir: number, intensityMult: number) => number;
    workMax: Record<string, number>;
    defaultWorkMax?: (muscle: string) => number;
    proWorkmaxRatio?: (muscle: string) => ((wm: Record<string, number>) => number) | undefined;
    intensityMult?: number;
    /** Волна-3.3: уровень атлета — гейт scheme.minLevel (dc_rp/cluster недоступны новичку). */
    level?: string;
    /**
     * Фаз-гейт (аудит 2026-10): если задан — схема применяется ТОЛЬКО к неделям
     * этих фаз. Билдер передаёт `scheme.phaseGate` (dc_rp → intensification,
     * cluster → peaking), иначе dc_rp накладывался на accumulation-недели.
     * Не задан (unit-вызовы) — фильтра нет, поведение прежнее.
     */
    phases?: string[];
    /** Явный запрет DC: dc_rp не применяется, даже если схема передана ошибочно. */
    dcAllowed?: boolean;
  },
): number {
  if (!scheme) return 0;
  if (scheme.id === 'dc_rp' && opts.dcAllowed === false) return 0;
  // Волна-3.3: minLevel схемы уважается (dc_rp — advanced, cluster — advanced…).
  if (!levelMeetsMin(opts.level, scheme.minLevel)) return 0;
  const { weightForRepMax, workMax, defaultWorkMax, proWorkmaxRatio, intensityMult = 1, phases } = opts;
  const loading = schemeToLoading(scheme);
  const isHeavyTarget = target === 'heavy_primary';
  let applied = 0;

  for (const week of plan.weeks || []) {
    if (week?.phase === 'deload' || week?.deload) continue;
    // Фаз-гейт: dc_rp — только intensification, cluster — только peaking.
    if (phases && !phases.includes(String((week as any).phase || ''))) continue;
    for (const sess of week.sessions || []) {
      for (const ex of sess.exercises || []) {
        if (!ex || ex.warmupActivator) continue;
        // Объёмная схема (FST-7 7-in-1 / GVT / 8×8) уже назначила упражнению
        // сеты/reps/отдых через assignSchemeSets. Накладывать поверх неё
        // rep-схему (BFR/DC/мио) нельзя: BFR переписывал 7-сетовый финишер FST-7
        // на 4-5 окклюзионных сетов, и методика становилась NO-OP (замер:
        // 17/17 финишеров урезаны). Схема объёма приоритетнее rep-оверлея.
        if (Number((ex as any).schemeAssignedSets) > 0) continue;
        // Widowmaker (DC) не трогаем: добивочный 20-повторный сет переживает
        // только если loading его не переписывает (схема дала бы фазовые повторы).
        // Волна 5.3: структурный тег первичен, комментарий — legacy-фолбэк.
        if (isWidowmakerExercise(ex)) continue;
        // Целевой фильтр по character самого УПРАЖНЕНИЯ (не сессии) + роли.
        // Памп-primary внутри тяж-сессии (например hams в Legs D1) НЕ должен
        // получать тяж-схему — он остаётся памп-режимом. ИСКЛЮЧЕНИЕ — DC
        // (DoggCrapp): сессия целиком RP, поэтому DC-структура покрывает ВСЕ
        // primary дня (тяж и памп), иначе «4-й pamp-primary» оставался бы
        // урезанным без метки (аудит 2026-10).
        const exChar = ex.character || sess.character || 'тяж';
        const heavyMatch = isHeavyTarget && ex.role === 'primary' && (exChar === 'тяж' || scheme.id === 'dc_rp');
        const pumpMatch = !isHeavyTarget && (exChar === 'памп' || exChar === 'лёг') && ex.role === 'accessory';
        if (!heavyMatch && !pumpMatch) continue;
        // Сохраняем число сетов (кап 5; 6 при packingApplied), меняем только loading.
        // DC (DoggCrapp) — протокол «1 рабочий слот» (RP 7+4+3): схема
        // действительно сокращает число подходов до одного.
        const maxSetCap = (sess as any).packingApplied ? 6 : 5;
        const setCount =
          scheme.id === 'dc_rp' ? 1 : Math.max(1, Math.min(maxSetCap, ex.workSets?.length || ex.sets || 3));
        // Вес: относительное масштабирование от текущего веса упражнения (если он задан),
        // с фолбэком на Brzycki от workMax мышцы.
        const wm = workMax[ex.muscle] || proWorkmaxRatio?.(ex.muscle)?.(workMax) || defaultWorkMax?.(ex.muscle) || 50;
        // Волна-3.5: BFR — единый протокол 30-15-15-15 на 25% workMax (не uniform 23).
        if (scheme.id === 'bfr') {
          applyBfrPattern(ex, wm);
          if (!ex.comment?.includes(scheme.nameRu)) {
            ex.comment = `${ex.comment || ''} | 📋 ${scheme.nameRu} (${scheme.evidence})`.trim().replace(/^\|\s*/, '');
          }
          applied++;
          continue;
        }
        const oldSetsSnapshot = Array.isArray(ex.workSets) ? ex.workSets : [];
        const prevAnchor = oldSetsSnapshot[0] || oldSetsSnapshot[oldSetsSnapshot.length - 1];
        const prevLast = oldSetsSnapshot[oldSetsSnapshot.length - 1];
        const calcWeight = weightForRepMax(loading.reps, wm, loading.rir, intensityMult);
        let weight = calcWeight;
        if (prevAnchor && Number.isFinite(Number(prevAnchor.weight)) && Number(prevAnchor.weight) > 0) {
          const prevRef = weightForRepMax(
            Math.max(1, Number(prevAnchor.reps) || 10),
            wm,
            Number.isFinite(Number(prevAnchor.rir)) ? Number(prevAnchor.rir) : Number(ex.rir) || 2,
            1,
          );
          if (prevRef > 0 && Math.abs(prevAnchor.weight - prevRef) / prevRef > 0.08) {
            weight = Math.max(2.5, Number(prevAnchor.weight) * (calcWeight / prevRef));
          }
        }
        const roundedNewWeight = Math.round(weight * 10) / 10;
        const oldTopWeight = Number(oldSetsSnapshot[0]?.weight || prevLast?.weight || 0);
        ex.repsRange = [scheme.repRange[0], scheme.repRange[1]];
        ex.rir = loading.rir;
        ex.restSeconds = loading.restSec;
        ex.tempoSpec = loading.tempo;
        const carryTech =
          scheme.id !== 'dc_rp' && prevLast?.technique
            ? { technique: prevLast.technique, miniSets: (prevLast as any).miniSets }
            : null;
        ex.sets = setCount;
        const topRatio = oldTopWeight > 0 && roundedNewWeight > 0 ? roundedNewWeight / oldTopWeight : 1;
        ex.workSets = Array.from({ length: setCount }, (_, idx) => {
          const prevSetW = Number(oldSetsSnapshot[idx]?.weight || 0);
          const setW =
            idx === 0 || oldTopWeight <= 0 || prevSetW <= 0
              ? roundedNewWeight
              : Math.max(2.5, Math.min(roundedNewWeight, Math.round(prevSetW * topRatio * 10) / 10));
          const ws: any = {
            reps: loading.reps,
            rir: loading.rir,
            weight: setW,
            tempo: loading.tempo,
            restSeconds: loading.restSec,
          };
          if (idx === setCount - 1 && carryTech) {
            ws.technique = carryTech.technique;
            if (carryTech.miniSets) ws.miniSets = carryTech.miniSets;
          }
          return ws;
        });
        if (
          Array.isArray(ex.warmupSets) &&
          ex.warmupSets.length > 0 &&
          oldTopWeight > 0 &&
          roundedNewWeight > 0 &&
          oldTopWeight !== roundedNewWeight
        ) {
          const wRatio = roundedNewWeight / oldTopWeight;
          ex.warmupSets = ex.warmupSets.map((ws: any) => ({
            ...ws,
            ...(Number.isFinite(Number(ws?.load))
              ? { load: Math.max(0, Math.round(Number(ws.load) * wRatio * 2) / 2) }
              : {}),
            ...(Number.isFinite(Number(ws?.weight))
              ? { weight: Math.max(0, Math.round(Number(ws.weight) * wRatio * 2) / 2) }
              : {}),
          }));
        }
        // Не оставлять старую заявку «3×8-12» рядом с новым числом сетов/повторов.
        if (!ex.comment?.includes(scheme.nameRu)) {
          const cleaned = String(ex.comment || '')
            .replace(/\b\d+\s*[×x]\s*\d+(?:\s*[-–]\s*\d+)?/gi, '')
            .replace(/\s*\|\s*$/, '')
            .trim();
          ex.comment = `${cleaned ? `${cleaned} | ` : ''}📋 ${scheme.nameRu} (${scheme.evidence})`;
        }
        applied++;
      }
    }
  }
  return applied;
}
