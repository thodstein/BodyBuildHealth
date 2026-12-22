/**
 * strength-sport-ss-cycle-to-plan.engine.ts — интернет-цикл → StrengthSportPlan.
 * Два режима (выбор пользователя, дефолт faithful):
 * - faithful (дословный): сеты/повторы/% из шаблона 1-в-1, веса = ПМ × % (×tmFactor),
 *   БЕЗ дрейфа pmForWeek и БЕЗ авто-срезок объёма (ACWR/outside/VBT не режут —
 *   это и есть «дословно»). Безопасность: травмы (gentle ×0.6-0.7, RIR+1) и
 *   фолбэк снарядов (STRONG_FALLBACK_COEFF + бейдж) применяются всегда.
 * - adapt: faithful + поверх гарды билдера (ACWR/outside/VBT объём, RIR-шифты,
 *   pmForWeek-дрейф по лифту, per-lift VBT-history, diaryTrend-e1RM, HRV-вес,
 *   весогонка-объём).
 * Привязка к дате старта: mock/taper-недели из meta якорятся к competitionDate
 * в rationale (строка «якорь: mock нед N → дата»), порядок недель не меняем.
 */
import { getSSCycleById } from '../../data/ss-cycles/ss-cycle-index';
import type { SSCycleTemplate, SSDaySpec, SSExerciseSpec } from '../../data/ss-cycles/ss-types';
import { mondayOfIso } from '../../core/local-date';
import {
  basePmFor,
  isOly,
  isStrong,
  gentleFactor,
  usedPlaceholderKeysForPlan,
  applyStrongmanMedleyOverrides,
} from './strength-sport-pool.engine';
import { rirForWeek, phaseForWeek, pmForWeek } from './strength-sport-progression';
import { tempoForSS, restForSS } from './strength-sport-loading';
import { warmupRampFor } from './strength-sport-warmup';
import {
  EVENT_META,
  STRONG_FALLBACK_COEFF,
  isCarry as isCarryEvent,
  isVehicleWeightEvent,
} from './strength-sport-event-types';
import { SS_TAG_MUSCLES } from './strength-sport-day-types';
import { clampTaperWeeks, resolveTaperPlan } from './strength-sport-taper.engine';
import { applyDUP } from './strength-sport-dup';
import {
  applyVolumeByLift,
  applyVolumePipeline,
  clampVolumeWaveAmp,
  volumeWaveFactor,
  type VolumePipelineResult,
  type VolumeScope,
} from './strength-sport-volume-wave.engine';
import { sessionLimitsFor } from './strength-sport-limits';
import { applyIntensity } from './strength-sport-intensity';
import { volumeMultForExercise } from './strength-sport-specialization';
import {
  collectRawWeakPoints,
  computeSsWeeklyBudget,
  orderByMethodSS,
  resolveWeekDateTaper,
  sanitizeStrengthPedNames,
  ssRecoveryMultWithHrv,
  trendForLift,
  vbtHistLossPctFor,
  vbtThresholdsFor,
  weakMultForExercise,
} from './strength-sport-shared-guards.engine';
import { outsideFrequencyPenalty } from '../outside-load.engine';
import { conditioningForWeek } from './strength-sport-conditioning';
import {
  buildWeightCutProtocolSS,
  weightCutVolumeMultiplierSS,
  validateWeightCutProtocolSS,
  WEIGHT_CUT_DISCLAIMER,
} from './strength-sport-weight-cut.engine';
import { sessionDateFor } from './strength-sport-ta-dates.engine';
import { assessBeginnerReadiness } from './strength-sport-ta-readiness.engine';
import { checkLiftRatios } from './strength-sport-ta-ratios.engine';
import { auditVolumeAndIntensity } from './strength-sport-ta-volume-audit.engine';
import { auditInol } from './strength-sport-ta-inol.engine';
import { forecastPeak } from './strength-sport-ta-forecast.engine';
import { mastersInfo } from './strength-sport-ta-masters.engine';
import { femalePhasePlan, femaleScreen } from './strength-sport-ta-female.engine';
import { buildMockMeet, mockMeetFromExplicitWeek } from './strength-sport-ta-mock.engine';
import {
  buildStrongmanMock,
  buildStrongmanMockFromWeek,
  isStrongmanMockEventId,
} from './strength-sport-sm-mock.engine';
import { buildAutoregulation } from './strength-sport-ta-autoregulation.engine';
import { buildWLMeetPlan, type WLStrategy } from './strength-sport-attempts.engine';
import { velocityWeightAdjustFactor, diagnoseVelocityLossEwma, vbtHistoryForLift } from './strength-sport-vbt.engine';
import { getExerciseByIdFull as getExerciseById } from '../../core/exercise-catalog';
import { outsideVolumeMultiplier, type OutsideLoad } from '../outside-load.engine';
import { bulgarianGate } from './strength-sport-ss-selector.engine';
import { recomputeWeekTotals, recomputeAllWeekTotals } from './strength-sport-aggregates';
import {
  adaptSSCycleTemplateForProfile,
  evaluateExerciseSafetyForProfile,
  evaluateProgramForProfile,
  type StrengthSportGateAdaptation,
  type StrengthSportGateProfile,
} from './strength-sport-program-gates.engine';
import { checkinScoreNeedsDeloadSS, readinessSafetyWarningsSS } from './strength-sport-planner-pro.engine';
import { buildDeterministicPlanId, buildPlanSource, hashInputSnapshot } from './strength-sport-plan-source.engine';
import { boundDecisionTrace } from './strength-sport-exercise-selection.engine';
import type { StrengthSportDecisionTraceWeek } from './strength-sport-plan-explanations.engine';
import { CYCLES_GUIDE_NOT_STATED_SOURCE, CYCLES_GUIDE_SOURCE_MAP } from './strength-sport-cycles-guide.engine';
import type {
  StrengthSportInput,
  StrengthSportPlan,
  StrengthSportWeek,
  StrengthSportWorkMax,
  StrengthSportSession,
  StrengthSportExercise,
  StrengthSportSet,
  StrengthSportMockMeet,
} from './strength-sport.types';

export type SSCycleMode = 'faithful' | 'adapt';

export interface BuildSSCycleOpts {
  cycleMode?: SSCycleMode; // дефолт faithful (дословный)
  bodyweight?: number;
  sex?: 'male' | 'female';
  /** Волна 2A: внешний id плана (год/импорт/вызовы); по умолчанию детерминированный ss_catalog_<hash>. */
  planId?: string;
}

function round25(v: number): number {
  return Math.round(v / 2.5) * 2.5;
}

function phaseForCycleWeek(t: SSCycleTemplate, w: number, fallback: string): string {
  const ph = t.meta.phases?.find((p) => w >= p.weekStart && w <= p.weekEnd)?.phase;
  if (!ph) return fallback;
  if (ph === 'base') return 'accumulation';
  if (ph === 'build') return 'intensification';
  if (ph === 'peak' || ph === 'test') return 'peaking';
  if (ph === 'deload') return 'deload';
  if (ph === 'taper') return 'peaking';
  return fallback;
}

function exMeta(
  id: string,
  fallbackName: string,
  fallbackGroup: string,
): { name: string; group: string; pattern: string } {
  try {
    const main: any = (getExerciseById as any)(id);
    if (main) {
      return {
        name: main.name || fallbackName || id,
        group: main.group || fallbackGroup || 'legs',
        pattern: main.movementPattern || (main as any).pattern || 'unknown',
      };
    }
  } catch {
    /* каталог недоступен — фолбэк ниже */
  }
  return { name: fallbackName || id, group: fallbackGroup || 'legs', pattern: 'unknown' };
}

function baseForExercise(ex: SSExerciseSpec, workMax: StrengthSportInput['workMax']): number {
  if (ex.bodyweight) return 0;
  let base: number;
  if (ex.base && typeof (workMax as any)[ex.base] === 'number' && (workMax as any)[ex.base] > 0) {
    base = (workMax as any)[ex.base];
  } else {
    base = basePmFor(ex.id, workMax);
  }
  if (ex.baseMult) base = base * ex.baseMult;
  return base;
}

// TP-C-04: VBT-пороги, потеря скорости, тренд, бюджет, порядок методик,
// weak-point множитель и дат-тейпер — в strength-sport-shared-guards.engine.ts.
// (единый resolveSessionDateTaper: пол +1 д, WL technique/cessation, Winwood/WL_TAPER + toro4).

// pct от фактического веса и базы; bodyweight/нулевой вес/нулевая база не трогаются.
function pctFromWeight(weight: number, base: number): number | null {
  if (!(Number(base) > 0) || !(Number(weight) > 0)) return null;
  return Math.round((Number(weight) / Number(base)) * 100);
}

// Явно размеченная mock-неделя: карточка строится из ФАКТИЧЕСКИХ заявок недели,
// иначе при attemptsFromForecast/aggressive карточка (от attemptMax) расходилась с планом.
// (mockMeetFromExplicitWeek — в strength-sport-ta-mock.engine: нужна и при refresh.)

// После DUP/интенсив-техники: у сетов, чей вес реально изменён, pct = вес / база.
function refreshPctAfterWeightMutation(
  weeks: StrengthSportWeek[],
  baseOf: WeakMap<StrengthSportExercise, number>,
  weightsBefore: WeakMap<StrengthSportExercise, number[]>,
): void {
  for (const wk of weeks) {
    for (const sess of wk.sessions || []) {
      for (const ex of sess.exercises || []) {
        const base = baseOf.get(ex) ?? 0;
        const before = weightsBefore.get(ex);
        if (!(base > 0) || !before) continue;
        ex.workSets = (ex.workSets || []).map((ws, i) => {
          const p = before[i] != null && before[i] !== ws.weight ? pctFromWeight(ws.weight, base) : null;
          return p == null ? ws : { ...ws, pct: p };
        });
      }
    }
  }
}

// HRV — advisory (buildAutoregulation); вес не автоправляется.

