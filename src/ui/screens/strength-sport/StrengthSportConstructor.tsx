/**
 * StrengthSportConstructor.tsx — премиальный конструктор Стронгмен / ТА.
 * Стекло + градиенты, современный мобильный стиль. Полностью изолирован.
 */
import React from 'react';
import { ruCount, RU_BLOCKS, RU_EVENTS } from '../../../engines/ru-plural';
import { useStrengthSportWizard, type StrengthSportStep } from './useStrengthSportWizard';
import { StrengthSportPlanView } from './StrengthSportPlanView';
import { StrengthExportActions } from './StrengthExportActions';
import { StrengthGlossaryCard } from './StrengthGlossaryCard';
import { StrengthGlossaryProCard } from './StrengthGlossaryProCard';
import { StrengthMethodologyGuideCard } from './StrengthMethodologyGuideCard';
import { StrengthCyclesGuideCard } from './StrengthCyclesGuideCard';
import { StrengthTaRulesCard } from './StrengthTaRulesCard';
import { StrengthSmEventPlaybookCard } from './StrengthSmEventPlaybookCard';
import { StrengthSmCuePackCard } from './StrengthSmCuePackCard';
import { buildStrengthSportPlan } from '../../../engines/strength-sport/strength-sport-builder.engine';
import { buildStrengthPlanAsync } from '../../../engines/strength-sport/strength-sport-build-async';
import { SM_SIMULATOR_NOTE } from '../../../engines/strength-sport/strength-sport-contest-simulator.engine';
import { finalizeStrengthSportPlan } from '../../../engines/strength-sport/strength-sport-finalize.engine';
import { refreshStrengthSportDerived } from '../../../engines/strength-sport/strength-sport-derived.engine';
import {
  STRENGTH_SPORT_PATTERNS,
  recommendStrengthSportPattern,
  getStrengthSportPattern,
  isRollingPattern,
  weeklySessionEquivalent,
  type StrengthSportPattern,
} from '../../../engines/strength-sport/strength-sport-split-patterns';
import { buildStrengthDigestWithHash } from '../../../engines/strength-sport/strength-sport-export';
import { printHtmlApk, saveTextFileApk, shareOutcomeLabel } from '../../../core/apk-share';
import { copyText } from './clipboard';
import {
  basePmFallbackKey,
  hasSpecialtyEquipment,
  SS_EX_META,
  usedPlaceholderKeysForPlan,
} from '../../../engines/strength-sport/strength-sport-pool.engine';
import { isBodyweightExerciseSS } from '../../../engines/strength-sport/strength-sport-load-model';
import { defaultOutsideLoadFor } from '../../../engines/outside-load.engine';
import { WL_WEAKPOINT_LABELS } from '../../../engines/strength-sport/strength-sport-weakpoint';
import { SM_WEAKPOINT_LABELS } from '../../../engines/strength-sport/strength-sport-sm-biomechanics.engine';
import {
  exportPlanJson,
  importPlanJson,
  importPlanCsv,
  buildCoachPackageHtml,
} from '../../../engines/strength-sport/strength-sport-plan-io.engine';
import { CONTEST_PRESETS, type StrongmanContest } from '../../../engines/strength-sport/strength-sport-contest.types';
import { EVENT_META, isCarry } from '../../../engines/strength-sport/strength-sport-event-types';
import { syncStrengthAnnualToGeneral } from '../../../engines/strength-sport/strength-sport-annual-bridge';
import { loadTAAnnualOverlay } from '../../../engines/strength-sport/strength-sport-ta-annual-bridge.engine';
import { loadSMAnnualOverlay } from '../../../engines/strength-sport/strength-sport-sm-annual-bridge.engine';
import {
  estimate1RMFromVelocitySS,
  velocityTypeForLift,
} from '../../../engines/strength-sport/strength-sport-vbt.engine';
import {
  calibrateLVP,
  saveLVPProfile,
  loadLVPProfiles,
  velocityForLVP,
} from '../../../engines/strength-sport/strength-sport-lvp-calibration.engine';
import { intensityZoneFor } from '../../../engines/strength-sport/strength-sport-progression';
import {
  injectTAWeakPoints,
  snapshotTAPlanForInject,
  rollbackTAPlanInject,
  hasTAPlanPrev,
  TA_PLAN_KEY,
} from '../../../engines/strength-sport/strength-sport-ta-injection.engine';
import { buildDiaryTrendSS, loadDiaryLogsSS } from '../../../engines/strength-sport/strength-sport-diary.engine';
import { buildSpecProtocols, buildSMSpecProtocols } from './sm-bridge-intake';
import type { WLWeakPoint } from '../../../engines/strength-sport/strength-sport-weakpoint';
import {
  injectSMWeakPoints,
  snapshotSMPlanForInject,
  rollbackSMPlanInject,
  hasSMPlanPrev,
  SM_INJECT_PREV_KEY,
} from '../../../engines/strength-sport/strength-sport-sm-injection.engine';
import {
  saveStrengthSportPlan,
  loadStrengthSportPlan,
  loadStrengthSportPlans,
  syncStrengthSportToCloud,
} from '../../../engines/strength-sport/strength-sport-storage';
import {
  loadGymProfiles,
  saveGymProfiles,
  upsertGymProfile,
  deleteGymProfile,
  gymProfilesForDisplay,
  gymProfileMatchesEquipment,
  equipmentForGymProfile,
  normalizeRestoredEquipment,
  type SSGymProfile,
} from '../../../engines/strength-sport/strength-sport-gym-profiles.engine';
import { applyMesocycleProgression } from '../../../engines/strength-sport/strength-sport-mesocycle';
import {
  validateWeightCutProtocolSS,
  getWeighInTypeForDisciplineSS,
} from '../../../engines/strength-sport/strength-sport-weight-cut.engine';
import {
  buildAnnualFromSS,
  buildAnnualWithTaper,
  buildAnnualMultiPeak,
  saveAnnualSS,
} from '../../../engines/strength-sport/strength-sport-annual';
import { trySaveUserProgram } from '../../../engines/user-program/program-store';
import { buildUserProgramFromStrengthPlan } from '../../../engines/strength-sport/strength-sport-user-program.engine';
import { SS_CYCLES, getSSCycleById } from '../../../data/ss-cycles/ss-cycle-index';
import { recommendSSCycle } from '../../../engines/strength-sport/strength-sport-ss-selector.engine';
import { buildSSCyclePlan } from '../../../engines/strength-sport/strength-sport-ss-cycle-to-plan.engine';
import {
  pctForEditedWeight,
  pctAnchorOf,
  editedSetPct,
} from '../../../engines/strength-sport/strength-sport-load-edit.engine';
import { recomputeWeekTotals } from '../../../engines/strength-sport/strength-sport-aggregates';
import { isIsoDate, localIsoDate, mondayOfIso, parseLocalIsoDate } from '../../../core/local-date';
import { buildAnnualFromSSCycles } from '../../../engines/strength-sport/strength-sport-ss-annual.engine';
import {
  seasonPresetsFor,
  getSeasonPreset,
  recommendSeasonPlan,
  seasonInputSignature,
  seasonExtendTarget,
  widenSeasonHorizon,
  buildSeasonPlan,
  validateSeasonPeriodization,
  seasonSummaryLines,
  seasonPlanWeekCells,
  buildSeasonSummaryText,
  buildSeasonPrintHtml,
  buildSeasonIcs,
  saveSeasonPlan,
  loadSeasonPlan,
  clearSeasonPlan,
  SEASON_PHASE_META,
  type SSSeasonPlan,
} from '../../../engines/strength-sport/strength-sport-season-planner.engine';
import type {
  StrengthSportExercise,
  StrengthSportInput,
  StrengthSportPlan,
} from '../../../engines/strength-sport/strength-sport.types';
import {
  SS_PAIN_LOG_KEY,
  assessPainSS,
  assessRedFlagsSS,
  evaluateReturnCriteriaSS,
  scaleUpGateSS,
  type PainCheckInputSS,
  type RedFlagsSS,
  type ReturnCriteriaSSInput,
} from '../../../engines/strength-sport/strength-sport-safety-advisory.engine';
import { getWL, getStrong } from '../../../engines/strength-sport/strength-sport-volume';
import { isNativeApp } from '../../../core/app-platform';
import {
  weightClassFor,
  weightClassLine,
  weightClassForInput,
  smWeightClassesFor,
  RPE_CAP_OPTIONS,
  SS_BLOCK_MODELS,
  DELOAD_VS_TAPER_NOTE,
  scoreCheckin,
  pushCheckin,
  loadCheckins,
  saveCheckins,
  progHashOf,
  type SsCheckin,
} from '../../../engines/strength-sport/strength-sport-planner-pro.engine';
import {
  ROW,
  BTN,
  BTN_PRIMARY,
  BTN_SMALL,
  BTN_STRONG,
  INPUT,
  TEXT_2,
  ACCENT,
  ACCENT_STRONG,
  ACCENT_HYBRID,
  ACCENT_GRAD,
  STRONG_GRAD,
  SectionCard,
  Badge,
  InfoBanner,
  GroupHeading,
  ChipToggle,
  Field,
  Divider,
  Highlight,
  StrengthPopupSelect,
  StrengthPopupNumber,
  EventCard,
  CHIP,
  CHIP_ACTIVE,
  LEVEL_RU,
  ZONE_RU,
  EQUIP_RU,
  MOBILITY_RU,
  MODE_RU,
  GOAL_RU,
  ruLabel,
} from './StrengthUI';
import { TaAuditCards } from './TaAuditCards';
import { StrengthPlanCoachCard } from './StrengthPlanCoachCard';
import { TaReferencePanel } from './TaReferencePanel';
import { StrengthPelvicFloorCard } from './StrengthPelvicFloorCard';
import { StrengthPlansLibraryCard } from './StrengthPlansLibraryCard';
import { StrengthPainAdvisoryCard } from './StrengthPainAdvisoryCard';
import { StrengthTwoPathsHome } from './StrengthTwoPathsHome';
import { StrengthProgramCatalogScreen } from './StrengthProgramCatalogScreen';
import { StrengthPedContextCard } from './StrengthPedContextCard';
import { mergeSourceAdaptations } from '../../../engines/strength-sport/strength-sport-plan-source.engine';
import type { StrengthSportGateProfile } from '../../../engines/strength-sport/strength-sport-program-gates.engine';
import type { StrengthSportProgramCatalogItem } from '../../../engines/strength-sport/strength-sport-program-catalog.engine';
import type { StrengthSportPedPhase } from '../../../engines/strength-sport/strength-sport-ped-context.engine';
import {
  SS_WIZARD_DRAFT_KEY,
  parseSsWizardDraft,
  serializeSsWizardDraft,
  resolveSsOpenStep,
  buildSSReadinessChecks,
  applySSReadinessFix,
  normalizeTaperWeeks,
  normalizeSsWorkMode,
  isValidSsWorkMode,
  visibleStepsForWorkMode,
  stepGroupsForWorkMode,
  quickStepLabel,
  SS_WORK_MODES,
  SS_WORK_MODE_LABELS_RU,
  SS_WORK_MODE_NOTE_RU,
  SS_WORK_MODE_ONBOARDING,
  userWorkMaxKeysOf,
  demoWorkMaxKeys,
  SS_QUICK_STARTS,
  buildSSQuickStartPatch,
  quickStartNote,
  isSSFocusCompatible,
  type StrengthSportWorkMode,
  type SSSReadinessFixId,
  type SSQuickStartId,
} from './strength-sport-wizard-nav';
import { buildStrengthSportInputSummary, buildPmHintFromJournal } from './strength-sport-input-summary';
import {
  STRENGTH_SPORT_PARAM_SPECS,
  paramsForWorkMode,
  validateStrengthSportParams,
} from './strength-sport-params-schema';
import { loadSessionLog, SESSION_LOG_KEY } from '../../../engines/strength-sport/strength-sport-session-runner.engine';
import { mastersInfo } from '../../../engines/strength-sport/strength-sport-ta-masters.engine';
import {
  BTN as T_BTN,
  BTN_GHOST as T_BTN_GHOST,
  BbRowSwitch,
  BbToggleChip,
  PlannerStepNav,
  usePlannerStepScroll,
  PLANNER_HEAD_BAR,
  PLANNER_HEAD_TITLE,
  PLANNER_STEP_NAV_WRAP,
  PLANNER_FLASH,
} from '../TrainingScreen_parts/training-ui';
import { loadTrainingProfile } from '../TrainingScreen_parts/training-profile';

type Step = StrengthSportStep;

/* Лёгкий haptic на навигации (guard — тишина вне устройства) */
function buzzStep(): void {
  try {
    (navigator as any)?.vibrate?.(8);
  } catch {
    /* no-op */
  }
}
/** Подписи ПМ/стронг-ивентов. Экспорт — для теста полноты карты (tire/sled). */
export const WM_LABEL_RU: Record<string, string> = {
  backSquat: 'Присед',
  frontSquat: 'Фронт. присед',
  deadlift: 'Тяга',
  snatch: 'Рывок',
  cleanJerk: 'Толчок',
  overheadPress: 'Жим стоя',
  yokeWalk: 'Йок',
  farmersWalk: 'Фермер',
  frameCarry: 'Рама',
  husafellCarry: 'Хусафелл',
  sandbagLoad: 'Мешок загр.',
  kegToss: 'Бочка',
  carDeadlift: 'Автотяга',
  axlePress: 'Аксель-жим',
  atlasStone: 'Камень',
  axleDeadlift: 'Аксель',
  logPress: 'Лог',
  tire: 'Покрышка (снаряд)',
  sled: 'Сани (снаряд)',
};

/** Подписи 5 шкал недельного чек-ина (Field + aria-label слайдеров). */
const CHECKIN_LABEL_RU: Record<'eventFatigue' | 'grip' | 'back' | 'sleep' | 'appetite', string> = {
  eventFatigue: 'Усталость event-дня',
  grip: 'Хват',
  back: 'Поясница',
  sleep: 'Сон',
  appetite: 'Аппетит',
};

const RU_DOW = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
/** Фактическая дата старта для UI: ISO + день недели (пн — начало недели плана). */
function startDateLabel(iso: string): string {
  const d = parseLocalIsoDate(iso);
  return d ? `${iso} · ${RU_DOW[d.getDay()]}` : iso;
}

function safeWorkMaxPatch(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1000) out[k] = v;
  }
  return out;
}

function safeStringList(raw: unknown): string[] | null {
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string').slice(0, 40) : null;
}

function safeBodyweightCapability(raw: unknown): { pullUpsStrict?: number; dipsStrict?: number } | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: { pullUpsStrict?: number; dipsStrict?: number } = {};
  for (const k of ['pullUpsStrict', 'dipsStrict'] as const) {
    const n = Number((raw as any)[k]);
    if (Number.isFinite(n) && n > 0) out[k] = Math.max(0, Math.min(50, Math.trunc(n)));
  }
  return out.pullUpsStrict || out.dipsStrict ? out : null;
}

/** TP-B-02: bodyweightCapability в input — только ключи > 0 (0/пусто не передаём). */
function bodyweightCapabilityForInput(raw: unknown): { pullUpsStrict?: number; dipsStrict?: number } | undefined {
  const cap = safeBodyweightCapability(raw);
  return cap || undefined;
}

/** TP-B-08: sessionDurationCapMin в input — кламп 20..300 (валидация до клампа — в build()). */
function sessionDurationCapForInput(raw: number | null | undefined): number | undefined {
  const n = Number(raw);
  if (raw === null || raw === undefined || !Number.isFinite(n) || n <= 0) return undefined;
  return Math.max(20, Math.min(300, Math.round(n)));
}

/** Дефолты схемы параметров (для фильтра live-валидации скрытых в режиме дефолтов). */
const SS_SCHEMA_DEFAULTS: Record<string, unknown> = (() => {
  const out: Record<string, unknown> = {};
  for (const spec of STRENGTH_SPORT_PARAM_SPECS) {
    if (spec.defaultValue !== undefined) out[spec.key] = spec.defaultValue;
  }
  return out;
})();

function safeIsoDate(raw: unknown): string | null {
  return typeof raw === 'string' && isIsoDate(raw) ? raw : null;
}

/** Общий с PlanView ключ подтверждения демо-весов: значение — plan.id. */
const SS_DEMO_ACK_KEY = 'he_ss_demo_ack_v1';

function readDemoAckKey(): string | null {
  try {
    return localStorage.getItem(SS_DEMO_ACK_KEY);
  } catch {
    return null;
  }
}

/** Число из черновика мастера в допустимом диапазоне (иначе null). */
function draftNumberInRange(raw: unknown, min: number, max: number, integer = false): number | null {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
  if (!Number.isFinite(n)) return null;
  const v = integer ? Math.trunc(n) : n;
  return v >= min && v <= max ? v : null;
}

/** ISO-дата из черновика мастера (строгий формат проекта). */
function draftIsoDate(raw: unknown): string | null {
  return safeIsoDate(raw);
}

/** Строка или число → строка (для weightCutKg/entryTotalKg в состоянии-строке). */
function draftStringOrNumber(raw: unknown, maxLen = 16): string | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return String(raw).slice(0, maxLen);
  if (typeof raw === 'string') return raw.trim().slice(0, maxLen);
  return null;
}

function draftOneOf<T extends string>(raw: unknown, allowed: readonly T[]): T | null {
  return typeof raw === 'string' && (allowed as readonly string[]).includes(raw) ? (raw as T) : null;
}

/**
 * Названия веществ из профиля (`he_profile_v2.pharma.currentSubstances`) — только имена,
 * без доз: ПЭД-карточка read-only. Битый/отсутствующий профиль → пустой список.
 */
function readProfilePedSubstances(): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem('he_profile_v2');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    const pharma = parsed?.settings?.pharma ?? parsed?.pharma;
    const list = Array.isArray(pharma?.currentSubstances) ? pharma.currentSubstances : [];
    const out: string[] = [];
    for (const s of list) {
      const label = typeof s === 'string' ? s.trim() : String(s?.name || s?.id || '').trim();
      if (label && !out.includes(label)) out.push(label);
      if (out.length >= 20) break;
    }
    return out;
  } catch {
    return [];
  }
}

/** Сдвиг ISO-даты на N дней назад в локальном календаре. */
function minusDays(dateISO: string, n: number): string {
  const d = parseLocalIsoDate(dateISO);
  if (!d) return dateISO;
  d.setDate(d.getDate() - Math.trunc(n));
  return localIsoDate(d);
}

/**
 * Фактический список placeholder-ПМ плана по упражнениям недель (устаревшее
 * поле `usedPlaceholderWorkMax` не переживает правки). Без недель — доверяем полю.
 */
function collectPlaceholderWorkMax(p: StrengthSportPlan | null): string[] {
  if (!p) return [];
  const out = new Set<string>();
  let sawWeek = false;
  for (const wk of p.weeksData || []) {
    sawWeek = true;
    for (const s of wk.sessions || []) {
      for (const ex of s.exercises || []) {
        if (isBodyweightExerciseSS(ex.id)) continue;
        if (!Object.prototype.hasOwnProperty.call(SS_EX_META, ex.id)) continue;
        const k = basePmFallbackKey(ex.id, p.workMax || {});
        if (k) out.add(k);
      }
    }
  }
  if (sawWeek) return [...out].sort();
  const field = Array.isArray((p as any).usedPlaceholderWorkMax)
    ? ((p as any).usedPlaceholderWorkMax as unknown[]).filter((x): x is string => typeof x === 'string')
    : [];
  return field;
}

/** Пересчитать поле плана по факту (после инъекций/замен) — печать/XLSX берут поле. */
function recomputePlaceholderField<T extends object>(p: T): T {
  try {
    const keys = usedPlaceholderKeysForPlan((p as any)?.weeksData, (p as any)?.workMax || {});
    return { ...(p as any), usedPlaceholderWorkMax: keys.length ? keys : undefined } as T;
  } catch {
    return p;
  }
}

/**
 * Цель кнопки «расширить горизонт» — из движка (`strength-sport-season-planner`):
 * единая функция для UI и тестов, без второго определения. Реэкспорт сохранён,
 * чтобы существующие потребители/тест конструктора не зависели от пути движка.
 */
export { seasonExtendTarget };

/**
 * Правка medley в собранном плане: дистанция/cap уходят во все workSets,
 * подпись переноски синхронизируется с форматом билдера (`${sets}×${distanceM}м`).
 * Комментарий здесь не переписывается regex-догадками — его пересчитывает
 * `recomputeMedleyComment` по фактическим workSets всей медли-группы сессии.
 * `sets` не трогаем — инвариант sets === workSets.length; у камней/загрузок
 * (не carry) диапазон повторов не переписываем.
 */
export function applyMedleyPreviewLabel(
  ex: Pick<StrengthSportExercise, 'id' | 'sets' | 'reps' | 'workSets'> & { comment?: string },
  distanceM?: number,
  timeCapS?: number,
): void {
  for (const ws of ex.workSets) {
    if (distanceM != null) ws.distanceM = distanceM;
    if (timeCapS != null) ws.timeCapS = timeCapS;
  }
  const carry = isCarry(ex.id);
  const d = distanceM ?? ex.workSets[0]?.distanceM;
  if (carry && d != null) ex.reps = `${ex.sets}×${d}м`;
}

const MEDLEY_NOTE_SEG_RE = /^(?:Contest\s+)?Medley\s*:/i;
const MEDLEY_CONTEST_SEG_RE = /^Contest\s+Medley\s*:/i;
const MEDLEY_CARRY_IDS = [
  'yoke_walk',
  'farmers_walk_heavy',
  'frame_carry',
  'husafell_carry',
  'sandbag_carry',
  'zercher_carry',
];

/**
 * Пересчитать итоговый комментарий медли по фактическим workSets медли-группы
 * сессии (имена звеньев через ` → `, сумма дистанций, max cap серии) в формате
 * билдера: `Medley: {names} {dist}м (90с переход, cap {cap}с)`.
 * Префикс `Contest Medley:` сохраняется, если он был у группы до правки.
 * Комментарий ставится только на первом упражнении группы; старые Medley-сегменты
 * с остальных упражнений снимаются (прочие сегменты комментария сохраняются).
 */
export function recomputeMedleyComment(
  exercises: Array<Pick<StrengthSportExercise, 'id' | 'name' | 'comment' | 'workSets'>>,
  preferredIds?: readonly string[] | null,
): void {
  if (!Array.isArray(exercises) || !exercises.length) return;
  const byId = new Map(exercises.map((e) => [e.id, e]));
  let group: Array<Pick<StrengthSportExercise, 'id' | 'name' | 'comment' | 'workSets'>> = [];
  const pref: readonly string[] | null = Array.isArray(preferredIds) ? preferredIds : null;
  if (pref && pref.length >= 2) {
    for (const id of pref) {
      const ex = byId.get(id);
      if (ex && !group.includes(ex)) group.push(ex);
      if (group.length >= 4) break;
    }
  }
  if (group.length < 2) {
    group = exercises.filter((e) => isCarry(e.id)).slice(0, 2);
  }
  if (group.length < 2) return;
  const hadContestPrefix = exercises.some(
    (e) => typeof e.comment === 'string' && e.comment.split(' · ').some((p) => MEDLEY_CONTEST_SEG_RE.test(p.trim())),
  );
  for (const ex of exercises as Array<{ comment?: string }>) {
    if (typeof ex.comment !== 'string' || !ex.comment) continue;
    const kept = ex.comment
      .split(' · ')
      .filter((p) => !MEDLEY_NOTE_SEG_RE.test(p.trim()))
      .join(' · ');
    if (kept) ex.comment = kept;
    else delete ex.comment;
  }
  const names = group.map((e) => e.name || e.id).join(' → ');
  const totalDist = group.reduce((sum, e) => {
    const dm = Number((e.workSets?.[0] as any)?.distanceM);
    return sum + (Number.isFinite(dm) && dm > 0 ? Math.round(dm) : 20);
  }, 0);
  let cap = 0;
  for (const e of group) {
    for (const ws of e.workSets || []) {
      const n = Number((ws as any)?.timeCapS);
      if (Number.isFinite(n) && n > 0 && n > cap) cap = Math.round(n);
    }
  }
  if (!cap) cap = 60;
  const note = `${hadContestPrefix ? 'Contest Medley' : 'Medley'}: ${names} ${totalDist}м (90с переход, cap ${cap}с)`;
  const first = group[0] as { comment?: string };
  first.comment = first.comment ? `${first.comment} · ${note}` : note;
}

/** id медли-цепи из контест-пакета (implements medley-ивента), если заданы. */
function contestMedleyImplementIds(inputSnapshot: any): string[] | null {
  const events = Array.isArray(inputSnapshot?.contest?.events) ? inputSnapshot.contest.events : null;
  if (!events) return null;
  const ceMed = events.find(
    (e: any) => e?.format === 'medley_distance' && Array.isArray(e?.implements) && e.implements.length >= 2,
  );
  if (ceMed) {
    return (ceMed.implements as unknown[]).filter((x: unknown): x is string => typeof x === 'string');
  }
  const med = events
    .filter((e: any) => ['medley_distance', 'medley_time'].includes(e?.format) && Array.isArray(e?.implements))
    .flatMap((e: any) => e.implements as unknown[])
    .filter((x: unknown): x is string => typeof x === 'string');
  return med.length >= 2 ? med.slice(0, 4) : null;
}

/** Подпись частоты: у rolling-цикла «N×/нед» неверна — показываем «N / M дня». */
function patternFrequencyLabel(p: StrengthSportPattern): string {
  return isRollingPattern(p) ? `${p.sessionsPerRotation} / ${p.rotationDays} дня` : `${p.sessionsPerRotation}×/нед`;
}

/**
 * TP-B-03: снимок готовности/боли для build path из сохранённой отметки боли
 * (SS_PAIN_LOG_KEY) — пороги/правила берутся из safety-advisory.engine, не дублируются.
 * Нет лога/данных → `{ checked: false }` (честное «не проверялось», не блок).
 */
function buildReadinessSafetySS(): NonNullable<StrengthSportInput['readinessSafety']> {
  try {
    if (typeof localStorage === 'undefined') return { checked: false };
    const raw = localStorage.getItem(SS_PAIN_LOG_KEY);
    if (!raw) return { checked: false };
    const o = JSON.parse(raw);
    if (!o || typeof o !== 'object' || Array.isArray(o)) return { checked: false };
    const inputSrc: any = o.input && typeof o.input === 'object' && !Array.isArray(o.input) ? o.input : o;
    const f: any = o.flags && typeof o.flags === 'object' && !Array.isArray(o.flags) ? o.flags : {};
    const painInput: PainCheckInputSS = {
      location: inputSrc.location,
      during010: inputSrc.during010 ?? null,
      nextMorning010: inputSrc.nextMorning010 ?? null,
      nightPain: inputSrc.nightPain === true,
      sharp: inputSrc.sharp === true,
      weeksRising: inputSrc.weeksRising === true,
    };
    const flags: RedFlagsSS = {
      acutePain: f.acutePain === true,
      swelling: f.swelling === true,
      numbness: f.numbness === true,
      jointClickPain: f.jointClickPain === true,
    };
    const criteriaInput: ReturnCriteriaSSInput = {
      painDuringLoad: painInput.during010 ?? null,
      painNextMorning: painInput.nextMorning010 ?? null,
      morningStiffness:
        inputSrc.morningStiffness === 'better' ||
        inputSrc.morningStiffness === 'same' ||
        inputSrc.morningStiffness === 'worse'
          ? inputSrc.morningStiffness
          : null,
      plyoTolerated: inputSrc.plyoTolerated === true ? true : inputSrc.plyoTolerated === false ? false : null,
    };
    const pain = assessPainSS(painInput);
    const flagsRes = assessRedFlagsSS(flags);
    const criteria = evaluateReturnCriteriaSS(criteriaInput);
    if (!(pain.tested || flagsRes.active || criteria.filled > 0)) return { checked: false };
    const gate = scaleUpGateSS({ pain: painInput, flags, returnCriteria: criteriaInput });
    const morningRaw = painInput.nextMorning010;
    const morningUnmeasured =
      morningRaw == null ||
      (typeof morningRaw === 'number'
        ? !Number.isFinite(morningRaw)
        : String(morningRaw).trim() === '' || !Number.isFinite(Number(morningRaw)));
    const stop = gate.level === 'stop' || flagsRes.blocked || pain.level === 'red' || criteria.blocked;
    const caution =
      !stop && (pain.level === 'yellow' || (pain.level === 'green' && morningUnmeasured) || flagsRes.active);
    const reasons: string[] = [];
    if (stop) {
      if (flagsRes.blocked) reasons.push(flagsRes.items.join(', '));
      if (pain.level === 'red') reasons.push(pain.text);
      if (criteria.blocked) {
        const failed = criteria.criteria
          .filter((c) => c.state === 'not_met')
          .map((c) => c.label)
          .join(', ');
        if (failed) reasons.push(`критерии возврата: ${failed}`);
      }
    } else if (caution) {
      if (pain.level === 'yellow') reasons.push(pain.text);
      else if (pain.level === 'green' && morningUnmeasured) reasons.push('утро не замерено');
      if (flagsRes.active) reasons.push(`красный флаг: ${flagsRes.items.join(', ')}`);
    }
    return {
      checked: true,
      ...(stop ? { stop: true } : {}),
      ...(caution ? { caution: true } : {}),
      ...(flagsRes.active ? { redFlags: true } : {}),
      ...(reasons.length ? { note: reasons.join(' · ') } : {}),
    };
  } catch {
    return { checked: false };
  }
}

export const StrengthSportConstructor: React.FC = () => {
  // Волна 5 (fix ревью): хаб мог передать режим ключом `he_strength_sport_mode` (хук
  // удаляет его при первом рендере) и/или слабые точки через `he_planner_apply` —
  // черновик мастера не должен перетирать этот выбор. Читаем до вызова хука.
  const [hubModeAtMount] = React.useState<'weightlifting' | 'strongman' | null>(() => {
    try {
      const m = localStorage.getItem('he_strength_sport_mode');
      return m === 'weightlifting' || m === 'strongman' ? m : null;
    } catch {
      return null;
    }
  });
  const [hubWeakAtMount] = React.useState<boolean>(() => {
    try {
      const raw = localStorage.getItem('he_planner_apply');
      if (!raw) return false;
      const p = JSON.parse(raw);
      return !!(p && p.kind === 'weakpoints' && p.data);
    } catch {
      return false;
    }
  });
  const {
    step,
    setStep,
    workMode,
    setWorkMode,
    workModeChosen,
    mode,
    setMode,
    goal,
    setGoal,
    level,
    setLevel,
    weeks,
    setWeeks,
    days,
    setDays,
    focus,
    setFocus,
    methodology,
    setMethodology,
    dupMode,
    setDupMode,
    intensityTech,
    setIntensityTech,
    volumeWavePct,
    setVolumeWavePct,
    workMax,
    setWorkMax,
    userWorkMaxKeys,
    setUserWorkMaxKeys,
    excludedExercises,
    excludedExercisesText,
    setExcludedExercisesText,
    setExcludedExercisesList,
    favoriteExercises,
    favoriteExercisesText,
    setFavoriteExercisesText,
    setFavoriteExercisesList,
    allowExotic,
    setAllowExotic,
    avoidAxialLoad,
    setAvoidAxialLoad,
    tireFixedMass,
    setTireFixedMass,
    bodyweightCapability,
    setBodyweightCapability,
    sessionDurationCapMin,
    setSessionDurationCapMin,
    equipment,
    setEquipment,
    mobility,
    setMobility,
    injuries,
    setInjuries,
    injInput,
    setInjInput,
    outside,
    setOutside,
    outsideEnabled,
    setOutsideEnabled,
    sex,
    setSex,
    bodyweight,
    setBodyweight,
    age,
    setAge,
    startDate,
    setStartDate,
    sessionTime,
    setSessionTime,
    competitionDate,
    setCompetitionDate,
    patternId,
    setPatternId,
    cycleId,
    setCycleId,
    cycleMode,
    setCycleMode,
    cycleConsent,
    setCycleConsent,
    beginnerReadiness,
    setBeginnerReadiness,
    femaleScreen,
    setFemaleScreen,
    entryTotalKg,
    setEntryTotalKg,
    attemptsFromForecast,
    setAttemptsFromForecast,
    annualCycleSel,
    setAnnualCycleSel,
    acwr,
    setAcwr,
    hrv,
    setHrv,
    lvpLift,
    setLvpLift,
    lvpPoints,
    setLvpPoints,
    lvpResult,
    setLvpResult,
    taperWeeks,
    setTaperWeeks,
    contest,
    setContest,
    contestStrategy,
    setContestStrategy,
    weightClass,
    setWeightClass,
    rpeCap,
    setRpeCap,
    deadliftGrip,
    setDeadliftGrip,
    blockModel,
    setBlockModel,
    autoDeload,
    setAutoDeload,
    conditioningDay,
    setConditioningDay,
    medleyPreview,
    setMedleyPreview,
    medleyTouched,
    setMedleyTouched,
    weakPoints,
    setWeakPoints,
    diagnosticLevel,
    setDiagnosticLevel,
    swayCmBridge,
    setSwayCmBridge,
    verificationNoteBridge,
    orthoNote,
    taBridge,
    setTaBridge,
    plan,
    setPlan,
    annual,
    setAnnual,
    diaryLoad,
    setDiaryLoad,
    expandedWeek,
    setExpandedWeek,
    msg,
    setMsg,
    building,
    setBuilding,
    buildStage,
    setBuildStage,
    tick,
    outsideMetrics,
    contestSim,
    rankedCycles,
  } = useStrengthSportWizard();
  usePlannerStepScroll('ss', [step]);
  // Тост-таймер: один активный (как doMsg в PlanView), новый msg сбрасывает старый;
  // при unmount чистим, иначе колбэк после teardown дёргает setMsg размонтированного.
  const msgTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(
    () => () => {
      if (msgTimerRef.current) clearTimeout(msgTimerRef.current);
      msgTimerRef.current = null;
    },
    [],
  );
  const clearMsgLater = (ms: number) => {
    if (msgTimerRef.current) clearTimeout(msgTimerRef.current);
    msgTimerRef.current = setTimeout(() => {
      setMsg('');
    }, ms);
  };
  // Волна 13: коуч по плану перечитывает журнал/чек-ины после записи сета в раннере.
  const [coachRefreshTick, setCoachRefreshTick] = React.useState(0);
  const medleyPreviewRef = React.useRef(medleyPreview);
  medleyPreviewRef.current = medleyPreview;
  // ROUND-11: сохранённый план должен быть виден при повторном входе. Раньше
  // конструктор читал `he_strength_sport_plan_v1` только при новой сборке, а шаг
  // «План» на свежем маунте оставался пустым, хотя план лежал в хранилище.
  // Гидратируем план и вход, из которого он собран (без плана ничего не трогаем:
  // введённые пользователем значения не перетираются).
  // Волна 5: вынесено в колбэк — тем же путём параметры восстанавливаются при
  // загрузке плана из библиотеки (`StrengthPlansLibraryCard onLoad`).
  const applyPlanSnapshot = React.useCallback((input: any, fallback?: { weeks?: number; days?: number }) => {
    // Принимаем и план целиком (res.plan / блок сезона), и его inputSnapshot:
    // частичный/пустой snapshot не должен оставлять поля прошлого плана.
    const isPlan =
      !!input &&
      typeof input === 'object' &&
      !Array.isArray(input) &&
      ('weeksData' in input || 'inputSnapshot' in input);
    const planObj: any = isPlan ? input : null;
    const rawSnap = isPlan ? input.inputSnapshot : input;
    const s: any = rawSnap && typeof rawSnap === 'object' && !Array.isArray(rawSnap) ? rawSnap : {};

    const modeCandidate = s.mode ?? planObj?.mode;
    const nextMode: 'weightlifting' | 'strongman' | 'hybrid' =
      modeCandidate === 'weightlifting' || modeCandidate === 'strongman' || modeCandidate === 'hybrid'
        ? modeCandidate
        : 'weightlifting';
    setMode(nextMode);

    const goalCandidate = s.goal ?? planObj?.goal;
    setGoal(
      goalCandidate === 'strength' ||
        goalCandidate === 'hypertrophy' ||
        goalCandidate === 'peaking' ||
        goalCandidate === 'technique' ||
        goalCandidate === 'maintenance'
        ? goalCandidate
        : 'strength',
    );
    const levelCandidate = s.level ?? planObj?.level;
    setLevel(
      levelCandidate === 'beginner' ||
        levelCandidate === 'intermediate' ||
        levelCandidate === 'advanced' ||
        levelCandidate === 'enhanced'
        ? levelCandidate
        : 'intermediate',
    );

    const savedPatternId =
      typeof (s.patternId ?? planObj?.patternId) === 'string' ? String(s.patternId ?? planObj?.patternId) : '';
    setPatternId(savedPatternId);
    const savedPattern = getStrengthSportPattern(savedPatternId);
    // Длина сохранённого плана важнее снимка мастера: после duplicateWeekInPlan
    // план может быть длиннее устаревшего inputSnapshot.weeks — иначе reload/библиотека
    // откатывали слайдер и следующая сборка теряла дубль недели.
    const planWeeksRaw = planObj?.weeks;
    const planWeeksNum = planObj ? Number(planWeeksRaw) : NaN;
    const planWeeks =
      planObj &&
      planWeeksRaw !== undefined &&
      planWeeksRaw !== null &&
      Number.isFinite(planWeeksNum) &&
      planWeeksNum >= 2
        ? planWeeksNum
        : null;
    const savedWeeksRaw = planWeeks !== null ? planWeeks : Number(s.weeks ?? planObj?.weeks ?? fallback?.weeks);
    setWeeks(
      Number.isFinite(savedWeeksRaw) && savedWeeksRaw > 0 ? Math.max(2, Math.min(16, Math.round(savedWeeksRaw))) : 8,
    );
    const fallbackDays =
      Number(fallback?.days) ||
      (Array.isArray(planObj?.weeksData)
        ? planObj.weeksData.reduce(
            (mx: number, w: any) => Math.max(mx, Array.isArray(w?.sessions) ? w.sessions.length : 0),
            0,
          )
        : undefined);
    // Старые rolling-планы хранили в daysPerWeek фактический максимум 6;
    // слайдер должен восстановить длину цикла (3), иначе rolling теряется.
    const savedDays =
      savedPattern && savedPattern.rotationDays < 7
        ? savedPattern.sessionsPerRotation
        : Number(s.daysPerWeek ?? fallbackDays);
    setDays(Number.isFinite(savedDays) && savedDays >= 2 && savedDays <= 6 ? Math.round(savedDays) : 3);

    // workMax заменяем целиком (не мержим с прошлым планом): отсутствующие ключи сбрасываются.
    const wmRaw = s.workMax !== undefined && s.workMax !== null ? s.workMax : planObj?.workMax;
    const wmPatch = safeWorkMaxPatch(wmRaw);
    setWorkMax(wmPatch as any);
    // Происхождение ПМ: явный userWorkMaxKeys из снапшота (пересечение с ключами wm);
    // для старых/импортированных планов без поля — только ключи, отличающиеся от
    // seed-демо (иначе после reload демо-значения становились «пользовательскими»).
    setUserWorkMaxKeys(userWorkMaxKeysOf(wmPatch, s.userWorkMaxKeys));
    setEquipment(normalizeRestoredEquipment(s.equipment));
    setInjuries(Array.isArray(s.injuries) ? s.injuries.slice(0, 50) : []);
    setMobility(safeStringList(s.mobilityRestrictions) || []);

    setSex(s.sex === 'female' ? 'female' : 'male');
    const bw = Number(s.bodyweight);
    setBodyweight(Number.isFinite(bw) && bw >= 20 && bw <= 300 ? bw : 80);
    const ageNum = Number(s.age);
    setAge(Number.isFinite(ageNum) && ageNum >= 10 && ageNum <= 100 ? Math.round(ageNum) : 30);

    setCompetitionDate(safeIsoDate(s.competitionDate) || '');
    setMeet2Date(safeIsoDate(s.meet2Date) || '');
    setMeet3Date(safeIsoDate(s.meet3Date) || '');
    setWeightCutKg(s.weightCutKg != null && Number.isFinite(Number(s.weightCutKg)) ? String(s.weightCutKg) : '');
    setFemalePhaseMode(
      s.femalePhaseMode === 'calendar' || s.femalePhaseMode === 'symptoms' ? s.femalePhaseMode : 'off',
    );
    setFemaleCycleStart(safeIsoDate(s.femaleCycleStartDate) || safeIsoDate(s.femaleCycleStart) || '');
    const cycLen = Math.trunc(Number(s.femaleCycleLengthDays));
    setFemaleCycleLen(cycLen >= 21 && cycLen <= 35 ? cycLen : 28);
    setFemaleLutealPct(
      Number.isFinite(Number(s.femaleLutealVolumePct)) ? Math.max(0, Math.min(20, Number(s.femaleLutealVolumePct))) : 0,
    );
    setFemaleSymptomPct(
      Number.isFinite(Number(s.femaleSymptomVolumePct))
        ? Math.max(0, Math.min(20, Number(s.femaleSymptomVolumePct)))
        : 0,
    );
    setMastersVolPct(
      Number.isFinite(Number(s.mastersVolumePct)) ? Math.max(0, Math.min(20, Number(s.mastersVolumePct))) : 0,
    );
    setWlCategoryKg(Number.isFinite(Number(s.wlCategoryKg)) && Number(s.wlCategoryKg) > 0 ? Number(s.wlCategoryKg) : 0);

    setFocus(
      s.focus === 'snatch' ||
        s.focus === 'clean' ||
        s.focus === 'squat' ||
        s.focus === 'overhead' ||
        s.focus === 'carry' ||
        s.focus === 'stone'
        ? s.focus
        : null,
    );
    setMethodology(
      s.methodology === 'pre_exhaust' || s.methodology === 'post_exhaust' ? s.methodology : 'compound_first',
    );
    setDupMode(s.dupMode === 'heavy_light' || s.dupMode === 'wave' ? s.dupMode : 'off');
    setIntensityTech(s.intensityTech === 'cluster' ? 'cluster' : 'none');
    // Волна объёма — параметр плана: без восстановления селектор показывал «Выкл»
    // при плане, собранном с волной. Значение приводим к шагу селектора (0/5/…/20).
    const clampWave = (v: unknown) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(0, Math.min(20, Math.round(n))) : 0;
    };
    setVolumeWavePct(Math.round(clampWave(s.volumeWavePct) / 5) * 5);
    setVolumeWaveScope(
      s.volumeWaveScope === 'classics' || s.volumeWaveScope === 'accessories' ? s.volumeWaveScope : 'all',
    );
    setWaveMode(s.waveMode === 'byLift' ? 'byLift' : 'all');
    const savedWaveByLift =
      s.volumeWaveByLift && typeof s.volumeWaveByLift === 'object' && !Array.isArray(s.volumeWaveByLift)
        ? s.volumeWaveByLift
        : {};
    setWaveByLift({
      snatch: clampWave(savedWaveByLift.snatch),
      cleanJerk: clampWave(savedWaveByLift.cleanJerk),
      squat: clampWave(savedWaveByLift.squat),
      pull: clampWave(savedWaveByLift.pull),
    });

    const planStart = (() => {
      const fromSnap = safeIsoDate(s.startDate);
      if (fromSnap) return fromSnap;
      // Старые/импортированные планы без inputSnapshot.startDate — дата первой сессии.
      const ws = Array.isArray(planObj?.weeksData) ? planObj.weeksData : [];
      for (const w of ws) {
        const sessions = Array.isArray(w?.sessions) ? w.sessions : [];
        for (const sess of sessions) {
          if (typeof sess?.date === 'string' && isIsoDate(sess.date)) return sess.date;
        }
      }
      return null;
    })();
    // Не нормализуем к понедельнику: сдвиг дат ±день из PlanView/импорт должен сохраняться.
    setStartDate(planStart || mondayOfIso(localIsoDate()) || localIsoDate());
    setSessionTime(s.sessionTime === 'evening' ? 'evening' : 'morning');
    setCycleId(typeof s.cycleId === 'string' ? s.cycleId : '');
    setCycleMode(s.cycleMode === 'adapt' ? 'adapt' : 'faithful');
    setCycleConsent(typeof s.cycleConsent === 'boolean' ? s.cycleConsent : false);
    const tw = Number(s.taperWeeks);
    setTaperWeeks(s.taperWeeks != null && s.taperWeeks !== '' && Number.isFinite(tw) ? normalizeTaperWeeks(tw, 1) : 1);
    setWeightClass(typeof s.weightClass === 'string' ? s.weightClass : '');
    const rpeRaw = s.rpeCap;
    const rpeNum = rpeRaw === null || rpeRaw === undefined || rpeRaw === '' ? NaN : Number(rpeRaw);
    setRpeCap(RPE_CAP_OPTIONS.includes(rpeNum) ? rpeNum : 9.5);
    setDeadliftGrip(
      s.deadliftGrip === 'overhand' || s.deadliftGrip === 'straps' || s.deadliftGrip === 'mixed'
        ? s.deadliftGrip
        : 'overhand',
    );
    setBlockModel(s.blockModel === 'toro4' || s.blockModel === 'wave' ? s.blockModel : 'strong5');
    setAutoDeload(typeof s.autoDeload === 'boolean' ? s.autoDeload : true);
    setConditioningDay(typeof s.conditioningDay === 'boolean' ? s.conditioningDay : true);
    setExcludedExercisesList(safeStringList(s.excludedExercises) || []);
    setFavoriteExercisesList(safeStringList(s.favoriteExercises) || []);
    setAllowExotic(s.allowExotic === true);
    setAvoidAxialLoad(s.avoidAxialLoad === true);
    setTireFixedMass(s.tireFixedMass === true);
    setBodyweightCapability(safeBodyweightCapability(s.bodyweightCapability) || {});
    {
      const capSnap = Number(s.sessionDurationCapMin);
      setSessionDurationCapMin(Number.isFinite(capSnap) && capSnap > 0 ? Math.round(capSnap) : null);
    }
    setWeakPoints(Array.isArray(s.weakPoints) ? s.weakPoints.filter((x: any) => typeof x === 'string') : []);
    setEntryTotalKg(Number(s.entryTotalKg) > 0 ? String(s.entryTotalKg) : '');
    setAttemptsFromForecast(typeof s.attemptsFromForecast === 'boolean' ? s.attemptsFromForecast : null);
    setBeginnerReadiness(
      s.beginnerReadiness && typeof s.beginnerReadiness === 'object' && !Array.isArray(s.beginnerReadiness)
        ? s.beginnerReadiness
        : {},
    );
    setFemaleScreen(
      s.femaleScreen && typeof s.femaleScreen === 'object' && !Array.isArray(s.femaleScreen) ? s.femaleScreen : {},
    );
    setContest(s.contest && typeof s.contest === 'object' && !Array.isArray(s.contest) ? s.contest : null);
    setContestStrategy(
      s.contestStrategy === 'conservative' || s.contestStrategy === 'balanced' || s.contestStrategy === 'aggressive'
        ? s.contestStrategy
        : 'balanced',
    );
    if (s.outsideLoad && typeof s.outsideLoad === 'object' && !Array.isArray(s.outsideLoad)) {
      setOutside(s.outsideLoad);
      setOutsideEnabled(true);
    } else {
      setOutside(defaultOutsideLoadFor(nextMode as any));
      setOutsideEnabled(false);
    }
    // Medley-превью из снапшота плана: повторная сборка/правки видят сохранённые значения.
    // База строк — фактические event_day упражнения плана (актуальные workSets, включая
    // контест-дистанции/кап), а не дефолты хука.
    let planMedleyRows: { id: string; label: string; distanceM: number; timeCapS: number }[] = [];
    try {
      const weeks = Array.isArray(planObj?.weeksData) ? planObj.weeksData : [];
      const eventDay = weeks[0]?.sessions?.find((sess: any) => sess?.sessionTag === 'event_day');
      if (eventDay && Array.isArray(eventDay.exercises)) {
        const stoneIds = ['atlas_stone_load', 'sandbag_load', 'stone_lift', 'sandbag_shoulder', 'keg_toss'];
        const carries = (eventDay.exercises as any[]).filter((e) => e && MEDLEY_CARRY_IDS.includes(e.id)).slice(0, 2);
        const stones = (eventDay.exercises as any[]).filter((e) => e && stoneIds.includes(e.id)).slice(0, 1);
        planMedleyRows = [...carries, ...stones].map((e: any) => {
          const ws0 = e.workSets?.[0] || {};
          const dm = Number(ws0.distanceM ?? (String(e.id).includes('yoke') ? 20 : 40));
          const tc = Number(ws0.timeCapS ?? 60);
          return {
            id: String(e.id),
            label: e.name || String(e.id),
            distanceM: Number.isFinite(dm) && dm >= 0 ? dm : 0,
            timeCapS: Number.isFinite(tc) && tc > 0 ? tc : 60,
          };
        });
      }
    } catch {
      planMedleyRows = [];
    }
    const prevMedleyRows = medleyPreviewRef.current || [];
    const labelById = new Map(prevMedleyRows.map((e) => [e.id, e.label]));
    const baseMedleyRows = (planMedleyRows.length ? planMedleyRows : prevMedleyRows).map((e) => ({ ...e }));
    const snapMedleyEvents = Array.isArray(s.medleyEvents) ? s.medleyEvents : null;
    const snapOverrides: { id: string; distanceM?: number; timeCapS?: number }[] = [];
    const snapTouched: Record<string, { distanceM?: boolean; timeCapS?: boolean }> = {};
    if (snapMedleyEvents && snapMedleyEvents.length) {
      const seen = new Set<string>();
      for (const rawEv of snapMedleyEvents) {
        const ev = rawEv && typeof rawEv === 'object' ? (rawEv as any) : null;
        const evId = typeof ev?.id === 'string' ? ev.id : '';
        if (!evId || seen.has(evId)) continue;
        seen.add(evId);
        const rawDist = ev.distanceM;
        const rawCap = ev.timeCapS;
        const dm = Number(rawDist);
        const tc = Number(rawCap);
        const hasDist = rawDist !== undefined && rawDist !== null && Number.isFinite(dm) && dm >= 0;
        const hasCap = rawCap !== undefined && rawCap !== null && Number.isFinite(tc) && tc > 0;
        if (!hasDist && !hasCap) continue;
        snapOverrides.push({
          id: evId,
          ...(hasDist ? { distanceM: dm } : {}),
          ...(hasCap ? { timeCapS: tc } : {}),
        });
        snapTouched[evId] = {
          ...(hasDist ? { distanceM: true } : {}),
          ...(hasCap ? { timeCapS: true } : {}),
        };
        if (snapOverrides.length >= 12) break;
      }
    }
    if (snapOverrides.length) {
      const byId = new Map(baseMedleyRows.map((e) => [e.id, e]));
      const order = baseMedleyRows.map((e) => e.id);
      for (const ov of snapOverrides) {
        const cur = byId.get(ov.id);
        if (cur) {
          if (ov.distanceM != null) cur.distanceM = ov.distanceM;
          if (ov.timeCapS != null) cur.timeCapS = ov.timeCapS;
        } else {
          byId.set(ov.id, {
            id: ov.id,
            label: labelById.get(ov.id) || ov.id,
            distanceM: ov.distanceM ?? 0,
            timeCapS: ov.timeCapS ?? 60,
          });
          order.push(ov.id);
        }
      }
      setMedleyPreview(order.map((id) => byId.get(id)!).slice(0, 12));
      setMedleyTouched(snapTouched);
    } else if (
      s.medleyPreview &&
      typeof s.medleyPreview === 'object' &&
      !Array.isArray(s.medleyPreview) &&
      (Number(s.medleyPreview.distanceM) > 0 || Number(s.medleyPreview.timeCapS) > 0)
    ) {
      // Legacy-снапшот: только medleyPreview без medleyEvents — как раньше, это правка
      // первых двух carry, поэтому помечаем touched у первого carry (distance/cap).
      const legacyDm = Number(s.medleyPreview.distanceM);
      const legacyTc = Number(s.medleyPreview.timeCapS);
      const hasDist = Number.isFinite(legacyDm) && legacyDm > 0;
      const hasCap = Number.isFinite(legacyTc) && legacyTc > 0;
      const rows = baseMedleyRows.map((e) => ({ ...e }));
      if (rows.length) {
        rows[0] = {
          ...rows[0],
          ...(hasDist ? { distanceM: legacyDm } : {}),
          ...(hasCap ? { timeCapS: legacyTc } : {}),
        };
        setMedleyPreview(rows);
        setMedleyTouched({
          [rows[0].id]: {
            ...(hasDist ? { distanceM: true } : {}),
            ...(hasCap ? { timeCapS: true } : {}),
          },
        });
      } else {
        setMedleyTouched({});
      }
    } else {
      if (planMedleyRows.length) setMedleyPreview(planMedleyRows);
      setMedleyTouched({});
    }
  }, []);
  // Волна 17: legacy-алиасы оборудования из старого персиста хука (`he_ss_wizard_state_v1`)
  // → канонические чипы. Объявлено до эффекта загрузки плана: если сохранённый план есть,
  // ниже он применит свой нормализованный снапшот и перекроет boot-значение.
  React.useEffect(() => {
    setEquipment((prev) => {
      const normalized = normalizeRestoredEquipment(prev);
      return normalized.length === prev.length && normalized.every((v, i) => v === prev[i]) ? prev : normalized;
    });
  }, []);
  React.useEffect(() => {
    let saved: StrengthSportPlan | null = null;
    try {
      saved = loadStrengthSportPlan();
    } catch {
      saved = null;
    }
    if (!saved) return;
    setPlan(saved);
    applyPlanSnapshot(saved, {
      weeks: Number(saved.weeks),
      days: Number(saved.weeksData?.[0]?.sessions?.length),
    });
  }, [applyPlanSnapshot]);
  // W3A-int: стартовый выбор пути («Что делаем?» → каталог / мастер / мои планы).
  const [entryPath, setEntryPath] = React.useState<'home' | 'builder' | 'catalog' | 'saved'>('home');
  const savedReturnRef = React.useRef<'home' | 'builder' | 'catalog'>('home');
  // W7B (TP-B-10): возврат из каталога туда, откуда открыли (home / мастер «Сплит»).
  const catalogReturnRef = React.useRef<'home' | 'builder'>('home');
  // W7B (TP-B-01-UI/09): ошибки валидации схемы (последняя попытка сборки) и скрытие PM-подсказки.
  const [paramsValidation, setParamsValidation] = React.useState<{
    errors: Array<{ key: string; message: string }>;
    warnings: string[];
  } | null>(null);
  const [pmHintDismissed, setPmHintDismissed] = React.useState(false);
  const [ssLogRevision, setSsLogRevision] = React.useState(0);
  const [catalogBasis, setCatalogBasis] = React.useState<{ cycleId: string; title: string } | null>(null);
  // W6B: ПЭД-контекст — самооценка фазы и антидопинговый статус; persist в черновике, без доз.
  const [pedPhase, setPedPhase] = React.useState<StrengthSportPedPhase>('unknown');
  const [pedContested, setPedContested] = React.useState(false);
  const [pedSubstances] = React.useState<string[]>(() => readProfilePedSubstances());
  // Черновик мастера (Волна 5, паритет с BB-Auto): шаг и параметры переживают reload.
  // Если сохранённый план есть — приоритет у его снапшота (выше), из черновика берём
  // только шаг; если плана нет — применяем валидированные поля черновика.
  // `step` без плана для plan/quality/export откатывается на split (resolveSsOpenStep).
  React.useEffect(() => {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(SS_WIZARD_DRAFT_KEY);
    } catch {
      raw = null;
    }
    const draft = parseSsWizardDraft(raw);
    let hasPlan = false;
    try {
      hasPlan = !!loadStrengthSportPlan();
    } catch {
      hasPlan = false;
    }
    let hasAnnual = false;
    try {
      hasAnnual = !!localStorage.getItem('he_strength_annual_v1');
    } catch {
      hasAnnual = false;
    }
    if (!draft) return;
    const d = draft.data || {};
    // W4A: режим мастера из черновика — валидируем до раннего `if (hasPlan) return`,
    // чтобы сохранённый план не отменял выбранный режим UI. Legacy-черновик без поля
    // режим не задаёт (остаётся выбор из состояния/дефолт normal).
    const draftWmRaw = d.workMode;
    const draftWmFlag = d.workModeChosen;
    const draftWmValid = isValidSsWorkMode(draftWmRaw);
    const draftWmChosen = draftWmFlag === true || (draftWmFlag !== false && draftWmValid);
    const effectiveWorkMode: StrengthSportWorkMode = draftWmChosen ? normalizeSsWorkMode(draftWmRaw) : workMode;
    if (draftWmChosen && (effectiveWorkMode !== workMode || !workModeChosen)) {
      setWorkMode(effectiveWorkMode);
    }
    if (draft.step) setStep(resolveSsOpenStep(draft.step, hasPlan || hasAnnual, effectiveWorkMode));
    // W6B: фаза/антидопинг ПЭД-контекста — самостоятельная самооценка, не часть входа плана.
    const pedPhaseD = draftOneOf(d.pedPhase, ['none', 'on_cycle', 'pct', 'trt', 'unknown'] as const);
    if (pedPhaseD) setPedPhase(pedPhaseD);
    if (typeof d.pedContested === 'boolean') setPedContested(d.pedContested);
    if (hasPlan) return;
    const modeD = draftOneOf(d.mode, ['weightlifting', 'strongman', 'hybrid'] as const);
    // Хаб (he_strength_sport_mode / planner-apply weakpoints) приоритетнее черновика.
    if (modeD && !hubModeAtMount && !hubWeakAtMount) setMode(modeD);
    const goalD = draftOneOf(d.goal, ['strength', 'hypertrophy', 'peaking', 'technique', 'maintenance'] as const);
    if (goalD) setGoal(goalD);
    const levelD = draftOneOf(d.level, ['beginner', 'intermediate', 'advanced', 'enhanced'] as const);
    if (levelD) setLevel(levelD);
    const weeksD = draftNumberInRange(d.weeks, 2, 16, true);
    if (weeksD != null) setWeeks(weeksD);
    const daysD = draftNumberInRange(d.days, 2, 6, true);
    if (daysD != null) setDays(daysD);
    if (d.focus === null) setFocus(null);
    else {
      const focusD = draftOneOf(d.focus, ['snatch', 'clean', 'squat', 'overhead', 'carry', 'stone'] as const);
      if (focusD) setFocus(focusD);
    }
    const methD = draftOneOf(d.methodology, ['compound_first', 'pre_exhaust', 'post_exhaust'] as const);
    if (methD) setMethodology(methD);
    const dupD = draftOneOf(d.dupMode, ['off', 'heavy_light', 'wave'] as const);
    if (dupD) setDupMode(dupD);
    const techD = draftOneOf(d.intensityTech, ['none', 'cluster'] as const);
    if (techD) setIntensityTech(techD);
    if (typeof d.outsideEnabled === 'boolean') setOutsideEnabled(d.outsideEnabled);
    const compD = draftIsoDate(d.competitionDate);
    if (compD) setCompetitionDate(compD);
    const wpD = safeStringList(d.weakPoints);
    if (wpD && !hubWeakAtMount) setWeakPoints(wpD);
    const wlCatD = draftNumberInRange(d.wlCategoryKg, 0, 1000);
    if (wlCatD != null) setWlCategoryKg(wlCatD);
    const wcD = draftStringOrNumber(d.weightCutKg);
    if (wcD != null) setWeightCutKg(wcD);
    const m2D = draftIsoDate(d.meet2Date);
    if (m2D) setMeet2Date(m2D);
    const m3D = draftIsoDate(d.meet3Date);
    if (m3D) setMeet3Date(m3D);
    const fpmD = draftOneOf(d.femalePhaseMode, ['off', 'calendar', 'symptoms'] as const);
    if (fpmD) setFemalePhaseMode(fpmD);
    const fcsD = draftIsoDate(d.femaleCycleStart);
    if (fcsD) setFemaleCycleStart(fcsD);
    const fclD = draftNumberInRange(d.femaleCycleLen, 21, 35, true);
    if (fclD != null) setFemaleCycleLen(fclD);
    const flpD = draftNumberInRange(d.femaleLutealPct, 0, 20);
    if (flpD != null) setFemaleLutealPct(flpD);
    const fspD = draftNumberInRange(d.femaleSymptomPct, 0, 20);
    if (fspD != null) setFemaleSymptomPct(fspD);
    const mvpD = draftNumberInRange(d.mastersVolPct, 0, 20);
    if (mvpD != null) setMastersVolPct(mvpD);
    const vwsD = draftOneOf(d.volumeWaveScope, ['all', 'classics', 'accessories'] as const);
    if (vwsD) setVolumeWaveScope(vwsD);
    const wmD = draftOneOf(d.waveMode, ['all', 'byLift'] as const);
    if (wmD) setWaveMode(wmD);
    if (typeof d.patternId === 'string') setPatternId(d.patternId.slice(0, 80));
    if (d.taperWeeks !== undefined && d.taperWeeks !== null && d.taperWeeks !== '') {
      const twNum = typeof d.taperWeeks === 'number' ? d.taperWeeks : Number(d.taperWeeks);
      if (Number.isFinite(twNum)) setTaperWeeks(normalizeTaperWeeks(twNum, 1));
    }
    if (typeof d.weightClass === 'string') setWeightClass(d.weightClass.slice(0, 32));
    const rpeD = draftNumberInRange(d.rpeCap, 1, 10);
    if (rpeD != null && RPE_CAP_OPTIONS.includes(rpeD)) setRpeCap(rpeD);
    const gripD = draftOneOf(d.deadliftGrip, ['overhand', 'straps', 'mixed'] as const);
    if (gripD) setDeadliftGrip(gripD);
    const bmD = draftOneOf(d.blockModel, ['strong5', 'toro4', 'wave'] as const);
    if (bmD) setBlockModel(bmD);
    if (typeof d.autoDeload === 'boolean') setAutoDeload(d.autoDeload);
    if (typeof d.conditioningDay === 'boolean') setConditioningDay(d.conditioningDay);
    const exD = safeStringList(d.excludedExercises);
    if (exD) setExcludedExercisesList(exD);
    const favD = safeStringList(d.favoriteExercises);
    if (favD) setFavoriteExercisesList(favD);
    if (typeof d.allowExotic === 'boolean') setAllowExotic(d.allowExotic);
    if (typeof d.avoidAxialLoad === 'boolean') setAvoidAxialLoad(d.avoidAxialLoad);
    if (typeof d.tireFixedMass === 'boolean') setTireFixedMass(d.tireFixedMass);
    const bwcD = safeBodyweightCapability(d.bodyweightCapability);
    if (bwcD) setBodyweightCapability(bwcD);
    if (d.sessionDurationCapMin !== undefined && d.sessionDurationCapMin !== null && d.sessionDurationCapMin !== '') {
      const capD = draftNumberInRange(d.sessionDurationCapMin, 1, 1000);
      if (capD != null) setSessionDurationCapMin(Math.round(capD));
    }
    const etD = draftStringOrNumber(d.entryTotalKg);
    if (etD != null) setEntryTotalKg(etD);
    if (typeof d.attemptsFromForecast === 'boolean') setAttemptsFromForecast(d.attemptsFromForecast);
  }, []);
  // W4A: переключение режима не сбрасывает введённое/план, но если текущий шаг скрыт
  // в новом режиме (напр. «Качество» → «Быстрый») — переводим на ближайший видимый.
  React.useEffect(() => {
    if (!visibleStepsForWorkMode(workMode).includes(step)) {
      setStep(resolveSsOpenStep(step, !!(plan || annual), workMode));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workMode, step, plan, annual]);
  // Цикл задаёт собственные недели/дни. Держим state в согласии с шаблоном и
  // блокируем слайдеры (ниже) — иначе UI молча показывал 8×3, а план строился 12×5.
  const cycleTpl = React.useMemo(() => {
    if (!cycleId) return null;
    const tpl = getSSCycleById(cycleId);
    // Цикл другого режима не считаем выбранным (хук также сбрасывает cycleId эффектом).
    return tpl && tpl.meta.mode === mode ? tpl : null;
  }, [cycleId, mode]);
  React.useEffect(() => {
    if (!cycleTpl) return;
    if (weeks !== cycleTpl.meta.weeks) setWeeks(cycleTpl.meta.weeks);
    if (days !== cycleTpl.meta.sessionsPerWeek) setDays(cycleTpl.meta.sessionsPerWeek);
  }, [cycleId]);
  /** saveAnnualSS сейчас void (WS3 переводит на boolean): false = запись не удалась. */
  const annualSavedNow = (ann: any): boolean => {
    try {
      return (saveAnnualSS(ann) as unknown as boolean | void) !== false;
    } catch {
      return false;
    }
  };
  // Откат спец-блока: снапшот тот же, что в хабе (TA_PLAN_KEY) — кнопки в обоих местах взаимозаменяемы.
  const [hasSpecPrev, setHasSpecPrev] = React.useState<boolean>(() => {
    try {
      return hasTAPlanPrev();
    } catch {
      return false;
    }
  });

  // Правки сета/упражнения/порядка: сохранение вынесено ИЗ updater-функции setPlan.
  // Updater обязан быть чистым (React в StrictMode зовёт его дважды) — запись в
  // localStorage и событие внутри него давали двойное сохранение и двойное
  // событие, а отказ хранилища (квота) проглатывался молча. Теперь флаг → эффект.
  const planEditDirty = React.useRef(false);
  React.useEffect(() => {
    if (!plan || !planEditDirty.current) return;
    planEditDirty.current = false;
    const ok = saveStrengthSportPlan(plan);
    if (!ok) {
      setMsg('⚠ Правка не сохранена — в хранилище нет места (пропадёт при перезагрузке)');
      clearMsgLater(3000);
    }
  }, [plan]);
  // SM-C5: откат волны СМ-коррекции (свой снапшот SM_INJECT_PREV_KEY).
  const [hasSMSpecPrev, setHasSMSpecPrev] = React.useState<boolean>(() => {
    try {
      return hasSMPlanPrev();
    } catch {
      return false;
    }
  });
  // Planner PRO P4: чек-ин недели (дефолт 3 = норма, персист he_ss_checkin_v1 кап 12)
  const [checkin, setCheckin] = React.useState<SsCheckin>(() => {
    try {
      const l = loadCheckins();
      if (l.length) {
        const { eventFatigue, grip, back, sleep, appetite } = l[l.length - 1];
        return { eventFatigue, grip, back, sleep, appetite };
      }
    } catch {}
    return { eventFatigue: 3, grip: 3, back: 3, sleep: 3, appetite: 3 };
  });
  // Весь стейт/эффекты/мемоизация — в useStrengthSportWizard; здесь только хендлеры и рендер шагов.
  // PRO-планировщик сезона: пресет + рассчитанный сезон (блоки/фазы/циклы).
  // Персист: последний сезон и пресет переживают перемонтирование.
  const initialSeason = React.useMemo(() => {
    try {
      return loadSeasonPlan();
    } catch {
      return null;
    }
  }, []);
  const [seasonPresetId, setSeasonPresetId] = React.useState<string>(initialSeason?.presetId || '');
  const [seasonPlan, setSeasonPlan] = React.useState<SSSeasonPlan | null>(initialSeason);
  // Горизонт сезона (4–52) отдельно от слайдера мезоцикла (2–16): кнопка
  // «расширить горизонт» не должна писать 26 в поле, которое обрежет builder.
  const [seasonHorizon, setSeasonHorizon] = React.useState<number | null>(initialSeason?.requestedWeeks ?? null);
  // По-блочные цели (нед на фазу пресета); null = пропорционально горизонту.
  const [seasonBlockWeeks, setSeasonBlockWeeks] = React.useState<number[] | null>(null);
  // Фазовый режим и masters-объём — параметры пользователя (выкл/0 по умолчанию).
  const [femalePhaseMode, setFemalePhaseMode] = React.useState<'off' | 'calendar' | 'symptoms'>('off');
  const [femaleCycleStart, setFemaleCycleStart] = React.useState('');
  const [femaleCycleLen, setFemaleCycleLen] = React.useState(28);
  const [femaleLutealPct, setFemaleLutealPct] = React.useState(0);
  const [mastersVolPct, setMastersVolPct] = React.useState(0);
  const [volumeWaveScope, setVolumeWaveScope] = React.useState<'all' | 'classics' | 'accessories'>('all');
  const [waveMode, setWaveMode] = React.useState<'all' | 'byLift'>('all');
  const [waveByLift, setWaveByLift] = React.useState<Record<'snatch' | 'cleanJerk' | 'squat' | 'pull', number>>({
    snatch: 0,
    cleanJerk: 0,
    squat: 0,
    pull: 0,
  });
  const [femaleSymptomPct, setFemaleSymptomPct] = React.useState(0);
  // Заявленная категория IWF (предел в кг; 999 = «+»): приоритетнее массы тела
  // для групповой таблицы попыток (атлет 97 кг в категории 95 — это MW).
  const [wlCategoryKg, setWlCategoryKg] = React.useState(0);
  // P0-4: весогонка (целевая потеря, кг) — уходит в input.weightCutKg и snapshot плана.
  const [weightCutKg, setWeightCutKg] = React.useState('');
  // P1-3: мультистарт 2–3 стартов (даты 2-го и 3-го стартов; первый — competitionDate).
  const [meet2Date, setMeet2Date] = React.useState('');
  const [meet3Date, setMeet3Date] = React.useState('');
  // P1-9: скрытый input импорта плана JSON/CSV.
  const importPlanInputRef = React.useRef<HTMLInputElement | null>(null);
  // P0-3: подтверждение демо-весов (план на placeholder-ПМ) — привязано к id плана.
  // Волна 15: общий ключ he_ss_demo_ack_v1 с PlanView — подтверждение в одном месте
  // разблокирует экспорт в другом; при монтировании/смене плана синхронизируем из ключа.
  const [demoAckId, setDemoAckId] = React.useState<string | null>(() => readDemoAckKey());
  // Волна 5 (BB-паритет): inline-подтверждение «Начать заново» (без window.confirm).
  const [resetAsk, setResetAsk] = React.useState(false);
  // W4A: мини-скрин «Быстрого» — 3 явных подтверждения (оборудование / травмы / даты).
  // Без них кнопка «Собрать план» в «Быстром» disabled с видимой причиной; сбрасываются
  // при изменении соответствующего поля (эффект ниже сравнивает подписи значений).
  const [quickAcks, setQuickAcks] = React.useState<{ equip: boolean; injuries: boolean; dates: boolean }>({
    equip: false,
    injuries: false,
    dates: false,
  });
  const quickAcksAll = quickAcks.equip && quickAcks.injuries && quickAcks.dates;
  const quickBuildBlocked = workMode === 'quick' && !quickAcksAll;
  // W4A: заготовки quick-base/quick-pro применяются только после inline-подтверждения.
  const [quickPresetAsk, setQuickPresetAsk] = React.useState<SSQuickStartId | null>(null);
  // W4A: баннер «скрыто, но действует» при понижении режима (pro→normal/quick, normal→quick).
  const [hiddenNotice, setHiddenNotice] = React.useState<{ mode: StrengthSportWorkMode; fields: string[] } | null>(
    null,
  );
  // W4A: снимок сохранённой отметки боли/флагов для PainCard (forceOpen) и баннера «Быстрого».
  const painSafety = React.useMemo(() => buildReadinessSafetySS(), [step, plan]);
  const painNeedsAttention = !!(painSafety.stop || painSafety.caution);
  const quickAckSig = JSON.stringify({
    e: equipment,
    i: injuries,
    m: mobility,
    s: startDate,
    c: competitionDate,
  });
  const quickAckSigRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (quickAckSigRef.current === null) {
      quickAckSigRef.current = quickAckSig;
      return;
    }
    if (quickAckSigRef.current === quickAckSig) return;
    try {
      const prev = JSON.parse(quickAckSigRef.current);
      const next = JSON.parse(quickAckSig);
      setQuickAcks((a) => {
        let out = a;
        if (JSON.stringify(prev.e) !== JSON.stringify(next.e)) out = { ...out, equip: false };
        if (JSON.stringify(prev.i) !== JSON.stringify(next.i) || JSON.stringify(prev.m) !== JSON.stringify(next.m)) {
          out = { ...out, injuries: false };
        }
        if (prev.s !== next.s || prev.c !== next.c) out = { ...out, dates: false };
        return out;
      });
    } catch {
      /* noop */
    }
    quickAckSigRef.current = quickAckSig;
  }, [quickAckSig]);
  // Волна 16: профили зала/поездки — именованные наборы оборудования (применение/сохранение/удаление).
  const [gymProfiles, setGymProfiles] = React.useState<SSGymProfile[]>(() => {
    try {
      return loadGymProfiles();
    } catch {
      return [];
    }
  });
  const [gymProfileName, setGymProfileName] = React.useState('');
  const [gymDeleteConfirmId, setGymDeleteConfirmId] = React.useState<string | null>(null);
  const gymProfileList = React.useMemo(() => gymProfilesForDisplay(gymProfiles), [gymProfiles]);
  // Черновик мастера: один эффект пишет шаг + параметры в отдельный ключ
  // `he_ss_wizard_draft_v1` (he_ss_wizard_state_v1 остаётся у хука). Объявлен
  // ПОСЛЕ restore-эффекта: на монтировании restore успевает прочитать исходный
  // черновик до первой записи, затем состояние восстанавливается и эффект пишет его же.
  React.useEffect(() => {
    try {
      localStorage.setItem(
        SS_WIZARD_DRAFT_KEY,
        serializeSsWizardDraft({
          step,
          mode,
          goal,
          level,
          weeks,
          days,
          focus,
          methodology,
          dupMode,
          intensityTech,
          outsideEnabled,
          competitionDate,
          weakPoints,
          wlCategoryKg,
          weightCutKg,
          meet2Date,
          meet3Date,
          femalePhaseMode,
          femaleCycleStart,
          femaleCycleLen,
          femaleLutealPct,
          femaleSymptomPct,
          mastersVolPct,
          volumeWaveScope,
          waveMode,
          patternId,
          taperWeeks,
          weightClass,
          rpeCap,
          deadliftGrip,
          blockModel,
          autoDeload,
          conditioningDay,
          entryTotalKg,
          attemptsFromForecast,
          workMode,
          workModeChosen,
          pedPhase,
          pedContested,
          excludedExercises,
          favoriteExercises,
          allowExotic,
          avoidAxialLoad,
          tireFixedMass,
          bodyweightCapability,
          sessionDurationCapMin,
        }),
      );
    } catch {}
  }, [
    step,
    mode,
    goal,
    level,
    weeks,
    days,
    focus,
    methodology,
    dupMode,
    intensityTech,
    outsideEnabled,
    competitionDate,
    weakPoints,
    wlCategoryKg,
    weightCutKg,
    meet2Date,
    meet3Date,
    femalePhaseMode,
    femaleCycleStart,
    femaleCycleLen,
    femaleLutealPct,
    femaleSymptomPct,
    mastersVolPct,
    volumeWaveScope,
    waveMode,
    patternId,
    taperWeeks,
    weightClass,
    rpeCap,
    deadliftGrip,
    blockModel,
    autoDeload,
    conditioningDay,
    entryTotalKg,
    attemptsFromForecast,
    workMode,
    workModeChosen,
    pedPhase,
    pedContested,
    excludedExercises,
    favoriteExercises,
    allowExotic,
    avoidAxialLoad,
    tireFixedMass,
    bodyweightCapability,
    sessionDurationCapMin,
  ]);
  const placeholderWorkMax: string[] = collectPlaceholderWorkMax(plan);
  const hasPlaceholderWorkMax = placeholderWorkMax.length > 0;
  React.useEffect(() => {
    if (!plan?.id) return;
    const stored = readDemoAckKey();
    setDemoAckId(stored === plan.id ? stored : null);
  }, [plan?.id]);
  const demoAckStored = !!plan?.id && readDemoAckKey() === plan.id;
  const demoBlocked = !!plan && hasPlaceholderWorkMax && demoAckId !== plan.id && !demoAckStored;
  const weightCutProto: any =
    (plan?.inputSnapshot as any)?.weightCutProtocolSS || (plan as any)?.weightCutProtocol || null;
  const weightCutWarnings = weightCutProto
    ? validateWeightCutProtocolSS(weightCutProto, {
        bodyweightKg: bodyweight || undefined,
        sex: sex as 'male' | 'female',
      })
    : [];
  const weightCutTargetKg =
    Number(bodyweight) > 0 && Number(weightCutKg) > 0
      ? Math.round((Number(bodyweight) - Number(weightCutKg)) * 10) / 10
      : null;
  const weightCutWeighInType = weightCutProto?.weighInType || getWeighInTypeForDisciplineSS(mode);
  // Длина межсезонья/перехода сезона 2 пиков. Раньше в UI стояли readOnly-заглушки
  // «4»/«2», а сборка брала хардкод — вход выглядел живым, но не делал ничего.
  const [seasonGppWeeks, setSeasonGppWeeks] = React.useState<number>(() => {
    try {
      const v = Number(localStorage.getItem('he_ss_season_gpp'));
      return Number.isFinite(v) && v >= 2 && v <= 8 ? v : 4;
    } catch {
      return 4;
    }
  });
  const [seasonTransWeeks, setSeasonTransWeeks] = React.useState<number>(() => {
    try {
      const v = Number(localStorage.getItem('he_ss_season_trans'));
      return Number.isFinite(v) && v >= 1 && v <= 4 ? v : 2;
    } catch {
      return 2;
    }
  });
  React.useEffect(() => {
    try {
      localStorage.setItem('he_ss_season_gpp', String(seasonGppWeeks));
    } catch {}
  }, [seasonGppWeeks]);
  React.useEffect(() => {
    try {
      localStorage.setItem('he_ss_season_trans', String(seasonTransWeeks));
    } catch {}
  }, [seasonTransWeeks]);
  // W7B (TP-B-05-UI): журнал сессий (he_ss_session_log_v1) → advisory-подсказка ПМ из журнала.
  // Слушаем события раннера/лога и storage, чтобы карточка появлялась без перезагрузки.
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const bump = () => setSsLogRevision((v) => v + 1);
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === SESSION_LOG_KEY) bump();
    };
    window.addEventListener('he-ss-session-log-updated', bump);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('he-ss-session-log-updated', bump);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  const sessionLogsForHint = React.useMemo(() => {
    try {
      return loadSessionLog();
    } catch {
      return [];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ssLogRevision, step, plan?.id]);
  const pmHint = React.useMemo(
    () => buildPmHintFromJournal(workMax, sessionLogsForHint),
    [workMax, sessionLogsForHint],
  );
  const applyPmHintFromLog = () => {
    if (!pmHint || !pmHint.suggestions.length) return;
    const suggestions = pmHint.suggestions;
    setWorkMax((prev) => {
      const next: any = { ...(prev || {}) };
      for (const sg of suggestions) {
        const v = Number(sg?.suggestedMaxKg);
        if (sg && typeof sg.key === 'string' && sg.key && Number.isFinite(v) && v > 0) next[sg.key] = v;
      }
      return next;
    });
    setUserWorkMaxKeys((prev) => {
      const out = Array.isArray(prev) ? [...prev] : [];
      for (const sg of suggestions) {
        if (sg && typeof sg.key === 'string' && sg.key && !out.includes(sg.key)) out.push(sg.key);
      }
      return out;
    });
    setPmHintDismissed(true);
    const labels = suggestions.map((sg) => `${WM_LABEL_RU[sg.key] || sg.key} → ${sg.suggestedMaxKg} кг`);
    setMsg(`✦ ПМ обновлены по журналу: ${labels.join(', ')} (веса недель не пересчитаны — replan/правка)`);
    clearMsgLater(3600);
  };
  // W7B (TP-B-01-UI/09): единый снимок формы входа для live-валидации схемы и сводки.
  const ssFullFormInput = React.useMemo<Partial<StrengthSportInput>>(() => {
    const capRaw =
      sessionDurationCapMin != null &&
      Number.isFinite(Number(sessionDurationCapMin)) &&
      Number(sessionDurationCapMin) > 0
        ? Math.round(Number(sessionDurationCapMin))
        : undefined;
    return {
      mode,
      workMode,
      goal,
      level,
      weeks,
      daysPerWeek: days,
      workMax: workMax as any,
      userWorkMaxKeys: Array.isArray(userWorkMaxKeys) ? [...userWorkMaxKeys] : [],
      focus,
      methodology,
      dupMode,
      intensityTech,
      volumeWavePct,
      outsideLoad: outsideEnabled ? outside : null,
      equipment,
      injuries,
      mobilityRestrictions: mobility as any,
      sex,
      bodyweight,
      age,
      excludedExercises: excludedExercises.length ? [...excludedExercises] : undefined,
      favoriteExercises: favoriteExercises.length ? [...favoriteExercises] : undefined,
      allowExotic: allowExotic || undefined,
      avoidAxialLoad: avoidAxialLoad || undefined,
      tireFixedMass: tireFixedMass || undefined,
      bodyweightCapability: bodyweightCapabilityForInput(bodyweightCapability),
      sessionDurationCapMin: capRaw,
      beginnerReadiness: beginnerReadiness && Object.keys(beginnerReadiness).length ? beginnerReadiness : undefined,
      femaleScreen: femaleScreen && Object.keys(femaleScreen).length ? femaleScreen : undefined,
      femalePhaseMode,
      femaleCycleStartDate: femaleCycleStart || undefined,
      femaleCycleLengthDays: femaleCycleLen,
      femaleLutealVolumePct: femaleLutealPct,
      mastersVolumePct: mastersVolPct || undefined,
      volumeWaveScope,
      volumeWaveByLift: waveMode === 'byLift' ? waveByLift : undefined,
      femaleSymptomVolumePct: femaleSymptomPct || undefined,
      wlCategoryKg: wlCategoryKg || undefined,
      entryTotalKg: Number(entryTotalKg) > 0 ? Number(entryTotalKg) : undefined,
      attemptsFromForecast: attemptsFromForecast || undefined,
      competitionDate: competitionDate || undefined,
      startDate: startDate || undefined,
      weightCutKg: Number(weightCutKg) > 0 ? Number(weightCutKg) : undefined,
      sessionTime,
      acwr: acwr as any,
      patternId: patternId || undefined,
      taperWeeks: goal === 'peaking' || competitionDate ? taperWeeks : undefined,
      weakPoints: weakPoints.length ? [...weakPoints] : undefined,
      weightClass: weightClass || undefined,
      rpeCap,
      deadliftGrip,
      blockModel,
      autoDeload: autoDeload as boolean,
      conditioningDay,
      contest: mode === 'strongman' ? contest : undefined,
      contestStrategy: contestStrategy || undefined,
      diagnosticLevel: (diagnosticLevel as any) || undefined,
      cycleId: cycleId || undefined,
      cycleMode: cycleId ? cycleMode : undefined,
      cycleConsent: cycleId ? cycleConsent : undefined,
    } as Partial<StrengthSportInput>;
  }, [
    mode,
    workMode,
    goal,
    level,
    weeks,
    days,
    workMax,
    userWorkMaxKeys,
    focus,
    methodology,
    dupMode,
    intensityTech,
    volumeWavePct,
    outsideEnabled,
    outside,
    equipment,
    injuries,
    mobility,
    sex,
    bodyweight,
    age,
    excludedExercises,
    favoriteExercises,
    allowExotic,
    avoidAxialLoad,
    tireFixedMass,
    bodyweightCapability,
    sessionDurationCapMin,
    beginnerReadiness,
    femaleScreen,
    femalePhaseMode,
    femaleCycleStart,
    femaleCycleLen,
    femaleLutealPct,
    mastersVolPct,
    volumeWaveScope,
    waveMode,
    waveByLift,
    femaleSymptomPct,
    wlCategoryKg,
    entryTotalKg,
    attemptsFromForecast,
    competitionDate,
    startDate,
    weightCutKg,
    sessionTime,
    acwr,
    patternId,
    taperWeeks,
    weakPoints,
    weightClass,
    rpeCap,
    deadliftGrip,
    blockModel,
    autoDeload,
    conditioningDay,
    contest,
    contestStrategy,
    diagnosticLevel,
    cycleId,
    cycleMode,
    cycleConsent,
  ]);
  // Live-валидация: в режиме проверяем видимые поля + не-дефолтные скрытые (они продолжают действовать);
  // скрытые дефолты (blockModel/rpeCap/… в Обычном) не дают ложных warnings.
  const ssValidationInput = React.useMemo<Partial<StrengthSportInput>>(() => {
    const visible = new Set(paramsForWorkMode(workMode).map((s) => s.key));
    const raw = ssFullFormInput as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(raw)) {
      if (v === undefined) continue;
      if (visible.has(k)) {
        out[k] = v;
        continue;
      }
      if (v === null) continue;
      const def = SS_SCHEMA_DEFAULTS[k];
      if (def !== undefined) {
        let same = false;
        try {
          same = JSON.stringify(v) === JSON.stringify(def);
        } catch {
          same = false;
        }
        if (!same) out[k] = v;
        continue;
      }
      if (Array.isArray(v)) {
        if (v.length) out[k] = v;
        continue;
      }
      if (typeof v === 'object') {
        if (Object.keys(v as any).length) out[k] = v;
        continue;
      }
      if (v === false || v === 0 || v === '') continue;
      out[k] = v;
    }
    return out as unknown as Partial<StrengthSportInput>;
  }, [ssFullFormInput, workMode]);
  const ssValidation = React.useMemo(
    () => validateStrengthSportParams(ssValidationInput, { mode: workMode }),
    [ssValidationInput, workMode],
  );
  // Ошибки последней попытки сборки снимаются, как только live-проверка снова ok.
  React.useEffect(() => {
    if (paramsValidation && ssValidation.ok) setParamsValidation(null);
  }, [paramsValidation, ssValidation]);
  const savedCheckinScore = React.useMemo<number | null>(() => {
    try {
      const list = loadCheckins();
      if (!list.length) return null;
      const last = list[list.length - 1];
      return scoreCheckin({
        eventFatigue: last.eventFatigue,
        grip: last.grip,
        back: last.back,
        sleep: last.sleep,
        appetite: last.appetite,
      }).score;
    } catch {
      return null;
    }
  }, [checkin, step, plan]);
  const ssSummary = React.useMemo(() => {
    const seasonAny: any = seasonPlan;
    const annualAny: any = annual;
    return buildStrengthSportInputSummary(ssFullFormInput, {
      hasUserWorkMax: userWorkMaxKeys.length > 0,
      readinessSafety: painSafety,
      workMode,
      profileSubstancesCount: pedSubstances.length,
      hasSessionLog: sessionLogsForHint.length > 0,
      checkinScore: savedCheckinScore,
      hasLabMultiplier: false,
      seasonBlocks: seasonAny && Array.isArray(seasonAny.blocks) ? seasonAny.blocks.length : undefined,
      seasonWeeks:
        seasonAny && Number.isFinite(Number(seasonAny.totalWeeks)) ? Number(seasonAny.totalWeeks) : undefined,
      annualBlocks: annualAny && Array.isArray(annualAny.blocks) ? annualAny.blocks.length : undefined,
      annualWeeks:
        annualAny && Number.isFinite(Number(annualAny.totalWeeks)) ? Number(annualAny.totalWeeks) : undefined,
    });
  }, [
    ssFullFormInput,
    userWorkMaxKeys,
    painSafety,
    workMode,
    pedSubstances,
    sessionLogsForHint,
    savedCheckinScore,
    seasonPlan,
    annual,
  ]);
  // Ручной ввод ПМ: ключ становится пользовательским (даже если число совпало с seed).
  // Допустимо 0..1000 кг: отрицательные/нечисловые отклоняем, >1000 — клампим с сообщением,
  // чтобы после reload значение не «исчезало» (персист хранит только 0..1000).
  const updateWorkMaxField = (key: string, raw: string) => {
    const label = WM_LABEL_RU[key] || key;
    const s = String(raw ?? '').trim();
    if (s === '') {
      setWorkMax((st) => ({ ...st, [key]: 0 }));
      setUserWorkMaxKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
      return;
    }
    const n = Number(s);
    if (!Number.isFinite(n)) {
      setMsg(`⚠ ПМ «${label}»: введите число 0–1000 кг`);
      clearMsgLater(2600);
      return;
    }
    let v = n;
    let clamped = false;
    if (v < 0) {
      v = 0;
      clamped = true;
    } else if (v > 1000) {
      v = 1000;
      clamped = true;
    }
    if (clamped) {
      setMsg(`⚠ ПМ «${label}»: допустимо 0–1000 кг — значение ограничено`);
      clearMsgLater(2800);
    }
    setWorkMax((st) => ({ ...st, [key]: v }));
    setUserWorkMaxKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
  };
  const pullFromProfile = () => {
    const missingMsg = '⚠ Профиль не найден или некорректен — заполните ПМ вручную';
    let raw: string | null = null;
    let legacyRaw: string | null = null;
    try {
      raw = localStorage.getItem('he_profile_v2');
    } catch {
      raw = null;
    }
    try {
      legacyRaw = localStorage.getItem('he_training_profile');
    } catch {
      legacyRaw = null;
    }
    if (!raw && !legacyRaw) {
      setMsg(missingMsg);
      clearMsgLater(2800);
      return;
    }
    let parsed: any = null;
    if (raw) {
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = null;
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setMsg(missingMsg);
        clearMsgLater(2800);
        return;
      }
    }
    let legacy: any = null;
    if (legacyRaw) {
      try {
        legacy = JSON.parse(legacyRaw);
      } catch {
        legacy = null;
      }
      if (legacyRaw && (!legacy || typeof legacy !== 'object' || Array.isArray(legacy))) legacy = null;
    }
    // loadTrainingProfile() — единый ридер профиля тренированности (UnifiedSettings + legacy).
    let prof: ReturnType<typeof loadTrainingProfile> | null = null;
    try {
      prof = loadTrainingProfile();
    } catch {
      prof = null;
    }
    const settings = parsed && parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {};
    const legacyObj = legacy && typeof legacy === 'object' ? legacy : {};
    const personal = {
      ...(legacyObj || {}),
      ...(settings.personal || {}),
      ...(parsed?.personal || {}),
    } as any;
    const training = { ...(settings.training || {}), ...(parsed?.training || {}) } as any;
    const health = { ...(settings.health || {}), ...(parsed?.health || {}) } as any;
    const hasAnyProfileData =
      Object.keys(personal).length > 0 ||
      Object.keys(training).length > 0 ||
      Object.keys(health).length > 0 ||
      !!parsed?.goals ||
      (!!legacy && Object.keys(legacy).length > 0);
    if (!hasAnyProfileData) {
      setMsg(missingMsg);
      clearMsgLater(2800);
      return;
    }
    // ПМ: явные SS-ключи из сырого профиля/legacy + производный workMax из loadTrainingProfile().
    const wmRaw = {
      ...(prof?.workMax || {}),
      ...(legacyObj?.workMax || {}),
      ...(training.workMax || {}),
      ...(personal.workMax || {}),
    };
    const wmPatch: Record<string, number> = {};
    for (const [k, v] of Object.entries(safeWorkMaxPatch(wmRaw))) {
      if (Object.prototype.hasOwnProperty.call(WM_LABEL_RU, k) && v > 0) wmPatch[k] = v;
    }
    if (Object.keys(wmPatch).length) {
      setWorkMax((s) => ({ ...s, ...wmPatch }));
      // Реально подтянутые из профиля ключи — пользовательские (остальные seed-значения остаются демо).
      setUserWorkMaxKeys((prev) => Array.from(new Set([...prev, ...Object.keys(wmPatch)])));
    }
    const levelCandidate = training.level ?? personal.level;
    if (
      levelCandidate === 'beginner' ||
      levelCandidate === 'intermediate' ||
      levelCandidate === 'advanced' ||
      levelCandidate === 'enhanced'
    ) {
      setLevel(levelCandidate);
    }
    if (personal.sex === 'male' || personal.sex === 'female') setSex(personal.sex);
    const bw = Number(personal.weight ?? personal.bodyweight ?? legacyObj.bodyWeight);
    if (Number.isFinite(bw) && bw >= 20 && bw <= 300) setBodyweight(bw);
    const ageNum = Number(personal.age ?? legacyObj.age);
    if (Number.isFinite(ageNum) && ageNum >= 10 && ageNum <= 100) setAge(Math.round(ageNum));
    const injuriesRaw = Array.isArray(health.injuries)
      ? health.injuries
      : Array.isArray(training.injuries)
        ? training.injuries
        : Array.isArray(legacyObj.injuries)
          ? legacyObj.injuries
          : null;
    if (injuriesRaw) setInjuries(injuriesRaw.slice(0, 50));
    const eqRaw =
      safeStringList(training.equipment) || safeStringList(personal.equipment) || safeStringList(legacyObj.equipment);
    const eq = eqRaw ? normalizeRestoredEquipment(eqRaw) : null;
    if (eq) setEquipment(eq);
    const mob =
      safeStringList(health.mobilityRestrictions) ||
      safeStringList(training.mobilityRestrictions) ||
      safeStringList(legacyObj.mobilityRestrictions) ||
      safeStringList(prof?.mobilityRestrictions);
    if (mob) setMobility(mob);
    const sport = String(training.sportType || parsed?.goals?.primaryGoal || legacyObj.goal || '').toLowerCase();
    if (sport.includes('weightlifting') || sport.includes('та')) setOutside(defaultOutsideLoadFor('weightlifting'));
    else if (sport.includes('strongman') || sport.includes('стронг')) setOutside(defaultOutsideLoadFor('strongman'));
    if (Object.keys(wmPatch).length) {
      const labels = Object.keys(wmPatch).map((k) => WM_LABEL_RU[k] || k);
      setMsg(`✦ ПМ подтянуты из профиля: ${labels.join(', ')}`);
      clearMsgLater(2600);
    } else {
      setMsg('⚠ В профиле нет ПМ для ТА/стронга — заполните ПМ вручную');
      clearMsgLater(2800);
    }
  };

  const build = async () => {
    if (building) return;
    // W4A: «Быстрый» — без 3 подтверждений мини-скрина сборка недоступна (и кнопка disabled).
    if (workMode === 'quick' && !(quickAcks.equip && quickAcks.injuries && quickAcks.dates)) {
      setMsg('⛔ Быстрый режим: отметьте все 3 подтверждения мини-скрина на шаге «Старт»');
      clearMsgLater(3600);
      return;
    }
    // Защита от плана старого режима: цикл из другого режима не строим — сбрасываем и честно говорим.
    const cycleCheck = cycleId ? getSSCycleById(cycleId) : undefined;
    if (cycleCheck && cycleCheck.meta.mode !== mode) {
      setCycleId('');
      setMsg(
        `⛔ Цикл «${cycleCheck.meta.title}» относится к другому режиму и сброшен — выберите цикл под «${ruLabel(MODE_RU, mode)}» или соберите без цикла`,
      );
      clearMsgLater(4200);
      return;
    }
    setBuilding(true);
    setMsg('⏳ Собираем план…');
    try {
      // Даём UI отрисовать busy-строку до тяжёлого синхронного расчёта.
      await new Promise<void>((r) => setTimeout(r, 30));
      // Волна 13 (fix): дефолтные слайдеры медли НЕ перетирают контест-дистанции/кап.
      // В input уходят только строки и поля, которые пользователь реально правил
      // (medleyPreview не шлём вовсе: движок сам применяет contest → medleyPreview → medleyEvents).
      const touchedMedleyEvents = medleyPreview
        .map((e) => {
          const t = medleyTouched?.[e.id];
          if (!t || (!t.distanceM && !t.timeCapS)) return null;
          const row: { id: string; distanceM?: number; timeCapS?: number } = { id: e.id };
          if (t.distanceM) row.distanceM = e.distanceM;
          if (t.timeCapS) row.timeCapS = e.timeCapS;
          return row;
        })
        .filter((r): r is { id: string; distanceM?: number; timeCapS?: number } => !!r);
      // Стаж из профиля тренированности: без него лимиты сессии считались как для 0 лет.
      let trainingYears = 0;
      try {
        const prof = loadTrainingProfile();
        if (typeof prof.trainingYears === 'number' && Number.isFinite(prof.trainingYears) && prof.trainingYears >= 0) {
          trainingYears = prof.trainingYears;
        }
      } catch {
        /* профиль недоступен (тесты/APK) — консервативно 0 лет */
      }
      let extra: any = {};
      try {
        const raw = localStorage.getItem('he_profile_v2');
        if (raw) {
          const p = JSON.parse(raw);
          const settings = p?.settings && typeof p.settings === 'object' ? p.settings : {};
          const personal = settings.personal || p.personal || {};
          const lifestyle = settings.lifestyle || p.lifestyle || {};
          const nutrition = settings.nutrition || p.nutrition || {};
          extra.bodyFat = typeof personal.bodyFat === 'number' ? personal.bodyFat : undefined;
          extra.leanMass =
            typeof personal.bodyFat === 'number' && typeof personal.weight === 'number'
              ? Math.round(personal.weight * (1 - personal.bodyFat / 100))
              : undefined;
          extra.hrvMs =
            typeof lifestyle.morningHRV === 'number'
              ? lifestyle.morningHRV
              : typeof lifestyle.hrvMs === 'number'
                ? lifestyle.hrvMs
                : undefined;
          extra.sleepHours = typeof lifestyle.sleepHours === 'number' ? lifestyle.sleepHours : undefined;
          extra.stressLevel = typeof lifestyle.stressLevel === 'number' ? lifestyle.stressLevel : undefined;
          extra.calorieSurplus = typeof nutrition.calorieSurplus === 'number' ? nutrition.calorieSurplus : undefined;
          extra.proteinPerKg = typeof nutrition.proteinPerKg === 'number' ? nutrition.proteinPerKg : undefined;
          const pedNames = readProfilePedSubstances();
          if (pedNames.length) extra.peds = pedNames;
        }
      } catch {}
      let diaryTrend: any[] | null = null;
      try {
        // Единый адаптер дневника: живой `he_workout_log_v2` (loadHubDiaryFlatEntries) + фолбэк sRPE.
        const logs = loadDiaryLogsSS();
        // Единый движок: oly — Brzycki с cap 3 (и LVP при velocity), силовые — Epley.
        // Раньше конструктор читал легаси-ключи и считал Epley вручную, теряя v2/Brzycki/VBT.
        const trend = buildDiaryTrendSS(Array.isArray(logs) ? logs : []);
        diaryTrend =
          trend && trend.length
            ? trend.map((t: any) => ({
                lift: t.lift,
                changePct: t.changePct,
                recentMax: t.recentMax,
                prevMax: t.prevMax,
                plateau: t.plateau,
              }))
            : null;
      } catch {}
      // Planner PRO P4-live / TP-B-03: сохранённый чек-ин уходит в движок;
      // эффективный делод (чек-ин ≤2) теперь считает сам движок, без UI-обхода autoDeload.
      let checkinScore: number | null = null;
      try {
        const l = loadCheckins();
        if (l.length) {
          const last = l[l.length - 1];
          const sc = scoreCheckin({
            eventFatigue: last.eventFatigue,
            grip: last.grip,
            back: last.back,
            sleep: last.sleep,
            appetite: last.appetite,
          });
          checkinScore = sc.score;
        }
      } catch {}
      // Волна 2A (TP-B-12): HRV-история уходит снимком входа (builder не читает localStorage).
      let hrvHistory: number[] | undefined;
      try {
        const rawHrv = localStorage.getItem('he_hrv_log');
        if (rawHrv) {
          const arr = JSON.parse(rawHrv);
          const vals = Array.isArray(arr)
            ? arr
                .map((s: any) => (typeof s === 'number' ? s : (s?.hrvMs ?? s?.hrv ?? s?.value)))
                .filter((v: any) => typeof v === 'number' && Number.isFinite(v) && v > 0)
            : [];
          if (vals.length >= 7) hrvHistory = vals;
        }
      } catch {}
      const readinessSafety = buildReadinessSafetySS();
      setBuildStage('Строим недели и сеты…');
      await tick();
      // Сетка сессий считается от понедельника: пользователь мог выбрать любой
      // день в date-input, но план всегда стартует с начала календарной недели.
      const startMonday = mondayOfIso(startDate) || startDate;
      if (startMonday !== startDate) setStartDate(startMonday);
      let input: StrengthSportInput = {
        mode,
        workMode,
        ...(pedPhase !== 'unknown' || pedContested ? { pedContext: { phase: pedPhase, contested: pedContested } } : {}),
        goal,
        level,
        weeks,
        daysPerWeek: days,
        workMax,
        // Происхождение ПМ уходит в inputSnapshot: после reload демо-сиды не становятся «своими».
        userWorkMaxKeys: Array.isArray(userWorkMaxKeys) ? [...userWorkMaxKeys] : [],
        focus,
        methodology,
        dupMode,
        intensityTech,
        // Волна объёма рабочих недель: 0 = выкл (дефолт движка).
        volumeWavePct,
        outsideLoad: outsideEnabled ? outside : null,
        equipment,
        injuries,
        mobilityRestrictions: mobility as any,
        excludedExercises: excludedExercises.length ? [...excludedExercises] : undefined,
        favoriteExercises: favoriteExercises.length ? [...favoriteExercises] : undefined,
        allowExotic: allowExotic || undefined,
        avoidAxialLoad: avoidAxialLoad || undefined,
        tireFixedMass: tireFixedMass || undefined,
        bodyweightCapability: bodyweightCapabilityForInput(bodyweightCapability),
        ...(sessionDurationCapMin != null &&
        Number.isFinite(Number(sessionDurationCapMin)) &&
        Number(sessionDurationCapMin) > 0
          ? { sessionDurationCapMin: Math.round(Number(sessionDurationCapMin)) }
          : {}),
        sex,
        bodyweight,
        age,
        trainingYears,
        beginnerReadiness: beginnerReadiness && Object.keys(beginnerReadiness).length ? beginnerReadiness : undefined,
        femaleScreen: femaleScreen && Object.keys(femaleScreen).length ? femaleScreen : undefined,
        femalePhaseMode,
        femaleCycleStartDate: femaleCycleStart || undefined,
        femaleCycleLengthDays: femaleCycleLen,
        femaleLutealVolumePct: femaleLutealPct,
        mastersVolumePct: mastersVolPct || undefined,
        volumeWaveScope,
        volumeWaveByLift: waveMode === 'byLift' ? waveByLift : undefined,
        femaleSymptomVolumePct: femaleSymptomPct || undefined,
        checkinScore: checkinScore ?? undefined,
        readinessSafety,
        wlCategoryKg: wlCategoryKg || undefined,
        entryTotalKg: Number(entryTotalKg) > 0 ? Number(entryTotalKg) : undefined,
        attemptsFromForecast: attemptsFromForecast || undefined,
        hrvZone: (hrv as any)?.zone || undefined,
        ...(hrvHistory ? { hrvHistory } : {}),
        competitionDate: competitionDate || undefined,
        startDate: startMonday,
        weightCutKg: Number(weightCutKg) > 0 ? Number(weightCutKg) : undefined,
        sessionTime,
        acwr: acwr as any,
        // VBT из UI и из снимка плана убран (решение 2026-09-27): новые планы
        // больше не несут velocityLossPct/velocityHistory. Движки и старые
        // планы их по-прежнему читают — обратная совместимость не сломана.
        patternId: patternId || undefined,
        diaryTrend: diaryTrend || undefined,
        // Тапер: goal=peaking ИЛИ задана дата старта. Раньше селектор жил только
        // под goal=peaking — спортсмен сборного цикла (goal='strength') с датой
        // старта получал план без внешнего тейпера, хотя датированный cessation
        // уже считался. Профессионально: дата старта = тейпер, независимо от цели.
        taperWeeks: goal === 'peaking' || competitionDate ? taperWeeks : undefined,
        weakPoints: weakPoints.length ? weakPoints : undefined,
        // Planner PRO P1–P7 (дефолты движка = старое поведение)
        weightClass: weightClassForInput(mode, weightClass, bodyweight, sex as any),
        rpeCap,
        deadliftGrip,
        blockModel,
        autoDeload: autoDeload as boolean,
        conditioningDay,
        openerSingles: true,
        contest: mode === 'strongman' ? contest : undefined,
        // Стратегия попыток действует и на ТА-раскладку (раньше WL всегда считал 'balanced')
        contestStrategy: contestStrategy || undefined,
        diagnosticLevel: (diagnosticLevel as any) || undefined,
        cycleId: cycleId || undefined,
        cycleMode: cycleId ? cycleMode : undefined,
        cycleConsent: cycleId ? cycleConsent : undefined,
        // medleyPreview намеренно не передаём (дефолт перетирал бы контест);
        // per-row overrides — только реально тронутые пользователем поля.
        ...(touchedMedleyEvents.length ? { medleyEvents: touchedMedleyEvents } : {}),
        ...extra,
      } as any;
      // W7B (TP-B-01-UI): проверка входа по схеме параметров до сборки. Ошибки не теряются:
      // баннер params-validation + сборка не запускается (warnings не блокируют).
      const buildValidation = validateStrengthSportParams(input, { mode: workMode });
      if (!buildValidation.ok) {
        setParamsValidation({ errors: buildValidation.errors, warnings: buildValidation.warnings });
        const reason = buildValidation.errors
          .slice(0, 3)
          .map((e) => e.message)
          .join('; ');
        setMsg(`⛔ Параметры не прошли проверку: ${reason}`);
        clearMsgLater(5200);
        return;
      }
      setParamsValidation(null);
      if (input.sessionDurationCapMin != null) {
        input.sessionDurationCapMin = Math.max(20, Math.min(300, Math.round(input.sessionDurationCapMin)));
      }
      try {
        const prev = loadStrengthSportPlans()[0];
        // Идемпотентность пересборки: повторный клик с теми же параметрами
        // НЕ должен снова накручивать ПМ (+2% за клик, кумулятивно). Хэш входа
        // до прогрессии стабилен между одинаковыми сборками; смена любого
        // параметра — новый мезоцикл, прогрессия применяется один раз.
        // ВАЖНО: volumeWavePct в хэш НЕ входит — волна меняет форму объёма
        // внутри мезо, а не сам мезо; иначе каждое движение селектора запускало
        // бы кросс-мезо прогрессию +2% и «съедало» вес.
        const progHash = progHashOf({
          mode,
          goal,
          level,
          weeks,
          days,
          workMax,
          focus,
          methodology,
          dupMode,
          intensityTech,
          equipment,
          injuries,
          mobility,
          sex,
          bodyweight,
          age,
          competitionDate,
          patternId,
          cycleId,
          cycleMode,
          weakPoints,
          contestStrategy,
          contestId: (contest as any)?.id || (contest as any)?.events?.map((e: any) => e.id).join('+') || '',
          diagnosticLevel,
          weightClass,
          rpeCap,
          deadliftGrip,
          blockModel,
          autoDeload,
          conditioningDay,
          ...(excludedExercises.length ? { excludedExercises } : {}),
          ...(favoriteExercises.length ? { favoriteExercises } : {}),
          ...(allowExotic ? { allowExotic } : {}),
          ...(avoidAxialLoad ? { avoidAxialLoad } : {}),
          ...(tireFixedMass ? { tireFixedMass } : {}),
          ...(bodyweightCapabilityForInput(bodyweightCapability)
            ? { bodyweightCapability: bodyweightCapabilityForInput(bodyweightCapability) }
            : {}),
          ...(sessionDurationCapMin != null &&
          Number.isFinite(Number(sessionDurationCapMin)) &&
          Number(sessionDurationCapMin) > 0
            ? { sessionDurationCapMin: sessionDurationCapForInput(sessionDurationCapMin) }
            : {}),
        });
        const lastHash = (() => {
          try {
            return localStorage.getItem('he_ss_prog_hash_v1');
          } catch {
            return null;
          }
        })();
        if (prev && lastHash !== progHash) {
          input = applyMesocycleProgression(prev, input) as any;
        } else if (prev) {
          (input as any).previousPlanId = prev.id;
        }
        // Хэш пишем при КАЖДОЙ сборке (а не только с прогрессией): иначе первая
        // сборка без prev ничего не запоминала и вторая идентичная снова прогрессировала.
        try {
          localStorage.setItem('he_ss_prog_hash_v1', progHash);
        } catch {}
      } catch {}
      // Интернет-цикл (ss-cycles): дословный faithful по умолчанию, иначе параметрический билдер
      let p: StrengthSportPlan;
      let isFaithfulCycle = false;
      // W3A-int: UI-коррекции (weakPoints/diagnosticLevel) в режиме adapt попадают в plan.source.adaptations.
      const uiAdaptations: Array<{ kind: 'ui_weakpoint' | 'diagnostic_gate'; reason?: string }> = [];
      {
        const tpl = cycleId ? getSSCycleById(cycleId) : undefined;
        if (tpl && tpl.meta.mode === mode) {
          isFaithfulCycle = cycleMode === 'faithful';
          // Цикл задаёт свои недели/дни — синхронизируем слайдеры под шаблон
          if (weeks !== tpl.meta.weeks) setWeeks(tpl.meta.weeks);
          const needDays = Math.min(tpl.meta.sessionsPerWeekMax ?? tpl.meta.sessionsPerWeek, 6);
          if (days !== tpl.meta.sessionsPerWeek && days !== needDays) setDays(tpl.meta.sessionsPerWeek);
          const effectiveDays = days >= tpl.meta.sessionsPerWeek && days <= needDays ? days : needDays;
          p = buildSSCyclePlan(tpl, { ...input, weeks: tpl.meta.weeks, daysPerWeek: effectiveDays } as any, {
            cycleMode,
            bodyweight,
            sex,
          });
        } else {
          p = (await buildStrengthPlanAsync(input)).plan;
        }
      }
      setBuildStage('Финализируем объёмы…');
      await tick();
      p = finalizeStrengthSportPlan(p, { outsideLoad: outsideEnabled ? outside : null });
      // Диагностика: инъекция коррекций с MRV-бюджетом (TA vs SM)
      setBuildStage('Внедряем диагностику…');
      await tick();
      // TP-A-05 (W1B): в faithful-цикле UI-инъекции weakPoints/diagnosticLevel молча не применяем.
      const skippedFaithfulCorrections = isFaithfulCycle && (weakPoints.length > 0 || diagnosticLevel === 'critical');
      let uiWeakInjected = 0;
      if (weakPoints.length && !isFaithfulCycle) {
        const isSM = weakPoints.some((wp: string) =>
          /^(log_|yoke_|farmers_|stone_|grip_|core_|conditioning)/.test(String(wp)),
        );
        if (isSM || mode === 'strongman') {
          // SM-C3: ⭐ хаба + дозы карточек — в инъекцию (без ⭐ — legacy-путь 1-в-1)
          // SM-C5: + слабая сторона grip-фаз.
          // O2: фильтры зала хаба (smCorrEquipment) приоритетнее своих — показано = вставится.
          const smTb = taBridge as any;
          const smHubEquip =
            Array.isArray(smTb?.smCorrEquipment) && smTb.smCorrEquipment.length ? smTb.smCorrEquipment : null;
          const smProtos = buildSMSpecProtocols(
            weakPoints,
            smTb?.smPrefCorr ?? null,
            smTb?.smWeakCauses ?? null,
            smHubEquip ?? equipment,
            mobility,
          );
          const inj = injectSMWeakPoints(
            p,
            weakPoints as any,
            {
              workMax: p.workMax,
              preferredCorr: smTb?.smPrefCorr ?? {},
              protocols: smProtos,
              unilateralBoost: smTb?.smUnilateral ?? {},
            } as any,
          );
          if (inj.injected > 0) p.rationale = inj.plan.rationale;
          p = inj.plan;
          uiWeakInjected = inj.injected;
          if (inj.notes.length) {
            try {
              console.info('[SM injection]', inj.notes.join(' | '));
            } catch {}
          }
          // fallback TA if SM injected 0 and weakPoints look like WL
          if (
            inj.injected === 0 &&
            weakPoints.some((w: string) => /snatch|clean|jerk|squat|pull|press/.test(String(w).toLowerCase()))
          ) {
            const inj2 = injectTAWeakPoints(p, weakPoints as any, { workMax: p.workMax } as any);
            if (inj2.injected > 0) p.rationale = inj2.plan.rationale;
            p = inj2.plan;
            uiWeakInjected += inj2.injected;
          }
        } else {
          const inj = injectTAWeakPoints(p, weakPoints as any, { workMax: p.workMax } as any);
          if (inj.injected > 0) p.rationale = inj.plan.rationale;
          p = inj.plan;
          uiWeakInjected = inj.injected;
          if (inj.notes.length) {
            try {
              console.info('[TA injection]', inj.notes.join(' | '));
            } catch {}
          }
        }
      }
      if (uiWeakInjected > 0) {
        uiAdaptations.push({ kind: 'ui_weakpoint', reason: `weakPoints: ${weakPoints.join(', ')}` });
      }
      // Builder уже применил critical-гейт внутри buildStrengthSportPlan; не удваиваем.
      const isBuilderPlan = (p as any)?.source?.path === 'builder';
      if (diagnosticLevel === 'critical' && !isFaithfulCycle && !isBuilderPlan) {
        p.weeksData.forEach((w) => {
          if (!w.deload)
            w.sessions.forEach((s) =>
              s.exercises.forEach((e) => {
                const orig = e.workSets.length;
                const keep = Math.max(2, Math.round(orig * 0.85));
                if (keep < orig) {
                  e.workSets = e.workSets.slice(0, keep);
                  e.sets = keep;
                  e.workSets.forEach((ws) => (ws.rir = Math.min(4, (ws.rir ?? 2) + 1)));
                }
              }),
            );
          // P2 (ревью): после правки workSets пересчитываем итоги недели и производные,
          // иначе totalSets/тоннаж/аудиты остаются от версии до critical-гейта.
          recomputeWeekTotals(w);
        });
        p = refreshStrengthSportDerived(p) as StrengthSportPlan;
        p.rationale.push('CRITICAL gate: объём ×0.85 RIR+1 (score≤49)');
        uiAdaptations.push({ kind: 'diagnostic_gate', reason: 'critical: объём ×0.85, RIR+1' });
      }
      if (skippedFaithfulCorrections) {
        p.rationale.push('faithful: диагностические коррекции не применялись (выберите adapt)');
      }
      // W3A-int: UI-коррекции отражаются в провенансе (source.adaptations; template → adapted).
      if (uiAdaptations.length > 0 && p.source) {
        const mergedSource = mergeSourceAdaptations(p.source, uiAdaptations);
        if (mergedSource) {
          p = {
            ...p,
            source: mergedSource.origin === 'template' ? { ...mergedSource, origin: 'adapted' as const } : mergedSource,
          };
        }
      }
      // Sway carry из хаба: у билдера нет sway-входа — честно фиксируем в rationale,
      // чтобы замер не терялся молча (коридор 3/5см). Значение приходит из РУЧНОГО
      // поля «Качание (Sway)» хаба (Kinovea-импорт убран 2026-09-27).
      if (swayCmBridge != null && swayCmBridge > 0) {
        p.rationale.push(
          `Sway ${swayCmBridge}см из диагностики (ручной замер): коридор ±3см, при >5см — стоп carries и проверка техники`,
        );
      }
      // J7 орто-скрининг: сводка в rationale (паттерн sway-блока — замер не теряется молча).
      if (orthoNote) {
        p.rationale.push(`🦴 Орто-скрининг: ${orthoNote}`);
      }
      // Э0.6: полнота доказательной базы диагноза видна в плане и в печати (печать
      // печатает весь rationale, а UI плана — только ПЕРВЫЕ 3 строки, поэтому
      // честную оговорку кладём в начало: иначе она молча не отрисовалась бы).
      if (verificationNoteBridge && !p.rationale.includes(verificationNoteBridge)) {
        p.rationale.unshift(verificationNoteBridge);
      }
      // Planner PRO P4-live / TP-B-03: причину чек-ин-делода теперь пишет движок (builder/cycle).
      // V4-добой (G8): заявки/Sinclair/спец-блок ТА-хаба — в rationale (у билдера нет входов — не теряем молча).
      try {
        const tb = taBridge as any;
        if (
          tb?.attempts &&
          ((tb.attempts.snatch && tb.attempts.snatch.length) || (tb.attempts.cj && tb.attempts.cj.length))
        ) {
          const parts: string[] = [];
          if (tb.attempts.snatch && tb.attempts.snatch.length) parts.push(`рывок ${tb.attempts.snatch.join('/')}`);
          if (tb.attempts.cj && tb.attempts.cj.length) parts.push(`толчок ${tb.attempts.cj.join('/')}`);
          p.rationale.push(`Заявки из ТА-диагностики: ${parts.join(' · ')}`);
        }
        if (tb?.sinclair && tb.sinclair.value > 0) {
          p.rationale.push(
            `Прогресс из ТА-диагностики: сумма ${tb.sinclair.total}кг · Sinclair ${tb.sinclair.value}${tb.sinclair.cycle ? ` (${tb.sinclair.cycle})` : ''}${tb.sinclair.q != null ? ` · Q-points ${tb.sinclair.q}` : ''}${tb.sinclair.qm != null ? ` · Q-masters ${tb.sinclair.qm}` : ''}`,
          );
        }
        if (tb?.specWeeks != null && tb.specWeeks > 0) {
          p.rationale.push(`Спец-блок ТА-диагностики: ${tb.specWeeks} нед коррекций слабых фаз`);
        }
        // V4-добой-2 (П1): остаток payload моста — в rationale, не в механику (механики у билдера нет — не выдумываем).
        try {
          if (tb?.causes && Object.keys(tb.causes).length) {
            const cs = Object.entries(tb.causes)
              .slice(0, 3)
              .map(([k, v]) => `${k} — ${v}`)
              .join('; ');
            p.rationale.push(`Причины слабых фаз из ТА-диагностики: ${cs}`);
          }
          if (tb?.prefCorr && Object.keys(tb.prefCorr).length) {
            p.rationale.push(
              `Предпочитаемые коррекции ТА-хаба (${Object.keys(tb.prefCorr).length}): в план не вшиты — вставь кнопкой «💉 Вставить коррекции в план» в хабе`,
            );
          }
          // C9: детальные строки коррекции хаба (имя + доза + кью) — информационно, механики у билдера нет.
          if (tb?.correctiveDetail && tb.correctiveDetail.length) {
            const lines = tb.correctiveDetail.slice(0, 3).join(' · ');
            p.rationale.push(
              `Коррекция ТА-хаба: ${lines}${tb.correctiveDetail.length > 3 ? ` (+${tb.correctiveDetail.length - 3})` : ''}`,
            );
          }
          // SM-C3: детальные строки СМ-коррекции + счётчик ⭐ (сама вставка — выше, через injectSMWeakPoints).
          if (tb?.smCorrectiveDetail && tb.smCorrectiveDetail.length) {
            const lines = tb.smCorrectiveDetail.slice(0, 3).join(' · ');
            p.rationale.push(
              `Коррекция СМ-хаба: ${lines}${tb.smCorrectiveDetail.length > 3 ? ` (+${tb.smCorrectiveDetail.length - 3})` : ''}`,
            );
          }
          if (tb?.smPrefCorr && Object.keys(tb.smPrefCorr).length) {
            p.rationale.push(`⭐ СМ-хаба (${Object.keys(tb.smPrefCorr).length}): вшиты дозой карточки`);
          }
          if (tb?.fvr && tb.fvr.snatchTh > 0) {
            p.rationale.push(
              `FvR-оценка ТА-хаба: рывок ≈${tb.fvr.snatchTh}кг${tb.fvr.pmax > 0 ? ` · Pmax ${tb.fvr.pmax}Вт` : ''} — ориентир заявок`,
            );
          }
          if (tb?.asymPct != null && tb.asymPct >= 7) {
            p.rationale.push(
              `Асимметрия L/R ${tb.asymPct}% из ТА-диагностики (≥7%): унилатеральная добивка слабой стороны`,
            );
          }
          if (tb?.ohsFailed != null && tb.ohsFailed > 0) {
            p.rationale.push(`OHS-провалы ${tb.ohsFailed}/6 из ТА-диагностики: мобильность голеностоп/таз в разминку`);
          }
        } catch {
          /* noop */
        }
      } catch {
        /* noop */
      }
      // P0-3: инъекции коррекций могли добавить упражнения с placeholder-весами —
      // пересчитываем фактический список до сохранения (печать/XLSX/гейт берут поле).
      p = recomputePlaceholderField(p) as typeof p;
      setPlan(p);
      const saved = saveStrengthSportPlan(p);
      try {
        const bw = (input as any).bodyweight || 80;
        const wcSnap: any = (p as any).inputSnapshot?.weightCutProtocolSS || (p as any).weightCutProtocol || null;
        const nut = {
          proteinG: Math.round(bw * ((input as any).weightCutKg ? 2.3 : 2.0)),
          carbsG: Math.round(bw * ((input as any).weightCutKg ? 3 : 5)),
          note: `TA/стронг ${input.mode} ${input.weeks}нед`,
          bodyweight: bw,
          mode: input.mode,
          ...((input as any).weightCutKg ? { weightCutKg: (input as any).weightCutKg } : {}),
          ...(wcSnap?.weighInType ? { weighInType: wcSnap.weighInType } : {}),
        };
        localStorage.setItem('he_strength_nutrition_payload', JSON.stringify({ planId: p.id, ...nut }));
        window.dispatchEvent(new CustomEvent('he-strength-updated', { detail: { planId: p.id, nutrition: nut } }));
      } catch {}
      let annualFailed = false;
      // WS3: saveAnnualSS возвращает boolean (false = квота/хранилище). До смены
      // сигнатуры void трактуем как «нет сигнала об ошибке», а не как успех.
      let annualSaveFailed = false;
      // P1: статус моста SS-год → общий годовой план (отказ/пересечение недель).
      let annualSyncNote = '';
      try {
        setBuildStage('Собираем год…');
        await tick();
        const hist = loadStrengthSportPlans().slice(0, 6);
        // История пуста (или битая и не прочиталась) → год НЕ собираем. Иначе
        // buildAnnualFromSS([]) даёт «год» из 0 блоков, он сохраняется, рассылается
        // событием, и UI показывает «Год: 0нед · 0 блоков» как будто год собран.
        if (!hist.length) {
          annualFailed = true;
        } else {
          const ann = competitionDate
            ? buildAnnualWithTaper(hist, { competitionDate, taperWeeks })
            : buildAnnualFromSS(hist);
          if (!annualSavedNow(ann)) {
            annualSaveFailed = true;
          } else {
            setAnnual(ann);
            // P1: мост возвращает статус — отказ/пересечение больше не молчаливый
            let sync: { ok: boolean; note?: string };
            try {
              sync = syncStrengthAnnualToGeneral(ann);
            } catch (syncErr) {
              sync = { ok: false, note: syncErr instanceof Error ? syncErr.message : String(syncErr) };
            }
            if (!sync.ok) annualSyncNote = ` · ⚠ год: ${sync.note || 'не синхронизирован'}`;
            else if (sync.note) annualSyncNote = ` · ${sync.note}`;
            try {
              localStorage.setItem(
                'he_strength_annual_sync_v1',
                JSON.stringify({
                  updatedAt: new Date().toISOString(),
                  totalWeeks: ann.totalWeeks,
                  blocks: ann.blocks.map((b) => ({ startWeek: b.startWeek, weeks: b.weeks, mode: b.mode })),
                }),
              );
              window.dispatchEvent(new CustomEvent('he-strength-annual-updated', { detail: ann }));
            } catch {}
          }
        }
      } catch {
        annualSaveFailed = true;
      }
      // Итоговое сообщение — по факту записи. Раньше тут стояло безусловное «✦ План собран»,
      // и честное предупреждение (ставилось выше) затиралось этим же кадром.
      // Тот же принцип — с годом: его провал не должен исчезнуть под «собрано».
      const annualNote = annualFailed
        ? ' · ⚠ год не собран (пустая история планов)'
        : annualSaveFailed
          ? ' · ⚠ год не сохранён (нет места в хранилище)'
          : annualSyncNote;
      if (saved) {
        setMsg(`✦ План собран${annualNote}`);
        clearMsgLater(annualFailed || annualSaveFailed || annualSyncNote.startsWith(' · ⚠') ? 4500 : 2200);
      } else {
        setMsg(`⚠ План собран, но НЕ сохранён (нет места в хранилище) — после перезагрузки пропадёт${annualNote}`);
        clearMsgLater(4500);
      }
      setStep('plan');
      setHasSpecPrev(false); // новый id плана — старый снапшот stale, откат его честно отклонит
      setHasSMSpecPrev(false); // то же для волны СМ-коррекции
      try {
        sessionStorage.removeItem(SM_INJECT_PREV_KEY);
      } catch {}
    } catch (e) {
      // P0: движок вправе отказать (гейт daily-max, неизвестный цикл) — раньше
      // ошибка уходила в unhandled rejection: пользователь видел лишь «⏳» и тишину.
      const msg = e instanceof Error ? e.message : String(e);
      try {
        console.warn('[SS build]', msg);
      } catch {}
      setMsg(`⛔ ${msg}`);
      clearMsgLater(4600);
    } finally {
      setBuilding(false);
    }
  };

  // Spec-блок хаба opt-in: встраивает коррекции слабых фаз в СОБРАННЫЙ план
  // (волна сетов из taSpecTargets + предпочитаемые ⭐). Только по клику —
  // авто-инъекция при сборке была бы деструктивна. Снапшот до вставки.
  const handleApplySpecBlock = () => {
    if (!plan || !weakPoints.length || !taBridge.specTargets?.length) {
      setMsg('⚠ Спец-блок не из чего строить — нужен план + слабые фазы + недели хаба');
      clearMsgLater(2500);
      return;
    }
    try {
      snapshotTAPlanForInject();
    } catch {
      /* noop */
    }
    let r;
    try {
      const protocols = buildSpecProtocols(weakPoints, taBridge.prefCorr, taBridge.causes, equipment, mobility);
      const targetSetsByWeek = taBridge.specTargets!.map((t) => Object.fromEntries(weakPoints.map((wp) => [wp, t])));
      const weekIdxs = (plan.weeksData || []).map((_: any, i: number) => i);
      r = injectTAWeakPoints(plan, weakPoints as WLWeakPoint[], {
        weekIdxs,
        preferredCorr: taBridge.prefCorr ?? {},
        protocols,
        targetSetsByWeek,
        workMax,
      });
    } catch {
      setMsg('⚠ Ошибка вставки спец-блока — план не тронут');
      clearMsgLater(2500);
      return;
    }
    if (!r.injected) {
      setMsg(`⊘ Спец-блок не вставлен (бюджет-скип: ${r.skippedBudget}, дубли: ${r.skippedDup})`);
      clearMsgLater(3000);
      return;
    }
    let ok = false;
    try {
      const p2 = recomputePlaceholderField({ ...r.plan, rationale: [...(r.plan.rationale || []), ...r.notes] });
      setPlan(p2);
      ok = saveStrengthSportPlan(p2);
      setHasSpecPrev(true);
    } catch {
      /* noop */
    }
    setMsg(
      ok
        ? `✓ Спец-блок встроен: коррекций ${r.injected} (нед: ${r.plan.weeksData.length})`
        : '⚠ Спец-блок встроен, но НЕ сохранён (нет места в хранилище) — пропадёт при перезагрузке',
    );
    clearMsgLater(3000);
  };

  // SM-C5: волна СМ-коррекции во все недели (opt-in, по клику — авто-сборка шьёт только нед 1).
  // Снапшот до вставки, бюджет/дедуп/делод честно по каждой неделе.
  const handleApplySMCorrective = () => {
    const smTb = taBridge as any;
    if (!plan || !weakPoints.length) {
      setMsg('⚠ Волну не из чего строить — нужен план + слабые фазы из СМ-хаба');
      clearMsgLater(2500);
      return;
    }
    try {
      const snap = snapshotSMPlanForInject(plan);
      sessionStorage.setItem(SM_INJECT_PREV_KEY, JSON.stringify({ id: (plan as any).id ?? null, plan: snap }));
    } catch {
      /* noop */
    }
    let r;
    try {
      const weekIdxs = (plan.weeksData || [])
        .map((_: any, i: number) => i)
        .filter((i: number) => !(plan.weeksData[i] as any)?.deload);
      // O2: фильтры зала хаба приоритетнее своих (см. авто-путь выше).
      const hubEquip =
        Array.isArray(smTb?.smCorrEquipment) && smTb.smCorrEquipment.length ? smTb.smCorrEquipment : null;
      const protocols = buildSMSpecProtocols(
        weakPoints,
        smTb?.smPrefCorr ?? null,
        smTb?.smWeakCauses ?? null,
        hubEquip ?? equipment,
        mobility,
      );
      // SM-C6: понедельные сеты волны хаба (позиция среди рабочих недель → сеты 3-3-4-4…).
      const waveArr: number[] | null = smTb?.smWaveSets ?? null;
      const targetSetsByWeek: Record<number, Record<string, number>> = {};
      if (waveArr && waveArr.length) {
        weekIdxs.forEach((wi: number, k: number) => {
          const s = waveArr[Math.min(k, waveArr.length - 1)];
          targetSetsByWeek[wi] = Object.fromEntries(weakPoints.map((wp: string) => [wp, s]));
        });
      }
      r = injectSMWeakPoints(
        plan,
        weakPoints as any,
        {
          weekIdxs,
          preferredCorr: smTb?.smPrefCorr ?? {},
          protocols,
          unilateralBoost: smTb?.smUnilateral ?? {},
          targetSetsByWeek,
          workMax,
        } as any,
      );
    } catch {
      setMsg('⚠ Ошибка вставки волны — план не тронут');
      clearMsgLater(2500);
      return;
    }
    if (!r.injected) {
      setMsg(`⊘ Волна не вставлена (бюджет-скип: ${r.skippedBudget}, дубли: ${r.skippedDup})`);
      clearMsgLater(3000);
      return;
    }
    let ok = false;
    try {
      const p2 = recomputePlaceholderField({ ...r.plan, rationale: [...(r.plan.rationale || []), ...r.notes] });
      setPlan(p2);
      ok = saveStrengthSportPlan(p2);
      setHasSMSpecPrev(true);
    } catch {
      /* noop */
    }
    setMsg(
      ok
        ? `✓ Волна коррекции встроена: ${r.injected} (нед: ${r.plan.weeksData.length})`
        : '⚠ Волна коррекции встроена, но НЕ сохранена (нет места в хранилище) — пропадёт при перезагрузке',
    );
    clearMsgLater(3000);
  };

  // Откат волны СМ-коррекции (тот же снапшот; id сверяется — пересборка инвалидирует).
  const handleRollbackSMCorrective = () => {
    let raw: string | null = null;
    try {
      raw = sessionStorage.getItem(SM_INJECT_PREV_KEY);
    } catch {
      /* noop */
    }
    if (!raw) {
      setHasSMSpecPrev(false);
      setMsg('⚠ Откатывать нечего — волны не было');
      clearMsgLater(2500);
      return;
    }
    let ok = false;
    try {
      const snap = JSON.parse(raw);
      const curId = (plan as any)?.id ?? null;
      if (snap?.id !== curId) {
        try {
          sessionStorage.removeItem(SM_INJECT_PREV_KEY);
        } catch {}
        setHasSMSpecPrev(false);
        setMsg('⚠ План пересобран после вставки — откат отклонён');
        clearMsgLater(2500);
        return;
      }
      const p2 = recomputePlaceholderField(rollbackSMPlanInject(snap.plan));
      setPlan(p2);
      ok = saveStrengthSportPlan(p2);
      try {
        sessionStorage.removeItem(SM_INJECT_PREV_KEY);
      } catch {}
    } catch {
      setMsg('⚠ Ошибка отката — план не тронут');
      clearMsgLater(2500);
      return;
    }
    setHasSMSpecPrev(false);
    setMsg(ok ? '↩ Волна коррекции откачена' : '⚠ Откат применён, но НЕ сохранён (нет места в хранилище)');
    clearMsgLater(2500);
  };

  // Откат вставки спец-блока (тот же снапшот, что снимает handleApplySpecBlock и хаб).
  const handleRollbackSpec = () => {
    let ok = false;
    try {
      ok = rollbackTAPlanInject();
    } catch {
      /* noop */
    }
    if (!ok) {
      setHasSpecPrev(false);
      setMsg('⚠ Откатывать нечего или план пересобран после вставки');
      clearMsgLater(2500);
      return;
    }
    try {
      const raw = localStorage.getItem(TA_PLAN_KEY);
      if (raw) setPlan(JSON.parse(raw));
    } catch {
      /* noop */
    }
    setHasSpecPrev(false);
    setMsg('↩ Спец-блок откачен');
    clearMsgLater(2500);
  };

  const updateEx = (
    wkIdx: number,
    day: number,
    exId: string,
    patch: Partial<{ weight: number; reps: string; rir: number }>,
    occurrence?: number,
  ) => {
    // Валидация — ДО setPlan: updater-функция должна оставаться чистой
    // (никаких setState/сообщений внутри неё).
    if (patch.weight != null && (patch.weight < 0 || patch.weight > 500)) {
      setMsg('⚠ Вес 0–500');
      clearMsgLater(1800);
      return;
    }
    if (patch.rir != null && (patch.rir < 0 || patch.rir > 5)) {
      setMsg('⚠ RIR 0–5');
      clearMsgLater(1800);
      return;
    }
    planEditDirty.current = true;
    setPlan((prev) => {
      if (!prev) return prev;
      const copy: StrengthSportPlan = JSON.parse(JSON.stringify(prev));
      const wk = copy.weeksData[wkIdx];
      if (!wk) return prev;
      const sess = wk.sessions.find((s) => s.day === day);
      if (!sess) return prev;
      // Волна 18: occurrence — 0-based вхождение id в сессии; без него — первое (как раньше).
      const matches = sess.exercises.filter((e) => e.id === exId);
      const ex =
        occurrence == null
          ? matches[0]
          : Number.isInteger(Number(occurrence)) && Number(occurrence) >= 0
            ? matches[Number(occurrence)]
            : undefined;
      if (!ex) return prev;
      if (patch.weight != null) {
        ex.weight = patch.weight;
        // % ПМ — ОТНОСИТЕЛЬНО собственной строки (её вес / её %), а не по цепочке
        // догадок «id упражнения → чей максимум взять базой»: жим лога больше не
        // считает базой жим лёжа, махи/икры/предплечья не считают базой 100 кг.
        // Нет осмысленной пары (вес,%) — pct остаётся как был: честное «не оценивается».
        const rowPct = pctForEditedWeight(pctAnchorOf(ex.workSets), patch.weight);
        ex.workSets = ex.workSets.map((s) => ({ ...s, weight: patch.weight!, pct: rowPct ?? s.pct }));
        if (rowPct != null) (ex as any).pct = rowPct;
      }
      if (patch.reps != null) {
        ex.reps = patch.reps;
        const [a, b] = patch.reps.split('-').map((n) => parseInt(n, 10));
        const avg = Math.round(((a || 5) + (b || a || 5)) / 2);
        ex.workSets = ex.workSets.map((s) => ({ ...s, reps: avg }));
      }
      if (patch.rir != null) {
        ex.rir = patch.rir;
        ex.workSets = ex.workSets.map((s) => ({ ...s, rir: patch.rir! }));
      }
      // Сводка упражнения/недели — из фактических workSets: правка одного
      // поля не должна оставлять старые totalSets/totalTonnage.
      if (Array.isArray(ex.workSets)) ex.sets = ex.workSets.length;
      const weights = (ex.workSets || []).map((s) => Number(s.weight)).filter((v) => Number.isFinite(v));
      if (weights.length) ex.weight = Math.max(...weights);
      recomputeWeekTotals(wk);
      // Карточки mock/заявок читают производные поля плана — пересобрать их
      // после правки сета, иначе показывают старые веса.
      const next = refreshStrengthSportDerived(copy);
      // Волна 21 (B-8): ручная правка делает снимок buildWarnings устаревшим.
      next.buildWarningsStale = true;
      return next;
    });
  };

  const updateSet = (
    wkIdx: number,
    day: number,
    exId: string,
    setIdx: number,
    patch: Partial<{ weight: number; reps: number; rir: number; distanceM: number; timeCapS: number }>,
    occurrence?: number,
  ) => {
    // Валидация диапазонов ДО setPlan (updater чистый; как updateEx): при отбрасывании/
    // клампе показываем понятное сообщение, а не молча меняем значение.
    if (patch.weight != null && (patch.weight < 0 || patch.weight > 600)) {
      setMsg('⚠ Вес 0–600');
      clearMsgLater(1800);
      return;
    }
    if (patch.reps != null && (patch.reps < 1 || patch.reps > 20)) {
      setMsg('⚠ Повторы 1–20');
      clearMsgLater(1800);
      return;
    }
    if (patch.rir != null && (patch.rir < 0 || patch.rir > 5)) {
      setMsg('⚠ RIR 0–5');
      clearMsgLater(1800);
      return;
    }
    if ((patch as any).distanceM != null && ((patch as any).distanceM < 5 || (patch as any).distanceM > 100)) {
      setMsg('⚠ Дистанция 5–100 м');
      clearMsgLater(1800);
      return;
    }
    if ((patch as any).timeCapS != null && ((patch as any).timeCapS < 10 || (patch as any).timeCapS > 300)) {
      setMsg('⚠ Лимит 10–300 с');
      clearMsgLater(1800);
      return;
    }
    planEditDirty.current = true;
    setPlan((prev) => {
      if (!prev) return prev;
      const copy: StrengthSportPlan = JSON.parse(JSON.stringify(prev));
      const wk = copy.weeksData[wkIdx];
      const sess = wk?.sessions.find((s) => s.day === day);
      const matches = sess ? sess.exercises.filter((e) => e.id === exId) : [];
      const ex =
        occurrence == null
          ? matches[0]
          : Number.isInteger(Number(occurrence)) && Number(occurrence) >= 0
            ? matches[Number(occurrence)]
            : undefined;
      if (!ex || !ex.workSets[setIdx]) return prev;
      if (patch.weight != null) {
        if (patch.weight < 0 || patch.weight > 600) return prev;
        // База % ПМ — первый осмысленный сет (вес+%) ДО правки. Пересчитываем
        // проценты ВСЕХ подходов от неё, а не только правленого: иначе строка
        // показывает новый вес при старых % и ломает экспорт/валидацию.
        const anchor = pctAnchorOf(ex.workSets);
        const singlePct = editedSetPct(ex.workSets[setIdx], patch.weight);
        (ex.workSets[setIdx] as any).weight = patch.weight;
        if (anchor) {
          for (const ws of ex.workSets) {
            const pct = pctForEditedWeight(anchor, Number(ws.weight));
            if (pct != null) (ws as any).pct = pct;
          }
        } else if (singlePct != null) {
          (ex.workSets[setIdx] as any).pct = singlePct;
        }
        // ex.weight — максимум рабочих подходов, а не среднее: строка плана
        // заявляет верхнюю нагрузку упражнения (как её понимает спортсмен).
        const weights = ex.workSets.map((s) => Number(s.weight)).filter((v) => Number.isFinite(v));
        if (weights.length) ex.weight = Math.max(...weights);
      }
      if (patch.reps != null) (ex.workSets[setIdx] as any).reps = Math.max(1, Math.min(20, patch.reps));
      if (patch.rir != null) (ex.workSets[setIdx] as any).rir = Math.max(0, Math.min(5, patch.rir));
      if ((patch as any).distanceM != null)
        (ex.workSets[setIdx] as any).distanceM = Math.max(5, Math.min(100, (patch as any).distanceM));
      if ((patch as any).timeCapS != null)
        (ex.workSets[setIdx] as any).timeCapS = Math.max(10, Math.min(300, (patch as any).timeCapS));
      ex.sets = ex.workSets.length;
      recomputeWeekTotals(wk);
      // Карточки mock/заявок читают производные поля плана — пересобрать их
      // после правки сета, иначе показывают старые веса.
      const next = refreshStrengthSportDerived(copy);
      // Волна 21 (B-8): ручная правка делает снимок buildWarnings устаревшим.
      next.buildWarningsStale = true;
      return next;
    });
  };
  const moveEx = (wkIdx: number, day: number, exId: string, dir: -1 | 1, occurrence?: number) => {
    planEditDirty.current = true;
    setPlan((prev) => {
      if (!prev) return prev;
      const copy: StrengthSportPlan = JSON.parse(JSON.stringify(prev));
      const sess = copy.weeksData[wkIdx]?.sessions.find((s) => s.day === day);
      if (!sess) return prev;
      // Волна 18: occurrence — 0-based вхождение id в сессии; без него — первое (как раньше).
      const hitIdx: number[] = [];
      sess.exercises.forEach((e, i) => {
        if (e.id === exId) hitIdx.push(i);
      });
      const idx =
        occurrence == null
          ? (hitIdx[0] ?? -1)
          : Number.isInteger(Number(occurrence)) && Number(occurrence) >= 0
            ? (hitIdx[Number(occurrence)] ?? -1)
            : -1;
      if (idx < 0) return prev;
      const nIdx = idx + dir;
      if (nIdx < 0 || nIdx >= sess.exercises.length) return prev;
      const tmp = sess.exercises[idx];
      sess.exercises[idx] = sess.exercises[nIdx];
      sess.exercises[nIdx] = tmp;
      // Волна 21 (B-8): ручная перестановка делает снимок buildWarnings устаревшим.
      copy.buildWarningsStale = true;
      return copy;
    });
  };
  const exportToUserProgram = () => {
    if (!plan) return;
    if (demoBlocked) {
      setMsg('⚠ Подтвердите демо-веса — план на placeholder-базе');
      clearMsgLater(2400);
      return;
    }
    // Каноническая модель UserProgram собирается в движке (юнит-тест без React):
    // раньше объект был «своей» формы, `isUserProgramShape` его отвергал, запись в
    // библиотеку не происходила вообще, а UI рапортовал успех.
    const prog = buildUserProgramFromStrengthPlan(plan);
    if (!prog) {
      setMsg('⚠ В плане нет тренировочных дней — сохранять нечего');
      clearMsgLater(2600);
      return;
    }
    const saved = trySaveUserProgram(prog);
    if (!saved.ok) {
      setMsg(
        saved.reason === 'invalid'
          ? '⚠ Не сохранено: программа в неверном формате'
          : '⚠ Не сохранено: нет места в хранилище',
      );
      clearMsgLater(2500);
    } else {
      setMsg('✦ Экспортировано в библиотеку');
      clearMsgLater(2200);
    }
    try {
      localStorage.setItem('he_last_strength_program', JSON.stringify(prog));
    } catch {}
    void copyText(JSON.stringify(prog, null, 2)).then((copied) => {
      if (!copied && saved.ok) {
        setMsg('✦ Экспортировано в библиотеку · ⚠ JSON не скопирован в буфер');
        clearMsgLater(2600);
      }
    });
  };

  const handleMedleyChange = (id: string, patch: { distanceM?: number; timeCapS?: number }) => {
    if (!plan) return;
    // Считаем обновлённый план вне updater (StrictMode зовёт updater дважды) и
    // сохраняем до setPlan: при отказе хранилища UI не показывает несохранённое.
    let refreshed: StrengthSportPlan | null = null;
    let nextPreview: { id: string; label: string; distanceM: number; timeCapS: number }[] | null = null;
    let nextTouchedOut: Record<string, { distanceM?: boolean; timeCapS?: boolean }> | null = null;
    try {
      const copy: any = JSON.parse(JSON.stringify(plan));
      const contestIds = contestMedleyImplementIds(copy.inputSnapshot);
      let matchedEx: any = null;
      for (const wk of copy.weeksData || []) {
        for (const sess of (wk.sessions || []).filter((s: any) => s?.sessionTag === 'event_day')) {
          for (const ex of (sess.exercises || []).filter((e: any) => e?.id === id)) {
            applyMedleyPreviewLabel(ex, patch.distanceM, patch.timeCapS);
            if (!matchedEx) matchedEx = ex;
          }
          // Комментарий медли пересчитываем по ФАКТИЧЕСКИМ workSets всей группы сессии
          // (сумма дистанций, max cap, имена через →), а не regex-заменой одного поля.
          recomputeMedleyComment(sess.exercises || [], contestIds);
        }
      }
      // Per-row состояние хука: правка после сборки должна попасть в повторную сборку.
      let foundRow = false;
      let rows = medleyPreview.map((e) => {
        if (e.id !== id) return e;
        foundRow = true;
        return {
          ...e,
          ...(patch.distanceM != null ? { distanceM: patch.distanceM } : {}),
          ...(patch.timeCapS != null ? { timeCapS: patch.timeCapS } : {}),
        };
      });
      if (!foundRow) {
        const ws0 = matchedEx?.workSets?.[0] || {};
        const dist = patch.distanceM ?? (Number(ws0.distanceM) || 0);
        const cap = patch.timeCapS ?? (Number(ws0.timeCapS) || 60);
        rows.push({ id, label: matchedEx?.name || id, distanceM: dist, timeCapS: cap });
      }
      // Порядок строк — как в PlanView (event_day: carries 0..2, stone 0..1): первый
      // carry/medleyPreview соответствует первому слайдеру плана, а не дефолтному порядку.
      try {
        const eventDay = copy.weeksData?.[0]?.sessions?.find((s: any) => s?.sessionTag === 'event_day');
        if (eventDay && Array.isArray(eventDay.exercises)) {
          const stoneIds = ['atlas_stone_load', 'sandbag_load', 'stone_lift', 'sandbag_shoulder', 'keg_toss'];
          const planOrderIds = [
            ...eventDay.exercises
              .filter((e: any) => e && MEDLEY_CARRY_IDS.includes(e.id))
              .slice(0, 2)
              .map((e: any) => String(e.id)),
            ...eventDay.exercises
              .filter((e: any) => e && stoneIds.includes(e.id))
              .slice(0, 1)
              .map((e: any) => String(e.id)),
          ];
          if (planOrderIds.length) {
            const byId = new Map(rows.map((e) => [e.id, e]));
            const ordered: typeof rows = [];
            for (const pid of planOrderIds) {
              const row = byId.get(pid);
              if (row) {
                ordered.push(row);
                byId.delete(pid);
              }
            }
            for (const r of rows) {
              if (byId.has(r.id)) {
                ordered.push(r);
                byId.delete(r.id);
              }
            }
            rows = ordered;
          }
        }
      } catch {
        /* порядок не критичен — оставляем строки как есть */
      }
      nextPreview = rows;
      const nextTouched: Record<string, { distanceM?: boolean; timeCapS?: boolean }> = {
        ...(medleyTouched || {}),
        [id]: {
          ...(medleyTouched?.[id] || {}),
          ...(patch.distanceM != null ? { distanceM: true } : {}),
          ...(patch.timeCapS != null ? { timeCapS: true } : {}),
        },
      };
      nextTouchedOut = nextTouched;
      // В снапшот пишем только реально переопределённые строки/поля (без дефолтов
      // и без legacy medleyPreview — иначе reload превращал бы дефолты в «правки»).
      const medleyEvents = rows
        .map((row) => {
          const t = nextTouched[row.id];
          if (!t || (!t.distanceM && !t.timeCapS)) return null;
          return {
            id: row.id,
            ...(t.distanceM ? { distanceM: row.distanceM } : {}),
            ...(t.timeCapS ? { timeCapS: row.timeCapS } : {}),
          };
        })
        .filter((r): r is { id: string; distanceM?: number; timeCapS?: number } => !!r);
      const snapPrev: any =
        copy.inputSnapshot && typeof copy.inputSnapshot === 'object' && !Array.isArray(copy.inputSnapshot)
          ? { ...copy.inputSnapshot }
          : {};
      delete snapPrev.medleyPreview;
      if (medleyEvents.length) snapPrev.medleyEvents = medleyEvents;
      else delete snapPrev.medleyEvents;
      copy.inputSnapshot = snapPrev;
      refreshed = refreshStrengthSportDerived(copy) as StrengthSportPlan;
    } catch {
      setMsg('⚠ Правка не сохранена');
      clearMsgLater(2400);
      return;
    }
    if (!refreshed) return;
    // Волна 21 (B-8): ручная правка медли делает снимок buildWarnings устаревшим.
    refreshed.buildWarningsStale = true;
    const ok = saveStrengthSportPlan(refreshed);
    if (!ok) {
      setMsg('⚠ Правка не сохранена (квота)');
      clearMsgLater(2400);
      return;
    }
    planEditDirty.current = true;
    setPlan(refreshed);
    if (nextPreview) {
      medleyPreviewRef.current = nextPreview;
      setMedleyPreview(nextPreview);
    }
    if (nextTouchedOut) setMedleyTouched(nextTouchedOut);
  };

  /** Минимальный зазор между стартами сезона: 6 нед блока + переход (как в мультистарте). */
  const seasonMeetMinGapDays = 6 * 7 + Math.max(1, Math.min(4, seasonTransWeeks)) * 7;
  /** Общая проверка дат стартов (мультистарт и «Сезон 2 пика»): пересечение/минимальный зазор. */
  const seasonMeetDatesError = (dates: string[]): string | null => {
    const sorted = Array.from(new Set(dates.filter((s) => isIsoDate(s)))).sort();
    for (let i = 1; i < sorted.length; i++) {
      const prev = parseLocalIsoDate(sorted[i - 1]);
      const next = parseLocalIsoDate(sorted[i]);
      if (!prev || !next) continue;
      const diff = Math.round((next.getTime() - prev.getTime()) / 86400000);
      if (diff < seasonMeetMinGapDays) {
        return (
          '⚠ Даты стартов пересекаются: минимум ' +
          seasonMeetMinGapDays +
          ' дн между стартами (6 нед блока + переход ' +
          seasonTransWeeks +
          ' нед)'
        );
      }
    }
    return null;
  };

  /** P1 (ревью): единый набор полей профиля/готовности для альтернативных путей сборки
   * (сезон 2 пика, мультистарт, год из циклов, сезон PRO): исключения, предпочтения,
   * готовность, ПЭД-контекст без доз — те же, что у основной сборки. */
  const ssProfileSafetyPatch = () => ({
    excludedExercises: excludedExercises.length ? [...excludedExercises] : undefined,
    favoriteExercises: favoriteExercises.length ? [...favoriteExercises] : undefined,
    allowExotic: allowExotic || undefined,
    avoidAxialLoad: avoidAxialLoad || undefined,
    tireFixedMass: tireFixedMass || undefined,
    bodyweightCapability: bodyweightCapabilityForInput(bodyweightCapability),
    ...(sessionDurationCapMin != null &&
    Number.isFinite(Number(sessionDurationCapMin)) &&
    Number(sessionDurationCapMin) > 0
      ? { sessionDurationCapMin: Math.round(Number(sessionDurationCapMin)) }
      : {}),
    checkinScore: savedCheckinScore ?? undefined,
    readinessSafety: buildReadinessSafetySS(),
    hrvZone: (hrv as any)?.zone || undefined,
    ...(pedPhase !== 'unknown' || pedContested ? { pedContext: { phase: pedPhase, contested: pedContested } } : {}),
    ...(pedSubstances.length ? { peds: pedSubstances } : {}),
  });

  const handleBuildSeason = () => {
    try {
      if (!plan) {
        setMsg('⛔ Сначала соберите план — сезон строится от текущего блока');
        clearMsgLater(2400);
        return;
      }
      // P0-6: «Сезон 2 пика» строит второй блок mode:'strongman' — для ТА он подмешивал бы стронг.
      if (plan.mode !== 'strongman') {
        setMsg(
          '⛔ «Сезон 2 пика» доступен только для стронга — для ТА используйте «Год из циклов» / «Профессиональный сезон»',
        );
        clearMsgLater(3000);
        return;
      }
      if (competitionDate && !isIsoDate(competitionDate)) {
        setMsg('⚠ Дата пика некорректна (ожидается YYYY-MM-DD)');
        clearMsgLater(3000);
        return;
      }
      if (meet2Date && !isIsoDate(meet2Date)) {
        setMsg('⚠ Дата 2-го старта некорректна (ожидается YYYY-MM-DD)');
        clearMsgLater(3000);
        return;
      }
      const d1 = isIsoDate(competitionDate) ? competitionDate : localIsoDate(new Date(Date.now() + 60 * 86400000));
      const base1 = parseLocalIsoDate(d1);
      const plus150 = base1 ? new Date(base1.getTime()) : new Date(Date.now() + 60 * 86400000);
      plus150.setDate(plus150.getDate() + 150);
      const d2 = isIsoDate(meet2Date) ? meet2Date : localIsoDate(plus150);
      // Даты стартов: второй позже первого и не ближе минимального зазора
      // (те же 6 нед блока + переход, что в мультистарте).
      if (d2 <= d1) {
        setMsg('⚠ Даты стартов пересекаются: дата 2-го старта должна быть позже даты пика');
        clearMsgLater(3400);
        return;
      }
      const meetDatesErr = seasonMeetDatesError([d1, d2]);
      if (meetDatesErr) {
        setMsg(meetDatesErr);
        clearMsgLater(3400);
        return;
      }
      // Второй блок строится назад от даты 2-го старта (последняя неделя подходит к d2).
      const rawStart2 = minusDays(d2, 6 * 7 - 1);
      const start2 = rawStart2;
      const raw2 = buildStrengthSportPlan({
        mode: 'strongman',
        goal: 'peaking',
        level,
        weeks: 6,
        daysPerWeek: days,
        workMax,
        focus,
        methodology,
        dupMode,
        intensityTech,
        volumeWavePct,
        outsideLoad: outsideEnabled ? outside : null,
        equipment,
        injuries,
        mobilityRestrictions: mobility as any,
        sex,
        bodyweight,
        age,
        beginnerReadiness: beginnerReadiness && Object.keys(beginnerReadiness).length ? beginnerReadiness : undefined,
        femaleScreen: femaleScreen && Object.keys(femaleScreen).length ? femaleScreen : undefined,
        femalePhaseMode,
        femaleCycleStartDate: femaleCycleStart || undefined,
        femaleCycleLengthDays: femaleCycleLen,
        femaleLutealVolumePct: femaleLutealPct,
        femaleSymptomVolumePct: femaleSymptomPct || undefined,
        mastersVolumePct: mastersVolPct || undefined,
        volumeWaveScope,
        volumeWaveByLift: waveMode === 'byLift' ? waveByLift : undefined,
        wlCategoryKg: wlCategoryKg || undefined,
        entryTotalKg: Number(entryTotalKg) > 0 ? Number(entryTotalKg) : undefined,
        attemptsFromForecast: attemptsFromForecast || undefined,
        competitionDate: d2,
        startDate: start2,
        weightCutKg: Number(weightCutKg) > 0 ? Number(weightCutKg) : undefined,
        sessionTime,
        acwr: acwr as any,
        weakPoints: weakPoints.length ? weakPoints : undefined,
        contest,
        contestStrategy,
        ...ssProfileSafetyPatch(),
      } as any);
      const p2 = finalizeStrengthSportPlan(raw2);
      const ann2 = buildAnnualMultiPeak([plan, p2], {
        competitions: [{ date: d1 }, { date: d2 }],
        gppWeeks: seasonGppWeeks,
        transitionWeeks: seasonTransWeeks,
      });
      // Сначала сохраняем SS-год; мост в общий год — только после успешной записи.
      const saved = annualSavedNow(ann2);
      if (!saved) {
        setMsg('⚠ Год не сохранён — нет места в хранилище (сезон 2 пика пропадёт при перезагрузке)');
        clearMsgLater(4200);
        return;
      }
      setAnnual(ann2);
      let sync: { ok: boolean; note?: string };
      try {
        sync = syncStrengthAnnualToGeneral(ann2);
      } catch (e) {
        sync = { ok: false, note: e instanceof Error ? e.message : String(e) };
      }
      setMsg(
        sync.ok
          ? `✦ Сезон 2 пика собран (GPP ${seasonGppWeeks}н · переход ${seasonTransWeeks}н)${sync.note ? ` · ${sync.note}` : ''}`
          : `⚠ Сезон 2 пика собран, но не синхронизирован с общим планом: ${sync.note || 'неизвестно'}`,
      );
      clearMsgLater(sync.ok ? 2400 : 4200);
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      try {
        console.warn('[SS season]', m);
      } catch {}
      setMsg(`⛔ Сезон не собран: ${m}`);
      clearMsgLater(3400);
    }
  };

  // P1-3: мультистарт 2–3 стартов — сезон из GPP + пиковых блоков с датами стартов.
  const handleBuildMultiMeet = () => {
    try {
      if (!plan) {
        setMsg('⛔ Сначала соберите план — мультистарт строится от текущего блока');
        clearMsgLater(2400);
        return;
      }
      const dates = Array.from(
        new Set([competitionDate, meet2Date, meet3Date].map((s) => String(s || '').trim()).filter((s) => isIsoDate(s))),
      ).sort();
      if (dates.length < 2) {
        setMsg('⚠ Укажите дату 2-го старта (YYYY-MM-DD)');
        clearMsgLater(2400);
        return;
      }
      const datesErr = seasonMeetDatesError(dates);
      if (datesErr) {
        setMsg(datesErr);
        clearMsgLater(3400);
        return;
      }
      let checkinScore: number | null = null;
      try {
        const l = loadCheckins();
        if (l.length) {
          const last = l[l.length - 1];
          checkinScore = scoreCheckin({
            eventFatigue: last.eventFatigue,
            grip: last.grip,
            back: last.back,
            sleep: last.sleep,
            appetite: last.appetite,
          }).score;
        }
      } catch {}
      // Последняя неделя (6) подходит к дате старта: блок начинается за 41 день до старта
      // (6 недель минус 1 день до даты старта).
      const plans = dates.map((date) => {
        const blockStart = minusDays(date, 6 * 7 - 1);
        const built = buildStrengthSportPlan({
          mode: plan.mode,
          goal: 'peaking',
          level,
          weeks: 6,
          daysPerWeek: days,
          workMax,
          focus,
          methodology,
          dupMode,
          intensityTech,
          volumeWavePct,
          outsideLoad: outsideEnabled ? outside : null,
          equipment,
          injuries,
          mobilityRestrictions: mobility as any,
          sex,
          bodyweight,
          age,
          beginnerReadiness: beginnerReadiness && Object.keys(beginnerReadiness).length ? beginnerReadiness : undefined,
          femaleScreen: femaleScreen && Object.keys(femaleScreen).length ? femaleScreen : undefined,
          femalePhaseMode,
          femaleCycleStartDate: femaleCycleStart || undefined,
          femaleCycleLengthDays: femaleCycleLen,
          femaleLutealVolumePct: femaleLutealPct,
          femaleSymptomVolumePct: femaleSymptomPct || undefined,
          mastersVolumePct: mastersVolPct || undefined,
          volumeWaveScope,
          volumeWaveByLift: waveMode === 'byLift' ? waveByLift : undefined,
          wlCategoryKg: wlCategoryKg || undefined,
          entryTotalKg: Number(entryTotalKg) > 0 ? Number(entryTotalKg) : undefined,
          attemptsFromForecast: attemptsFromForecast || undefined,
          competitionDate: date,
          startDate: blockStart,
          weightCutKg: Number(weightCutKg) > 0 ? Number(weightCutKg) : undefined,
          sessionTime,
          acwr: acwr as any,
          weakPoints: weakPoints.length ? weakPoints : undefined,
          contest: plan.mode === 'strongman' ? contest : undefined,
          contestStrategy,
          ...ssProfileSafetyPatch(),
        } as any);
        return finalizeStrengthSportPlan(built);
      });
      const ann = buildAnnualMultiPeak(plans, {
        competitions: dates.map((date) => ({ date })),
        gppWeeks: seasonGppWeeks,
        transitionWeeks: seasonTransWeeks,
      });
      // Сначала сохраняем SS-год; мост в общий год — только после успешной записи.
      const saved = annualSavedNow(ann);
      if (!saved) {
        setMsg('⚠ Год не сохранён — нет места в хранилище (мультистарт пропадёт при перезагрузке)');
        clearMsgLater(4200);
        return;
      }
      setAnnual(ann);
      let sync: { ok: boolean; note?: string };
      try {
        sync = syncStrengthAnnualToGeneral(ann);
      } catch (e) {
        sync = { ok: false, note: e instanceof Error ? e.message : String(e) };
      }
      setMsg(
        sync.ok
          ? `✦ Мультистарт собран: ${dates.length} старта · ${ann.totalWeeks} нед (GPP ${seasonGppWeeks}н · переход ${seasonTransWeeks}н)${sync.note ? ` · ${sync.note}` : ''}`
          : `⚠ Мультистарт собран, но не синхронизирован с общим планом: ${sync.note || 'неизвестно'}`,
      );
      clearMsgLater(sync.ok ? 2400 : 4200);
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      try {
        console.warn('[SS multi-meet]', m);
      } catch {}
      setMsg(`⛔ Мультистарт не собран: ${m}`);
      clearMsgLater(3400);
    }
  };

  // P1-9: экспорт плана в JSON-файл через core/apk-share (native — Documents+Share).
  const handleExportJson = async () => {
    if (!plan) return;
    try {
      const json = exportPlanJson(plan);
      const out = await saveTextFileApk(`strength-plan-${plan.id}.json`, json, 'application/json');
      setMsg(out === 'failed' ? '⚠ JSON не сохранён' : 'JSON сохранён');
    } catch {
      setMsg('⚠ JSON не сохранён');
    }
    clearMsgLater(2200);
  };

  // P1-9: импорт плана JSON/CSV из файла → setPlan + сохранение.
  const handleImportPlanFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    try {
      let text = '';
      if (typeof (file as any).text === 'function') {
        text = await (file as any).text();
      } else {
        text = await new Promise<string>((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve(String(fr.result || ''));
          fr.onerror = () => reject(fr.error || new Error('read failed'));
          fr.readAsText(file);
        });
      }
      const name = String(file.name || '');
      const isCsv =
        /\.csv$/i.test(name) ||
        !String(text || '')
          .trim()
          .startsWith('{');
      const res = isCsv ? importPlanCsv(text, { mode: (plan?.mode ?? mode) as any }) : importPlanJson(text);
      if (res.ok) {
        setPlan(res.plan);
        const saved = saveStrengthSportPlan(res.plan);
        // Импортированный план синхронизирует мастер (mode/ПМ/снапшот), а не только план-вью.
        try {
          applyPlanSnapshot(res.plan);
        } catch {}
        if (res.warnings?.length) {
          try {
            console.info('[SS import]', res.warnings.join(' | '));
          } catch {}
        }
        const warnNote = res.warnings?.length ? ` · ⚠ ${res.warnings.join('; ')}` : '';
        setMsg(saved ? `План импортирован${warnNote}` : `⚠ Импортирован, но не сохранён${warnNote}`);
        setStep('plan');
      } else {
        setMsg('⚠ ' + (res.error.startsWith('Импорт') ? res.error : 'Импорт: ' + res.error));
      }
    } catch (err) {
      const m = err instanceof Error ? err.message : String(err);
      setMsg('⚠ Импорт: ' + m);
    }
    clearMsgLater(3200);
    try {
      input.value = '';
    } catch {}
  };

  // P1-9: «пакет тренеру» — печать HTML с блоком заявок через core/apk-share.
  const handleCoachPackage = async () => {
    if (demoBlocked) {
      setMsg('⚠ Подтвердите демо-веса — план на placeholder-базе');
      clearMsgLater(2400);
      return;
    }
    if (!plan) return;
    try {
      const html = buildCoachPackageHtml(plan);
      const out = await printHtmlApk(html, `coach-package-${plan.id}.html`, buildStrengthDigestWithHash(plan));
      setMsg(
        out === 'failed'
          ? '⚠ Не удалось открыть пакет тренеру'
          : out === 'saved'
            ? 'Пакет тренеру готов к печати'
            : shareOutcomeLabel(out),
      );
    } catch {
      setMsg('⚠ Не удалось открыть пакет тренеру');
    }
    clearMsgLater(2400);
  };

  const handleBuildAnnualFromCycles = () => {
    try {
      const avail = rankedCycles.filter((r) => !r.blocked);
      const picked =
        annualCycleSel && annualCycleSel.length
          ? annualCycleSel.filter((id) => avail.some((r) => r.cycle.meta.id === id))
          : avail.slice(0, 3).map((r) => r.cycle.meta.id);
      if (!picked.length) {
        setMsg('⚠ Нет доступных циклов');
        clearMsgLater(1800);
        return;
      }
      const base: any = {
        mode,
        goal,
        level,
        workMax,
        equipment,
        injuries,
        mobilityRestrictions: mobility,
        sex,
        bodyweight,
        age,
        cycleConsent,
        methodology,
        dupMode,
        intensityTech,
        outsideLoad: outsideEnabled ? outside : null,
        acwr: acwr as any,
        weakPoints: weakPoints.length ? weakPoints : undefined,
        contest: mode === 'strongman' ? contest : undefined,
        contestStrategy: mode === 'strongman' ? contestStrategy : undefined,
        startDate,
        ...ssProfileSafetyPatch(),
      };
      // Overlay читает UI (движок детерминирован: одинаковый вход → одинаковый год).
      let annualOverlay = null as ReturnType<typeof loadTAAnnualOverlay> | null;
      let annualOverlaySM = null as ReturnType<typeof loadSMAnnualOverlay> | null;
      try {
        annualOverlay = loadTAAnnualOverlay();
        annualOverlaySM = loadSMAnnualOverlay();
      } catch {
        /* storage недоступен — год без overlay */
      }
      const ann3 = buildAnnualFromSSCycles(picked, base, {
        cycleMode,
        competitionDate: competitionDate || undefined,
        taperWeeks,
        annualOverlay,
        annualOverlaySM,
      });
      const saved = annualSavedNow(ann3);
      if (!saved) {
        setMsg('⚠ Год из циклов собран, но НЕ сохранён (нет места в хранилище) — пропадёт при перезагрузке');
        clearMsgLater(4600);
        return;
      }
      setAnnual(ann3);
      // Исключение моста после успешного setAnnual не должно выглядеть как «год не собран» (⛔).
      let sync: { ok: boolean; note?: string };
      try {
        sync = syncStrengthAnnualToGeneral(ann3);
      } catch (syncErr) {
        sync = { ok: false, note: syncErr instanceof Error ? syncErr.message : String(syncErr) };
      }
      setMsg(
        sync.ok
          ? `✦ Год из циклов: ${ruCount(picked.length, RU_BLOCKS)} (${ann3.totalWeeks}нед)${sync.note ? ` · ${sync.note}` : ''}`
          : `⚠ Год собран, но не синхронизирован с общим планом: ${sync.note || 'неизвестно'}`,
      );
      clearMsgLater(sync.ok ? 2200 : 3800);
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      try {
        console.warn('[SS annual-from-cycles]', m);
      } catch {}
      setMsg(`⛔ ${m}`);
      clearMsgLater(4600);
    }
  };

  const seasonModeLabel =
    mode === 'weightlifting' ? 'Тяжёлая атлетика' : mode === 'strongman' ? 'Силовой экстрим' : 'Гибрид';
  /** Единый вход сезона: планировщик, скорость «рассчитать/собрать» и stale-детект. */
  const seasonInputNow = React.useMemo(
    () => ({
      mode: mode as any,
      level,
      daysPerWeek: days,
      // Горизонт сезона: max(слайдер мезоцикла 2–16, явный горизонт 8–52).
      // Меньше мезоцикла сезон не строим — иначе «сезон 8» собирался бы при
      // 16-недельном мезоцикле.
      weeks: Math.max(weeks, seasonHorizon ?? 0),
      blockWeeks: seasonBlockWeeks || undefined,
      goal,
      competitionDate: competitionDate || undefined,
      startDate,
      equipment,
      age,
      presetId: seasonPresetId || undefined,
      cycleConsent,
      weakPoints: weakPoints.length ? (weakPoints as any) : undefined,
    }),
    [
      mode,
      level,
      days,
      weeks,
      seasonHorizon,
      seasonBlockWeeks,
      goal,
      competitionDate,
      equipment,
      age,
      seasonPresetId,
      cycleConsent,
      weakPoints,
    ],
  );
  const seasonSigNow = React.useMemo(() => {
    try {
      return seasonInputSignature(seasonInputNow);
    } catch {
      return '';
    }
  }, [seasonInputNow]);

  /** PRO-волна: единый вход сборки сезона (тот же набор полей, что «Год из циклов»). */
  const ssSeasonBase = (): any => ({
    mode,
    goal,
    level,
    workMax,
    equipment,
    injuries,
    mobilityRestrictions: mobility,
    sex,
    bodyweight,
    age,
    cycleConsent,
    methodology,
    dupMode,
    intensityTech,
    outsideLoad: outsideEnabled ? outside : null,
    acwr: acwr as any,
    weakPoints: weakPoints.length ? weakPoints : undefined,
    contest: mode === 'strongman' ? contest : undefined,
    contestStrategy: mode === 'strongman' ? contestStrategy : undefined,
    startDate,
    ...ssProfileSafetyPatch(),
  });

  /** Рассчитать сезон (фазы → циклы) без записи — превью для пользователя. */
  const handleRecommendSeason = () => {
    try {
      // Пересчёт идёт от текущего горизонта сезона (контрол 4-52 или слайдер
      // мезоцикла); сам горизонт не сбрасываем — им управляет пользователь.
      const season = recommendSeasonPlan(seasonInputNow);
      setSeasonPlan(season);
      const saved = saveSeasonPlan(season);
      setMsg(
        saved
          ? `🧭 Сезон рассчитан: ${ruCount(season.blocks.length, RU_BLOCKS)} · ${season.totalWeeks} нед`
          : `🧭 Сезон рассчитан: ${ruCount(season.blocks.length, RU_BLOCKS)} · ${season.totalWeeks} нед · ⚠ НЕ сохранён (нет места в хранилище)`,
      );
      clearMsgLater(saved ? 2400 : 4200);
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setMsg(`⛔ ${m}`);
      clearMsgLater(4600);
    }
  };

  /**
   * Расширить горизонт до фактической длины сезона (24 → 26 нед).
   *
   * Блоки НЕ пересобираются (`widenSeasonHorizon`): повторный `recommendSeasonPlan`
   * с неделями = totalWeeks подбирал бы циклы заново и дрейфовал (22 → 24 → 24),
   * то есть кнопка меняла бы сам сезон, а не горизонт. Горизонт мастера
   * синхронизируется с фактической длиной, чтобы вход сезона и stale-детект
   * оставались согласованными.
   */
  const handleExtendSeason = () => {
    const target = seasonExtendTarget(seasonPlan);
    if (!seasonPlan || target == null) return;
    try {
      const prevHorizon = seasonPlan.requestedWeeks;
      const widened = widenSeasonHorizon(seasonPlan);
      if (!widened) return;
      // Горизонт сезона — отдельный стейт: слайдер мезоцикла (2–16) не трогаем.
      setSeasonHorizon(target);
      const next = { ...widened, inputSig: seasonInputSignature({ ...seasonInputNow, weeks: target }) };
      setSeasonPlan(next);
      const saved = saveSeasonPlan(next);
      setMsg(
        saved
          ? `🧭 Горизонт расширен: ${prevHorizon} → ${next.totalWeeks} нед`
          : `🧭 Горизонт расширен: ${prevHorizon} → ${next.totalWeeks} нед · ⚠ НЕ сохранён (нет места в хранилище)`,
      );
      clearMsgLater(saved ? 2400 : 4200);
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setMsg(`⛔ ${m}`);
      clearMsgLater(4600);
    }
  };

  /** Собрать сезон: AnnualSS с кросс-мезо прогрессией ПМ + методическая валидация. */
  // Сезон устарел, если сигнатура входа не совпадает (или её нет у старого персиста):
  // сборка устаревшего сезона заблокирована до «Рассчитать сезон».
  const seasonStale = !!seasonPlan && !!seasonSigNow && seasonPlan.inputSig !== seasonSigNow;
  const handleBuildSeasonPro = () => {
    try {
      if (seasonStale) {
        setMsg('⛔ Параметры изменились — нажмите «Рассчитать сезон», чтобы обновить сезон перед сборкой');
        clearMsgLater(3600);
        return;
      }
      const season = seasonPlan || recommendSeasonPlan(seasonInputNow);
      const v = validateSeasonPeriodization(season);
      const ann = buildSeasonPlan(season, { ...ssSeasonBase(), weeks: season.totalWeeks } as StrengthSportInput, {
        cycleMode,
        competitionDate: competitionDate || undefined,
        taperWeeks,
      });
      const annualSaved = annualSavedNow(ann);
      if (annualSaved) setAnnual(ann);
      const seasonSaved = saveSeasonPlan(season);
      // Мост в общий год имеет смысл только когда SS-год реально записан.
      let sync: { ok: boolean; note?: string };
      if (annualSaved) {
        try {
          sync = syncStrengthAnnualToGeneral(ann);
        } catch (syncErr) {
          sync = { ok: false, note: syncErr instanceof Error ? syncErr.message : String(syncErr) };
        }
      } else {
        sync = { ok: false, note: 'год не сохранён' };
      }
      setSeasonPlan(season);
      const saveProblems: string[] = [];
      if (!annualSaved) saveProblems.push('год');
      if (!seasonSaved) saveProblems.push('сезон-план');
      const saveNote = saveProblems.length
        ? ` · ⚠ НЕ сохранено: ${saveProblems.join(', ')} (нет места в хранилище)`
        : '';
      setMsg(
        `✦ Сезон собран: ${ruCount(ann.blocks.length, RU_BLOCKS)} · ${ann.totalWeeks} нед${v.warnings.length ? ` · ⚠ ${v.warnings.length}` : ''}${sync.ok ? (sync.note ? ` · ${sync.note}` : '') : ` · ⚠ ${sync.note || 'не синхронизирован с общим планом'}`}${saveNote}`,
      );
      clearMsgLater(!sync.ok || v.warnings.length || saveProblems.length ? 4200 : 3200);
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      try {
        console.warn('[SS season-pro]', m);
      } catch {}
      setMsg(`⛔ ${m}`);
      clearMsgLater(4600);
    }
  };

  /** Копировать сводку сезона (для тренера/дневника). */
  const handleCopySeason = async () => {
    if (!seasonPlan) return;
    try {
      const txt = buildSeasonSummaryText(seasonPlan, {
        modeLabel: seasonModeLabel,
        competitionDate: competitionDate || undefined,
      });
      const ok = await copyText(txt);
      setMsg(ok ? '📋 Сводка сезона скопирована' : '⚠ Не удалось скопировать');
    } catch {
      setMsg('⚠ Не удалось скопировать');
    }
    clearMsgLater(2200);
  };

  /** Печать сводки сезона (HTML, XSS-esc внутри движка). */
  const handlePrintSeason = async () => {
    if (!seasonPlan) return;
    try {
      const html = buildSeasonPrintHtml(seasonPlan, {
        modeLabel: seasonModeLabel,
        competitionDate: competitionDate || undefined,
        startDate,
      });
      const summary = buildSeasonSummaryText(seasonPlan, {
        modeLabel: seasonModeLabel,
        competitionDate: competitionDate || undefined,
      });
      const out = await printHtmlApk(html, `ss-season-${localIsoDate()}.html`, summary);
      setMsg(
        out === 'failed'
          ? '⚠ Не удалось открыть печать'
          : out === 'saved'
            ? '🖨 Печать сезона готова'
            : shareOutcomeLabel(out),
      );
    } catch {
      setMsg('⚠ Не удалось открыть печать');
    }
    clearMsgLater(2400);
  };

  /** Календарь сезона .ics (блоки + соревнование). */
  const handleSeasonIcs = async () => {
    if (!seasonPlan) return;
    try {
      const ics = buildSeasonIcs(seasonPlan, {
        startDate,
        competitionDate: competitionDate || undefined,
        modeLabel: seasonModeLabel,
      });
      if (!ics) {
        setMsg('⚠ Нет даты старта для календаря');
        clearMsgLater(2400);
        return;
      }
      const out = await saveTextFileApk(`ss-season-${localIsoDate()}.ics`, ics, 'text/calendar;charset=utf-8');
      setMsg(out === 'failed' ? '⚠ Не удалось выгрузить календарь' : '📅 Календарь сезона выгружен');
    } catch {
      setMsg('⚠ Не удалось выгрузить календарь');
    }
    clearMsgLater(2400);
  };

  /** Год, собранный ИМЕННО из текущего плана сезона (сверка по циклам блоков) —
   *  только тогда кнопки «открыть блок» указывают на правильные планы. */
  const seasonAnnual = React.useMemo(() => {
    if (!annual || !seasonPlan) return null;
    if (!Array.isArray(annual.blocks) || annual.blocks.length !== seasonPlan.blocks.length) return null;
    for (let i = 0; i < annual.blocks.length; i++) {
      const cid = annual.blocks[i]?.plan?.inputSnapshot?.cycleId;
      if (cid && cid !== seasonPlan.blocks[i].cycleId) return null;
    }
    return annual;
  }, [annual, seasonPlan]);

  /**
   * Кнопка «расширить горизонт»: только когда сезон длиннее горизонта (≤52 нед),
   * сигнатура сезона не устарела (иначе расширение «мылило» бы stale-баннер)
   * и горизонт не задан календарём старта (там горизонт = недели до старта).
   */
  const seasonExtendTo =
    seasonPlan &&
    (!seasonPlan.inputSig || !seasonSigNow || seasonPlan.inputSig === seasonSigNow) &&
    !(competitionDate && startDate)
      ? seasonExtendTarget(seasonPlan)
      : null;
  /** Опции горизонта: текущее значение всегда видно, даже если оно не кратно 4. */
  const seasonHorizonOptions = React.useMemo(() => {
    const base = [8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52];
    const nums = seasonHorizon != null ? Array.from(new Set([...base, seasonHorizon])).sort((a, b) => a - b) : base;
    return [
      { id: 'auto', label: `Авто (${weeks} нед)`, desc: 'как слайдер мезоцикла' },
      ...nums.map((n) => ({ id: String(n), label: `${n} нед`, desc: n > 16 ? 'длинный сезон' : '' })),
    ];
  }, [seasonHorizon, weeks]);

  /** Открыть собранный блок сезона как активный план (замкнуть контур «сезон → план»). */
  const handleOpenSeasonBlock = (idx: number) => {
    try {
      const blk = seasonAnnual?.blocks?.[idx];
      if (!blk?.plan) {
        setMsg('⚠ Блок не собран — нажмите «Собрать сезон»');
        clearMsgLater(2400);
        return;
      }
      setPlan(blk.plan);
      const savedPlan = saveStrengthSportPlan(blk.plan);
      try {
        applyPlanSnapshot(blk.plan);
      } catch {}
      setMsg(
        savedPlan
          ? `📥 Открыт блок ${idx + 1}: ${blk.plan.weeks} нед · ${blk.plan.patternId}`
          : `⚠ Открыт блок ${idx + 1}, но НЕ сохранён (нет места в хранилище) — пропадёт при перезагрузке`,
      );
      setStep('plan');
    } catch {
      setMsg('⚠ Не удалось открыть блок');
    }
    clearMsgLater(2800);
  };

  // W4A: лента шагов строится по видимым шагам режима (quick 3 / normal 7 / pro 8),
  // а не фиксированным списком из 7. Подписи в «Быстром» — Старт/Сборка/План.
  const stepList: Step[] = visibleStepsForWorkMode(workMode);
  const stepIndex = Math.max(1, stepList.indexOf(step) + 1);
  const stepLabel = (s: Step): string => quickStepLabel(s, workMode);
  const nextVisibleStep = (s: Step): Step | null => {
    const i = stepList.indexOf(s);
    return i >= 0 && i + 1 < stepList.length ? stepList[i + 1] : null;
  };
  const prevVisibleStep = (s: Step): Step | null => {
    const i = stepList.indexOf(s);
    return i > 0 ? stepList[i - 1] : null;
  };
  const modeColor = mode === 'weightlifting' ? ACCENT : mode === 'strongman' ? ACCENT_STRONG : ACCENT_HYBRID;
  const modeGrad =
    mode === 'weightlifting'
      ? ACCENT_GRAD
      : mode === 'strongman'
        ? STRONG_GRAD
        : `linear-gradient(135deg, ${ACCENT_HYBRID}, #6366f1)`;
  // План без плана показывает CTA-пустышку со сборкой — лочим только качество.
  const needsPlan = (s: Step) => s === 'quality' && !plan;
  const exportLocked = !plan && !annual;

  const go = (s: Step) => {
    buzzStep();
    setStep(s);
  };
  const goStep = (s: string) => go(s as Step);
  // W3A-int: профиль для гейтов каталога из текущего состояния мастера (без выдуманных полей).
  const catalogGateProfile: StrengthSportGateProfile = React.useMemo(
    () => ({
      injuries,
      excludedExercises: excludedExercises.length ? excludedExercises : undefined,
      mobilityRestrictions: mobility,
      equipment,
      level,
      age,
      sex,
      cycleConsent,
      acwrZone: acwr?.zone ?? null,
      weightCutKg: Number(weightCutKg) > 0 ? Number(weightCutKg) : undefined,
      allowExotic: allowExotic || undefined,
      avoidAxialLoad: avoidAxialLoad || undefined,
    }),
    [
      injuries,
      excludedExercises,
      mobility,
      equipment,
      level,
      age,
      sex,
      cycleConsent,
      acwr,
      weightCutKg,
      allowExotic,
      avoidAxialLoad,
    ],
  );
  /** W3A-int: «Мои планы» — отдельный вид; «Назад» возвращает туда, откуда открыли. */
  const openSavedView = () => {
    if (entryPath !== 'saved') savedReturnRef.current = entryPath;
    setEntryPath('saved');
  };
  const closeSavedView = () => {
    setEntryPath(savedReturnRef.current || 'home');
  };
  /** W7B (TP-B-10): открыть каталог с запоминанием, куда вернуться (home / мастер). */
  const openCatalogFrom = (source: 'home' | 'builder') => {
    catalogReturnRef.current = source;
    setEntryPath('catalog');
  };
  const backToPaths = () => {
    setEntryPath('home');
    if (!plan) setStep('params');
  };
  /** W3A-int: «Адаптировать под себя» из каталога → мастер на шаге «Сплит» с выбранным циклом. */
  const handleCatalogAdapt = (item: StrengthSportProgramCatalogItem) => {
    if (item.runner !== 'ss-cycle' || !item.canBuild || !item.canAdapt) return;
    const nextCycleId = item.cycleId ?? item.id.replace(/^ss:/, '');
    const tpl = nextCycleId ? getSSCycleById(nextCycleId) : undefined;
    if (!tpl) return;
    setCycleId(nextCycleId);
    if (tpl.meta.mode !== mode) setMode(tpl.meta.mode as any);
    // P2 (ревью): кнопка «Адаптировать под себя» включает adapt (иначе кнопка молча
    // строила faithful); пользователь может переключить режим на шаге «Сплит».
    setCycleMode('adapt');
    if (Number.isFinite(item.weeks) && item.weeks > 0) setWeeks(item.weeks);
    if (Number.isFinite(item.sessionsPerWeek) && item.sessionsPerWeek > 0) setDays(item.sessionsPerWeek);
    setCatalogBasis({ cycleId: nextCycleId, title: item.title });
    setEntryPath('builder');
    setStep('split');
    setMsg(`Основа: «${item.title}» — режим adapt (можно переключить на шаге Сплит)`);
    clearMsgLater(4200);
  };
  const handleOpenPharma = () => {
    setMsg('💊 Раздел «Фарма» — вкладка «Фарма» на главной');
    clearMsgLater(2600);
  };
  /** W3A-int: загрузка плана из библиотеки (export-шаг и вид «Мои планы»). */
  const handleLibraryLoad = (loaded: StrengthSportPlan): boolean => {
    setPlan(loaded);
    const ok = saveStrengthSportPlan(loaded);
    try {
      applyPlanSnapshot(loaded, {
        weeks: Number(loaded.weeks),
        days: Number((loaded as any).weeksData?.[0]?.sessions?.length),
      });
    } catch {}
    setStep('plan');
    setEntryPath('builder');
    setMsg(ok ? 'План загружен из библиотеки' : '⚠ Загружен, но не сохранён (квота)');
    clearMsgLater(2400);
    return ok;
  };
  const handleLibraryDeleted = (id: string) => {
    // Удалён текущий план: убираем его из состояния, чтобы правки/эффект сохранения не «воскресили» его.
    if (!plan || plan.id !== id) return;
    planEditDirty.current = false;
    setPlan(null);
    setDemoAckId(null);
    try {
      if (readDemoAckKey() === id) localStorage.removeItem(SS_DEMO_ACK_KEY);
    } catch {}
    setHasSpecPrev(false);
    setHasSMSpecPrev(false);
    setExpandedWeek(0);
    try {
      sessionStorage.removeItem(SM_INJECT_PREV_KEY);
    } catch {}
  };
  /** Причина блокировки шага — показывается в шапке пилюли и во флеше,
   *  чтобы «не нажимается» не выглядело поломкой. */
  const stepLockReason = (s: string): string | null => {
    const st = s as Step;
    if (st === 'export' && exportLocked) return 'Сначала собери план или год';
    if (needsPlan(st)) return 'Сначала собери план';
    return null;
  };
  const stepDefs = stepList.map((id) => ({ id, label: stepLabel(id) }));
  const renderStepNav = () => (
    <div style={PLANNER_STEP_NAV_WRAP}>
      <PlannerStepNav
        dataNav="ss"
        steps={stepDefs}
        groups={stepGroupsForWorkMode(workMode)}
        active={step}
        onSelect={(id) => go(id as Step)}
        lockReason={stepLockReason}
        flash={setMsg}
      />
    </div>
  );
  const renderNavRow = (prev: Step | null, next: Step | null, nextLabel?: string) => (
    <div data-ss="wizard-nav" style={{ display: 'flex', gap: 8 }}>
      {prev && (
        <button type="button" onClick={() => go(prev)} style={{ ...T_BTN_GHOST, flex: 1 }}>
          ← Назад
        </button>
      )}
      {next && (
        <button type="button" onClick={() => go(next)} style={{ ...T_BTN, flex: 1.4 }}>
          {nextLabel || `Далее → ${stepLabel(next)}`}
        </button>
      )}
    </div>
  );

  /** Волна 5: «Начать заново» — сброс текущего плана/года/сезона (параметры и библиотека остаются). */
  const handleResetAll = () => {
    setPlan(null);
    setAnnual(null);
    setSeasonPlan(null);
    try {
      localStorage.removeItem('he_strength_sport_plan_v1');
    } catch {}
    try {
      localStorage.removeItem('he_strength_annual_v1');
    } catch {}
    try {
      clearSeasonPlan();
    } catch {}
    try {
      localStorage.removeItem('he_ss_prog_hash_v1');
    } catch {}
    try {
      localStorage.removeItem('he_strength_annual_sync_v1');
    } catch {}
    setResetAsk(false);
    setStep('params');
    setMsg('План и сезон сброшены — параметры сохранены');
    clearMsgLater(2400);
  };
  /**
   * Волна 6: quick-start пресеты параметров («заготовка, не рекомендация»).
   * Меняют только параметры плана (режим/цель/уровень/объём/методика/волна/цикл);
   * ПМ, даты, пол/возраст, травмы, оборудование, контест и время сессий не трогаются.
   */
  const applyQuickStart = (id: SSQuickStartId) => {
    const preset = SS_QUICK_STARTS.find((p) => p.id === id);
    if (!preset) return;
    const patch = buildSSQuickStartPatch(id);
    if (patch.mode) setMode(patch.mode);
    if (patch.goal) setGoal(patch.goal);
    if (patch.level) setLevel(patch.level);
    if (typeof patch.weeks === 'number') setWeeks(patch.weeks);
    if (typeof patch.days === 'number') setDays(patch.days);
    if (patch.methodology) setMethodology(patch.methodology);
    if (patch.dupMode) setDupMode(patch.dupMode);
    if (patch.intensityTech) setIntensityTech(patch.intensityTech);
    if (patch.volumeWaveScope) setVolumeWaveScope(patch.volumeWaveScope);
    if (patch.waveMode) setWaveMode(patch.waveMode);
    if (typeof patch.volumeWavePct === 'number') setVolumeWavePct(patch.volumeWavePct);
    if (patch.waveByLift) setWaveByLift({ ...patch.waveByLift });
    if (typeof patch.autoDeload === 'boolean') setAutoDeload(patch.autoDeload);
    if (typeof patch.conditioningDay === 'boolean') setConditioningDay(patch.conditioningDay);
    if (typeof patch.cycleId === 'string') setCycleId(patch.cycleId);
    setMsg(`⚡ Пресет «${preset.label}» применён — проверьте ПМ и дату`);
    clearMsgLater(2800);
  };
  /**
   * W4A: какие скрытые в целевом режиме поля отличаются от дефолтов — для баннера
   * «скрыто, но продолжает действовать» при понижении режима. Не сбрасывает значения:
   * они остаются в state и применяются при следующей сборке.
   */
  const hiddenNonDefaultFor = (target: StrengthSportWorkMode): string[] => {
    const out: string[] = [];
    const waveByLiftAny = Object.values(waveByLift || {}).some((v) => Number(v) > 0);
    if (target === 'quick' || target === 'normal') {
      if (methodology !== 'compound_first') {
        out.push(`порядок: ${methodology === 'pre_exhaust' ? 'предутомление' : 'постутомление'}`);
      }
      if (dupMode !== 'off') out.push(`DUP: ${dupMode === 'heavy_light' ? 'тяж/лёгк' : 'волна'}`);
      if (intensityTech !== 'none') out.push('кластеры');
      if (volumeWavePct > 0) out.push(`волна ±${volumeWavePct}%`);
      if (waveMode !== 'all' || waveByLiftAny) out.push('волна по лифтам');
      if (volumeWaveScope !== 'all') out.push('область волны');
      if (blockModel !== 'strong5') out.push(`блочная модель: ${blockModel}`);
      if (rpeCap !== 9.5) out.push(`RPE-кап ${rpeCap}`);
      if (deadliftGrip !== 'overhand') out.push(`хват: ${deadliftGrip}`);
      if (weightClass) out.push(`весовая категория: ${weightClass}`);
      if (taperWeeks !== 1) out.push(`тейпер: ${taperWeeks} нед`);
      if (cycleId && cycleMode !== 'faithful') out.push('цикл: adapt');
      if (outsideEnabled) out.push('вне зала учтено');
      if (femalePhaseMode !== 'off') out.push('женский фазовый режим');
      if (mastersVolPct > 0) out.push(`мастерс-объём −${mastersVolPct}%`);
      if (weightCutKg && Number(weightCutKg) > 0) out.push(`весогонка −${weightCutKg} кг`);
      if (Number(entryTotalKg) > 0) out.push(`entry total ${entryTotalKg} кг`);
    }
    if (target === 'quick') {
      if (conditioningDay === false) out.push('день ОФП выкл');
      if (autoDeload === false) out.push('авто-делод выкл');
      if (weakPoints.length > 0) out.push(`слабые точки (${weakPoints.length})`);
      if (excludedExercises.length > 0) out.push(`исключения (${excludedExercises.length})`);
      if (favoriteExercises.length > 0) out.push(`предпочтения (${favoriteExercises.length})`);
      if (sessionDurationCapMin != null) out.push(`лимит сессии ${sessionDurationCapMin} мин`);
      if (allowExotic) out.push('экзотические упражнения');
      if (avoidAxialLoad) out.push('избегать осевой нагрузки');
      if (tireFixedMass) out.push('покрышка: фиксированная масса');
      if (bodyweightCapability.pullUpsStrict || bodyweightCapability.dipsStrict) {
        out.push('своё тело: подтягивания/брусья');
      }
    }
    return out.filter(Boolean);
  };
  /** W4A: переключение режима — не сбрасывает шаг/черновик/план и не запускает сборку. */
  const handleSelectWorkMode = (raw: StrengthSportWorkMode) => {
    const next = normalizeSsWorkMode(raw);
    const prev = workMode;
    setQuickPresetAsk(null);
    const rank: Record<StrengthSportWorkMode, number> = { quick: 0, normal: 1, pro: 2 };
    if (next === 'pro') {
      setHiddenNotice(null);
    } else if (next !== prev && rank[next] < rank[prev]) {
      setHiddenNotice({ mode: next, fields: hiddenNonDefaultFor(next) });
    } else if (next !== prev) {
      setHiddenNotice(null);
    }
    setWorkMode(next);
    if (next !== prev) {
      setMsg(`Режим мастера: ${SS_WORK_MODE_LABELS_RU[next]} — введённые значения сохранены`);
      clearMsgLater(2200);
    }
  };
  /** Волна 5: deep-link в хабы тренировки (`training-open-tab` слушает TrainingScreen). */
  const openTrainingTab = (detail: string) => {
    try {
      window.dispatchEvent(new CustomEvent('training-open-tab', { detail }));
    } catch {}
  };
  // Волна 5: «Готовность к сборке» — чек-лист до сборки (не блокирует кнопку сборки).
  const readinessCycleRanked = cycleId ? rankedCycles.find((r) => r.cycle.meta.id === cycleId) : undefined;
  const readinessChecks =
    step === 'split'
      ? buildSSReadinessChecks({
          mode,
          workMax: workMax as any,
          userWorkMaxKeys,
          cycleId: cycleId || null,
          cycleBlocked: readinessCycleRanked?.blocked || null,
          cycleTitle:
            readinessCycleRanked?.cycle.meta.title || (cycleId ? getSSCycleById(cycleId)?.meta.title || null : null),
          startDate,
          competitionDate,
          hasContest: !!(contest && Array.isArray((contest as any).events) && (contest as any).events.length > 0),
          safety: painSafety,
          pedSubstancesCount: pedSubstances.length,
          hasLabMultiplier: false,
        })
      : [];
  /** Волна 6: autofix готовности — сброс цикла или даты пика (честные действия без выдуманных значений). */
  const handleReadinessFix = (fix: { id: SSSReadinessFixId; label: string }) => {
    const res = applySSReadinessFix(
      {
        mode,
        workMax: workMax as any,
        userWorkMaxKeys,
        cycleId: cycleId || null,
        cycleBlocked: readinessCycleRanked?.blocked || null,
        cycleTitle:
          readinessCycleRanked?.cycle.meta.title || (cycleId ? getSSCycleById(cycleId)?.meta.title || null : null),
        startDate,
        competitionDate,
        hasContest: !!(contest && Array.isArray((contest as any).events) && (contest as any).events.length > 0),
      },
      fix.id,
    );
    if (res.ok) {
      if (res.patch.cycleId !== undefined) setCycleId(res.patch.cycleId);
      if (res.patch.competitionDate !== undefined) setCompetitionDate(res.patch.competitionDate);
      setMsg('✓ ' + res.text);
    } else {
      setMsg('⚠ ' + res.text);
    }
    clearMsgLater(2400);
  };
  /** Волна 16: применить профиль зала (набор оборудования) к текущему инвентарю. */
  const applyGymProfile = (profile: SSGymProfile) => {
    const nextEquipment = equipmentForGymProfile(profile);
    if (!nextEquipment.length) {
      setMsg('⚠ Профиль без доступных снарядов — не применён');
      clearMsgLater(2600);
      return;
    }
    setEquipment(nextEquipment);
    setGymDeleteConfirmId(null);
    setMsg(`✦ Профиль зала применён: ${profile.name}`);
    clearMsgLater(2200);
  };
  /** Сохранить текущий набор оборудования как пользовательский профиль (честно о квоте). */
  const saveCurrentGymProfile = () => {
    let stored: SSGymProfile[] = [];
    try {
      stored = loadGymProfiles();
    } catch {
      stored = [];
    }
    const res = upsertGymProfile(stored, { name: gymProfileName, equipment });
    const saved = res.profile;
    if (!res.ok || !saved) {
      setMsg(`⚠ ${res.error || 'Профиль не сохранён'}`);
      clearMsgLater(3000);
      return;
    }
    if (!saveGymProfiles(res.profiles)) {
      setMsg('⚠ Профиль не сохранён (квота/хранилище недоступно)');
      clearMsgLater(3200);
      return;
    }
    setGymProfiles(res.profiles);
    setGymProfileName('');
    setGymDeleteConfirmId(null);
    setMsg(`✦ Профиль сохранён: ${saved.name}`);
    clearMsgLater(2200);
  };
  /** Удалить пользовательский профиль после inline-подтверждения (без window.confirm). */
  const confirmDeleteGymProfile = (id: string) => {
    const res = deleteGymProfile(gymProfiles, id);
    if (!res.ok) {
      setGymDeleteConfirmId(null);
      setMsg(`⚠ ${res.error || 'Профиль не удалён'}`);
      clearMsgLater(3000);
      return;
    }
    if (!saveGymProfiles(res.profiles)) {
      setGymDeleteConfirmId(null);
      setMsg('⚠ Профиль не удалён (квота/хранилище недоступно)');
      clearMsgLater(3200);
      return;
    }
    setGymProfiles(res.profiles);
    setGymDeleteConfirmId(null);
    setMsg('✦ Профиль зала удалён');
    clearMsgLater(2200);
  };
  const athleteSummary = `${sex === 'male' ? 'М' : 'Ж'} · ${bodyweight}кг · ${age} лет${acwr ? ` · ACWR ${acwr.ratio}` : ''}`;
  const methodologySummary = `${methodology === 'compound_first' ? 'База первой' : methodology === 'pre_exhaust' ? 'Предутомление' : 'Постутомление'} · ${dupMode === 'off' ? 'DUP выкл' : dupMode === 'heavy_light' ? 'Тяж/лёг' : 'Волна'} · ${intensityTech === 'none' ? 'чисто' : 'кластер'} · ${cycleId && cycleMode !== 'adapt' ? 'цикл faithful: волна выкл' : waveMode === 'byLift' ? 'волна по лифтам' : volumeWavePct > 0 ? `волна ±${volumeWavePct}%` : 'объём ровный'}`;
  const renderDemoBanner = () =>
    hasPlaceholderWorkMax ? (
      <div data-ss="demo-banner">
        <InfoBanner tone="warn">
          ⚠ Демо-веса: не введены ПМ: {placeholderWorkMax.join(', ')} — веса от placeholder-базы 60/80/100/120; план не
          персональный.
        </InfoBanner>
      </div>
    ) : null;
  const toggleDemoAck = (planId: string) => {
    const acked = demoAckId === planId || readDemoAckKey() === planId;
    const next = acked ? null : planId;
    setDemoAckId(next);
    try {
      if (next) localStorage.setItem(SS_DEMO_ACK_KEY, next);
      else localStorage.removeItem(SS_DEMO_ACK_KEY);
    } catch {}
  };
  const renderDemoAck = () =>
    plan && hasPlaceholderWorkMax ? (
      <div style={{ marginTop: 8 }}>
        <ChipToggle
          active={demoAckId === plan.id || demoAckStored}
          onClick={() => toggleDemoAck(plan.id)}
          ariaLabel="Понимаю, что план на демо-весах"
        >
          Понимаю, что план на демо-весах
        </ChipToggle>
      </div>
    ) : null;
  const renderWeightCutProtocol = () =>
    weightCutProto ? (
      <div
        data-ss="weight-cut-protocol"
        style={{
          fontSize: 12,
          color: '#fff',
          background: 'rgba(255,255,255,0.04)',
          border: '0.5px solid rgba(255,255,255,0.08)',
          borderRadius: 12,
          padding: '10px 12px',
          lineHeight: 1.5,
        }}
      >
        <div style={{ fontWeight: 800, marginBottom: 4 }}>
          ⚖️ Весогонка: −{String(weightCutProto.targetLossKg ?? '')} кг ·{' '}
          {weightCutWeighInType === 'same_day_2h'
            ? 'взвешивание за 2 ч до старта (IWF TCRR 2025)'
            : 'взвешивание накануне'}
        </div>
        {weightCutWarnings.length ? (
          <ul data-ss="weight-cut-warnings" style={{ margin: '4px 0 4px 16px', padding: 0 }}>
            {weightCutWarnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        ) : (
          <div>В пределах базовых порогов.</div>
        )}
        <div style={{ opacity: 0.85, marginTop: 4 }}>
          Образовательная информация, не медицинская рекомендация; согласуйте с тренером/врачом.
        </div>
      </div>
    ) : null;

  // W3A-int: два пути — каталог готовых программ и «Мои планы» показываются отдельными
  // видами (без ленты шагов мастера); состояние мастера/черновик сохраняются.
  if (entryPath === 'catalog') {
    return (
      <div
        className={isNativeApp() ? 'train-strong ss-apk' : 'train-strong'}
        data-ss="root"
        data-entry-path="catalog"
        style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', minWidth: 0, maxWidth: '100%' }}
      >
        <div style={PLANNER_HEAD_BAR}>
          <span style={PLANNER_HEAD_TITLE}>
            {mode === 'weightlifting'
              ? '🏋️ Тяжёлая атлетика — PRO'
              : mode === 'strongman'
                ? '🪨 Силовой экстрим — PRO'
                : '🔀 Гибрид — PRO'}
          </span>
        </div>
        <StrengthProgramCatalogScreen
          profile={catalogGateProfile}
          onBack={() => setEntryPath(catalogReturnRef.current === 'builder' ? 'builder' : 'home')}
          onOpenSaved={openSavedView}
          onPickForAdapt={handleCatalogAdapt}
        />
      </div>
    );
  }
  if (entryPath === 'saved') {
    return (
      <div
        className={isNativeApp() ? 'train-strong ss-apk' : 'train-strong'}
        data-ss="root"
        data-entry-path="saved"
        style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', minWidth: 0, maxWidth: '100%' }}
      >
        <div style={PLANNER_HEAD_BAR}>
          <span style={PLANNER_HEAD_TITLE}>📋 Мои планы</span>
          <button
            type="button"
            data-ss="saved-back"
            aria-label="Назад"
            onClick={closeSavedView}
            style={{ ...BTN_SMALL, minHeight: 44 }}
          >
            ← Назад
          </button>
        </div>
        <StrengthPlansLibraryCard defaultOpen onLoad={handleLibraryLoad} onDeleted={handleLibraryDeleted} />
      </div>
    );
  }

  return (
    /* Корень — 1-в-1 с ББ-авто: без своих отступов и maxWidth, их даёт
       хост окна конструктора (.tp-cbody). Иначе лента на телефоне уже ББ. */
    <div
      className={isNativeApp() ? 'train-strong ss-apk' : 'train-strong'}
      data-ss="root"
      style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', minWidth: 0, maxWidth: '100%' }}
    >
      <style>{`input[type="range"]{ -webkit-appearance:none; appearance:none; height:8px; border-radius:999px; background:rgba(255,255,255,0.10); border:0.5px solid rgba(255,255,255,0.06); }
        input[type="range"]::-webkit-slider-thumb{ -webkit-appearance:none; width:26px; height:26px; border-radius:50%; background:${modeColor}; border:3px solid #fff; box-shadow:0 2px 12px rgba(0,0,0,0.30), 0 0 0 5px ${mode === 'strongman' ? 'rgba(245,158,11,0.15)' : mode === 'hybrid' ? 'rgba(59,130,246,0.15)' : 'rgba(0,230,138,0.15)'}; cursor:pointer; }
        input[type="range"]::-moz-range-thumb{ width:22px; height:22px; border-radius:50%; background:${modeColor}; border:3px solid #fff; box-shadow:0 2px 12px rgba(0,0,0,0.30); cursor:pointer; }
        input[type="date"]{ color-scheme: dark; }`}</style>

      {/* Шапка и лента шагов — те же токены, что в ББ-авто. */}
      <div style={PLANNER_HEAD_BAR}>
        <span style={PLANNER_HEAD_TITLE}>
          {mode === 'weightlifting'
            ? '🏋️ Тяжёлая атлетика — PRO'
            : mode === 'strongman'
              ? '🪨 Силовой экстрим — PRO'
              : '🔀 Гибрид — PRO'}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <Badge color={modeColor} bg={`${modeColor}14`} border={`${modeColor}30`}>
            {stepIndex}/{stepList.length} · {stepLabel(step)}
          </Badge>
          {workMode !== 'quick' &&
            SS_QUICK_STARTS.map((p) => (
              <button
                key={p.id}
                type="button"
                data-ss={`quick-${p.id}`}
                aria-label={`Пресет «${p.label}» — заготовка параметров, не рекомендация`}
                title={p.note}
                onClick={() => setQuickPresetAsk(p.id)}
                style={{
                  ...BTN_SMALL,
                  minHeight: 44,
                  padding: '8px 10px',
                  fontSize: 12,
                  background: 'rgba(255,255,255,0.06)',
                  color: '#fff',
                }}
              >
                ⚡ {p.label}
              </button>
            ))}
          <button
            type="button"
            data-ss="open-saved"
            aria-label="Открыть мои планы"
            onClick={openSavedView}
            style={{
              ...BTN_SMALL,
              minHeight: 44,
              padding: '8px 12px',
              fontSize: 12,
              background: 'rgba(255,255,255,0.06)',
              color: '#fff',
            }}
          >
            📋 Мои планы
          </button>
          <button
            type="button"
            data-ss="reset-all"
            aria-label="Начать заново — сбросить текущий план, год и сезон"
            onClick={() => setResetAsk(true)}
            style={{
              ...BTN_SMALL,
              minHeight: 44,
              padding: '8px 12px',
              fontSize: 12,
              background: 'rgba(255,255,255,0.06)',
              color: '#fff',
            }}
          >
            🔄 Начать заново
          </button>
        </div>
      </div>
      {/* W4A: режимы «Быстрый / Обычный / Про» — ось глубины UI; план и введённые значения не сбрасываются. */}
      <div
        data-ss="work-mode"
        role="group"
        aria-label="Режим работы"
        style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}
      >
        {SS_WORK_MODES.map((id) => {
          const active = workMode === id;
          return (
            <button
              key={id}
              type="button"
              data-ss={`work-mode-${id}`}
              aria-pressed={active}
              aria-label={`Режим работы: ${SS_WORK_MODE_LABELS_RU[id]}`}
              onClick={() => handleSelectWorkMode(id)}
              style={{
                ...BTN_SMALL,
                minHeight: 44,
                padding: '8px 6px',
                fontSize: 12,
                fontWeight: 800,
                width: '100%',
                minWidth: 0,
                ...(active
                  ? {
                      background: 'rgba(0,230,138,0.16)',
                      border: '1.5px solid rgba(0,230,138,0.6)',
                      color: '#fff',
                    }
                  : { background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.92)' }),
              }}
            >
              {SS_WORK_MODE_LABELS_RU[id]}
            </button>
          );
        })}
      </div>
      <div
        data-ss="work-mode-note"
        role="status"
        aria-live="polite"
        style={{ fontSize: 12, color: TEXT_2, opacity: 0.86, lineHeight: 1.45 }}
      >
        {SS_WORK_MODE_NOTE_RU[workMode]}
      </div>
      {workMode !== 'quick' && (
        <div data-ss="quick-starts-note" style={{ fontSize: 12, color: TEXT_2, opacity: 0.86, lineHeight: 1.45 }}>
          {SS_QUICK_STARTS.map((p) => quickStartNote(p.id))
            .filter(Boolean)
            .join(' ')}
        </div>
      )}
      {resetAsk && (
        <div
          data-ss="reset-confirm"
          role="group"
          aria-label="Подтверждение сброса плана, года и сезона"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            padding: '10px 12px',
            borderRadius: 12,
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid rgba(255,255,255,0.10)',
          }}
        >
          <div style={{ fontSize: 12, color: '#fff', lineHeight: 1.45 }}>
            Сбросить текущий план, год и сезон? Параметры мастера сохранятся.
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              data-ss="reset-yes"
              aria-label="Да, сбросить план, год и сезон"
              onClick={handleResetAll}
              style={{ ...BTN_SMALL, minHeight: 44, background: 'rgba(255,59,48,0.16)', color: '#ff6b60' }}
            >
              Да, сбросить
            </button>
            <button
              type="button"
              data-ss="reset-no"
              aria-label="Отмена — оставить план и сезон"
              onClick={() => setResetAsk(false)}
              style={{ ...BTN_SMALL, minHeight: 44 }}
            >
              Отмена
            </button>
          </div>
        </div>
      )}
      {workMode !== 'quick' &&
        quickPresetAsk &&
        (() => {
          const preset = SS_QUICK_STARTS.find((p) => p.id === quickPresetAsk);
          if (!preset) return null;
          return (
            <div
              data-ss="quick-preset-confirm"
              role="group"
              aria-label="Подтверждение заготовки параметров"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                padding: '10px 12px',
                borderRadius: 12,
                background: 'rgba(255,255,255,0.04)',
                border: '1px solid rgba(255,255,255,0.10)',
              }}
            >
              <div style={{ fontSize: 12.5, color: '#fff', lineHeight: 1.5 }}>
                Применить заготовку «{preset.label}»? Перезапишет выбранные недели/дни/цикл
                {cycleId ? ' (текущий цикл будет снят)' : ''}. ПМ, даты, травмы и оборудование не меняются.
              </div>
              <div style={{ fontSize: 12, color: TEXT_2, opacity: 0.86, lineHeight: 1.45 }}>{preset.note}</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  data-ss="quick-preset-apply"
                  aria-label={`Применить заготовку «${preset.label}»`}
                  onClick={() => {
                    applyQuickStart(preset.id);
                    setQuickPresetAsk(null);
                  }}
                  style={{ ...BTN_SMALL, minHeight: 44 }}
                >
                  Применить
                </button>
                <button
                  type="button"
                  data-ss="quick-preset-cancel"
                  aria-label="Отмена — не менять параметры"
                  onClick={() => setQuickPresetAsk(null)}
                  style={{ ...BTN_SMALL, minHeight: 44 }}
                >
                  Отмена
                </button>
              </div>
            </div>
          );
        })()}
      {hiddenNotice && workMode !== 'pro' && (
        <div data-ss="hidden-settings-notice" role="status" aria-live="polite">
          <InfoBanner tone="info" live={false}>
            <div style={{ fontSize: 12.5, color: '#fff', lineHeight: 1.5 }}>
              Скрыто, но продолжает действовать:{' '}
              {hiddenNotice.fields.length
                ? hiddenNotice.fields.join(' · ')
                : 'не-дефолтных скрытых значений нет — действуют значения по умолчанию.'}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
              <button
                type="button"
                data-ss="work-mode-show-all"
                aria-label="Показать все настройки — включить режим Про"
                onClick={() => {
                  setHiddenNotice(null);
                  handleSelectWorkMode('pro');
                }}
                style={{ ...BTN_SMALL, minHeight: 44 }}
              >
                Показать все настройки
              </button>
              <button
                type="button"
                data-ss="hidden-settings-dismiss"
                aria-label="Понятно — скрыть уведомление"
                onClick={() => setHiddenNotice(null)}
                style={{ ...BTN_SMALL, minHeight: 44 }}
              >
                Понятно
              </button>
            </div>
          </InfoBanner>
        </div>
      )}
      {step === 'params' && !plan && entryPath === 'home' && (
        <StrengthTwoPathsHome
          onPickCatalog={() => openCatalogFrom('home')}
          onPickBuilder={() => setEntryPath('builder')}
          onOpenSaved={openSavedView}
        />
      )}
      {entryPath === 'builder' && !plan && step !== 'plan' && (
        <div style={{ display: 'flex' }}>
          <button
            type="button"
            data-ss="back-to-paths"
            aria-label="Выбрать другой путь"
            onClick={backToPaths}
            style={{ ...BTN_SMALL, minHeight: 44 }}
          >
            ← Выбрать другой путь
          </button>
        </div>
      )}
      <div data-ss="steps">{renderStepNav()}</div>

      {/* Статусная строка режима — без отдельной карточки: карточки начинаются
          с шагов, как в ББ-авто (единый плотный каркас планировщиков). */}
      <div data-ss="hero" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ ...ROW, justifyContent: 'space-between', gap: 8 }}>
          <div style={{ ...ROW, gap: 6 }}>
            {plan && (
              <Badge color={modeColor} bg={`${modeColor}12`} border={`${modeColor}22`} icon="📋">
                План {plan.weeks}нед · {plan.patternId}
              </Badge>
            )}
            {(taBridge.attempts ||
              taBridge.sinclair ||
              taBridge.specWeeks != null ||
              taBridge.causes ||
              taBridge.fvr ||
              (taBridge.correctiveDetail?.length ?? 0) > 0) && (
              <Badge color="#7dd3fc" bg="rgba(56,189,248,0.10)" border="rgba(56,189,248,0.18)">
                📥 ТА-хаб{taBridge.attempts?.snatch?.length || taBridge.attempts?.cj?.length ? ' · заявки' : ''}
                {taBridge.sinclair ? ` · Sinclair ${taBridge.sinclair.value}` : ''}
                {taBridge.sinclair?.qm != null ? ` · QM ${taBridge.sinclair.qm}` : ''}
                {taBridge.specWeeks != null ? ` · спец ${taBridge.specWeeks}нед` : ''}
                {taBridge.causes ? ` · причины ${Object.keys(taBridge.causes).length}` : ''}
                {taBridge.fvr ? ` · FvR ${taBridge.fvr.snatchTh}` : ''}
                {taBridge.correctiveDetail?.length ? ` · коррекция ${taBridge.correctiveDetail.length}` : ''}
              </Badge>
            )}
            {((taBridge as any).smPrefCorr || (taBridge as any).smCorrectiveDetail?.length) && (
              <Badge color="#f5b04c" bg="rgba(245,158,11,0.10)" border="rgba(245,158,11,0.18)">
                📥 СМ-хаб
                {(taBridge as any).smPrefCorr ? ` · ⭐ ${Object.keys((taBridge as any).smPrefCorr).length}` : ''}
                {(taBridge as any).smCorrectiveDetail?.length
                  ? ` · коррекция ${(taBridge as any).smCorrectiveDetail.length}`
                  : ''}
              </Badge>
            )}
            {plan && weakPoints.length > 0 && (taBridge.specTargets?.length ?? 0) > 0 && (
              <button
                type="button"
                data-ss="apply-spec"
                onClick={handleApplySpecBlock}
                style={{
                  minHeight: 44,
                  padding: '10px 14px',
                  borderRadius: 999,
                  border: '1px solid rgba(56,189,248,0.35)',
                  background: 'rgba(56,189,248,0.14)',
                  color: '#7dd3fc',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                📥 Спец-блок ({taBridge.specTargets!.length} нед)
              </button>
            )}
            {plan && hasSpecPrev && (
              <button
                type="button"
                data-ss="rollback-spec"
                onClick={handleRollbackSpec}
                style={{
                  minHeight: 44,
                  padding: '10px 14px',
                  borderRadius: 999,
                  border: '1px solid rgba(255,255,255,0.14)',
                  background: 'rgba(255,255,255,0.04)',
                  color: '#fff',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                ↩ Откат спец-блока
              </button>
            )}
            {plan &&
              weakPoints.length > 0 &&
              ((taBridge as any).smPrefCorr || (taBridge as any).smCorrectiveDetail?.length) && (
                <button
                  type="button"
                  data-ss="apply-sm-corrective"
                  onClick={handleApplySMCorrective}
                  style={{
                    minHeight: 44,
                    padding: '10px 14px',
                    borderRadius: 999,
                    border: '1px solid rgba(245,158,11,0.35)',
                    background: 'rgba(245,158,11,0.14)',
                    color: '#f5b04c',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  🌊 Волна коррекции ({weakPoints.length} фазы)
                </button>
              )}
            {plan && hasSMSpecPrev && (
              <button
                type="button"
                data-ss="rollback-sm-corrective"
                onClick={handleRollbackSMCorrective}
                style={{
                  minHeight: 44,
                  padding: '10px 14px',
                  borderRadius: 999,
                  border: '1px solid rgba(255,255,255,0.14)',
                  background: 'rgba(255,255,255,0.04)',
                  color: '#fff',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                ↩ Откат волны
              </button>
            )}
            {outsideMetrics && (
              <Badge color="#c4b5fd" bg="rgba(168,85,247,0.10)" border="rgba(168,85,247,0.18)">
                Вне зала ×{outsideMetrics.volumeMultiplier}
              </Badge>
            )}
            {acwr && (
              <Badge
                color={
                  acwr.zone === 'dangerous'
                    ? '#fecaca'
                    : acwr.zone === 'caution'
                      ? '#fde68a'
                      : acwr.zone === 'caution'
                        ? '#fde68a'
                        : '#86efac'
                }
                bg={
                  acwr.zone === 'dangerous'
                    ? 'rgba(239,68,68,0.12)'
                    : acwr.zone === 'caution'
                      ? 'rgba(245,158,11,0.12)'
                      : 'rgba(0,230,138,0.08)'
                }
                border={
                  acwr.zone === 'dangerous'
                    ? 'rgba(239,68,68,0.22)'
                    : acwr.zone === 'caution'
                      ? 'rgba(245,158,11,0.22)'
                      : 'rgba(0,230,138,0.16)'
                }
              >
                ACWR {acwr.ratio} · {ruLabel(ZONE_RU, acwr.zone)}
              </Badge>
            )}
            {hrv && (
              <Badge
                color={hrv.zone === 'dangerous' ? '#fecaca' : hrv.zone === 'caution' ? '#fde68a' : '#86efac'}
                bg={
                  hrv.zone === 'dangerous'
                    ? 'rgba(239,68,68,0.12)'
                    : hrv.zone === 'caution'
                      ? 'rgba(245,158,11,0.12)'
                      : 'rgba(0,230,138,0.08)'
                }
                border={
                  hrv.zone === 'dangerous'
                    ? 'rgba(239,68,68,0.22)'
                    : hrv.zone === 'caution'
                      ? 'rgba(245,158,11,0.22)'
                      : 'rgba(0,230,138,0.16)'
                }
              >
                HRV {hrv.ewma ?? hrv.last} мс · {hrv.zone}
              </Badge>
            )}
          </div>
          {msg && (
            <span
              data-ss="msg"
              role={step === 'plan' ? undefined : 'status'}
              aria-live={step === 'plan' ? undefined : 'polite'}
              style={{
                ...PLANNER_FLASH,
                marginBottom: 0,
                fontSize: 11,
                color: modeColor,
                background: `${modeColor}14`,
                border: `1px solid ${modeColor}3a`,
              }}
            >
              {msg}
            </span>
          )}
        </div>
      </div>

      {/* Mobile lazy: только активный шаг монтируется (step==='params' &&) — 1/4 DOM, 60% меньше памяти на мобильном, как CardioUI */}
      {step === 'params' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {!workModeChosen && (
            <div
              data-ss="work-mode-onboarding"
              role="group"
              aria-label="Выберите режим работы мастера"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                padding: '12px',
                borderRadius: 14,
                background: 'rgba(255,255,255,0.04)',
                border: '1px solid rgba(255,255,255,0.12)',
              }}
            >
              <div style={{ fontSize: 15, fontWeight: 800, color: '#fff' }}>Выберите режим работы</div>
              <div style={{ fontSize: 12.5, color: TEXT_2, opacity: 0.9, lineHeight: 1.45 }}>
                Меняется только глубина мастера — введённые значения и план не сбрасываются. Переключить можно в любой
                момент в шапке.
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {SS_WORK_MODE_ONBOARDING.map((card) => (
                  <button
                    key={card.id}
                    type="button"
                    data-ss={`work-mode-onboarding-${card.id}`}
                    aria-label={`Режим «${card.title}»: ${card.desc}`}
                    onClick={() => handleSelectWorkMode(card.id)}
                    style={{
                      ...BTN_SMALL,
                      minHeight: 44,
                      width: '100%',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      gap: 2,
                      padding: '10px 12px',
                      textAlign: 'left',
                      background: 'rgba(255,255,255,0.05)',
                      color: '#fff',
                    }}
                  >
                    <span style={{ fontSize: 13, fontWeight: 800 }}>{card.title}</span>
                    <span style={{ fontSize: 12, fontWeight: 500, color: TEXT_2, lineHeight: 1.45 }}>{card.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <SectionCard
            icon="🎯"
            title="Режим и цель"
            subtitle="Подбирает сплит, тоннаж и % зоны"
            summary={`${ruLabel(MODE_RU, mode)} · ${ruLabel(GOAL_RU, goal)} · ${ruLabel(LEVEL_RU, level)} · ${cycleTpl ? cycleTpl.meta.weeks : weeks}н × ${cycleTpl ? cycleTpl.meta.sessionsPerWeek : days}дн`}
          >
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <StrengthPopupSelect
                label="Режим"
                value={mode}
                onChange={(v) => setMode(v as any)}
                strong={mode === 'strongman'}
                hint="Режим задаёт пул упражнений и сплит: ТА, стронг или гибрид."
                options={[
                  { id: 'weightlifting', label: '🏋️ ТА', desc: 'рывок/толчок/присед' },
                  { id: 'strongman', label: '🪨 Стронг', desc: 'йок/фермер/камни' },
                  { id: 'hybrid', label: '🔀 Гибрид', desc: 'микс' },
                ]}
              />
              <StrengthPopupSelect
                label="Цель блока"
                value={goal}
                onChange={(v) => setGoal(v as any)}
                strong={mode === 'strongman'}
                hint="Сила — низкие повторы/высокая интенсивность; пик — тейпер к дате старта; техника — умеренный объём классики."
                options={[
                  { id: 'strength', label: '🏆 Сила', desc: 'RIR 2-3, % 75-90' },
                  { id: 'hypertrophy', label: '💪 Масса', desc: 'RIR 3-4, объём' },
                  { id: 'technique', label: '🎯 Техника', desc: 'RIR 4, лёгкие' },
                  { id: 'peaking', label: '🏁 Пик', desc: 'taper, 92-97-102%' },
                  { id: 'maintenance', label: '🛡️ Поддержание', desc: 'минимум' },
                ]}
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <StrengthPopupSelect
                label="Уровень"
                value={level}
                onChange={(v) => setLevel(v as any)}
                options={[
                  { id: 'beginner', label: 'Новичок', desc: 'RIR 3-4' },
                  { id: 'intermediate', label: 'Средний', desc: 'RIR 2-3' },
                  { id: 'advanced', label: 'Продвинутый', desc: 'RIR 1-2' },
                  { id: 'enhanced', label: '💊 На курсе', desc: 'объём как advanced' },
                ]}
              />
              <StrengthPopupSelect
                label="Фокус зала"
                value={focus || ''}
                onChange={(v) => setFocus((v || null) as any)}
                options={[
                  { id: '', label: 'Без фокуса — баланс' },
                  { id: 'snatch', label: '⚡️ Рывок' },
                  { id: 'clean', label: '🏋️ Толчок / взятие' },
                  { id: 'squat', label: '🦵 Присед' },
                  { id: 'overhead', label: '🪵 Жим / лог' },
                  { id: 'carry', label: '🚜 Переноски' },
                  { id: 'stone', label: '🪨 Камни' },
                ].filter((o) => !o.id || isSSFocusCompatible(o.id, mode))}
              />
            </div>
            <Divider />
            <GroupHeading icon="📅" text="Объём цикла" desc="Недели и частота — тоннаж и восстановление" />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <Field
                label={`Недель`}
                hint={cycleTpl ? `Цикл задаёт ${cycleTpl.meta.weeks} нед` : `${weeks} нед — мезоцикл`}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="range"
                    data-ss="weeks-slider"
                    aria-label="Недель"
                    min={2}
                    max={16}
                    value={cycleTpl ? cycleTpl.meta.weeks : weeks}
                    disabled={!!cycleTpl}
                    onChange={(e) => setWeeks(Number(e.target.value))}
                    style={{ flex: 1, opacity: cycleTpl ? 0.55 : 1 }}
                  />
                  <Highlight color={mode === 'strongman' ? ACCENT_STRONG : ACCENT}>
                    {cycleTpl ? cycleTpl.meta.weeks : weeks}
                  </Highlight>
                </div>
              </Field>
              <Field
                label={`Дней / нед`}
                hint={
                  cycleTpl
                    ? `Цикл задаёт ${cycleTpl.meta.sessionsPerWeek}${cycleTpl.meta.sessionsPerWeekMax ? `–${cycleTpl.meta.sessionsPerWeekMax}` : ''} дн`
                    : `${days}× — сплит и тоннаж`
                }
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="range"
                    data-ss="days-slider"
                    aria-label="Дней / нед"
                    min={2}
                    max={6}
                    value={cycleTpl ? cycleTpl.meta.sessionsPerWeek : days}
                    disabled={!!cycleTpl}
                    onChange={(e) => setDays(Number(e.target.value))}
                    style={{ flex: 1, opacity: cycleTpl ? 0.55 : 1 }}
                  />
                  <Highlight color={mode === 'strongman' ? ACCENT_STRONG : ACCENT}>
                    {cycleTpl ? cycleTpl.meta.sessionsPerWeek : days}×
                  </Highlight>
                </div>
              </Field>
            </div>
            {cycleTpl && (
              <InfoBanner tone="info">
                📚 Цикл «{cycleTpl.meta.title}» задаёт {cycleTpl.meta.weeks} нед / {cycleTpl.meta.sessionsPerWeek}
                {cycleTpl.meta.sessionsPerWeekMax ? `–${cycleTpl.meta.sessionsPerWeekMax}` : ''} дн — слайдеры объёма
                заблокированы, чтобы план не разошёлся с шаблоном.
              </InfoBanner>
            )}
            <Field label="Дата старта" hint={`${startDateLabel(startDate)} — начало недели (понедельник)`}>
              <input
                type="date"
                data-ss="start-date"
                aria-label="Дата старта"
                value={startDate}
                onChange={(e) => {
                  const v = e.target.value;
                  if (!v) return;
                  setStartDate(mondayOfIso(v) || startDate);
                }}
                style={INPUT}
              />
            </Field>
            <div data-ss="start-date-fact" style={{ fontSize: 11, color: TEXT_2, lineHeight: 1.5 }}>
              Старт: <b style={{ color: '#fff' }}>{startDateLabel(startDate)}</b> · дни сессий считаются от этого
              понедельника
            </div>
            <StrengthPopupSelect
              label="Время сессий"
              value={sessionTime}
              onChange={(v) => setSessionTime(v === 'evening' ? 'evening' : 'morning')}
              options={[
                { id: 'morning', label: 'Утро (09:00)', desc: '' },
                { id: 'evening', label: 'Вечер (18:00)', desc: '' },
              ]}
            />
          </SectionCard>

          {workMode === 'quick' && (
            <SectionCard
              icon="🛡️"
              title="Мини-скрин безопасности"
              subtitle="3 подтверждения до сборки · без них «Собрать план» недоступна"
              status={quickAcksAll ? 'ok' : 'warn'}
              summary={
                quickAcksAll
                  ? 'мини-скрин пройден'
                  : `подтверждено ${(quickAcks.equip ? 1 : 0) + (quickAcks.injuries ? 1 : 0) + (quickAcks.dates ? 1 : 0)}/3`
              }
            >
              <div data-ss="quick-safety-screen" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <button
                  type="button"
                  data-ss="quick-ack-equip"
                  aria-pressed={quickAcks.equip}
                  aria-label="Оборудование: что реально доступно"
                  onClick={() => setQuickAcks((a) => ({ ...a, equip: !a.equip }))}
                  style={{
                    ...BTN_SMALL,
                    minHeight: 44,
                    width: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: 2,
                    textAlign: 'left',
                    padding: '10px 12px',
                    ...(quickAcks.equip
                      ? { background: 'rgba(0,230,138,0.16)', border: '1.5px solid rgba(0,230,138,0.55)' }
                      : {}),
                  }}
                >
                  <span style={{ fontSize: 13, fontWeight: 800, color: '#fff' }}>
                    {quickAcks.equip ? '✓' : '○'} Оборудование: что реально доступно
                  </span>
                  <span style={{ fontSize: 12, color: TEXT_2, fontWeight: 500, lineHeight: 1.45 }}>
                    {equipment.length
                      ? equipment.map((eq) => (EQUIP_RU as any)[eq] || eq).join(', ')
                      : 'не выбрано — доступно всё (изменить можно в «Качестве» в Обычном/Про)'}
                  </span>
                </button>
                <button
                  type="button"
                  data-ss="quick-ack-injuries"
                  aria-pressed={quickAcks.injuries}
                  aria-label="Травмы и ограничения: что исключить или заменить"
                  onClick={() => setQuickAcks((a) => ({ ...a, injuries: !a.injuries }))}
                  style={{
                    ...BTN_SMALL,
                    minHeight: 44,
                    width: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: 2,
                    textAlign: 'left',
                    padding: '10px 12px',
                    ...(quickAcks.injuries
                      ? { background: 'rgba(0,230,138,0.16)', border: '1.5px solid rgba(0,230,138,0.55)' }
                      : {}),
                  }}
                >
                  <span style={{ fontSize: 13, fontWeight: 800, color: '#fff' }}>
                    {quickAcks.injuries ? '✓' : '○'} Травмы и ограничения: что исключить/заменить
                  </span>
                  <span style={{ fontSize: 12, color: TEXT_2, fontWeight: 500, lineHeight: 1.45 }}>
                    Травмы:{' '}
                    {injuries.length
                      ? injuries
                          .map((j: any) => (j && typeof j === 'object' ? j.location || j.type || 'травма' : String(j)))
                          .join(', ')
                      : 'нет'}
                    {mobility.length
                      ? ` · мобильность: ${mobility.map((m) => (MOBILITY_RU as any)[m] || m).join(', ')}`
                      : ''}
                  </span>
                </button>
                <button
                  type="button"
                  data-ss="quick-ack-dates"
                  aria-pressed={quickAcks.dates}
                  aria-label="Даты: старт и пик"
                  onClick={() => setQuickAcks((a) => ({ ...a, dates: !a.dates }))}
                  style={{
                    ...BTN_SMALL,
                    minHeight: 44,
                    width: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: 2,
                    textAlign: 'left',
                    padding: '10px 12px',
                    ...(quickAcks.dates
                      ? { background: 'rgba(0,230,138,0.16)', border: '1.5px solid rgba(0,230,138,0.55)' }
                      : {}),
                  }}
                >
                  <span style={{ fontSize: 13, fontWeight: 800, color: '#fff' }}>
                    {quickAcks.dates ? '✓' : '○'} Даты: старт и пик
                  </span>
                  <span style={{ fontSize: 12, color: TEXT_2, fontWeight: 500, lineHeight: 1.45 }}>
                    Старт: {startDateLabel(startDate)}
                    {competitionDate ? ` · пик: ${competitionDate}` : ' · дата пика не задана'}
                  </span>
                </button>
                <div
                  data-ss="quick-ack-hint"
                  role="status"
                  aria-live="polite"
                  style={{ fontSize: 12.5, color: '#fff', lineHeight: 1.45 }}
                >
                  {quickAcksAll
                    ? 'Мини-скрин пройден — можно собирать.'
                    : 'Отметьте все 3 подтверждения — без них сборка недоступна.'}
                </div>
                <button
                  type="button"
                  data-ss="quick-show-all"
                  aria-label="Показать все настройки — включить режим Про"
                  onClick={() => handleSelectWorkMode('pro')}
                  style={{ ...BTN_SMALL, minHeight: 44, alignSelf: 'flex-start' }}
                >
                  Показать все настройки (Про)
                </button>
              </div>
            </SectionCard>
          )}

          {workMode !== 'quick' && (
            <SectionCard
              icon="🧠"
              title="Методика и волны"
              subtitle="Подсветка зон RIR/веса"
              collapsible
              defaultOpen={false}
              summary={methodologySummary}
              status={dupMode !== 'off' || intensityTech !== 'none' || volumeWavePct > 0 ? 'ok' : undefined}
            >
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px,1fr))', gap: 10 }}>
                <StrengthPopupSelect
                  label="Порядок"
                  value={methodology}
                  onChange={(v) => setMethodology(v as any)}
                  hint="Порядок упражнений: база первой / предутомление / постутомление — методический выбор, не доказанное превосходство."
                  options={[
                    { id: 'compound_first', label: 'База первой', desc: 'классика' },
                    { id: 'pre_exhaust', label: 'Предутомление', desc: 'изоляция → база' },
                    { id: 'post_exhaust', label: 'Постутомление', desc: 'база → изоляция' },
                  ]}
                />
                <StrengthPopupSelect
                  label="DUP"
                  value={dupMode}
                  onChange={(v) => setDupMode(v as any)}
                  hint="DUP чередует тяжёлые/средние/лёгкие дни — вариант распределения объёма, не доказанное превосходство; см. методику."
                  options={[
                    { id: 'off', label: 'Выкл', desc: 'одна зона' },
                    { id: 'heavy_light', label: 'Тяж/лёг', desc: 'волна' },
                    { id: 'wave', label: 'Волна', desc: '3-волны' },
                  ]}
                />
                <StrengthPopupSelect
                  label="Техника"
                  value={intensityTech}
                  onChange={(v) => setIntensityTech(v as any)}
                  hint="Кластер 3×1 — внутрисетовые паузы; параметр методики, эвристика приложения."
                  options={[
                    { id: 'none', label: 'Нет', desc: 'чистые сеты' },
                    { id: 'cluster', label: 'Кластер 3×1', desc: 'база' },
                  ]}
                />
                {(!cycleId || cycleMode === 'adapt') && (
                  <>
                    <Field label="Волна объёма, %">
                      <input
                        type="number"
                        min={0}
                        max={20}
                        step={1}
                        aria-label="Волна объёма, %"
                        value={volumeWavePct}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setVolumeWavePct(Number.isFinite(v) ? Math.max(0, Math.min(20, Math.round(v))) : 0);
                        }}
                        style={INPUT}
                      />
                      <div
                        data-ss-hint="1"
                        style={{
                          fontSize: 10.5,
                          color: '#fff',
                          opacity: 0.72,
                          lineHeight: 1.45,
                          overflowWrap: 'anywhere',
                        }}
                      >
                        Волна снижает/повышает объём по неделям — параметр настройки, эвристика приложения.
                      </div>
                    </Field>
                    <StrengthPopupSelect
                      label="Область волны"
                      value={volumeWaveScope}
                      onChange={(v) => setVolumeWaveScope(v as any)}
                      hint="Какие упражнения затронет волна объёма — параметр настройки, эвристика приложения."
                      options={[
                        { id: 'all', label: 'Вся неделя', desc: 'классика + аксессуары' },
                        { id: 'classics', label: 'Только классика', desc: 'рывок/толчок и варианты' },
                        { id: 'accessories', label: 'Только аксессуары', desc: 'не трогая классику' },
                      ]}
                    />
                    <StrengthPopupSelect
                      label="Режим волны"
                      value={waveMode}
                      onChange={(v) => setWaveMode(v === 'byLift' ? 'byLift' : 'all')}
                      hint="Общая амплитуда на неделю или своя по семействам лифтов — эвристика приложения."
                      options={[
                        { id: 'all', label: 'Общая', desc: 'одна амплитуда на неделю' },
                        { id: 'byLift', label: 'По лифтам', desc: 'своя амплитуда на семейство' },
                      ]}
                    />
                    {waveMode === 'byLift' && (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        {(
                          [
                            ['snatch', 'Рывок'],
                            ['cleanJerk', 'Толчок'],
                            ['squat', 'Присед'],
                            ['pull', 'Тяги'],
                          ] as const
                        ).map(([k, label]) => (
                          <Field key={k} label={`${label}, %`}>
                            <input
                              type="number"
                              min={0}
                              max={20}
                              step={1}
                              aria-label={`Волна ${label}, %`}
                              value={waveByLift[k]}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                setWaveByLift((st) => ({
                                  ...st,
                                  [k]: Number.isFinite(v) ? Math.max(0, Math.min(20, Math.round(v))) : 0,
                                }));
                              }}
                              style={INPUT}
                            />
                          </Field>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
              {!(cycleId && cycleMode !== 'adapt') ? (
                <div style={{ fontSize: 10.5, color: '#fff', opacity: 0.7, lineHeight: 1.4, marginTop: 8 }}>
                  волна: высокая / базовая / низкая неделя (+A / 0 / −A) · амплитуда — ваш параметр, не норма из
                  литературы
                </div>
              ) : (
                <div
                  style={{
                    fontSize: 11,
                    color: '#fff',
                    background: 'rgba(255,255,255,0.04)',
                    padding: '7px 10px',
                    borderRadius: 9,
                  }}
                >
                  В дословном режиме (faithful) объём держится по источнику — волна не применяется. Переключите цикл на
                  adapt.
                </div>
              )}
            </SectionCard>
          )}

          {(ssValidation.errors.length > 0 || (paramsValidation?.errors?.length ?? 0) > 0) &&
            (() => {
              const errs = ssValidation.errors.length > 0 ? ssValidation.errors : paramsValidation!.errors;
              return (
                <div data-ss="params-validation" role="alert" aria-live="assertive">
                  <InfoBanner tone="warn" live={false}>
                    <div style={{ fontSize: 12.5, color: '#fff', lineHeight: 1.5 }}>
                      Параметры не прошли проверку схемы — сборка не запущена:
                      <ul style={{ margin: '4px 0 0 16px', padding: 0 }}>
                        {errs.slice(0, 3).map((e, i) => (
                          <li key={i}>{e.message}</li>
                        ))}
                      </ul>
                    </div>
                  </InfoBanner>
                </div>
              );
            })()}
          {ssValidation.warnings.length > 0 && (
            <div
              data-ss="params-validation-warnings"
              role="status"
              aria-live="polite"
              style={{ fontSize: 12, color: TEXT_2, opacity: 0.86, lineHeight: 1.45, overflowWrap: 'anywhere' }}
            >
              {ssValidation.warnings.slice(0, 4).join(' · ')}
            </div>
          )}
          {renderNavRow(null, nextVisibleStep('params'))}
        </div>
      )}

      {step === 'athlete' && workMode !== 'quick' && (
        <div className="ss-pane" data-pane="athlete" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <SectionCard icon="👤" title="Атлет" subtitle="Вес и возраст — % от ПМ и SINCLAIR" summary={athleteSummary}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <StrengthPopupSelect
                label="Пол"
                value={sex}
                onChange={(v) => setSex(v as any)}
                options={[
                  { id: 'male', label: 'Мужской' },
                  { id: 'female', label: 'Женский' },
                ]}
              />
              <StrengthPopupNumber
                label="Вес"
                value={bodyweight}
                min={20}
                max={300}
                suffix="кг"
                onChange={(v) => setBodyweight(v)}
                strong={mode === 'strongman'}
              />
              <StrengthPopupNumber
                label="Возраст"
                value={age}
                min={10}
                max={100}
                onChange={(v) => setAge(v)}
                strong={mode === 'strongman'}
              />
              <Field label="Дата пика">
                <input
                  type="date"
                  aria-label="Дата пика"
                  value={competitionDate}
                  onChange={(e) => setCompetitionDate(e.target.value)}
                  style={INPUT}
                />
              </Field>
            </div>
            {(mode === 'weightlifting' || mode === 'strongman') && (
              <div data-ss="weight-cut-input" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <Field label="Весогонка: целевая потеря, кг">
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={12}
                    step={0.5}
                    value={weightCutKg}
                    onChange={(e) => setWeightCutKg(e.target.value)}
                    aria-label="Весогонка: целевая потеря, кг"
                    placeholder="0 — без весогонки"
                    style={{ ...INPUT, minHeight: 44, fontVariantNumeric: 'tabular-nums' }}
                  />
                  <div
                    data-ss-hint="1"
                    style={{
                      fontSize: 10.5,
                      color: '#fff',
                      opacity: 0.72,
                      lineHeight: 1.45,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    Образовательно/предупреждения, не мед. рекомендация; ТА — взвешивание за 2 ч (IWF TCRR 2025).
                  </div>
                </Field>
                <div style={{ fontSize: 11, color: '#fff', opacity: 0.85, lineHeight: 1.5 }}>
                  {weightCutWeighInType === 'same_day_2h'
                    ? 'Взвешивание за 2 ч до старта (IWF TCRR 2025)'
                    : 'Взвешивание накануне'}
                  {weightCutTargetKg != null ? ` · Цель: ~${weightCutTargetKg} кг` : ''}
                  {' · '}образовательная информация, не медицинская рекомендация
                </div>
              </div>
            )}
            {(goal === 'peaking' || competitionDate) && (
              <StrengthPopupSelect
                label="Тапер"
                value={String(taperWeeks)}
                onChange={(v) => setTaperWeeks(Number(v))}
                hint="Длина тейпера (движок клампит 0..2); диапазоны практики ТА (низкий уровень доказательности, РКИ в ТА нет)."
                options={[
                  { id: '0', label: 'Без тейпера', desc: 'без разгрузочной недели' },
                  { id: '1', label: '1 неделя', desc: 'объём −45%' },
                  { id: '2', label: '2 недели', desc: '−35% → −55%' },
                ]}
              />
            )}
            {mode === 'weightlifting' && (
              <StrengthPopupSelect
                label="Стратегия попыток"
                value={contestStrategy}
                onChange={(v) => setContestStrategy(v as any)}
                options={[
                  { id: 'conservative', label: '🛡️ Консерва', desc: '90/95/100%' },
                  { id: 'balanced', label: '⚖️ Баланс', desc: '92/97/102%' },
                  { id: 'aggressive', label: '🔥 Агрессив', desc: '93/98/102%' },
                ]}
              />
            )}
            {mode === 'weightlifting' && (
              <Field label="Entry total (кг)">
                <input
                  type="number"
                  aria-label="Entry total (кг)"
                  value={entryTotalKg}
                  onChange={(e) => setEntryTotalKg(e.target.value)}
                  style={INPUT}
                  placeholder="пусто = сумма ПМ"
                />
              </Field>
            )}
            {mode === 'weightlifting' && (
              <BbRowSwitch
                checked={attemptsFromForecast}
                onChange={setAttemptsFromForecast}
                icon="🎯"
                accent="#30d158"
                ariaLabel="Заявки от прогноза пика"
                title="Заявки от прогноза пика"
                desc="Иначе — от текущего ПМ"
              />
            )}
            {mode === 'weightlifting' && level === 'beginner' && (
              <SectionCard
                icon="🎓"
                title="Готовность новичка (IWF L1)"
                subtitle="Полные рывок/толчок — после power-элементов"
                collapsible
                defaultOpen={false}
                summary={
                  plan?.readiness
                    ? plan.readiness.stage === 'full'
                      ? 'классика разблокирована'
                      : 'power/hang-блок'
                    : 'не оценено'
                }
              >
                <BbRowSwitch
                  checked={!!beginnerReadiness?.powerClean}
                  onChange={(v) => setBeginnerReadiness((st) => ({ ...(st || {}), powerClean: v }))}
                  icon="🏋️"
                  accent="#30d158"
                  ariaLabel="Power clean"
                  title="Силовое взятие (power clean)"
                />
                <BbRowSwitch
                  checked={!!beginnerReadiness?.powerSnatch}
                  onChange={(v) => setBeginnerReadiness((st) => ({ ...(st || {}), powerSnatch: v }))}
                  icon="🏋️"
                  accent="#30d158"
                  ariaLabel="Power snatch"
                  title="Силовой рывок (power snatch)"
                />
                <BbRowSwitch
                  checked={!!beginnerReadiness?.powerJerk}
                  onChange={(v) => setBeginnerReadiness((st) => ({ ...(st || {}), powerJerk: v }))}
                  icon="🏋️"
                  accent="#30d158"
                  ariaLabel="Power jerk"
                  title="Силовой толчок (power jerk)"
                />
                <BbRowSwitch
                  checked={!!beginnerReadiness?.snatchBalance}
                  onChange={(v) => setBeginnerReadiness((st) => ({ ...(st || {}), snatchBalance: v }))}
                  icon="⚖️"
                  accent="#30d158"
                  ariaLabel="Snatch balance"
                  title="Рывковый баланс (snatch balance)"
                />
                <BbRowSwitch
                  checked={!!beginnerReadiness?.overheadSquat}
                  onChange={(v) => setBeginnerReadiness((st) => ({ ...(st || {}), overheadSquat: v }))}
                  icon="🙆"
                  accent="#30d158"
                  ariaLabel="Overhead squat"
                  title="Присед над головой (рекомендательно)"
                />
                {plan?.readiness?.note && (
                  <div style={{ fontSize: 11, color: '#fff', opacity: 0.85 }}>{plan.readiness.note}</div>
                )}
              </SectionCard>
            )}
            {sex === 'female' && (
              <>
                <SectionCard
                  icon="♀"
                  title="Женский скрининг"
                  subtitle="Подсказки, не диагноз"
                  collapsible
                  defaultOpen={false}
                  summary={plan?.female?.flags?.length ? `${plan.female.flags.length} флаг(ов)` : 'без флагов'}
                >
                  <BbRowSwitch
                    checked={!!femaleScreen?.pelvicFloor}
                    onChange={(v) => setFemaleScreen((st) => ({ ...(st || {}), pelvicFloor: v }))}
                    icon="🩺"
                    accent="#30d158"
                    ariaLabel="Тазовое дно"
                    title="Тазовое дно (скрининг)"
                  />
                  <BbRowSwitch
                    checked={!!femaleScreen?.kneePain}
                    onChange={(v) => setFemaleScreen((st) => ({ ...(st || {}), kneePain: v }))}
                    icon="🦵"
                    accent="#30d158"
                    ariaLabel="Колено"
                    title="Боль в колене"
                  />
                  <BbRowSwitch
                    checked={!!femaleScreen?.shoulderPain}
                    onChange={(v) => setFemaleScreen((st) => ({ ...(st || {}), shoulderPain: v }))}
                    icon="🦾"
                    accent="#30d158"
                    ariaLabel="Плечо"
                    title="Боль в плече"
                  />
                  <BbRowSwitch
                    checked={!!femaleScreen?.wristPain}
                    onChange={(v) => setFemaleScreen((st) => ({ ...(st || {}), wristPain: v }))}
                    icon="✋"
                    accent="#30d158"
                    ariaLabel="Кисть"
                    title="Боль в кисти"
                  />
                  <BbRowSwitch
                    checked={!!femaleScreen?.menopause}
                    onChange={(v) => setFemaleScreen((st) => ({ ...(st || {}), menopause: v }))}
                    icon="🌡️"
                    accent="#30d158"
                    ariaLabel="Менопауза"
                    title="Менопауза"
                  />
                  <StrengthPopupSelect
                    label="Фаза цикла"
                    value={femalePhaseMode}
                    onChange={(v) =>
                      setFemalePhaseMode(v === 'calendar' ? 'calendar' : v === 'symptoms' ? 'symptoms' : 'off')
                    }
                    hint="По самочувствию — чек-ин ≤2.5/5 снижает объём на ваш %; календарные фазовые нормы не доказаны."
                    options={[
                      { id: 'off', label: 'Не учитывать', desc: 'доказательств обязательных коррекций нет' },
                      { id: 'calendar', label: 'Календарь', desc: 'ваш старт цикла и ваш % снижения' },
                      { id: 'symptoms', label: 'По самочувствию', desc: 'чек-ин ≤2.5/5 → ваш %' },
                    ]}
                  />
                  {femalePhaseMode === 'symptoms' && (
                    <StrengthPopupSelect
                      label="Снижение по самочувствию"
                      value={String(femaleSymptomPct)}
                      onChange={(v) => setFemaleSymptomPct(Number(v) || 0)}
                      hint="Ваш % снижения объёма при чек-ине ≤2.5/5 — параметр настройки, не норма из литературы."
                      options={[0, 5, 10, 15, 20].map((n) => ({
                        id: String(n),
                        label: n ? `−${n}%` : 'Выкл',
                        desc: 'при чек-ине ≤2.5',
                      }))}
                    />
                  )}
                  {femalePhaseMode === 'calendar' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
                      <Field label="Первый день цикла">
                        <input
                          type="date"
                          aria-label="Первый день цикла"
                          value={femaleCycleStart}
                          onChange={(e) => setFemaleCycleStart(e.target.value)}
                          style={INPUT}
                        />
                      </Field>
                      <StrengthPopupSelect
                        label="Длина цикла"
                        value={String(femaleCycleLen)}
                        onChange={(v) => setFemaleCycleLen(Number(v) || 28)}
                        options={[21, 24, 26, 28, 30, 32, 35].map((n) => ({
                          id: String(n),
                          label: `${n} дн`,
                          desc: '',
                        }))}
                      />
                      <StrengthPopupSelect
                        label="Снижение в лютеиновой"
                        value={String(femaleLutealPct)}
                        onChange={(v) => setFemaleLutealPct(Number(v) || 0)}
                        options={[0, 5, 10, 15, 20].map((n) => ({
                          id: String(n),
                          label: n ? `−${n}%` : 'Выкл',
                          desc: 'ваш параметр',
                        }))}
                      />
                    </div>
                  )}
                  {(plan?.female?.prompts || []).slice(0, 3).map((pr, i) => (
                    <div key={i} style={{ fontSize: 11, color: '#fff', opacity: 0.85 }}>
                      ♀ {pr}
                    </div>
                  ))}
                </SectionCard>
                <StrengthPelvicFloorCard />
              </>
            )}
            {(() => {
              const m = mastersInfo(age, sex);
              return m ? (
                <>
                  <InfoBanner tone="info">
                    Masters {m.ageGroup} · частота ≤{m.frequencyCap}/нед
                  </InfoBanner>
                  <StrengthPopupSelect
                    label="Объём masters"
                    value={String(mastersVolPct)}
                    onChange={(v) => setMastersVolPct(Number(v) || 0)}
                    options={[0, 5, 10, 15, 20].map((n) => ({
                      id: String(n),
                      label: n ? `−${n}%` : 'Без снижения',
                      desc: n ? 'ваш параметр' : 'норм «% от молодых» в источниках нет',
                    }))}
                  />
                </>
              ) : null;
            })()}
            {acwr && (
              <InfoBanner tone={acwr.zone === 'dangerous' ? 'warn' : acwr.zone === 'caution' ? 'warn' : 'info'}>
                <Highlight
                  color={acwr.zone === 'dangerous' ? '#ff3b30' : acwr.zone === 'caution' ? '#ff9f0a' : '#30d158'}
                >
                  ACWR {acwr.ratio}
                </Highlight>{' '}
                · {ruLabel(ZONE_RU, acwr.zone)}{' '}
                {acwr.zone === 'dangerous'
                  ? '— объём ×0.60, RIR+2'
                  : acwr.zone === 'caution'
                    ? '— объём ×0.85, RIR+1'
                    : '— оптимум'}
              </InfoBanner>
            )}
            {hrv && (
              <InfoBanner tone={hrv.zone === 'dangerous' ? 'warn' : hrv.zone === 'caution' ? 'warn' : 'info'}>
                <Highlight
                  color={hrv.zone === 'dangerous' ? '#ff3b30' : hrv.zone === 'caution' ? '#ff9f0a' : '#30d158'}
                >
                  HRV {hrv.ewma ?? hrv.last} мс
                </Highlight>{' '}
                · {hrv.zone} · mean {hrv.mean}±{hrv.sd}
              </InfoBanner>
            )}
            {(() => {
              const sn = workMax.snatch || 0,
                cj = workMax.cleanJerk || workMax.clean || 0,
                sq = workMax.backSquat || 0,
                dl = workMax.deadlift || 0;
              const warns: string[] = [];
              if (sn && cj && sn > cj) warns.push('Рывок > толчка — проверьте ПМ');
              if (cj && sq && cj > sq) warns.push('Толчок > приседа — редко');
              if (sq && dl && sq > dl) warns.push('Присед > тяги — проверьте');
              return warns.length ? <InfoBanner tone="warn">{warns.join(' · ')}</InfoBanner> : null;
            })()}
            <button type="button" onClick={pullFromProfile} style={{ ...BTN, flex: 1 }}>
              ⟡ Из профиля
            </button>
          </SectionCard>

          <SectionCard
            icon="🏆"
            title="Стронг-PRO"
            subtitle="Класс · хват · RPE-cap · модель"
            collapsible
            defaultOpen={false}
            summary={
              cycleId
                ? 'не применяется к циклу'
                : `${mode === 'strongman' ? (weightClass || weightClassFor(bodyweight, sex as any)) + ' · ' : ''}RPE≤${rpeCap} · ${blockModel}`
            }
          >
            {!cycleId ? (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  {mode === 'strongman' && (
                    <StrengthPopupSelect
                      label="Весовая"
                      value={weightClass || weightClassFor(bodyweight, sex as any)}
                      onChange={(v) => setWeightClass(v)}
                      options={[
                        { id: '', label: `Авто (${weightClassFor(bodyweight, sex as any)})` },
                        ...smWeightClassesFor(sex as any)
                          .filter((c) => c.id !== 'open')
                          .map((c) => ({ id: c.id, label: c.label })),
                        { id: 'open', label: 'Open' },
                      ]}
                    />
                  )}
                  <StrengthPopupSelect
                    label="Хват становой"
                    value={deadliftGrip}
                    onChange={(v) => setDeadliftGrip(v as any)}
                    options={[
                      { id: 'overhand', label: 'Верхний' },
                      { id: 'straps', label: 'Лямки' },
                      { id: 'mixed', label: 'Разнохват' },
                    ]}
                  />
                  <StrengthPopupSelect
                    label="RPE-cap топа"
                    value={String(rpeCap)}
                    onChange={(v) => setRpeCap(Number(v))}
                    hint="Порог RPE для автоснижения веса сета на −2.5% — эвристика приложения, не автоправка задним числом."
                    options={RPE_CAP_OPTIONS.map((r) => ({
                      id: String(r),
                      label: `RPE ${r}`,
                      desc: r === 9.5 ? 'дефолт' : '',
                    }))}
                  />
                  <StrengthPopupSelect
                    label="Модель"
                    value={blockModel}
                    onChange={(v) => setBlockModel(v as any)}
                    hint="strong5/toro4/wave — варианты структуры мезоцикла; выбор влияет на делоды/волну."
                    options={SS_BLOCK_MODELS.map((m) => ({ id: m.id, label: m.label, desc: m.desc }))}
                  />
                </div>
                <div
                  style={{
                    fontSize: 11,
                    color: '#fff',
                    background: 'rgba(255,255,255,0.04)',
                    padding: '7px 10px',
                    borderRadius: 9,
                  }}
                >
                  {mode === 'strongman'
                    ? weightClassLine(bodyweight, weightClass || weightClassFor(bodyweight, sex as any), sex as any)
                    : 'Весовая категория — только для стронга (у ТА — IWF-категории)'}
                </div>
                {mode === 'weightlifting' && (
                  <StrengthPopupSelect
                    label="Категория IWF"
                    value={String(wlCategoryKg)}
                    onChange={(v) => setWlCategoryKg(Number(v) || 0)}
                    options={[
                      { id: '0', label: 'Авто (по весу)', desc: 'как считает приложение' },
                      ...(sex === 'female'
                        ? [49, 53, 57, 61, 69, 77, 86, 999]
                        : [60, 65, 70, 75, 85, 95, 110, 999]
                      ).map((n) => ({
                        id: String(n),
                        label: n === 999 ? `+${sex === 'female' ? 86 : 110}` : String(n),
                        desc: '',
                      })),
                    ]}
                  />
                )}
                {deadliftGrip === 'mixed' && (
                  <InfoBanner tone="warn">
                    Разнохват: на ≥85% — 100% разрывов бицепса на супинированной руке (PMC8237209) → hook/лямки. Камень:
                    руки-канаты, локти прямые.
                  </InfoBanner>
                )}
                <BbRowSwitch
                  checked={autoDeload}
                  onChange={setAutoDeload}
                  icon="🔄"
                  accent="#30d158"
                  ariaLabel="Делоды 4/7/11 (≥8 нед)"
                  title="Делоды 4/7/11 (≥8 нед)"
                />
                <BbRowSwitch
                  checked={conditioningDay}
                  onChange={setConditioningDay}
                  icon="🏃"
                  accent="#30d158"
                  ariaLabel="Отдельный cond_day (стронг GPP)"
                  title="Отдельный cond_day"
                  desc="стронг GPP"
                />
                <div style={{ fontSize: 10, color: '#fff', opacity: 0.85 }}>{DELOAD_VS_TAPER_NOTE}</div>
              </>
            ) : (
              <div
                style={{
                  fontSize: 11,
                  color: '#fff',
                  background: 'rgba(255,255,255,0.04)',
                  padding: '7px 10px',
                  borderRadius: 9,
                }}
              >
                Эти настройки не применяются к выбранному циклу — они для параметрической сборки.
              </div>
            )}
          </SectionCard>

          <SectionCard
            icon="🏋️"
            title="Рабочие максимумы"
            subtitle="Олимпийка + сила · стронг — ниже"
            collapsible
            defaultOpen={false}
            summary={`${(['backSquat', 'frontSquat', 'deadlift', 'snatch', 'cleanJerk', 'overheadPress'] as const).filter((k) => ((workMax as any)[k] || 0) > 0 || (k === 'frontSquat' && ((workMax as any).backSquat || 0) > 0)).length}/6 ПМ`}
            status={
              (['backSquat', 'frontSquat', 'deadlift', 'snatch', 'cleanJerk', 'overheadPress'] as const).some(
                (k) => ((workMax as any)[k] || 0) > 0,
              )
                ? 'ok'
                : undefined
            }
          >
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px,1fr))', gap: 8 }}>
              {(['backSquat', 'frontSquat', 'deadlift', 'snatch', 'cleanJerk', 'overheadPress'] as const).map((k) => (
                <Field key={k} label={WM_LABEL_RU[k] || k}>
                  <input
                    type="number"
                    aria-label={`${WM_LABEL_RU[k] || k}, кг`}
                    value={(workMax as any)[k] || ''}
                    min={0}
                    max={1000}
                    onChange={(e) => updateWorkMaxField(k, e.target.value)}
                    style={{ ...INPUT, fontVariantNumeric: 'tabular-nums' }}
                    placeholder="кг"
                  />
                </Field>
              ))}
            </div>
            {mode !== 'weightlifting' && (
              <>
                <Divider />
                <GroupHeading
                  icon="🪨"
                  text="Стронг-ивенты"
                  desc="Йок / фермер / рама / хус / камень / лог · отдельные ПМ"
                  strong
                />
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px,1fr))', gap: 8 }}>
                  {(
                    [
                      'yokeWalk',
                      'farmersWalk',
                      'frameCarry',
                      'husafellCarry',
                      'atlasStone',
                      'sandbagLoad',
                      'kegToss',
                      'carDeadlift',
                      'axlePress',
                      'logPress',
                      'tire',
                      'sled',
                    ] as const
                  ).map((k) => (
                    <Field key={k} label={WM_LABEL_RU[k] || k}>
                      <input
                        type="number"
                        aria-label={`${WM_LABEL_RU[k] || k}, кг`}
                        value={(workMax as any)[k] || ''}
                        min={0}
                        max={1000}
                        onChange={(e) => updateWorkMaxField(k, e.target.value)}
                        style={{ ...INPUT, fontVariantNumeric: 'tabular-nums', borderColor: 'rgba(255,159,10,0.22)' }}
                        placeholder="кг"
                      />
                    </Field>
                  ))}
                </div>
              </>
            )}
          </SectionCard>

          <SectionCard
            icon="🎛️"
            title="Упражнения и лимит времени"
            subtitle="Исключения/предпочтения (TP-B-02) и потолок длительности сессии (TP-B-08)"
            summary={`Исключено: ${excludedExercises.length || '—'} · предпочтительно: ${favoriteExercises.length || '—'}${sessionDurationCapMin != null ? ` · лимит ${sessionDurationCapMin} мин` : ''}`}
          >
            <div data-ss="exercise-preferences" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Field label="Исключённые упражнения (id через запятую)">
                <input
                  type="text"
                  data-ss="excluded-exercises"
                  aria-label="Исключённые упражнения — id через запятую"
                  placeholder="id через запятую, напр. back_squat, deadlift"
                  value={excludedExercisesText}
                  onChange={(e) => setExcludedExercisesText(e.target.value)}
                  style={{ ...INPUT, minHeight: 44 }}
                />
              </Field>
              <div
                data-ss="excluded-exercises-hint"
                style={{ fontSize: 12, color: TEXT_2, opacity: 0.86, lineHeight: 1.45 }}
              >
                id из каталога SS (101 id); исключённые не попадут в план
              </div>
              <Field label="Предпочтительные упражнения (id через запятую)">
                <input
                  type="text"
                  data-ss="favorite-exercises"
                  aria-label="Предпочтительные упражнения — id через запятую"
                  placeholder="предпочтительные упражнения — id через запятую"
                  value={favoriteExercisesText}
                  onChange={(e) => setFavoriteExercisesText(e.target.value)}
                  style={{ ...INPUT, minHeight: 44 }}
                />
              </Field>
              <div
                data-ss="favorite-exercises-hint"
                style={{ fontSize: 12, color: TEXT_2, opacity: 0.86, lineHeight: 1.45 }}
              >
                id из каталога SS (101 id); предпочтительные получают приоритет в выборе, если доступны
              </div>
              {(excludedExercises.length > 0 || favoriteExercises.length > 0) && (
                <div
                  data-ss="exercise-preferences-parsed"
                  style={{ fontSize: 12, color: '#fff', opacity: 0.86, lineHeight: 1.45, overflowWrap: 'anywhere' }}
                >
                  Распознано: исключено {excludedExercises.length ? excludedExercises.join(', ') : '—'} ·
                  предпочтительно {favoriteExercises.length ? favoriteExercises.join(', ') : '—'}
                </div>
              )}
              <Divider />
              <Field
                label="Лимит длительности сессии, мин (20–300)"
                hint="пусто = без лимита; 20–300 мин; сокращает аксессуары/сеты, primary сохраняются"
              >
                <input
                  type="number"
                  data-ss="session-duration-cap"
                  aria-label="Лимит длительности сессии, минут"
                  min={20}
                  max={300}
                  step={5}
                  value={sessionDurationCapMin ?? ''}
                  placeholder="пусто = без лимита"
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (String(raw).trim() === '') {
                      setSessionDurationCapMin(null);
                      return;
                    }
                    const n = Number(raw);
                    setSessionDurationCapMin(Number.isFinite(n) ? n : null);
                  }}
                  style={{ ...INPUT, minHeight: 44, fontVariantNumeric: 'tabular-nums' }}
                />
              </Field>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {[45, 60, 90].map((n) => (
                  <button
                    key={n}
                    type="button"
                    data-ss={`session-cap-${n}`}
                    aria-pressed={sessionDurationCapMin === n}
                    aria-label={`Лимит сессии ${n} минут`}
                    onClick={() => setSessionDurationCapMin(n)}
                    style={{ ...(sessionDurationCapMin === n ? CHIP_ACTIVE : CHIP), minHeight: 44 }}
                  >
                    {n} мин
                  </button>
                ))}
                <button
                  type="button"
                  data-ss="session-cap-none"
                  aria-pressed={sessionDurationCapMin == null}
                  aria-label="Без лимита длительности сессии"
                  onClick={() => setSessionDurationCapMin(null)}
                  style={{ ...(sessionDurationCapMin == null ? CHIP_ACTIVE : CHIP), minHeight: 44 }}
                >
                  Без лимита
                </button>
              </div>
              {sessionDurationCapMin != null && (sessionDurationCapMin < 20 || sessionDurationCapMin > 300) && (
                <InfoBanner tone="warn" live={false}>
                  Лимит сессии: допустимо 20–300 мин (сейчас {sessionDurationCapMin}) — сборка будет остановлена до
                  исправления.
                </InfoBanner>
              )}
            </div>
          </SectionCard>

          <SectionCard
            icon="📈"
            title="LVP калибровка"
            subtitle="Скорость — нагрузка (Wood 2026 peak) 50/65/75/90%"
            accent
            collapsible
            defaultOpen={false}
            summary={lvpResult ? `${lvpLift} · r² ${lvpResult.r2}` : 'не калиброван'}
            status={lvpResult ? 'ok' : undefined}
          >
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <StrengthPopupSelect
                label="Лифт"
                value={lvpLift}
                onChange={(v) => setLvpLift(v)}
                options={[
                  { id: 'snatch', label: '🏋️ Рывок' },
                  { id: 'clean', label: '🏋️ Толчок' },
                  { id: 'squat', label: '🦵 Присед' },
                  { id: 'deadlift', label: '🏋️ Тяга' },
                  { id: 'yoke_walk', label: '🚜 Йок' },
                  { id: 'farmers_walk', label: '🚜 Фермер' },
                ]}
              />
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => {
                    const res = calibrateLVP(lvpLift, lvpPoints as any);
                    if (res) {
                      saveLVPProfile(res);
                      setLvpResult(res);
                      setMsg(`✦ LVP ${lvpLift} r² ${res.r2} ${res.valid ? '✅' : '⚠️'}`);
                      clearMsgLater(2000);
                    } else {
                      setMsg('⚠ Need ≥3 точки с покрытием 20%');
                      clearMsgLater(2000);
                    }
                  }}
                  style={{ ...BTN_PRIMARY, flex: 1 }}
                >
                  Калибровать
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const all = loadLVPProfiles();
                    setMsg(`LVP профилей: ${Object.keys(all).join(', ') || '—'}`);
                    clearMsgLater(2000);
                  }}
                  style={BTN}
                >
                  Показать
                </button>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
              {lvpPoints.map((pt, idx) => (
                <div
                  key={idx}
                  style={{
                    background: 'rgba(0,0,0,0.16)',
                    padding: '10px',
                    borderRadius: 12,
                    border: '0.5px solid rgba(255,255,255,0.07)',
                  }}
                >
                  <div style={{ fontSize: 10, color: '#fff', marginBottom: 4 }}>{Math.round(pt.pct * 100)}% → м/с</div>
                  <input
                    type="number"
                    step={0.05}
                    aria-label={`Скорость ${Math.round(pt.pct * 100)}%, м/с`}
                    value={pt.velocity || ''}
                    onChange={(e) => {
                      const v = Number(e.target.value) || 0;
                      setLvpPoints((s) => s.map((p, i) => (i === idx ? { ...p, velocity: v } : p)));
                    }}
                    style={{ ...INPUT, fontSize: 14, fontWeight: 700, padding: '10px 8px', minHeight: 48 }}
                    placeholder="1.80"
                  />
                  <div style={{ fontSize: 10, color: velocityTypeForLift(lvpLift) === 'peak' ? '#22c55e' : '#f59e0b' }}>
                    {velocityTypeForLift(lvpLift) === 'peak' ? 'peak' : 'mpv'}
                  </div>
                </div>
              ))}
            </div>
            {lvpResult && (
              <div
                style={{
                  fontSize: 10,
                  color: lvpResult.valid ? '#22c55e' : '#f59e0b',
                  background: lvpResult.valid ? 'rgba(34,197,94,0.08)' : 'rgba(245,158,11,0.08)',
                  padding: '6px 8px',
                  borderRadius: 8,
                  border: `0.5px solid ${lvpResult.valid ? 'rgba(34,197,94,0.18)' : 'rgba(245,158,11,0.18)'}`,
                }}
              >
                r² {lvpResult.r2} slope {lvpResult.slope} intercept {lvpResult.intercept}{' '}
                {lvpResult.valid ? '✅ валиден ≥0.85' : '⚠ проверьте'} · e1RM пример{' '}
                {estimate1RMFromVelocitySS(80, lvpResult.valid ? (velocityForLVP(lvpResult, 0.8) ?? 0) : 0, lvpLift) ||
                  '—'}
                кг
              </div>
            )}
          </SectionCard>

          {renderNavRow(prevVisibleStep('athlete'), nextVisibleStep('athlete'))}
        </div>
      )}

      {step === 'outside' && workMode !== 'quick' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <SectionCard
            icon="🏃"
            title="Вне зала — поле / кроссфит"
            subtitle="ACWR и объём зала ×"
            accent={outsideEnabled}
          >
            <GroupHeading icon="📊" text="Нагрузка вне зала" desc="Поле, кроссфит, GPP — декремент объёма зала" />
            <BbRowSwitch
              checked={outsideEnabled}
              onChange={setOutsideEnabled}
              icon="🏃"
              accent="#30d158"
              ariaLabel="Учитывать внезальную нагрузку"
              title="Учитывать внезальную нагрузку"
              desc={outsideEnabled ? 'включено — объём зала корректируется' : 'выкл — только зал'}
            />
            {outsideEnabled && outside && (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px,1fr))', gap: 10 }}>
                  <Field label="Сессий / нед" hint={`${outside.sessionsPerWeek}×`}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <input
                        type="range"
                        aria-label="Вне зала: сессий в неделю"
                        min={0}
                        max={6}
                        value={outside.sessionsPerWeek}
                        onChange={(e) => setOutside((o) => (o ? { ...o, sessionsPerWeek: Number(e.target.value) } : o))}
                        style={{ flex: 1 }}
                      />
                      <Highlight>{outside.sessionsPerWeek}×</Highlight>
                    </div>
                  </Field>
                  <Field label="Длительность" hint={`${outside.avgDurationMin} мин`}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <input
                        type="range"
                        aria-label="Вне зала: длительность, мин"
                        min={30}
                        max={180}
                        step={10}
                        value={outside.avgDurationMin}
                        onChange={(e) => setOutside((o) => (o ? { ...o, avgDurationMin: Number(e.target.value) } : o))}
                        style={{ flex: 1 }}
                      />
                      <Highlight>{outside.avgDurationMin}′</Highlight>
                    </div>
                  </Field>
                  <Field label="RPE" hint={`RPE ${outside.avgSRPE}`}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <input
                        type="range"
                        aria-label="Вне зала: RPE"
                        min={1}
                        max={10}
                        value={outside.avgSRPE}
                        onChange={(e) => setOutside((o) => (o ? { ...o, avgSRPE: Number(e.target.value) } : o))}
                        style={{ flex: 1 }}
                      />
                      <Highlight
                        color={outside.avgSRPE >= 8 ? '#ff3b30' : outside.avgSRPE >= 6 ? '#ff9f0a' : '#30d158'}
                      >
                        RPE {outside.avgSRPE}
                      </Highlight>
                    </div>
                  </Field>
                </div>
                <InfoBanner
                  tone={
                    outsideMetrics?.interference === 'high'
                      ? 'warn'
                      : outsideMetrics?.interference === 'medium'
                        ? 'info'
                        : 'ok'
                  }
                >
                  {outsideMetrics ? (
                    <span>
                      <Highlight color={outsideMetrics.interference === 'high' ? '#ff9f0a' : '#30d158'}>
                        {outsideMetrics.weeklyLoad} load
                      </Highlight>{' '}
                      → объём <Highlight>×{outsideMetrics.volumeMultiplier}</Highlight> ({outsideMetrics.interference})
                    </span>
                  ) : (
                    'Вне зала: нет данных — объём 100%'
                  )}
                </InfoBanner>
              </>
            )}
          </SectionCard>
          {diaryLoad != null &&
            (() => {
              // Волна 15: «высоко» — относительный сигнал ACWR (caution/dangerous),
              // а не абсолютный порог 30 (с v2 `load` — кг тоннажа, 7д почти всегда >30).
              const diaryHigh = acwr?.zone === 'caution' || acwr?.zone === 'dangerous';
              const diaryColor = diaryHigh ? '#ff9f0a' : acwr ? '#30d158' : TEXT_2;
              return (
                <div data-ss="diary-load">
                  <InfoBanner tone={diaryHigh ? 'warn' : 'info'}>
                    Дневник: нагрузка 7д ≈ <Highlight color={diaryColor}>{diaryLoad}</Highlight> кг тоннажа{' '}
                    {diaryHigh
                      ? '— высоко относительно обычного, лёгкую неделю?'
                      : acwr
                        ? '— в пределах обычного'
                        : '— мало данных для ACWR'}{' '}
                    {acwr && (
                      <span>
                        · ACWR <Highlight>{acwr.ratio}</Highlight> · {ruLabel(ZONE_RU, acwr.zone)}
                      </span>
                    )}
                  </InfoBanner>
                </div>
              );
            })()}
          {renderNavRow(prevVisibleStep('outside'), nextVisibleStep('outside'))}
        </div>
      )}

      {step === 'split' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {workMode === 'quick' && (
            <div data-ss="quick-safety-banner">
              {(() => {
                const flagged = !!(painSafety.stop || painSafety.caution);
                return (
                  <InfoBanner tone={flagged ? 'warn' : 'info'} live={false}>
                    <div style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                      {flagged
                        ? `Боль/красные флаги отмечены: повышения ограничены. Откройте проверку боли/флагов.${painSafety.note ? ` Причина: ${painSafety.note}.` : ''}`
                        : painSafety.checked
                          ? 'Проверка боли/флагов: отметка сохранена, красных флагов и стопа нет.'
                          : 'Проверка боли/флагов не проводилась — это не значит „всё хорошо“.'}
                    </div>
                    {flagged && (
                      <button
                        type="button"
                        data-ss="quick-open-pain"
                        aria-label="Открыть проверку боли и флагов"
                        onClick={() => {
                          handleSelectWorkMode('pro');
                          if (plan) go('quality');
                          else {
                            setMsg('Режим Про: проверка боли/флагов на шаге «Качество» после сборки');
                            clearMsgLater(2600);
                          }
                        }}
                        style={{ ...BTN_SMALL, minHeight: 44, marginTop: 6 }}
                      >
                        Открыть проверку боли/флагов
                      </button>
                    )}
                  </InfoBanner>
                );
              })()}
            </div>
          )}
          {workMode === 'quick' && (
            <StrengthPedContextCard
              substances={pedSubstances}
              phase={pedPhase}
              contested={pedContested}
              workMode="quick"
              onPhaseChange={setPedPhase}
              onContestedChange={setPedContested}
              onOpenPharma={handleOpenPharma}
              defaultOpen={false}
              compact
            />
          )}
          <SectionCard
            icon="✨"
            title="Рекомендация"
            subtitle="Подбор сплита по режиму · дням · уровню"
            accent
            collapsible
            defaultOpen={false}
            summary={
              patternId
                ? `Выбран: ${STRENGTH_SPORT_PATTERNS.find((p) => p.id === patternId)?.name}`
                : recommendStrengthSportPattern(mode, days, level, goal, equipment).name
            }
            status="ok"
          >
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, color: '#fff' }}>Рекомендуем:</span>
              <Highlight color={modeColor}>
                {recommendStrengthSportPattern(mode, days, level, goal, equipment).name}
              </Highlight>
              <Badge color={modeColor} bg={`${modeColor}12`} border={`${modeColor}22`}>
                {patternFrequencyLabel(recommendStrengthSportPattern(mode, days, level, goal, equipment))}
              </Badge>
            </div>
            <div style={{ fontSize: 11, color: '#fff' }}>
              Дней {days}× · Режим {mode === 'weightlifting' ? 'ТА' : mode === 'strongman' ? 'Стронг' : 'Гибрид'} ·
              Уровень {ruLabel(LEVEL_RU, level)} · {patternId ? 'выбран вручную' : 'авто — тапните карточку ниже'}
            </div>
          </SectionCard>
          {blockModel === 'wave' && !cycleId && (
            <SectionCard icon="🌊" title="Превью волны" subtitle="heavy/medium/light по неделям (DUP)">
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {Array.from({ length: weeks }, (_, i) => i + 1).map((wn) => (
                  <span
                    key={wn}
                    style={{
                      fontSize: 10,
                      padding: '3px 7px',
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.05)',
                      border: '0.5px solid rgba(255,255,255,0.08)',
                      color: '#fff',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    Н{wn}·{wn % 3 === 1 ? 'тяж' : wn % 3 === 2 ? 'средн' : 'лёгк'}
                  </span>
                ))}
              </div>
            </SectionCard>
          )}
          <SectionCard
            icon="📚"
            title="Интернет-цикл"
            subtitle="Дословные программы ТА/стронга · перекрывает сплит ниже"
            accent={!!cycleId}
          >
            {!cycleId && rankedCycles.filter((r) => !r.blocked).length > 0 && (
              <div style={{ fontSize: 11, color: '#fff' }}>
                💡 Рекомендуем цикл:{' '}
                <Highlight color={modeColor}>{rankedCycles.filter((r) => !r.blocked)[0].cycle.meta.title}</Highlight>
              </div>
            )}
            <StrengthPopupSelect
              label="Цикл"
              value={cycleId}
              onChange={(v) => {
                const tpl = v ? getSSCycleById(v) : null;
                if (tpl && tpl.meta.mode !== mode) {
                  setMsg(`⚠ Цикл «${tpl.meta.title}» относится к другому режиму (${ruLabel(MODE_RU, mode)})`);
                  clearMsgLater(2600);
                  return;
                }
                setCycleId(v);
                if (tpl) {
                  setWeeks(tpl.meta.weeks);
                  setDays(tpl.meta.sessionsPerWeek);
                }
              }}
              strong={mode === 'strongman'}
              options={[
                { id: '', label: 'Без цикла — параметрический план', desc: 'сплит ниже' },
                ...rankedCycles
                  .filter((r) => !r.blocked)
                  .map((r) => ({
                    id: r.cycle.meta.id,
                    label: `${r.fit === 'exact' ? '✅ ' : r.fit === 'close' ? '🔹 ' : '▫️ '}${r.cycle.meta.title}`,
                    desc: `${r.cycle.meta.weeks}нед · ${r.cycle.meta.sessionsPerWeek}${r.cycle.meta.sessionsPerWeekMax ? `→${r.cycle.meta.sessionsPerWeekMax}` : ''}× · ${r.reasons.slice(0, 2).join(' · ')}`,
                  })),
              ]}
            />
            {cycleTpl && (
              <div
                data-ss="cycle-current"
                data-cycle-id={cycleTpl.meta.id}
                style={{ fontSize: 12, fontWeight: 700, color: '#fff', lineHeight: 1.45, overflowWrap: 'anywhere' }}
              >
                Выбранный цикл: {cycleTpl.meta.title} ({cycleTpl.meta.id})
              </div>
            )}
            {rankedCycles.some((r) => r.blocked) && (
              <InfoBanner tone="warn">
                {rankedCycles
                  .filter((r) => r.blocked)
                  .map((r) => `${r.cycle.meta.title}: ${r.blocked}`)
                  .join(' · ')}
              </InfoBanner>
            )}
            {cycleId && (
              <>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <ChipToggle active={cycleMode === 'faithful'} onClick={() => setCycleMode('faithful')}>
                    📜 Дословно (дефолт)
                  </ChipToggle>
                  <ChipToggle active={cycleMode === 'adapt'} onClick={() => setCycleMode('adapt')}>
                    🛡️ Адаптировать (ACWR)
                  </ChipToggle>
                </div>
                <div
                  data-ss-hint="1"
                  style={{
                    fontSize: 10.5,
                    color: '#fff',
                    opacity: 0.72,
                    lineHeight: 1.45,
                    overflowWrap: 'anywhere',
                  }}
                >
                  faithful — дословно из шаблона; adapt — с гардами ACWR/VBT билдера.
                </div>
                <div
                  style={{
                    fontSize: 10,
                    color: '#fff',
                    background: 'rgba(255,255,255,0.03)',
                    padding: '6px 8px',
                    borderRadius: 8,
                    border: '0.5px solid rgba(255,255,255,0.06)',
                  }}
                >
                  {cycleMode === 'faithful'
                    ? 'Дословно: сеты/повторы/% 1-в-1 из источника, без авто-срезок объёма. Травмы и фолбэк снарядов действуют всегда.'
                    : 'Адаптировать: поверх дословного — срезки ACWR/outside и дрейф ПМ по лифту.'}
                </div>
                {catalogBasis && catalogBasis.cycleId === cycleId && (
                  <div data-ss="catalog-basis-banner">
                    <InfoBanner tone="info" live={false}>
                      Основа: «{catalogBasis.title}» — режим {cycleMode === 'faithful' ? 'faithful' : 'adapt'}{' '}
                      (переключите на шаге Сплит).
                    </InfoBanner>
                  </div>
                )}
                {(() => {
                  const tpl = getSSCycleById(cycleId);
                  if (!tpl) return null;
                  const phaseShort: Record<string, string> = {
                    base: 'Б',
                    build: 'Н',
                    peak: 'П',
                    deload: 'Р',
                    taper: 'Т',
                    test: 'Тст',
                  };
                  const phaseOf = (wn: number) =>
                    tpl.meta.phases?.find((p) => wn >= p.weekStart && wn <= p.weekEnd)?.phase;
                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {tpl.weeks.map((wkDays, wi) => {
                          const wn = wi + 1;
                          const ph = phaseOf(wn);
                          const marks = `${(tpl.meta.mockWeeks || []).includes(wn) ? ' 🏁' : ''}${(tpl.meta.taperWeeks || []).includes(wn) ? ' 📉' : ''}${(tpl.meta.deloadWeeks || []).includes(wn) ? ' 💤' : ''}`;
                          return (
                            <span
                              key={wn}
                              style={{
                                fontSize: 10,
                                padding: '3px 7px',
                                borderRadius: 8,
                                background: 'rgba(255,255,255,0.05)',
                                border: '0.5px solid rgba(255,255,255,0.08)',
                                color: '#fff',
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              Н{wn}·{wkDays.length}д·{phaseShort[ph || ''] || '·'}
                              {marks}
                            </span>
                          );
                        })}
                      </div>
                      <div style={{ fontSize: 11, color: '#fff', lineHeight: 1.45 }}>{tpl.meta.description}</div>
                      <div style={{ fontSize: 10, color: '#fff' }}>{tpl.meta.howItWorks}</div>
                      {tpl.meta.needsSpecialty && !hasSpecialtyEquipment(equipment) && (
                        <InfoBanner tone="warn">
                          Нет спец-снарядов — ивенты заменятся (йок→фермер ×0.73, камень→мешок ×0.66) с бейджем в плане
                        </InfoBanner>
                      )}
                      {competitionDate && (tpl.meta.mockWeeks?.length || tpl.meta.taperWeeks?.length) && (
                        <InfoBanner tone="info">
                          ⚓ Якорь к старту {competitionDate}: mock нед {tpl.meta.mockWeeks?.join(',') || '—'} · тейпер
                          нед {tpl.meta.taperWeeks?.join(',') || '—'} (порядок недель не меняем)
                        </InfoBanner>
                      )}
                    </div>
                  );
                })()}
              </>
            )}
            {(() => {
              const bg = rankedCycles.find((r) => r.cycle.meta.bulgarian);
              if (!bg || !bg.blocked || !/согласие/.test(bg.blocked)) return null;
              return (
                <BbRowSwitch
                  checked={cycleConsent}
                  onChange={setCycleConsent}
                  icon="⚠️"
                  accent="#ef4444"
                  ariaLabel="Разблокировать болгарский цикл — понимаю риск daily-max"
                  title="Понимаю риск daily-max (максимумы каждый день, только advanced+, сон 8ч). Разблокировать болгарский цикл."
                />
              );
            })()}
          </SectionCard>
          {mode === 'strongman' && (
            <SectionCard
              icon="🏆"
              title="Контест — пакет ивентов"
              subtitle="Йок/лог/камни → план строит под них"
              collapsible
              defaultOpen={false}
              summary={
                contest
                  ? `${contest.name || 'Кастом'} · ${ruCount(contest.events.length, RU_EVENTS)}`
                  : 'без пакета — generic 5-фаз'
              }
              status={contest ? 'ok' : undefined}
            >
              <Field label="Пресет контеста">
                <div data-ss="presets" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {Object.entries(CONTEST_PRESETS).map(([pid, pc]) => (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => setContest(pc as StrongmanContest)}
                      style={{
                        padding: '10px 14px',
                        borderRadius: 12,
                        border: contest?.name === pc.name ? '1.5px solid #f59e0b' : '1px solid rgba(255,255,255,0.10)',
                        background:
                          contest?.name === pc.name
                            ? 'linear-gradient(135deg, rgba(245,158,11,0.22), rgba(239,68,68,0.12))'
                            : 'rgba(255,255,255,0.04)',
                        color: '#fff',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                        minHeight: 44,
                      }}
                    >
                      {pc.name}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setContest(null)}
                    style={{
                      padding: '10px 14px',
                      borderRadius: 12,
                      border: '1px solid rgba(255,255,255,0.10)',
                      background: 'rgba(255,255,255,0.04)',
                      color: '#fff',
                      fontSize: 12,
                      fontWeight: 600,
                      minHeight: 44,
                    }}
                  >
                    ✕
                  </button>
                </div>
              </Field>
              {contest && (
                <div
                  data-ss="contest"
                  style={{
                    background: 'rgba(245,158,11,0.08)',
                    border: '1px solid rgba(245,158,11,0.18)',
                    borderRadius: 10,
                    padding: 8,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#f59e0b' }}>
                      {contest.name || 'Кастом'} · {contest.events.length}
                    </span>
                    <StrengthPopupSelect
                      label="Стратегия"
                      value={contestStrategy}
                      onChange={(v) => setContestStrategy(v as any)}
                      strong
                      options={[
                        { id: 'conservative', label: '🛡️ Консерва' },
                        { id: 'balanced', label: '⚖️ Баланс' },
                        { id: 'aggressive', label: '🔥 Агрессив' },
                      ]}
                    />
                  </div>
                  {contest.events.map((ev, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        gap: 6,
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        background: 'rgba(0,0,0,0.22)',
                        padding: '8px 10px',
                        borderRadius: 12,
                        border: '0.5px solid rgba(255,255,255,0.08)',
                      }}
                    >
                      <span style={{ fontSize: 13, fontWeight: 700, color: '#fff', flex: '1 1 100px' }}>
                        {(EVENT_META as any)[ev.id]?.label || ev.id}
                      </span>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: '#f5b04c',
                          background: 'rgba(245,158,11,0.12)',
                          padding: '3px 8px',
                          borderRadius: 22,
                          border: '0.5px solid rgba(245,158,11,0.22)',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {ev.format}
                      </span>
                      <input
                        type="number"
                        aria-label={`${(EVENT_META as any)[ev.id]?.label || ev.id}: вес, кг`}
                        value={ev.weight || ''}
                        placeholder="кг"
                        onChange={(e) =>
                          setContest((c) =>
                            c
                              ? {
                                  ...c,
                                  events: c.events.map((x, i) =>
                                    i === idx ? { ...x, weight: Number(e.target.value) || 0 } : x,
                                  ),
                                }
                              : c,
                          )
                        }
                        style={{
                          width: 72,
                          minHeight: 44,
                          padding: '8px 6px',
                          fontSize: 14,
                          fontWeight: 700,
                          background: 'rgba(255,255,255,0.06)',
                          border: '0.5px solid rgba(255,255,255,0.12)',
                          borderRadius: 10,
                          color: '#fff',
                          textAlign: 'center',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      />
                      {(ev.id.includes('yoke') ||
                        ev.id.includes('farmers') ||
                        ev.id.includes('conan') ||
                        ev.id.includes('truck') ||
                        ev.id.includes('carry') ||
                        ev.id.includes('shield') ||
                        ev.id.includes('duck')) && (
                        <input
                          type="number"
                          aria-label={`${(EVENT_META as any)[ev.id]?.label || ev.id}: дистанция, м`}
                          value={ev.distanceM || ''}
                          placeholder="м"
                          onChange={(e) =>
                            setContest((c) =>
                              c
                                ? {
                                    ...c,
                                    events: c.events.map((x, i) =>
                                      i === idx ? { ...x, distanceM: Number(e.target.value) || 0 } : x,
                                    ),
                                  }
                                : c,
                            )
                          }
                          style={{
                            width: 60,
                            minHeight: 44,
                            padding: '8px 6px',
                            fontSize: 14,
                            fontWeight: 700,
                            background: 'rgba(255,159,10,0.08)',
                            border: '0.5px solid rgba(255,159,10,0.20)',
                            borderRadius: 10,
                            color: '#fff',
                            textAlign: 'center',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        />
                      )}
                      <input
                        type="number"
                        aria-label={`${(EVENT_META as any)[ev.id]?.label || ev.id}: лимит, с`}
                        value={ev.timeCapS || ''}
                        placeholder="capс"
                        onChange={(e) =>
                          setContest((c) =>
                            c
                              ? {
                                  ...c,
                                  events: c.events.map((x, i) =>
                                    i === idx ? { ...x, timeCapS: Number(e.target.value) || 0 } : x,
                                  ),
                                }
                              : c,
                          )
                        }
                        style={{
                          width: 64,
                          minHeight: 44,
                          padding: '8px 6px',
                          fontSize: 14,
                          fontWeight: 700,
                          background: 'rgba(59,130,246,0.08)',
                          border: '0.5px solid rgba(59,130,246,0.20)',
                          borderRadius: 10,
                          color: '#fff',
                          textAlign: 'center',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      />
                      <BbToggleChip
                        checked={!!ev.turn}
                        accent="#f59e0b"
                        label="разв."
                        ariaLabel="Разворот"
                        onChange={(v) =>
                          setContest((c) =>
                            c ? { ...c, events: c.events.map((x, i) => (i === idx ? { ...x, turn: v } : x)) } : c,
                          )
                        }
                      />
                      <input
                        type="number"
                        aria-label={`${(EVENT_META as any)[ev.id]?.label || ev.id}: высота, см`}
                        value={ev.heightCm || ''}
                        placeholder="высота"
                        onChange={(e) =>
                          setContest((c) =>
                            c
                              ? {
                                  ...c,
                                  events: c.events.map((x, i) =>
                                    i === idx ? { ...x, heightCm: Number(e.target.value) || 0 } : x,
                                  ),
                                }
                              : c,
                          )
                        }
                        style={{
                          width: 76,
                          minHeight: 44,
                          padding: '8px 6px',
                          fontSize: 12,
                          background: 'rgba(255,255,255,0.06)',
                          border: '0.5px solid rgba(255,255,255,0.12)',
                          borderRadius: 10,
                          color: '#fff',
                        }}
                      />
                      {(ev.format === 'ladder' || ev.id.includes('stone') || ev.id.includes('sandbag')) && (
                        <input
                          type="text"
                          aria-label={`${(EVENT_META as any)[ev.id]?.label || ev.id}: веса лестницы, кг`}
                          value={(ev.ladderWeights || []).join(',')}
                          placeholder="100,110,120"
                          onChange={(e) =>
                            setContest((c) =>
                              c
                                ? {
                                    ...c,
                                    events: c.events.map((x, i) =>
                                      i === idx
                                        ? {
                                            ...x,
                                            ladderWeights: e.target.value
                                              .split(',')
                                              .map((v) => Number(v.trim()))
                                              .filter((v) => v > 0),
                                          }
                                        : x,
                                    ),
                                  }
                                : c,
                            )
                          }
                          style={{
                            flex: 1,
                            minWidth: 120,
                            minHeight: 44,
                            padding: '8px',
                            fontSize: 12,
                            background: 'rgba(255,255,255,0.06)',
                            border: '0.5px solid rgba(255,255,255,0.12)',
                            borderRadius: 10,
                            color: '#fff',
                          }}
                        />
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setContest((c) => (c ? { ...c, events: c.events.filter((_, i) => i !== idx) } : c))
                        }
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 12,
                          background: 'rgba(239,68,68,0.14)',
                          border: '0.5px solid rgba(239,68,68,0.24)',
                          color: '#fecaca',
                          cursor: 'pointer',
                          fontSize: 15,
                          fontWeight: 700,
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <StrengthPopupSelect
                      label="Добавить ивент"
                      value=""
                      strong
                      onChange={(id) => {
                        if (!id) return;
                        setContest((c) =>
                          c
                            ? {
                                ...c,
                                events: [
                                  ...c.events,
                                  {
                                    id,
                                    format:
                                      (EVENT_META as any)[id]?.class === 'loading_race'
                                        ? 'loading_race'
                                        : (EVENT_META as any)[id]?.class === 'reps_60s'
                                          ? 'reps_60s'
                                          : 'max',
                                    weight: 100,
                                  } as any,
                                ],
                              }
                            : { name: 'Кастом', events: [{ id, format: 'max', weight: 100 } as any] },
                        );
                      }}
                      options={[
                        { id: '', label: '— выбрать ивент —', desc: 'добавит в пакет с весом 100 кг' },
                        ...Object.keys(EVENT_META).map((id) => ({
                          id,
                          label: (EVENT_META as any)[id]?.label || id,
                          desc: (EVENT_META as any)[id]?.class,
                        })),
                      ]}
                    />
                  </div>
                  {contestSim && (
                    <div
                      style={{
                        background: 'rgba(245,158,11,0.10)',
                        border: '1px solid rgba(245,158,11,0.22)',
                        borderRadius: 10,
                        padding: '8px 10px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                      }}
                    >
                      {contestSim.hasEstimate ? (
                        <div style={{ fontSize: 11, fontWeight: 700, color: '#f59e0b' }}>
                          🏆 Симулятор: {contestSim.totalPoints} pts → {contestSim.predictedPlace} место из 10
                        </div>
                      ) : (
                        <div style={{ fontSize: 11, fontWeight: 700, color: '#f59e0b' }}>
                          🏆 Симулятор: прогноза нет — не хватает данных по ивентам
                        </div>
                      )}
                      {contestSim.weakEvents.length > 0 && (
                        <div style={{ fontSize: 10, color: '#f59e0b' }}>
                          Слабые: {contestSim.weakEvents.join(', ')} — объём ×1.15 на них
                        </div>
                      )}
                      {!contestSim.hasEstimate && contestSim.noDataNote && (
                        <div style={{ fontSize: 10, color: '#f59e0b' }}>{contestSim.noDataNote}</div>
                      )}
                      {contestSim.noData.length > 0 && (
                        <div style={{ fontSize: 10, color: '#f59e0b' }}>
                          ⚠ Без честной базы (очки не начислены): {contestSim.noData.join(', ')} — задайте свой ПМ по
                          этим ивентам
                        </div>
                      )}
                      <div style={{ fontSize: 10, color: '#f59e0b' }}>
                        Оценено ивентов: {contestSim.events.filter((e) => e.hasData).length} из{' '}
                        {contestSim.events.length}
                      </div>
                    </div>
                  )}
                </div>
              )}
              {!contest && (
                <InfoBanner tone="info">Без пакета — план generic. Выбери пресет для PRO-контеста.</InfoBanner>
              )}
            </SectionCard>
          )}
          <div
            data-ss="split-list"
            style={{ display: 'flex', flexDirection: 'column', gap: 8, opacity: cycleId ? 0.45 : 1 }}
          >
            <div style={{ fontSize: 10, color: '#fff' }}>
              {cycleId ? 'Сплит перекрыт интернет-циклом (дни/недели из шаблона)' : 'Сплит для параметрического плана'}
            </div>
            {STRENGTH_SPORT_PATTERNS.filter((p) => p.mode === mode || p.mode === 'any').map((p) => {
              const active = patternId
                ? patternId === p.id
                : p.id === recommendStrengthSportPattern(mode, days, level, goal, equipment).id;
              // Rolling-цикл не выравнивается по календарной неделе: показываем 7 дней
              // (4-дневный цикл + его продолжение), чтобы сдвиг сессий был виден.
              const previewDays = isRollingPattern(p) ? [...p.schedule, ...p.schedule].slice(0, 7) : p.schedule;
              const preview = previewDays
                .map((s) => (s.kind === 'тренировка' ? (s.sessionTag || 'тренировка').slice(0, 4) : 'отд'))
                .join(' · ');
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPatternId(p.id)}
                  style={{
                    textAlign: 'left',
                    padding: '12px 14px',
                    borderRadius: 14,
                    cursor: 'pointer',
                    transition: 'all 0.18s ease',
                    minHeight: 72,
                    background: active
                      ? `linear-gradient(180deg, ${modeColor}18, rgba(20,22,28,0.55))`
                      : 'rgba(20,22,28,0.55)',
                    border: `1px solid ${active ? `${modeColor}55` : 'rgba(255,255,255,0.08)'}`,
                    borderLeft: `4px solid ${active ? modeColor : 'rgba(255,255,255,0.14)'}`,
                    color: '#fff',
                    fontSize: 12,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <b style={{ fontSize: 15, color: '#fff' }}>{p.name}</b>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
                        color: active ? modeColor : '#fff',
                        background: active ? `${modeColor}1F` : 'rgba(255,255,255,0.06)',
                        padding: '5px 12px',
                        borderRadius: 22,
                        border: `1px solid ${active ? `${modeColor}33` : 'rgba(255,255,255,0.07)'}`,
                      }}
                    >
                      {patternFrequencyLabel(p)}
                    </span>
                  </div>
                  {active && (
                    <>
                      <div style={{ fontSize: 12, color: '#fff', marginTop: 6, lineHeight: 1.45 }}>{p.description}</div>
                      <div
                        style={{
                          fontSize: 12,
                          color: '#fff',
                          marginTop: 6,
                          fontFamily: 'ui-monospace, monospace',
                          background: 'rgba(0,0,0,0.18)',
                          padding: '6px 8px',
                          borderRadius: 10,
                          border: '1px solid rgba(255,255,255,0.05)',
                        }}
                      >
                        {preview}
                      </div>
                      {isRollingPattern(p) && (
                        <div
                          data-ss="rolling-hint"
                          style={{
                            fontSize: 11,
                            lineHeight: 1.45,
                            marginTop: 6,
                            padding: '8px 10px',
                            borderRadius: 10,
                            background: 'rgba(245,158,11,0.10)',
                            border: '1px solid rgba(245,158,11,0.28)',
                          }}
                        >
                          <div style={{ color: '#f59e0b', fontWeight: 700 }}>
                            {`Rolling 3/1: ${p.sessionsPerRotation} тренировки → ${p.rotationDays - p.sessionsPerRotation} отдых, цикл ${p.rotationDays} дня. Неделя не выравнивается: ≈${weeklySessionEquivalent(p)} сессий/нед, в некоторых неделях 6 сессий — это не ошибка слайдера.`}
                          </div>
                          <div style={{ color: '#fff', marginTop: 4 }}>
                            Даты сессий сдвигаются через неделю; восстановление — 1 отдых после 3 тяжёлых.
                          </div>
                        </div>
                      )}
                      <div
                        style={{
                          fontSize: 12,
                          color: modeColor,
                          fontWeight: 800,
                          marginTop: 6,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <span
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            background: modeColor,
                            boxShadow: `0 0 10px ${modeColor}`,
                          }}
                        />{' '}
                        Выбран —{' '}
                        {p.schedule
                          .filter((s) => s.kind === 'тренировка')
                          .map((s) => s.sessionTag)
                          .join(', ')}
                      </div>
                    </>
                  )}
                </button>
              );
            })}
          </div>
          {mode === 'strongman' && (
            <EventCard
              title="Medley превью — до сборки"
              subtitle="Настрой дистанции/cap до генерации — 90с переход, cap 180с в плане"
              events={medleyPreview.map((e) => ({
                id: e.id,
                label: e.label,
                distanceM: e.distanceM,
                timeCapS: e.timeCapS,
              }))}
              onChange={(id, patch) => {
                setMedleyPreview((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
                setMedleyTouched((prev) => ({
                  ...prev,
                  [id]: {
                    ...(prev[id] || {}),
                    ...(patch.distanceM != null ? { distanceM: true } : {}),
                    ...(patch.timeCapS != null ? { timeCapS: true } : {}),
                  },
                }));
              }}
              preview
            />
          )}
          {pmHint && !pmHintDismissed && pmHint.suggestions.length > 0 && (
            <div data-ss="pm-hint-from-log" role="status" aria-live="polite">
              <SectionCard
                icon="🧾"
                title="Подсказка ПМ из журнала"
                subtitle="Advisory: только предложение по валидным подходам (made=true); вес недель не пересчитывается; применение — вручную"
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {pmHint.suggestions.map((sg) => {
                    const basis = Array.isArray(sg.basis) ? sg.basis : [];
                    const best = basis[0];
                    return (
                      <div
                        key={sg.key}
                        data-ss="pm-hint-item"
                        data-lift={sg.key}
                        style={{ fontSize: 12.5, color: '#fff', lineHeight: 1.45, overflowWrap: 'anywhere' }}
                      >
                        <b>{WM_LABEL_RU[sg.key] || sg.key}</b>: из журнала {sg.currentMaxKg} → {sg.suggestedMaxKg} кг
                        {best ? ` (e1RM ${best.e1rmKg} кг; факт ${best.weightKg}×${best.reps}, нед ${best.week})` : ''}
                        {sg.clamped ? ' · кламп ×0.85..×1.15' : ''}
                      </div>
                    );
                  })}
                  {pmHint.note && (
                    <div style={{ fontSize: 12, color: TEXT_2, opacity: 0.86, lineHeight: 1.45 }}>{pmHint.note}</div>
                  )}
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      data-ss="pm-hint-apply"
                      aria-label="Применить подсказку ПМ из журнала"
                      onClick={applyPmHintFromLog}
                      style={{ ...BTN_SMALL, minHeight: 44 }}
                    >
                      Применить подсказку
                    </button>
                    <button
                      type="button"
                      data-ss="pm-hint-dismiss"
                      aria-label="Скрыть подсказку ПМ из журнала"
                      onClick={() => setPmHintDismissed(true)}
                      style={{ ...BTN_SMALL, minHeight: 44 }}
                    >
                      Скрыть
                    </button>
                  </div>
                </div>
              </SectionCard>
            </div>
          )}
          <div data-ss="readiness-card">
            <SectionCard
              icon="✅"
              title="Готовность к сборке"
              subtitle="Чек-лист перед сборкой · предупреждения не блокируют"
            >
              {readinessChecks.map((c) => (
                <div
                  key={c.id}
                  data-ss={`readiness-${c.id}`}
                  data-status={c.status}
                  style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
                >
                  <div style={{ fontSize: 12, color: '#fff', lineHeight: 1.45 }}>
                    <span aria-hidden>{c.status === 'ok' ? '🟢' : c.status === 'info' ? 'ℹ️' : '🟠'}</span> {c.text}
                  </div>
                  {(c.action || c.fix) && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      {c.action && (
                        <button
                          type="button"
                          data-ss={c.action === 'params' ? 'readiness-go-params' : 'readiness-go-athlete'}
                          aria-label={c.actionLabel || 'Перейти'}
                          onClick={() => go(c.action as Step)}
                          style={{ ...BTN_SMALL, minHeight: 44, alignSelf: 'flex-start' }}
                        >
                          {c.actionLabel || (c.action === 'params' ? 'К параметрам' : 'К атлету')}
                        </button>
                      )}
                      {c.fix && (
                        <button
                          type="button"
                          data-ss={`readiness-fix-${c.fix.id}`}
                          aria-label={c.fix.label}
                          onClick={() => handleReadinessFix(c.fix!)}
                          style={{
                            ...BTN_SMALL,
                            minHeight: 44,
                            alignSelf: 'flex-start',
                            background: 'rgba(255,255,255,0.06)',
                          }}
                        >
                          {c.fix.label}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </SectionCard>
          </div>
          {(ssValidation.errors.length > 0 || (paramsValidation?.errors?.length ?? 0) > 0) &&
            (() => {
              const errs = ssValidation.errors.length > 0 ? ssValidation.errors : paramsValidation!.errors;
              return (
                <div data-ss="params-validation" role="alert" aria-live="assertive">
                  <InfoBanner tone="warn" live={false}>
                    <div style={{ fontSize: 12.5, color: '#fff', lineHeight: 1.5 }}>
                      Параметры не прошли проверку схемы — сборка не запущена:
                      <ul style={{ margin: '4px 0 0 16px', padding: 0 }}>
                        {errs.slice(0, 3).map((e, i) => (
                          <li key={i}>{e.message}</li>
                        ))}
                      </ul>
                    </div>
                  </InfoBanner>
                </div>
              );
            })()}
          {ssValidation.warnings.length > 0 && (
            <div
              data-ss="params-validation-warnings"
              role="status"
              aria-live="polite"
              style={{ fontSize: 12, color: TEXT_2, opacity: 0.86, lineHeight: 1.45, overflowWrap: 'anywhere' }}
            >
              {ssValidation.warnings.slice(0, 4).join(' · ')}
            </div>
          )}
          {(() => {
            const compact = workMode === 'quick';
            const summ = ssSummary;
            const warnStatus =
              summ.warningNotes.some((w) => /Красный|делод|осторожност|демо-весах/i.test(w)) ||
              summ.missing.some((m) => !/инфо/i.test(m));
            return (
              <div data-ss="input-summary">
                <SectionCard
                  icon="🧾"
                  title="Что учтено и чего не хватает"
                  subtitle="Сводка входа перед сборкой · совпадает с проверкой параметров и предупреждениями плана"
                  summary={
                    compact
                      ? `учтено: ${summ.accounted.length} · не хватает: ${summ.missing.length}`
                      : `${summ.accounted.length} учтено · ${summ.missing.length} не хватает`
                  }
                  status={warnStatus ? 'warn' : 'ok'}
                >
                  {compact ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div data-ss="summary-accounted" style={{ fontSize: 12.5, color: '#fff', lineHeight: 1.45 }}>
                        Что учтено: {summ.accounted.length} — {summ.accounted.slice(0, 3).join(' · ')}
                      </div>
                      <div data-ss="summary-missing" style={{ fontSize: 12.5, color: '#fff', lineHeight: 1.45 }}>
                        <b>Чего не хватает:</b> {summ.missing.length ? summ.missing.join(' · ') : '—'}
                      </div>
                      <div data-ss="summary-warnings" style={{ fontSize: 12.5, color: '#fff', lineHeight: 1.45 }}>
                        <b>Что будет с предупреждением:</b> {summ.warningNotes.join(' ')}
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                          gap: 8,
                        }}
                      >
                        <div
                          data-ss="summary-accounted"
                          style={{ fontSize: 12.5, color: '#fff', lineHeight: 1.45, minWidth: 0 }}
                        >
                          <div style={{ fontWeight: 800, marginBottom: 4 }}>Что учтено</div>
                          <ul style={{ margin: 0, paddingLeft: 16 }}>
                            {summ.accounted.map((x, i) => (
                              <li key={i}>{x}</li>
                            ))}
                          </ul>
                        </div>
                        <div
                          data-ss="summary-missing"
                          style={{ fontSize: 12.5, color: '#fff', lineHeight: 1.45, minWidth: 0 }}
                        >
                          <div style={{ fontWeight: 800, marginBottom: 4 }}>Чего не хватает</div>
                          {summ.missing.length ? (
                            <ul style={{ margin: 0, paddingLeft: 16 }}>
                              {summ.missing.map((x, i) => (
                                <li key={i}>{x}</li>
                              ))}
                            </ul>
                          ) : (
                            <div>—</div>
                          )}
                        </div>
                      </div>
                      <div
                        data-ss="summary-warnings"
                        role="status"
                        aria-live="polite"
                        style={{
                          fontSize: 12.5,
                          color: '#fff',
                          lineHeight: 1.45,
                          background: 'rgba(255,159,10,0.08)',
                          border: '0.5px solid rgba(255,159,10,0.22)',
                          borderRadius: 10,
                          padding: '8px 10px',
                          overflowWrap: 'anywhere',
                        }}
                      >
                        <div style={{ fontWeight: 800, marginBottom: 2 }}>Что будет с предупреждением</div>
                        <ul style={{ margin: 0, paddingLeft: 16 }}>
                          {summ.warningNotes.map((x, i) => (
                            <li key={i}>{x}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}
                </SectionCard>
              </div>
            );
          })()}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button
              type="button"
              data-ss="pick-program-instead"
              aria-label="Подобрать готовую программу вместо генерации"
              onClick={() => openCatalogFrom('builder')}
              style={{ ...BTN_SMALL, minHeight: 44, flex: '1 1 220px' }}
            >
              📚 Подобрать готовую программу вместо генерации
            </button>
          </div>
          {workMode === 'quick' &&
            (quickAcksAll ? (
              <div
                data-ss="quick-ack-hint"
                role="status"
                aria-live="polite"
                style={{ fontSize: 12.5, color: '#fff', lineHeight: 1.45 }}
              >
                Мини-скрин пройден — можно собирать.
              </div>
            ) : (
              <div
                id="quick-safety-missing"
                data-ss="quick-safety-missing"
                role="status"
                aria-live="polite"
                style={{ fontSize: 12.5, color: '#fff', lineHeight: 1.45 }}
              >
                <span data-ss="quick-ack-hint">Отметьте все 3 подтверждения — без них сборка недоступна.</span>{' '}
                Подтверждения — на шаге «Старт».
              </div>
            ))}
          <button
            type="button"
            data-ss="build"
            onClick={build}
            disabled={building || quickBuildBlocked}
            aria-describedby={quickBuildBlocked ? 'quick-safety-missing' : undefined}
            title={quickBuildBlocked ? 'Отметьте все 3 подтверждения мини-скрина на шаге «Старт»' : undefined}
            style={{
              ...(mode === 'strongman' ? BTN_STRONG : BTN_PRIMARY),
              width: '100%',
              padding: '18px 22px',
              fontSize: 17,
              borderRadius: 18,
              opacity: building || quickBuildBlocked ? 0.6 : 1,
            }}
          >
            ✦ Собрать план{' '}
            {cycleId
              ? `· 📚 ${cycleId} (${cycleMode === 'faithful' ? 'дословно' : 'adapt'})`
              : patternId
                ? `· ${patternId}`
                : ''}
          </button>
          {building && (
            <div
              role="status"
              style={{
                fontSize: 13,
                fontWeight: 700,
                color: TEXT_2,
                textAlign: 'center',
                background: 'rgba(255,255,255,0.04)',
                border: '1px solid rgba(255,255,255,0.07)',
                padding: '10px 12px',
                borderRadius: 12,
              }}
            >
              ⏳ {buildStage}
            </div>
          )}
          <div data-ss="wizard-nav" style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              onClick={() => {
                const p = prevVisibleStep('split');
                if (p) go(p);
              }}
              style={{ ...BTN, flex: 1 }}
            >
              ← Назад
            </button>
          </div>
        </div>
      )}

      {step === 'quality' && workMode !== 'quick' && (
        <div className="ss-pane" data-pane="quality" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <SectionCard
            icon="🎯"
            title="Слабые точки"
            subtitle="Объём ×1.15 на выбранные зоны"
            summary={weakPoints.length ? `Выбрано: ${weakPoints.length}/2` : 'не выбраны — план сбалансирован'}
            status={weakPoints.length ? 'ok' : undefined}
          >
            <div data-ss="wl-weakpoints" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {Object.entries(WL_WEAKPOINT_LABELS).map(([k, label]) => (
                <ChipToggle
                  key={k}
                  active={weakPoints.includes(k)}
                  onClick={() =>
                    setWeakPoints((s) => (s.includes(k) ? s.filter((x) => x !== k) : s.length >= 2 ? s : [...s, k]))
                  }
                >
                  {label}
                </ChipToggle>
              ))}
            </div>
            {(plan?.mode ?? mode) === 'strongman' && (
              <div data-ss="sm-weakpoints" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                {Object.entries(SM_WEAKPOINT_LABELS).map(([k, label]) => (
                  <ChipToggle
                    key={k}
                    active={weakPoints.includes(k)}
                    onClick={() =>
                      setWeakPoints((s) => (s.includes(k) ? s.filter((x) => x !== k) : s.length >= 2 ? s : [...s, k]))
                    }
                  >
                    {label}
                  </ChipToggle>
                ))}
              </div>
            )}
            {diagnosticLevel ? (
              <InfoBanner tone={diagnosticLevel === 'critical' ? 'warn' : 'info'}>
                Уровень диагностики из хаба: <Highlight>{diagnosticLevel}</Highlight>
                {diagnosticLevel === 'critical' ? ' — объём ×0.85, RIR+1 на сборке' : ''}
              </InfoBanner>
            ) : (
              <InfoBanner tone="info">
                Диагностика не подключена — инъекции коррекций выключены, план параметрический.
              </InfoBanner>
            )}
            {acwr && (
              <InfoBanner tone={acwr.zone === 'dangerous' ? 'warn' : acwr.zone === 'caution' ? 'warn' : 'info'}>
                <Highlight
                  color={acwr.zone === 'dangerous' ? '#ff3b30' : acwr.zone === 'caution' ? '#ff9f0a' : '#30d158'}
                >
                  ACWR {acwr.ratio}
                </Highlight>{' '}
                · {ruLabel(ZONE_RU, acwr.zone)}
              </InfoBanner>
            )}
            {contestSim && mode === 'strongman' && (
              <div
                style={{
                  background: 'rgba(245,158,11,0.10)',
                  border: '1px solid rgba(245,158,11,0.22)',
                  borderRadius: 10,
                  padding: '8px 10px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                {contestSim.hasEstimate ? (
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#f59e0b' }}>
                    🏆 Симулятор: {contestSim.totalPoints} pts → прогноз {contestSim.predictedPlace} место из 10
                  </div>
                ) : (
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#f59e0b' }}>
                    🏆 Симулятор: прогноза нет — не хватает данных по ивентам
                  </div>
                )}
                {contestSim.weakEvents.length > 0 && (
                  <div style={{ fontSize: 10, color: '#f59e0b' }}>
                    Слабые: {contestSim.weakEvents.join(', ')} — объём ×1.15 на них
                  </div>
                )}
                {!contestSim.hasEstimate && contestSim.noDataNote && (
                  <div style={{ fontSize: 10, color: '#f59e0b' }}>{contestSim.noDataNote}</div>
                )}
                {contestSim.noData.length > 0 && (
                  <div style={{ fontSize: 10, color: '#f59e0b' }}>
                    ⚠ Без честной базы (очки не начислены): {contestSim.noData.join(', ')} — задайте свой ПМ по этим
                    ивентам
                  </div>
                )}
                <div style={{ fontSize: 10, color: '#f59e0b' }}>
                  Оценено ивентов: {contestSim.events.filter((e) => e.hasData).length} из {contestSim.events.length}
                </div>
                <div data-ss="sim-heuristic" style={{ fontSize: 10, color: '#f59e0b', lineHeight: 1.45 }}>
                  {SM_SIMULATOR_NOTE}
                </div>
              </div>
            )}
            <div data-ss="ped-honesty-note" style={{ fontSize: 12, color: '#fff', opacity: 0.86, lineHeight: 1.45 }}>
              {
                'ПЭД-контекст не меняет объём: специфических исследований по нагрузке у пользователей ААС нет (mrvMult = 1.00). Дозы не назначаются и не запрашиваются; профиль — только для предупреждений и дисклеймера.'
              }
            </div>
          </SectionCard>

          <StrengthPedContextCard
            substances={pedSubstances}
            phase={pedPhase}
            contested={pedContested}
            workMode={workMode}
            onPhaseChange={setPedPhase}
            onContestedChange={setPedContested}
            onOpenPharma={handleOpenPharma}
            defaultOpen={false}
          />

          <SectionCard
            icon="📋"
            title="Чек-ин недели"
            subtitle="Усталость · хват · спина · сон · аппетит (MyStrengthBook)"
            collapsible
            defaultOpen={false}
            summary={(() => {
              try {
                const s = scoreCheckin(checkin);
                return `${s.score}/5${s.suggestDeload ? ' · делод?' : ''}`;
              } catch {
                return '';
              }
            })()}
          >
            {
              (['eventFatigue', 'grip', 'back', 'sleep', 'appetite'] as const).map((k) => (
                <Field key={k} label={CHECKIN_LABEL_RU[k]} hint={`${checkin[k]}/5`}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      type="range"
                      aria-label={CHECKIN_LABEL_RU[k]}
                      min={1}
                      max={5}
                      step={1}
                      value={checkin[k]}
                      onChange={(e) => setCheckin((s) => ({ ...s, [k]: Number(e.target.value) }))}
                      style={{ flex: 1 }}
                    />
                    <Highlight color={checkin[k] <= 2 ? '#ff3b30' : checkin[k] <= 3 ? '#ff9f0a' : '#30d158'}>
                      {checkin[k]}
                    </Highlight>
                  </div>
                </Field>
              )) as any
            }
            {(() => {
              try {
                const s = scoreCheckin(checkin);
                return s.suggestDeload ? (
                  <InfoBanner tone="warn">
                    Скор {s.score}/5 — делоды 4/7/11 включатся на следующей сборке (сохрани чек-ин){' '}
                    <button
                      type="button"
                      onClick={() => {
                        setAutoDeload(true);
                        setMsg('✦ Делоды 4/7/11 включены');
                        clearMsgLater(2200);
                      }}
                      style={{ ...BTN_SMALL, marginLeft: 6 }}
                    >
                      Включить сейчас
                    </button>
                  </InfoBanner>
                ) : (
                  <InfoBanner tone="info">Скор {s.score}/5 — восстановление в норме.</InfoBanner>
                );
              } catch {
                return null;
              }
            })()}
            <button
              type="button"
              onClick={() => {
                let ok = false;
                try {
                  ok = saveCheckins(pushCheckin(loadCheckins(), checkin));
                } catch {
                  ok = false;
                }
                if (ok) {
                  setMsg('✦ Чек-ин сохранён');
                  clearMsgLater(1800);
                } else {
                  setMsg('⚠ Чек-ин не сохранён (квота/приватный режим)');
                  clearMsgLater(3200);
                }
              }}
              style={{ ...BTN_SMALL, minHeight: 44 }}
            >
              💾 Сохранить чек-ин
            </button>
          </SectionCard>

          <SectionCard
            icon="🛡️"
            title="Оборудование и здоровье"
            subtitle="Ограничения фильтруют пул и темп"
            collapsible
            defaultOpen={false}
            summary={
              injuries.length
                ? `Травмы: ${injuries.length}`
                : equipment.length
                  ? `Инвентарь: ${equipment.length}`
                  : 'всё доступно'
            }
            status={injuries.length ? 'warn' : equipment.length || mobility.length ? 'ok' : undefined}
          >
            <GroupHeading icon="🏋️" text="Доступное оборудование" desc="Пусто — доступно всё; выбор фильтрует пул" />
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(['barbell', 'dumbbell', 'machine', 'cable', 'other'] as const).map((eq) => (
                <ChipToggle
                  key={eq}
                  active={equipment.includes(eq)}
                  onClick={() => setEquipment((s) => (s.includes(eq) ? s.filter((x) => x !== eq) : [...s, eq]))}
                >
                  {(EQUIP_RU as any)[eq] || eq}
                </ChipToggle>
              ))}
            </div>
            <div data-ss="gym-profiles" style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
              <GroupHeading icon="🏷️" text="Профили зала" desc="Пресеты и свои наборы — клик применяет инвентарь" />
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                {gymProfileList.map((gp) => {
                  const active = gymProfileMatchesEquipment(gp, equipment);
                  return (
                    <div
                      key={gp.id}
                      data-ss="gym-profile-item"
                      data-profile-id={gp.id}
                      data-builtin={gp.builtin ? 'true' : 'false'}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}
                    >
                      <button
                        type="button"
                        data-ss="gym-profile-apply"
                        aria-pressed={active}
                        title={gp.equipment.map((eq) => (EQUIP_RU as any)[eq] || eq).join(', ')}
                        onClick={() => applyGymProfile(gp)}
                        style={{
                          ...BTN_SMALL,
                          minHeight: 44,
                          ...(active
                            ? { border: '0.5px solid rgba(0,230,138,0.55)', background: 'rgba(0,230,138,0.14)' }
                            : {}),
                        }}
                      >
                        {gp.builtin ? '★ ' : ''}
                        {gp.name}
                      </button>
                      {!gp.builtin &&
                        (gymDeleteConfirmId === gp.id ? (
                          <>
                            <span style={{ fontSize: 11, color: '#fff' }}>Удалить?</span>
                            <button
                              type="button"
                              data-ss="gym-profile-delete-confirm"
                              onClick={() => confirmDeleteGymProfile(gp.id)}
                              style={{
                                ...BTN_SMALL,
                                minHeight: 44,
                                background: 'rgba(255,59,48,0.18)',
                                color: '#ff6b60',
                              }}
                            >
                              Да
                            </button>
                            <button
                              type="button"
                              data-ss="gym-profile-delete-cancel"
                              onClick={() => setGymDeleteConfirmId(null)}
                              style={{ ...BTN_SMALL, minHeight: 44 }}
                            >
                              Отмена
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            data-ss="gym-profile-delete"
                            aria-label={`Удалить профиль: ${gp.name}`}
                            onClick={() => setGymDeleteConfirmId(gp.id)}
                            style={{ ...BTN_SMALL, minHeight: 44 }}
                          >
                            Удалить
                          </button>
                        ))}
                    </div>
                  );
                })}
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  data-ss="gym-profile-name"
                  aria-label="Название профиля зала"
                  placeholder="напр.: Мой зал"
                  maxLength={40}
                  value={gymProfileName}
                  onChange={(e) => setGymProfileName(e.target.value)}
                  style={{ ...INPUT, flex: 1, minWidth: 160 }}
                />
                <button
                  type="button"
                  data-ss="gym-profile-save"
                  onClick={saveCurrentGymProfile}
                  style={{ ...BTN_SMALL, minHeight: 44 }}
                >
                  💾 Сохранить профиль
                </button>
              </div>
            </div>
            <Divider />
            <GroupHeading icon="🩹" text="Травмы — щадящий режим" desc="Снижает вес ×0.6 и RIR+1, прячет осевые" />
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                aria-label="Травмы: локации через запятую"
                value={injInput}
                onChange={(e) => setInjInput(e.target.value)}
                placeholder="напр.: колено, плечо"
                style={{ ...INPUT, flex: 1, minWidth: 160 }}
              />
              <button
                type="button"
                onClick={() => {
                  const parts = injInput
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean);
                  setInjuries(parts.map((p) => ({ location: p, type: 'joint' })));
                  setMsg(parts.length ? '✦ Травмы применены' : 'Список очищен');
                  clearMsgLater(1800);
                }}
                style={BTN_SMALL}
              >
                Применить
              </button>
            </div>
            {injuries.length > 0 && (
              <InfoBanner tone="warn">
                <Highlight color="#ff9f0a">Щадящий</Highlight>: {injuries.map((j: any) => j.location).join(', ')} — вес
                ×0.6–0.7, RIR+1
              </InfoBanner>
            )}
            <Divider />
            <GroupHeading icon="🤸" text="Мобильность" desc="Фильтрует глубокие амплитуды" />
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(['shoulder', 'hip', 'knee', 'ankle', 'wrist', 'lower_back'] as const).map((m) => (
                <ChipToggle
                  key={m}
                  active={mobility.includes(m)}
                  onClick={() => setMobility((s) => (s.includes(m) ? s.filter((x) => x !== m) : [...s, m]))}
                >
                  {(MOBILITY_RU as any)[m]}
                </ChipToggle>
              ))}
            </div>
            <Divider />
            <GroupHeading
              icon="🎛️"
              text="Выбор упражнений и ограничения"
              desc="TP-B-02: экзотика · осевая нагрузка · покрышка · своё тело"
            />
            <div data-ss="exercise-selection-toggles" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                data-ss="allow-exotic"
                aria-pressed={allowExotic}
                aria-label="Разрешить экзотические упражнения"
                onClick={() => setAllowExotic((v) => !v)}
                style={{ ...(allowExotic ? CHIP_ACTIVE : CHIP), minHeight: 44 }}
              >
                Разрешить экзотические упражнения
              </button>
              <button
                type="button"
                data-ss="avoid-axial"
                aria-pressed={avoidAxialLoad}
                aria-label="Избегать осевой нагрузки"
                onClick={() => setAvoidAxialLoad((v) => !v)}
                style={{ ...(avoidAxialLoad ? CHIP_ACTIVE : CHIP), minHeight: 44 }}
              >
                Избегать осевой нагрузки
              </button>
              {(mode === 'strongman' || mode === 'hybrid' || tireFixedMass) && (
                <button
                  type="button"
                  data-ss="tire-fixed-mass"
                  aria-pressed={tireFixedMass}
                  aria-label="Покрышка: фиксированная масса снаряда"
                  onClick={() => setTireFixedMass((v) => !v)}
                  style={{ ...(tireFixedMass ? CHIP_ACTIVE : CHIP), minHeight: 44 }}
                >
                  Покрышка: фиксированная масса
                </button>
              )}
            </div>
            <div
              data-ss="bw-capability"
              style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}
            >
              <Field label="Подтягивания (строгие), раз" hint="0/пусто = не указано; 0–50">
                <input
                  type="number"
                  data-ss="bw-pullups"
                  aria-label="Подтягивания строгие, максимум повторов"
                  min={0}
                  max={50}
                  step={1}
                  value={bodyweightCapability.pullUpsStrict ?? ''}
                  placeholder="0..50"
                  onChange={(e) => {
                    const raw = String(e.target.value ?? '').trim();
                    setBodyweightCapability((prev) => {
                      const next = { ...(prev || {}) };
                      if (raw === '') {
                        delete next.pullUpsStrict;
                        return next;
                      }
                      const n = Number(raw);
                      const v = Number.isFinite(n) ? Math.max(0, Math.min(50, Math.trunc(n))) : 0;
                      if (v > 0) next.pullUpsStrict = v;
                      else delete next.pullUpsStrict;
                      return next;
                    });
                  }}
                  style={{ ...INPUT, minHeight: 44, fontVariantNumeric: 'tabular-nums' }}
                />
              </Field>
              <Field label="Брусья (строгие), раз" hint="0/пусто = не указано; 0–50">
                <input
                  type="number"
                  data-ss="bw-dips"
                  aria-label="Брусья строгие, максимум повторов"
                  min={0}
                  max={50}
                  step={1}
                  value={bodyweightCapability.dipsStrict ?? ''}
                  placeholder="0..50"
                  onChange={(e) => {
                    const raw = String(e.target.value ?? '').trim();
                    setBodyweightCapability((prev) => {
                      const next = { ...(prev || {}) };
                      if (raw === '') {
                        delete next.dipsStrict;
                        return next;
                      }
                      const n = Number(raw);
                      const v = Number.isFinite(n) ? Math.max(0, Math.min(50, Math.trunc(n))) : 0;
                      if (v > 0) next.dipsStrict = v;
                      else delete next.dipsStrict;
                      return next;
                    });
                  }}
                  style={{ ...INPUT, minHeight: 44, fontVariantNumeric: 'tabular-nums' }}
                />
              </Field>
            </div>
            <div data-ss-hint="1" style={{ fontSize: 12, color: TEXT_2, opacity: 0.86, lineHeight: 1.45 }}>
              Эти параметры попадают в следующую сборку (TP-B-02); «Качество» доступно после первого плана.
            </div>
          </SectionCard>

          <div data-ss="pain-advisory-host">
            <StrengthPainAdvisoryCard defaultOpen={false} forceOpen={painNeedsAttention} />
          </div>

          <div data-ss="tools-card">
            <SectionCard
              icon="🧰"
              title="Диагностика и инструменты"
              subtitle="Переходы в профильные хабы тренировки (training-open-tab)"
            >
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {mode !== 'strongman' && (
                  <button
                    type="button"
                    data-ss="tool-wl-diagnostics"
                    aria-label="Диагностика ТА"
                    onClick={() => openTrainingTab('wl_diagnostics_hub')}
                    style={{ ...BTN_SMALL, minHeight: 44 }}
                  >
                    🩻 Диагностика ТА
                  </button>
                )}
                {(mode === 'strongman' || mode === 'hybrid') && (
                  <button
                    type="button"
                    data-ss="tool-sm-diagnostics"
                    aria-label="Диагностика стронга"
                    onClick={() => openTrainingTab('strongman_diagnostics_hub')}
                    style={{ ...BTN_SMALL, minHeight: 44 }}
                  >
                    🪨 Диагностика стронга
                  </button>
                )}
                <button
                  type="button"
                  data-ss="tool-strength-analysis"
                  aria-label="Анализ силы"
                  onClick={() => openTrainingTab('strength_analysis')}
                  style={{ ...BTN_SMALL, minHeight: 44 }}
                >
                  📊 Анализ силы
                </button>
                <button
                  type="button"
                  data-ss="tool-exercise-lab"
                  aria-label="Exercise Lab"
                  onClick={() => openTrainingTab('exercise_lab')}
                  style={{ ...BTN_SMALL, minHeight: 44 }}
                >
                  🏋 Exercise Lab
                </button>
              </div>
            </SectionCard>
          </div>

          {/* Волна 6: словарь терминов и FAQ (свёрнут по умолчанию, поиск внутри карточки). */}
          <div data-ss="glossary-host">
            <StrengthGlossaryCard defaultOpen={false} />
          </div>
          <div data-ss="glossary-pro-host">
            <StrengthGlossaryProCard defaultOpen={false} />
          </div>
          <div data-ss="methodology-guide-host">
            <StrengthMethodologyGuideCard defaultOpen={false} />
          </div>
          <div data-ss="cycles-guide-host">
            <StrengthCyclesGuideCard defaultOpen={false} />
          </div>

          {renderNavRow(prevVisibleStep('quality'), nextVisibleStep('quality'))}
        </div>
      )}

      {step === 'export' && (
        <div className="ss-pane" data-pane="export" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <StrengthPlansLibraryCard onLoad={handleLibraryLoad} onDeleted={handleLibraryDeleted} />
          {!plan && !annual && (
            <>
              <SectionCard icon="📤" title="Пока пусто" subtitle="Соберите план — откроются файлы, печать и год">
                <div style={{ fontSize: 14, color: '#fff', textAlign: 'center', lineHeight: 1.55 }}>
                  Выдача строится после сборки плана на шаге «5 План».
                </div>
              </SectionCard>
              {renderNavRow(prevVisibleStep('export'), null)}
            </>
          )}
          {(plan || annual) && (
            <>
              <SectionCard
                icon="📤"
                title="Экспорт и шаринг"
                subtitle={plan ? `${plan.weeks}нед · ${plan.patternId}` : `${(annual as any)?.totalWeeks ?? 0}нед год`}
                summary={plan ? 'CSV · XLSX · ICS · печать' : 'Год · сезон · ICS'}
              >
                {plan && (
                  <>
                    {renderDemoBanner()}
                    {renderWeightCutProtocol()}
                    {/* Общие 7 действий (buildStrengthSportReport(plan), buildStrengthPrintHtml/printHtmlApk,
                        shareStrengthDigest, copyOrShareText, CSV/XLSX/ICS) — в StrengthExportActions. */}
                    <StrengthExportActions
                      plan={plan}
                      msg={msg}
                      setMsg={setMsg}
                      clearMsgLater={clearMsgLater}
                      demoBlocked={demoBlocked}
                      onDemoBlocked={() => {
                        setMsg('⚠ Подтвердите демо-веса — план на placeholder-базе');
                        clearMsgLater(2400);
                      }}
                    />
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(140px,1fr))',
                        gap: 8,
                        marginTop: 8,
                      }}
                    >
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const r = await syncStrengthSportToCloud();
                            if (r.status === 'queued') {
                              setMsg('☁ Поставлено в очередь синхронизации');
                              clearMsgLater(2400);
                            } else if (r.reason === 'not-configured') {
                              setMsg('☁ Облако не настроено в этой сборке');
                              clearMsgLater(2600);
                            } else if (r.reason === 'error') {
                              setMsg('⚠ Ошибка синхронизации — попробуйте позже');
                              clearMsgLater(3200);
                            } else {
                              setMsg('☁ Облако недоступно: войдите через Telegram или привяжите аккаунт');
                              clearMsgLater(3000);
                            }
                          } catch {
                            setMsg('⚠ Ошибка синхронизации — попробуйте позже');
                            clearMsgLater(3200);
                          }
                        }}
                        style={BTN}
                      >
                        ☁ В облако
                      </button>
                      <button
                        type="button"
                        onClick={exportToUserProgram}
                        disabled={demoBlocked}
                        title={demoBlocked ? 'Подтвердите демо-веса' : undefined}
                        style={{
                          ...BTN_PRIMARY,
                          opacity: demoBlocked ? 0.45 : 1,
                          cursor: demoBlocked ? 'not-allowed' : 'pointer',
                        }}
                      >
                        ✦ В программу
                      </button>
                    </div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(140px,1fr))',
                        gap: 8,
                        marginTop: 8,
                      }}
                    >
                      <button type="button" data-ss="export-json" onClick={handleExportJson} style={BTN}>
                        📦 JSON
                      </button>
                      <button
                        type="button"
                        data-ss="export-coach"
                        onClick={handleCoachPackage}
                        disabled={demoBlocked}
                        title={demoBlocked ? 'Подтвердите демо-веса' : undefined}
                        style={{
                          ...BTN,
                          opacity: demoBlocked ? 0.45 : 1,
                          cursor: demoBlocked ? 'not-allowed' : 'pointer',
                        }}
                      >
                        🧑‍🏫 Пакет тренеру
                      </button>
                      <button
                        type="button"
                        data-ss="import-plan-btn"
                        onClick={() => {
                          try {
                            importPlanInputRef.current?.click();
                          } catch {}
                        }}
                        style={BTN}
                      >
                        📥 Импорт плана
                      </button>
                      <input
                        ref={importPlanInputRef}
                        type="file"
                        accept=".json,.csv,text/csv,application/json"
                        data-import-plan
                        aria-label="Импорт плана JSON/CSV"
                        style={{ display: 'none' }}
                        onChange={handleImportPlanFile}
                      />
                    </div>
                    {renderDemoAck()}
                    <Divider />
                  </>
                )}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={handleBuildAnnualFromCycles}
                    style={{
                      ...BTN_SMALL,
                      background: 'linear-gradient(135deg, #0A84FF, #30D158)',
                      color: '#fff',
                      border: 'none',
                    }}
                  >
                    📚 Год из циклов ({annualCycleSel?.length || 3})
                  </button>
                  {(plan?.mode ?? mode) === 'strongman' ? (
                    <button
                      type="button"
                      onClick={handleBuildSeason}
                      style={{
                        ...BTN_SMALL,
                        background: 'linear-gradient(135deg, #f59e0b, #ef4444)',
                        color: '#fff',
                        border: 'none',
                      }}
                    >
                      ✦ Сезон 2 пика
                    </button>
                  ) : (
                    <span
                      data-ss="season-hint"
                      style={{ fontSize: 11, color: '#fff', opacity: 0.75, alignSelf: 'center', lineHeight: 1.4 }}
                    >
                      Два пика: «Год из циклов» или «Профессиональный сезон»
                    </span>
                  )}
                </div>
                <div data-ss="season-hint-flow" style={{ fontSize: 11, color: '#fff', opacity: 0.75, lineHeight: 1.4 }}>
                  {
                    'Сезон — один поток: «Год из циклов» / «Профессиональный сезон» / «Сезон из 2–3 стартов»; «Сезон 2 пика» — быстрый стронг-вариант.'
                  }
                </div>
                {annual && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#fff' }}>
                      Год: {annual.totalWeeks}нед · {annual.blocks.length} блоков
                    </span>
                  </div>
                )}
                <div data-ss="multi-meet" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#fff' }}>Мультистарт: 2–3 старта</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <Field label="Дата 2-го старта">
                      <input
                        type="date"
                        aria-label="Дата 2-го старта"
                        value={meet2Date}
                        onChange={(e) => setMeet2Date(e.target.value)}
                        style={{ ...INPUT, minHeight: 44 }}
                      />
                    </Field>
                    <Field label="Дата 3-го старта">
                      <input
                        type="date"
                        aria-label="Дата 3-го старта"
                        value={meet3Date}
                        onChange={(e) => setMeet3Date(e.target.value)}
                        style={{ ...INPUT, minHeight: 44 }}
                      />
                    </Field>
                  </div>
                  <button
                    type="button"
                    data-ss="multi-meet-build"
                    onClick={handleBuildMultiMeet}
                    disabled={!plan}
                    style={{
                      ...BTN_SMALL,
                      background: 'linear-gradient(135deg, #0A84FF, #30D158)',
                      color: '#fff',
                      border: 'none',
                      opacity: plan ? 1 : 0.5,
                    }}
                  >
                    🗓 Собрать сезон из 2–3 стартов
                  </button>
                </div>
                <SectionCard
                  id="ss-season-pro"
                  icon="🧭"
                  title="Профессиональный сезон ТА/стронг"
                  subtitle="Фазы → циклы: GPP → база → наращивание → пик → тейпер → переход"
                  accent={!!seasonPlan}
                  collapsible
                  defaultOpen={false}
                  status={
                    seasonPlan ? (validateSeasonPeriodization(seasonPlan).warnings.length ? 'warn' : 'ok') : undefined
                  }
                  summary={
                    seasonPlan
                      ? `${ruCount(seasonPlan.blocks.length, RU_BLOCKS)} · ${seasonPlan.totalWeeks} нед · ${seasonPlan.presetLabel}`
                      : 'подбор блоков под цель, уровень и дату старта'
                  }
                >
                  <div data-ss="season-pro">
                    <StrengthPopupSelect
                      label="Пресет сезона"
                      value={seasonPresetId}
                      onChange={(v) => {
                        setSeasonPresetId(v);
                        setSeasonPlan(null);
                        try {
                          clearSeasonPlan();
                        } catch {
                          /* noop */
                        }
                      }}
                      strong={mode === 'strongman'}
                      options={[
                        { id: '', label: 'Авто (по цели и старту)', desc: 'планировщик выберет сам' },
                        ...seasonPresetsFor(mode).map((p) => ({ id: p.id, label: p.label, desc: p.desc })),
                      ]}
                    />
                    <Field label="Горизонт сезона, нед">
                      <input
                        type="number"
                        min={4}
                        max={52}
                        step={1}
                        aria-label="Горизонт сезона, недель"
                        value={seasonHorizon ?? weeks}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setSeasonHorizon(
                            Number.isFinite(v) && v > 0 ? Math.max(4, Math.min(52, Math.round(v))) : null,
                          );
                        }}
                        style={INPUT}
                      />
                      <div style={{ fontSize: 10, color: '#fff', opacity: 0.6, marginTop: 4 }}>
                        Авто = слайдер мезоцикла ({weeks} нед); 4-52 - вручную
                      </div>
                    </Field>
                    {(() => {
                      const preset = seasonPlan?.presetId ? getSeasonPreset(seasonPlan.presetId) : undefined;
                      const phases = preset?.phases || [];
                      if (!phases.length) return null;
                      return (
                        <div style={{ marginTop: 8 }}>
                          <BbRowSwitch
                            checked={!!seasonBlockWeeks}
                            onChange={(v) =>
                              setSeasonBlockWeeks(v ? phases.map((p) => Math.max(1, Math.min(12, p.weight))) : null)
                            }
                            icon="📐"
                            accent="#30d158"
                            ariaLabel="Цели по блокам"
                            title="Цели по блокам"
                            desc="свои недели на каждую фазу"
                          />
                          {seasonBlockWeeks && (
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8 }}>
                              {phases.map((ph, i) => (
                                <Field key={`${ph.phase}-${i}`} label={ph.label}>
                                  <input
                                    type="number"
                                    min={1}
                                    max={12}
                                    step={1}
                                    aria-label={`Блок ${ph.label}, нед`}
                                    value={seasonBlockWeeks[i] ?? ph.weight}
                                    onChange={(e) => {
                                      const v = Number(e.target.value);
                                      setSeasonBlockWeeks((prev) => {
                                        const base = prev ? [...prev] : phases.map((p) => p.weight);
                                        base[i] = Number.isFinite(v)
                                          ? Math.max(1, Math.min(12, Math.round(v)))
                                          : phases[i]?.weight || 1;
                                        return base;
                                      });
                                    }}
                                    style={INPUT}
                                  />
                                </Field>
                              ))}
                              <div style={{ gridColumn: '1 / -1', fontSize: 10, color: '#fff', opacity: 0.6 }}>
                                Сумма задаёт горизонт; тейпер ограничен 2 нед; при датах старта цели игнорируются.
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                      <button
                        type="button"
                        data-ss="season-recommend"
                        onClick={handleRecommendSeason}
                        style={{ ...BTN, flex: 1, minWidth: 150 }}
                      >
                        🧭 Рассчитать сезон
                      </button>
                      <button
                        type="button"
                        data-ss="season-build"
                        onClick={handleBuildSeasonPro}
                        disabled={seasonStale}
                        title={seasonStale ? 'Параметры изменились — нажмите «Рассчитать»' : undefined}
                        aria-label={
                          seasonStale
                            ? 'Собрать сезон недоступно: параметры изменились — нажмите «Рассчитать»'
                            : undefined
                        }
                        style={{
                          ...(mode === 'strongman' ? BTN_STRONG : BTN_PRIMARY),
                          flex: 1.2,
                          minWidth: 150,
                          opacity: seasonStale ? 0.5 : 1,
                          cursor: seasonStale ? 'not-allowed' : 'pointer',
                        }}
                      >
                        ✦ Собрать сезон
                      </button>
                      {seasonExtendTo != null && (
                        <button
                          type="button"
                          data-ss="season-extend"
                          onClick={handleExtendSeason}
                          style={{ ...BTN_SMALL, flex: 1, minWidth: 150 }}
                        >
                          Расширить горизонт до {seasonExtendTo} нед
                        </button>
                      )}
                    </div>
                    {seasonStale && (
                      <div
                        data-ss="season-stale"
                        role="status"
                        style={{
                          marginTop: 8,
                          fontSize: 11.5,
                          fontWeight: 700,
                          color: '#fff',
                          background: 'rgba(245,158,11,0.10)',
                          border: '1px solid rgba(245,158,11,0.28)',
                          borderRadius: 10,
                          padding: '8px 10px',
                          lineHeight: 1.45,
                        }}
                      >
                        🔁 Параметры изменились — нажмите «Рассчитать», чтобы обновить сезон (сборка устаревшего сезона
                        недоступна).
                      </div>
                    )}
                    {seasonPlan && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10 }}>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {seasonPlan.blocks.map((b, i) => {
                            const ph = SEASON_PHASE_META[b.phase];
                            return (
                              <span
                                key={`${b.cycleId}_${i}`}
                                data-ss="season-block"
                                title={`${b.title} · ${b.note}`}
                                style={{
                                  fontSize: 10,
                                  fontWeight: 700,
                                  padding: '4px 8px',
                                  borderRadius: 9,
                                  background: `${ph.color}1f`,
                                  border: `1px solid ${ph.color}55`,
                                  color: '#fff',
                                  fontVariantNumeric: 'tabular-nums',
                                }}
                              >
                                {ph.short}·{b.weeks}н
                              </span>
                            );
                          })}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          {seasonSummaryLines(seasonPlan).map((line, i) => {
                            const b = seasonPlan.blocks[i];
                            const ph = b ? SEASON_PHASE_META[b.phase] : null;
                            return (
                              <div
                                key={i}
                                style={{
                                  fontSize: 11,
                                  color: '#fff',
                                  lineHeight: 1.45,
                                  borderLeft: `3px solid ${ph?.color || 'rgba(255,255,255,0.2)'}`,
                                  paddingLeft: 8,
                                  display: 'flex',
                                  gap: 6,
                                  alignItems: 'center',
                                  flexWrap: 'wrap',
                                }}
                              >
                                <span style={{ flex: 1, minWidth: 160 }}>
                                  {line}
                                  {b?.note && <span style={{ opacity: 0.85 }}> · {b.note}</span>}
                                </span>
                                {seasonAnnual?.blocks?.[i]?.plan && (
                                  <button
                                    type="button"
                                    data-ss="season-open"
                                    onClick={() => handleOpenSeasonBlock(i)}
                                    style={{
                                      ...BTN_SMALL,
                                      minHeight: 44,
                                      padding: '6px 10px',
                                      fontSize: 11,
                                      flex: 'none',
                                    }}
                                  >
                                    📥 Открыть
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                        {/* Таймлайн: неделя = ячейка, цвет = фаза (Gantt) */}
                        <div data-ss="season-timeline" style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                          {seasonPlanWeekCells(seasonPlan).map((c) => (
                            <span
                              key={c.week}
                              data-ss="season-week"
                              data-phase={c.phase}
                              title={`Нед ${c.week} · ${c.phaseLabel} — ${c.title}`}
                              style={{
                                fontSize: 9,
                                width: 24,
                                height: 24,
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                borderRadius: 7,
                                background: `${c.color}26`,
                                border: `1px solid ${c.color}66`,
                                color: '#fff',
                                fontWeight: c.blockStart ? 800 : 600,
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              {c.week}
                            </span>
                          ))}
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            data-ss="season-copy"
                            onClick={handleCopySeason}
                            style={{ ...BTN_SMALL, flex: 1, minWidth: 120 }}
                          >
                            ⎙ Копировать
                          </button>
                          <button
                            type="button"
                            data-ss="season-print"
                            onClick={handlePrintSeason}
                            style={{ ...BTN_SMALL, flex: 1, minWidth: 120 }}
                          >
                            🖨 Печать
                          </button>
                          <button
                            type="button"
                            data-ss="season-ics"
                            onClick={handleSeasonIcs}
                            style={{ ...BTN_SMALL, flex: 1, minWidth: 120 }}
                          >
                            📅 .ics
                          </button>
                          <button
                            type="button"
                            data-ss="season-clear"
                            onClick={() => {
                              setSeasonPlan(null);
                              setSeasonPresetId('');
                              try {
                                clearSeasonPlan();
                              } catch {
                                /* noop */
                              }
                              setMsg('Сезон сброшен');
                              clearMsgLater(1600);
                            }}
                            style={{ ...BTN_SMALL, flex: 0.7, minWidth: 90 }}
                          >
                            ✕ Сброс
                          </button>
                        </div>
                        {seasonPlan.rationale.length > 0 && (
                          <div
                            style={{
                              fontSize: 10.5,
                              color: '#fff',
                              background: 'rgba(255,255,255,0.03)',
                              padding: '7px 9px',
                              borderRadius: 9,
                              border: '0.5px solid rgba(255,255,255,0.06)',
                              lineHeight: 1.5,
                            }}
                          >
                            {seasonPlan.rationale.join(' · ')}
                          </div>
                        )}
                        {seasonPlan.warnings.length > 0 && (
                          <InfoBanner tone="warn">{seasonPlan.warnings.join(' · ')}</InfoBanner>
                        )}
                        {validateSeasonPeriodization(seasonPlan).warnings.length > 0 && (
                          <InfoBanner tone="info">
                            🧪 Методика: {validateSeasonPeriodization(seasonPlan).warnings.join(' · ')}
                          </InfoBanner>
                        )}
                      </div>
                    )}
                  </div>
                </SectionCard>
              </SectionCard>
              {renderNavRow('quality', 'plan', 'К плану →')}
            </>
          )}
        </div>
      )}

      {step === 'tools' && workMode === 'pro' && (
        <div
          className="ss-pane"
          data-pane="tools"
          data-ss="tools"
          style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
        >
          <SectionCard
            icon="🧰"
            title="Инструменты"
            subtitle="Про-режим: методика, источники, экспорт и диагностика"
            summary={`${SS_WORK_MODE_LABELS_RU[workMode]} · ${cycleId ? `цикл ${cycleId}` : 'без цикла'} · ${weeks}н × ${days}д`}
          >
            <div data-ss="tools-summary" style={{ fontSize: 12.5, color: TEXT_2, lineHeight: 1.5 }}>
              Режим: {SS_WORK_MODE_LABELS_RU[workMode]} · Цикл: {cycleId || 'не выбран'} · {weeks} нед × {days} дн/нед ·
              ПМ:{' '}
              {demoWorkMaxKeys(workMax as any, userWorkMaxKeys).length
                ? `демо/частично (${demoWorkMaxKeys(workMax as any, userWorkMaxKeys).length})`
                : 'свои'}
              {plan ? ` · план: ${plan.id}` : ' · план ещё не собран'}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <button
                type="button"
                data-ss="tools-open-methodology"
                aria-label="Открыть методику и доказательность"
                onClick={() => go('quality')}
                disabled={!plan}
                title={!plan ? 'Сначала собери план' : undefined}
                style={{ ...BTN_SMALL, minHeight: 44, textAlign: 'left' }}
              >
                Методика и доказательность →
              </button>
              <button
                type="button"
                data-ss="tools-open-quality"
                aria-label="Открыть глоссарий PRO, правила IWF и слабые точки"
                onClick={() => go('quality')}
                disabled={!plan}
                title={!plan ? 'Сначала собери план' : undefined}
                style={{ ...BTN_SMALL, minHeight: 44, textAlign: 'left' }}
              >
                Глоссарий PRO · Правила IWF · Слабые точки →
              </button>
              <button
                type="button"
                data-ss="tools-open-export"
                aria-label="Открыть экспорт, печать и мои планы"
                onClick={() => go('export')}
                disabled={exportLocked}
                title={exportLocked ? 'Сначала собери план или год' : undefined}
                style={{ ...BTN_SMALL, minHeight: 44, textAlign: 'left' }}
              >
                Экспорт, печать и «Мои планы» →
              </button>
              <button
                type="button"
                data-ss="tools-open-diagnostics"
                aria-label="Диагностика и инструменты на шаге Качество"
                onClick={() => go('quality')}
                disabled={!plan}
                title={!plan ? 'Сначала собери план' : undefined}
                style={{ ...BTN_SMALL, minHeight: 44, textAlign: 'left' }}
              >
                Диагностика и инструменты (Exercise Lab и хабы) →
              </button>
            </div>
            {!plan && (
              <InfoBanner tone="info">
                Соберите план — разделы «Качество» и «Экспорт» откроются после сборки. Диагностика доступна на шаге
                «Качество».
              </InfoBanner>
            )}
            {plan && (
              <InfoBanner tone="info">
                Источники и доказательность — в листе «Почему?» на шаге «План» и в карточках «Качество» (реестр
                strength-sport-evidence.ts).
              </InfoBanner>
            )}
          </SectionCard>
          {renderNavRow(prevVisibleStep('tools'), null)}
        </div>
      )}

      {step === 'plan' && plan && (
        <>
          <TaAuditCards plan={plan} />
          <div data-ss="plan-coach-host">
            <StrengthPlanCoachCard plan={plan} refreshTick={coachRefreshTick} onOpenStep={goStep} defaultOpen={false} />
          </div>
          {renderWeightCutProtocol()}
          <StrengthSportPlanView
            plan={plan}
            mode={mode}
            workMode={workMode}
            modeColor={modeColor}
            days={days}
            bodyweight={bodyweight}
            sex={sex}
            outside={outside}
            outsideMetrics={outsideMetrics}
            expandedWeek={expandedWeek}
            onToggleWeek={(w) => setExpandedWeek(w)}
            onUpdateEx={updateEx}
            onUpdateSet={updateSet}
            onMoveEx={moveEx}
            onMedleyChange={handleMedleyChange}
            annual={annual}
            onAnnualChange={(ann) => {
              // Контракт false: при отказе хранилища состояние/история PlanView не двигаются,
              // success-тост не перетирает предупреждение о квоте.
              if (!annualSavedNow(ann)) {
                setMsg('⚠ Год не сохранён — нет места в хранилище (изменение пропадёт при перезагрузке)');
                clearMsgLater(3600);
                return false;
              }
              // Правки года (недели/удаление блока) синкаем в общий год, а не только метаданные.
              let sync: { ok: boolean; note?: string };
              try {
                sync = syncStrengthAnnualToGeneral(ann);
              } catch (e) {
                sync = { ok: false, note: e instanceof Error ? e.message : String(e) };
              }
              if (!sync.ok) {
                setMsg(`⚠ Год сохранён, но не синхронизирован с общим планом: ${sync.note || 'неизвестно'}`);
                clearMsgLater(4200);
              }
              setAnnual(ann);
              return true;
            }}
            annualCycleSel={annualCycleSel}
            onAnnualCycleSel={setAnnualCycleSel}
            rankedCycles={rankedCycles}
            msg={msg}
            setMsg={setMsg}
            seasonGppWeeks={seasonGppWeeks}
            setSeasonGppWeeks={setSeasonGppWeeks}
            seasonTransWeeks={seasonTransWeeks}
            setSeasonTransWeeks={setSeasonTransWeeks}
            onExportProgram={exportToUserProgram}
            onBuildSeason={handleBuildSeason}
            onBuildAnnualFromCycles={handleBuildAnnualFromCycles}
            onLogChange={() => setCoachRefreshTick((t) => t + 1)}
            onReplaceExercise={(next) => {
              // Контракт false: при отказе хранилища состояние плана не меняем,
              // иначе история PlanView разойдётся с фактическим планом.
              const refreshed = refreshStrengthSportDerived(next as any) as StrengthSportPlan;
              const ok = saveStrengthSportPlan(refreshed);
              if (!ok) {
                setMsg('⚠ Замена не сохранена (квота)');
                clearMsgLater(2400);
                return false;
              }
              setPlan(refreshed);
              setMsg('План обновлён: замена упражнения');
              clearMsgLater(2400);
              return true;
            }}
            onUpdatePlan={(next) => {
              // Волна 6: undo/redo и сдвиг дат из PlanView. Успешный статус показывает
              // сам PlanView (doMsg), здесь — только ошибка сохранения.
              const refreshed = refreshStrengthSportDerived(next as any) as StrengthSportPlan;
              const ok = saveStrengthSportPlan(refreshed);
              if (!ok) {
                setMsg('⚠ Правка не сохранена (квота)');
                clearMsgLater(2400);
                return false;
              }
              setPlan(refreshed);
              // Волна 18: дублирование недели меняет длину плана — синкаем weeks мастера,
              // не трогая остальные (возможно несохранённые) поля мастера. Слайдер ограничен 16.
              try {
                const prevWeeks = Number((plan as any)?.weeks);
                const nextWeeks = Number((refreshed as any)?.weeks);
                if (Number.isFinite(nextWeeks) && nextWeeks !== prevWeeks) {
                  if (nextWeeks >= 2 && nextWeeks <= 16) {
                    if (nextWeeks !== weeks) setWeeks(nextWeeks);
                  } else if (nextWeeks > 16) {
                    if (weeks !== 16) setWeeks(16);
                    setMsg('⚠ План длиннее 16 недель — мастер ограничен 16');
                    clearMsgLater(3200);
                  }
                }
              } catch {}
              // Волна 15: калибровка ПМ в PlanView меняет plan.workMax — синкаем ПМ мастера.
              // Волна 16 (P2-1): только ДЕЛЬТА относительно предыдущего плана (plan.workMax),
              // а не сравнение с мастером. Обычные правки/undo/сдвиг дат workMax плана не
              // меняют → мастер не трогаем (не затираем несохранённые ПМ пользователя и не
              // переписываем мастер прогрессированным ПМ после кросс-мезо: progHash остаётся
              // согласован, следующая сборка не даёт двойную прогрессию).
              // Синкаем только ключи, изменившиеся между plan.workMax и refreshed.workMax
              // (калибровка ПМ / пересборка / replan).
              try {
                const prevWm =
                  plan && (plan as any).workMax && typeof (plan as any).workMax === 'object'
                    ? safeWorkMaxPatch((plan as any).workMax)
                    : null;
                const nextWm = safeWorkMaxPatch((refreshed as any).workMax);
                if (prevWm) {
                  const changedKeys = Object.keys(nextWm).filter((k) => {
                    const before = prevWm[k];
                    return before === undefined || before !== nextWm[k];
                  });
                  if (changedKeys.length) {
                    const curWm: Record<string, any> =
                      workMax && typeof workMax === 'object' ? (workMax as Record<string, any>) : {};
                    const merged: Record<string, any> = { ...curWm };
                    for (const k of changedKeys) merged[k] = nextWm[k];
                    setWorkMax(merged as any);
                    const snapKeys = (refreshed as any)?.inputSnapshot?.userWorkMaxKeys;
                    setUserWorkMaxKeys((prevKeys) => {
                      const prev = Array.isArray(prevKeys) ? prevKeys : [];
                      // Волна 16 (P3, ревью): объединяем provenance мастера, снапшота и
                      // изменённых ключей, а не заменяем список снапшотом — иначе
                      // несохранённые ПМ мастера (вне inputSnapshot.userWorkMaxKeys) теряли метку.
                      const union = [...prev, ...(Array.isArray(snapKeys) ? snapKeys : []), ...changedKeys];
                      return userWorkMaxKeysOf(merged, union);
                    });
                  }
                }
              } catch {}
              // Сдвиг дат в PlanView синкаем с мастером безусловно: дата пика — как в плане;
              // дата старта — снапшот/первая сессия как есть (в т.ч. ±день, не только понедельник).
              try {
                const snap: any = (refreshed as any).inputSnapshot || {};
                if (typeof snap.competitionDate === 'string' && snap.competitionDate !== competitionDate) {
                  setCompetitionDate(snap.competitionDate);
                }
                let nextStart: string | null =
                  typeof snap.startDate === 'string' && isIsoDate(snap.startDate) ? snap.startDate : null;
                if (!nextStart) {
                  const ws = Array.isArray((refreshed as any).weeksData) ? (refreshed as any).weeksData : [];
                  for (const w of ws) {
                    const sessions = Array.isArray(w?.sessions) ? w.sessions : [];
                    for (const sess of sessions) {
                      if (typeof sess?.date === 'string' && isIsoDate(sess.date)) {
                        nextStart = sess.date;
                        break;
                      }
                    }
                    if (nextStart) break;
                  }
                }
                if (nextStart && nextStart !== startDate) setStartDate(nextStart);
              } catch {}
              return true;
            }}
          />
          <TaReferencePanel />
          <div data-ss="ta-rules-pro-host">
            <StrengthTaRulesCard defaultOpen={false} />
          </div>
          {(plan?.mode ?? mode) !== 'weightlifting' && (
            <>
              <div data-ss="sm-event-book-host">
                <StrengthSmEventPlaybookCard defaultOpen={false} />
              </div>
              <div data-ss="sm-cue-pack-host">
                <StrengthSmCuePackCard defaultOpen={false} />
              </div>
            </>
          )}
        </>
      )}
      {step === 'plan' && plan && renderNavRow('split', nextVisibleStep('plan'))}
      {step === 'plan' && !plan && (
        <SectionCard icon="📋" title="Плана пока нет" subtitle="Здесь появятся сводка, гант, попытки и недели">
          <div style={{ textAlign: 'center', fontSize: 44, lineHeight: 1, padding: '8px 0 4px' }} aria-hidden="true">
            📋
          </div>
          <div style={{ fontSize: 14, color: TEXT_2, textAlign: 'center', lineHeight: 1.55 }}>
            Выбери сплит и нажми «Собрать план» — выдача строится под режим, цель и слабые зоны.
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" onClick={() => setStep('split')} style={{ ...BTN, flex: 1 }}>
              ← К сплиту
            </button>
            <button
              type="button"
              data-ss="build"
              onClick={build}
              disabled={building || quickBuildBlocked}
              title={quickBuildBlocked ? 'Отметьте все 3 подтверждения мини-скрина на шаге «Старт»' : undefined}
              style={{
                ...(mode === 'strongman' ? BTN_STRONG : BTN_PRIMARY),
                flex: 1.4,
                opacity: building || quickBuildBlocked ? 0.6 : 1,
              }}
            >
              ✦ Собрать план
            </button>
          </div>
          {building && (
            <div
              role="status"
              style={{
                fontSize: 13,
                fontWeight: 700,
                color: TEXT_2,
                textAlign: 'center',
                background: 'rgba(255,255,255,0.04)',
                border: '1px solid rgba(255,255,255,0.07)',
                padding: '10px 12px',
                borderRadius: 12,
              }}
            >
              ⏳ {buildStage}
            </div>
          )}
        </SectionCard>
      )}
    </div>
  );
};
