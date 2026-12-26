/**
 * arm-pro-integration.engine.ts — PRO-оркестратор A–J (эпик-связка).
 *
 * Единая точка: ArmBuilderInput (PRO-поля) → { rationale[], warnings[],
 * volumeMult, rirShift, replaceSideWithIso, replaceHeavyPronWithPulses,
 * workMaxPatch, legsAnchor, wafCard, supermatch, strap, sparring, video }.
 * Билдер вызывает ОДНУ функцию и применяет результат — инварианты ядра целы.
 */
import { buildWafStartCard, WAF_AGE_GROUP_RU } from './arm-waf.engine';
import { ruCount, RU_FLAGS, RU_POINTS } from '../ru-plural';
import { planBilateralVolume } from './arm-bilateral.engine';
import { buildSupermatchPlan } from './arm-supermatch.engine';
import { buildStrapSession } from './arm-start-strap.engine';
import { planSparring, normalizeSparringIntensity } from './arm-sparring.engine';
import { isIsoDate, localIsoDate } from '../../core/local-date';
import { workMaxFromBenchmarks, ensureRadialFingers } from './arm-load-quant.engine';
import { autoregArmFromDiary } from './arm-diary-autoreg.engine';
import { planWeightCut, weeksUntilStart, prepPhaseForWeeksOut, legsAnchorBlock } from './arm-competition-prep.engine';
import { parseArmTrackCsv, armPathMetrics, classifyArmTrajectory } from './arm-video-analysis.engine';
import { planAttempts, platformWrFor, PLATFORM_WR } from './arm-platform.engine';
import { profileOpponent } from './arm-matchup.engine';
import { buildRfdSession } from './arm-rfd.engine';
import { buildGripRpe } from './arm-grip-rpe.engine';
import { ladderAdvice } from './arm-implement-ladder.engine';
import { buildContestSimWeek } from './arm-contest-sim.engine';
import { buildLongevityPlan } from './arm-longevity.engine';
import { buildTendonFuel } from './arm-tendon-fuel.engine';
import { buildArmWarmup, type WarmupSessionKind } from './arm-warmup.engine';
import { checkCnsGuard, cnsFromDiary } from './arm-cns-guard.engine';
import { planLrSplit } from './arm-lr-split.engine';
import { analyzeTableIq } from './arm-table-iq.engine';
import { buildArmCalendar } from './arm-calendar.engine';
import { getArmCycle, fitCycleToWeeks } from './arm-cycle-library.engine';
import { planCocTriple, cocWeekProtocol } from './arm-coc-ladder.engine';
import { flatPyramidFrom5Rm, flatPyramidStep } from './arm-flat-pyramid.engine';
import { planArmRegimen } from './arm-regimen.engine';
import { checkHumerusAxis } from './arm-humerus-axis.engine';
import { getMedley, simulateMedley, medleyRotationForWeek } from './arm-medley.engine';
import { buildForWeek, forGate } from './arm-for.engine';
import { ARM_IMPLEMENT_LABEL, type ArmBuilderInput } from './arm-types';

export interface ArmProResult {
  rationale: string[];
  warnings: string[];
  volumeMult: number;
  rirShift: number;
  replaceSideWithIso: boolean;
  replaceHeavyPronWithPulses: boolean;
  workMaxPatch: Record<string, number>;
  wafLine: string | null;
  supermatchLine: string | null;
  sparringLine: string | null;
  videoLine: string | null;
  cutLine: string | null;
  bilateralLine: string | null;
  legsAnchorSets: number;
  matchupLine: string | null;
  rfdLine: string | null;
  gripRpeLine: string | null;
  ladderLine: string | null;
  simLine: string | null;
  longevityLine: string | null;
  fuelLine: string | null;
  cnsLine: string | null;
  lrLine: string | null;
  iqLine: string | null;
  calendarLine: string | null;
  cycleLine: string | null;
  cocLine: string | null;
  pyramidLine: string | null;
  regimenLine: string | null;
  axisLine: string | null;
  medleyLine: string | null;
  forLine: string | null;
}

const WARMUP_KINDS: readonly WarmupSessionKind[] = ['heavy', 'pump', 'tech', 'table', 'grip'];

/** Русские подписи стороны руки для свободного текста; машинные поля остаются 'left'/'right'. */
export function armHandRu(hand: unknown): string {
  const h = String(hand ?? '')
    .trim()
    .toLowerCase();
  if (h === 'left') return 'левая';
  if (h === 'right') return 'правая';
  return String(hand ?? '');
}

/** 'left+right' → 'левая+правая' (WAF-карточка и т.п.). */
function armHandsRuJoin(arms: unknown): string {
  if (!Array.isArray(arms)) return '';
  return arms
    .map((a) => armHandRu(a))
    .filter(Boolean)
    .join('+');
}

/** Заменяет английские слова стороны руки в готовых строках движков (left/right/maintenance). */
export function localizeArmHandsText(text: unknown): string {
  return String(text ?? '')
    .replace(/\(left\)/g, '(левая)')
    .replace(/\(right\)/g, '(правая)')
    .replace(/\bmaintenance\b/gi, 'поддержание');
}

/** Человекочитаемое имя имплемента (без сырых id): ARM_IMPLEMENT_LABEL → PLATFORM_WR.name. */
export function armImplementRu(id: unknown): string {
  const key = String(id ?? '').trim();
  if (!key) return 'нет данных';
  const low = key.toLowerCase();
  return (
    ARM_IMPLEMENT_LABEL[key] ||
    ARM_IMPLEMENT_LABEL[low] ||
    PLATFORM_WR[key]?.name ||
    PLATFORM_WR[low]?.name ||
    'нет данных'
  );
}

/** Русские подписи fit цикла; машинное поле fit в ArmProSummary.cycle не меняется. */
export const ARM_CYCLE_FIT_RU: Record<string, string> = {
  exact: 'точно',
  proposed_extend: 'предложено расширить',
  proposed_shrink: 'предложено сузить',
  strict_skip: 'строго пропустить',
};

export function armCycleFitRu(fit: unknown): string {
  const key = String(fit ?? '')
    .trim()
    .toLowerCase();
  return ARM_CYCLE_FIT_RU[key] || String(fit ?? '');
}

/** Заменяет англ. токены fit (exact/proposed_extend/…) в готовых note движка циклов. */
export function localizeArmCycleFitText(text: unknown): string {
  let out = String(text ?? '');
  for (const [key, ru] of Object.entries(ARM_CYCLE_FIT_RU)) {
    out = out.replace(new RegExp(`\\b${key}\\b`, 'g'), ru);
  }
  return out;
}

const ARM_WARMUP_KIND_RU: Record<string, string> = {
  heavy: 'тяжёлая',
  pump: 'памп',
  tech: 'техника',
  table: 'стол',
  grip: 'хват',
};

