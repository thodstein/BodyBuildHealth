/**
 * arm-replan.engine.ts — пересчёт остатка мезоцикла по факту дневника
 * (parity BB `replanBBMesoFromFact`, но в арм-домене и без пересборки фаз).
 *
 * Зачем: план собирается на весь мезоцикл вперёд, а живёт в сессиях. После
 * прожитых недель дневник уже дал факт (сеты/RIR/повторы), и остаток должен
 * учитывать его, не переписывая прожитое. Профессиональный ответ: заморозить
 * недели до `fromWeek`, а остаток скорректировать детерминированно.
 *
 * Почему не `buildArmPlan`-реплей:
 *  - `buildArmPlan` с `previousPlan = plan` запускает кросс-мезо прогрессию от
 *    последней недели плана и пересобирает фазы/тейпер под усечённую длину —
 *    это следующий мезоцикл, а не остаток текущего;
 *  - пересборка зависит от полноты `inputSnapshot` и теряет исходную фазовую
 *    сетку (делод/пик/тейпер) остатка;
 *  - поэтому остаток корректируется на месте (копия плана): веса/RIR по факту
 *    `armSetFeedbackFromFacts` (per-exercise, недели < fromWeek), с капом
 *    `workMax` из `inputSnapshot` (`armWorkMaxOnly`) и существующими шагами
 *    прогрессии (`resolveProgressionRates` / `DOUBLE_BLOCK_STEP` / авто-дефолт
 *    0.5%/нед как в `arm-builder`). Для `wave` шаг — реальная базовая ставка
 *    builder (явная `cyclePctPerWeek`/`correctionPct`; авто-дефолт/цикл-дефолт
 *    в builder включаются только для `auto`), а блочный `+1.5%` не выдумывается:
 *    replan не моделирует волновой профиль/границы блоков, база уже в весах.
 *
 * Контракт:
 *  - недели с номером < fromWeek не меняются (deep-equal замороженный префикс);
 *  - `fromWeek` по умолчанию — первая незавершённая неделя по календарю:
 *    старт из `inputSnapshot.planStartWeek`, «сегодня» из `todayIso` (иначе
 *    `localIsoDate`), неделя завершена если её конец <= сегодня; без даты
 *    старта — первая неделя плана. Явный `opts.fromWeek` важнее календаря;
 *    `keepFrozen: false` — пересчитать с первой недели (префикса нет);
 *  - пустые факты / нет недель / `fromWeek >= последней недели` — no-op:
 *    `changed: false`, `changes: []`, план возвращается копией без правок;
 *  - входной план НЕ мутируется (deep clone через structuredClone/JSON);
 *  - `ahead` (опережение плана) → шаг веса вперёд по существующей ставке
 *    прогрессии, но не выше `workMax` (пол 0.5 кг; для лёгких весов <20 кг —
 *    минимум +0.5 кг как в `arm-builder` canBump); без известного `workMax`
 *    вес не накручивается;
 *  - `behind`/`missed` → вес без накрутки, RIR+1 (кап 5) — практика
 *    `arm-set-feedback`/`arm-builder` (не медицинское назначение);
 *  - `reason: 'pain'` — веса не повышаются, RIR+1 (кап 5) на рабочие недели
 *    остатка; если в `inputSnapshot.returnToLoad` заданы caps возврата к
 *    нагрузке — применяется существующий `applyArmReturnToLoadCaps`
 *    (вес/RIR/холд; практика/эвристика, не медицинское назначение);
 *  - `reason: 'missed'` — повышение веса по опережению отключено (пропуски не
 *    повод накручивать), недобранные упражнения получают RIR+1;
 *  - `reason: 'time' | 'equipment'` — фиксируются в rationale; движок не
 *    меняет расписание/инвентарь (для этого нужен конструктор);
 *  - `sets === workSets.length` восстанавливается для изменяемого остатка
 *    (если workSets не пуст); вес не отрицательный и не выше `workMax`;
 *  - производные снимки (`validation/report/metrics/weeklyVolume`) обновляются
 *    `refreshArmPlanSnapshot` только при фактическом изменении плана.
 *
 * Чистый детерминированный модуль: без Date.now/Math.random; даты — только
 * core/local-date helpers. Подсказки — практика/эвристика, не мед. назначение.
 */
