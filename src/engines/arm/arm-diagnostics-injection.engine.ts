/**
 * arm-diagnostics-injection.engine.ts — инъекция коррекций мёртвых точек в арм-план.
 * Parity с strength-sport-ta-injection + bb-diagnostics-injection.
 * Вставляет 1 упражнение на слабую точку (12 ArmWeakPoint) в подходящий день (dayTags),
 * per-day dedup, budget (weeklySets ≤ limit), humerus guard, техника-спец.
 */
import type { ArmPlan } from './arm-types';
import type { ArmWeakPoint } from './arm-biomechanics.engine';
import { ARM_BIOMECH } from './arm-biomechanics.engine';
import { ARM_CORRECTIONS } from './arm-weakpoint-corrections';
import { doseForCause } from './arm-correction-dose.engine';
import { doseForCauseV2, waveSetsFor, preventiveFor, roleLabel, shouldUseDoseV2 } from './arm-correction-pro2.engine';
import type { ArmWeakCause } from './arm-weak-cause.engine';
import { getArmLandmarks, tendonWeeklyLimit } from './arm-volume-landmarks.engine';
import { getArmExercises } from '../../core/exercise-catalog-arm';
import { isArmTendonMuscle } from './arm-tendon-sets.engine';
import { aggregateArmVolume, armWeeklyVolumeFor, sessionLimitsForArm, perExerciseCap } from './arm-volume.engine';
import { armTendonBudgetFor } from './arm-tendon-budget.engine';
import { rebalanceArmIndirectOverflow } from './arm-indirect-rebalance.engine';
import { armInjuryVolumeFactor, armInjuryWeightFactor, mobilityBlockReason } from './arm-injury-guard.engine';

export interface ArmInjectionOpts {
  dayMap?: Record<string, string>; // weakPoint → sessionTag
  budget?: number; // weeklySets cap
  workMax?: Record<string, number>;
  level?: string;
  /** Индексы недель для инъекции (default [0] — обратно совместимо). Хаб P0 передаёт все не-делод недели. */
  weekIdxs?: number[];
  /** Целевые сеты точки из спец-блока (weakPoint → sets). */
  /** weakPoint → целевые сеты (один на все недели). */
  targetSets?: Record<string, number>;
  /**
   * Аудит 2026-10 было→стало: спец-блок показывает ВОЛНУ (нед.3–4 +1 сет, стресс −1), но в
   * план ехал только `targetSets` недели-1 — во все недели вставлялись одинаковые сеты
   * («показано ≠ вставится»). Теперь можно задать сеты ПО НОМЕРУ НЕДЕЛИ ПЛАНА
   * (ключ — `week.week`, 1-based). Приоритет: targetSetsByWeek > targetSets > волна > доза.
   */
  targetSetsByWeek?: Record<number, Record<string, number>>;
  /**
   * П.1: ранжированный порядок кандидатов (weakPoint → exerciseIds по приоритету
   * ранжира). Без записи — базовый порядок ARM_CORRECTIONS (байт-в-байт).
   */
  rankedIds?: Record<string, string[]>;
  /**
   * Доза по причине (weakPoint → cause из diagnoseArmWeakCause): сеты/повторы/RIR/вес
   * вставляемого упражнения берутся из doseForCause, а не из базы ARM_CORRECTIONS.
   * Без записи — база (байт-в-байт). targetSets спец-блока приоритетнее dose.sets.
   */
  causes?: Record<string, ArmWeakCause>;
  /**
   * E16 P2: критический гейтинг side (score≤49 / humerus-floor) — для side_mid/side_pin
   * разрешены только безопасные кандидаты (ремень/изометрия/внутренняя ротация).
   */
  gatedSideIso?: boolean;
  /**
   * PRO-2: перегруз сухожилий (tendon ACWR danger или боль ≥4) — доза v2 режет
   * до пульсов/high-rep 2 сетов. Без флага — базовый путь (байт-в-байт).
   */
  tendonOverload?: boolean;
  /** PRO-2: возраст 50+ — доза v2 снимает 1 сет, RIR+1. Без флага — базовый путь. */
  age50plus?: boolean;
  /**
   * PRO-2: неделя волны коррекции (1-based: 1 база, 2 объём +1, 3 делод −1).
   * Без записи — без волны (байт-в-байт). targetSets приоритетнее волны.
   */
  waveWeek?: number;
}