function armWarmupKindRu(kind: unknown): string {
  const key = String(kind ?? '')
    .trim()
    .toLowerCase();
  return ARM_WARMUP_KIND_RU[key] || key || 'нет данных';
}

const ARM_HUMERUS_RISK_RU: Record<string, string> = {
  low: 'низкий',
  guarded: 'осторожный',
  high: 'высокий',
};

function armHumerusRiskRu(risk: unknown): string {
  const key = String(risk ?? '')
    .trim()
    .toLowerCase();
  return ARM_HUMERUS_RISK_RU[key] || key || 'нет данных';
}

/** RU-текст для CoC-строк (CoC — доменная аббревиатура, остальные токены движка переводим). */
function localizeCocText(text: unknown): string {
  return String(text ?? '')
    .replace(/\brate of force development\b/gi, 'скорость нарастания усилия')
    .replace(/\bspeed-singles\b/gi, 'скоростные синглы')
    .replace(/\bsingles\b/gi, 'синглы')
    .replace(/\bexpanders\b/gi, 'эспандеры')
    .replace(/\bnegatives\b/gi, 'негативы')
    .replace(/\bwarm\b/gi, 'разминка')
    .replace(/\bwork\b/gi, 'рабочий')
    .replace(/\bchallenge\b/gi, 'испытание')
    .replace(/\bpinch\/thick\b/gi, 'пинч/толстый гриф');
}

/** RU-текст для RFD-строки (RFD — доменная аббревиатура). */
export function localizeRfdText(text: unknown): string {
  return String(text ?? '')
    .replace(/\((fast|tempo|grind)\)/i, (_m, t: string) => {
      const k = String(t).toLowerCase();
      return `(${k === 'fast' ? 'быстрый старт' : k === 'grind' ? 'медленная сила' : 'темп'})`;
    })
    .replace(/\bdeload\/peaking\b/gi, 'делод/пик')
    .replace(/\bdeload\b/gi, 'делод')
    .replace(/\bpeaking\b/gi, 'пик')
    .replace(/\bspeed\b/gi, 'скорость');
}

/** RU-текст для Grip-RPE-строки. */
function localizeGripRpeText(text: unknown): string {
  return String(text ?? '')
    .replace(/\bnegatives\b/gi, 'негативы')
    .replace(/\bovercrush\b/gi, 'пережим')
    .replace(/\bsticking iso\b/gi, 'удержание в слабом угле')
    .replace(/\bmax\b/gi, 'макс');
}