import type {
  ArmBuilderInput,
  ArmDiarySessionFact,
  ArmExercise,
  ArmPlan,
  ArmReturnToLoadApply,
  ArmWeek,
} from './arm-types';
import { isIsoDate, localIsoDate, shiftIsoDate } from '../../core/local-date';
import { armFactFeedback, type ArmFactStatus } from './arm-plan-feedback.engine';
import { armSetFeedbackFromFacts, type ArmSetFeedbackRow, type ArmSetFeedbackStatus } from './arm-set-feedback.engine';
import { resolveProgressionRates } from './arm-pro5-core.engine';
import { DOUBLE_BLOCK_STEP } from './arm-periodization.engine';
import { cyclePhaseMap, fitCycleToWeeks, getArmCycle } from './arm-cycle-library.engine';
import { armWorkMaxOnly } from './arm-annual';
import { applyArmReturnToLoadCaps } from './arm-builder.engine';
import { refreshArmPlanSnapshot } from './arm-plan-snapshot.engine';

export type ArmReplanReason = 'missed' | 'pain' | 'time' | 'equipment';

export interface ArmReplanOptions {
  /** Первая пересчитываемая неделя (1-based). По умолчанию — первая незавершённая. */
  fromWeek?: number;
  /** «Сегодня» (YYYY-MM-DD) для календарного расчёта fromWeek; иначе localIsoDate(). */
  todayIso?: string;
  /** Причина пересчёта: влияет на осторожность (pain/missed) и rationale. */
  reason?: ArmReplanReason;
  /** false — не сохранять прожитый префикс (пересчёт с первой недели). По умолчанию true. */
  keepFrozen?: boolean;
}

export interface ArmReplanResult {
  plan: ArmPlan;
  /** С какой недели пересчитан остаток (номер недели плана). */
  fromWeek: number;
  /** Сколько недель префикса осталось нетронутыми (byte-identical). */
  frozenWeeks: number;
  /** Сколько недель остатка обработано (включая недели без фактических правок). */
  rebuiltWeeks: number;
  /** true — план фактически изменён (недели и/или метаданные пересчёта). */
  changed: boolean;
  /** Конкретные изменения остатка (для UI/отчёта). */
  changes: string[];
  /** Строки-обоснование пересчёта: факт, причина, применённые правила. */
  rationale: string[];
}

const REASON_LABEL: Record<ArmReplanReason, string> = {
  missed: 'пропущенные тренировки',
  pain: 'боль/суставной сигнал',
  time: 'нехватка времени',
  equipment: 'смена оборудования',
};

const RIR_CAP = 5;
/** Порог «лёгких» весов из arm-builder canBump (wgt < 20 кг): шаг минимум +0.5 кг. */
const LIGHT_WEIGHT_KG = 20;
/** Шаг веса между блоками double из arm-periodization.progressionForWeek (+2.5%). */
const DOUBLE_STEP_PCT = Math.round(DOUBLE_BLOCK_STEP * 1000) / 10;
/** Авто-дефолт ставки прогрессии arm-builder (progressionStyle auto без явной ставки). */
const AUTO_RATE_DEFAULT_PCT = 0.5;