export const ARM_PLAN_PREV_KEY = 'he_arm_plan_saved_prev';

/**
 * Аудит 2026-10 раунд-2: спец-наборы хаба адресованы номерам недель СПЕЦ-БЛОКА (1..n),
 * а инъекция принимает номера недель ПЛАНА (week.week). Без этого моста wave не доезжала:
 * все недели получали сеты недели-1. Матчинг: k-я рабочая (не делод) неделя плана ← неделя k блока.
 */
export function specTargetSetsByPlanWeek(
  specSets: Record<string, Record<number, number>> | undefined,
  plan: ArmPlan,
  points: ArmWeakPoint[],
): Record<number, Record<string, number>> {
  const out: Record<number, Record<string, number>> = {};
  if (!specSets || !plan?.weeks?.length || !points?.length) return out;
  const working = plan.weeks.filter((w) => !(w as any).deload);
  working.forEach((wk, k) => {
    const specW = k + 1;
    const per: Record<string, number> = {};
    for (const wp of points) {
      const v = specSets[wp]?.[specW];
      if (v != null && Number.isFinite(Number(v))) per[wp] = Math.max(1, Math.min(6, Math.round(Number(v))));
    }
    if (Object.keys(per).length) out[Number(wk.week)] = per;
  });
  return out;
}

export function saveArmPlanPrev(rawJson: string): void {
  try {
    localStorage.setItem(ARM_PLAN_PREV_KEY, rawJson);
  } catch {
    /* noop */
  }
}

export function loadArmPlanPrev(): string | null {
  try {
    return localStorage.getItem(ARM_PLAN_PREV_KEY);
  } catch {
    return null;
  }
}

export function clearArmPlanPrev(): void {
  try {
    localStorage.removeItem(ARM_PLAN_PREV_KEY);
  } catch {
    /* noop */
  }
}

/**
 * Журнал снимков плана (2026-12): N-шаговая история перезаписей плана
 * (инъекция/откат). Хранит массив raw JSON-строк плана, newest в конце;
 * соседние дубли не пишутся, хвост режется до cap. Снимки плана — данные
 * тренировочного плана (не health-замеры), поэтому consent-гейта нет —
 * как и у 1-шагового ARM_PLAN_PREV_KEY.
 *
 * P2 (review wave 6, retention decision): снимки могут включать builder
 * `inputSnapshot` с health-derived полями (diary/hrv/sleep/pedDoses).
 * Решение: журнал хранится как данные плана (cap 5, только локально) и НЕ
 * вычищается health-consent wipe — та же политика, что у `he_arm_plan_saved` /
 * `he_arm_plan_saved_prev`; в ARM_HEALTH_STORAGE_KEYS не входит. Зафиксировано
 * в docs/ARM-PLANNER-AUDIT-2026-11.md.
 */
export const ARM_PLAN_HISTORY_KEY = 'he_arm_plan_saved_history';
export const ARM_PLAN_HISTORY_CAP = 5;

export function pushArmPlanHistory(rawJson: string, cap: number = ARM_PLAN_HISTORY_CAP): string[] {
  try {
    if (typeof rawJson !== 'string' || !rawJson.trim()) return loadArmPlanHistory();
    if (typeof localStorage === 'undefined') return [];
    const limit = Math.max(1, Math.floor(Number(cap)) || ARM_PLAN_HISTORY_CAP);
    const list = loadArmPlanHistory();
    if (list[list.length - 1] === rawJson) return list;
    const next = [...list, rawJson].slice(-limit);
    localStorage.setItem(ARM_PLAN_HISTORY_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}

export function loadArmPlanHistory(): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(ARM_PLAN_HISTORY_KEY);
    if (!raw) return [];
    const j = JSON.parse(raw);
    if (!Array.isArray(j)) return [];
    return j.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(-ARM_PLAN_HISTORY_CAP);
  } catch {
    return [];
  }
}

export function clearArmPlanHistory(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(ARM_PLAN_HISTORY_KEY);
  } catch {
    /* noop */
  }
}