/** RU-текст для contest-sim строк (префиксы Contest-sim/opener → симуляция/опенер). */
export function localizeContestSimText(text: unknown): string {
  return String(text ?? '')
    .replace(/^Contest-sim:\s*Contest-sim\s+помоста:\s*/i, 'Симуляция старта (помоста): ')
    .replace(/^Contest-sim:\s*Contest-sim\s+стола:\s*/i, 'Симуляция старта (стола): ')
    .replace(/^Contest-sim\s+помоста:\s*/i, 'Симуляция старта (помоста): ')
    .replace(/^Contest-sim\s+стола:\s*/i, 'Симуляция старта (стола): ')
    .replace(/^Contest-sim\s+пропущен:/i, 'Симуляция старта пропущена:')
    .replace(/^Contest-sim:\s*/i, 'Симуляция старта: ')
    .replace(/^Contest-sim\s+\(/i, 'Симуляция старта (')
    .replace(/^Contest-sim\s+/i, 'Симуляция старта: ')
    .replace(/Contest-sim\s+помоста:/gi, 'симуляция помоста:')
    .replace(/Contest-sim\s+стола:/gi, 'симуляция стола:')
    .replace(/\bContest-sim\b/g, 'Симуляция старта')
    .replace(/\bopener\b/gi, 'опенер');
}

/** RU-текст предупреждений planSparring (deload → делод). */
function localizeSparringWarning(text: unknown): string {
  return String(text ?? '')
    .replace(/\bdeload\/пик\b/gi, 'делоде/пике')
    .replace(/\bdeload\b/gi, 'делоде');
}

/** Опциональный недельный/плановый контекст для applyArmPro (поля не входят в ArmBuilderInput). */
export interface ArmProWeekContext {
  /** 1-based неделя, к которой относится контекст (опционально). */
  week?: number;
  /** Эта неделя — делод (100% спарринг запрещён). */
  isDeload?: boolean;
  /** Эта неделя — пик/тейпер (100% спарринг запрещён). */
  isPeakingLast?: boolean;
  /** Фаза недели: deload → isDeload, peaking → isPeakingLast. */
  phase?: string;
  /** Builder: недели плана с фазой deload. */
  deloadWeeks?: number[];
  /** Builder: недели плана с фазой peaking. */
  peakingWeeks?: number[];
  /** Builder: недели плана в тейпер-окне. */
  taperWeeks?: number[];
}

/** ArmBuilderInput + опциональные поля недельного контекста (обратная совместимость). */
export type ArmProInput = ArmBuilderInput & {
  weekContext?: ArmProWeekContext;
  week?: number;
  weekIndex?: number;
  isDeload?: boolean;
  isPeakingLast?: boolean;
  phase?: string;
  weekPhase?: string;
};

/** Достаёт недельный контекст из входа (top-level или weekContext); без полей — нейтральный. */
function resolveArmProWeekContext(input: ArmProInput): {
  week?: number;
  phase?: string;
  isDeload: boolean;
  isPeakingLast: boolean;
  deloadWeeks: number[];
  peakingWeeks: number[];
  taperWeeks: number[];
} {
  const ex = input as unknown as Record<string, unknown>;
  const nestedRaw = ex['weekContext'];
  const nested = nestedRaw && typeof nestedRaw === 'object' ? (nestedRaw as Record<string, unknown>) : {};
  const pick = (key: string): unknown => (nested[key] !== undefined ? nested[key] : ex[key]);
  const readBool = (key: string): boolean | undefined => {
    const v = pick(key);
    return typeof v === 'boolean' ? v : undefined;
  };
  const readPhase = (): string | undefined => {
    for (const key of ['phase', 'weekPhase']) {
      const v =
        key === 'phase'
          ? nested.phase !== undefined
            ? nested.phase
            : ex['phase']
          : nested.weekPhase !== undefined
            ? nested.weekPhase
            : ex['weekPhase'];
      if (typeof v === 'string' && v.trim()) return v.trim().toLowerCase();
    }
    return undefined;
  };
  const readNumList = (key: string): number[] => {
    const raw = pick(key);
    if (!Array.isArray(raw)) return [];
    const out: number[] = [];
    for (const item of raw) {
      const n = Number(item);
      if (Number.isFinite(n) && n >= 1) {
        const w = Math.round(n);
        if (!out.includes(w)) out.push(w);
      }
    }
    return out.sort((a, b) => a - b);
  };
  const weekRaw = nested.week !== undefined ? nested.week : ex['week'] !== undefined ? ex['week'] : ex['weekIndex'];
  const weekNum = Number(weekRaw);
  const week = Number.isFinite(weekNum) && weekNum >= 1 ? Math.round(weekNum) : undefined;
  const phase = readPhase();
  return {
    week,
    phase,
    isDeload: readBool('isDeload') ?? phase === 'deload',
    isPeakingLast: readBool('isPeakingLast') ?? phase === 'peaking',
    deloadWeeks: readNumList('deloadWeeks'),
    peakingWeeks: readNumList('peakingWeeks'),
    taperWeeks: readNumList('taperWeeks'),
  };
}

/** Характер дня (ArmDayCharacter/алиасы) → вид разминки; null — сигнала нет. */
function warmupKindFromCharacter(raw: unknown): WarmupSessionKind | null {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (!s) return null;
  if (s === 'тяж' || s === 'heavy' || s === 'силовая' || s === 'strength') return 'heavy';
  if (s === 'памп' || s === 'pump') return 'pump';
  if (s === 'техника' || s === 'техн' || s === 'tech' || s === 'technique') return 'tech';
  if (s === 'стол' || s === 'table') return 'table';
  return null;
}

/**
 * Тип разминки ARM по доступным сигналам (детерминированно):
 * явный warmupKind → характер дня/сессии → tableDay → discipline armlifting/hybrid
 * (grip) → fallback heavy. tableSession (tendon-fuel) и дефолтный gripFocus НЕ
 * считаются типом дня.
 */
export function resolveArmWarmupKind(input?: unknown): WarmupSessionKind {
  const raw: Record<string, unknown> = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  const explicit = String(raw['warmupKind'] ?? '')
    .trim()
    .toLowerCase();
  if ((WARMUP_KINDS as readonly string[]).includes(explicit)) return explicit as WarmupSessionKind;
  for (const key of ['dayCharacter', 'sessionCharacter', 'character']) {
    const kind = warmupKindFromCharacter(raw[key]);
    if (kind) return kind;
  }
  // tableSession — флаг tendon-fuel (стоит почти всегда у армрестлинга), а
  // gripFocus:'support' — дефолт UI: это не признак типа дня. Иначе дефолтный
  // армрестлинг-план получал table/grip-разминку вместо heavy (review 2026-12-17).
  if (raw['tableDay'] === true) return 'table';
  const discipline = String(raw['discipline'] ?? '')
    .trim()
    .toLowerCase();
  if (discipline === 'armlifting') return 'grip';
  if (discipline === 'hybrid') return 'grip';
  return 'heavy';
}

interface ArmCompetitionCutContext {
  weeksOut: number | null;
  phase: ReturnType<typeof prepPhaseForWeeksOut> | null;
  cut: ReturnType<typeof planWeightCut> | null;
  note: string;
}

/**
 * Контекст весогонки/фазы: считается только по реальной дате старта
 * (weeksUntilStart > 0). Без даты (только targetWeightKg) или с битой датой —
 * честная пометка вместо фейковой «1 недели до пика». null — PRO-полей нет.
 */
function resolveCompetitionCut(input: ArmBuilderInput): ArmCompetitionCutContext | null {
  const rawDate = typeof input.competitionDateIso === 'string' ? input.competitionDateIso.trim() : '';
  const hasTarget = input.targetWeightKg != null;
  if (!rawDate && !hasTarget) return null;
  if (!rawDate) {
    return {
      weeksOut: null,
      phase: null,
      cut: null,
      note: 'Сгонка: дата старта не задана — фаза не рассчитана.',
    };
  }
  // Past-date clamp: weeksUntilStart возвращает 0 для сегодня/прошлого (без
  // клампа к 1) — поэтому фазу/сгонку считаем только если ЛОКАЛЬНЫЙ календарный
  // день старта строго позже сегодняшнего. Дата-only — как есть, таймстемп —
  // его локальный календарный день.
  let invalidDate = false;
  let startDay: string | null = null;
  const trimmedDate = rawDate;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) {
    if (isIsoDate(trimmedDate)) startDay = trimmedDate;
    else invalidDate = true;
  } else {
    const prefix = trimmedDate.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(prefix) && !isIsoDate(prefix)) {
      invalidDate = true;
    } else {
      const ms = Date.parse(trimmedDate);
      if (!Number.isFinite(ms)) invalidDate = true;
      else {
        const d = new Date(ms);
        if (!Number.isFinite(d.getTime())) invalidDate = true;
        else {
          const pad = (n: number) => String(n).padStart(2, '0');
          startDay = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        }
      }
    }
  }
  if (invalidDate || !startDay) {
    return {
      weeksOut: null,
      phase: null,
      cut: null,
      note: 'Сгонка: дата старта некорректна — фаза не рассчитана.',
    };
  }
  if (startDay <= localIsoDate()) {
    return {
      weeksOut: null,
      phase: null,
      cut: null,
      note: 'Сгонка: дата старта уже прошла или сегодня — фаза и весогонка не рассчитаны.',
    };
  }
  const weeksOut = weeksUntilStart(undefined, rawDate);
  if (weeksOut == null || !Number.isFinite(weeksOut) || weeksOut <= 0) {
    return {
      weeksOut: null,
      phase: null,
      cut: null,
      note: 'Сгонка: дата старта некорректна — фаза не рассчитана.',
    };
  }
  const phase = prepPhaseForWeeksOut(weeksOut);
  const bw = input.bodyWeightKg ?? 80;
  const cut = planWeightCut({
    startKg: bw,
    targetKg: input.targetWeightKg ?? bw,
    weeksOut,
    sex: input.sex || 'male',
    ...(Number.isFinite(Number((input as any).ageYears)) && (input as any).ageYears != null
      ? { ageYears: Number((input as any).ageYears) }
      : {}),
    ...(Array.isArray((input as any).weightCutMethods) ? { methods: (input as any).weightCutMethods } : {}),
    ...((input as any).weightCutSupervised != null ? { supervisedByDoctor: !!(input as any).weightCutSupervised } : {}),
    ...((input as any).weightCutGuardianConsent != null
      ? { guardianConsent: !!(input as any).weightCutGuardianConsent }
      : {}),
  });
  return { weeksOut, phase, cut, note: `До старта ${weeksOut} нед (${phase}) · ${cut.note}` };
}