// Mock-сессия недели (3+3 попытки по IWF): замена последнего дня, разминка до opener.
function mockSessionFor(
  w: number,
  day: number,
  mock: NonNullable<ReturnType<typeof buildMockMeet>>,
  pm: StrengthSportWorkMax,
  phase: string,
  sessionDate: string | null,
  sessionTime?: 'morning' | 'evening',
): StrengthSportSession {
  const mkExercise = (
    id: string,
    name: string,
    weights: [number, number, number],
    warmup: Array<{ pct: number; weight: number; reps: number }> | undefined,
    pmKg: number,
  ): StrengthSportExercise => {
    const meta = exMeta(id, name, 'olympic');
    const workSets: StrengthSportSet[] = weights.map((wt) => ({
      reps: 1,
      rir: 1,
      weight: wt,
      pct: pmKg > 0 ? Math.round((wt / pmKg) * 100) : 0,
      tempo: tempoForSS(id, 'тяж', phase),
      restSeconds: restForSS('тяж', true, id, 0.95),
    }));
    return {
      id,
      name,
      group: meta.group,
      pattern: meta.pattern,
      role: 'primary',
      character: 'тяж',
      sets: workSets.length,
      reps: '1',
      rir: 1,
      weight: Math.max(...weights),
      workSets,
      // Разминка mock идёт до opener (pct здесь — доля от opener, в сете — % от ПМ).
      warmupSets: (warmup || []).map(
        (x) => ({ reps: x.reps, rir: 2, weight: x.weight, pct: Math.round(x.pct * 100) }) as StrengthSportSet,
      ),
      tempo: tempoForSS(id, 'тяж', phase),
      restSeconds: restForSS('тяж', true, id, 0.95),
      comment: 'Mock-заявка по IWF (1 кг, 20-кг правило)',
      isCompetitionLift: true,
    } as StrengthSportExercise;
  };
  return {
    day,
    week: w,
    sessionTag: 'mock_meet',
    date: sessionDate || undefined,
    time: sessionTime,
    character: 'тяж',
    focus: 'Mock-старт 3+3 (симуляция)',
    exercises: [
      mkExercise('snatch', 'Рывок — mock-заявка', mock.snatch, mock.snatchWarmup, pm.snatch ?? 0),
      mkExercise('clean_and_jerk', 'Толчок — mock-заявка', mock.cleanJerk, mock.cleanJerkWarmup, pm.cleanJerk ?? 0),
    ],
    durationMin: 90,
  } as StrengthSportSession;
}