/**
 * Откат к снимку idx (0-based, хронологический порядок): пишет снимок в
 * he_arm_plan_saved + he_arm_last_plan, отбрасывает сам снимок и более новые
 * (стек перемотан назад). Возвращает восстановленный raw JSON или null.
 * Сбой хранилища/невалидный idx → null (вызывающий показывает честный тост).
 */
export function restoreArmPlanHistory(idx: number): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const list = loadArmPlanHistory();
    if (!Number.isInteger(idx) || idx < 0 || idx >= list.length) return null;
    const entry = list[idx];
    // Снимок обязан быть JSON-объектом плана с непустыми weeks (как в
    // ArmAutoConstructor.loadPersistedArmPlan): битый JSON/null/массив/примитив/
    // пустая форма не восстанавливаем и хранилище не трогаем (review wave 6).
    try {
      const parsed = JSON.parse(entry);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
      const plan = Array.isArray((parsed as any).plan?.weeks) ? (parsed as any).plan : parsed;
      if (!plan || typeof plan !== 'object' || !Array.isArray((plan as any).weeks) || (plan as any).weeks.length === 0)
        return null;
    } catch {
      return null;
    }
    const prevSaved = localStorage.getItem('he_arm_plan_saved');
    const prevLast = localStorage.getItem('he_arm_last_plan');
    const prevHistory = localStorage.getItem(ARM_PLAN_HISTORY_KEY);
    const restoreKey = (key: string, value: string | null): void => {
      try {
        if (value == null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      } catch {
        /* noop — best-effort откат полу-записи */
      }
    };
    try {
      // Оба ключа плана обязательны: конструктор читает he_arm_last_plan (review wave 6).
      localStorage.setItem('he_arm_plan_saved', entry);
      localStorage.setItem('he_arm_last_plan', entry);
      const remaining = list.slice(0, idx);
      if (remaining.length) localStorage.setItem(ARM_PLAN_HISTORY_KEY, JSON.stringify(remaining));
      else localStorage.removeItem(ARM_PLAN_HISTORY_KEY);
    } catch {
      // Сбой записи/квоты: возвращаем сохранённые ключи как были, чтобы не
      // оставлять полу-состояние (план записан, журнал не обрезан и т.п.).
      restoreKey('he_arm_plan_saved', prevSaved);
      restoreKey('he_arm_last_plan', prevLast);
      restoreKey(ARM_PLAN_HISTORY_KEY, prevHistory);
      return null;
    }
    return entry;
  } catch {
    return null;
  }
}

export interface ArmInjectionResult {
  plan: ArmPlan;
  injected: number;
  skippedBudget: number;
  skippedDup: number;
  skippedHumerus: number;
  /** Пропущено из-за травмы/ограничения мобильности (аудит 2026-12). */
  skippedInjury?: number;
  notes: string[];
}

function computeBudgetArm(plan: ArmPlan, level: string): number {
  const lvl = level || (plan as any).level || 'intermediate';
  const map: Record<string, number> = { beginner: 60, intermediate: 85, advanced: 110, enhanced: 135 };
  return map[lvl] ?? 85;
}

/** П.3/аудит 2026-10: экспортировано — симулятор обязан выбирать ту же сессию, что инъекция
 *  (иначе dup-гейт считает «дубль уже в неделе» там, где инъекция вставит в другой день). */
export function findSessionForWeakPoint(week: any, wp: ArmWeakPoint, dayMap?: Record<string, string>): any {
  const customTag = dayMap?.[wp];
  if (customTag) {
    const s = week.sessions.find((x: any) => x.sessionTag === customTag);
    if (s) return s;
  }
  const corr = ARM_CORRECTIONS[wp];
  if (corr?.dayTags) {
    for (const tag of corr.dayTags) {
      const s = week.sessions.find((x: any) => x.sessionTag === tag);
      if (s) return s;
    }
  }
  // fallback — ищем по мышце
  const bio = ARM_BIOMECH[wp];
  if (bio?.weakMuscles) {
    for (const m of bio.weakMuscles) {
      const s = week.sessions.find((x: any) => x.exercises?.some((e: any) => e.muscle === m));
      if (s) return s;
    }
  }
  return week.sessions[0] ?? null;
}