export function applyArmPro(input: ArmProInput): ArmProResult {
  const rationale: string[] = [];
  const warnings: string[] = [];
  let volumeMult = 1;
  let rirShift = 0;
  let replaceSideWithIso = false;
  let replaceHeavyPronWithPulses = false;
  let workMaxPatch: Record<string, number> = {};
  let wafLine: string | null = null;
  let supermatchLine: string | null = null;
  let sparringLine: string | null = null;
  let videoLine: string | null = null;
  let cutLine: string | null = null;
  let bilateralLine: string | null = null;
  let matchupLine: string | null = null;
  let rfdLine: string | null = null;
  let gripRpeLine: string | null = null;
  let ladderLine: string | null = null;
  let simLine: string | null = null;
  let longevityLine: string | null = null;
  let fuelLine: string | null = null;
  let cnsLine: string | null = null;
  let lrLine: string | null = null;
  let iqLine: string | null = null;
  let calendarLine: string | null = null;
  let cycleLine: string | null = null;
  let cocLine: string | null = null;
  let pyramidLine: string | null = null;
  let regimenLine: string | null = null;
  let axisLine: string | null = null;
  let medleyLine: string | null = null;
  let forLine: string | null = null;

  // A. WAF-карточка (при наличии веса/возраста)
  try {
    if (input.bodyWeightKg != null || input.ageYears != null || input.arm) {
      const card = buildWafStartCard({
        sex: input.sex,
        ageYears: input.ageYears ?? 30,
        bodyWeightKg: input.bodyWeightKg ?? 80,
        arm: input.arm ?? 'both',
        para: (input.paraClass as never) ?? 'none',
        strapExpected: input.strapExpected,
      });
      const wafParts = [
        `WAF ${WAF_AGE_GROUP_RU[card.ageGroup] || card.ageGroup} · кат. ${card.weightClass.label} кг · зачётов: ${card.entriesCount} (${armHandsRuJoin(card.arms)}) · ${card.weighInNote}`,
      ];
      if (card.weightNote) wafParts.push(card.weightNote);
      if (card.eligibilityNote) wafParts.push(card.eligibilityNote);
      if (card.approxNote) wafParts.push(card.approxNote);
      wafLine = wafParts.join(' · ');
      rationale.push(wafLine);
      if (!card.weightClass.fits)
        warnings.push(`WAF: перевес ${Math.abs(card.weightClass.deltaKg).toFixed(1)} кг — см. весогонку.`);
      else if (card.weightClass.label !== 'Open' && card.weightClass.deltaKg < 1)
        warnings.push(
          `WAF: запас всего ${card.weightClass.deltaKg.toFixed(1)} кг до ${card.weightClass.label} — контроль веса.`,
        );
    }
  } catch {
    /* WAF опционален */
  }

  // B. Двусторонность
  try {
    if (input.leftKg != null || input.rightKg != null) {
      const b = planBilateralVolume({
        leftKg: input.leftKg,
        rightKg: input.rightKg,
        dominantArm: input.dominantArm,
        baseSets: 10,
        mrvSets: 16,
      });
      bilateralLine = `L/R: ${localizeArmHandsText(b.note)} (слабая ${armHandRu(b.weakArm) || '—'} ${b.weakSets} / сильная ${b.strongSets})`;
      rationale.push(bilateralLine);
      if (b.asymmetryPct != null && b.asymmetryPct >= 12)
        warnings.push(`Асимметрия ${b.asymmetryPct}% — добивка слабой руки.`);
    }
  } catch {
    /* опционально */
  }

  // F. Бенчи → workMax (оценочно, не затирает явный workMax билдера)
  try {
    if (input.bench && Object.keys(input.bench).length > 0) {
      workMaxPatch = workMaxFromBenchmarks(input.bench);
      const keys = Object.keys(workMaxPatch);
      if (keys.length) rationale.push(`Бенчи → веса: ${keys.map((k) => `${k}=${workMaxPatch[k]}`).join(', ')}`);
    }
  } catch {
    /* опционально */
  }

  // G. Дневник → авторегуляция
  try {
    if (input.diary && input.diary.length > 0) {
      const auto = autoregArmFromDiary(input.diary);
      volumeMult = Math.min(volumeMult, auto.volumeMult);
      rirShift = Math.max(rirShift, auto.rirShift);
      replaceSideWithIso = replaceSideWithIso || auto.replaceSideWithIso;
      replaceHeavyPronWithPulses = replaceHeavyPronWithPulses || auto.replaceHeavyPronWithPulses;
      const autoregNoteRu = String(auto.note || '')
        .replace(/\bSide\b/gi, 'Боковое')
        .replace(/\bPron heavy\b/gi, 'Тяжёлая пронация')
        .replace(/\bpulses\b/gi, 'пульсы');
      rationale.push(`Дневник: ${autoregNoteRu}`);
      if (auto.volumeMult < 1) warnings.push(`Авторегуляция: объём ×${auto.volumeMult}, RIR+${auto.rirShift}.`);
      // TOP wave-4: CNS-автоподсчёт тяжёлых из дневника (2+ RPE≥8 → ×0.8)
      try {
        const cns = cnsFromDiary(input.diary);
        if (cns.note) {
          volumeMult = Math.min(volumeMult, cns.volumeMult);
          rationale.push(cns.note);
          warnings.push(`CNS: ${cns.heavyDays} тяжёлых за 7 дней — план ×${cns.volumeMult}.`);
          if (!cnsLine) cnsLine = cns.note;
        }
      } catch {
        /* опционально */
      }
    }
  } catch {
    /* опционально */
  }

  // C. Суперматч
  try {
    if (input.supermatch || (input.goal as string) === 'supermatch' || (input.goal as string) === 'endurance') {
      const sm = buildSupermatchPlan({ level: input.level, baseSets: 12 });
      supermatchLine = `Суперматч: ${sm.rounds.length} раундов, TUT ${sm.totalTimeUnderTensionSec}с — ${sm.note}`;
      rationale.push(supermatchLine);
    }
  } catch {
    /* опционально */
  }

  // D. Ремень
  try {
    if (input.strapExpected) {
      const strap = buildStrapSession(input.level);
      rationale.push(`Ремень: ${strap.totalHolds} удержаний — ${strap.note}`);
    }
  } catch {
    /* опционально */
  }

  // E. Спарринг-гейт
  try {
    const sparPct = input.sparring ? normalizeSparringIntensity(input.sparring.intensityPct) : null;
    if (input.sparring && sparPct != null) {
      const wc = resolveArmProWeekContext(input);
      const sp = planSparring({
        intensityPct: sparPct,
        level: input.level,
        partnerDeltaKg: input.sparring.partnerDeltaKg ?? 0,
        sessionsThisWeek: input.sparring.sessionsThisWeek ?? 0,
        ...(wc.phase ? { phase: wc.phase } : {}),
        ...(wc.isDeload ? { isDeload: true } : {}),
        ...(wc.isPeakingLast ? { isPeakingLast: true } : {}),
      });
      // P3 #19: при переданном недельном контексте (isDeload/phase/lightWeeks)
      // гейт недели учитывается здесь; без контекста — прежняя честная оговорка.
      const planLightWeeks = Array.from(new Set([...wc.deloadWeeks, ...wc.peakingWeeks, ...wc.taperWeeks])).sort(
        (a, b) => a - b,
      );
      sparringLine = `Спарринг ${sp.intensityPct}%: ${sp.rounds}×${sp.roundSec}с, партнёр ${sp.partnerDeltaKg >= 0 ? '+' : ''}${sp.partnerDeltaKg} кг — ${
        sp.allowed ? 'допущен (вне делода/пика; проверяйте неделю)' : 'ЗАПРЕЩЁН'
      }`;
      rationale.push(sparringLine);
      if (!sp.allowed) warnings.push(...sp.warnings.map((w) => `Спарринг: ${localizeSparringWarning(w)}`));
      if (sparPct === 100 && planLightWeeks.length > 0) {
        warnings.push(
          `Спарринг 100%: в плане есть делод/тейпер/пик (нед ${planLightWeeks.join(', ')}) — в эти недели 100% запрещён, только 70% (arm-sparring).`,
        );
      }
    }
  } catch {
    /* опционально */
  }

  // H. Весогонка + календарь + ноги-якорь
  let legsAnchorSets = 0;
  try {
    const ctx = resolveCompetitionCut(input);
    if (ctx) {
      cutLine = ctx.note;
      rationale.push(cutLine);
      if (ctx.cut) {
        if (ctx.cut.status === 'too_fast') warnings.push(`Сгонка: ${ctx.cut.note}`);
        if (ctx.cut.status === 'blocked_minor' || ctx.cut.status === 'blocked_unsafe') {
          warnings.push(`Весогонка заблокирована гейтом безопасности: ${ctx.cut.note}`);
        } else if (ctx.cut.guard?.status === 'caution') {
          const cautionLine = ctx.cut.guard.warnings[0] || ctx.cut.guard.notes[0] || ctx.cut.guard.label;
          if (cautionLine) warnings.push(`Весогонка (осторожно): ${cautionLine}`);
        }
        // тейпер-подсказка при близком старте (только когда фаза реально рассчитана)
        if (ctx.phase === 'peak' || ctx.phase === 'taper')
          rationale.push('Близкий старт — держите side минимум, только техника+изометрия.');
      }
    }
    // ноги-якорь всегда считаем (мини-блок дешёвый)
    const legs = legsAnchorBlock(input.level);
    legsAnchorSets = legs.reduce((s, e) => s + e.sets, 0);
  } catch {
    /* опционально */
  }

  // I. Видео-трек
  try {
    if (input.trackCsv) {
      const pts = parseArmTrackCsv(input.trackCsv);
      const m = armPathMetrics(pts);
      const traj = classifyArmTrajectory(pts);
      if (m && traj) {
        videoLine = `Видео: ${ruCount(m.points, RU_POINTS)}, петля X ${m.xLoop}, тип ${
          traj === 'inside_hook' ? 'хук (внутрь)' : traj === 'outside_toproll' ? 'топролл (наружу)' : 'пресс (прямо)'
        }`;
        rationale.push(videoLine);
      }
    }
  } catch {
    /* опционально */
  }

  // J. Помост-подсказка для армлифтинга (план попыток по RT-цели из workMax)
  try {
    if ((input.discipline as string) === 'armlifting' && input.workMax) {
      const rt = (input.workMax as Record<string, number>)['grip_support'] ?? workMaxPatch['grip_support'];
      if (Number.isFinite(Number(rt)) && Number(rt) > 0) {
        const att = planAttempts(Number(rt));
        if (att.length === 3)
          rationale.push(
            `Помост ${armImplementRu('rolling_thunder')}: попытки ${att.join(' / ')} кг (90/96/102% цели).`,
          );
      }
    }
  } catch {
    /* опционально */
  }

  // TOP T1–T8: аддитивная связка (всё try/catch, вход — через as any чтобы не менять ArmBuilderInput)
  try {
    const ex = input as unknown as Record<string, unknown>;
    if (ex['oppStyle'] != null || ex['oppHand'] != null || ex['weightDeltaKg'] != null) {
      const mp = profileOpponent({
        myTechnique: String((input as { technique?: string }).technique ?? 'balanced'),
        oppStyle: ex['oppStyle'] as string,
        oppHand: ex['oppHand'] as string,
        weightDeltaKg: Number(ex['weightDeltaKg'] ?? 0),
        strapExpected: !!(input as { strapExpected?: boolean }).strapExpected,
      });
      matchupLine = `Матчап: ${mp.note}`;
      rationale.push(matchupLine);
    }
  } catch {
    /* опционально */
  }
  try {
    const ex = input as unknown as Record<string, unknown>;
    if (ex['explosivePct'] != null || ex['rfd'] === true) {
      const rfd = buildRfdSession({
        explosivePct: Number(ex['explosivePct'] ?? NaN),
        fastPct: Number(ex['fastPct'] ?? NaN),
        slowIndex: Number(ex['slowIndex'] ?? NaN),
        level: String((input as { level?: string }).level ?? 'intermediate'),
      });
      rfdLine = `RFD: ${localizeRfdText(rfd.note)}`;
      rationale.push(rfdLine);
    }
  } catch {
    /* опционально */
  }
  try {
    const ex = input as unknown as Record<string, unknown>;
    if (ex['gripWeek'] != null || ex['gripPhase'] != null || ex['gripAuto'] === true) {
      const g = buildGripRpe({ week: Number(ex['gripWeek'] ?? 1), phase: ex['gripPhase'] as string });
      gripRpeLine = `Grip-RPE: ${localizeGripRpeText(g.note)}${ex['gripAuto'] === true && ex['gripWeek'] == null && ex['gripPhase'] == null ? ' (авто-волна по неделям плана)' : ''}`;
      rationale.push(gripRpeLine);
    }
  } catch {
    /* опционально */
  }
  try {
    const ex = input as unknown as Record<string, unknown>;
    if (ex['ladderFrom'] != null) {
      ladderLine = ladderAdvice(
        String(ex['ladderFrom']),
        Number(ex['ladderValue'] ?? 0),
        String((input as { sex?: string }).sex ?? 'male'),
      );
      rationale.push(ladderLine);
    }
  } catch {
    /* опционально */
  }
  try {
    const ex = input as unknown as Record<string, unknown>;
    if (ex['contestSim'] === true) {
      const sim = buildContestSimWeek({
        level: String((input as { level?: string }).level ?? 'intermediate'),
        discipline: String((input as { discipline?: string }).discipline ?? 'armwrestling'),
        strapExpected: !!(input as { strapExpected?: boolean }).strapExpected,
        foulIds: ex['foulIds'] as string[],
        targetKg: Number(ex['simTargetKg'] ?? NaN),
        supermatch: !!(input as { supermatch?: boolean }).supermatch,
      });
      simLine = localizeContestSimText(sim.note);
      rationale.push(simLine);
    }
  } catch {
    /* опционально */
  }
  try {
    if ((input as { ageYears?: number }).ageYears != null && Number((input as { ageYears?: number }).ageYears) >= 40) {
      const lon = buildLongevityPlan({ ageYears: Number((input as { ageYears?: number }).ageYears) });
      longevityLine = lon.note;
      rationale.push(longevityLine);
      volumeMult = Math.min(volumeMult, lon.volumeMult);
    }
  } catch {
    /* опционально */
  }
  try {
    const ex = input as unknown as Record<string, unknown>;
    if (ex['tableSession'] != null || ex['tendonFuel'] === true) {
      const f = buildTendonFuel({
        bodyWeightKg: Number((input as { bodyWeightKg?: number }).bodyWeightKg ?? 80),
        tableSession: ex['tableSession'] !== false,
      });
      fuelLine = f.note;
      rationale.push(fuelLine);
    }
  } catch {
    /* опционально */
  }
  try {
    const ex = input as unknown as Record<string, unknown>;
    if (ex['cnsCheck'] === true) {
      const c = checkCnsGuard({
        heavyGripThisWeek: Number(ex['heavyGripThisWeek'] ?? 0),
        plannedHeavy: ex['plannedHeavy'] !== false,
        hoursSinceHeavyPull: Number(ex['hoursSinceHeavyPull'] ?? 72),
      });
      cnsLine = c.note;
      rationale.push(`CNS: ${c.note}`);
      volumeMult = Math.min(volumeMult, c.volumeMult);
      if (!c.allowed) warnings.push(`CNS: ${c.rules.join(' ')}`);
    }
  } catch {
    /* опционально */
  }
  try {
    if ((input as { leftKg?: number }).leftKg != null || (input as { rightKg?: number }).rightKg != null) {
      const lr = planLrSplit({
        leftKg: Number((input as { leftKg?: number }).leftKg),
        rightKg: Number((input as { rightKg?: number }).rightKg),
      });
      lrLine = localizeArmHandsText(lr.note);
      if (lr.asymmetryPct != null && lr.asymmetryPct >= 7)
        rationale.push(`L/R сплит: ${localizeArmHandsText(lr.note)}`);
    }
  } catch {
    /* опционально */
  }
  try {
    const ex = input as unknown as Record<string, unknown>;
    if (Array.isArray(ex['bouts'])) {
      const iq = analyzeTableIq({ bouts: ex['bouts'] as never });
      iqLine = iq.note;
      rationale.push(`Table-IQ: ${iq.note}`);
      for (const l of iq.levers.slice(0, 1)) rationale.push(`Table-IQ рычаг: ${l}`);
    }
  } catch {
    /* опционально */
  }
  try {
    const ex = input as unknown as Record<string, unknown>;
    if (ex['calStartIso'] != null) {
      const cal = buildArmCalendar({
        startIso: ex['calStartIso'] as string,
        priority: (ex['calPriority'] as string) ?? 'A',
        series: (ex['calSeries'] as string) ?? 'local',
        startKg: Number((input as { bodyWeightKg?: number }).bodyWeightKg ?? 0),
        targetKg: Number((input as { targetWeightKg?: number }).targetWeightKg ?? 0),
        sex: String((input as { sex?: string }).sex ?? 'male'),
      });
      calendarLine = cal.note;
      rationale.push(`Календарь: ${cal.note}`);
    }
  } catch {
    /* опционально */
  }
  // CYCLES: именной цикл (библиотека) — строка + fit-предупреждение без согласия
  try {
    const ex = input as unknown as Record<string, unknown>;
    if (typeof ex['cycleId'] === 'string' && ex['cycleId']) {
      const c = getArmCycle(String(ex['cycleId']));
      if (c) {
        const fit = fitCycleToWeeks(c.id, Number((input as { weeks?: number }).weeks || 8));
        cycleLine = `Цикл: ${c.name} (${armCycleFitRu(fit.fit)}) — ${c.rpe}. ${c.deloadRule}`;
        rationale.push(cycleLine);
        if (fit.needsConsent && !(ex as Record<string, unknown>)['cycleConsent'])
          warnings.push(`Цикл: ${localizeArmCycleFitText(fit.note)}`);
      }
    }
  } catch {
    /* опционально */
  }
  // CoC-лестница IronMind (при заданном рабочем уровне)
  try {
    const ex = input as unknown as Record<string, unknown>;
    if (typeof ex['cocWorking'] === 'string' && ex['cocWorking']) {
      const t = planCocTriple(String(ex['cocWorking']));
      const cocTripleRu = localizeCocText(t.note).replace(/^CoC:\s*/i, '');
      cocLine = `CoC: ${cocTripleRu}`;
      rationale.push(cocLine);
      try {
        const ph = String((input as { goal?: string }).goal || 'strength');
        const wp = cocWeekProtocol(
          ph === 'peaking' ? 'peaking' : ph === 'strength' ? 'intensification' : 'accumulation',
          String(ex['cocWorking']),
        );
        rationale.push(`CoC-неделя: ${localizeCocText(wp.sets)} — ${localizeCocText(wp.note)}`);
      } catch {
        /* опционально */
      }
    }
  } catch {
    /* опционально */
  }
  // Flat pyramid Bompa (при явном включении)
  try {
    const ex = input as unknown as Record<string, unknown>;
    if (ex['flatPyramid'] === true) {
      const st = flatPyramidFrom5Rm(Number(ex['flatPyramidWeightKg'] || 40), 1);
      const adv = flatPyramidStep({ ...st, sets: 3 }, true);
      const advNote = String(adv.note || '').replace(/^Flat pyramid:\s*/i, 'Плоская пирамида: ');
      pyramidLine = `Плоская пирамида: ${adv.prescription}. ${advNote}`;
      rationale.push(pyramidLine);
    }
  } catch {
    /* опционально */
  }
  // Режимы школ Larratt/Brzenk/Акимов
  try {
    const ex = input as unknown as Record<string, unknown>;
    if (
      ex['bloodflow'] === true ||
      ex['heavySingles'] === true ||
      ex['pumpkinArm'] != null ||
      ex['neverFail'] === true ||
      ex['brzenkMode'] === true ||
      ex['akimovHook'] === true
    ) {
      const r = planArmRegimen({
        bloodflow: ex['bloodflow'] === true,
        pumpkinArm: (ex['pumpkinArm'] === 'left' || ex['pumpkinArm'] === 'right' ? ex['pumpkinArm'] : null) as
          'left' | 'right' | null,
        neverFail: ex['neverFail'] === true,
        heavySingles: ex['heavySingles'] === true,
        brzenkMode: ex['brzenkMode'] === true,
        akimovHook: ex['akimovHook'] === true,
        compPeriod: ex['compPeriod'] === true,
        level: String((input as { level?: string }).level ?? 'intermediate'),
      });
      volumeMult = Math.min(volumeMult, r.volumeMult);
      rirShift = Math.max(rirShift, r.rirShift);
      for (const l of r.lines) rationale.push(l);
      for (const wmsg of r.warnings) warnings.push(`Режим: ${wmsg}`);
      regimenLine = r.lines[0] || null;
    }
  } catch {
    /* опционально */
  }
  // Humerus-axis 2026 (при явном чек-листе позиции)
  try {
    const ex = input as unknown as Record<string, unknown>;
    if (ex['axisCheck'] != null && typeof ex['axisCheck'] === 'object') {
      const a = checkHumerusAxis(ex['axisCheck'] as never);
      axisLine = `Ось: риск ${armHumerusRiskRu(a.risk)} (${ruCount(a.score, RU_FLAGS)}). ${a.cues[0] || ''}`;
      rationale.push(axisLine);
      for (const wmsg of a.warnings) warnings.push(`Ось: ${wmsg}`);
    }
  } catch {
    /* опционально */
  }
  // Медли ArmliftingUSA
  try {
    const ex = input as unknown as Record<string, unknown>;
    if (typeof ex['medleyId'] === 'string' && ex['medleyId']) {
      const m = getMedley(String(ex['medleyId']));
      if (m) {
        const rot = medleyRotationForWeek(m.id, Number((input as { weeks?: number }).weeks || 1));
        medleyLine = `Медли: ${m.note} Ротация недели → ${armImplementRu(rot)}.`;
        rationale.push(medleyLine);
        const att = (
          input as unknown as { medleyAttempts?: Array<{ eventIdx: number; weightKg: number; success: boolean }> }
        ).medleyAttempts;
        if (Array.isArray(att) && att.length > 0) {
          const sim = simulateMedley(m.id, att);
          medleyLine += ` Факт: ${sim.best.join(' + ')} = ${sim.total}.`;
          rationale.push(
            `Медли-факт: лучшие ${sim.best.join(' + ')} = ${sim.total} (${sim.done.some(Boolean) ? 'есть срывы — опенер занизить' : 'все события открыты'}).`,
          );
        }
      }
    }
  } catch {
    /* опционально */
  }
  // FOR-7 (гейт уровня/CNS)
  try {
    const ex = input as unknown as Record<string, unknown>;
    if (ex['forMode'] === true) {
      const g = forGate({ level: String((input as { level?: string }).level ?? 'intermediate') });
      const p = buildForWeek((ex['forSpecialization'] as never) || 'support');
      forLine = p.note;
      rationale.push(`FOR-7: ${p.note}`);
      rationale.push(`FOR-отскок: ${p.rebound.replace(/^Rebound\b/i, 'Отскок')} ${p.retest}`);
      if (!g.allowed) for (const wmsg of g.warnings) warnings.push(`FOR: ${wmsg}`);
    }
  } catch {
    /* опционально */
  }
  try {
    const kind = resolveArmWarmupKind(input);
    const w = buildArmWarmup(kind);
    const checklist = w.steps.map((s) => s.title).join(' → ');
    rationale.push(`Разминка (${armWarmupKindRu(kind)}, ${w.minutes} мин): ${w.note} Чеклист: ${checklist}.`);
  } catch {
    /* опционально */
  }

  // F-добавка: radial/fingers напоминалка (сам пул правит билдер через ensureRadialFingers в FullArm)
  try {
    void ensureRadialFingers;
  } catch {
    /* noop */
  }

  return {
    rationale,
    warnings,
    volumeMult: Math.round(volumeMult * 100) / 100,
    rirShift,
    replaceSideWithIso,
    replaceHeavyPronWithPulses,
    workMaxPatch,
    wafLine,
    supermatchLine,
    sparringLine,
    videoLine,
    cutLine,
    bilateralLine,
    legsAnchorSets,
    matchupLine,
    rfdLine,
    gripRpeLine,
    ladderLine,
    simLine,
    longevityLine,
    fuelLine,
    cnsLine,
    lrLine,
    iqLine,
    calendarLine,
    cycleLine,
    cocLine,
    pyramidLine,
    regimenLine,
    axisLine,
    medleyLine,
    forLine,
  };
}