function deepClone<T>(value: T): T {
  try {
    if (typeof structuredClone === 'function') return structuredClone(value);
  } catch {
    /* fallback ниже */
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

function emptyPlan(): ArmPlan {
  return { pattern: {} as any, weeks: [], rotationMuscleVolume: {}, rationale: [] };
}

function normName(s: unknown): string {
  return String(s || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9]+/gi, ' ')
    .trim();
}

function roundHalf(n: number): number {
  return Math.round(n * 2) / 2;
}

/** Пол 0.5 кг вниз — как armReturnLoadCapKg в arm-builder (гарантия ≤ cap). */
function floorHalf(n: number): number {
  return Math.floor(n * 2 + 1e-9) / 2;
}

function weekNumberOf(wk: any, idx: number): number {
  const raw = Number(wk?.week);
  return Number.isFinite(raw) && raw > 0 ? raw : idx + 1;
}

/** Рабочая неделя остатка: делод/тейпер/пик не накручиваем и не режем RIR-практикой. */
function isWorkingWeek(wk: ArmWeek): boolean {
  return !(wk as any)?.deload && !(wk as any)?.taper && wk?.phase !== 'deload' && wk?.phase !== 'peaking';
}

/** workMax мышцы по тем же ключам/алиасам, что arm-builder.weightForMuscle. */
function workMaxCapFor(muscle: string, workMax: Record<string, number>): number {
  const low = String(muscle || '').toLowerCase();
  let max: unknown = workMax[low];
  if (max == null || Number(max) <= 0) {
    if (low === 'biceps_long' && workMax['biceps_short'] != null) max = workMax['biceps_short'];
    else if (workMax['wrist'] != null && low.includes('wrist')) max = workMax['wrist'];
    else if (workMax['grip'] != null && low.includes('grip')) max = workMax['grip'];
    else if (workMax['pron'] != null && low.includes('pron')) max = workMax['pron'];
    else if (workMax['sup'] != null && low.includes('sup')) max = workMax['sup'];
    else max = 0;
  }
  const value = Number(max);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * Резолв базовой недельной ставки прогрессии arm-builder для снимка:
 * explicit correctionPct/cyclePctPerWeek/mesoRatePct (через resolveProgressionRates),
 * дефолт активного цикла (cycleId + fit exact/cycleConsent) и авто-дефолт
 * 0.5%/нед — оба дефолта builder включает ТОЛЬКО для progressionStyle 'auto'
 * (см. arm-builder.effectiveCyclePct + progressionForWeek, где wave/double
 * берут base из cyclePctPerWeek, а double его игнорирует). mesoRate в недельный
 * шаг не подменяет cyclePct.
 */
function resolveBaseWeeklyRate(
  raw: any,
  applyStyleDefaults: boolean,
): {
  pct: number;
  source: string;
  cycleDefaultUsed: boolean;
  autoDefaultUsed: boolean;
  explicitRate: boolean;
  cid: string;
} {
  const rates = resolveProgressionRates(raw);
  let effectivePct = Number.isFinite(rates.cyclePctPerWeek) ? Math.max(0, rates.cyclePctPerWeek) : 0;
  let cycleDefaultUsed = false;
  const cid = String(raw?.cycleId || '');
  if (applyStyleDefaults && cid) {
    const cycle = getArmCycle(cid);
    const weeks = Math.max(1, Math.min(52, Math.round(Number(raw?.weeks) || 8)));
    const fit = fitCycleToWeeks(cid, weeks);
    if (cycle && (fit.fit === 'exact' || raw?.cycleConsent === true)) {
      if (cyclePhaseMap(cid, weeks) && effectivePct === 0 && cycle.correctionPctDefault > 0) {
        effectivePct = cycle.correctionPctDefault;
        cycleDefaultUsed = true;
      }
    }
  }
  const explicitRate = raw?.correctionPct != null || raw?.cyclePctPerWeek != null || raw?.mesoRatePct != null;
  let autoDefaultUsed = false;
  if (applyStyleDefaults && !explicitRate && !(effectivePct > 0)) {
    effectivePct = AUTO_RATE_DEFAULT_PCT;
    autoDefaultUsed = true;
  }
  let source: string;
  if (effectivePct > 0) {
    if (cycleDefaultUsed) source = `дефолт цикла ${cid} +${effectivePct}%/нед`;
    else if (autoDefaultUsed) source = `auto +${AUTO_RATE_DEFAULT_PCT}%/нед (дефолт arm-builder)`;
    else source = `linear +${effectivePct}%/нед (явная ставка)`;
  } else {
    source = explicitRate ? 'ставка 0%/нед (явно отключена)' : 'ставка 0%/нед (не задана)';
  }
  return { pct: effectivePct, source, cycleDefaultUsed, autoDefaultUsed, explicitRate, cid };
}

/**
 * Шаг веса по опережению — зеркало резолва ставки arm-builder для снимка.
 * Подпись/source честные: линейная подпись только для явной ставки, не +0.5%/нед
 * при фактическом 0 и не «дефолт arm-builder» для дефолта цикла.
 *
 * P3 #17 (2026-12): для wave убрано выдуманное приближение «+1.5%/блок» —
 * в builder волновой вес = недельная база (cyclePctPerWeek; цикл-дефолт и
 * авто-дефолт 0.5 включаются только для style auto) × wave-профиль ×
 * (1 + 1.5% × (phaseInstance − 1)), т.е. +1.5% относится к номеру блока
 * (phaseInstance), а не к неделе, и база уже в весах плана. Replan не двигает
 * веса по wave-профилю/границам блоков, поэтому шаг wave = реальная базовая
 * явная ставка builder (если задана > 0), иначе 0%/нед — без выдуманного +1.5%.
 * double: шаг веса между блоками +2.5% (повторы +1/нед в блоке не моделируются).
 */
function progressionStep(snapshot: Partial<ArmBuilderInput>): { pct: number; source: string } {
  const raw = (snapshot || {}) as any;
  const style = String(raw.progressionStyle || 'auto').toLowerCase();
  try {
    if (style === 'double') {
      return {
        pct: DOUBLE_STEP_PCT,
        source: `double +${DOUBLE_STEP_PCT}% между блоками (повторы +1/нед в блоке не моделируются)`,
      };
    }
    if (style === 'wave') {
      const base = resolveBaseWeeklyRate(raw, false);
      if (base.pct > 0) {
        return {
          pct: base.pct,
          source: `wave +${base.pct}%/нед (базовая ставка builder${base.explicitRate ? ', явная' : ''}; блочный шаг +1.5% не моделируется)`,
        };
      }
      return {
        pct: 0,
        source: 'wave: ставка 0%/нед (блочный шаг builder +1.5% не моделируется, база уже в весах)',
      };
    }
    const base = resolveBaseWeeklyRate(raw, style === 'auto');
    return { pct: base.pct, source: base.source };
  } catch {
    return { pct: 0, source: 'ставка прогрессии недоступна' };
  }
}

function reasonSuffix(reason?: ArmReplanReason): string {
  if (!reason) return '';
  return ` · причина: ${reason} (${REASON_LABEL[reason]})`;
}

/**
 * Пересчитать остаток мезоцикла по факту дневника (детерминированно, без
 * мутации входного плана). Семантика и контракт — в шапке модуля.
 */
export function replanArmMesoFromFact(
  plan: ArmPlan | null | undefined,
  facts: ArmDiarySessionFact[] | null | undefined,
  opts?: ArmReplanOptions,
): ArmReplanResult {
  const o = opts || {};
  const reasonPart = reasonSuffix(o.reason);
  if (!plan || !Array.isArray(plan.weeks) || plan.weeks.length === 0) {
    return {
      plan: deepClone(plan || emptyPlan()),
      fromWeek: 1,
      frozenWeeks: 0,
      rebuiltWeeks: 0,
      changed: false,
      changes: [],
      rationale: [`Пересчёт с недели 1 по факту: недель плана нет — изменений нет${reasonPart}.`],
    };
  }

  const cloned = deepClone(plan);
  const weeks = cloned.weeks;
  const snapshot = (
    cloned.inputSnapshot && typeof cloned.inputSnapshot === 'object' ? cloned.inputSnapshot : {}
  ) as Partial<ArmBuilderInput>;
  const startRaw = String((snapshot as any).planStartWeek || (cloned as any).planStartWeek || '');
  const startIso = isIsoDate(startRaw) ? startRaw : '';
  const todayRaw = String(o.todayIso || '');
  const todayIso = isIsoDate(todayRaw) ? todayRaw : localIsoDate();
  const firstWeekNo = weekNumberOf(weeks[0], 0);
  const lastWeekNo = weekNumberOf(weeks[weeks.length - 1], weeks.length - 1);

  // fromWeek: явный opts → календарь (первая неделя, чей конец > сегодня) → первая неделя плана.
  let fromWeek: number;
  if (o.keepFrozen === false) {
    fromWeek = firstWeekNo;
  } else if (o.fromWeek != null && Number.isFinite(Number(o.fromWeek))) {
    fromWeek = Math.max(firstWeekNo, Math.round(Number(o.fromWeek)));
  } else if (startIso) {
    fromWeek = lastWeekNo + 1;
    for (let i = 0; i < weeks.length; i++) {
      const n = weekNumberOf(weeks[i], i);
      const endIso = shiftIsoDate(startIso, n * 7 - 1);
      if (endIso > todayIso) {
        fromWeek = n;
        break;
      }
    }
  } else {
    fromWeek = firstWeekNo;
  }

  // Замороженный префикс — ведущие недели с номером < fromWeek.
  let frozenCount = 0;
  for (let i = 0; i < weeks.length; i++) {
    if (weekNumberOf(weeks[i], i) < fromWeek) frozenCount++;
    else break;
  }
  const tailWeeks = weeks.slice(frozenCount);
  const factList = Array.isArray(facts)
    ? facts.filter((f): f is ArmDiarySessionFact => !!f && typeof f === 'object')
    : [];

  if (factList.length === 0 || fromWeek >= lastWeekNo || tailWeeks.length === 0) {
    let why: string;
    if (factList.length === 0) why = 'фактов дневника нет — план не изменён';
    else if (tailWeeks.length === 0 || fromWeek > lastWeekNo) why = 'остаток уже пройден/заморожен — план не изменён';
    else why = `неделя ${fromWeek} — последняя в плане, остаток не пересчитывается — план не изменён`;
    return {
      plan: cloned,
      fromWeek,
      frozenWeeks: frozenCount,
      rebuiltWeeks: 0,
      changed: false,
      changes: [],
      rationale: [`Пересчёт с недели ${fromWeek} по факту: ${why}${reasonPart}.`],
    };
  }

  // Факт по замороженному префиксу: per-exercise строки недель < fromWeek.
  const week1Iso = startIso || undefined;
  let cutoffIso: string | undefined;
  if (startIso) {
    if (frozenCount > 0) {
      const lastFrozenNo = weekNumberOf(weeks[frozenCount - 1], frozenCount - 1);
      cutoffIso = shiftIsoDate(startIso, lastFrozenNo * 7 - 1);
    } else {
      cutoffIso = shiftIsoDate(startIso, -1);
    }
  }
  let rows: ArmSetFeedbackRow[] = [];
  try {
    rows = armSetFeedbackFromFacts({
      plan: cloned,
      facts: factList,
      week1Iso,
      todayIso: cutoffIso,
    });
  } catch {
    rows = [];
  }
  const frozenRows = rows.filter((r) => Number(r.week) < fromWeek);
  const hasMappedFact = frozenRows.some((r) => r.status !== 'no_data');

  const statusByExercise = new Map<string, Set<ArmSetFeedbackStatus>>();
  const counts: Record<ArmSetFeedbackStatus, number> = {
    ahead: 0,
    behind: 0,
    missed: 0,
    on_track: 0,
    no_data: 0,
  };
  for (const r of frozenRows) {
    if (r.status in counts) counts[r.status] += 1;
    if (r.status === 'no_data') continue;
    const key = normName(r.exerciseName);
    if (!key) continue;
    let set = statusByExercise.get(key);
    if (!set) {
      set = new Set<ArmSetFeedbackStatus>();
      statusByExercise.set(key, set);
    }
    set.add(r.status);
  }

  // Fallback по мышцам, когда календарная привязка недель недоступна (нет старта/дат).
  const muscleStatus = new Map<string, ArmFactStatus>();
  let feedbackSummary = '';
  if (!hasMappedFact) {
    try {
      const fb = armFactFeedback(cloned, factList, { windowDays: 28 });
      feedbackSummary = fb.summary;
      for (const m of fb.muscles) {
        if (m.status !== 'no_data') muscleStatus.set(String(m.muscle).toLowerCase(), m.status);
      }
    } catch {
      muscleStatus.clear();
    }
  }

  const workMax = armWorkMaxOnly((snapshot as any)?.workMax);
  const step = progressionStep(snapshot);
  const disabledIncrease = o.reason === 'pain' || o.reason === 'missed';
  const painRirBump = o.reason === 'pain';
  const tailBefore = tailWeeks.map((wk) => JSON.stringify(wk));
  const changes: string[] = [];
  let increasedCount = 0;
  let holdRirCount = 0;
  let capBlockedCount = 0;
  let syncedSetsCount = 0;
  let sawAheadFeedback = false;

  for (let wi = frozenCount; wi < weeks.length; wi++) {
    const wk = weeks[wi];
    const weekNo = weekNumberOf(wk, wi);
    const working = isWorkingWeek(wk);
    for (const sess of wk.sessions || []) {
      for (const ex of (sess?.exercises || []) as ArmExercise[]) {
        if (!ex) continue;
        const exName = String(ex.name || (ex as any).exerciseName || '');
        const key = normName(exName);
        let action: 'increase' | 'hold_rir' | 'none' = 'none';
        const statuses = key ? statusByExercise.get(key) : undefined;
        if (statuses) {
          if (statuses.has('behind') || statuses.has('missed')) action = 'hold_rir';
          else if (statuses.has('ahead')) action = 'increase';
        } else if (muscleStatus.size > 0) {
          const ms = muscleStatus.get(String(ex.muscle || '').toLowerCase());
          if (ms === 'beat') action = 'increase';
          else if (ms === 'stalled') action = 'hold_rir';
        }
        if (action === 'increase') sawAheadFeedback = true;

        // Вес: опережение факта + кап workMax (глобальный инвариант для остатка).
        const capKg = workMaxCapFor(String(ex.muscle || ''), workMax);
        const maxAllowed = capKg > 0 ? floorHalf(capKg) : 0;
        const canIncrease = working && action === 'increase' && !disabledIncrease && step.pct > 0 && maxAllowed > 0;
        let weightFrom: number | null = null;
        let weightTo: number | null = null;
        let weightBlockedByCap = false;
        for (const ws of ex.workSets || []) {
          if (!ws) continue;
          const w = Number(ws.weight);
          if (!Number.isFinite(w) || w <= 0) continue;
          let nw = w;
          if (canIncrease) {
            if (w >= maxAllowed) {
              weightBlockedByCap = true;
            } else {
              let cand = roundHalf(w * (1 + step.pct / 100));
              if (cand <= w && w < LIGHT_WEIGHT_KG) cand = roundHalf(w + 0.5);
              if (cand > maxAllowed) cand = maxAllowed;
              if (cand > w) nw = cand;
              else weightBlockedByCap = true;
            }
          }
          if (maxAllowed > 0 && nw > maxAllowed) nw = maxAllowed;
          if (nw !== w) {
            ws.weight = nw;
            if (weightFrom == null) {
              weightFrom = w;
              weightTo = nw;
            }
          }
        }
        if (weightFrom != null && weightTo != null) {
          increasedCount++;
          changes.push(
            `Н${weekNo}: ${exName} — вес ${weightFrom}→${weightTo} кг (опережение факта, шаг +${step.pct}% «${step.source}», кап workMax ${capKg} кг).`,
          );
        } else if (weightBlockedByCap) {
          capBlockedCount++;
        }

        // RIR+1 (кап 5): причина pain — все рабочие упражнения; behind/missed — только они.
        if (working && (painRirBump || action === 'hold_rir')) {
          let rirChanged = false;
          if (Number.isFinite(Number(ex.rir))) {
            const nr = Math.min(RIR_CAP, Number(ex.rir) + 1);
            if (nr !== Number(ex.rir)) {
              ex.rir = nr;
              rirChanged = true;
            }
          }
          for (const ws of ex.workSets || []) {
            if (!ws || (ws as any).rir == null) continue;
            const raw = Number((ws as any).rir);
            if (!Number.isFinite(raw)) continue;
            const nr = Math.min(RIR_CAP, raw + 1);
            if (nr !== raw) {
              (ws as any).rir = nr;
              rirChanged = true;
            }
          }
          if (rirChanged) {
            holdRirCount++;
            changes.push(
              `Н${weekNo}: ${exName} — RIR+1 (кап ${RIR_CAP}; ${painRirBump ? 'причина pain' : 'факт behind/missed'}, практика).`,
            );
          }
        }

        // Инвариант sets === workSets.length для остатка (как в пассах arm-builder).
        if (Array.isArray(ex.workSets) && ex.workSets.length > 0 && Number(ex.sets) !== ex.workSets.length) {
          const oldSets = ex.sets;
          ex.sets = ex.workSets.length;
          syncedSetsCount++;
          changes.push(`Н${weekNo}: ${exName} — sets ${oldSets}→${ex.sets} (синхронизация с workSets).`);
        }
      }
    }
  }

  // Возврат к нагрузке (reason pain + существующие caps в inputSnapshot.returnToLoad).
  let returnToLoadApplied = false;
  const rtRaw = (snapshot as any)?.returnToLoad;
  if (o.reason === 'pain' && rtRaw && typeof rtRaw === 'object') {
    try {
      // Волна 20 (review): caps учитывают per-exercise максимумы из снимка плана.
      const rawByEx = (snapshot as any)?.workMaxByExercise;
      const workMaxByExercise =
        rawByEx && typeof rawByEx === 'object' ? (rawByEx as Record<string, number>) : undefined;
      applyArmReturnToLoadCaps(tailWeeks, workMax, rtRaw as ArmReturnToLoadApply, workMaxByExercise);
      cloned.returnToLoadApplied = { ...(rtRaw as ArmReturnToLoadApply), applied: true };
      returnToLoadApplied = true;
      const rt = rtRaw as ArmReturnToLoadApply;
      changes.push(
        `Н${fromWeek}–${lastWeekNo}: возврат к нагрузке (${rt.phase}) — вес ≤ ${rt.maxLoadPct}% workMax, RIR ≥ ${rt.minRir}, холд ≤ ${rt.maxHoldSeconds}с (практика/эвристика).`,
      );
    } catch {
      returnToLoadApplied = false;
    }
  }

  // Страховка: если остаток изменился (например, caps), но построчных строк нет — фиксируем факт.
  const changedTailWeeks: number[] = [];
  for (let i = 0; i < tailWeeks.length; i++) {
    if (JSON.stringify(tailWeeks[i]) !== tailBefore[i]) {
      changedTailWeeks.push(weekNumberOf(tailWeeks[i], frozenCount + i));
    }
  }
  if (changedTailWeeks.length > 0 && changes.length === 0) {
    changes.push(`Н${fromWeek}–${lastWeekNo}: остаток пересчитан по факту (недели ${changedTailWeeks.join(', ')}).`);
  }

  const rationale: string[] = [];
  let factSummary: string;
  if (hasMappedFact) {
    factSummary = `ahead ${counts.ahead} · behind ${counts.behind} · missed ${counts.missed} · on_track ${counts.on_track}; недели < ${fromWeek} заморожены, пересчитаны ${fromWeek}–${lastWeekNo}`;
  } else if (feedbackSummary) {
    factSummary = `${feedbackSummary}; недели < ${fromWeek} заморожены, пересчитаны ${fromWeek}–${lastWeekNo}`;
  } else {
    factSummary = `недели < ${fromWeek} заморожены, пересчитаны ${fromWeek}–${lastWeekNo}`;
  }
  rationale.push(`Пересчёт с недели ${fromWeek} по факту: ${factSummary}${reasonPart}.`);

  if (o.reason === 'pain') {
    rationale.push(
      `⚠️ Причина pain: веса без накрутки; RIR+1 (кап ${RIR_CAP}) на рабочие недели остатка${returnToLoadApplied ? '; применены caps возврата к нагрузке из inputSnapshot.returnToLoad' : ''} — практика/эвристика, не медицинское назначение.`,
    );
  } else if (o.reason === 'missed') {
    rationale.push(
      '📅 Причина missed: повышение веса по опережению отключено; недобранные упражнения — вес без изменений и RIR+1 (практика).',
    );
  } else if (o.reason === 'time') {
    rationale.push(
      '⏱ Причина time: учтено в пересчёте; сокращение дней/недель — вручную в Арм-конструкторе (движок не убирает сессии).',
    );
  } else if (o.reason === 'equipment') {
    rationale.push(
      '🧰 Причина equipment: пересчёт на исходном оборудовании из inputSnapshot; смена инвентаря — в Арм-конструкторе.',
    );
  }
  if (increasedCount > 0) {
    rationale.push(
      `📈 Опережение факта: шаг +${step.pct}% (${step.source}) к весам ${increasedCount} упр./нед. остатка с капом workMax.`,
    );
  }
  if (holdRirCount > 0 && !painRirBump) {
    rationale.push(`🔁 Факт behind/missed: вес без накрутки, RIR+1 (кап ${RIR_CAP}) — практика (arm-set-feedback).`);
  }
  if (capBlockedCount > 0) {
    rationale.push(
      `⛔ Часть упражнений (${capBlockedCount} упр./нед.) уже на капе workMax или без известного workMax — вес не повышен.`,
    );
  }
  if (syncedSetsCount > 0) {
    rationale.push(`🧩 Синхронизировано sets = workSets.length (${syncedSetsCount} упр./нед. остатка).`);
  }
  if (returnToLoadApplied) {
    const rt = (snapshot as any)?.returnToLoad as ArmReturnToLoadApply;
    rationale.push(
      `🩹 Возврат к нагрузке (${rt.phase}): вес ≤ ${rt.maxLoadPct}% workMax, RIR ≥ ${rt.minRir}, холд ≤ ${rt.maxHoldSeconds}с — практика/эвристика, не медицинское назначение.`,
    );
  }
  if (step.pct === 0 && sawAheadFeedback) {
    rationale.push(`ℹ️ Ставка прогрессии 0%/нед — веса по опережению не повышались (${step.source}).`);
  }
  if (changes.length === 0 && changedTailWeeks.length === 0 && !returnToLoadApplied) {
    rationale.push('Изменений нагрузки нет — план оставлен без изменений (только обоснование).');
  }
  if (changes.length > 0 || rationale.length > 1) {
    rationale.push('Подсказки — практика/эвристика, не медицинское назначение.');
  }

  const changed = changes.length > 0 || changedTailWeeks.length > 0 || returnToLoadApplied;
  let outPlan: ArmPlan = cloned;
  if (changed) {
    cloned.rationale = [...(Array.isArray(cloned.rationale) ? cloned.rationale : []), ...rationale];
    try {
      outPlan = refreshArmPlanSnapshot(cloned, cloned.level || String((snapshot as any).level || '') || 'intermediate');
    } catch {
      outPlan = cloned;
    }
  }
  return {
    plan: outPlan,
    fromWeek,
    frozenWeeks: frozenCount,
    rebuiltWeeks: tailWeeks.length,
    changed,
    changes,
    rationale,
  };
}

/** Строки для UI/отчёта: обоснование пересчёта + конкретные изменения. */
export function armReplanLines(result: ArmReplanResult | null | undefined): string[] {
  if (!result) return [];
  const rationale = Array.isArray(result.rationale)
    ? result.rationale.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    : [];
  const changes = Array.isArray(result.changes)
    ? result.changes.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    : [];
  return [...rationale, ...changes];
}