export function buildSSCyclePlan(
  templateOrId: SSCycleTemplate | string,
  input: StrengthSportInput,
  opts?: BuildSSCycleOpts,
): StrengthSportPlan {
  const rawTemplate = typeof templateOrId === 'string' ? getSSCycleById(templateOrId) : templateOrId;
  if (!rawTemplate) throw new Error(`SS-цикл не найден: ${String(templateOrId)}`);
  let t = rawTemplate;
  const mode = opts?.cycleMode || 'faithful';
  // Волна 2A (TP-C-01/TP-C-02): канонический хэш эффективного входа пути A.
  // Шаблон и режим сборки (faithful/adapt) входят в хэш: разные программы/режимы
  // не делят один детерминированный plan.id (UI кладёт cycleId/cycleMode в input —
  // тогда hash совпадает с hashInputSnapshot(input); opts переопределяют bodyweight/sex).
  const hashInput = {
    ...input,
    cycleId: t.meta.id,
    cycleMode: mode,
    ...(Array.isArray((input as any).peds) ? { peds: sanitizeStrengthPedNames((input as any).peds) } : {}),
    ...(opts?.bodyweight !== undefined ? { bodyweight: opts.bodyweight } : {}),
    ...(opts?.sex !== undefined ? { sex: opts.sex } : {}),
  };
  const inputHash = hashInputSnapshot(hashInput);
  const weeks = t.meta.weeks;
  const goal = input.goal || 'strength';
  // PRO-гейты (Nov 2026).
  const readiness =
    t.meta.mode === 'weightlifting' && (input.level as string) === 'beginner'
      ? assessBeginnerReadiness((input as any).beginnerReadiness)
      : undefined;
  const masters = mastersInfo((input as any).age, (input as any).sex);
  const female =
    (input as any).sex === 'female' ? femaleScreen((((input as any).femaleScreen as any) || {}) as any) : null;
  const ssMode = t.meta.mode === 'hybrid' ? input.mode || 'hybrid' : t.meta.mode;
  const tm = t.meta.tmFactor ?? 1;
  // Неделя 1 стартует с понедельника: UI нормализует дату, но прямой вызов
  // (год/сохранённый план/тест) мог передать любой день — даты и тейпер
  // считаются от понедельника, иначе «5 дней подряд» и сдвиг cessation.
  const startDateIso =
    mondayOfIso(String((input as any).startDate ?? '')) || ((input as any).startDate as string | undefined);
  const phasePlan = femalePhasePlan(input, startDateIso, weeks);
  const phaseWeeks = new Set(phasePlan.weeks);
  const eq = (input.equipment || []).map((s) => String(s).toLowerCase());
  const hasSpecialty = eq.includes('other') || eq.includes('specialty') || eq.length === 0;
  const sex = (opts?.sex || (input as any).sex) as 'male' | 'female' | undefined;
  const acwr = (input as any).acwr as { ratio: number; zone: string } | null | undefined;
  const vLoss = (input as any).velocityLossPct as number | undefined;
  const vHist = (input as any).velocityHistory as Record<string, number[]> | undefined;
  const trends = (input as any).diaryTrend as Array<{ lift: string; changePct: number }> | null | undefined;
  const outM = outsideVolumeMultiplier(input.outsideLoad as OutsideLoad) || 1;
  const bwForWc = (opts?.bodyweight || (input as any).bodyweight || 80) as number;
  const sexForWc = ((opts?.sex || (input as any).sex || 'male') === 'female' ? 'female' : 'male') as 'male' | 'female';
  // Весогонка — протокол как в билдере (объём режем только в adapt, валидация — всегда)
  const wcProtoInput: any = (input as any).weightCutProtocolSS || (input as any).weightCutProtocol || null;
  const wcLossKg: number | null = typeof (input as any).weightCutKg === 'number' ? (input as any).weightCutKg : null;
  let wcProto: any = null;
  try {
    wcProto =
      wcProtoInput ||
      (wcLossKg ? buildWeightCutProtocolSS(wcLossKg, { startWeightKg: bwForWc, discipline: ssMode } as any) : null);
  } catch {
    wcProto = wcProtoInput || null;
  }

  const rationale: string[] = [];
  const warnings: string[] = [];
  const errors: string[] = [];
  rationale.push(`📚 Интернет-цикл: ${t.meta.title} · режим ${mode === 'faithful' ? 'дословный' : 'адаптированный'}`);
  if (tm !== 1) rationale.push(`Training max ×${tm} (проценты от 90% ПМ)`);
  // Частота для гейта — выбор пользователя в вилке цикла [sessionsPerWeek..sessionsPerWeekMax].
  const gateDays = (() => {
    const chosen = input.daysPerWeek || t.meta.sessionsPerWeek;
    const hi = t.meta.sessionsPerWeekMax;
    return hi != null ? Math.max(t.meta.sessionsPerWeek, Math.min(chosen, hi)) : chosen;
  })();
  if (t.meta.bulgarian) {
    // P0-гейт безопасности: болгарский daily-max — высокорисковый протокол
    // (6 дней максимумов подряд). Раньше гейт жил ТОЛЬКО в раннере (rankSSCycle)
    // и обходился прямым buildSSCyclePlan — из годового плана и из сохранённого
    // cycleId (вариант/мост), где раннер не участвует. Здесь единая точка для
    // всех трёх путей: заблокированный daily-max НЕ собирается (fail-closed).
    const block = bulgarianGate({
      mode: ssMode as any,
      level: (input.level as any) || 'intermediate',
      daysPerWeek: gateDays,
      weeks: t.meta.weeks,
      acwrZone: (acwr as any)?.zone || null,
      cycleConsent: !!(input as any).cycleConsent,
      age: (input as any).age,
    });
    if (block) {
      throw new Error(
        `Болгарский daily-max недоступен: ${block}. Выберите другой цикл — в подборе он помечен «stretch».`,
      );
    }
    rationale.push('⚠ Daily-max протокол: максимумы дня — явное согласие получено, гейт уровня/возраста/ACWR пройден');
  }
  // TP-A-03 (P0-2): preflight гейтов профиля — fail-closed для faithful и adapt.
  // Сырой противопоказанный шаблон не собирается: либо адаптация (замены/фолбэк),
  // либо понятная ошибка. Болгарский daily-max проверен выше своим каноническим текстом.
  const gateProfile: StrengthSportGateProfile = {
    injuries: input.injuries,
    excludedExercises: input.excludedExercises,
    mobilityRestrictions: input.mobilityRestrictions,
    equipment: input.equipment,
    level: input.level as any,
    age: input.age,
    sex: input.sex,
    acwrZone: (acwr as any)?.zone ?? null,
    cycleConsent: !!(input as any).cycleConsent,
    weightCutKg: typeof (input as any).weightCutKg === 'number' ? (input as any).weightCutKg : undefined,
    allowExotic: (input as any).allowExotic,
    avoidAxialLoad: (input as any).avoidAxialLoad,
  };
  const gateEval = evaluateProgramForProfile(t, gateProfile);
  const mockAllowedByProfile = ['snatch', 'clean_and_jerk'].every(
    (id) => evaluateExerciseSafetyForProfile(id, gateProfile).allowed,
  );
  const gateBlockers = gateEval.blockers;
  if (gateBlockers.length > 0) {
    throw new Error(`Шаблон «${t.meta.title}» несовместим с профилем: ${gateBlockers.join('; ')}`);
  }
  let gateAdaptations: StrengthSportGateAdaptation[] = [];
  const hasGateConflicts = gateEval.conflictIds.length > 0 || gateEval.adaptations.length > 0;
  if (hasGateConflicts) {
    const adapted = adaptSSCycleTemplateForProfile(t, gateProfile);
    if (adapted.blockers.length > 0) {
      throw new Error(`Шаблон «${t.meta.title}» несовместим с профилем: ${adapted.blockers.join('; ')}`);
    }
    // Глубокая копия: исходный шаблон/реестр не мутируются.
    t = adapted.template;
    gateAdaptations = adapted.adaptations;
    for (const a of gateAdaptations) {
      rationale.push(`🛡 Адаптация шаблона: ${a.fromId} → ${a.toId} (${a.kind}: ${a.reason})`);
    }
    if (gateAdaptations.length > 0) {
      const kinds = [...new Set(gateAdaptations.map((a) => a.kind))].join(', ');
      warnings.push(
        `🛡 Адаптация шаблона под профиль: замен ${gateAdaptations.length} (${kinds}) — подробности в rationale`,
      );
    }
  }
  // Предупреждения гейта (без дублей с существующими блоками весогонки/masters; максимум 2–3 строки).
  const gateWarnings = gateEval.warnings.filter((w) => !/^Весогонка\s+−/.test(w) && !/^Masters 40\+:/.test(w));
  for (const w of gateWarnings.slice(0, gateAdaptations.length > 0 ? 2 : 3)) warnings.push(w);
  if (wcProto) {
    try {
      for (const e of validateWeightCutProtocolSS(wcProto, { bodyweightKg: bwForWc, sex: sexForWc })) warnings.push(e);
    } catch {
      /* валидация весогонки недоступна */
    }
    const loss = (wcProto as any).targetLossKg ?? wcLossKg ?? '?';
    rationale.push(`Весогонка: −${loss}кг (вода/Na/угли по протоколу, объём режется в adapt)`);
    rationale.push(`⚠ Весогонка: ${WEIGHT_CUT_DISCLAIMER}`);
  }
  // Якорь к дате старта
  if (input.competitionDate) {
    const anchors: string[] = [];
    if (t.meta.mockWeeks?.length) anchors.push(`mock нед ${t.meta.mockWeeks.join(',')}`);
    if (t.meta.taperWeeks?.length) anchors.push(`тейпер нед ${t.meta.taperWeeks.join(',')}`);
    if (anchors.length)
      rationale.push(`⚓ Якорь к старту ${input.competitionDate}: ${anchors.join(' · ')} (порядок недель не меняем)`);
  }
  // PRO: mock-недели ТА подписаны (симуляция старта — не просто «тяжёлая неделя»).
  // Стронг- mock — симуляция соревновательных ИВЕНТОВ (лог/тяга/переноски/камни/медли),
  // IWF 3+3 к нему неприменим; сессии из шаблона не заменяются.
  if (t.meta.mockWeeks?.length) {
    if (!mockAllowedByProfile) {
      warnings.push(
        `Mock-недели ${t.meta.mockWeeks.join(', ')}: пропущены — профиль исключает/ограничивает snatch/clean_and_jerk`,
      );
    } else if (t.meta.mode === 'weightlifting') {
      rationale.push(
        `🏁 Mock-недели ${t.meta.mockWeeks.join(', ')}: заявки 92/97/102% — симуляция старта (объём урезан, свежесть под пик)`,
      );
    } else if (t.meta.mode === 'strongman') {
      rationale.push(
        `🏁 Mock-недели ${t.meta.mockWeeks.join(', ')}: симуляция ивентов (лог/тяга/переноски/камни/медли) — не IWF 3+3`,
      );
    } else {
      rationale.push(
        `🏁 Mock-недели ${t.meta.mockWeeks.join(', ')}: соревновательный контекст цикла (симуляция старта, не IWF 3+3)`,
      );
    }
  }

  const fallbackUsed = new Set<string>();
  let gentleUsed = false;
  let femaleCoeffApplied = false;
  let contestProgressionApplied = false;
  const pullBaseWarned = new Set<string>();
  const weeksData: StrengthSportWeek[] = [];
  const contestEvents: any[] = Array.isArray((input as any).contest?.events) ? (input as any).contest.events : [];
  // HRV-история (parity builder): только из снимка входа `hrvHistory`, без storage.
  const recoveryHrv = ssRecoveryMultWithHrv({
    bodyFat: (input as any).bodyFat,
    leanMass: (input as any).leanMass,
    sleepHours: (input as any).sleepHours,
    stressLevel: (input as any).stressLevel,
    hrvHistory: (input as any).hrvHistory,
  });
  if (recoveryHrv.note) rationale.push(recoveryHrv.note);
  const budget = computeSsWeeklyBudget({
    level: input.level,
    peds: input.peds,
    pedDoses: (input as any).pedDoses,
    courseIntensity: (input as any).courseIntensity,
    isWeightCut: !!wcProto,
    labMrvMultiplier: (input as any).labMrvMultiplier,
    calorieSurplus: (input as any).calorieSurplus,
    proteinPerKg: (input as any).proteinPerKg,
    recoveryMult: recoveryHrv.recoveryMult,
  });
  const rawWeak = collectRawWeakPoints(input);
  const focusAny = (input as any).focus as string | null | undefined;
  let freqPenalty = 0;
  try {
    freqPenalty = outsideFrequencyPenalty(input.outsideLoad as OutsideLoad) || 0;
  } catch {
    freqPenalty = 0;
  }
  let methodologyNoted = false;
  let dateTaperApplied = false;
  let outerTaperApplied = false;
  const outerTaperWeeksInfo: Array<{
    weekFromEnd: number;
    volMult: number;
    intMult: number;
    deload: boolean;
  }> = [];
  // Волна объёма (параметр пользователя): в adapt раскладывается по рабочим
  // неделям, в faithful объём держится по источнику (честное предупреждение).
  const waveAmp = clampVolumeWaveAmp((input as any).volumeWavePct);
  // P0-1: ПЭД-контекст не расширяет лимиты сессии (onCourse не передаётся).
  const waveLimitsBase = sessionLimitsFor(input.level, (input as any).trainingYears);
  const waveScope: VolumeScope =
    (input as any).volumeWaveScope === 'classics'
      ? 'classics'
      : (input as any).volumeWaveScope === 'accessories'
        ? 'accessories'
        : 'all';
  const mastersVolPct = Math.max(0, Math.min(20, Math.round(Number((input as any).mastersVolumePct) || 0)));
  // По-лифтовая волна (если задана).
  const byLiftCfg: Record<string, unknown> | null = (input as any).volumeWaveByLift || null;
  const hasByLift = !!byLiftCfg && ['snatch', 'cleanJerk', 'squat', 'pull'].some((k) => Number(byLiftCfg[k]) > 0);
  const byLiftReport: Array<{
    week: number;
    before: number;
    after: number;
    families: Array<{ family: string; factor: number; before: number; after: number }>;
  }> = [];
  let waveIdx = 0;
  const volumeReport: Array<VolumePipelineResult & { week: number }> = [];
  const deepWeeks: number[] = [];
  const checkinDeload = checkinScoreNeedsDeloadSS(input.checkinScore);
  let focusWeakNoted = false;
  let checkinDeloadApplied = false;
  const dateTaperOnTemplateTaperWeeks = new Set<number>();
  const explicitMockWeekNos = new Set<number>();
  const exBase = new WeakMap<StrengthSportExercise, number>();
  let generatedMock: StrengthSportMockMeet | null = null;
  let generatedMockWeek: number | null = null;
  // Заявки/mock — от того же attemptMax, что и wlMeetPlan (учёт attemptsFromForecast).
  const strategy = ((input as any).contestStrategy || 'balanced') as WLStrategy;
  const forecastForAttempts =
    t.meta.mode === 'weightlifting'
      ? forecastPeak(input.workMax || {}, {
          weeks,
          level: (input.level as string) || 'intermediate',
          goal,
          sex: (input as any).sex,
        }) || undefined
      : undefined;
  const attemptMax: StrengthSportWorkMax =
    (input as any).attemptsFromForecast === true && forecastForAttempts
      ? forecastForAttempts.projectedMax
      : input.workMax || {};

  for (let w = 1; w <= weeks; w++) {
    const days: SSDaySpec[] = t.weeks[w - 1] || [];
    const fallbackPhase = phaseForWeek(w, weeks, goal, ssMode as any);
    const cyclePhase = phaseForCycleWeek(t, w, fallbackPhase) as any;
    // Делод-недели помечаем фазой deload: раньше wk.deload=true стоял рядом
    // с phase='accumulation' (разметка цикла: base), и UI/отчёт писали
    // «накопление» на разгрузочной неделе.
    const isDeload = cyclePhase === 'deload' || t.meta.deloadWeeks?.includes(w);
    const phase = (isDeload ? 'deload' : cyclePhase) as any;
    const isTaper = !!t.meta.taperWeeks?.includes(w);
    // Явно размеченная mock-неделя (заявки в данных) не тейперится датой/внешним
    // тейпером: иначе 3 попытки превращаются в 2 и веса режутся.
    const explicitMockWeek =
      t.meta.mode === 'weightlifting' &&
      days.some((d) =>
        d.exercises.some(
          (e) =>
            e.mock === true ||
            (/заявка|тест|mock/i.test(e.name || '') && e.sets.filter((x) => x.reps === 1 && x.pct >= 0.9).length >= 3),
        ),
      );
    if (explicitMockWeek) explicitMockWeekNos.add(w);
    // Внешний тапер плана (taperWeeks, peaking) — как в билдере; шаблонный тейпер не дублируем.
    // taperWeeks клампим к 0..2 (UI предлагает 1/2; W-3 не обещаем и не применяем).
    const taperWeeksOuter = clampTaperWeeks((input as any).taperWeeks ?? (goal === 'peaking' ? 1 : 0));
    const isOuterTaper =
      taperWeeksOuter > 0 &&
      w > weeks - taperWeeksOuter &&
      (goal === 'peaking' || phase === 'peaking' || phase === 'deload') &&
      !isTaper;
    // TP-B-03: чек-ин ≤2 → безопасный делод первой недели (та же механика, что в builder:
    // сеты/вес ×0.6, RIR 4), только если неделя не уже делод/тейпер/mock.
    const checkinSafeDeload =
      checkinDeload &&
      w === 1 &&
      !isDeload &&
      !isTaper &&
      !explicitMockWeek &&
      !isOuterTaper &&
      !(t.meta.mockWeeks || []).includes(w);
    const sessions: StrengthSportSession[] = [];
    // Один слой тейпера на неделю: шаблонный/дат-/внешний не складываются.
    let weekTaperApplied = false;
    let dayNo = 0;

    for (const d of days) {
      dayNo++;
      // Учебные дни (Пн/Ср/Пт), а не 5 календарных подряд.
      const sessionDate = sessionDateFor(startDateIso, w, dayNo, days.length);
      const exercises: StrengthSportExercise[] = [];
      for (const espec of d.exercises) {
        // ТА-тяги без явной base падают на становую — предупреждаем (вес не меняем).
        if (
          t.meta.mode === 'weightlifting' &&
          (espec.id === 'pause_pull' || espec.id === 'deficit_pull') &&
          !espec.base &&
          !pullBaseWarned.has(espec.id)
        ) {
          pullBaseWarned.add(espec.id);
          warnings.push(
            `Тяга ${espec.id}: нет явной base — вес считается от становой; для ТА укажи base (snatch/cleanJerk)`,
          );
        }
        const meta = exMeta(espec.id, espec.name, espec.group);
        const base = baseForExercise(espec, input.workMax || {});
        const gentle = gentleFactor(espec.id, input.injuries as any);
        if (gentle < 1) gentleUsed = true;
        let workSets: StrengthSportSet[] = [];
        let totalSets = 0;
        for (const ss of espec.sets) totalSets += ss.sets;
        // Контест-цель и дата-тейпер недели — как в билдере (оба режима)
        const ce = contestEvents.find((e: any) => e && e.id === espec.id);
        const dateTaper = resolveWeekDateTaper({
          id: espec.id,
          w,
          phase,
          ssMode,
          compDate: input.competitionDate,
          startDate: startDateIso,
          sessionDate,
          blockModel: (input as any).blockModel,
          sex,
        });
        let contestHit = false;
        // Вес меняли тейпер/контест/делод-гарды/DUP — pct обязан соответствовать.
        let weightMutated = false;

        for (const ss of espec.sets) {
          // Вес: faithful — ПМ × % дословно; adapt — через pmForWeek-дрейф
          let wBase = base * tm;
          if (mode === 'adapt' && base > 0) {
            try {
              wBase = pmForWeek(base * tm, w, { ...input, weeks } as any, espec.id);
            } catch {
              /* дрейф недоступен */
            }
          }
          let weight = espec.bodyweight ? 0 : espec.mock ? Math.round(wBase * ss.pct) : round25(wBase * ss.pct);
          // Фолбэк снарядов — всегда (иначе вес от несуществующего ПМ)
          if (!hasSpecialty && isStrong(espec.id) && weight > 0) {
            const coeff = (STRONG_FALLBACK_COEFF as any)[espec.id] ?? 0.85;
            weight = round25(weight * coeff);
            fallbackUsed.add(espec.id);
          }
          // Female-коэффы (паритет с билдером)
          if (sex === 'female' && weight > 0) {
            const id = espec.id;
            if (id.includes('press') || id.includes('ohp') || id.includes('log') || id === 'bench_bar') {
              weight = round25(weight * 0.88);
              femaleCoeffApplied = true;
            } else if (isCarryEvent(id)) {
              weight = round25(weight * 0.9);
              femaleCoeffApplied = true;
            }
          }
          // Травмы — всегда (безопасность выше дословности)
          if (gentle < 1 && weight > 0) weight = round25(weight * gentle);
          // Контест-прогрессия к заявке — паритет с билдером (оба режима)
          // См. builder: вес машины (тяга грузовика) и >3×BW не становятся
          // назначенным рабочим весом атлета.
          if (
            ce &&
            ce.weight > 0 &&
            weight > 0 &&
            !isDeload &&
            !isVehicleWeightEvent(espec.id) &&
            dateTaper?.kind !== 'winwood'
          ) {
            const progress = weeks > 1 ? (w - 1) / (weeks - 1) : 1;
            const targetW = Math.min(ce.weight, ((input as any).bodyweight || 80) * 3);
            const startW = Math.round((targetW * 0.85) / 2.5) * 2.5;
            const contestW = Math.round((startW + (targetW - startW) * progress) / 2.5) * 2.5;
            const prevWeight = weight;
            weight = Math.min(contestW, Math.max(weight, contestW * 0.85));
            if (weight !== prevWeight) weightMutated = true;
            contestHit = true;
            contestProgressionApplied = true;
          }
          let rir = ss.rir ?? rirForWeek(w, weeks, goal, isOly(espec.id));
          if (isDeload || isTaper) {
            // Тест/mock/opener-синглы (90-102%) не могут иметь «RIR 4»: у попытки
            // на пределе запас 0-1. Раньше вся тейпер-неделя получала RIR 4, и
            // план показывал «102% RIR 4».
            rir = ss.pct >= 0.95 ? 1 : ss.pct >= 0.9 ? 2 : 4;
          }
          // 95%+ — это уже попытка/тест, а не работа с запасом.
          if (ss.pct >= 0.95 && gentle >= 1) rir = 1;
          else if (gentle < 1) rir = Math.min(4, rir + 1);

          // Фокус/weak-объём — паритет с билдером (оба режима: явный выбор)
          let fwMult = 1;
          if (focusAny) {
            try {
              const f = volumeMultForExercise(espec.id, focusAny as any);
              if (f !== 1) fwMult *= f;
            } catch {
              /* фокус недоступен */
            }
          }
          const wm = weakMultForExercise(espec.id, rawWeak);
          if (wm !== 1) fwMult *= wm;
          const specSets =
            fwMult === 1
              ? ss.sets
              : fwMult > 1
                ? Math.min(8, Math.round(ss.sets * fwMult))
                : Math.max(1, Math.round(ss.sets * fwMult));
          if (fwMult !== 1 && !focusWeakNoted) {
            rationale.push(
              `Фокус${focusAny ? ` ${focusAny}` : ''}${rawWeak.length ? ` / слабые ${rawWeak.slice(0, 3).join(', ')}` : ''}: объём целевых скорректирован (как в билдере)`,
            );
            focusWeakNoted = true;
          }

          for (let i = 0; i < specSets; i++) {
            const ws: StrengthSportSet = {
              reps: isCarryEvent(espec.id) ? 1 : ss.reps,
              rir,
              weight,
              pct: Math.round(ss.pct * 100),
              tempo: tempoForSS(espec.id, d.character, isDeload ? 'deload' : phase),
              restSeconds: restForSS(d.character, true, espec.id, ss.pct),
            } as StrengthSportSet;
            if (ss.distanceM) (ws as any).distanceM = ss.distanceM;
            else if ((EVENT_META as any)[espec.id]?.defaultDistanceM)
              (ws as any).distanceM = (EVENT_META as any)[espec.id].defaultDistanceM;
            if (ss.timeCapS) (ws as any).timeCapS = ss.timeCapS;
            else if ((EVENT_META as any)[espec.id]?.defaultTimeCapS)
              (ws as any).timeCapS = (EVENT_META as any)[espec.id].defaultTimeCapS;
            workSets.push(ws);
          }
        }

        // Deload-скейл carries/камней — как в билдере D3 (оба режима)
        if (isDeload) {
          if (isCarryEvent(espec.id))
            workSets.forEach((ws: any) => {
              if (ws.distanceM) ws.distanceM = Math.max(10, Math.round(ws.distanceM * 0.5));
            });
          if (
            [
              'atlas_stone_load',
              'atlas_stone_over_bar',
              'sandbag_load',
              'sandbag_over_bar',
              'stone_lift',
              'natural_stone_shoulder',
            ].includes(espec.id)
          ) {
            workSets.forEach((ws: any) => {
              ws.reps = Math.max(1, Math.round(ws.reps * 0.7));
            });
          }
        }

        // Контест-дистанция/кап + дата-тейпер — как в билдере (оба режима).
        // Порядок overrides: контест → medleyPreview → medleyEvents (ниже, в
        // общем applyStrongmanMedleyOverrides).
        let dateTaperNote: string | null = null;
        if (isCarryEvent(espec.id) && (ce?.distanceM || ce?.timeCapS)) {
          workSets.forEach((ws: any) => {
            if (ce?.distanceM) ws.distanceM = ce.distanceM;
            if (ce?.timeCapS) ws.timeCapS = ce.timeCapS;
          });
        }
        // Один слой тейпера: шаблонный тейпер уже ужат — дат-тейпер его не дублирует.
        if (dateTaper && isTaper && !explicitMockWeek && !dateTaperOnTemplateTaperWeeks.has(w)) {
          dateTaperOnTemplateTaperWeeks.add(w);
          warnings.push(
            `⚠ Нед ${w}: шаблонный тейпер уже есть — дат-тейпер не наложен, двойной срез отменён (объём/вес по шаблону)`,
          );
        }
        const dateTaperAllowed = !!dateTaper && !explicitMockWeek && !isTaper;
        if (dateTaper && dateTaperAllowed) {
          const minS = espec.id === 'tire_flip' ? 1 : 2;
          if (workSets.length > minS)
            workSets = workSets.slice(0, Math.max(minS, Math.round(workSets.length * dateTaper.setsMult)));
          if (dateTaper.weightMult < 1) {
            workSets = workSets.map((s) =>
              s.weight > 0 ? { ...s, weight: round25(s.weight * dateTaper.weightMult) } : s,
            );
            weightMutated = true;
          }
          if (dateTaper.rir >= 0) workSets = workSets.map((s) => ({ ...s, rir: dateTaper.rir }));
          dateTaperNote = `Дата-тейпер ${dateTaper.daysOut}д до старта`;
          dateTaperApplied = true;
          weekTaperApplied = true;
        }
        // Внешний тапер плана — как в билдере (оба режима, шаблонный не дублируем;
        // если дат-тейпер уже применён — второй слой не нужен).
        // Делод-неделя с taperWeeks использует те же WL/Winwood/toro4 множители,
        // что и обычная taper-неделя (раньше была отдельная ветка 0.45/0.9/RIR 1).
        let outerTaperNote: string | null = null;
        if (isOuterTaper && !explicitMockWeek && !dateTaperAllowed) {
          const minS = espec.id === 'tire_flip' ? 1 : 2;
          const weekFromEnd = weeks - w + 1;
          const modeLabel = ssMode === 'weightlifting' ? 'WL_TAPER' : 'Winwood';
          const taperPlan = resolveTaperPlan(ssMode, weekFromEnd, (input as any).blockModel);
          const volMult = taperPlan.volumeMult;
          const intMult = taperPlan.intensityPctMult;
          const taperRir = taperPlan.assistance === 'none' ? 3 : taperPlan.assistance === 'reduced' ? 2 : null;
          if (workSets.length > minS)
            workSets = workSets.slice(0, Math.max(minS, Math.round(workSets.length * volMult)));
          workSets = workSets.map((s) => {
            const nextRir = taperRir == null ? s.rir : taperRir;
            return s.weight > 0 ? { ...s, weight: round25(s.weight * intMult), rir: nextRir } : { ...s, rir: nextRir };
          });
          if (workSets.some((s) => s.weight > 0)) weightMutated = true;
          outerTaperWeeksInfo.push({ weekFromEnd, volMult, intMult, deload: !!isDeload });
          outerTaperNote = `Тапер плана W-${weekFromEnd <= 1 ? 1 : 2}: объём ×${volMult}, вес ×${intMult} (${modeLabel})${
            isDeload ? ' — делод-неделя' : ''
          }`;
          outerTaperApplied = true;
          weekTaperApplied = true;
        }

        // Adapt-гарды — паритет с билдером (faithful — без срезок, дословно)
        let finalSets = workSets;
        let finalRirBump = 0;
        if (mode === 'adapt') {
          const th = vbtThresholdsFor(espec.id);
          const minSets = espec.id === 'tire_flip' ? 1 : 2;
          let mult = 1;
          if (outM < 1) mult *= outM;
          if (acwr?.zone === 'dangerous') {
            mult *= 0.65;
            finalRirBump += 2;
          } else if (acwr?.zone === 'caution') {
            mult *= 0.85;
            finalRirBump += 1;
          } else if (acwr?.zone === 'undertrained') mult *= 1.1;
          if (typeof vLoss === 'number' && vLoss > th.low) {
            mult *= 0.9;
            finalRirBump += 1;
          }
          // Per-lift VBT-history (3 точки) — как в билдере
          const hist = vbtHistLossPctFor(espec.id, vHist);
          if (hist > th.low && finalSets.length > 2) {
            mult *= hist > th.high ? 0.8 : 0.9;
            finalRirBump += hist > th.high ? 2 : 1;
          }
          // Дневник e1RM-тренд 28д: просадка −5% → −15% объёма, плато → +1 сет
          const tr = trendForLift(espec.id, trends);
          let plateau = false;
          if (tr) {
            if (tr.changePct < -5) {
              mult *= 0.85;
              finalRirBump += 1;
            } else if (tr.changePct < 2) plateau = true;
          }
          // Весогонка — объём недели по протоколу
          if (wcProto) {
            try {
              const wcm = weightCutVolumeMultiplierSS(w, weeks, wcProto);
              if (wcm < 1) mult *= wcm;
            } catch {
              /* протокол недоступен */
            }
          }
          if (mult < 1 && finalSets.length > 2) {
            finalSets = finalSets.slice(0, Math.max(minSets, Math.round(finalSets.length * mult)));
          } else if ((mult > 1 || plateau) && finalSets.length < 6) {
            const add = finalSets[finalSets.length - 1];
            if (add) finalSets = [...finalSets, { ...add }];
          }
          if (finalRirBump > 0) finalSets = finalSets.map((s) => ({ ...s, rir: Math.min(4, s.rir + finalRirBump) }));
          // Вес: EWMA-VBT + HRV — паритет с билдером
          try {
            const hArr = vbtHistoryForLift(vHist, espec.id);
            let ewmaLoss: number | null = null;
            if (Array.isArray(hArr) && hArr.length >= 2) {
              const diag = diagnoseVelocityLossEwma(hArr, th.low as any);
              if (diag && diag.lossPct > 0) ewmaLoss = diag.lossPct;
            }
            const effLoss = Math.max(hist || 0, ewmaLoss || 0, typeof vLoss === 'number' ? vLoss : 0);
            const wFactor = velocityWeightAdjustFactor(effLoss, espec.id);
            const wMult = wFactor < 1 ? wFactor : 1;
            if (wMult < 1) {
              finalSets = finalSets.map((s) => (s.weight > 0 ? { ...s, weight: round25(s.weight * wMult) } : s));
              weightMutated = true;
            }
          } catch {
            /* VBT недоступен */
          }
        }

        // pct — от фактического веса и базы (volume-audit не должен видеть старый %).
        if (weightMutated) {
          finalSets = finalSets.map((s) => {
            const p = pctFromWeight(s.weight, base);
            return p == null ? s : { ...s, pct: p };
          });
        }

        const comments: string[] = [];
        if (espec.sets.some((s) => s.amrap)) comments.push('AMRAP последнего сета (с запасом, без гроба)');
        if (contestHit && ce) comments.push(`Контест-прогрессия → ${ce.weight}кг`);
        if (ce?.distanceM && isCarryEvent(espec.id)) comments.push(`Дистанция контеста ${ce.distanceM}м`);
        if (dateTaperNote) comments.push(dateTaperNote);
        if (outerTaperNote) comments.push(outerTaperNote);
        if (!hasSpecialty && isStrong(espec.id)) {
          const coeff = (STRONG_FALLBACK_COEFF as any)[espec.id] ?? 0.85;
          comments.push(`Замена без снаряда ×${coeff}`);
        }
        if (gentle < 1) comments.push(`Щадящий режим ×${gentle}`);
        if (t.meta.bulgarian) comments.push('Daily-max: максимум дня');

        const topWeight = finalSets.reduce((a, s) => Math.max(a, s.weight), 0);
        const built: StrengthSportExercise = {
          id: espec.id,
          name: meta.name,
          group: meta.group,
          pattern: meta.pattern,
          role: ((espec as any).role || 'primary') as any,
          character: d.character,
          sets: finalSets.length,
          reps: finalSets.length ? String(finalSets[0].reps) : '—',
          rir: finalSets.length ? finalSets[0].rir : 2,
          weight: topWeight,
          workSets: finalSets,
          warmupSets:
            topWeight >= 15
              ? warmupRampFor(topWeight, espec.id).map(
                  (s) => ({ reps: s.reps, rir: s.rir, weight: s.weight }) as StrengthSportSet,
                )
              : [],
          tempo: tempoForSS(espec.id, d.character, isDeload ? 'deload' : phase),
          restSeconds: restForSS(d.character, true, espec.id, 0.8),
          comment: comments.length ? comments.join(' · ') : undefined,
          isCompetitionLift: isOly(espec.id) || isStrong(espec.id),
        } as StrengthSportExercise;
        exBase.set(built, base);
        exercises.push(built);
      }
      // Медли и подписи переносок — после всех per-exercise overrides:
      // контест → medleyPreview → medleyEvents → финальные reps/комментарий.
      applyStrongmanMedleyOverrides(exercises, {
        medleyPreview: (input as any).medleyPreview,
        medleyEvents: (input as any).medleyEvents,
        contest: (input as any).contest,
        preserveExistingCaps: true,
      });
      sessions.push({
        day: dayNo,
        week: w,
        sessionTag: d.tag,
        date: sessionDate || undefined,
        time: (input as any).sessionTime,
        character: d.character,
        focus: (SS_TAG_MUSCLES[d.tag] || []).join(', '),
        exercises,
        durationMin: exercises.length * 12 + 10,
      } as StrengthSportSession);
    }

    // Mock-неделя из meta: если явной разметки заявок нет — последняя сессия
    // заменяется симуляцией старта 3+3 (не добавляем шестой день).
    if (t.meta.mode === 'weightlifting' && t.meta.mockWeeks?.includes(w) && sessions.length && mockAllowedByProfile) {
      if (!explicitMockWeek) {
        const mock = buildMockMeet(attemptMax, strategy, (input as any).entryTotalKg);
        if (mock) {
          generatedMock = mock;
          generatedMockWeek = w;
          const lastIdx = sessions.length - 1;
          const lastDay = sessions[lastIdx].day;
          sessions[lastIdx] = mockSessionFor(
            w,
            lastDay,
            mock,
            attemptMax,
            phase,
            sessionDateFor(startDateIso, w, lastDay, sessions.length),
            (input as any).sessionTime,
          );
          rationale.push(
            `🏁 Mock-неделя ${w}: последняя сессия заменена симуляцией старта 3+3 (разминка до opener, IWF 1 кг/20 кг)`,
          );
        }
      }
    }

    // FrequencyPenalty внезальной (adapt: снять день; faithful: предупреждение) + conditioning-день (adapt)
    if (
      mode === 'adapt' &&
      freqPenalty === 1 &&
      sessions.length >= 4 &&
      !isDeload &&
      !isTaper &&
      !(t.meta.mockWeeks || []).includes(w)
    ) {
      const tagPrio = (tg: string) =>
        tg === 'accessory_day' || tg === 'technique_day' ? 0 : tg === 'pull_day' ? 1 : 2;
      let dropIdx = 0;
      let dropScore = Infinity;
      sessions.forEach((s, i) => {
        const st = s.exercises.reduce((a, e) => a + e.sets, 0);
        const sc = st * 10 + tagPrio(s.sessionTag);
        if (sc < dropScore) {
          dropScore = sc;
          dropIdx = i;
        }
      });
      const dropped = sessions.splice(dropIdx, 1)[0];
      sessions.forEach((s, i) => {
        s.day = i + 1;
      });
      warnings.push(`Нед ${w}: внезальная высокая → день «${dropped.sessionTag}» снят (frequencyPenalty, adapt)`);
    } else if (mode === 'faithful' && freqPenalty === 1 && sessions.length >= 4 && !isDeload && !isTaper) {
      warnings.push(`Нед ${w}: внезальная высокая — день не снят (faithful держит раскладку)`);
    }
    if (
      mode === 'adapt' &&
      ssMode === 'strongman' &&
      !input.outsideLoad &&
      phase === 'accumulation' &&
      sessions.length < 5 &&
      w % 2 === 0 &&
      (input.level || 'intermediate') !== 'beginner'
    ) {
      try {
        const condArr = conditioningForWeek(w, weeks, ssMode, false);
        if (condArr.length && (condArr[0].system !== 'aerobic' || w <= 4)) {
          const cond = condArr[0];
          const condExId =
            cond.system === 'alactic'
              ? 'sled_push_sprint'
              : cond.system === 'lactic'
                ? 'tire_flip'
                : 'sled_push_sprint';
          if (!evaluateExerciseSafetyForProfile(condExId, gateProfile).allowed) {
            warnings.push(`Нед ${w}: cond_day (${condExId}) пропущен — профиль исключает/ограничивает упражнение`);
          } else {
            const cws: any = { reps: 1, rir: 3, weight: 0, tempo: 'X-0-X-0', restSeconds: cond.restS };
            sessions.push({
              day: sessions.length + 1,
              week: w,
              sessionTag: 'cond_day',
              character: 'лёг',
              exercises: [
                {
                  id: condExId,
                  name: `Кондиция ${cond.system}`,
                  group: 'legs',
                  pattern: 'carry',
                  role: 'accessory',
                  character: 'лёг',
                  sets: 3,
                  reps: '1',
                  rir: 3,
                  weight: 0,
                  workSets: [cws, { ...cws }, { ...cws }],
                  warmupSets: [],
                  tempo: 'X-0-X-0',
                  restSeconds: cond.restS,
                  comment: `Кондиция ${cond.system}: ${cond.protocol} ${cond.durationMin}′ RPE${cond.rpe} · ${cond.note}`,
                },
              ],
              durationMin: cond.durationMin + 5,
            } as any);
            sessions.sort((a, b) => a.day - b.day);
          }
        }
      } catch {
        /* кондиция недоступна */
      }
    }

    // Методика порядка — как в билдере (только adapt; faithful держит раскладку источника)
    const methodology = (input as any).methodology as string | undefined;
    if (mode === 'adapt' && methodology && methodology !== 'compound_first') {
      for (const s of sessions) s.exercises = orderByMethodSS(s.exercises, methodology);
      if (!methodologyNoted) {
        rationale.push(`Методика ${methodology}: порядок в сессиях переупорядочен (adapt)`);
        methodologyNoted = true;
      }
    } else if (mode === 'faithful' && methodology && methodology !== 'compound_first' && !methodologyNoted) {
      warnings.push(
        `Дословный режим: порядок методики ${methodology} не применялся (faithful держит раскладку источника)`,
      );
      methodologyNoted = true;
    }

    // Кап недельного бюджета — формула билдера (adapt режет accessory-first, faithful предупреждает)
    let totalSets = sessions.reduce((a, s) => a + s.exercises.reduce((x, e) => x + e.sets, 0), 0);
    if (mode === 'adapt' && totalSets > budget) {
      const over0 = totalSets - budget;
      let over = over0;
      const all = sessions
        .flatMap((s) => s.exercises)
        .sort((a, b) => (a.role === 'accessory' ? 0 : 1) - (b.role === 'accessory' ? 0 : 1));
      for (const e of all) {
        const minS = e.id === 'tire_flip' ? 1 : 2;
        while (over > 0 && e.sets > minS) {
          e.sets--;
          e.workSets.pop();
          over--;
        }
        if (over <= 0) break;
      }
      totalSets = sessions.reduce((a, s) => a + s.exercises.reduce((x, e) => x + e.sets, 0), 0);
      warnings.push(`Нед ${w}: объём ${over0 + budget} > бюджет ${budget} — срезан accessory-first (adapt)`);
    } else if (mode === 'faithful' && totalSets > budget) {
      warnings.push(`Нед ${w}: объём ${totalSets} > бюджет ${budget} — оставлен дословно (faithful)`);
    }
    // Волна объёма — после бюджетного капа (adapt): бюджет недели остаётся
    // пределом, поэтому финализатор не срежет волну обратно.
    // Единый проход объёма (adapt): волна × фаза × masters за один расчёт.
    if (mode === 'adapt' && !isDeload && !isTaper && !weekTaperApplied && !isOuterTaper && !checkinSafeDeload) {
      let waveFactor = waveAmp > 0 ? volumeWaveFactor(waveIdx, waveAmp) : 1;
      if (waveAmp > 0 || hasByLift) {
        if (hasByLift && byLiftCfg) {
          const factors = {
            snatch: volumeWaveFactor(waveIdx, clampVolumeWaveAmp(byLiftCfg.snatch)),
            cleanJerk: volumeWaveFactor(waveIdx, clampVolumeWaveAmp(byLiftCfg.cleanJerk)),
            squat: volumeWaveFactor(waveIdx, clampVolumeWaveAmp(byLiftCfg.squat)),
            pull: volumeWaveFactor(waveIdx, clampVolumeWaveAmp(byLiftCfg.pull)),
          };
          const res = applyVolumeByLift(sessions, factors, {
            perExerciseCap: waveLimitsBase.perExerciseCap,
            maxSetsPerSession: waveLimitsBase.maxSets,
            maxWeekSets: budget,
          });
          if (res.families.length) byLiftReport.push({ week: w, ...res });
          waveFactor = 1;
        }
        waveIdx++;
      }
      const phasePct = phasePlan.pct > 0 && phaseWeeks.has(w) ? phasePlan.pct : 0;
      const mastersPct = masters && mastersVolPct > 0 ? mastersVolPct : 0;
      const pipeline = applyVolumePipeline(sessions, {
        waveFactor,
        phasePct,
        mastersPct,
        scope: waveScope,
        limits: {
          perExerciseCap: waveLimitsBase.perExerciseCap,
          maxSetsPerSession: waveLimitsBase.maxSets,
          maxWeekSets: budget,
        },
      });
      if (pipeline.sources.length) {
        volumeReport.push({ week: w, ...pipeline });
        if (pipeline.tooDeep) deepWeeks.push(w);
      }
    }
    // TP-B-03: чек-ин ≤2 — безопасный делод первой недели (сеты/вес ×0.6, RIR 4).
    if (checkinSafeDeload) {
      for (const sess of sessions) {
        for (const ex of sess.exercises) {
          const orig = ex.workSets.length;
          if (!orig) continue;
          const minS = ex.id === 'tire_flip' ? 1 : 2;
          const keep = Math.min(orig, Math.max(minS, Math.round(orig * 0.6)));
          const base = exBase.get(ex) || 0;
          const scaled = ex.workSets.slice(0, keep).map((ws) => {
            const weight = ws.weight > 0 ? round25(ws.weight * 0.6) : ws.weight;
            const pct = weight > 0 && base > 0 ? (pctFromWeight(weight, base) ?? ws.pct) : ws.pct;
            return { ...ws, weight, rir: 4, ...(pct != null ? { pct } : {}) };
          });
          ex.workSets = scaled;
          ex.sets = scaled.length;
          ex.weight = scaled.reduce((a, s) => Math.max(a, s.weight), 0);
          ex.rir = 4;
          ex.warmupSets =
            ex.weight >= 15
              ? warmupRampFor(ex.weight, ex.id).map(
                  (s) => ({ reps: s.reps, rir: s.rir, weight: s.weight }) as StrengthSportSet,
                )
              : [];
          ex.comment = [ex.comment, 'Делод по чек-ину'].filter(Boolean).join(' · ');
        }
      }
      checkinDeloadApplied = true;
    }
    // Единый пересчёт сумм из фактических сетов (тейперы/mock/кондиция/бюджет).
    const wk: StrengthSportWeek = {
      week: w,
      phase: checkinSafeDeload ? ('deload' as any) : phase,
      volumeTag:
        waveAmp > 0 &&
        mode === 'adapt' &&
        !isDeload &&
        !isTaper &&
        !weekTaperApplied &&
        !isOuterTaper &&
        !checkinSafeDeload
          ? volumeWaveFactor(waveIdx - 1, waveAmp) > 1.001
            ? 'high'
            : volumeWaveFactor(waveIdx - 1, waveAmp) < 0.999
              ? 'low'
              : 'base'
          : undefined,
      deload: isDeload || checkinSafeDeload,
      taper: isTaper || weekTaperApplied,
      sessions,
    } as StrengthSportWeek;
    recomputeWeekTotals(wk);
    weeksData.push(wk);
  }

  const maxSessionsPerWeek = weeksData.reduce((a, wk) => Math.max(a, wk.sessions.length), 0);
  // Placeholder-ПМ — централизованно по фактически используемым упражнениям
  // (тот же workMax, что уходит в plan.workMax), а не по самописной карте семейств.
  const workMaxForUse = input.workMax || {};
  const placeholderKeys = usedPlaceholderKeysForPlan(weeksData, workMaxForUse);

  if (placeholderKeys.length) {
    warnings.push(
      `ПМ не заданы/некорректны (${placeholderKeys.join(', ')}) — веса считаются от placeholder-базы 60/80/100/120, а не от ваших максимумов. Заполните ПМ: иначе план не персональный.`,
    );
  }
  {
    const cycleLo = t.meta.sessionsPerWeek;
    const cycleHi = t.meta.sessionsPerWeekMax ?? cycleLo;
    const requestedDays = Number(input.daysPerWeek);
    if (Number.isFinite(requestedDays) && requestedDays > 0 && (requestedDays < cycleLo || requestedDays > cycleHi)) {
      warnings.push(
        `Частота ${requestedDays} д/нед вне вилки цикла ${cycleLo}..${cycleHi} — раскладка взята из шаблона (до ${maxSessionsPerWeek} сессий в неделю)`,
      );
    }
  }

  if (fallbackUsed.size)
    warnings.push(`Нет спец-снарядов — замены: ${[...fallbackUsed].join(', ')} (коэффы STRONG_FALLBACK_COEFF)`);
  if (t.meta.bulgarian)
    warnings.push('Daily-max: при боли ≥4/недовосстановлении — пропустить максимум дня (сайд→изометрия)');
  if ((input as any).mode === 'hybrid' && t.meta.mode !== 'hybrid') {
    warnings.push(
      `Гибрид: взят профильный цикл «${t.meta.mode}» — план собран в режиме ${ssMode}. Для микса ТА+стронг выбирайте гибридный цикл.`,
    );
  }
  if (mode === 'faithful' && (acwr?.zone === 'dangerous' || acwr?.zone === 'caution')) {
    warnings.push(`Дословный режим: ACWR ${acwr?.zone} НЕ резал объём (faithful). Для авто-срезок — режим adapt.`);
  }
  if (dateTaperApplied && input.competitionDate) {
    rationale.push(
      `Дата-тейпер к старту ${input.competitionDate}: ближние недели ужаты по Winwood/cessation (как в билдере)`,
    );
  }
  if (outerTaperApplied) {
    const modeLabel = ssMode === 'weightlifting' ? 'WL_TAPER' : 'Winwood';
    const parts = outerTaperWeeksInfo.map(
      (x) => `${x.deload ? 'делод ' : ''}W-${x.weekFromEnd}: объём ×${x.volMult}, вес ×${x.intMult}`,
    );
    rationale.push(
      `Тапер плана (taperWeeks): хвост ужат — ${parts.join('; ')} (${modeLabel}${
        (input as any).blockModel === 'toro4' ? ', toro4 W-1 ×0.65/×0.65' : ''
      }, как в билдере)`,
    );
  }
  if (checkinDeload) {
    rationale.push(
      checkinDeloadApplied
        ? `📋 Чек-ин ${Number(input.checkinScore)}/5 → делод (движок): нед 1 — сеты/вес ×0.6, RIR 4`
        : `📋 Чек-ин ${Number(input.checkinScore)}/5 → делод (движок): нед 1 уже делод/тейпер/mock — доп. срез не применён`,
    );
  }
  // TP-B-03: готовность/боль/флаги из build path — честные предупреждения (не блок).
  for (const sw of readinessSafetyWarningsSS((input as any).readinessSafety)) warnings.push(sw);

  const snap: any = {
    ...input,
    ...(Array.isArray((input as any).peds) ? { peds: sanitizeStrengthPedNames((input as any).peds) } : {}),
    cycleId: t.meta.id,
    cycleMode: mode,
    weeks: t.meta.weeks,
    // Старт — понедельник недели 1 (даты сессий/ICS считаются от него).
    startDate: startDateIso,
    // Фактическая частота плана (максимум сессий в неделе), а не верх вилки шаблона.
    daysPerWeek: maxSessionsPerWeek || Math.min(t.meta.sessionsPerWeekMax ?? t.meta.sessionsPerWeek, 6),
  };
  if (wcProto) snap.weightCutProtocolSS = wcProto;
  // Волна 2A (TP-C-01/TP-C-02): происхождение пути A (шаблон/адаптация, provenance
  // из карты гида, адаптации гейтов, реально сгенерированные движком шаги).
  const engineGenerated: string[] = ['warmup', 'rest', 'tempo'];
  if (checkinDeloadApplied) engineGenerated.push('deload_scale');
  if (dateTaperApplied) engineGenerated.push('date_taper');
  if (outerTaperApplied) engineGenerated.push('outer_taper');
  if (gentleUsed) engineGenerated.push('gentle_injury');
  if (fallbackUsed.size > 0) engineGenerated.push('equipment_fallback');
  if (tm !== 1) engineGenerated.push('tm_factor');
  if (femaleCoeffApplied) engineGenerated.push('female_coeff');
  if (contestProgressionApplied) engineGenerated.push('contest_progression');
  const rawProv = CYCLES_GUIDE_SOURCE_MAP[t.meta.id];
  const sourceStatus: 'explicit' | 'not_stated' = rawProv?.sourceStatus === 'explicit' ? 'explicit' : 'not_stated';
  const sourceLine =
    rawProv && typeof rawProv.sourceLine === 'string' && rawProv.sourceLine.trim()
      ? rawProv.sourceLine
      : CYCLES_GUIDE_NOT_STATED_SOURCE;
  const source = buildPlanSource({
    path: 'catalog',
    origin: gateAdaptations.length ? 'adapted' : 'template',
    inputHash,
    programId: t.meta.id,
    programTitle: t.meta.title,
    programVersion: 'v1',
    mode,
    provenance: {
      sourceLine,
      sourceStatus,
      sourceKind: sourceStatus === 'explicit' ? 'open_template' : 'not_stated',
    },
    adaptations: gateAdaptations.length
      ? gateAdaptations.map((a) => ({ kind: a.kind, fromId: a.fromId, toId: a.toId, reason: a.reason }))
      : undefined,
    engineGenerated,
  });
  const plan: StrengthSportPlan = {
    id:
      typeof opts?.planId === 'string' && opts.planId.trim()
        ? opts.planId.trim()
        : buildDeterministicPlanId({ path: 'catalog', inputHash }),
    mode: ssMode as any,
    goal: goal as any,
    level: (input.level as any) || 'intermediate',
    weeks,
    patternId: `cycle:${t.meta.id}`,
    weeksData,
    workMax: workMaxForUse,
    validation: { ok: errors.length === 0, warnings: [...new Set(warnings)], errors },
    rationale,
    inputSnapshot: snap,
    // Бюджет, с которым цикл собран: инъекция коррекций уважает его, а не уровень.
    weeklyBudget: budget,
    usedPlaceholderWorkMax: placeholderKeys.length ? placeholderKeys : undefined,
    source,
  };
  if (wcProto) (plan as any).weightCutProtocol = wcProto;
  // DUP / интенсив-техника поверх цикла — как в билдере (только adapt)
  const dupMode = (input as any).dupMode as string | undefined;
  const intensityTech = (input as any).intensityTech as string | undefined;
  if (mode === 'adapt') {
    const weightsBefore = new WeakMap<StrengthSportExercise, number[]>();
    for (const wk of plan.weeksData)
      for (const sess of wk.sessions)
        for (const ex of sess.exercises)
          weightsBefore.set(
            ex,
            ex.workSets.map((s) => s.weight),
          );
    if (dupMode && dupMode !== 'off') {
      try {
        applyDUP({ weeksData, level: plan.level, mode: ssMode, rationale: [] } as any, dupMode as any);
        rationale.push(`DUP ${dupMode} применён поверх цикла`);
      } catch {
        /* DUP недоступен */
      }
    }
    if (intensityTech && intensityTech !== 'none') {
      try {
        applyIntensity({ weeksData, level: plan.level, rationale: [] } as any, intensityTech as any);
        rationale.push(`Интенсив-техника ${intensityTech} применена поверх цикла`);
      } catch {
        /* техника недоступна */
      }
    }
    // Симуляция старта не периодизируется DUP: пересобираем mock-сессию из
    // plan.mockMeet, иначе карточка и неделя расходятся после DUP.
    if (generatedMock) {
      for (const wk of plan.weeksData) {
        const idx = wk.sessions.findIndex((s) => s.sessionTag === 'mock_meet');
        if (idx < 0) continue;
        const day = wk.sessions[idx].day;
        wk.sessions[idx] = mockSessionFor(
          wk.week,
          day,
          generatedMock,
          attemptMax,
          wk.phase,
          sessionDateFor(startDateIso, wk.week, day, wk.sessions.length),
          (input as any).sessionTime,
        );
      }
    }
    // pct сетов, чей вес изменил DUP, — от фактического веса/базы; суммы — заново.
    refreshPctAfterWeightMutation(plan.weeksData, exBase, weightsBefore);
    recomputeAllWeekTotals(plan.weeksData);
  } else if ((dupMode && dupMode !== 'off') || (intensityTech && intensityTech !== 'none')) {
    warnings.push('Дословный режим: DUP/интенсив-техника проигнорированы (faithful)');
    plan.validation = { ok: errors.length === 0, warnings, errors };
  }
  // PRO-аудит поверх финальной раскладки (после DUP/intensity).
  const ratioWarnings = t.meta.mode === 'weightlifting' ? checkLiftRatios(input.workMax || {}) : [];
  for (const rw of ratioWarnings) warnings.push(rw.text);
  plan.ratioWarnings = ratioWarnings;
  plan.volumeAudit = auditVolumeAndIntensity(plan);
  plan.inolAudit = auditInol(plan);
  plan.forecast = forecastForAttempts;
  plan.autoregulation =
    buildAutoregulation({
      acwr,
      hrv: (input as any).hrvZone ? { zone: (input as any).hrvZone } : null,
      velocityLossPct: vLoss,
      diaryTrend: trends,
    }) || undefined;
  if (plan.autoregulation) {
    rationale.push(`Авторегуляция: ${plan.autoregulation.flags.join(' · ')} → ${plan.autoregulation.level}`);
    for (const a of plan.autoregulation.advice) rationale.push(`↳ ${a}`);
  }
  plan.attemptBasis = (input as any).attemptsFromForecast === true && plan.forecast ? 'projected' : 'current';
  if (plan.attemptBasis === 'projected')
    rationale.push('Заявки от прогноза пика (attemptsFromForecast) — не от текущего ПМ.');
  plan.readiness = readiness;
  plan.masters = masters || undefined;
  plan.female = female || undefined;
  if (t.meta.mode === 'weightlifting' && t.meta.mockWeeks?.length && mockAllowedByProfile) {
    // Явно размеченная mock-неделя: карточка строится из ЕЁ фактических заявок,
    // иначе при attemptsFromForecast/aggressive карточка ≠ неделя.
    const explicitMockWeekNo = [...(t.meta.mockWeeks || [])].reverse().find((wn) => explicitMockWeekNos.has(wn));
    const fromExplicitWeek =
      explicitMockWeekNo != null
        ? mockMeetFromExplicitWeek(
            weeksData.find((wk) => wk.week === explicitMockWeekNo),
            strategy,
            {
              entryTotalKg: (input as any).entryTotalKg,
              snatchMax: (attemptMax as any).snatch,
              cleanJerkMax: (attemptMax as any).cleanJerk,
            },
          )
        : null;
    const mockWeekNo = fromExplicitWeek
      ? (explicitMockWeekNo ?? undefined)
      : generatedMock && generatedMockWeek != null
        ? generatedMockWeek
        : undefined;
    // Неделя-источник хранится на уровне плана: переживает временный mockMeet=null
    // (стёртый вес в mock-неделе) и возвращает карточку после ввода веса обратно.
    plan.mockMeetWeek = mockWeekNo;
    plan.mockMeet =
      fromExplicitWeek || generatedMock || buildMockMeet(attemptMax, strategy, (input as any).entryTotalKg);
    if (plan.mockMeet && mockWeekNo != null) plan.mockMeet.week = mockWeekNo;
    // Волна 21 (B-7): карточка без недели-источника — проекция по ПМ (buildMockMeet
    // или явная mock-неделя без распознанных заявок): якорь для восстановления derived.
    if (plan.mockMeet && plan.mockMeet.week == null) (plan as any).mockMeetProjected = true;
    if (fromExplicitWeek) {
      rationale.push(
        `🏁 Mock-неделя ${explicitMockWeekNo}: заявки из явной разметки недели (карточка = план: ${fromExplicitWeek.snatch.join('/')} + ${fromExplicitWeek.cleanJerk.join('/')})`,
      );
    } else if (explicitMockWeekNo != null) {
      warnings.push(
        `Mock-неделя ${explicitMockWeekNo} размечена явно, но заявки не распознаны — карточка построена от ПМ (buildMockMeet)`,
      );
    }
    if (plan.mockMeet?.warnings.length) warnings.push(...plan.mockMeet.warnings);
    // Warnings карточки = фактическим warnings нового mockMeet: при пустых
    // warnings или отсутствии карточки старые не залипают (после восстановления
    // карточки derived пересчитает их из новых попыток).
    plan.mockMeetWarnings = plan.mockMeet?.warnings?.length ? [...plan.mockMeet.warnings] : undefined;
  }
  // Стронг-mock = симуляция ивентов, а не IWF 3+3: сводка строится из ФАКТИЧЕСКОЙ
  // mock-недели (после DUP/интенсив-техники). Сессии не заменяем и не добавляем —
  // в mock-неделе стронга уже разложены лог/тяга/переноски/камни/медли.
  if (t.meta.mode === 'strongman' && t.meta.mockWeeks?.length) {
    const mockWeekNo = [...(t.meta.mockWeeks || [])].reverse().find((wn) => wn >= 1 && wn <= weeksData.length);
    const mockWeek = mockWeekNo != null ? weeksData.find((wk) => wk.week === mockWeekNo) : undefined;
    let smMock = buildStrongmanMockFromWeek(mockWeek, attemptMax, strategy);
    if (!smMock) {
      const daysForMock: SSDaySpec[] = mockWeekNo != null ? t.weeks[mockWeekNo - 1] || t.week1 || [] : [];
      const eventIds = [
        ...new Set(daysForMock.flatMap((d) => d.exercises.map((e) => e.id)).filter(isStrongmanMockEventId)),
      ];
      smMock = buildStrongmanMock(attemptMax, eventIds, strategy);
      if (smMock)
        warnings.push(
          `Mock-неделя ${mockWeekNo}: в неделе нет явных ивентов — сводка спроецирована по ПМ, а не по фактическим весам`,
        );
    }
    plan.strongmanMock = smMock;
    // Волна 21 (B-7): fallback buildStrongmanMock даёт проекцию без week — якорь
    // для восстановления derived после погасания при обнулённых ПМ.
    if (smMock && smMock.week == null) (plan as any).strongmanMockProjected = true;
    if (smMock) {
      const evLabels = smMock.events.map((e) => e.label || e.id).join(', ');
      rationale.push(`🏁 Mock-неделя ${mockWeekNo}: симуляция ивентов (${evLabels}) — не IWF 3+3`);
      for (const wmsg of smMock.warnings) warnings.push(wmsg);
    } else {
      warnings.push(`Mock-неделя ${mockWeekNo}: ПМ ивентов не заданы — сводка mock-старта не построена`);
    }
  }
  if (
    t.meta.mode === 'weightlifting' &&
    (input.workMax as any)?.snatch &&
    (input.workMax as any)?.cleanJerk &&
    // P2 (ревью): исключённые рывок/толчок не показываем в карточке попыток.
    !(input.excludedExercises || []).some((s) => ['snatch', 'clean_and_jerk'].includes(String(s).toLowerCase()))
  ) {
    plan.wlMeetPlan = buildWLMeetPlan((attemptMax as any).snatch, (attemptMax as any).cleanJerk, strategy, {
      bodyweight: (input as any).bodyweight,
      sex: (input as any).sex,
      age: (input as any).age,
      entryTotalKg: (input as any).entryTotalKg,
      weighInHours: wcProto?.weighInType === 'same_day_2h' ? 2 : undefined,
    });
    if (plan.wlMeetPlan?.rulesWarnings?.length) warnings.push(...plan.wlMeetPlan.rulesWarnings);
  }
  if (readiness && readiness.assessed && !readiness.unlocked) {
    const hasFull = weeksData.some((wk) =>
      wk.sessions.some((sess) => sess.exercises.some((e) => e.id === 'snatch' || e.id === 'clean_and_jerk')),
    );
    if (hasFull)
      warnings.push(
        `Готовность новичка: не готов к полным движениям (${readiness.missing.join(', ')}) — в цикле есть snatch/clean&jerk, начните с power/hang и техники.`,
      );
  }
  if (readiness)
    rationale.push(
      `Готовность новичка: ${readiness.stage === 'full' ? 'полные движения' : 'power/hang-блок'} — ${readiness.note}`,
    );
  if (masters) {
    if (masters.frequencyCap < maxSessionsPerWeek) {
      // Карточка не должна обещать «≤3/нед», когда шаблон ставит 5-6 сессий.
      rationale.push(
        `Masters ${masters.ageGroup}: частота цикла ${maxSessionsPerWeek}/нед > рекомендации ≤${masters.frequencyCap}/нед — ${masters.note}`,
      );
      warnings.push(
        `Masters ${masters.ageGroup}: ${maxSessionsPerWeek} сессий в неделе при рекомендации ≤${masters.frequencyCap}/нед — снимите лишние дни или выберите более короткий цикл; шаблон автоматически не режем`,
      );
    } else {
      rationale.push(`Masters ${masters.ageGroup}: частота ≤${masters.frequencyCap}/нед — ${masters.note}`);
    }
    if (masters.periodizationNote) rationale.push(`Masters ${masters.ageGroup}: ${masters.periodizationNote}`);
  }
  if (female) {
    for (const pr of female.prompts) rationale.push(`♀ ${pr}`);
    if (female.phasePolicy) rationale.push(`♀ Фазы: индивидуально (McNulty 2020; D'Souza 2026), не по календарю`);
    if (phasePlan.note) {
      // Faithful не вызывает applyVolumePipeline: не обещаем снижение, которого нет.
      if (mode === 'faithful' && phasePlan.pct > 0 && phasePlan.weeks.length) {
        const label = /самочувств/i.test(phasePlan.note) ? 'Режим «по самочувствию»' : 'Календарь фаз';
        rationale.push(`${label}: дословный цикл не меняет объём — снижение −${phasePlan.pct}% не применялось`);
      } else {
        rationale.push(phasePlan.note);
      }
    }
  }
  if (byLiftReport.length) {
    const names: Record<string, string> = { snatch: 'рывок', cleanJerk: 'толчок', squat: 'присед', pull: 'тяги' };
    const last = byLiftReport[byLiftReport.length - 1];
    const amps = last.families.map((f) => `${names[f.family] || f.family} ${Math.round((f.factor - 1) * 100)}%`);
    rationale.push(
      `Волна по лифтам: ${amps.join(', ')} — факт по неделям ${byLiftReport.map((r) => `Н${r.week} ${r.before}→${r.after}`).join(', ')}`,
    );
  }
  // Объём: одна строка по факту (волна/фаза/masters) + предупреждение о глубине.
  const waveWeeks = volumeReport.filter((r) => r.sources.some((x) => x.id === 'wave'));
  if (waveAmp > 0 && waveWeeks.length) {
    const pctOf = (r: { before: number; after: number }) =>
      r.before > 0 ? Math.round(((r.after - r.before) / r.before) * 100) : 0;
    const drops = waveWeeks.filter((r) => r.requested < r.before);
    const rises = waveWeeks.filter((r) => r.requested > r.before && r.after > r.before);
    const parts: string[] = [];
    if (drops.length) parts.push(`низкие недели до ${Math.min(...drops.map(pctOf))}%`);
    if (rises.length) parts.push(`высокие недели до +${Math.max(...rises.map(pctOf))}%`);
    rationale.push(
      `Волна объёма: параметр ${Math.round(waveAmp * 100)}% → недели высок/база/низк, факт ${parts.join(', ') || 'без изменений'} (целые сеты, бюджет недели — предел; до финальных ограничителей)`,
    );
    const flat = waveWeeks.filter((r) => r.requested < r.before && r.after >= r.before).map((r) => r.week);
    if (flat.length)
      warnings.push(`Волна объёма: нед ${flat.join(', ')} не снижены — все упражнения на минимуме сетов`);
  }
  if (deepWeeks.length) {
    warnings.push(
      `Суммарное снижение объёма ограничено −30% в неделях ${deepWeeks.join(', ')} (волна + фаза + masters) — запрошено глубже, применён предел`,
    );
  }
  if (waveAmp > 0 && mode === 'faithful') {
    warnings.push(
      `Волна объёма ${Math.round(waveAmp * 100)}% не применяется в дословном режиме (faithful держит объём источника «${t.meta.title}»)`,
    );
  }
  if (plan.forecast) rationale.push(plan.forecast.note);
  plan.validation = { ok: errors.length === 0, warnings, errors };
  // W3B / TP-B-04: минимальный decisionTrace недель цикла (phaseSource/taper/deload/volume).
  // Selections для шаблона не пишем: состав задан шаблоном, не выбором движка.
  const traceWeeks: StrengthSportDecisionTraceWeek[] = weeksData.map((wk) => {
    const w = wk.week;
    const templatePhaseHit =
      !!t.meta.phases?.some((p) => w >= p.weekStart && w <= p.weekEnd) ||
      !!t.meta.deloadWeeks?.includes(w) ||
      !!t.meta.taperWeeks?.includes(w);
    const vol = volumeReport.find((r) => r.week === w);
    const tw: any = {
      week: w,
      phase: wk.phase,
      deload: !!wk.deload,
      phaseSource: templatePhaseHit ? 'template' : 'phaseForWeek',
    };
    if (checkinDeloadApplied && w === 1 && wk.deload) tw.autoDeload = true;
    if (wk.taper) {
      tw.taper = {
        kind: t.meta.taperWeeks?.includes(w) ? 'template' : input.competitionDate ? 'date' : 'outer',
      };
    }
    if (vol) {
      tw.volume = {
        before: vol.before,
        requested: vol.requested,
        target: vol.target,
        after: vol.after,
        sources: vol.sources.map((s) => ({ id: s.id, factor: s.factor })),
      };
    }
    return tw as StrengthSportDecisionTraceWeek;
  });
  plan.decisionTrace = boundDecisionTrace({ v: 1 as const, weeks: traceWeeks });
  return plan;
}