// ── Структурированная PRO-сводка для тренера (JSON-экспорт, печать, UI) ──

export interface ArmProSummary {
  waf: {
    ageGroup: string;
    weightClass: string;
    entries: number;
    weighInNote: string;
    eligibilityNote?: string | null;
    simplified?: boolean;
    approxNote?: string | null;
    weightNote?: string | null;
  } | null;
  bilateral: { asymmetryPct: number; weakArm: string; weakSets: number; strongSets: number } | null;
  cut: { weeksOut: number; phase: string; status: string; note: string } | null;
  supermatch: { rounds: number; tutSec: number } | null;
  sparring: { intensityPct: number; allowed: boolean; warnings: string[] } | null;
  attempts: { implement: string; attempts: number[]; wrPct: number } | null;
  video: { points: number; xLoop: number; trajectory: string } | null;
  autoreg: { volumeMult: number; rirShift: number; note: string } | null;
  cns: { heavyDays: number; volumeMult: number; note: string } | null;
  cycle: { id: string; name: string; weeks: number; fit: string; taperPreset: string } | null;
  medley: { id: string; name: string; best: number[]; total: number } | null;
  coc: { working: string; challenge: string | null; note: string } | null;
  regimen: { volumeMult: number; rirShift: number; lines: string[] } | null;
}