/** P5: вес коррекции наружу — честный симулятор считает тем же кодом. */
export function estimateArmCorrectionWeight(
  exId: string,
  workMax: Record<string, number>,
  intensityPct: number,
  wp?: string,
): number {
  return weightForExercise(exId, workMax, intensityPct, wp);
}

function weightForExercise(exId: string, workMax: Record<string, number>, intensityPct: number, wp?: string): number {
  if (wp) {
    try {
      const bio = ARM_BIOMECH[wp as keyof typeof ARM_BIOMECH];
      for (const m of bio?.weakMuscles || []) {
        const v = Number((workMax as Record<string, number>)[m]);
        if (Number.isFinite(v) && v > 0) return Math.round(v * intensityPct * 2) / 2;
      }
    } catch {
      /* некритичный fallback: ошибка lookup ARM_BIOMECH/workMax по точке → вес по эвристике exId ниже */
    }
  }
  const low = exId.toLowerCase();
  // 28.11.2026: `workMax.default` (масса тела из старого UI) больше не фолбэк —
  // билдер его уже игнорирует, а мост без workMax получал вес ~0.6–0.8×BW.
  let base = 0;
  if (low.includes('wrist') || low.includes('riser') || low.includes('cup'))
    base = Number(workMax['wrist_flexors'] || workMax['risers'] || workMax['wrist'] || 0);
  else if (low.includes('pronation')) base = Number(workMax['pronators'] || workMax['pron'] || 0);
  else if (low.includes('supination')) base = Number(workMax['supinators'] || workMax['sup'] || 0);
  else if (low.includes('hammer') || low.includes('hook_drag'))
    base = Number(workMax['brachialis'] || workMax['biceps_short'] || 0);
  else if (low.includes('side')) base = Number(workMax['side_pressure'] || 0);
  else if (low.includes('lat_drag') || low.includes('row_strap') || low.includes('landmine'))
    base = Number(workMax['back_pressure'] || 0);
  else if (low.includes('rolling_thunder') || low.includes('apollon_axle') || low.includes('axle'))
    base = Number(workMax['grip_support'] || workMax['grip'] || 0);
  else if (low.includes('hub') || low.includes('plate_pinch') || low.includes('saxon') || low.includes('coc'))
    base = Number(workMax['grip_pinch'] || workMax['grip_support'] || workMax['grip'] || 0);
  else base = 0;
  if (!Number.isFinite(base) || base <= 0) return 0;
  return Math.round(base * intensityPct * 2) / 2;
}

export function injectArmCorrections(
  plan: ArmPlan,
  weakPoints: ArmWeakPoint[],
  opts: ArmInjectionOpts = {},
): ArmInjectionResult {
  if (!weakPoints || weakPoints.length === 0)
    return { plan, injected: 0, skippedBudget: 0, skippedDup: 0, skippedHumerus: 0, skippedInjury: 0, notes: [] };
  const copy: ArmPlan = JSON.parse(JSON.stringify(plan));
  const level = opts.level || (plan as any).level || 'intermediate';
  const budget = opts.budget ?? computeBudgetArm(plan as any, level);
  let injected = 0,
    skippedBudget = 0,
    skippedDup = 0,
    skippedHumerus = 0,
    skippedInjury = 0;
  const notes: string[] = [];
  const injectedWeeks = new Set<number>();
  const uniq = [...new Set(weakPoints)].slice(0, 3) as ArmWeakPoint[];
  const allIdx = (copy.weeks || []).map((_, i) => i);
  const weekIdxs =
    Array.isArray(opts.weekIdxs) && opts.weekIdxs.length
      ? opts.weekIdxs.filter((i) => i >= 0 && i < allIdx.length)
      : [0];
  if (weekIdxs.length === 0)
    return { plan: copy, injected, skippedBudget, skippedDup, skippedHumerus, skippedInjury, notes };

  for (const wi of weekIdxs) {
    const week = copy.weeks[wi];
    // 28.11.2026 (review): инъекция шла и в тейпер/пик — добавляла сеты мимо
    // 45%-кривой и могла вывести сессию за maxSets. Теперь только рабочие недели.
    const lightWeek = !week || (week as any).deload || (week as any).taper || (week as any).phase === 'peaking';
    if (lightWeek) {
      for (const wp of uniq) notes.push(`⚠ ${wp} — нед ${wi + 1} делод/тейпер/пик, пропуск`);
      continue;
    }
    // per-day dedup set (per-week: пары id@sessionTag этой недели)
    const seenIds = new Set<string>();
    for (const sess of week.sessions)
      for (const ex of sess.exercises) if (ex.exerciseId) seenIds.add(`${ex.exerciseId}@${sess.sessionTag}`);

    for (const wp of uniq) {
      const bio = ARM_BIOMECH[wp];
      const corr = ARM_CORRECTIONS[wp];
      if (!bio || !corr) {
        notes.push(`⚠ ${wp} — нет биомеханики`);
        continue;
      }
      // доза по причине: PRO-2 v2 при флагах (tendon/50+/side-guard), иначе база 1-в-1
      // Условие — общий shouldUseDoseV2 (паритет с симулятором, D3)
      const v2 = shouldUseDoseV2(opts.causes?.[wp], level, {
        tendonOverload: opts.tendonOverload,
        age50plus: opts.age50plus,
      })
        ? doseForCauseV2(wp, opts.causes?.[wp], {
            level,
            tendonOverload: opts.tendonOverload,
            age50plus: opts.age50plus,
          })
        : null;
      const dose = v2 ??
        doseForCause(wp, opts.causes?.[wp]) ?? {
          sets: corr.sets,
          reps: corr.repsRange,
          rir: corr.rir,
          intensityPct: corr.intensityPct,
          holdSeconds: corr.holdSeconds,
          tempo: corr.tempo,
          adjusted: false,
          note: 'база точки',
        };
      // PRO-2 волна: targetSets приоритетнее, затем волна, затем доза
      const waveSets = opts.waveWeek != null ? waveSetsFor(dose.sets, opts.waveWeek) : dose.sets;
      const weekNo = Number((week as any).week);
      const perWeek = opts.targetSetsByWeek?.[weekNo];
      const pick = (src: Record<string, number> | undefined): number | null => {
        const v = src?.[wp];
        return v != null && Number.isFinite(Number(v)) ? Math.max(1, Math.min(6, Math.round(Number(v)))) : null;
      };
      const wantSets = pick(perWeek) ?? pick(opts.targetSets) ?? waveSets;
      // находим первый не-дубликат из списка коррекций (ранжир первым, затем база)
      let exId: string | null = null;
      let catalogEx: any = null;
      let targetSession: any = null;
      const ranked = Array.isArray(opts.rankedIds?.[wp]) ? opts.rankedIds[wp].filter((s) => typeof s === 'string') : [];
      const order = [...ranked, ...corr.exercises].filter((v, i, a) => a.indexOf(v) === i);
      for (const cand of order) {
        // E16: gated — side только ремень/изометрия
        if (
          opts.gatedSideIso &&
          (wp === 'side_mid' || wp === 'side_pin') &&
          !/belt|iso|pushdown|internal_rotation/i.test(cand)
        )
          continue;
        const candEx = getArmExercises().find((e) => e.id === cand);
        if (!candEx) continue;
        const candSession = findSessionForWeakPoint(week, wp, opts.dayMap);
        if (!candSession) continue;
        const dk = `${cand}@${candSession.sessionTag}`;
        if (seenIds.has(dk) || candSession.exercises.some((e: any) => e.exerciseId === cand)) continue;
        exId = cand;
        catalogEx = candEx;
        targetSession = candSession;
        break;
      }
      if (!exId || !catalogEx || !targetSession) {
        // fallback — первая из порядка (ранжир/база), но dedup уже учтён выше, считаем dup
        const first = order[0];
        const sess = findSessionForWeakPoint(week, wp, opts.dayMap);
        if (
          first &&
          sess &&
          (seenIds.has(`${first}@${sess.sessionTag}`) || sess.exercises.some((e: any) => e.exerciseId === first))
        ) {
          skippedDup++;
          notes.push(`⊘ ${wp} → ${first} уже есть в ${sess.sessionTag} (нед ${wi + 1})`);
          continue;
        }
        notes.push(`⚠ ${wp} — нет доступной коррекции (все дубли, нед ${wi + 1})`);
        continue;
      }
      // бюджет weeklySets (per-week)
      const weeklySets = week.sessions.reduce(
        (a: number, s: any) => a + s.exercises.reduce((aa: number, e: any) => aa + (e.sets || 0), 0),
        0,
      );
      // Инъекция не должна возвращать упражнение, закрытое травмой или
      // ограничением мобильности (аудит 2026-12; раньше фильтр жил только в builder).
      const injSnap = (copy as any).inputSnapshot || {};
      const targetMuscle = String(catalogEx.muscle || bio.weakMuscles?.[0] || '');
      const injuryFactor = armInjuryVolumeFactor(injSnap.injuries, targetMuscle);
      if (injuryFactor <= 0) {
        skippedInjury++;
        notes.push(`⊘ ${wp} → ${exId}: мышца закрыта травмой (${targetMuscle})`);
        continue;
      }
      const mobility = mobilityBlockReason(
        {
          muscle: targetMuscle,
          substitutionGroup: catalogEx.substitutionGroup,
          movementPattern: catalogEx.movementPattern,
          name: catalogEx.name,
        },
        injSnap.mobilityRestrictions,
      );
      if (mobility) {
        skippedInjury++;
        notes.push(`⊘ ${wp} → ${exId}: ограничение мобильности ${mobility}`);
        continue;
      }
      let addSets = wantSets;
      // Частичная травма (volumePct/weightPct) должна резать и инъекцию, а не
      // только базовый план: иначе коррекция возвращала полный объём/вес
      // (review 2026-12).
      if (injuryFactor < 1) {
        addSets = Math.max(1, Math.round(addSets * injuryFactor));
        if (addSets < wantSets) notes.push(`⚠ ${wp} → ${exId}: объём ×${injuryFactor} (травма) ${wantSets}→${addSets}`);
      }
      if (weeklySets + addSets > budget) {
        skippedBudget++;
        notes.push(`⊘ ${wp} → ${exId} превысит Budget ${budget} (нед ${wi + 1}: сейчас ${weeklySets}+${addSets})`);
        continue;
      }
      // humerus guard: side первые 4 нед ≤3/упр и ≤6/нед; добавка режется до
      // остатка, а не проверяется «до» (аудит 2026-12: 5+6 давало 11/нед).
      if (['side_mid', 'side_pin'].includes(wp)) {
        const sideSets = week.sessions.reduce(
          (a: number, s: any) =>
            a +
            s.exercises
              .filter((e: any) => e.muscle === 'side_pressure')
              .reduce((aa: number, e: any) => aa + (e.sets || 0), 0),
          0,
        );
        const weeklyRoom = week.week <= 4 ? Math.max(0, 6 - sideSets) : addSets;
        const capped = Math.min(addSets, perExerciseCap('side_pressure', level), weeklyRoom);
        if (capped < 1) {
          skippedHumerus++;
          notes.push(`⊘ ${wp} → ${exId} humerus cap (нед ${wi + 1}: side ${sideSets}, места нет)`);
          continue;
        }
        if (capped < addSets) notes.push(`⚠ ${wp} → ${exId}: side-добавка урезана ${addSets}→${capped} (кап/остаток)`);
        addSets = capped;
      }
      // tendon budget: лимит только на КОНДИЦИОНИРОВАНИЕ (холды/изометрия).
      // Спортивные сеты (стол/пронация/кисть) в лимит не входят — модель §5 п.10.
      const tendonBudget = armTendonBudgetFor(week.sessions.flatMap((sess: any) => sess.exercises || []) as any, level);
      const isTendon = Array.isArray(bio.weakMuscles) && bio.weakMuscles.some((m: string) => isArmTendonMuscle(m));
      const addConditioning =
        Number((dose as any).holdSeconds ?? corr.holdSeconds) > 0 || /iso|hold/i.test(String(exId));
      if (isTendon && addConditioning && tendonBudget.conditioningSets + addSets > tendonBudget.limit) {
        skippedBudget++;
        notes.push(
          `⊘ ${wp} → ${exId} conditioning cap ${tendonBudget.limit} (нед ${wi + 1}: ${tendonBudget.conditioningSets}+${addSets})`,
        );
        continue;
      }
      // session cap: хаб-инъекция — осознанная добавка коррекции, её лимит 8,
      // а не канон генерации 6/7 (иначе в заполненную сессию коррекция не попадает).
      if (targetSession.exercises.length >= 8) {
        let alt: any = null;
        for (const tag of (corr.dayTags || []).slice(1)) {
          const s = week.sessions.find(
            (x: any) =>
              x.sessionTag === tag &&
              x.exercises.length < 8 &&
              // Не кладём дубль упражнения в альтернативную сессию (review 2026-11).
              !(x.exercises || []).some((e: any) => e.exerciseId === exId),
          );
          if (s) {
            alt = s;
            break;
          }
        }
        if (!alt) {
          skippedBudget++;
          notes.push(`⊘ ${wp} → ${exId} сессия ${targetSession.sessionTag} переполнена (8, нед ${wi + 1})`);
          continue;
        }
        targetSession = alt;
      }
      const workMax = opts.workMax ?? (copy as any).workMax ?? (copy as any).inputSnapshot?.workMax ?? {};
      const loadMode =
        catalogEx.equipment === 'bodyweight'
          ? 'bodyweight'
          : catalogEx.equipment === 'band'
            ? 'band'
            : Number(dose.holdSeconds ?? corr.holdSeconds) > 0 || /iso|hold/i.test(String(exId))
              ? 'isometric'
              : 'tool';
      // Резина/свой вес не измеряются килограммами: вес 0 (инвариант
      // builder/MEV-floor; иначе CSV печатал «band 54 кг», review 2026-12).
      // Изометрия с внешним отягощением (cup-холд) кг сохраняет.
      const injuryWeightFactor = armInjuryWeightFactor(injSnap.injuries, targetMuscle);
      const weight =
        loadMode === 'band' || loadMode === 'bodyweight'
          ? 0
          : Math.round(weightForExercise(exId, workMax, dose.intensityPct, wp) * injuryWeightFactor * 2) / 2;
      const repsAvg = Math.round((dose.reps[0] + dose.reps[1]) / 2);
      const finalSession = targetSession;
      if (finalSession.exercises.length >= 8) {
        skippedBudget++;
        notes.push(`⊘ ${wp} переполнено (нед ${wi + 1})`);
        continue;
      }

      const newEx: any = {
        muscle: bio.weakMuscles[0] || 'wrist_flexors',
        name: catalogEx.name,
        role: 'accessory',
        character: 'техника',
        sets: addSets,
        repsRange: dose.reps,
        rir: dose.rir,
        workSets: Array.from({ length: addSets }, () => ({
          reps: repsAvg,
          rir: dose.rir,
          weight,
          restSeconds: ['side_mid', 'side_pin'].includes(wp) ? 180 : 90,
          tempo: dose.tempo || corr.tempo || '2-1-1-0',
          holdSeconds: dose.holdSeconds ?? corr.holdSeconds,
        })),
        workingAngle: {
          elbowDeg: (bio.elbowDeg?.[0] || 110) as any,
          wrist: 'flexed' as any,
          forearm: wp.includes('pron')
            ? ('pronated' as any)
            : wp.includes('sup')
              ? ('supinated' as any)
              : ('neutral' as any),
          direction: (bio.workingDirection || 'to_middle') as any,
        },
        isTable: [
          'cup_start',
          'cup_hold',
          'pron_open',
          'pron_lock',
          'sup_cup',
          'sup_drag',
          'back_start',
          'back_drag',
        ].includes(wp),
        isStatic: !!(dose.holdSeconds ?? corr.holdSeconds),
        holdSeconds: dose.holdSeconds ?? corr.holdSeconds,
        tempoSpec: corr.tempo,
        movementPattern: catalogEx.movementPattern,
        substitutionGroup: corr.substitutionGroup,
        exerciseId: exId,
        equipment: catalogEx.equipment,
        loadMode,
        provenance: 'diagnostic',
        provenanceSource: `arm-diagnostics:${exId}`,
        comment: `${bio.label} → ${corr.exercises.slice(0, 2).join('/')} @${Math.round(dose.intensityPct * 100)}%${dose.adjusted ? ` · доза: ${dose.note}` : ''}${(() => {
          try {
            const p = preventiveFor(wp);
            return p ? ` · ${p.label}` : '';
          } catch {
            return '';
          }
        })()}${exId ? ` · роль ${roleLabel(exId)}` : ''}`,
        rationale: `Коррекция мёртвой точки: ${bio.biomechanicalReason.slice(0, 90)}…`,
      };
      finalSession.exercises.push(newEx);
      seenIds.add(`${exId}@${finalSession.sessionTag}`);
      injected++;
      injectedWeeks.add(week.week);
      // 28.11.2026 (review): инъекция — осознанное действие пользователя с собственным
      // недельным бюджетом, поэтому её дозу не режем. Если сессия вышла за потолок
      // по времени — честно сообщаем, а не молча теряем сеты коррекции.
      try {
        const lim = sessionLimitsForArm({
          level,
          discipline: (copy as any).discipline,
          sessionTag: finalSession.sessionTag,
        });
        const total = finalSession.exercises.reduce((a: number, e: any) => a + (e.sets || 0), 0);
        if (total > lim.maxSets) {
          notes.push(
            `⚠ ${wp}: сессия ${finalSession.sessionTag} нед ${wi + 1} — ${total} сетов > потолка ${lim.maxSets} (коррекция добавлена осознанно)`,
          );
        }
      } catch {
        /* потолок опционален */
      }
      notes.push(
        `✓ ${wp} → ${exId} в ${finalSession.sessionTag} ${addSets}×${repsAvg} @${Math.round(dose.intensityPct * 100)}%${dose.adjusted ? ` (${dose.note})` : ''} (нед ${wi + 1})`,
      );
    }
  }

  if (injected > 0) {
    copy.rationale = [
      ...(copy.rationale || []),
      `Арм-диагностика: инъецировано ${injected} коррекций (${uniq.join(', ')})`,
    ];
    // пересчёт недель после инъекции (единый источник с билдером)
    for (const wi of weekIdxs) {
      const week = copy.weeks[wi];
      if (!week || (week as any).deload) continue;
      if (injectedWeeks.has(week.week)) {
        // Инъекция идёт ПОСЛЕ финализатора: indirect-баланс её уже не видел.
        // Гоняем ту же неделю тем же кодом (движок вынесен из arm-finalize),
        // иначе коррекция молча оставляет effective-объём за MRV.
        const scoped = { ...copy, weeks: [week] } as ArmPlan;
        rebalanceArmIndirectOverflow(scoped, level, { protectDiagnostic: true });
        // Tendon-бюджет тоже пересчитывается: инъекция могла добавить
        // кондиционирование сверх эвристического лимита уровня.
        const exercises = week.sessions.flatMap((s) => s.exercises);
        if (!copy.tendonBudget) copy.tendonBudget = {};
        const budget = armTendonBudgetFor(exercises as any, level);
        copy.tendonBudget[week.week] = budget;
        if (budget.overConditioning) {
          if (!copy.safetyWarnings) copy.safetyWarnings = [];
          const line = `Н${week.week}: ${budget.note}`;
          if (!copy.safetyWarnings.includes(line)) copy.safetyWarnings.push(line);
        }
      }
      if (copy.weeklyVolume) copy.weeklyVolume[week.week] = armWeeklyVolumeFor([week as any]);
      if (!injectedWeeks.has(week.week)) continue;
      // Честная строка — только если после ребаланса перегруз остался
      // (резать уже нечего: прямые сеты на минимуме).
      try {
        const agg = aggregateArmVolume([week as any]);
        const over = Object.entries(agg)
          .filter(([m, v]) => {
            const mrv = Number((copy as any).mrvByMuscle?.[m] ?? 0);
            return mrv > 0 && v.effectiveSets > mrv + 0.01;
          })
          .map(([m, v]) => `${m} ${Math.round(v.effectiveSets * 10) / 10}/${(copy as any).mrvByMuscle?.[m]}`);
        if (over.length) {
          notes.push(
            `⚠ нед ${week.week}: после ребаланса остался effective-перегруз — ${over.join(', ')} (эффективный объём/кап)`,
          );
        }
      } catch {
        /* проверка опциональна */
      }
    }
  }
  return { plan: copy, injected, skippedBudget, skippedDup, skippedHumerus, skippedInjury, notes };
}

export function computeBudgetArmFallback(level: string): number {
  const map: Record<string, number> = { beginner: 60, intermediate: 85, advanced: 110, enhanced: 135 };
  return map[level] ?? 85;
}