/** Чистая сводка: те же движки, что в applyArmPro, но структурой (не строками). */
export function buildArmProSummary(input: ArmProInput): ArmProSummary {
  const out: ArmProSummary = {
    waf: null,
    bilateral: null,
    cut: null,
    supermatch: null,
    sparring: null,
    attempts: null,
    video: null,
    autoreg: null,
    cns: null,
    cycle: null,
    medley: null,
    coc: null,
    regimen: null,
  };
  try {
    if (input.bodyWeightKg != null || input.ageYears != null || input.arm) {
      const card = buildWafStartCard({
        sex: input.sex,
        ageYears: input.ageYears ?? 30,
        bodyWeightKg: input.bodyWeightKg ?? 80,
        arm: input.arm ?? 'both',
        para: (input.paraClass as never) ?? 'none',
        strapExpected: input.strapExpected,
      });
      out.waf = {
        ageGroup: card.ageGroup,
        weightClass: card.weightClass.label,
        entries: card.entriesCount,
        weighInNote: card.weighInNote,
        eligibilityNote: card.eligibilityNote ?? null,
        simplified: !!card.simplified,
        approxNote: card.approxNote ?? null,
        weightNote: card.weightNote ?? null,
      };
    }
  } catch {
    /* опционально */
  }
  try {
    if (input.leftKg != null || input.rightKg != null) {
      const b = planBilateralVolume({
        leftKg: input.leftKg,
        rightKg: input.rightKg,
        dominantArm: input.dominantArm,
        baseSets: 10,
        mrvSets: 16,
      });
      if (b.asymmetryPct != null && b.weakArm)
        out.bilateral = {
          asymmetryPct: b.asymmetryPct,
          weakArm: b.weakArm,
          weakSets: b.weakSets,
          strongSets: b.strongSets,
        };
    }
  } catch {
    /* опционально */
  }
  try {
    const ctx = resolveCompetitionCut(input);
    if (ctx) {
      out.cut = {
        weeksOut: ctx.weeksOut ?? 0,
        phase: ctx.phase ?? 'none',
        status: ctx.cut?.status ?? 'no_data',
        note: ctx.cut?.note ?? ctx.note,
      };
    }
  } catch {
    /* опционально */
  }
  try {
    if (input.supermatch || (input.goal as string) === 'supermatch' || (input.goal as string) === 'endurance') {
      const sm = buildSupermatchPlan({ level: input.level, baseSets: 12 });
      out.supermatch = { rounds: sm.rounds.length, tutSec: sm.totalTimeUnderTensionSec };
    }
  } catch {
    /* опционально */
  }
  try {
    const sparPct = input.sparring ? normalizeSparringIntensity(input.sparring.intensityPct) : null;
    if (input.sparring && sparPct != null) {
      const wc = resolveArmProWeekContext(input);
      const sp = planSparring({
        intensityPct: sparPct,
        level: input.level,
        partnerDeltaKg: input.sparring.partnerDeltaKg ?? 0,
        sessionsThisWeek: input.sparring.sessionsThisWeek ?? 0,
        ...(wc.phase ? { phase: wc.phase } : {}),
        ...(wc.isDeload ? { isDeload: true } : {}),
        ...(wc.isPeakingLast ? { isPeakingLast: true } : {}),
      });
      out.sparring = {
        intensityPct: sp.intensityPct,
        allowed: sp.allowed,
        warnings: sp.warnings.map((w) => localizeSparringWarning(w)),
      };
    }
  } catch {
    /* опционально */
  }
  try {
    if (input.trackCsv) {
      const pts = parseArmTrackCsv(input.trackCsv);
      const m = armPathMetrics(pts);
      const traj = classifyArmTrajectory(pts);
      if (m && traj) out.video = { points: m.points, xLoop: m.xLoop, trajectory: traj };
    }
  } catch {
    /* опционально */
  }
  try {
    if (input.diary && input.diary.length > 0) {
      const auto = autoregArmFromDiary(input.diary);
      const autoregNoteRu = String(auto.note || '')
        .replace(/\bSide\b/gi, 'Боковое')
        .replace(/\bPron heavy\b/gi, 'Тяжёлая пронация')
        .replace(/\bpulses\b/gi, 'пульсы');
      out.autoreg = { volumeMult: auto.volumeMult, rirShift: auto.rirShift, note: autoregNoteRu };
      const cns = cnsFromDiary(input.diary);
      if (cns.note) out.cns = { heavyDays: cns.heavyDays, volumeMult: cns.volumeMult, note: cns.note };
    }
  } catch {
    /* опционально */
  }
  try {
    if ((input.discipline as string) === 'armlifting') {
      const merged: Record<string, number> = { ...workMaxFromBenchmarks(input.bench || {}), ...(input.workMax || {}) };
      const rt = merged['grip_support'];
      if (Number.isFinite(Number(rt)) && Number(rt) > 0) {
        const att = planAttempts(Number(rt));
        if (att.length === 3) {
          const wr = platformWrFor('rolling_thunder', input.sex || 'male');
          out.attempts = {
            implement: 'rolling_thunder',
            attempts: att,
            wrPct: Math.round((Number(rt) / wr) * 1000) / 10,
          };
        }
      }
    }
  } catch {
    /* опционально */
  }
  // Интернет-циклы R5: те же движки, что в applyArmPro, но структурой.
  try {
    const cid = String((input as unknown as Record<string, unknown>)['cycleId'] || '');
    const c = cid ? getArmCycle(cid) : undefined;
    if (c) {
      const fit = fitCycleToWeeks(c.id, Number((input as { weeks?: number }).weeks || 8));
      out.cycle = { id: c.id, name: c.name, weeks: c.weeks, fit: fit.fit, taperPreset: c.taperPreset };
    }
  } catch {
    /* опционально */
  }
  try {
    const mid = String((input as unknown as Record<string, unknown>)['medleyId'] || '');
    const m = mid ? getMedley(mid) : undefined;
    if (m) {
      const att = (
        input as unknown as { medleyAttempts?: Array<{ eventIdx: number; weightKg: number; success: boolean }> }
      ).medleyAttempts;
      const sim =
        Array.isArray(att) && att.length ? simulateMedley(m.id, att) : { best: m.events.map(() => 0), total: 0 };
      out.medley = { id: m.id, name: m.name, best: sim.best, total: sim.total };
    }
  } catch {
    /* опционально */
  }
  try {
    const cw = String((input as unknown as Record<string, unknown>)['cocWorking'] || '');
    if (cw) {
      const t = planCocTriple(cw);
      out.coc = {
        working: t.work,
        challenge: t.challenge,
        note: localizeCocText(t.note).replace(/^CoC:\s*/i, ''),
      };
    }
  } catch {
    /* опционально */
  }
  try {
    const ex = input as unknown as Record<string, unknown>;
    if (
      ex['bloodflow'] === true ||
      ex['heavySingles'] === true ||
      ex['pumpkinArm'] != null ||
      ex['neverFail'] === true ||
      ex['brzenkMode'] === true ||
      ex['akimovHook'] === true
    ) {
      const r = planArmRegimen({
        bloodflow: ex['bloodflow'] === true,
        pumpkinArm: (ex['pumpkinArm'] === 'left' || ex['pumpkinArm'] === 'right' ? ex['pumpkinArm'] : null) as
          'left' | 'right' | null,
        neverFail: ex['neverFail'] === true,
        heavySingles: ex['heavySingles'] === true,
        brzenkMode: ex['brzenkMode'] === true,
        akimovHook: ex['akimovHook'] === true,
        compPeriod: ex['compPeriod'] === true,
        level: String((input as { level?: string }).level ?? 'intermediate'),
      });
      out.regimen = { volumeMult: r.volumeMult, rirShift: r.rirShift, lines: r.lines };
    }
  } catch {
    /* опционально */
  }
  return out;
}
