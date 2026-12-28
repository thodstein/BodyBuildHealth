/**
 * ArmAutoConstructor.tsx — PRO-конструктор армрестлинг/армлифтинг.
 * Подача 1-в-1 с BbAutoConstructor: общий кит training-ui (bbCardChrome /
 * bbIconTile / bbCardTitle / bbCardBadge), общая лента шагов PlannerStepNav
 * с вертикальными разделителями (без названий групп), шапка и flash на
 * PLANNER_* токенах, свой скролл при смене шага.
 * 8 шагов: params → athlete → grip → split → plan → quality → export → year.
 * DOM-контракты (классы .ad-*, data-arm хуки, строки, aria) сохранены.
 */
import React, { useMemo, useState, useEffect } from 'react';
import { readArmVariantStore, writeArmVariantStore } from '../../../engines/arm/arm-variants';
import {
  applyArmReturnToLoadCapsToPlan,
  buildArmPlan,
  effectiveArmWorkMax,
} from '../../../engines/arm/arm-builder.engine';
import { finalizeArmPlan } from '../../../engines/arm/arm-finalize.engine';
import { rankArmSplits, armSplitReport } from '../../../engines/arm/arm-selector.engine';
import { buildArmSchedule } from '../../../engines/arm/arm-specialization.engine';
import { armPlanSnapshotId, refreshArmPlanSnapshot } from '../../../engines/arm/arm-plan-snapshot.engine';
import {
  buildArmPrintHtml,
  buildArmIcs,
  buildArmPlanCsv,
  buildArmCoachReportMd,
  armCoachReportFileName,
  armPlanExportBlockReasons,
  assertArmPlanExportable,
  ArmPlanExportBlockedError,
} from '../../../engines/arm/arm-export.engine';
import { replanArmMesoFromFact, armReplanLines } from '../../../engines/arm/arm-replan.engine';
import { armExerciseWhy, type ArmExerciseWhy } from '../../../engines/arm/arm-exercise-why';
import { armExerciseQuality, armExerciseQualityLine } from '../../../engines/arm/arm-exercise-quality';
import {
  ARM_GYM_PROFILES,
  armGymProfile,
  armGymProfileOrDefault,
  buildArmTravelWeek,
  summarizeArmGymFit,
  type ArmGymProfileId,
} from '../../../engines/arm/arm-gym-profiles';
import { ARM_SPLIT_PATTERNS } from '../../../engines/arm/arm-split-patterns';
import { armProgramToPlanInput, type ArmProgramEntry } from '../../../engines/arm/arm-program-library';
import {
  ARM_IMPLEMENT_LABEL,
  ARM_MUSCLE_RU,
  ARM_MUSCLES,
  type ArmCalibrationExercise,
  type ArmSpecializationBlock,
  type ArmWeeklyCheckin,
} from '../../../engines/arm/arm-types';
import type { ArmPainMonitorInput } from '../../../engines/arm/arm-pain-monitor.engine';
import { calibrateArmWorkMax, calibrationFromTestWeek } from '../../../engines/arm/arm-calibration.engine';
import { ARM_TECHNIQUE_DRILLS } from '../../../engines/arm/arm-technique-curriculum.engine';
import {
  loadArmCheckins,
  saveArmCheckin,
  removeArmCheckin,
  armCheckinTrend,
} from '../../../engines/arm/arm-weekly-checkin.engine';
import { injectArmCorrections, specTargetSetsByPlanWeek } from '../../../engines/arm/arm-diagnostics-injection.engine';
import { bridgeDoseFromPayload } from '../../../engines/arm/arm-correction-dose.engine';
import {
  injectArmliftCorrections,
  applyArmliftSpecWave,
  type ArmliftInjectionItem,
} from '../../../engines/arm/armlift-injection.engine';
import { buildWafStartCard, WAF_AGE_GROUP_RU, WafParaClass } from '../../../engines/arm/arm-waf.engine';
import { WAF_FOULS, WAF_FOULS_OUT_AFTER } from '../../../engines/arm/arm-start-strap.engine';
import { buildSupermatchPlan } from '../../../engines/arm/arm-supermatch.engine';
import { profileOpponent } from '../../../engines/arm/arm-matchup.engine';
import { ladderAdvice } from '../../../engines/arm/arm-implement-ladder.engine';
import { buildArmCalendar, superSeriesYear } from '../../../engines/arm/arm-calendar.engine';
import { buildContestSimWeek } from '../../../engines/arm/arm-contest-sim.engine';
import { suggestSplitForCycle, consentPreview } from '../../../engines/arm/arm-pro5-ux.engine';
import { buildGripRpe } from '../../../engines/arm/arm-grip-rpe.engine';
import { ARM_CYCLE_LIBRARY, fitCycleToWeeks, getArmCycle } from '../../../engines/arm/arm-cycle-library.engine';
import { rankArmCycles } from '../../../engines/arm/arm-cycle-selector.engine';
import { planArmPeaks } from '../../../engines/arm/arm-periodization.engine';
import { armFactFeedback, armPlanCompliance } from '../../../engines/arm/arm-plan-feedback.engine';
import { armSetFeedbackFromFacts, armSetFeedbackSummary } from '../../../engines/arm/arm-set-feedback.engine';
import { loadHubDiarySessions } from '../../../engines/hub-diary.engine';
import { localIsoDate, isIsoDate } from '../../../core/local-date';
import { GRIP_IMPLEMENTS, type ArmImplement } from '../../../engines/arm/arm-grip.engine';
import { ARM_MEDLEYS, getMedley } from '../../../engines/arm/arm-medley.engine';
import { buildArmProSummary, localizeArmCycleFitText } from '../../../engines/arm/arm-pro-integration.engine';
import { resolveArmMovementIntake } from '../../../engines/arm/arm-movement-intake.engine';
import { armliftMovementFlashLines, readArmliftMovementPack } from '../../../engines/arm/armlift-movement-lines.engine';
import { loadArmliftAnnualOverlay } from '../../../engines/arm/armlift-annual-bridge.engine';
import { planBilateralVolume } from '../../../engines/arm/arm-bilateral.engine';
import { planWeightCut, weeksUntilStart } from '../../../engines/arm/arm-competition-prep.engine';
import { ARM_EXERCISES } from '../../../core/exercise-catalog-arm';
import {
  buildArmYearBlocks,
  armYearBlocksToMacro,
  hasArmWorkMaxData,
  armWorkMaxOnly,
  isArmWorkMaxKey,
} from '../../../engines/arm/arm-annual';
import {
  buildArmPlanAsync,
  buildArmYearAsync,
  isArmBuildWorkerSupported,
  prewarmArmBuildWorker,
} from '../../../engines/arm/arm-build-async';
import { syncArmExerciseWorkSets } from '../../../engines/arm/arm-sets-integrity.engine';
import { loadArmAnnotations, armAnnotationLines } from '../../../engines/arm/arm-annotations.engine';
import { ARMLIFT_WEAK_LINK_SHORT_RU } from '../../../engines/arm/armlift-diagnosis.engine';
import { ArmAnnotationsPanel } from './arm-annotations-panel';
import { ArmRulebookPanel } from './arm-rulebook-panel';
import { saveAnnualTrainingPlan } from '../../../engines/annual-training/annual-training-storage';
import {
  annualPlanFromMacro,
  setAnnualBlockConfig,
  buildAnnualPlan,
} from '../../../engines/annual-training/block-builders.engine';
import {
  PLATFORM_WR,
  planAttempts,
  platformWrFor,
  platformIsInternal,
  loadPlatformLog,
  savePlatformLogEntry,
} from '../../../engines/arm/arm-platform.engine';
import {
  parseArmResultJson,
  parseArmResultCsv,
  applyArmResultImport,
} from '../../../engines/arm/arm-result-import.engine';
import { assessArmReadiness } from '../../../engines/arm/arm-readiness.engine';
import { resolveArmReturnToLoad } from '../../../engines/arm/arm-return-to-load.engine';
import { loadSRPESessions } from '../../../engines/pro/srpe-store';
import { acuteChronicRatio, toDailyLoads } from '../../../engines/pro/training-load.engine';
import {
  loadForceTrials,
  buildWeeklyStats,
  fatigueTrend,
  forceTrend,
} from '../../../engines/arm/arm-force-history.store';
import {
  ARM_BIOMECH,
  ARM_WEAK_POINTS,
  isArmWeakPoint,
  type ArmWeakPoint,
} from '../../../engines/arm/arm-biomechanics.engine';
import { auditArmPlan, worstArmPoint } from '../../../engines/arm/arm-plan-audit.engine';
import { scoreArmPlan } from '../../../engines/arm/arm-plan-score.engine';
import { buildArmCorrectiveBlock, ARM_CORRECTIVE_PHASE_LABEL } from '../../../engines/arm/arm-corrective-block.engine';
import { calibrateArmMevFromFact, ARM_MEV_CALIBRATION_LABEL } from '../../../engines/arm/arm-mev-calibration.engine';
import { buildArmAdaptiveTaper } from '../../../engines/arm/arm-adaptive-taper.engine';
import { taperStateFor } from '../../../engines/arm/arm-pro5-core.engine';
import { recommendArmPedMethodology, ARM_PED_HONESTY_DISCLAIMER } from '../../../engines/arm/arm-ped-methodology';
import { ArmProgramLibraryPicker } from './ArmProgramLibraryPicker';
import { ArmProgramLibraryScreen } from './ArmProgramLibraryScreen';
import { matchPhaseRu } from './arm-hub-shared';
import { ARM_EQUIP_RU, ARM_EXERCISE_DIFFICULTY_RU } from './arm-labels-ru';
import { ArmTechniqueCard } from './ArmTechniqueCard';
import { ArmGripCard } from './ArmGripCard';
import { ArmHeatmap } from './ArmHeatmap';
import { useDataLink } from '../../../core/data-link';
import { printHtmlApk, shareOutcomeLabel, saveTextFileApk, saveCsvApk, copyOrShareText } from '../../../core/apk-share';
import { labTrainingAdjust, type SerumLabTrainingSignals } from './lab-training-adjust';
import { armBuilderProfilePatch, armProfileSnapshot } from '../../../engines/arm/arm-profile.adapter';
import { armConsentGranted } from '../../../engines/arm/arm-consent';
import {
  armWearableFreshness,
  mergeWearableIntoArmReadiness,
  readArmWearableDaily,
  type ArmWearableDaily,
} from '../../../engines/arm/arm-wearable.engine';
import { WEARABLE_UPDATED_EVENT } from '../../../core/health-telemetry-bridge';
import { applyArmMobilityToProfileSafe, clearArmMobilityFromProfile } from '../../../engines/arm/arm-mobility.engine';
import { subscribePlannerApply, getPlannerApply } from './planner-bridge';
import './arm-design.css';
import {
  CARD,
  SMALL,
  BTN,
  BTN_GHOST,
  H,
  IN,
  bbCardChrome,
  bbIconTile,
  bbCardTitle,
  bbCardBadge,
  PlannerNestedCardContext,
  PLANNER_SUBCARD,
  plannerTitleText,
  PlannerStepNav,
  usePlannerStepScroll,
  PLANNER_HEAD_BAR,
  PLANNER_HEAD_TITLE,
  PLANNER_FLASH,
  PLANNER_STEP_NAV_WRAP,
} from './training-ui';
import { buzzPlanner } from './planner-ui';
import { AdSwitch, AdSheetSelect } from './arm-design-system';
import { EditorPopupSelect } from './EditorPopup';
import { isNativeApp } from '../../../core/app-platform';
import { ensureArmApkStyles } from './arm-apk-loader';
import { ruCount, RU_SETS, RU_BLOCKS, RU_MEASUREMENTS, RU_DRILLS } from '../../../engines/ru-plural';
import { armL, armLDeep, useArmLang, type ArmLang } from '../../../data/arm-i18n';
import { ArmLangToggle } from './arm-locale-toggle';

type ArmCountForms = Parameters<typeof ruCount>[1];
/** Число + единица по языку ARM: RU — ruCount (правильные формы), EN/ES — one/many. */
function armCountName(
  n: number,
  forms: ArmCountForms,
  lang: ArmLang,
  en: [string, string],
  es: [string, string],
): string {
  if (lang === 'ru') return ruCount(n, forms);
  const [one, many] = lang === 'es' ? es : en;
  return `${n} ${n === 1 ? one : many}`;
}

/** Русские подписи грейда оценки качества ARM-плана (scoreArmPlan). */
const ARM_PLAN_SCORE_BAND_RU: Record<string, string> = {
  excellent: '🟢 отлично',
  good: '🟡 хорошо',
  fair: '🟠 удовлетворительно',
  weak: '🔴 слабо',
};

/** Русские подписи статусов MEV-калибровки по факту (arm-mev-calibration). */
const ARM_MEV_STATUS_RU: Record<string, string> = {
  raised: 'повышен',
  kept: 'без изменений',
  lowered: 'снижен',
  no_data: 'нет данных',
};

/** Русские подписи режимов адаптивного тейпера (arm-adaptive-taper). */
const ARM_ADAPTIVE_TAPER_MODE_RU: Record<string, string> = {
  standard: 'стандартный',
  deload: 'разгрузочный',
  hold: 'удержание',
  extended: 'расширенный',
};

/** Health/measurement keys конструктора: читаем/пишем только с согласием
 *  (armConsentGranted), без него работаем в памяти. План/варианты/даты сборки
 *  сюда не входят — это тренировочные данные, не замеры здоровья. */
const ARM_CONSTRUCTOR_HEALTH_KEYS = new Set([
  'he_arm_last_diagnostics',
  'he_arm_last_weakpoints',
  'he_arm_last_causes',
  'he_arm_last_rankedids',
  'he_arm_last_tendon',
  'he_arm_last_wave',
  'he_arm_last_spec_sets',
  'he_arm_last_daymap',
  'he_arm_ortho_mobility',
  'he_arm_ortho_guards',
  'he_arm_ortho_flags',
  'he_armlifting_corrections',
  'he_arm_table_iq',
]);
/** Wave 11: профиль оборудования («Зал/дом/поездка») — UI-предпочтение, не
 *  замеры здоровья: читаем/пишем без согласия и в ARM_CONSTRUCTOR_HEALTH_KEYS
 *  не входит (сброс health-ключей профиль не стирает). Битое значение
 *  валидируется через armGymProfile() → дефолт full_gym. */
const ARM_GYM_PROFILE_KEY = 'he_arm_gym_profile_v1';
export function armHealthGet(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined' || !armConsentGranted()) return null;
    if (!ARM_CONSTRUCTOR_HEALTH_KEYS.has(key)) return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function armHealthSet(key: string, value: string): boolean {
  try {
    if (typeof localStorage === 'undefined' || !armConsentGranted()) return false;
    if (!ARM_CONSTRUCTOR_HEALTH_KEYS.has(key)) return false;
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
export function armHealthRemove(key: string): void {
  try {
    if (typeof localStorage === 'undefined' || !armConsentGranted()) return;
    if (!ARM_CONSTRUCTOR_HEALTH_KEYS.has(key)) return;
    localStorage.removeItem(key);
  } catch {
    /* noop */
  }
}

/* ── Единый плотный каркас: Ad* — тонкие обёртки над китом training-ui
 * (BB-авто — эталон). DOM-контракты 1-в-1: классы .ad-* + data-arm хуки +
 * строки + aria. Визуал карточек — ровно кит ББ-авто (bbCardChrome: радиус
 * 14, кромка акцента 2px сверху, тайл 26px, заголовок 12.5/800), а не
 * локальная копия со стеклом и радиусом 12 — иначе «одинаковые» планировщики
 * расходились. Скрытое = collapsed-тело нулевой высоты (grid 0fr / opacity 0,
 * без display:none): пустот нет, контент остаётся в DOM для скринридеров и
 * тестовых запросов. ── */

/** Акценты секций — палитра ББ-авто (одна набор, чтобы планы читались одинаково). */
const AD_ACCENT = {
  params: 'var(--ad-c-purple)',
  weak: 'var(--ad-amber)',
  ped: 'var(--ad-c-pink)',
  max: 'var(--ad-c-cyan)',
  waf: 'var(--ad-c-blue)',
  grip: 'var(--ad-c-blue-strong)',
  split: 'var(--ad-c-purple)',
  axis: 'var(--ad-c-rose)',
  plan: 'var(--ad-acc)',
  ready: 'var(--ad-amber)',
  weights: 'var(--ad-c-cyan)',
  platform: 'var(--ad-c-violet)',
  export: 'var(--ad-c-blue)',
  year: 'var(--ad-c-violet)',
  total: 'var(--ad-acc)',
} as const;

/** Полупрозрачная производная акцента без hex-литералов и без color-mix():
 *  старые Android WebView (<111) не понимают color-mix и отбрасывают всё
 *  объявление. Используем классический rgba(var(--ad-…-rgb), α), который
 *  понимают все целевые WebView; alpha считается из тех же /255, что и прежний
 *  hex-суффикс кита `accent + '2e'`. */
const AD_TINT_RGB: Record<string, string> = {
  'var(--ad-acc)': 'var(--ad-acc-rgb)',
  'var(--ad-amber)': 'var(--ad-amber-rgb)',
  'var(--ad-red)': 'var(--ad-red-rgb)',
  'var(--ad-green)': 'var(--ad-green-rgb)',
  'var(--ad-cyan)': 'var(--ad-cyan-rgb)',
  'var(--ad-c-purple)': 'var(--ad-c-purple-rgb)',
  'var(--ad-c-pink)': 'var(--ad-c-pink-rgb)',
  'var(--ad-c-cyan)': 'var(--ad-c-cyan-rgb)',
  'var(--ad-c-blue)': 'var(--ad-c-blue-rgb)',
  'var(--ad-c-blue-strong)': 'var(--ad-c-blue-strong-rgb)',
  'var(--ad-c-blue-light)': 'var(--ad-c-blue-light-rgb)',
  'var(--ad-c-rose)': 'var(--ad-c-rose-rgb)',
  'var(--ad-c-violet)': 'var(--ad-c-violet-rgb)',
};
function adTint(accent: string, alphaPct: string): string {
  const byte = Math.round((parseFloat(alphaPct) / 100) * 255);
  if (accent.startsWith('#')) {
    return `${accent}${byte.toString(16).padStart(2, '0')}`;
  }
  const rgb = AD_TINT_RGB[accent];
  const alpha = Math.round((byte / 255) * 100000) / 100000;
  if (rgb) return `rgba(${rgb}, ${alpha})`;
  // Неизвестный токен: нейтральная безопасная альфа (не роняем объявление в старом WebView).
  return `rgba(255, 255, 255, ${alpha})`;
}
function adCardChrome(accent: string): React.CSSProperties {
  if (accent.startsWith('#')) return bbCardChrome(accent);
  return {
    ...bbCardChrome(accent),
    border: `1px solid ${adTint(accent, '18.039')}`,
    borderTop: `2px solid ${adTint(accent, '33.333')}`,
  };
}
function adIconTile(accent: string): React.CSSProperties {
  if (accent.startsWith('#')) return bbIconTile(accent);
  return {
    ...bbIconTile(accent),
    background: adTint(accent, '12.157'),
    border: `1px solid ${adTint(accent, '26.667')}`,
  };
}
function adCardBadge(accent: string): React.CSSProperties {
  if (accent.startsWith('#')) return bbCardBadge(accent);
  return {
    ...bbCardBadge(accent),
    background: adTint(accent, '10.196'),
    border: `1px solid ${adTint(accent, '26.667')}`,
  };
}

type AdStepDef = { id: string; label: string };

/** Ведущий эмодзи заголовка уходит в тайл (как `icon` в BbCard), остальное — в текст. */
function splitIconTitle(title: React.ReactNode): { icon?: string; text: React.ReactNode } {
  if (typeof title !== 'string') return { text: title };
  const m = title.match(/^([\u{1F000}-\u{1FAFF}\u{2190}-\u{2BFF}\u{FE0F}\u{20E3}\u{200D}]{1,6})\s*/u);
  return m ? { icon: m[1], text: title.slice(m[0].length) } : { text: title };
}

/** Корень шага. Отступы и ширину даёт хост окна конструктора (.tp-cbody) —
 *  ровно как в ББ-авто, поэтому своего maxWidth/padding здесь нет. */
function AdRoot({ rootClass, children, busy }: { rootClass: string; children: React.ReactNode; busy?: boolean }) {
  React.useEffect(() => {
    ensureArmApkStyles();
  }, []);
  // Отступы и ширину даёт хост окна конструктора (.tp-cbody) — как в ББ-авто.
  // busy: блокируем ввод на время фоновой Worker-сборки (inert + pointer-events),
  // чтобы результат не разошёлся с изменёнными параметрами (stale-seq guard — тоже).
  return (
    <div
      className={
        isNativeApp()
          ? `${rootClass} arm-apk ad-wrap planner-root ath-scope`
          : `${rootClass} ad-wrap planner-root ath-scope`
      }
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        width: '100%',
        minWidth: 0,
        // Как задумано в arm-design.css (.ad-wrap max-width: 980px): на десктопе
        // конструктор центрируется, а не растягивается на 1400+ px пустой карточкой.
        // На телефоне 980 > ширины экрана — фактически 100%.
        maxWidth: 980,
        ...(busy ? { pointerEvents: 'none', userSelect: 'none', opacity: 0.94 } : {}),
      }}
      aria-busy={busy ? 'true' : undefined}
      {...(busy ? ({ inert: '' } as any) : {})}
    >
      {children}
    </div>
  );
}
/** Обёртка шага — без собственной рамки: шаг состоит из карточек кита (AdSec),
 *  ровно как в ББ-авто (раньше AdCard + AdSec давали «двойные» карточки). */
function AdCard({ className, children, style, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={className ? `ad-card ${className}` : 'ad-card'}
      style={{ display: 'flex', flexDirection: 'column', gap: 8, ...style }}
      {...rest}
    >
      {children}
    </div>
  );
}
function AdSec({
  title,
  hint,
  children,
  hook,
  collapsible,
  defaultOpen,
  summary,
  status,
  accent = AD_ACCENT.params,
  lazyMount,
}: {
  title: React.ReactNode;
  hint?: React.ReactNode;
  children: React.ReactNode;
  hook?: string;
  collapsible?: boolean;
  defaultOpen?: boolean;
  summary?: React.ReactNode;
  status?: 'ok' | 'warn';
  accent?: string;
  lazyMount?: boolean;
}) {
  // Вторичное по умолчанию закрыто (BB-эталон PlannerFold); первичное — открыто.
  const [open, setOpen] = React.useState(defaultOpen ?? !collapsible);
  const [everOpened, setEverOpened] = React.useState(open);
  const { icon, text } = splitIconTitle(title);
  /* Кит ББ-авто: верхнеуровневая секция — карточка, вложенная — плоский
     под-блок (без второго стеклянного слоя). Заголовок родителя не дублируем. */
  const parentTitle = React.useContext(PlannerNestedCardContext);
  const nested = parentTitle !== null;
  const ownTitle = plannerTitleText(text);
  const hideDupTitle = nested && ownTitle !== '' && ownTitle === parentTitle;
  const chrome: React.CSSProperties = nested ? PLANNER_SUBCARD : { ...adCardChrome(accent), marginBottom: 0 };
  const dot = status ? (
    <span
      className="ad-dot"
      data-s={status}
      aria-hidden
      style={{
        width: 8,
        height: 8,
        borderRadius: 99,
        background: status === 'ok' ? 'var(--ad-acc)' : 'var(--ad-amber)',
        display: 'inline-block',
        marginRight: 6,
      }}
    />
  ) : null;
  const head = (
    <>
      {icon && !hideDupTitle ? (
        <span className="ad-sec-ic" aria-hidden style={adIconTile(accent)}>
          {icon}
        </span>
      ) : null}
      {dot}
      {!hideDupTitle ? (
        <span className="ad-sec-t" style={{ ...bbCardTitle, flex: 1, margin: 0 }}>
          {text}
        </span>
      ) : null}
      {!open && summary ? (
        <span className="ad-sec-sum" style={adCardBadge(accent)}>
          {summary}
        </span>
      ) : null}
    </>
  );
  const bodyStyle: React.CSSProperties = {
    marginTop: open ? 8 : 0,
    ...(open ? {} : { display: 'grid', gridTemplateRows: '0fr', opacity: 0, pointerEvents: 'none' as const }),
  };
  if (!collapsible) {
    return (
      <div
        className="ad-sec"
        {...(hook ? { 'data-arm': hook } : {})}
        style={{ ...chrome, display: 'flex', flexDirection: 'column' }}
      >
        {icon || dot || !hideDupTitle ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>{head}</div>
        ) : null}
        {hint ? (
          <div
            className="ad-sec-hint"
            style={{ fontSize: 10.5, color: 'var(--ad-text)', lineHeight: 1.45, marginBottom: 8 }}
          >
            {hint}
          </div>
        ) : null}
        <PlannerNestedCardContext.Provider value={ownTitle || parentTitle || ''}>
          {children}
        </PlannerNestedCardContext.Provider>
      </div>
    );
  }
  return (
    <div
      className="ad-sec"
      {...(hook ? { 'data-arm': hook } : {})}
      style={{ ...chrome, display: 'flex', flexDirection: 'column' }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          className="ad-sec-head"
          aria-expanded={open}
          onClick={() => {
            buzzPlanner();
            if (!open) setEverOpened(true);
            setOpen(!open);
          }}
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            padding: 0,
            cursor: 'pointer',
            background: 'transparent',
            border: 'none',
            color: 'var(--ad-text)',
            textAlign: 'left',
            fontFamily: 'inherit',
            minHeight: 28,
          }}
        >
          {head}
          <span
            className="ad-sec-chev"
            aria-hidden
            style={{
              marginLeft: 'auto',
              fontSize: 11,
              color: 'var(--ad-text)',
              display: 'inline-block',
              transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
              transition: 'transform .2s',
            }}
          >
            ▾
          </span>
        </button>
      </div>
      {hint && open ? (
        <div
          className="ad-sec-hint"
          style={{ fontSize: 10.5, color: 'var(--ad-text)', lineHeight: 1.45, marginTop: 6 }}
        >
          {hint}
        </div>
      ) : null}
      <div className="ad-sec-body" data-collapsed={!open} style={bodyStyle}>
        {/* Скрытие свёрнутого тела — только CSS-правилом `.ad-sec-body > *`
            (arm-design.css). Инлайновый `overflow: hidden` здесь глобальный
            мобильный рул styles.css (`[style*='overflow: hidden'] { overflow:
            visible !important }`) превращал в visible: скрытый список циклов
            (8k px) создавал пустой скролл и горизонтальный вылет (аудит 2026-12). */}
        <div>
          {!lazyMount || everOpened ? (
            <PlannerNestedCardContext.Provider value={ownTitle || parentTitle || ''}>
              {children}
            </PlannerNestedCardContext.Provider>
          ) : null}
        </div>
      </div>
    </div>
  );
}
function AdGrid({ cols, children }: { cols: '2' | '3' | 'auto' | 'auto-sm'; children: React.ReactNode }) {
  return (
    <div
      className="ad-grid"
      data-cols={cols}
      style={{
        display: 'grid',
        gap: 6,
        gridTemplateColumns:
          cols === '3'
            ? 'repeat(auto-fit, minmax(150px, 1fr))'
            : cols === '2'
              ? 'repeat(auto-fit, minmax(180px, 1fr))'
              : '1fr',
      }}
    >
      {children}
    </div>
  );
}
function AdField({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  const styled = React.Children.map(children, (ch) => {
    if (React.isValidElement(ch) && (ch.type === 'input' || ch.type === 'select'))
      return React.cloneElement(ch as React.ReactElement<any>, {
        style: { ...(ch.props as any).style, ...IN, minHeight: 48, width: '100%' },
      });
    return ch;
  });
  return (
    <label
      className="ad-field"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        fontSize: 11,
        fontWeight: 700,
        color: 'var(--ad-text)',
      }}
    >
      <span className="ad-fl">{label}</span>
      {styled}
    </label>
  );
}

function AdChip({
  active,
  children,
  onClick,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      className="ad-chip"
      data-active={!!active}
      aria-pressed={!!active}
      onClick={onClick}
      style={{
        padding: '8px 12px',
        borderRadius: 'var(--ath-radius-sm, 10px)',
        fontSize: 12,
        fontWeight: !!active ? 700 : 500,
        cursor: 'pointer',
        minHeight: 44,
        border: !!active ? '1px solid var(--accent-line)' : '1px solid var(--border-subtle)',
        background: !!active ? 'var(--accent-soft)' : 'var(--surface-2)',
        color: !!active ? 'var(--accent)' : 'var(--text)',
        fontVariantNumeric: 'tabular-nums',
      }}
      {...rest}
    >
      {children}
    </button>
  );
}
function AdBtn({
  variant = 'primary',
  block,
  hero,
  children,
  onClick,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'ghost' | 'amber' | 'danger' | 'dark';
  block?: boolean;
  hero?: boolean;
}) {
  const st = variant === 'primary' ? BTN : BTN_GHOST;
  return (
    <button
      className={`ad-btn${block ? ' ad-btn-block' : ''}${hero ? ' ad-btn-hero' : ''}`}
      data-variant={variant}
      onClick={onClick}
      style={{
        ...st,
        minHeight: hero ? 56 : 48,
        borderRadius: hero ? 'var(--ath-radius, 14px)' : 'var(--ath-radius-sm, 10px)',
        ...(block ? { width: '100%' } : {}),
        ...(hero ? { fontSize: 14, padding: '14px 16px' } : {}),
      }}
      {...rest}
    >
      {children}
    </button>
  );
}
function AdBanner({
  tone = 'info',
  children,
  hook,
}: {
  tone?: 'info' | 'ok' | 'warn' | 'bad';
  children: React.ReactNode;
  hook?: string;
}) {
  const color =
    tone === 'ok'
      ? 'var(--ad-acc)'
      : tone === 'warn'
        ? 'var(--ad-amber)'
        : tone === 'bad'
          ? 'var(--ad-red)'
          : 'var(--ad-c-blue)';
  return (
    <div
      className="ad-banner"
      data-tone={tone}
      {...(hook ? { 'data-arm': hook } : {})}
      style={{
        marginTop: 6,
        padding: '8px 10px',
        borderRadius: 12,
        background: adTint(color, '7.843'),
        border: `1px solid ${adTint(color, '26.667')}`,
        borderLeft: `3px solid ${color}`,
        fontSize: 12,
        color: 'var(--ad-text)',
        lineHeight: 1.5,
      }}
    >
      {children}
    </div>
  );
}
function AdEmpty({
  icon,
  title,
  sub,
  children,
}: {
  icon: string;
  title: string;
  sub?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="ad-empty" style={{ textAlign: 'center', padding: '18px 12px' }}>
      <div className="ad-empty-ic" aria-hidden style={{ fontSize: 32 }}>
        {icon}
      </div>
      <div className="ad-empty-t" style={{ fontSize: 14, fontWeight: 800, color: 'var(--ad-text)', marginTop: 6 }}>
        {title}
      </div>
      {sub ? (
        <p className="ad-empty-s" style={{ ...SMALL, marginTop: 4 }}>
          {sub}
        </p>
      ) : null}
      {children ? <div style={{ marginTop: 10 }}>{children}</div> : null}
    </div>
  );
}
function AdCta({ children }: { children: React.ReactNode }) {
  // Плотная навигация без липкой пустоты: обычный поток, gap 6.
  return (
    <div className="ad-cta" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 2 }}>
      {children}
    </div>
  );
}

type Step = 'params' | 'athlete' | 'grip' | 'split' | 'plan' | 'quality' | 'export' | 'year';

const LEVELS = ['beginner', 'intermediate', 'advanced', 'enhanced'] as const;
/** Русские подписи уровня для текстовых сводок (в UI не должно быть сырых токенов). */
const ARM_LEVEL_LABEL: Record<string, string> = {
  beginner: 'Новичок',
  intermediate: 'Средний',
  advanced: 'Продвинутый',
  enhanced: 'На курсе',
};
const PHASE_SHORT_RU: Record<string, string> = {
  accumulation: 'нак',
  intensification: 'инт',
  deload: 'дел',
  peaking: 'пик',
};
const ACWR_ZONE_RU: Record<string, string> = {
  ok: 'норма',
  caution: 'осторожно',
  danger: 'опасно',
  dangerous: 'опасно',
};
const ANGLE_DIRECTION_RU: Record<string, string> = {
  to_little: 'к мизинцу',
  to_middle: 'к середине',
  to_thumb: 'к большому',
};
const SIDE_RU: Record<string, string> = {
  left: 'левая',
  right: 'правая',
  both: 'обе',
};
/** BenchLevel (arm-benchmarks) → шкала конструктора: competitive сжимается в advanced,
 *  elite — в enhanced. Один маппинг на мост диагностики и обе калибровки. */
const BENCH_LEVEL_TO_ARM: Record<string, string> = {
  beginner: 'beginner',
  intermediate: 'intermediate',
  advanced: 'advanced',
  competitive: 'advanced',
  elite: 'enhanced',
};
const GOALS = [
  { id: 'strength', label: 'Сила' },
  { id: 'hypertrophy', label: 'Масса предплечья' },
  { id: 'peaking', label: 'Пик к старту' },
  { id: 'endurance', label: 'Выносливость' },
  { id: 'maintenance', label: 'Поддержание' },
] as const;
const TECHNIQUES = [
  { id: 'balanced', label: 'Сбалансировано' },
  { id: 'hook', label: 'Хук' },
  { id: 'toproll', label: 'Топролл' },
  { id: 'press', label: 'Пресс' },
] as const;
const DISCIPLINES = [
  { id: 'armwrestling', label: 'Армрестлинг' },
  { id: 'armlifting', label: 'Армлифтинг' },
  { id: 'hybrid', label: 'Гибрид' },
] as const;
const GRIP_FOCI = [
  { id: 'support', label: 'Поддержка (RT/Axle)' },
  { id: 'pinch', label: 'Щипок (Saxon/Hub)' },
  { id: 'crush', label: 'Дробление (CoC)' },
  { id: 'hub', label: 'Хаб' },
] as const;

/* №3: лёгкий haptic на навигации (guard — тишина вне устройства) */
function buzzStep(): void {
  try {
    (navigator as any)?.vibrate?.(8);
  } catch {
    /* no-op */
  }
}

/* Шаги конструктора. Подписи — в формате ББ-авто: у первых семи номер и
   текст без эмодзи, у шагов выдачи эмодзи без номера (как «🏁 Contest prep»).
   Названия групп НЕ рисуются — только вертикальные разделители, как в ББ-авто. */
const STEP_DEFS: AdStepDef[] = [
  { id: 'params', label: '1 Параметры' },
  { id: 'athlete', label: '2 Атлет' },
  { id: 'grip', label: '3 Стол и хват' },
  { id: 'split', label: '4 Сплит и цикл' },
  { id: 'plan', label: '5 План' },
  { id: 'quality', label: '6 Веса и качество' },
  { id: 'export', label: '📤 Экспорт' },
  { id: 'year', label: '🗓 Год' },
];
const STEP_GROUPS: Step[][] = [
  ['params', 'athlete', 'grip', 'split'],
  ['plan', 'quality'],
  ['export', 'year'],
];

const SPLIT_TAG_RU: Record<string, string> = {
  TableHeavy: 'Стол',
  GripHeavy: 'Хват',
  TableTech: 'Техника',
  Support: 'Поддержка',
  SidePress: 'Бок',
  Hammer: 'Молот',
  TableSupination: 'Супинация',
  TablePronation: 'Пронация',
};

function shortSplitTag(tag?: string): string {
  if (!tag) return '—';
  return armL(SPLIT_TAG_RU[tag] || tag);
}

/* Кромка сессий по характеру дня */
const CHAR_EDGE: Record<string, string> = {
  тяж: 'var(--ad-red)',
  памп: 'var(--ad-amber)',
  техника: 'var(--ad-c-blue)',
  лёг: 'var(--ad-green)',
};
function rirTint(rir: any): React.CSSProperties {
  const n = Number(rir);
  const c = !(n >= 0) ? undefined : n <= 1 ? 'var(--ad-red)' : n <= 2 ? 'var(--ad-amber)' : 'var(--ad-green)';
  return c
    ? { borderColor: adTint(c, '53.333'), color: c, fontVariantNumeric: 'tabular-nums' as const }
    : { fontVariantNumeric: 'tabular-nums' as const };
}

/* ── №2 Варианты арм-планов (как bb-plans-store, легче): сохранить текущий
 * (с применёнными правками), загрузить, удалить. Кап 10, старый вытесняется. ── */
export type ArmPlanVariant = { id: string; name: string; dateIso: string; plan: any };
export function loadArmVariants(): ArmPlanVariant[] {
  try {
    // Порядок legacy-UI: новые сверху. Берём permissive legacy-записи (включая
    // варианты с повреждёнными weeks — их показываем и честно отказываем при
    // загрузке), затем добавляем v2-only записи из общего хранилища.
    const legacyRaw = localStorage.getItem('he_arm_plan_variants');
    let legacyList: ArmPlanVariant[] = [];
    if (legacyRaw) {
      try {
        const arr = JSON.parse(legacyRaw);
        if (Array.isArray(arr)) {
          // зеркало пишется в порядке старые→новые; UI ждёт новые сверху
          legacyList = arr
            .filter((v) => v && typeof v === 'object' && v.plan && typeof v.plan === 'object' && !Array.isArray(v.plan))
            .map((v: any) => ({
              id: String(v.id),
              name: String(v.name || armL('Вариант')),
              dateIso: String(v.dateIso || v.savedAtIso || ''),
              plan: v.plan,
            }))
            .reverse();
        }
      } catch {
        legacyList = [];
      }
    }
    const shared = readArmVariantStore(typeof localStorage !== 'undefined' ? localStorage : null)
      .filter((v) => !!v.plan)
      .map((v) => ({ id: v.id, name: v.name, dateIso: v.savedAtIso || v.dateIso || '', plan: v.plan }));
    const seen = new Set(legacyList.map((v) => v.id));
    const extra = shared.filter((v) => !seen.has(v.id)).reverse();
    return [...legacyList, ...extra].slice(0, 10);
  } catch {
    return [];
  }
}
export function saveArmVariants(list: ArmPlanVariant[]): boolean {
  try {
    const arr = Array.isArray(list) ? list.slice(0, 10) : [];
    // legacy-список хранит новые сверху; канон v2 — старые→новые (slice(-10)).
    const canonical = arr
      .slice()
      .reverse()
      .map((v) => ({
        id: v.id,
        name: v.name,
        sets: 0,
        week: 1,
        savedAtIso: v.dateIso,
        dateIso: v.dateIso,
        plan: v.plan,
      }));
    return writeArmVariantStore(canonical, typeof localStorage !== 'undefined' ? localStorage : null);
  } catch {
    // P2-12 было→стало: quota/приватный режим больше не «сохранено» — UI обязан
    // показать ошибку, а не врать успехом.
    return false;
  }
}

/**
 * Wave 14 / Wave 21 (P3 #19): нормализует импортированный/сохранённый вариант до
 * проверки `refreshArmPlanSnapshot`. Чинит `safetyWarnings`/строковые поля и
 * синхронизирует `sets === workSets.length`. Отсутствующий/битый `repsRange` не
 * выдумывается (остаётся отсутствующим — UI/экспорт показывают «—»). `sets` и
 * `workSets` ограничены защитным пределом 200 с предупреждением в `safetyWarnings`
 * (защита WebView от `{sets: 1e9}`, а не произвольные 50). Возвращает
 * `{ ok: false, error }`, если план структурно непригоден — такой план нельзя ни
 * загружать, ни сохранять как активный.
 */
export function normalizeImportedArmPlan(raw: unknown): { ok: true; plan: any } | { ok: false; error: string } {
  try {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: armL('план не является объектом') };
    }
    const src = raw as any;
    if (!Array.isArray(src.weeks) || src.weeks.length === 0) {
      return { ok: false, error: armL('в плане нет недель') };
    }
    // Импорт ограничен осмысленным размером плана: гигантский weeks[] из файла
    // (<=2 МБ) не должен вешать сборку/рендер. 52 недели — максимум конструктора.
    if (src.weeks.length > 52) {
      return { ok: false, error: armL('в плане слишком много недель (максимум 52)') };
    }
    // Wave 21 (P3 #19): защита WebView от `{sets: 1e9}` (Array.from(length: 1e9)).
    // 200 — заведомо выше любого реального плана (валидатор предупреждает уже >6),
    // но не рубит нормальный импорт на произвольных 50; при обрезке — предупреждение.
    const IMPORT_MAX_SETS = 200;
    const importWarnings: string[] = [];
    const warnImport = (msg: string) => {
      if (importWarnings.length < 10) importWarnings.push(msg);
    };
    const patternRaw = src.pattern;
    // Импорт v2/экспортированного плана может не иметь legacy-pattern:
    // подставляем безопасный pattern вместо отказа (v2 использует autoSplit).
    const pattern: any =
      patternRaw && typeof patternRaw === 'object' && !Array.isArray(patternRaw)
        ? { ...(patternRaw as any) }
        : { id: 'imported', name: armL('Импортированный план'), schedule: [] };
    if (typeof pattern.name !== 'string' || !pattern.name.trim()) {
      pattern.name = String(pattern.id || armL('План'));
    }
    const weeks: any[] = [];
    for (let wi = 0; wi < src.weeks.length; wi++) {
      const wRaw = src.weeks[wi];
      if (!wRaw || typeof wRaw !== 'object' || Array.isArray(wRaw)) {
        return { ok: false, error: armL(`неделя ${wi + 1} повреждена`) };
      }
      const wIn = wRaw as any;
      if (!Array.isArray(wIn.sessions)) {
        return { ok: false, error: armL(`неделя ${wi + 1}: сессии повреждены`) };
      }
      const weekNoRaw = Number(wIn.week);
      const weekNo = Number.isFinite(weekNoRaw) && weekNoRaw >= 1 ? Math.round(weekNoRaw) : wi + 1;
      const sessions: any[] = [];
      for (let si = 0; si < wIn.sessions.length; si++) {
        const sRaw = wIn.sessions[si];
        if (!sRaw || typeof sRaw !== 'object' || Array.isArray(sRaw)) {
          return { ok: false, error: armL(`неделя ${weekNo}: сессия ${si + 1} повреждена`) };
        }
        const sIn = sRaw as any;
        if (!Array.isArray(sIn.exercises)) {
          return { ok: false, error: armL(`неделя ${weekNo}: сессия ${si + 1} без упражнений`) };
        }
        const exercises: any[] = [];
        for (const exRaw of sIn.exercises) {
          if (!exRaw || typeof exRaw !== 'object' || Array.isArray(exRaw)) continue;
          const ex: any = { ...(exRaw as any) };
          let name = typeof ex.name === 'string' ? ex.name.trim() : '';
          if (!name) {
            const id = typeof ex.exerciseId === 'string' ? ex.exerciseId.trim() : '';
            if (!id) continue;
            const cat = (ARM_EXERCISES as any[]).find((e) => e && e.id === id);
            name = typeof cat?.name === 'string' && cat.name ? cat.name : id;
          }
          ex.name = name;
          if (typeof ex.muscle !== 'string') ex.muscle = ex.muscle == null ? '' : String(ex.muscle);
          if (ex.substitutionGroup != null && typeof ex.substitutionGroup !== 'string')
            ex.substitutionGroup = String(ex.substitutionGroup);
          if (ex.movementPattern != null && typeof ex.movementPattern !== 'string')
            ex.movementPattern = String(ex.movementPattern);
          const workSets = (Array.isArray(ex.workSets) ? ex.workSets : [])
            .filter((ws: any) => ws && typeof ws === 'object' && !Array.isArray(ws))
            .map((ws: any) => ({ ...ws }));
          // Wave 21 (P3 #19): не выдумываем диапазон повторов. Нет валидных границ —
          // поле остаётся отсутствующим (UI/экспорт показывают «—»); одна граница
          // нормализуется в [a, a], перевёрнутый диапазон выравнивается.
          const rr = Array.isArray(ex.repsRange) ? ex.repsRange : [];
          const aRaw = Number(rr[0]);
          const bRaw = Number(rr[1]);
          const aFinite = Number.isFinite(aRaw) && aRaw > 0;
          const bFinite = Number.isFinite(bRaw) && bRaw > 0;
          if (aFinite || bFinite) {
            const a = aFinite ? Math.max(1, Math.round(aRaw)) : Math.max(1, Math.round(bRaw));
            let b = bFinite ? Math.max(1, Math.round(bRaw)) : a;
            if (b < a) b = a;
            ex.repsRange = [a, b];
          } else {
            delete ex.repsRange;
          }
          // Wave 14 (review) / Wave 21 (P3 #19): `sets` из импорта ограничен 1..200 и
          // workSets не длиннее 200 — иначе `{sets: 1e9}` вешал WebView; при обрезке
          // честно пишем предупреждение в safetyWarnings (раньше 50 резало молча).
          const workSetsTruncated = workSets.length > IMPORT_MAX_SETS;
          const safeWorkSets = workSets.slice(0, IMPORT_MAX_SETS);
          const setsRaw = Number(ex.sets);
          const setsTooLarge = Number.isFinite(setsRaw) && setsRaw > IMPORT_MAX_SETS;
          if (setsTooLarge) {
            warnImport(
              armL(`Импорт: «${name.slice(0, 60)}» — sets ${Math.round(setsRaw)} ограничено до ${IMPORT_MAX_SETS}`),
            );
          } else if (workSetsTruncated) {
            warnImport(armL(`Импорт: «${name.slice(0, 60)}» — workSets урезаны до ${IMPORT_MAX_SETS}`));
          }
          const setsNum =
            Number.isFinite(setsRaw) && setsRaw >= 1 ? Math.min(IMPORT_MAX_SETS, Math.max(1, Math.round(setsRaw))) : 0;
          ex.sets = setsNum > 0 ? setsNum : safeWorkSets.length > 0 ? safeWorkSets.length : 3;
          ex.workSets = safeWorkSets;
          syncArmExerciseWorkSets(ex);
          exercises.push(ex);
        }
        const sess: any = { ...sIn, exercises };
        if (typeof sess.sessionTag !== 'string')
          sess.sessionTag = sess.sessionTag == null ? '' : String(sess.sessionTag);
        if (typeof sess.character !== 'string') sess.character = sess.character == null ? '' : String(sess.character);
        if (sess.note != null && typeof sess.note !== 'string') sess.note = String(sess.note);
        sessions.push(sess);
      }
      const week: any = { ...wIn, week: weekNo, sessions };
      if (week.phase != null && typeof week.phase !== 'string') week.phase = String(week.phase);
      if (week.block != null && typeof week.block !== 'string') week.block = String(week.block);
      if (week.note != null && typeof week.note !== 'string') week.note = String(week.note);
      weeks.push(week);
    }
    // Строковые списки: null/undefined/объекты и бросающий toString не должны
    // давать «null»/«undefined» в rationale или ронять нормализацию целиком.
    const safeLines = (value: unknown): string[] => {
      if (!Array.isArray(value)) return [];
      const out: string[] = [];
      for (const item of value) {
        try {
          if (typeof item !== 'string' && typeof item !== 'number' && typeof item !== 'boolean') continue;
          const line = String(item);
          if (line.trim().length > 0) out.push(line);
        } catch {
          /* пропускаем битый элемент */
        }
      }
      return out;
    };
    const rationale = safeLines(src.rationale);
    const safetyWarnings = [...safeLines(src.safetyWarnings), ...importWarnings];
    return {
      ok: true,
      plan: {
        ...src,
        pattern,
        weeks,
        rationale,
        safetyWarnings,
      },
    };
  } catch (e: any) {
    return { ok: false, error: e?.message || String(e) };
  }
}

/* ── Сравнение вариантов: недели/сеты/фазы/помышечный объём с дельтой.
 * Чистая функция; UI — выбор двух чекбоксами в секции вариантов. ── */
export type ArmVariantDiff = {
  weeksA: number;
  weeksB: number;
  setsA: number;
  setsB: number;
  phasesA: string;
  phasesB: string;
  rows: Array<{ muscle: string; a: number; b: number; d: number }>;
  weightRows: Array<{ name: string; a: number; b: number; d: number }>;
  rirRows: Array<{ name: string; a: number; b: number; d: number }>;
  exRows: Array<{ name: string; status: 'только A' | 'только B' | 'в обоих' }>;
};
function planMuscleSets(plan: any): Record<string, number> {
  const out: Record<string, number> = {};
  for (const wk of plan?.weeks || []) {
    for (const s of wk.sessions || []) {
      for (const e of s.exercises || []) {
        const m = String(e.muscle || '—');
        out[m] = (out[m] || 0) + (e.sets || 0);
      }
    }
  }
  return out;
}
function planTotalSets(plan: any): number {
  return Object.values(planMuscleSets(plan)).reduce((a: number, v) => (a as number) + (v as number), 0) as number;
}
/** Максимальный вес верхнего сета по названию упражнения (для diff весов). */
function planTopWeights(plan: any): Record<string, number> {
  const out: Record<string, number> = {};
  for (const wk of plan?.weeks || []) {
    for (const s of wk.sessions || []) {
      for (const e of s.exercises || []) {
        const name = String(e.name || '—');
        const ws = Array.isArray(e.workSets) ? e.workSets : [];
        const top = ws.reduce((m: number, x: any) => Math.max(m, Number(x?.weight) || 0), 0);
        out[name] = Math.max(out[name] ?? 0, top);
      }
    }
  }
  return out;
}
/** Средний RIR по названию упражнения. */
function planAvgRir(plan: any): Record<string, number> {
  const acc: Record<string, { sum: number; n: number }> = {};
  for (const wk of plan?.weeks || []) {
    for (const s of wk.sessions || []) {
      for (const e of s.exercises || []) {
        const name = String(e.name || '—');
        const rir = Number(e.rir);
        if (!Number.isFinite(rir)) continue;
        const cur = acc[name] ?? { sum: 0, n: 0 };
        acc[name] = { sum: cur.sum + rir, n: cur.n + 1 };
      }
    }
  }
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(acc)) out[k] = Math.round((v.sum / Math.max(1, v.n)) * 10) / 10;
  return out;
}
export function compareArmVariants(a: any, b: any): ArmVariantDiff | null {
  if (!a || !b || !Array.isArray(a.weeks) || !Array.isArray(b.weeks)) return null;
  const ma = planMuscleSets(a);
  const mb = planMuscleSets(b);
  const keys = Array.from(new Set([...Object.keys(ma), ...Object.keys(mb)])).sort();
  const rows = keys.map((muscle) => ({
    muscle,
    a: ma[muscle] || 0,
    b: mb[muscle] || 0,
    d: (mb[muscle] || 0) - (ma[muscle] || 0),
  }));
  const wa = planTopWeights(a);
  const wb = planTopWeights(b);
  const weightRows = Array.from(new Set([...Object.keys(wa), ...Object.keys(wb)]))
    .sort()
    .map((name) => ({ name, a: wa[name] ?? 0, b: wb[name] ?? 0, d: (wb[name] ?? 0) - (wa[name] ?? 0) }))
    .filter((r) => r.d !== 0);
  const ra = planAvgRir(a);
  const rb = planAvgRir(b);
  const rirRows = Array.from(new Set([...Object.keys(ra), ...Object.keys(rb)]))
    .sort()
    .map((name) => ({ name, a: ra[name] ?? 0, b: rb[name] ?? 0, d: (rb[name] ?? 0) - (ra[name] ?? 0) }))
    .filter((r) => r.d !== 0);
  const ea = new Set(Object.keys(wa));
  const eb = new Set(Object.keys(wb));
  const exRows = Array.from(new Set([...ea, ...eb]))
    .sort()
    .map((name) => ({
      name,
      status:
        ea.has(name) && eb.has(name)
          ? ('в обоих' as const)
          : ea.has(name)
            ? ('только A' as const)
            : ('только B' as const),
    }));
  const ph = (p: any) =>
    (p.weeks || [])
      .map((w: any) => {
        const k = String(w.phase || '');
        return PHASE_SHORT_RU[k] || k.slice(0, 3);
      })
      .join('→');
  return {
    weeksA: (a.weeks || []).length,
    weeksB: (b.weeks || []).length,
    setsA: planTotalSets(a),
    setsB: planTotalSets(b),
    phasesA: ph(a),
    phasesB: ph(b),
    rows,
    weightRows,
    rirRows,
    exRows,
  };
}

/* ── №1 Ручная коррекция плана (overlay поверх builtPlan, как exerciseEdits
 * в ББ-авто): сеты/повторы/вес + своп внутри substitutionGroup каталога.
 * Валидация/отчёт остаются базовыми (честная пометка «с правками»). ── */
export type ArmExerciseEdit = { sets?: number; reps?: number; weight?: number; swapId?: string };
export function armEditKey(week: number, si: number, ei: number): string {
  return `${week}:${si}:${ei}`;
}
export type ArmSwapCandidate = {
  id: string;
  name: string;
  equipment?: string;
  difficulty?: string;
  /** true — кандидат из fallback-пула (та же мышца/паттерн), а не из substitutionGroup. */
  fallback?: boolean;
};

/** substitutionGroup-группы каталога по ARM-мышце (тот же маппинг, что pickExerciseForMuscle). */
const ARM_SWAP_FALLBACK_GROUPS: Record<string, string[]> = {
  wrist_flexors: ['cup_iso'],
  wrist_extensors: ['wrist_ext'],
  pronators: ['pronation'],
  supinators: ['supination'],
  brachialis: ['hammer'],
  grip_support: ['grip_support'],
  grip_pinch: ['grip_pinch'],
  grip_crush: ['grip_crush'],
  risers: ['rising'],
  side_pressure: ['side_press'],
  back_pressure: ['back_drag'],
  thumb: ['grip_pinch', 'thumb_iso'],
  shoulder_stab: ['shoulder_int', 'shoulder_ext'],
  core_anchor: ['core_anti'],
  ulnar_deviators: ['ulnar_iso'],
  radial_deviators: ['radial_iso'],
  biceps_long: ['bicep_curl', 'hammer'],
  brachioradialis: ['hammer', 'reverse_curl'],
};

const ARM_SWAP_TIER_RANK: Record<string, number> = { S: 0, A: 1, B: 2, C: 3 };
/** Wave 10: замены сортируются по эвристике качества (Tier S→A→B→C, SFR↓, имя/id);
 *  равные ключи сохраняют исходный порядок каталога (стабильно). */
function sortSwapCandidatesByQuality(cands: ArmSwapCandidate[]): ArmSwapCandidate[] {
  return cands
    .map((c, i) => {
      const q = armExerciseQuality(c.id);
      return { c, i, tier: q ? (ARM_SWAP_TIER_RANK[q.tier] ?? 9) : 9, sfr: q ? q.sfr : 0 };
    })
    .sort((a, b) => {
      if (a.tier !== b.tier) return a.tier - b.tier;
      if (a.sfr !== b.sfr) return b.sfr - a.sfr;
      const an = String(a.c.name || '');
      const bn = String(b.c.name || '');
      if (an !== bn) return an < bn ? -1 : 1;
      if (a.c.id !== b.c.id) return a.c.id < b.c.id ? -1 : 1;
      return a.i - b.i;
    })
    .map((x) => x.c);
}

export function swapCandidatesFor(ex: any): ArmSwapCandidate[] {
  try {
    const all = ARM_EXERCISES as any[];
    const cur = (ex as any)?.exerciseId
      ? all.find((e) => e.id === (ex as any).exerciseId)
      : all.find((e) => e.name === ex.name);
    const grp = (cur as any)?.substitutionGroup || (ex as any)?.substitutionGroup;
    const curId = (cur as any)?.id;
    const isSelf = (e: any) => (curId && e.id === curId) || e.name === ex.name;
    const toCand = (e: any, fallback?: boolean): ArmSwapCandidate => ({
      id: e.id,
      name: e.name,
      ...(e.equipment ? { equipment: String(e.equipment) } : {}),
      ...(e.difficulty ? { difficulty: String(e.difficulty) } : {}),
      ...(fallback ? { fallback: true } : {}),
    });
    const pool = grp ? all.filter((e) => e.substitutionGroup === grp) : [];
    const primary = sortSwapCandidatesByQuality(pool.filter((e) => !isSelf(e)).map((e) => toCand(e)));
    if (primary.length >= 2) return primary;
    // Fallback: та же мышца/движение (детерминированно, порядок каталога).
    const pattern = String((cur as any)?.movementPattern || (ex as any)?.movementPattern || '').toLowerCase();
    const muscle = String((ex as any)?.muscle || '').toLowerCase();
    const allowedGroups = muscle ? ARM_SWAP_FALLBACK_GROUPS[muscle] || [muscle] : [];
    const curTarget = String((cur as any)?.targetMuscle || '').toLowerCase();
    const alt = all.filter((e) => {
      if (isSelf(e)) return false;
      const sg = String(e.substitutionGroup || '').toLowerCase();
      const mp = String(e.movementPattern || '').toLowerCase();
      if (pattern && mp && mp === pattern) return true;
      if (allowedGroups.length && allowedGroups.some((g) => sg === g || sg.includes(g))) return true;
      if (!pattern && !allowedGroups.length && curTarget && String(e.targetMuscle || '').toLowerCase() === curTarget)
        return true;
      return false;
    });
    const prefEquip = String((ex as any)?.equipment || (cur as any)?.equipment || '').toLowerCase();
    const sameEquip = prefEquip ? alt.filter((e) => String(e.equipment || '').toLowerCase() === prefEquip) : [];
    const fallbackPool = sameEquip.length ? sameEquip : alt;
    const seen = new Set(primary.map((c) => c.id));
    return [
      ...primary,
      ...sortSwapCandidatesByQuality(fallbackPool.filter((e) => !seen.has(e.id)).map((e) => toCand(e, true))),
    ];
  } catch {
    return [];
  }
}
/** «Что / зачем / почему» упражнения плана: по exerciseId, иначе по имени из каталога ARM. */
function armWhyForExercise(ex: any): ArmExerciseWhy | null {
  try {
    const id = ex?.exerciseId ? String(ex.exerciseId) : '';
    if (id) {
      const w = armExerciseWhy(id);
      if (w) return w;
    }
    const name = String(ex?.name || '');
    if (name) {
      const cat = (ARM_EXERCISES as any[]).find((e) => e?.name === name);
      if (cat?.id) return armExerciseWhy(String(cat.id));
    }
  } catch {
    /* нет данных — строка why не рисуется */
  }
  return null;
}
const CHAR_WEIGHT_PCT: Record<string, number> = { тяж: 0.82, техника: 0.6, памп: 0.68, лёг: 0.6 };
/** Легаси-алиасы workMax (движок читает их наравне с мышцами): ключ → русская подпись.
 *  Exercise-id в карту не входят — их показываем как есть, не выдавая за мышцу. */
const WORKMAX_ALIAS_RU: Record<string, string> = {
  wrist: 'Кисть (wrist)',
  grip: 'Хват (grip)',
  pron: 'Пронация (pron)',
  sup: 'Супинация (sup)',
};
export function applyArmEdits(
  plan: any,
  edits: Record<string, ArmExerciseEdit>,
  weightBase?: Record<string, number>,
): any {
  if (!plan || !edits || Object.keys(edits).length === 0) return plan;
  const round2 = (n: number) => Math.round(n * 2) / 2;
  return {
    ...plan,
    weeks: (plan.weeks || []).map((wk: any) => ({
      ...wk,
      sessions: (wk.sessions || []).map((sess: any, si: number) => ({
        ...sess,
        exercises: (sess.exercises || []).map((ex: any, ei: number) => {
          const ed = edits[armEditKey(wk.week, si, ei)];
          if (!ed) return ex;
          let out: any = { ...ex };
          if (ed.swapId) {
            const cat = (ARM_EXERCISES as any[]).find((e) => e.id === ed.swapId);
            if (cat) {
              const catMode =
                cat.equipment === 'bodyweight' ? 'bodyweight' : cat.equipment === 'band' ? 'band' : 'tool';
              const isIso = /iso|hold/i.test(String(cat.id)) || Number((out as any).holdSeconds) > 0;
              // bodyweight/band важнее изометрии (как loadModeForExercise в билдере);
              // внешняя изометрия (блок/снаряд) — 'isometric' и сохраняет кг (паритет с builder/MEV-floor).
              const loadMode = catMode === 'tool' && isIso ? 'isometric' : catMode;
              out = {
                ...out,
                name: cat.name,
                exerciseId: cat.id,
                equipment: cat.equipment,
                movementPattern: cat.movementPattern,
                substitutionGroup: cat.substitutionGroup,
                loadMode,
                comment: `🔄 Замена: ${cat.name}. ${cat.technique || ''}`.trim(),
              };
              if (isIso) {
                out.isStatic = true;
                out.repsRange = [1, 1];
                out.holdSeconds = Number(out.holdSeconds) > 0 ? out.holdSeconds : 10;
              }
              const base = weightBase?.[out.muscle];
              // Кг только для внешнего отягощения: резина/свой вес — 0 (инвариант
              // builder; иначе замена давала «band 54 кг», review 2026-12), внешняя
              // изометрия на снаряде — как tool (hasExternalLoad с isometric).
              const w =
                (loadMode !== 'tool' && loadMode !== 'isometric') || !base || base <= 0
                  ? 0
                  : round2(base * (CHAR_WEIGHT_PCT[out.character] ?? 0.68));
              out.workSets = (out.workSets || []).map((ws: any) => ({
                ...ws,
                weight: w,
                ...(isIso ? { reps: 1, technique: 'isometric', holdSeconds: out.holdSeconds } : {}),
              }));
            }
          }
          if (ed.sets != null && ed.sets >= 0) out.sets = Math.round(ed.sets);
          if (ed.sets != null || ed.reps != null || ed.weight != null) {
            if (!out.workSets || out.workSets.length === 0) {
              const r = ed.reps ?? out.repsRange?.[0] ?? 8;
              const w = ed.weight ?? 0;
              out.workSets = Array.from({ length: Math.max(1, out.sets || 1) }, () => ({ weight: w, reps: r }));
            }
          }
          if (ed.reps != null && ed.reps > 0) {
            out.repsRange = [Math.round(ed.reps), Math.round(ed.reps)];
            out.workSets = (out.workSets || []).map((ws: any) => ({ ...ws, reps: Math.round(ed.reps as number) }));
          }
          if (ed.weight != null && ed.weight >= 0) {
            out.workSets = (out.workSets || []).map((ws: any) => ({ ...ws, weight: ed.weight }));
          }
          if (ed.swapId || ed.sets != null || ed.reps != null || ed.weight != null) {
            out.provenance = 'manual';
            out.provenanceSource = 'ui-edit';
            syncArmExerciseWorkSets(out);
          }
          return out;
        }),
      })),
    })),
  };
}

/* P0-3: блоки специализации из UI → канонический ArmSpecializationBlock (доноры → tradeoff). */
export type UiSpecBlock = {
  weekStart: number;
  weekEnd: number;
  targets: string[];
  donors: string[];
  mode: 'none' | 'reduce_direct_to_floor' | 'remove_direct_when_indirect_covers_floor';
};
export function specBlocksToSchedule(blocks: UiSpecBlock[]): ArmSpecializationBlock[] {
  return (blocks || []).map((b, i) => ({
    id: `ui-spec-${i + 1}`,
    weekStart: Math.round(Number(b.weekStart) || 1),
    weekEnd: Math.round(Number(b.weekEnd) || 1),
    targets: (b.targets || []).slice(0, 2),
    ...(b.donors?.length && b.mode !== 'none'
      ? { tradeoff: { mode: b.mode, donorMuscles: b.donors.slice(0, 2) } }
      : {}),
  }));
}

type GateKey = 'humerus' | 'ucl' | 'shoulder' | 'tendon' | 'table' | 'volume' | 'cycle' | 'antagonist' | 'other';

const GATE_META: Record<GateKey, { title: string }> = {
  humerus: { title: '🦴 Humerus / side' },
  ucl: { title: '🧵 UCL / баланс' },
  shoulder: { title: '🛡 Плечо' },
  tendon: { title: '🦾 Tendon' },
  table: { title: '🖐️ Стол' },
  volume: { title: '📊 Объём MRV/MEV' },
  cycle: { title: '📚 Цикл↔сплит' },
  antagonist: { title: '🔗 Антагонисты' },
  other: { title: '📌 Прочее' },
};

const GUARD_KEYS: GateKey[] = ['humerus', 'ucl', 'shoulder', 'tendon'];
const EXTRA_KEYS: GateKey[] = ['table', 'volume', 'cycle', 'antagonist', 'other'];

function gateOf(msg: string): GateKey {
  const s = String(msg).toLowerCase();
  if (s.includes('humerus') || s.includes('side_pressure')) return 'humerus';
  if (s.includes('ucl') || s.includes('pron') || /\bsup\b/.test(s) || s.includes('супинац') || s.includes('пронац'))
    return 'ucl';
  if (s.includes('shoulder') || s.includes('плеч')) return 'shoulder';
  if (s.includes('tendon')) return 'tendon';
  if (s.includes('table time') || s.includes('стол')) return 'table';
  if (s.includes('mrv') || s.includes('mev') || s.includes('сетов')) return 'volume';
  if (s.includes('цикл')) return 'cycle';
  if (s.includes('антагонист')) return 'antagonist';
  return 'other';
}

function groupWarnings(warnings: string[]): Record<GateKey, string[]> {
  const out: Record<GateKey, string[]> = {
    humerus: [],
    ucl: [],
    shoulder: [],
    tendon: [],
    table: [],
    volume: [],
    cycle: [],
    antagonist: [],
    other: [],
  };
  for (const w of warnings || []) out[gateOf(w)].push(w);
  return out;
}

/* Перф: тяжёлые списки мемоизированы — ререндер только при смене данных/выбора,
 * а не на каждый ввод в соседних полях. DOM/строки/aria 1-в-1. */
const SplitList = React.memo(function SplitList({
  ranked,
  patternId,
  onPick,
}: {
  ranked: any[];
  patternId: string;
  onPick: (id: string) => void;
}) {
  useArmLang();
  return (
    <div className="ad-list" data-arm="split-list">
      {ranked.slice(0, 6).map((r, i) => (
        <button
          key={r.pattern.id}
          type="button"
          className="ad-sec ad-split"
          data-active={patternId === r.pattern.id || (!patternId && i === 0)}
          onClick={() => onPick(r.pattern.id)}
          aria-pressed={patternId === r.pattern.id}
        >
          <div className="ad-split-top">
            <span className="ad-split-radio" aria-hidden />
            <span className="ad-split-name">
              {i === 0 ? '★ ' : ''}
              {armL(r.pattern.name)}{' '}
              <span>
                — {r.pattern.sessionsPerRotation}x/{r.pattern.rotationDays}
                {armL('дн')}
              </span>
            </span>
            <span className="ad-split-score">{r.score}</span>
          </div>
          <div className="ad-split-desc">{armL(r.pattern.description)}</div>
          <div className="ad-strip" data-arm="split-rot" aria-hidden>
            {(r.pattern.schedule || []).map((d: any, di: number) =>
              d && d.kind === 'тренировка' ? (
                <span
                  key={di}
                  className="ad-rot"
                  data-ch={d.character || ''}
                  title={`${d.sessionTag || ''} ${d.character || ''}`}
                >
                  {shortSplitTag(d.sessionTag)}
                </span>
              ) : (
                <span key={di} className="ad-rest" title={armL('отдых')}>
                  ·
                </span>
              ),
            )}
          </div>
          {r.rationale.length > 0 && <div className="ad-tip">{armLDeep(r.rationale).join(' · ')}</div>}
          {r.warnings.length > 0 && <div className="ad-tip">⚠ {armLDeep(r.warnings).join(' · ')}</div>}
        </button>
      ))}
    </div>
  );
});
const CyclePickerList = React.memo(function CyclePickerList({
  items,
  cycId,
  onPick,
  levelRu,
  phaseRu,
}: {
  items: any[];
  cycId: string;
  onPick: (id: string) => void;
  levelRu: Record<string, string>;
  phaseRu: Record<string, string>;
}) {
  useArmLang();
  if (!items.length) return null;
  return (
    <div className="ad-list" data-arm="cycle-picker">
      {items.map(({ cycle: c, score, reasons }, ci) => (
        <button
          key={c.id}
          type="button"
          className="ad-sec ad-split"
          data-active={cycId === c.id}
          onClick={() => onPick(c.id)}
          aria-pressed={cycId === c.id}
          aria-label={armL(`Цикл ${armL(c.name)}`)}
        >
          <div className="ad-split-top">
            <span className="ad-split-radio" aria-hidden />
            <span className="ad-split-name">
              {ci < 3 ? `★${ci + 1} ` : ''}
              {armL(c.name)}{' '}
              <span>
                — {c.weeks}
                {armL(' нед · ')}
                {c.daysPerWeek}
                {armL('×/нед')}
              </span>
            </span>
            <span className="ad-split-score">{score}</span>
          </div>
          <div className="ad-row" data-arm="cycle-chips">
            <span className="ad-tag">{c.rpe}</span>
            {c.tablePerWeek > 0 ? (
              <span className="ad-tag" data-ch="table">
                {armL('🖐️ стол ')}
                {c.tablePerWeek}
                {armL('×/нед')}
              </span>
            ) : (
              <span className="ad-tag">{armL('хват')}</span>
            )}
            <span className="ad-tag">{c.level.map((l: any) => armL(levelRu[l] || l)).join('/')}</span>
          </div>
          <div className="ad-strip" data-arm="cycle-phases" aria-hidden>
            {Array.from({ length: c.weeks }, (_, i) => {
              const ph = (c.phases as Record<number, string>)[i + 1] || 'accumulation';
              return (
                <span
                  key={i}
                  className="ad-ph"
                  data-phase={ph}
                  title={armL(`Нед ${i + 1}: ${armL(phaseRu[ph] || ph)}`)}
                >
                  {i + 1}
                </span>
              );
            })}
          </div>
          <div className="ad-muted">{armLDeep(reasons).slice(0, 2).join(' · ')}</div>
        </button>
      ))}
    </div>
  );
});

// ROUND-10: единая запись плана арма — хабы (арм-аудит, армлифтинг-аудит) читают `he_arm_plan_saved`
// и слушают `he-arm-plan-saved`; конструктор раньше писал только `he_arm_last_plan` → план молча не доходил.
export function persistArmPlan(plan: unknown): boolean {
  let saved = false;
  try {
    const needsSnapshot =
      plan &&
      typeof plan === 'object' &&
      !(plan as any).planSnapshotId &&
      Array.isArray((plan as any).weeks) &&
      (plan as any).weeks.some((week: any) => Array.isArray(week?.sessions));
    const normalized = needsSnapshot ? { ...(plan as any), planSnapshotId: armPlanSnapshotId(plan) } : plan;
    const raw = JSON.stringify(normalized);
    localStorage.setItem('he_arm_last_plan', raw);
    localStorage.setItem('he_arm_plan_saved', raw);
    saved = true;
  } catch {
    // 28.11.2026 (review): quota/private-mode не должны выглядеть успехом —
    // событие шлём только после реальной записи, вызывающий покажет ошибку.
    saved = false;
  }
  if (saved) {
    try {
      window.dispatchEvent(new Event('he-arm-plan-saved'));
    } catch {
      /* noop */
    }
  }
  return saved;
}

/**
 * Кросс-мезо: перенимать веса из прошлого плана можно только если он той же
 * дисциплины и не старше ~4 месяцев (практика: мезоцикл 8–12 нед + перерыв;
 * иначе армлифтинг-план подменял веса армрестлингу и «факт vs план» врал).
 * Legacy-записи без метаданных считаются совместимыми.
 */
export function armContinuityPlan(opts: {
  raw: string | null;
  discipline?: string | null;
  builtAt?: string | null;
  maxAgeDays?: number;
  today?: Date;
}): { plan: any | null; reason: 'ok' | 'empty' | 'parse' | 'discipline' | 'age' } {
  if (!opts.raw) return { plan: null, reason: 'empty' };
  let parsed: any;
  try {
    parsed = JSON.parse(opts.raw);
  } catch {
    return { plan: null, reason: 'parse' };
  }
  const plan = parsed?.plan || parsed;
  if (!Array.isArray(plan?.weeks) || !plan.weeks.length) return { plan: null, reason: 'empty' };
  const prevDisc = plan?.discipline || plan?.inputSnapshot?.discipline;
  if (opts.discipline && prevDisc && prevDisc !== opts.discipline) return { plan: null, reason: 'discipline' };
  if (opts.builtAt) {
    const t = Date.parse(opts.builtAt);
    const maxDays = opts.maxAgeDays ?? 120;
    const today = opts.today || new Date();
    if (Number.isFinite(t) && today.getTime() - t > maxDays * 86400000) return { plan: null, reason: 'age' };
  }
  return { plan, reason: 'ok' };
}

/**
 * Строка итога года `data-arm="annual-workmax"`: перенос максимумов из
 * предыдущего блока (до 3 мышц) либо профиль/«не задан». Чистая функция —
 * формат проверяется тестом без сборки 52 недель.
 */
export function armYearWorkMaxLine(
  workMax: Record<string, number> | null | undefined,
  source: 'profile' | 'prev' | 'mixed' | 'none',
): string {
  const entries = Object.entries(workMax || {})
    .filter(([k, v]) => Number(v) > 0 && isArmWorkMaxKey(k))
    .slice(0, 3)
    .map(([m, v]) => armL(`${armL(ARM_MUSCLE_RU[m] || m)} ${v} кг`))
    .join(', ');
  if (source === 'prev') return entries ? armL(`WorkMax из предыдущего блока: ${entries}`) : armL('WorkMax: не задан');
  if (source === 'mixed')
    return entries
      ? armL(`WorkMax: явный/из профиля + перенос из прошлого блока · ${entries}`)
      : armL('WorkMax: явный/из профиля + перенос из прошлого блока');
  if (source === 'profile')
    return entries ? armL(`WorkMax: явный/из профиля · ${entries}`) : armL('WorkMax: явный/из профиля');
  return armL('WorkMax: не задан');
}

/** Волна 20: список мышц ACWR-danger из моста/снапшота — строки, trim+lowercase, без пустых и дублей. */
function normalizeArmAcwrDanger(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const m = String(item ?? '')
      .trim()
      .toLowerCase();
    if (!m || seen.has(m)) continue;
    seen.add(m);
    out.push(m);
  }
  return out;
}

/** Волна 20: дневник sRPE для входа ARM-плана (одиночная сборка и год).
 *  Сохраняет VBT (velocityLossPct) и боль из записей хранилища; ручной ввод
 *  sRPE/боли локтя остаётся перекрытием последнего дня. */
function buildArmDiaryInput(manualSrpeRaw: string, manualElbowRaw: string): any[] | undefined {
  try {
    const arr = loadSRPESessions()
      .slice(-28)
      .map((s: any) => {
        const rawLoss = s?.velocityLossPct;
        const lossNum = rawLoss == null || rawLoss === '' ? NaN : Number(rawLoss);
        const entry: any = {
          dateIso: s?.date,
          srpe: s?.sRPE ?? s?.srpe,
          durationMin: s?.durationMin,
          velocityLossPct: Number.isFinite(lossNum) ? lossNum : null,
        };
        const rawElbow = s?.elbowPain;
        const elbowNum = rawElbow == null || rawElbow === '' ? NaN : Number(rawElbow);
        if (Number.isFinite(elbowNum)) entry.elbowPain = elbowNum;
        const rawWrist = s?.wristPain;
        const wristNum = rawWrist == null || rawWrist === '' ? NaN : Number(rawWrist);
        if (Number.isFinite(wristNum)) entry.wristPain = wristNum;
        return entry;
      });
    const srpe = parseFloat(manualSrpeRaw);
    const elbow = parseFloat(manualElbowRaw);
    const manual =
      srpe > 0 || elbow > 0
        ? [
            {
              dateIso: localIsoDate(),
              srpe: srpe || undefined,
              elbowPain: elbow || undefined,
            },
          ]
        : [];
    const all = [...arr, ...manual];
    return all.length ? (all as any) : undefined;
  } catch {
    return undefined;
  }
}

/** Волна 20: фактический журнал Table-IQ для входа ARM-плана (ограничен 60 схватками). */
function readStoredArmBouts(): any[] | undefined {
  try {
    const raw = armHealthGet('he_arm_table_iq');
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr) && arr.length) return arr.slice(0, 60);
    }
  } catch {
    /* noop */
  }
  return undefined;
}

/** Волна 20: прошлый план для кросс-мезо (тот же гейт дисциплины/возраста, что в сборке). */
function loadArmContinuityPlan(discipline: string): any | undefined {
  try {
    return (
      armContinuityPlan({
        raw: localStorage.getItem('he_arm_last_plan'),
        discipline,
        builtAt: localStorage.getItem('he_arm_plan_built_at'),
      }).plan || undefined
    );
  } catch {
    return undefined;
  }
}

/**
 * Аудит 2026-11: план/инъекция хаба переживают перезагрузку. `he_arm_last_plan`
 * пишут и конструктор (сам план), и хаб диагностики (план или `{...meta, plan}`);
 * лениво поднимаем его и пересчитываем snapshot (validation/report/metrics),
 * чтобы восстановленный план не был «старым» после инъекции коррекций.
 */
function loadPersistedArmPlan(): any {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('he_arm_last_plan') : null;
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const plan = parsed && Array.isArray(parsed.plan?.weeks) ? parsed.plan : parsed;
    if (!plan || typeof plan !== 'object' || !Array.isArray(plan.weeks) || plan.weeks.length === 0) return null;
    // Без pattern шаг «План»/«Экспорт» упал бы на pattern.name — битый формат не поднимаем.
    if (!plan.pattern || typeof plan.pattern !== 'object') return null;
    return refreshArmPlanSnapshot(plan, plan.level);
  } catch {
    return null;
  }
}

export function ArmAutoConstructor() {
  const lang = useArmLang();
  const [step, setStep] = useState<Step>('params');
  usePlannerStepScroll('arm', [step]);
  const [discipline, setDiscipline] = useState<string>('armwrestling');
  const [technique, setTechnique] = useState<string>('balanced');
  const [gripFocus, setGripFocus] = useState<string>('support');
  const [level, setLevel] = useState<string>('intermediate');
  const [goal, setGoal] = useState<string>('strength');
  const [weeks, setWeeks] = useState<number>(8);
  // P0-1 было→стало: числовой ввод не клампится на каждом keystroke — иначе «12»
  // превращалось в 22 (первый символ 1 → 2). Пока печатают, держим строку,
  // валидное число применяем сразу, кламп — на blur/сборке.
  const [weeksInput, setWeeksInput] = useState<string>('8');
  const [daysPerWeek, setDaysPerWeek] = useState<number>(4);
  const [weakPoints, setWeakPoints] = useState<string[]>([]);
  const [mevFloorZeroMuscles, setMevFloorZeroMuscles] = useState<string[]>([]);
  const [diagWeakPoints, setDiagWeakPoints] = useState<ArmWeakPoint[]>([]);
  // Волна 20: per-muscle ACWR danger из хаба — вход билдера (объём ×0.8 первые 2 нед).
  const [diagAcwrDangerMuscles, setDiagAcwrDangerMuscles] = useState<string[]>([]);
  /** PRO-5 real: grip-коррекции из армлифтинг-хаба (только дисциплина armlifting; стол не трогаем). */
  const [armliftCorrections, setArmliftCorrections] = useState<{
    items: ArmliftInjectionItem[];
    spec: Array<{ week: number; targetSets: Record<string, number>; dayMap: Record<string, string> }>;
    weakArmNote?: string;
    orderNote?: string;
    completeness?: { pct: number; missing: string[] };
    movement?: { lines: string[] };
  }>(() => {
    try {
      const raw = armHealthGet('he_armlifting_corrections');
      const j = raw ? JSON.parse(raw) : null;
      const cleanItems = (arr: any): ArmliftInjectionItem[] =>
        Array.isArray(arr) ? arr.filter((t: any) => t && typeof t.exId === 'string').slice(0, 3) : [];
      if (Array.isArray(j)) return { items: cleanItems(j), spec: [] }; // миграция старого формата
      if (j && typeof j === 'object') {
        return {
          items: cleanItems((j as any).items),
          spec: Array.isArray((j as any).spec) ? (j as any).spec.slice(0, 6) : [],
          ...((j as any).weakArmNote && typeof (j as any).weakArmNote === 'string'
            ? { weakArmNote: String((j as any).weakArmNote) }
            : {}),
          ...((j as any).orderNote && typeof (j as any).orderNote === 'string'
            ? { orderNote: String((j as any).orderNote) }
            : {}),
          ...((j as any).completeness && typeof (j as any).completeness === 'object'
            ? { completeness: (j as any).completeness as { pct: number; missing: string[] } }
            : {}),
          ...(() => {
            const mv = (j as any).movement;
            const lines =
              mv && typeof mv === 'object' && Array.isArray((mv as any).lines)
                ? (mv as any).lines
                    .filter((x: unknown) => typeof x === 'string' && (x as string).trim() !== '')
                    .slice(0, 8)
                : [];
            return lines.length ? { movement: { lines } } : {};
          })(),
        };
      }
      return { items: [], spec: [] };
    } catch {
      return { items: [], spec: [] };
    }
  });
  const [focusGroup, setFocusGroup] = useState<string>('');
  const [specialization, setSpecialization] = useState<boolean>(false);
  const [patternId, setPatternId] = useState<string>('');
  // Wave 10: профиль оборудования (зал/дом/поездка) и заметки адаптации недели.
  // Wave 11: выбор профиля переживает перезагрузку (ленивое чтение ключа). Ключ —
  // UI-предпочтение, не замеры здоровья: без согласия и вне ARM_CONSTRUCTOR_HEALTH_KEYS.
  // Битое значение (`__proto__`, мусор) → armGymProfile() вернёт null → full_gym.
  const [gymProfileId, setGymProfileId] = useState<ArmGymProfileId>(() => {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(ARM_GYM_PROFILE_KEY) : null;
      return raw && armGymProfile(raw) ? (raw as ArmGymProfileId) : 'full_gym';
    } catch {
      return 'full_gym';
    }
  });
  const [gymAdaptNotes, setGymAdaptNotes] = useState<string[]>([]);
  // Аудит 2026-11: план/инъекция хаба переживают перезагрузку — ленивая
  // инициализация из he_arm_last_plan (без пересборки; шаг остаётся 'params',
  // weekSel=1 по умолчанию, snapshot уже пересчитан загрузчиком).
  const [builtPlan, setBuiltPlan] = useState<any>(() => loadPersistedArmPlan());
  const [weekSel, setWeekSel] = useState<number>(1);
  const [msg, setMsg] = useState<string>('');
  const linked: any = useDataLink();
  const profileSnapshot = useMemo(() => armProfileSnapshot(linked?.profile), [linked?.profile]);
  // BB parity: лабораторная коррекция MRV (+ сывороточные пороги из профиля) и питание.
  const serumLabSignals = useMemo<SerumLabTrainingSignals>(() => {
    const labs = (linked?.profile?.settings as any)?.labs || {};
    const numOrNull = (v: unknown) => {
      const n = Number(v);
      return Number.isFinite(n) && n > 0 ? n : null;
    };
    return {
      hematocritPct: numOrNull(labs.hematocrit ?? labs.hct),
      ferritinNgMl: numOrNull(labs.ferritin),
      glucoseMmol: numOrNull(labs.glucose),
      homaIr: numOrNull(labs.homaIr ?? labs.homa_ir),
      sodiumMmol: numOrNull(labs.sodium ?? labs.na),
      potassiumMmol: numOrNull(labs.potassium ?? labs.k),
      estradiolPgMl: numOrNull(labs.estradiol ?? labs.e2),
    };
  }, [linked?.profile]);
  const labAdjust = useMemo(
    () => labTrainingAdjust(linked?.labAnalysis ?? null, serumLabSignals),
    [linked?.labAnalysis, serumLabSignals],
  );
  const linkedNutrition = (linked?.profile?.settings as any)?.nutrition;
  const linkedProteinPerKg = Number(linkedNutrition?.proteinPerKg);
  const linkedCalorieSurplus = Number(linkedNutrition?.calorieSurplus);
  const profileNutritionInputs = {
    proteinPerKg: Number.isFinite(linkedProteinPerKg) && linkedProteinPerKg > 0 ? linkedProteinPerKg : undefined,
    calorieSurplus: Number.isFinite(linkedCalorieSurplus) ? linkedCalorieSurplus : undefined,
  };
  const [pedDoses, setPedDoses] = useState<Record<string, number>>({});
  const [courseIntensity, setCourseIntensity] = useState<'mild' | 'moderate' | 'heavy'>('moderate');
  const [showPed, setShowPed] = useState(false);
  // Wave 8: ARM-методика на курсе (off-label; практика/эвристика). Чистый движок,
  // ошибки не роняют шаг — карточка просто не рисуется.
  const pedMethodology = useMemo(() => {
    try {
      if (!showPed) return null;
      return recommendArmPedMethodology({
        peds: Object.keys(pedDoses),
        doses: pedDoses,
        courseIntensity,
        discipline,
        level,
        weeks,
      });
    } catch {
      return null;
    }
  }, [showPed, pedDoses, courseIntensity, discipline, level, weeks]);
  const [workMaxEdit, setWorkMaxEdit] = useState<Record<string, string>>({});
  // Аудит 2026-11: калибровка workMax из одного теста + тестовая неделя.
  const [calEx, setCalEx] = useState<ArmCalibrationExercise>('wrist_curl');
  const [calW, setCalW] = useState('');
  const [calReps, setCalReps] = useState('6');
  const [calRir, setCalRir] = useState('2');
  const [calHold, setCalHold] = useState('15');
  const [calCoc, setCalCoc] = useState('2');
  const [calPending, setCalPending] = useState(false);
  const [testEvery, setTestEvery] = useState('8');
  const [covPrio, setCovPrio] = useState(false);
  const [bicepsEmph, setBicepsEmph] = useState(false);
  // PRO A–J: старт/руки/бенчи/дневник/спарринг (всё опционально)
  const [proBw, setProBw] = useState<string>('');
  const [proAge, setProAge] = useState<string>('');
  const [proArm, setProArm] = useState<string>('both');
  const [proDate, setProDate] = useState<string>('');
  const [proTargetW, setProTargetW] = useState<string>('');
  const [proLeft, setProLeft] = useState<string>('');
  const [proRight, setProRight] = useState<string>('');
  const [proBenchRt, setProBenchRt] = useState<string>('');
  const [proBenchAxle, setProBenchAxle] = useState<string>('');
  const [proBenchPinch, setProBenchPinch] = useState<string>('');
  const [proBenchHub, setProBenchHub] = useState<string>('');
  const [proBenchWristLb, setProBenchWristLb] = useState<string>('');
  const [proBenchPron, setProBenchPron] = useState<string>('');
  const [proBenchSide, setProBenchSide] = useState<string>('');
  const [proBenchCupHold, setProBenchCupHold] = useState<string>('');
  const [proBenchCoc, setProBenchCoc] = useState<string>('');
  const [proSrpe, setProSrpe] = useState<string>('');
  const [proElbow, setProElbow] = useState<string>('');
  const [proSpar, setProSpar] = useState<string>('off');
  const [proSparDelta, setProSparDelta] = useState<string>('0');
  const [proSupermatch, setProSupermatch] = useState<boolean>(false);
  const [proStrap, setProStrap] = useState<boolean>(false);
  // Wave-1 Э1.5 (остаток): WAF-2025 Para. Раньше `paraClass` читался билдером
  // (arm-pro-integration), но его НИКТО не задавал — система Para показывала допуск
  // и при этом не влияла на план. Теперь выбор реально доезжает до buildArmPlan.
  const [proPara, setProPara] = useState<WafParaClass>('none');
  const [proPlatImpl, setProPlatImpl] = useState<string>('rolling_thunder');
  const [proPain, setProPain] = useState('');
  // Волна 20: 24/48ч болевой монитор из хаба (сырые вводы; вердикт считает билдер).
  const [proPainMonitor, setProPainMonitor] = useState<ArmPainMonitorInput | null>(null);
  const [proClearDays, setProClearDays] = useState('');
  const [readinessAutoApply, setReadinessAutoApply] = useState<boolean>(true);
  const [wearableTick, setWearableTick] = useState(0);
  // Wave 12/13: синхронизация носимого (health-telemetry-bridge) + возврат вкладки
  // (visibilitychange → visible, focus) + таймер полуночи → перечитать готовность pro7.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const bumpWearable = () => setWearableTick((n) => n + 1);
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') bumpWearable();
    };
    let midnightId: ReturnType<typeof setTimeout> | undefined;
    // Кап 25 ч + 1 с покрывает 25-часовые сутки перехода на зимнее время (DST),
    // а перевзвод после срабатывания не даёт таймеру «умереть» после первых суток.
    const scheduleMidnight = () => {
      try {
        const now = new Date();
        const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
        const delay = Math.min(Math.max(1000, next.getTime() - now.getTime()), 90000000 + 1000);
        midnightId = setTimeout(() => {
          bumpWearable();
          scheduleMidnight();
        }, delay);
      } catch {
        midnightId = undefined;
      }
    };
    try {
      window.addEventListener(WEARABLE_UPDATED_EVENT, bumpWearable as EventListener);
      window.addEventListener('focus', bumpWearable as EventListener);
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
      scheduleMidnight();
    } catch {
      /* noop */
    }
    return () => {
      try {
        window.removeEventListener(WEARABLE_UPDATED_EVENT, bumpWearable as EventListener);
        window.removeEventListener('focus', bumpWearable as EventListener);
        if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
        if (midnightId !== undefined) clearTimeout(midnightId);
      } catch {
        /* noop */
      }
    };
  }, []);
  const pro7Acwr = useMemo(() => {
    try {
      const sessions = loadSRPESessions();
      if (!Array.isArray(sessions) || sessions.length === 0) return null;
      // Волна 20 (review): валидные загрузки считаем тем же фильтром, что acwrMultFor
      // (rpe>0, минуты>0, ISO-дата) — мусорные записи не пропускают гейт ≥8 сессий.
      const validSessions = sessions
        .map((s: any) => {
          const rpe = Number(s?.sRPE ?? s?.srpe);
          const mins = Number(s?.durationMin ?? s?.minutes ?? 60);
          const date = String(s?.date ?? '');
          if (
            !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
            !Number.isFinite(rpe) ||
            rpe <= 0 ||
            !Number.isFinite(mins) ||
            mins <= 0
          )
            return null;
          return { date, sRPE: rpe, durationMin: mins };
        })
        .filter(Boolean) as Array<{ date: string; sRPE: number; durationMin: number }>;
      if (!validSessions.length) return null;
      const r = acuteChronicRatio(toDailyLoads(validSessions));
      if (!Number.isFinite(r?.ratio) || r.ratio <= 0) return null;
      return {
        value: r.ratio,
        zone: r.zone,
        lowBase: r.lowBase === true,
        sessions: validSessions.length,
        method: `ACWR ${r.method === 'ewma_uncoupled' ? 'EWMA' : 'coupled'} · острая ${r.acute} / хроническая ${r.chronic} (${r.acuteDays}/${r.chronicDays} дн)`,
      };
    } catch {
      return null;
    }
  }, [step, builtPlan]);
  // Волна 20 (review): тонкая база (lowBase — хроника ниже пола) или <8 записей
  // sRPE → сырой ratio НЕ кормит готовность/адаптивный тейпер/возврат к нагрузке
  // (порог записей — как в acwrMultFor); карточка по-прежнему показывает ratio/zone.
  const pro7AcwrReliable = !!pro7Acwr && pro7Acwr.lowBase !== true && pro7Acwr.sessions >= 8;
  const pro7AcwrSafeRatio = pro7AcwrReliable ? pro7Acwr.value : undefined;
  // Wave 12/13: локальная дата пересчитывается на каждом рендере и входит в deps —
  // конструктор, оставленный открытым за полночь, перечитывается по таймеру полуночи
  // и возврату вкладки (visibilitychange/focus), не держит вчерашнюю «свежесть».
  const todayIsoW = localIsoDate();
  // Носимые (HRV/сон) — health-данные: читаем только при согласии ARM и только свежие
  // (сегодня), иначе в готовность pro7 не попадают. `step` пересчитывает мемо при
  // возврате на шаг (согласие могло включиться на другом экране), тики — по событию
  // синхронизации, возврату вкладки и полночи.
  const armReadinessWearable = useMemo<ArmWearableDaily | null>(() => {
    if (!armConsentGranted()) return null;
    try {
      const w = readArmWearableDaily();
      if (!w) return null;
      if (armWearableFreshness(w, todayIsoW) !== 'fresh') return null;
      if (w.morningHRV == null && w.sleepHours == null) return null;
      return w;
    } catch {
      return null;
    }
  }, [wearableTick, todayIsoW, step]);
  const pro7Readiness = useMemo(() => {
    try {
      // P2a: пустая строка — не 0. sRPE только 1..10, боль 0..10; иначе undefined
      // (иначе Number('') === 0 давала «зелёную» готовность из sRPE 0).
      const parseRange = (raw: string, min: number, max: number): number | undefined => {
        const s = String(raw ?? '').trim();
        if (s === '') return undefined;
        const n = Number(s);
        return Number.isFinite(n) && n >= min && n <= max ? n : undefined;
      };
      const finiteOrUndefined = (raw: unknown): number | undefined => {
        if (raw == null || (typeof raw === 'string' && raw.trim() === '')) return undefined;
        const n = Number(raw);
        return Number.isFinite(n) ? n : undefined;
      };
      const srpe = parseRange(proSrpe, 1, 10);
      const pain = parseRange(proPain, 0, 10);
      // Аудит 2026-10 раунд-2 было→стало: приёмник питался ОДНОЙ синтетической записью —
      // окно 7 дней было бессмысленным, пороги velocityLoss и ветки профиля (сон/HRV/стресс)
      // не срабатывали никогда. Теперь: реальный sRPE-дневник + ручной ввод на последний день
      // + профиль (сон/HRV/стресс) — как это делает хаб диагностики.
      const days: any[] = [];
      try {
        const srpeSessions: any[] = loadSRPESessions() as any;
        for (const s of (srpeSessions || []).slice(-7)) {
          days.push({
            dateIso: String(s.date || '').slice(0, 10),
            srpe: Number(s.sRPE ?? s.srpe ?? 0) || undefined,
            velocityLossPct: Number.isFinite(Number((s as any)?.velocityLossPct))
              ? Number((s as any).velocityLossPct)
              : undefined,
          });
        }
      } catch {
        /* noop */
      }
      const lastDay = days.length ? days[days.length - 1] : { dateIso: localIsoDate() };
      if (srpe !== undefined) (lastDay as any).srpe = srpe;
      if (pain !== undefined) {
        (lastDay as any).elbowPain = pain;
      }
      if (!days.length) days.push(lastDay);
      const lp: any = linked?.profile?.settings || {};
      const sleepHours = finiteOrUndefined(lp?.lifestyle?.sleepHours);
      const hrvMs = finiteOrUndefined(lp?.lifestyle?.morningHRV);
      const stressLevel = finiteOrUndefined(lp?.lifestyle?.stressLevel);
      const manualProfile = {
        ...(sleepHours !== undefined ? { sleepHours } : {}),
        ...(hrvMs !== undefined ? { hrvMs } : {}),
        ...(stressLevel !== undefined ? { stressLevel } : {}),
      };
      // Wave 12: свежие носимые (при согласии ARM) перекрывают ручной сон/HRV;
      // стресс из профиля и незаполненные поля не теряются и не выдумываются.
      const profile = armReadinessWearable
        ? mergeWearableIntoArmReadiness(manualProfile, armReadinessWearable)
        : manualProfile;
      return assessArmReadiness({
        diary: days,
        acwrRatio: pro7AcwrSafeRatio,
        profile,
      });
    } catch {
      return null;
    }
  }, [proSrpe, proPain, pro7Acwr, linked?.profile, armReadinessWearable]);
  const pro7Return = useMemo(() => {
    try {
      const days = Number(proClearDays);
      return resolveArmReturnToLoad({
        pain: Number(proPain) || 0,
        painFreeDays: Number.isFinite(days) && days > 0 ? days : undefined,
        readiness: pro7Readiness?.status as any,
        acwrRatio: pro7AcwrSafeRatio,
      });
    } catch {
      return null;
    }
  }, [proPain, proClearDays, pro7Readiness, pro7Acwr]);
  // 2026-12 P0: возврат-к-нагрузке применяется ТОЛЬКО когда пользователь реально
  // ввёл «Безболевых дней». Пустое поле — не «0 дней» (hold, 0% нагрузки): иначе
  // обычный план молча обнулял все веса. Пусто/нечисло → undefined (без caps).
  const proClearDaysNum = Number(proClearDays.trim());
  const hasReturnToLoadInput = proClearDays.trim() !== '' && Number.isFinite(proClearDaysNum) && proClearDaysNum >= 0;
  // 2026-12: возврат-к-нагрузке — один вход для одиночного плана, года и блока.
  const returnToLoadInput = useMemo(() => {
    if (!pro7Return || !hasReturnToLoadInput) return undefined;
    return {
      phase: pro7Return.phase,
      allowed: pro7Return.allowed,
      maxLoadPct: pro7Return.maxLoadPct,
      minRir: pro7Return.minRir,
      maxHoldSeconds: pro7Return.maxHoldSeconds,
    };
  }, [pro7Return, hasReturnToLoadInput]);
  const [platformTick, setPlatformTick] = useState(0);
  const [annotationTick, setAnnotationTick] = useState(0);
  const annotationLines = useMemo(() => {
    try {
      return armAnnotationLines(loadArmAnnotations());
    } catch {
      return [] as string[];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [annotationTick, step, builtPlan]);
  const platformLog = useMemo(() => {
    try {
      return loadPlatformLog();
    } catch {
      return [] as any[];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [platformTick, discipline, step]);
  const [proPlatTarget, setProPlatTarget] = useState<string>('');
  // TOP T1–T8: матчап/скорость/лестница/sim/календарь (всё опционально)
  const [topOpp, setTopOpp] = useState<string>('unknown');
  const [topOppHand, setTopOppHand] = useState<string>('unknown');
  const [topWD, setTopWD] = useState<string>('');
  const [topRfd, setTopRfd] = useState<boolean>(false);
  // Wave-0 Э0.5: true = explosivePct посчитан из реконструкции F100, а не из отсечки прибора.
  const [rfdEstimated, setRfdEstimated] = useState<boolean>(false);
  const [topLadder, setTopLadder] = useState<string>('');
  const [topLadderVal, setTopLadderVal] = useState<string>('');
  const [topSim, setTopSim] = useState<boolean>(false);
  const [topCalPrio, setTopCalPrio] = useState<string>('A');
  const [topCalSeries, setTopCalSeries] = useState<string>('local');
  const [topGripWeek, setTopGripWeek] = useState<string>('');
  const [topGripPhase, setTopGripPhase] = useState<string>('auto');
  const [topHeavy, setTopHeavy] = useState<string>('');
  const [topPullH, setTopPullH] = useState<string>('');
  const [topContinuity, setTopContinuity] = useState<boolean>(false);
  const [topGripAuto, setTopGripAuto] = useState<boolean>(false);
  const [topExpl, setTopExpl] = useState<string>('');
  // CYCLES (интернет-библиотека, всё опционально — пусто = как раньше)
  const [cycId, setCycId] = useState<string>('');
  const [cycConsent, setCycConsent] = useState<boolean>(false);
  const [cycCorr, setCycCorr] = useState<string>('');
  // PRO-5: раздельные ставки + RPE-паритет + шаг синглов + warmup/hook-кап (пусто = как раньше)
  const [cycPct, setCycPct] = useState<string>('');
  const [cycMeso, setCycMeso] = useState<string>('');
  const [cycRpe, setCycRpe] = useState<boolean>(false);
  const [cycStep, setCycStep] = useState<string>('');
  const [axWarm, setAxWarm] = useState<boolean>(false);
  const [cycHookCap, setCycHookCap] = useState<string>('');
  const [cycCoc, setCycCoc] = useState<string>('');
  const [cycFlat, setCycFlat] = useState<boolean>(false);
  const [cycFlatW, setCycFlatW] = useState<string>('');
  const [cycBlood, setCycBlood] = useState<boolean>(false);
  const [cycNever, setCycNever] = useState<boolean>(false);
  const [cycSingles, setCycSingles] = useState<boolean>(false);
  const [cycPumpkin, setCycPumpkin] = useState<string>('');
  const [cycBrzenk, setCycBrzenk] = useState<boolean>(false);
  const [cycAkimov, setCycAkimov] = useState<boolean>(false);
  const [cycComp, setCycComp] = useState<boolean>(false);
  const [cycMedley, setCycMedley] = useState<string>('');
  const [cycFor, setCycFor] = useState<boolean>(false);
  const [cycForSpec, setCycForSpec] = useState<string>('support');
  // PRO-PLAN: профессиональный контур периодизации — стиль прогрессии, старты, база-якорь.
  const [progStyle, setProgStyle] = useState<string>('auto');
  const [legsAnchor, setLegsAnchor] = useState<boolean>(false);
  const [peaks, setPeaks] = useState<Array<{ week: number; priority: 'A' | 'B' | 'C'; name?: string }>>([]);
  const [peakWeekInput, setPeakWeekInput] = useState<string>('');
  const [peakPrioInput, setPeakPrioInput] = useState<'A' | 'B' | 'C'>('B');
  const [peakNameInput, setPeakNameInput] = useState<string>('');
  const [planStartDate, setPlanStartDate] = useState<string>('');
  // P0-3: блоки специализации (explicit schedule: цели/доноры по неделям).
  const [specBlocks, setSpecBlocks] = useState<UiSpecBlock[]>([]);
  // P1-5/P1-9/P2-11: ротация, интенсификация, строгая частота сплита.
  // P2 #11 (волна 21): отдельный полноэкранный экран библиотеки программ ARM.
  const [libraryScreenOpen, setLibraryScreenOpen] = useState<boolean>(false);
  const [rotMode, setRotMode] = useState<boolean>(false);
  const [intensityT, setIntensityT] = useState<boolean>(false);
  const [strictDays, setStrictDays] = useState<boolean>(false);
  // P1-10: недельный чек-ин (вес/сон/энергия/боль) — storage + тренд.
  const [checkins, setCheckins] = useState<ArmWeeklyCheckin[]>(() => loadArmCheckins());
  const [ciWeight, setCiWeight] = useState<string>('');
  const [ciSleep, setCiSleep] = useState<string>('');
  const [ciEnergy, setCiEnergy] = useState<string>('');
  const [ciPain, setCiPain] = useState<string>('');
  // R8: ось humerus-2026 + попытки медли (опционально, пусто = как раньше)
  const [cycAxisOn, setCycAxisOn] = useState<boolean>(false);
  const [axTrunk, setAxTrunk] = useState<boolean>(false);
  const [axMisalign, setAxMisalign] = useState<boolean>(false);
  const [axBehind, setAxBehind] = useState<boolean>(false);
  const [axDorsal, setAxDorsal] = useState<boolean>(false);
  const [axCold, setAxCold] = useState<boolean>(false);
  const [axDefense, setAxDefense] = useState<boolean>(false);
  const [axSideMax, setAxSideMax] = useState<boolean>(false);
  const [medAttKg, setMedAttKg] = useState<string[]>(['', '', '']);
  const [medAttOk, setMedAttOk] = useState<boolean[]>([true, true, true]);
  // 26.10.2026 (§8 п.1): перекос ротаторов плеча из диагностики (ER:IR risk) —
  // идёт в сборку как shoulderPriority и в селектор сплитов как shoulderRisk.
  const [diagShoulderRisk, setDiagShoulderRisk] = useState<boolean>(() => {
    try {
      return (armHealthGet('he_arm_last_diagnostics') || '').includes('"shoulderRisk":true');
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (profileSnapshot.bodyWeightKg) setProBw((prev) => (prev === '' ? String(profileSnapshot.bodyWeightKg) : prev));
    if (profileSnapshot.ageYears) setProAge((prev) => (prev === '' ? String(profileSnapshot.ageYears) : prev));
  }, [profileSnapshot.bodyWeightKg, profileSnapshot.ageYears]);

  // J7: орто-гарды из моста — единая функция применения (closure над сеттерами).
  const applyOrthoGuards = React.useCallback((og: any, opts?: { silent?: boolean }): string[] => {
    const bits: string[] = [];
    try {
      if (og.pauseOverhead) bits.push(armL('плечо-пауза'));
      if (og.closedChainOnly) {
        bits.push(armL('Beighton-щадящий'));
        setCycNever(true);
      }
      const mobW: string[] = Array.isArray(og.mobilityAdd)
        ? Array.from(
            new Set<string>(
              og.mobilityAdd
                .map((m: unknown) => String(m))
                .filter((m: string) => ['wrist', 'forearm', 'elbow'].includes(m)),
            ),
          )
        : [];
      if (mobW.length) {
        // Wave 14 (review): статус записи в профиль больше не игнорируется —
        // бит в орто-гардах и «пул отфильтрован» только при реальной записи.
        try {
          const mobRes = applyArmMobilityToProfileSafe(mobW);
          if (mobRes.status === 'ok') {
            bits.push(mobW.join('+'));
            armHealthSet('he_arm_ortho_mobility', JSON.stringify(mobW));
          } else if (!opts?.silent) {
            flash(
              mobRes.status === 'no_consent'
                ? armL('🦴 Мобильность не записана: включите согласие ARM в диагностике')
                : armL('🦴 Мобильность не записана: ошибка хранилища'),
            );
          }
        } catch {
          /* опционально */
        }
      }
      if (bits.length && !opts?.silent) flash(armL(`🦴 Орто-гарды: ${bits.join(' · ')}`));
    } catch {
      /* опционально */
    }
    return bits;
  }, []);

  // 26.10.2026 было→стало: he_arm_ortho_guards/flags были write-only — после
  // перемонта «Без отказов» от орто-моста терялся, а ключи уходили в cloud-kv
  // никому не нужными. Теперь mount-восстановление читает их: гарды исполняются
  // функционально, флаги показываются строкой (реальный потребитель).
  const [orthoFlagsLine, setOrthoFlagsLine] = useState<string>('');
  useEffect(() => {
    try {
      const gRaw = armHealthGet('he_arm_ortho_guards');
      if (gRaw) {
        const og = JSON.parse(gRaw);
        if (og && typeof og === 'object') applyOrthoGuards(og, { silent: true });
      }
      const fRaw = armHealthGet('he_arm_ortho_flags');
      if (fRaw) {
        const arr = JSON.parse(fRaw);
        if (Array.isArray(arr) && arr.length)
          setOrthoFlagsLine(armL(`🦴 Орто-скрининг: ${arr.map((x) => String(x)).join(', ')}`));
      }
    } catch {
      /* опционально */
    }
  }, [applyOrthoGuards]);

  const workMax = useMemo(() => {
    const wm: Record<string, number> = { ...profileSnapshot.workMax };
    // 26.10.2026 было→стало: масса тела писалась в `wm.default`, а движок
    // трактовал `default` как максимум КАЖДОЙ мышцы → пронация-пульсы и
    // «ротация на резине» получали ~0.7×BW килограммами. Теперь масса тела
    // в workMax не подставляется: без явного максимума вес = «по RIR».
    for (const [k, v] of Object.entries(workMaxEdit)) {
      // Пустая строка — явная очистка: она важнее значения из профиля.
      if (String(v).trim() === '') {
        delete wm[k];
        continue;
      }
      const n = parseFloat(v);
      if (Number.isFinite(n) && n > 0) wm[k] = n;
    }
    return wm;
  }, [profileSnapshot, workMaxEdit]);

  const armWorkMax = useMemo(() => {
    // В план/годовой перенос идут только ARM-мышцы и legacy-алиасы: BB-ключи
    // профиля (chest/back/legs) и exercise-id движок не читает (аудит 2026-12).
    return armWorkMaxOnly(workMax);
  }, [workMax]);
  // Витрина «Веса — детали» может показать и exercise-id из профиля (rolling_thunder),
  // но BB-ключи в неё тоже не попадают.
  const armWorkMaxDisplay = useMemo(() => {
    const exIds = new Set((ARM_EXERCISES as any[]).map((e) => String(e.id)));
    const out: Record<string, number> = { ...armWorkMax };
    for (const [k, v] of Object.entries(workMax)) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0 && exIds.has(k)) out[k] = n;
    }
    return out;
  }, [workMax, armWorkMax]);
  // Волна 20: веса по exerciseId из профиля/ручных максимумов — точечно перекрывают
  // мышцевую базу workMax для конкретного упражнения (билдер: workMaxByExercise).
  const workMaxByExercise = useMemo(() => {
    const exIds = new Set((ARM_EXERCISES as any[]).map((e) => String(e.id)));
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(workMax)) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0 && exIds.has(k)) out[k] = n;
    }
    return out;
  }, [workMax]);

  // Бенчмарки (gripStrength/armlifting): общий вход для сборки плана и годовых блоков.
  const benchInput = useMemo(() => {
    const rtKg = parseFloat(proBenchRt);
    const axleKg = parseFloat(proBenchAxle);
    const pinchKg = parseFloat(proBenchPinch);
    const hubKg = parseFloat(proBenchHub);
    const wristCurlLb = parseFloat(proBenchWristLb);
    const pronHoldSec = parseFloat(proBenchPron);
    const sideKg = parseFloat(proBenchSide);
    const cupHoldSec = parseFloat(proBenchCupHold);
    const cocRaw = proBenchCoc.trim();
    const cocLevel = parseFloat(proBenchCoc);
    const hasCoc = cocRaw !== '' && Number.isFinite(cocLevel) && cocLevel >= 0;
    const has =
      rtKg > 0 ||
      axleKg > 0 ||
      pinchKg > 0 ||
      hubKg > 0 ||
      wristCurlLb > 0 ||
      pronHoldSec > 0 ||
      sideKg > 0 ||
      cupHoldSec > 0 ||
      hasCoc;
    if (!has) return undefined;
    return {
      rtKg: rtKg > 0 ? rtKg : undefined,
      axleKg: axleKg > 0 ? axleKg : undefined,
      pinchKg: pinchKg > 0 ? pinchKg : undefined,
      hubKg: hubKg > 0 ? hubKg : undefined,
      wristCurlLb: wristCurlLb > 0 ? wristCurlLb : undefined,
      pronHoldSec: pronHoldSec > 0 ? pronHoldSec : undefined,
      sideKg: sideKg > 0 ? sideKg : undefined,
      cupHoldSec: cupHoldSec > 0 ? cupHoldSec : undefined,
      ...(hasCoc ? { cocLevel } : {}),
    };
  }, [
    proBenchRt,
    proBenchAxle,
    proBenchPinch,
    proBenchHub,
    proBenchWristLb,
    proBenchPron,
    proBenchSide,
    proBenchCupHold,
    proBenchCoc,
  ]);

  // P0-1: число недель могут писать не только с клавиатуры (именной цикл из
  // библиотеки, восстановление варианта) — инпут обязан это отражать.
  useEffect(() => {
    setWeeksInput(String(weeks));
  }, [weeks]);

  // Приём из хаба диагностики (Интеллект → Арм-диагностика → Применить в Арм-конструктор) — PRO MAX v3 (12 мёртвых точек)
  // + мост из Библиотеки (каталог циклов → kind 'arm_cycle': ставит именной цикл)
  useEffect(() => {
    const apply = (payload: any) => {
      if (!payload) return;
      if (payload.kind === 'arm_cycle') {
        try {
          const id = String(payload.data?.cycleId || '');
          const found = ARM_CYCLE_LIBRARY.find((c) => c.id === id);
          if (!found) {
            flash(armL(`⚠ Цикл ${id || '—'} не найден в библиотеке`));
            return;
          }
          setCycId(id);
          if (found.weeks > 0) setWeeks(Math.max(2, Math.min(52, found.weeks)));
          setStep('params');
          flash(armL(`↩ Именной цикл из библиотеки: ${armL(found.name)}`));
        } catch {
          /* выбор именного цикла из библиотеки — best-effort: сбой не должен ронять приём из хаба */
        }
        return;
      }
      if (payload.kind !== 'weakpoints') return;
      const groups: string[] | undefined = payload.data?.groups;
      const wp: string[] | undefined = payload.data?.armWeakPoints;
      let appliedWeak: string[] | null = null;
      if (Array.isArray(groups) && groups.length > 0) {
        appliedWeak = groups.slice(0, 2).map((s: string) => String(s).toLowerCase());
        setWeakPoints(appliedWeak);
        setSpecialization(true);
        setStep('params');
        flash(armL(`↩ Из диагностики: ${groups.join(', ')}`));
      }
      if (Array.isArray(wp) && wp.length > 0) {
        const clean = (wp as string[]).slice(0, 3) as ArmWeakPoint[];
        setDiagWeakPoints(clean);
        setSpecialization(true);
        setStep('params');
        flash(armL(`↩ Мёртвые точки: ${clean.join(', ')}`));
        // доза из диагностики (causes + порядок ранжира) — свежий мост перезаписывает
        try {
          const bd = bridgeDoseFromPayload(payload.data);
          if (bd) {
            armHealthSet('he_arm_last_causes', JSON.stringify(bd.causes));
            armHealthSet('he_arm_last_rankedids', JSON.stringify(bd.rankedIds));
            // D5 PRO-2: v2-флаги моста (только валидные; без — ключи чистятся)
            try {
              if (bd.tendonOverload) armHealthSet('he_arm_last_tendon', '1');
              else armHealthRemove('he_arm_last_tendon');
              if (bd.waveWeek != null) armHealthSet('he_arm_last_wave', String(bd.waveWeek));
              else armHealthRemove('he_arm_last_wave');
            } catch {
              /* флаги моста tendon/wave — best-effort: сбой хранилища не ломает применение */
            }
            // Аудит 2026-10 раунд-2 было→стало: `armSpecTargetSets`/`armSpecDayMap` уходили
            // в никуда — спец-блок хаба (сеты по неделям + день) не влиял на план вообще.
            // Теперь персистятся и применяются в инъекции (targetSetsByWeek + dayMap).
            try {
              if (bd.specSets) armHealthSet('he_arm_last_spec_sets', JSON.stringify(bd.specSets));
              else armHealthRemove('he_arm_last_spec_sets');
              if (bd.dayMap) armHealthSet('he_arm_last_daymap', JSON.stringify(bd.dayMap));
              else armHealthRemove('he_arm_last_daymap');
            } catch {
              /* спец-сеты/dayMap моста — best-effort: сбой хранилища не ломает применение */
            }
          } else {
            armHealthRemove('he_arm_last_causes');
            armHealthRemove('he_arm_last_rankedids');
            try {
              armHealthRemove('he_arm_last_tendon');
              armHealthRemove('he_arm_last_wave');
            } catch {
              /* чистка флагов tendon/wave без свежих данных — best-effort */
            }
            try {
              armHealthRemove('he_arm_last_spec_sets');
              armHealthRemove('he_arm_last_daymap');
            } catch {
              /* чистка spec_sets/daymap без свежих данных — best-effort */
            }
          }
        } catch {
          /* доза из диагностики опциональна: сбой расчёта/записи не ломает применение мёртвых точек */
        }
      } else if (Array.isArray(payload.data?.armBiomechCards) && payload.data.armBiomechCards.length) {
        const fromCards = (payload.data.armBiomechCards as any[])
          .map((c: any) => String(c.weakPoint))
          .slice(0, 3) as ArmWeakPoint[];
        if (fromCards.length) setDiagWeakPoints(fromCards);
      }
      // dynamicWeak fallback if groups empty but armDynamic present
      if ((!appliedWeak || appliedWeak.length === 0) && payload.data?.armDynamic) {
        try {
          const dyn = payload.data.armDynamic;
          const weak: string[] = [];
          if (dyn?.metrics?.finger_flex && dyn.metrics.finger_flex.f100 < 20) weak.push('risers');
          if (dyn?.metrics?.hammer && dyn.metrics.hammer.ftIndex < 30) weak.push('brachialis');
          if (dyn?.metrics?.hook && dyn.metrics.hook.fMax < 30) weak.push('supinators');
          if (dyn?.metrics?.cup && dyn.metrics.cup.f500 < 25) weak.push('wrist_flexors');
          if (weak.length) {
            setWeakPoints(weak.slice(0, 2));
            setSpecialization(true);
            flash(armL(`↩ Динамика: ${weak.slice(0, 2).join(', ')}`));
          }
        } catch {
          /* динамика из моста — эвристика: сбой структуры не ломает применение */
        }
      }
      const tech = payload.data?.armTechnique;
      if (tech) setTechnique(String(tech));
      // PRO-3 W-AL: дисциплина из армлифтинг-хаба (раньше мост всегда оставался в armwrestling)
      try {
        if ((payload.data as any)?.armDiscipline === 'armlifting') {
          setDiscipline('armlifting');
          const vv = (payload.data as any)?.armLiftingVerdict;
          flash(armL(`↩ Армлифтинг-диагностика${vv ? `: ${vv}` : ''} → дисциплина «Армлифтинг»`));
          // PRO-5 real: упражнения коррекции хвата — только armlifting-ветка (валидация + персист)
          const al = (payload.data as any)?.armLifting;
          const items = Array.isArray(al?.armliftExercises) ? al.armliftExercises : [];
          const clean: ArmliftInjectionItem[] = items
            .filter((t: any) => t && typeof t.exId === 'string' && t.exId.length > 0)
            .slice(0, 3)
            .map((t: any) => ({
              exId: String(t.exId),
              sets: Math.max(1, Math.min(6, Math.round(Number(t.sets) || 3))),
              ...(typeof t.dayTag === 'string' && t.dayTag ? { dayTag: String(t.dayTag) } : {}),
              ...(Number.isFinite(Number(t.intensityPct)) ? { intensityPct: Number(t.intensityPct) } : {}),
              ...(Number.isFinite(Number(t.rir)) ? { rir: Number(t.rir) } : {}),
              // PRO-CORR K5: холд из коррекции (кламп 3–60с, мусор отбрасывается).
              ...(Number.isFinite(Number((t as any).holdSeconds))
                ? { holdSeconds: Math.max(3, Math.min(60, Math.round(Number((t as any).holdSeconds)))) }
                : {}),
            }));
          const specRaw = Array.isArray(al?.armliftSpec) ? al.armliftSpec : [];
          const specClean = specRaw
            .slice(0, 6)
            .filter((w: any) => w && typeof w === 'object')
            .map((w: any) => ({
              week: Number(w.week) || 0,
              targetSets: (w.targetSets && typeof w.targetSets === 'object' ? w.targetSets : {}) as Record<
                string,
                number
              >,
              dayMap: (w.dayMap && typeof w.dayMap === 'object' ? w.dayMap : {}) as Record<string, string>,
            }));
          const note =
            typeof al?.armliftWeakArmNote === 'string' && al.armliftWeakArmNote
              ? String(al.armliftWeakArmNote)
              : undefined;
          const ord =
            typeof al?.armliftOrderNote === 'string' && al.armliftOrderNote ? String(al.armliftOrderNote) : undefined;
          const comp =
            al?.armliftCompleteness && typeof al.armliftCompleteness === 'object'
              ? (al.armliftCompleteness as { pct: number; missing: string[] })
              : null;
          /** PRO-6 M11: движение из моста — персист в пак (печать/сводка читают пак, не transient flash). */
          let moveLines: string[] = [];
          try {
            moveLines = armliftMovementFlashLines(al).lines.slice(0, 8);
          } catch {
            moveLines = [];
          }
          const movePack = moveLines.length ? { movement: { lines: moveLines } } : {};
          if (clean.length) {
            const pack = {
              items: clean,
              spec: specClean,
              ...(note ? { weakArmNote: note } : {}),
              ...(ord ? { orderNote: ord } : {}),
              ...(comp ? { completeness: comp } : {}),
              ...movePack,
            };
            setArmliftCorrections(pack);
            try {
              armHealthSet('he_armlifting_corrections', JSON.stringify(pack));
            } catch {
              /* персист хват-коррекций — best-effort: сбой хранилища не ломает UI */
            }
            const compNote =
              comp && typeof comp.pct === 'number' && comp.pct < 60
                ? armL(` · полнота ${comp.pct}% — ${comp.missing?.join(', ') || ''}`)
                : '';
            flash(
              armL(
                `↩ Хват-коррекции: ${clean.map((c) => c.exId).join(', ')} → волной ${specClean.length || 1} нед в план при сборке${compNote}`,
              ),
            );
          } else if (moveLines.length) {
            const pack = { items: [], spec: [], ...movePack };
            setArmliftCorrections(pack);
            try {
              armHealthSet('he_armlifting_corrections', JSON.stringify(pack));
            } catch {
              /* персист движения/хват-коррекций — best-effort: сбой хранилища не ломает UI */
            }
          } else {
            setArmliftCorrections({ items: [], spec: [] });
            try {
              armHealthRemove('he_armlifting_corrections');
            } catch {
              /* очистка хват-коррекций в хранилище — best-effort */
            }
          }
        }
      } catch {
        /* армлифтинг-ветка моста — best-effort: сбой не должен ронять остальное применение */
      }
      // PRO-3 P4: red-flags из диагностики — стоп-баннер (сборку не ломаем)
      try {
        const rf = payload.data?.armRedFlags;
        if (Array.isArray(rf) && rf.length) {
          flash(armL(`⛔ Red-flags из диагностики: ${rf.join(', ')} — сначала врач, тесты после`));
        }
      } catch {
        /* red-flags — только баннер: сбой чтения не должен ронять применение */
      }
      // J7 орто-скрининг: гарды ИСПОЛНЯЮТСЯ.
      // mobilityAdd (wrist/forearm/elbow) → прямо в профиль (живой фильтр пула без ручной кнопки);
      // Beighton closedChainOnly / teen → «Без отказов» (щадящий режим).
      try {
        const og = payload.data?.orthoGuards;
        if (og && typeof og === 'object') {
          try {
            armHealthSet('he_arm_ortho_guards', JSON.stringify(og));
          } catch {
            /* персист орто-гардов — best-effort */
          }
          applyOrthoGuards(og);
        }
        const of = payload.data?.orthoFlags;
        if (Array.isArray(of) && of.length) {
          try {
            armHealthSet('he_arm_ortho_flags', JSON.stringify(of));
          } catch {
            /* персист орто-флагов — best-effort */
          }
        }
        const tn = payload.data?.teenNote;
        if (typeof tn === 'string' && tn) {
          setCycNever(true);
          flash(`🧒 ${tn}`);
        }
      } catch {
        /* орто-скрининг — best-effort: гарды применяются, даже если запись не удалась */
      }
      // Э3: мост без орто-полей снимает ранее отслеженное из профиля (только свои id).
      try {
        const d: any = payload.data;
        const hasOrtho =
          (d?.orthoGuards && typeof d.orthoGuards === 'object') ||
          (Array.isArray(d?.orthoFlags) && d.orthoFlags.length) ||
          (typeof d?.teenNote === 'string' && d.teenNote);
        if (!hasOrtho) {
          const raw = armHealthGet('he_arm_ortho_mobility');
          const tm: unknown = raw ? JSON.parse(raw) : [];
          if (Array.isArray(tm) && tm.length) {
            clearArmMobilityFromProfile(tm);
            flash(armL(`🦴 Орто-гарды сняты (${tm.length})`));
          }
          armHealthRemove('he_arm_ortho_mobility');
          armHealthRemove('he_arm_ortho_guards');
          armHealthRemove('he_arm_ortho_flags');
        }
      } catch {
        /* снятие орто-гардов из профиля — best-effort: сбой хранилища не ломает применение */
      }
      // Аудит 2026-10 раунд-2: четыре поля моста были «в никуда» (spec-наборы закрыты выше,
      // здесь мобильность/попытки/ACWR/L-R). Каждый получил реального или честного потребителя.
      try {
        const d: any = payload.data;
        // (1) ROM-тесты хаба → профиль (живой фильтр пула, та же ветка что и орто-гарды)
        const mf = Array.isArray(d?.armMobilityFails) ? d.armMobilityFails : [];
        const mobW = Array.from(
          new Set<string>(
            (mf as unknown[]).map((m) => String(m)).filter((m: string) => ['wrist', 'forearm', 'elbow'].includes(m)),
          ),
        );
        if (mobW.length) {
          // Wave 14 (review): честный статус — без согласия/при сбое хранилища
          // не рапортуем «пул отфильтрован» и не пишем маркер.
          const mobRes = applyArmMobilityToProfileSafe(mobW);
          if (mobRes.status === 'ok') {
            try {
              armHealthSet('he_arm_ortho_mobility', JSON.stringify(mobW));
            } catch {
              /* маркер мобильности в хранилище — best-effort (статус уже проверен выше) */
            }
            flash(armL(`🦴 Мобильность из диагностики: ${mobW.join(' + ')} — пул отфильтрован`));
          } else {
            flash(
              mobRes.status === 'no_consent'
                ? armL(`🦴 Мобильность не записана (${mobW.join(' + ')}): включите согласие ARM в диагностике`)
                : armL(`🦴 Мобильность не записана (${mobW.join(' + ')}): ошибка хранилища`),
            );
          }
        }
        // (2) попытки помоста из журнала хаба → общий журнал платформы (с дедупом)
        const att = Array.isArray(d?.armAttempts) ? d.armAttempts : [];
        let added = 0;
        try {
          const seen = new Set(
            loadPlatformLog().map((e: any) => `${e.date}|${e.implement}|${e.weightKg}|${e.success ? 1 : 0}`),
          );
          for (const a of att as any[]) {
            const w = Number(a?.weightKg);
            if (!Number.isFinite(w) || w <= 0) continue;
            const implement = String(a?.implement || 'rolling_thunder');
            const dateIso = a?.dateIso || localIsoDate();
            const key = `${dateIso}|${implement}|${Math.round(w * 10) / 10}|${a?.success ? 1 : 0}`;
            if (seen.has(key)) continue;
            savePlatformLogEntry({
              implement,
              sex: a?.sex === 'female' ? 'female' : 'male',
              weightKg: w,
              success: !!a?.success,
              dateIso,
            });
            seen.add(key);
            added++;
          }
        } catch {
          /* noop */
        }
        if (added > 0) flash(armL(`↩ Попытки помоста из диагностики: +${added} — в журнал платформы`));
        // (2b) Волна 20: 24/48ч болевой монитор — сырые вводы хаба (вердикт считает билдер).
        const pmRaw = d?.armPainMonitor;
        if (pmRaw === null) setProPainMonitor(null);
        else if (pmRaw && typeof pmRaw === 'object' && !Array.isArray(pmRaw))
          setProPainMonitor(pmRaw as ArmPainMonitorInput);
        // (3) per-muscle ACWR danger — вход билдера (объём ×0.8 первые 2 недели)
        if (Array.isArray(d?.armAcwrDanger)) {
          const acw = normalizeArmAcwrDanger(d.armAcwrDanger);
          setDiagAcwrDangerMuscles(acw);
          if (acw.length)
            flash(armL(`⚡ Диагностика: перегруз по мышцам (${acw.join(', ')}) — учтено в объёме первых 2 нед (×0.8)`));
        }
        // (4) L/R-вердикт хаба — info-слой, двойного перераспределения нет (билдер сам от left/right)
        const bil = d?.armBilateral;
        if (bil && typeof bil === 'object') {
          const bits: string[] = [];
          if (bil.weakArm) bits.push(armL(`слабая ${armL(SIDE_RU[String(bil.weakArm)] || String(bil.weakArm))}`));
          if (Number.isFinite(Number(bil.weakSets)) && Number.isFinite(Number(bil.strongSets)))
            bits.push(armL(`${bil.weakSets}/${bil.strongSets} сетов`));
          if (bil.asymmetryPct != null && Number.isFinite(Number(bil.asymmetryPct)))
            bits.push(armL(`асим ${bil.asymmetryPct}%`));
          if (bits.length) flash(armL(`🧤 Двусторонний план из диагностики: ${bits.join(' · ')}`));
        }
      } catch {
        /* мобильность/попытки/боль/ACWR/L-R — best-effort: сбой не ломает приём остальных полей моста */
      }
      // TOP из хаба: матчап + Table-IQ (аддитивно)
      try {
        const mu = payload.data?.armMatchup;
        if (mu && typeof mu === 'object') {
          if (mu.oppStyle) setTopOpp(String(mu.oppStyle));
          if (mu.oppHand) setTopOppHand(String(mu.oppHand));
          if (Number.isFinite(Number(mu.weightDeltaKg)) && Number(mu.weightDeltaKg) !== 0)
            setTopWD(String(mu.weightDeltaKg));
          flash(armL('↩ Матчап из диагностики применён'));
        }
        // TOP wave-13: профиль хаба (L/R, вес, RT) + динамика → RFD
        try {
          const ap = payload.data?.armProfile;
          if (ap && typeof ap === 'object') {
            if (Number(ap.leftKg) > 0) setProLeft(String(ap.leftKg));
            if (Number(ap.rightKg) > 0) setProRight(String(ap.rightKg));
            if (Number(ap.bwKg) > 0) setProBw(String(ap.bwKg));
            // Волна 20: возраст из армлифтинг-хаба — только если поле пустое/0.
            const apAge = Number((ap as any).age);
            if (Number.isFinite(apAge) && apAge > 0)
              setProAge((prev) =>
                String(prev).trim() === '' || !Number.isFinite(Number(prev)) || Number(prev) === 0
                  ? String(apAge)
                  : prev,
              );
            // Бенчмарки хаба — только в пустые ручные поля (введённое не затираем).
            const apRt = Number(ap.rtKg);
            if (Number.isFinite(apRt) && apRt > 0)
              setProBenchRt((prev) => (String(prev).trim() === '' || !(Number(prev) > 0) ? String(apRt) : prev));
            const apPinch = Number((ap as any).pinchKg);
            if (Number.isFinite(apPinch) && apPinch > 0)
              setProBenchPinch((prev) => (String(prev).trim() === '' || !(Number(prev) > 0) ? String(apPinch) : prev));
            // Волна 21: hubKg из армлифтинг-хаба → bench.hubKg (пустое ручное поле не затираем).
            const apHub = Number((ap as any).hubKg);
            if (Number.isFinite(apHub) && apHub > 0)
              setProBenchHub((prev) => (String(prev).trim() === '' || !(Number(prev) > 0) ? String(apHub) : prev));
            // PRO-4 добивка: pinch/RT из армлифтинг-хаба в рабочие максимумы (пустые не затираем)
            if (Number((ap as any).pinchKg) > 0)
              setWorkMaxEdit((prev: any) =>
                !prev.grip_pinch ? { ...prev, grip_pinch: String((ap as any).pinchKg) } : prev,
              );
            if (Number((ap as any).rtKg) > 0)
              setWorkMaxEdit((prev: any) =>
                !prev.grip_support ? { ...prev, grip_support: String((ap as any).rtKg) } : prev,
              );
          }
          const ar = payload.data?.armRfd;
          if (ar && Number.isFinite(Number(ar.explosivePct)) && Number(ar.explosivePct) > 0) {
            setTopExpl(String(ar.explosivePct));
            setTopRfd(true);
            // Wave-0 Э0.5 (честность, не математика): explosivePct — доля РЕКОНСТРУИРОВАННОГО
            // F100, если прибора-отсечки на 100 мс не было. Такое значение выбирает тип RFD-сессии
            // и дозу (arm-rfd.engine), поэтому помечаем его прямо в карточке — иначе выглядит как
            // измерение. Отсечка, если она есть, помечается как измеренная.
            setRfdEstimated(ar.f100Estimated === true);
          }
        } catch {
          /* профиль/RFD из хаба — best-effort: сбой полей не ломает матчап */
        }
        // PRO-4 добивка: класс/рецепт/LMS/правила из армлифтинг-хаба — видимой строкой (сборку не меняем)
        try {
          const al = (payload.data as any)?.armLifting;
          if (al && typeof al === 'object') {
            const parts: string[] = [];
            if (al.weightClass) parts.push(armL(`класс ${al.weightClass}`));
            if (al.prescription) parts.push(String(al.prescription));
            if (al.lms && Array.isArray(al.lms.steps) && al.lms.steps.length) {
              parts.push(`LMS${al.lms.label ? ` (${al.lms.label})` : ''}: ${(al.lms.steps as number[]).join(' → ')}`);
            }
            if (al.rulesNote) parts.push(String(al.rulesNote));
            // PRO-5 добивка: диагноз движений из армлифтинг-хаба — видимой строкой (сборку не меняем)
            if ((al as any).diagWeakLink) {
              const dw = String((al as any).diagWeakLink);
              const dwRu = ARMLIFT_WEAK_LINK_SHORT_RU[dw as keyof typeof ARMLIFT_WEAK_LINK_SHORT_RU] || dw;
              const dc = (al as any).diagCorrections;
              const top1 = Array.isArray(dc) && dc.length && (dc[0] as any).title ? String((dc[0] as any).title) : '';
              parts.push(armL(`диагноз: ${armL(dwRu)}${top1 ? ` → ${armL(top1)}` : ''}`));
              if (dw === 'conditioning') flash(armL('🔴 Диагноз армлифтинга: боль — нагрузку не ставим, сначала врач'));
            }
            // PRO-6 M10: движение из моста (фаза/попытки/рука/кривая/условия/видео/боль) — видимыми строками (сборку не меняем).
            // Отдельного flash нет осознанно: итоговый flash parts ниже перезатёр бы его (как conditioning выше) — стоп-строка живёт в persistent-линии.
            try {
              const mv = armliftMovementFlashLines(al);
              for (const line of mv.lines) parts.push(line);
            } catch {
              /* строки движения армлифтинга — необязательное дополнение к сводке */
            }
            if (parts.length) flash(armL(`🏋️ Армлифтинг-мост: ${parts.join(' · ')}`));
          }
        } catch {
          /* сводка армлифтинг-моста — best-effort: сбой не должен ломать Table-IQ */
        }
        const bouts = payload.data?.armBouts;
        if (Array.isArray(bouts) && bouts.length) {
          try {
            armHealthSet('he_arm_table_iq', JSON.stringify(bouts.slice(0, 60)));
          } catch {
            /* персист Table-IQ — best-effort */
          }
          flash(armL(`↩ Table-IQ: ${bouts.length} схваток из диагностики`));
        }
        // Движение схватки P1–P6 из хаба — инфо-слой (сборку не меняем)
        // Персист — только diagSnap.movement ниже (его читает печать)
        try {
          const mv = resolveArmMovementIntake(payload.data as any);
          for (const line of mv.flashes) flash(line);
        } catch {
          /* флеши движения схватки — инфо-слой, сбой не критичен */
        }
      } catch {
        /* матчап/Table-IQ из хаба — best-effort: сбой не ломает остальное применение */
      }
      // PRO-5 №5: ось/warmup из humerus-чеклиста хаба — только добавляем флаги, снятие вручную.
      try {
        const ax = payload.data?.armAxisCheck;
        const bits: string[] = [];
        if (ax && typeof ax === 'object') {
          if ((ax as any).trunkRotatedTowardAttack) {
            setAxTrunk(true);
            bits.push(armL('скрут'));
          }
          if ((ax as any).wristElbowShoulderAligned === false) {
            setAxMisalign(true);
            bits.push(armL('ось'));
          }
          if ((ax as any).wristBehindShoulder) {
            setAxBehind(true);
            bits.push(armL('запястье'));
          }
          if ((ax as any).wristExtendedDorsally) {
            setAxDorsal(true);
            bits.push(armL('кисть'));
          }
          if ((ax as any).coldNoWarmup) {
            setAxCold(true);
            bits.push(armL('холод'));
          }
          if ((ax as any).fightingFromDefense) {
            setAxDefense(true);
            bits.push(armL('защита'));
          }
          if ((ax as any).sideMaxAttempt) {
            setAxSideMax(true);
            bits.push(armL('макс'));
          }
          if (bits.length) setCycAxisOn(true);
        }
        let warmed = false;
        if ((payload.data as any)?.armWarmupDone === true) {
          setAxWarm(true);
          warmed = true;
        }
        if (bits.length || warmed)
          flash(
            armL(
              `🦴 Ось из диагностики${bits.length ? `: ${bits.join(' + ')}` : ''}${warmed ? armL(' · разминка выполнена') : ''} — гейты применены`,
            ),
          );
      } catch {
        /* ось/warmup из чеклиста — best-effort: сбой не ломает приём bench */
      }
      const bench = payload.data?.armBench;
      if (bench?.level) {
        const lvl = BENCH_LEVEL_TO_ARM[String(bench.level)] || 'intermediate';
        setLevel(lvl);
        // 26.10.2026: he_arm_last_bench_level убран как write-only — уровень уже
        // применён функционально и сохранён в diagSnap.benchLevel (его читает печать).
      }
      // сохраняем диагностику для печати — механизм-ориентированная + 12 точек
      try {
        // 26.10.2026 (§8 п.1): ER:IR risk из моста → приоритет shoulder_stab в
        // следующей сборке и бонус селектору сплитов (состояние живёт до сброса).
        const shoulderRisk = payload.data?.armShoulderRisk === true;
        // P2-10 было→стало: флаг только ставился и жил вечно — новый payload без
        // armShoulderRisk теперь честно снимает shoulderPriority/бонус селектора.
        if (shoulderRisk) setDiagShoulderRisk(true);
        else setDiagShoulderRisk(false);
        const diagSnap: any = {
          benchLevel: bench?.level,
          shoulderRisk: shoulderRisk || undefined,
          armWeakPoints: payload.data?.armWeakPoints,
          armBiomechCards: payload.data?.armBiomechCards,
          armCorrections: payload.data?.armCorrections,
          armScoring: payload.data?.armScoring,
          armDynamic: payload.data?.armDynamic,
          armAngles: payload.data?.armAngles,
          armForce: payload.data?.armForce,
          findings: payload.data?.armFindings,
          humerusWarnings: payload.data?.armHumerus,
          balanceWarnings: payload.data?.armBalance,
          redFlags: payload.data?.armRedFlags,
          asymmetryPct: payload.data?.armAsymmetry,
          info: payload.data?.armInfo,
          movement: {
            matchPhase: payload.data?.armMatchPhase,
            startNote: payload.data?.armStartNote,
            vectorNote: payload.data?.armVectorNote,
            foulNote: payload.data?.armFoulNote,
            tableStrengthNote: payload.data?.armTableStrengthNote,
            humerusDangerNote: payload.data?.armHumerusDangerNote,
          },
        };
        armHealthSet('he_arm_last_diagnostics', JSON.stringify(diagSnap));
        if (payload.data?.armWeakPoints)
          armHealthSet('he_arm_last_weakpoints', JSON.stringify(payload.data.armWeakPoints));
      } catch {
        /* снимок диагностики для печати — best-effort: сбой хранилища не ломает применение */
      }
    };
    // начальный снимок (если хаб уже отправил до монтирования)
    try {
      const cur = getPlannerApply();
      if (cur) apply(cur);
    } catch {
      /* начальный снимок моста — best-effort при монтировании */
    }
    const unsub = subscribePlannerApply((p) => {
      try {
        apply(p);
      } catch {
        /* очередной payload — ошибка не должна ломать подписку */
      }
    });
    return () => {
      try {
        unsub();
      } catch {
        /* отписка при размонтировании — best-effort */
      }
    };
  }, []);

  const ranked = useMemo(() => {
    // R5: при выбранном именном цикле сплиты ранжируются по ЕГО дням/нед —
    // иначе валидатор потом честно пожалуется на расхождение частоты.
    // Ручной daysPerWeek при этом не затирается (только ранжирование).
    let effDays = daysPerWeek;
    try {
      if (cycId) {
        const c = ARM_CYCLE_LIBRARY.find((x) => x.id === cycId);
        if (c && c.daysPerWeek > 0) effDays = c.daysPerWeek;
      }
    } catch {
      effDays = daysPerWeek;
    }
    return rankArmSplits({
      level,
      goal: goal as any,
      technique,
      discipline,
      daysPerWeek: effDays,
      gripFocus,
      weakPoints,
      specialization,
      equipment: profileSnapshot.equipment,
      injuries: profileSnapshot.injuries,
      mobilityRestrictions: profileSnapshot.mobilityRestrictions,
      // 26.10.2026 (§8 п.3): ER:IR risk → бонус сплитам со shoulder_stab
      shoulderRisk: diagShoulderRisk || undefined,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    level,
    goal,
    technique,
    discipline,
    daysPerWeek,
    gripFocus,
    weakPoints,
    specialization,
    cycId,
    profileSnapshot,
    diagShoulderRisk,
  ]);

  // P2-11: строгий фильтр сплитов по заявленной частоте (дней/нед).
  const rankedShown = useMemo(() => {
    if (!strictDays) return ranked;
    const exact = ranked.filter(
      (r: any) =>
        Math.abs((r.pattern.sessionsPerRotation * 7) / Math.max(1, r.pattern.rotationDays) - daysPerWeek) < 0.01,
    );
    return exact.length ? exact : ranked;
  }, [ranked, strictDays, daysPerWeek]);
  // strictDays-консистентность: «лучший» и подсветка идут по показанному списку —
  // иначе «Только точная частота» показывала один сплит, а сборка брала другой.
  const best = useMemo(() => rankedShown[0]?.pattern, [rankedShown]);

  const specPreview = useMemo(() => {
    return buildArmSchedule({ focusGroup: focusGroup || undefined, weakPoints, specialization, totalWeeks: weeks });
  }, [focusGroup, weakPoints, specialization, weeks]);

  // Wave 11 (reviewer P2): один таймер на все flash — новый message отменяет
  // предыдущий таймер, иначе «📚 Выбрано…» стирал бы «✅ План собран…» раньше срока.
  const flashTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const flash = (t: string) => {
    if (flashTimerRef.current) {
      clearTimeout(flashTimerRef.current);
      flashTimerRef.current = null;
    }
    setMsg(t);
    flashTimerRef.current = setTimeout(() => {
      flashTimerRef.current = null;
      setMsg('');
    }, 2600);
  };

  // PRO-PLAN: старты внутри плана (мульти-пиковость) — валидация + превью окон.
  const addPeak = () => {
    const w = Math.round(Number(peakWeekInput));
    if (!Number.isFinite(w) || w < 1 || w > weeks) {
      flash(armL(`⚠ Неделя старта: 1–${weeks}`));
      return;
    }
    if (peaks.some((p) => p.week === w)) {
      flash(armL('⚠ Этот старт уже добавлен'));
      return;
    }
    setPeaks((prev) =>
      [
        ...prev,
        {
          week: w,
          priority: peakPrioInput,
          ...(peakNameInput.trim() ? { name: peakNameInput.trim().slice(0, 40) } : {}),
        },
      ].sort((a, b) => a.week - b.week),
    );
    setPeakWeekInput('');
    setPeakNameInput('');
  };
  const removePeak = (w: number) => setPeaks((prev) => prev.filter((p) => p.week !== w));
  const peaksPreview = useMemo(() => {
    try {
      return planArmPeaks(peaks, weeks, {});
    } catch {
      return null;
    }
  }, [peaks, weeks]);

  // P0-1: живой дневник (v2) для контура «план ↔ факт» и дневникового ACWR в сборке.
  const diarySessions = useMemo(() => {
    try {
      return loadHubDiarySessions();
    } catch {
      return [];
    }
  }, [step, builtPlan]);
  // factFeedback/compliance/planAudit считаются ОТ ПРАВЛЕНОГО плана (viewPlan) —
  // объявлены ниже, после viewPlan (иначе TDZ): было builtPlan, из-за чего цифры
  // выполнения/покрытия относились к базовому плану, а экспорт — к правленому.
  // P0-3: блоки специализации — добавить/править/удалить + превью расписания.
  const addSpecBlock = () => {
    setSpecBlocks((prev) => {
      const start = prev.length ? Math.min(weeks, prev[prev.length - 1].weekEnd + 1) : 1;
      const end = Math.min(weeks, start + 4);
      return [
        ...prev,
        {
          weekStart: start,
          weekEnd: Math.max(start, end),
          targets: weakPoints.slice(0, 2),
          donors: [],
          mode: 'none' as const,
        },
      ];
    });
  };
  const updateSpecBlock = (i: number, patch: Partial<UiSpecBlock>) =>
    setSpecBlocks((prev) =>
      prev.map((b, j) => {
        if (j !== i) return b;
        const next = { ...b, ...patch };
        // 26.10.2026 было→стало: инвертированный блок (weekStart 8 > weekEnd 3) молча
        // выбросился движком (filter weekStart<=weekEnd) — «показано ≠ применяется».
        // Теперь порядок недель нормализуется в самой правке.
        if (next.weekEnd < next.weekStart) {
          if (patch.weekEnd != null) next.weekStart = next.weekEnd;
          else next.weekEnd = next.weekStart;
        }
        return next;
      }),
    );
  const removeSpecBlock = (i: number) => setSpecBlocks((prev) => prev.filter((_, j) => j !== i));
  const specSchedulePreview = useMemo(() => {
    try {
      if (!specialization || specBlocks.length === 0) return null;
      return buildArmSchedule({
        focusGroup: focusGroup || undefined,
        weakPoints,
        specialization,
        totalWeeks: weeks,
        explicitBlocks: specBlocksToSchedule(specBlocks),
      });
    } catch {
      return null;
    }
  }, [specialization, specBlocks, focusGroup, weakPoints, weeks]);
  // P1-10: тренд чек-инов + номер текущей недели плана (от даты сборки).
  const checkinTrend = useMemo(() => {
    try {
      return checkins.length
        ? armCheckinTrend(checkins, { targetWeightKg: parseFloat(proTargetW) || undefined })
        : null;
    } catch {
      return null;
    }
  }, [checkins, proTargetW]);
  const checkinWeek = useMemo(() => {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('he_arm_plan_built_at') : null;
      // 26.10.2026 было→стало: week1 берётся тем же приоритетом, что и compliance
      // (плановая дата начала → дата сборки → сегодня) — иначе при заданном
      // planStartDate чек-ин подписывался не той неделей плана.
      const week1 = /^\d{4}-\d{2}-\d{2}$/.test(planStartDate)
        ? planStartDate
        : raw && /^\d{4}-\d{2}-\d{2}$/.test(raw)
          ? raw
          : localIsoDate();
      const days = Math.floor(
        (Date.parse(`${localIsoDate()}T00:00:00Z`) - Date.parse(`${week1}T00:00:00Z`)) / 86400000,
      );
      return Math.max(1, Math.min(weeks, Math.floor(days / 7) + 1));
    } catch {
      /* noop */
    }
    return 1;
  }, [weeks, builtPlan, planStartDate]);
  useEffect(() => {
    if (ciWeight !== '') return;
    const last = checkins.find((c) => Number(c.weightKg) > 0);
    if (last?.weightKg) setCiWeight(String(last.weightKg));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkins]);
  // PRO-PLAN: возврат настроек контура из снапшота варианта (не теряются при загрузке).
  // P1-4 было→стало: строковые поля (cocWorking/medleyId/ladderFrom/pumpkinArm/
  // gripImplement/даты) восстанавливались через setter(!!snap[key]) → `'no1'`
  // становился `true`, а даты/веса/ставки прогрессии вообще терялись. Теперь:
  // строки — строкой, числа — String(n), boolean-флаги — отдельным списком.
  // Текущий снимок workMax профиля для stable-callback restore (без смены identity на рендер).
  const profileWorkMaxRef = React.useRef<Record<string, number>>({});
  profileWorkMaxRef.current = profileSnapshot.workMax || {};
  const restoreUiFromSnapshot = React.useCallback((rawSnap: any, opts?: { fallbackWeeks?: number | null }) => {
    // Wave 14: снимок может отсутствовать (импорт/вариант без inputSnapshot) или
    // не содержать части полей — сначала сбрасываем форму к дефолтам, затем
    // применяем значения снимка. Иначе на экране оставались старые цикл/слабые
    // зоны/старты/уровень от предыдущего плана.
    const snap: any = rawSnap && typeof rawSnap === 'object' && !Array.isArray(rawSnap) ? rawSnap : {};
    const fallbackWeeksRaw = Number(opts?.fallbackWeeks);
    const fallbackWeeks =
      Number.isFinite(fallbackWeeksRaw) && fallbackWeeksRaw > 0
        ? Math.max(2, Math.min(52, Math.round(fallbackWeeksRaw)))
        : 8;
    const snapWeeksRaw = Number(snap.weeks);
    const nextWeeks =
      Number.isFinite(snapWeeksRaw) && snapWeeksRaw > 0
        ? Math.max(2, Math.min(52, Math.round(snapWeeksRaw)))
        : fallbackWeeks;
    try {
      setDiscipline('armwrestling');
      setTechnique('balanced');
      setGoal('strength');
      setLevel('intermediate');
      setGripFocus('support');
      setPatternId('');
      setCycId('');
      setWeakPoints([]);
      setPeaks([]);
      setSpecBlocks([]);
      setFocusGroup('');
      setSpecialization(false);
      setCourseIntensity('moderate');
      setProPlatImpl('rolling_thunder');
      setProArm('both');
      setProPara('none');
      setProPainMonitor(null);
      setDiagAcwrDangerMuscles([]);
      setProgStyle('auto');
      setWeeks(8);
      setWeeksInput('8');
      setDaysPerWeek(4);
      setTopCalPrio('A');
      setTopCalSeries('local');
      const str = (key: string, set: (v: string) => void, reset = false) => {
        const v = snap[key];
        if (typeof v === 'string') set(v);
        else if (reset) set('');
      };
      const numStr = (key: string, set: (v: string) => void, opts?: { reset?: boolean; keepZero?: boolean }) => {
        const raw = snap[key];
        const n = Number(raw);
        if (raw != null && raw !== '' && Number.isFinite(n) && (n !== 0 || opts?.keepZero)) set(String(n));
        else if (opts?.reset) set('');
      };
      // 26.10.2026 было→стало: восстановление теряло сплит/хват — после
      // «📥 Загрузить» повторная сборка уходила от сохранённого варианта.
      if (snap.patternId) setPatternId(String(snap.patternId));
      if (snap.gripFocus) setGripFocus(String(snap.gripFocus) as any);
      // Текстовые/флаговые ключи снапшота — до «визуальных» восстановлений:
      // строки остаются строками (`'no1'` не превращается в `true`).
      str('cocWorking', setCycCoc, true);
      str('medleyId', setCycMedley, true);
      str('ladderFrom', setTopLadder, true);
      str('pumpkinArm', setCycPumpkin, true);
      str('calPriority', setTopCalPrio);
      str('calSeries', setTopCalSeries);
      setTopGripPhase(typeof snap.gripPhase === 'string' && snap.gripPhase ? snap.gripPhase : 'auto');
      // TOP-матчап/CNS/кросс-мезо: восстанавливаем из ключей ArmBuilderInput.
      setTopOpp(typeof snap.oppStyle === 'string' && snap.oppStyle ? snap.oppStyle : 'unknown');
      setTopOppHand(typeof snap.oppHand === 'string' && snap.oppHand ? snap.oppHand : 'unknown');
      numStr('weightDeltaKg', setTopWD, { reset: true });
      numStr('heavyGripThisWeek', setTopHeavy, { reset: true, keepZero: true });
      numStr('hoursSinceHeavyPull', setTopPullH, { reset: true });
      setTopContinuity(!!snap.previousPlan);
      setStrictDays(snap.strictDays === true);
      // Жёлтая готовность: старые снапшоты без поля — как раньше (вкл).
      setReadinessAutoApply(snap.readinessAutoApply !== false);
      setMevFloorZeroMuscles(
        Array.isArray(snap.mevFloorZeroMuscles)
          ? snap.mevFloorZeroMuscles
              .map((t: unknown) => String(t))
              .filter((t: string) => ARM_MUSCLES.includes(t as any))
          : [],
      );
      if (snap.gripImplement) setProPlatImpl(String(snap.gripImplement) as any);
      if (snap.arm === 'left' || snap.arm === 'right' || snap.arm === 'both') setProArm(snap.arm);
      if (snap.paraClass) setProPara(String(snap.paraClass) as WafParaClass);
      // Волна 20: данные хаба из снапшота — болевой монитор и per-muscle ACWR danger.
      setProPainMonitor(
        snap.painMonitor && typeof snap.painMonitor === 'object' && !Array.isArray(snap.painMonitor)
          ? (snap.painMonitor as ArmPainMonitorInput)
          : null,
      );
      setDiagAcwrDangerMuscles(normalizeArmAcwrDanger(snap.acwrDangerMuscles));
      // 2026-12: спарринг — тоже вход плана; без restore терялся при reload/варианте.
      const sparSnap = snap.sparring && typeof snap.sparring === 'object' ? (snap.sparring as any) : null;
      const sparPct = Number(sparSnap?.intensityPct);
      setProSpar(sparSnap && (sparPct === 70 || sparPct === 90 || sparPct === 100) ? String(sparPct) : 'off');
      const sparDelta = Number(sparSnap?.partnerDeltaKg);
      setProSparDelta(
        sparSnap && sparSnap.partnerDeltaKg != null && Number.isFinite(sparDelta) ? String(sparDelta) : '0',
      );
      // Даты/веса/ставки, которые реально уходят в buildArmPlan: без них
      // «повторная сборка из варианта» теряла старт, L/R и прогрессию.
      str('planStartWeek', setPlanStartDate, true);
      str('competitionDateIso', setProDate, true);
      numStr('bodyWeightKg', setProBw, { reset: true });
      numStr('ageYears', setProAge, { reset: true });
      numStr('leftKg', setProLeft, { reset: true });
      numStr('rightKg', setProRight, { reset: true });
      numStr('targetWeightKg', setProTargetW, { reset: true });
      numStr('flatPyramidWeightKg', setCycFlatW, { reset: true });
      numStr('larrattStepKg', setCycStep, { reset: true });
      numStr('hookCapSets', setCycHookCap, { reset: true });
      numStr('cyclePctPerWeek', setCycPct, { reset: true, keepZero: true });
      numStr('mesoRatePct', setCycMeso, { reset: true, keepZero: true });
      numStr('correctionPct', setCycCorr, { reset: true, keepZero: true });
      numStr('ladderValue', setTopLadderVal, { reset: true });
      numStr('explosivePct', setTopExpl, { reset: true });
      numStr('gripWeek', setTopGripWeek, { reset: true });
      // Возврат к нагрузке: сырые «Боль»/«Безболевых дней» — иначе после reload
      // caps не пересобираются (производный returnToLoad терялся).
      numStr('returnToLoadDays', setProClearDays, { reset: true, keepZero: true });
      numStr('returnToLoadPain', setProPain, { reset: true, keepZero: true });
      // PED: доз нет в снапшоте → раздел был выключен при сборке (P0-2).
      const doses: Record<string, number> = {};
      if (snap.pedDoses && typeof snap.pedDoses === 'object') {
        for (const [k, v] of Object.entries(snap.pedDoses as Record<string, unknown>)) {
          const n = Number(v);
          if (Number.isFinite(n) && n > 0) doses[k] = n;
        }
      }
      setPedDoses(doses);
      setShowPed(Object.keys(doses).length > 0);
      if (snap.courseIntensity) setCourseIntensity(String(snap.courseIntensity) as any);
      // Boolean-флаги — отдельным списком, значение ровно из снапшота.
      for (const [key, setter] of [
        ['legsAnchor', setLegsAnchor],
        ['rotationMode', setRotMode],
        ['intensityTechniques', setIntensityT],
        ['cycleConsent', setCycConsent],
        ['supermatch', setProSupermatch],
        ['strapExpected', setProStrap],
        ['rfd', setTopRfd],
        ['gripAuto', setTopGripAuto],
        ['contestSim', setTopSim],
        ['rpeParity', setCycRpe],
        ['flatPyramid', setCycFlat],
        ['bloodflow', setCycBlood],
        ['neverFail', setCycNever],
        ['heavySingles', setCycSingles],
        ['brzenkMode', setCycBrzenk],
        ['akimovHook', setCycAkimov],
        ['compPeriod', setCycComp],
        ['forMode', setCycFor],
      ] as Array<[string, (v: boolean) => void]>) {
        setter(snap[key] === true);
      }
      const forSpec =
        typeof snap.forSpecialization === 'string' &&
        ['crush', 'support', 'pinch', 'open', 'wrist'].includes(snap.forSpecialization)
          ? snap.forSpecialization
          : 'support';
      setCycForSpec(forSpec);
      // Ось humerus-2026 — тем же правилом (нет axisCheck = ось выключена).
      const ax = snap.axisCheck && typeof snap.axisCheck === 'object' ? (snap.axisCheck as any) : null;
      setCycAxisOn(!!ax);
      setAxTrunk(!!ax?.trunkRotatedTowardAttack);
      setAxMisalign(ax?.wristElbowShoulderAligned === false);
      setAxBehind(!!ax?.wristBehindShoulder);
      setAxDorsal(!!ax?.wristExtendedDorsally);
      setAxCold(!!ax?.coldNoWarmup);
      setAxWarm(ax?.coldNoWarmup === true && snap.warmupDone === true);
      setAxDefense(!!ax?.fightingFromDefense);
      setAxSideMax(!!ax?.sideMaxAttempt);
      // Пустой снапшот фокуса = специализация без фокус-мышцы (не тащим прошлую).
      setFocusGroup(typeof snap.focusGroup === 'string' ? snap.focusGroup : '');
      setSpecialization(!!snap.specialization);
      if (snap.discipline) setDiscipline(String(snap.discipline));
      if (snap.technique) setTechnique(String(snap.technique));
      if (snap.goal) setGoal(String(snap.goal));
      if (snap.level && (LEVELS as readonly string[]).includes(String(snap.level))) setLevel(String(snap.level));
      // Аудит 2026-11: калибровка/тестовая неделя — часть входа плана.
      setCalPending(snap.calibrationPending === true);
      setTestEvery(Number(snap.testWeekEvery) > 0 ? String(snap.testWeekEvery) : '');
      setCovPrio(snap.coveragePriority === true);
      setBicepsEmph(snap.bicepsEmphasis === true);
      // Wave 14 (review): weeks и weeksInput синхронизируем вместе — иначе после
      // restore последующий useEffect([weeks]) не срабатывал (то же число) и в
      // поле оставался старый ввод (например «99» → clamp к 52 при пересборке).
      setWeeks(nextWeeks);
      setWeeksInput(String(nextWeeks));
      if (Number(snap.daysPerWeek) > 0) setDaysPerWeek(Math.max(2, Math.min(6, Math.round(Number(snap.daysPerWeek)))));
      if (snap.progressionStyle) setProgStyle(String(snap.progressionStyle));
      if (Array.isArray(snap.peaks)) {
        const maxW = Math.max(1, Number(snap.weeks) || 52);
        setPeaks(
          snap.peaks
            .filter((p: any) => p && Number(p.week) >= 1 && Number(p.week) <= maxW)
            .map((p: any) => ({
              week: Math.round(Number(p.week)),
              priority: (['A', 'B', 'C'].includes(String(p.priority)) ? String(p.priority) : 'B') as 'A' | 'B' | 'C',
              ...(p.name ? { name: String(p.name) } : {}),
            })),
        );
      }
      if (Array.isArray(snap.specializationSchedule)) {
        setSpecBlocks(
          snap.specializationSchedule
            .filter((b: any) => b && Array.isArray(b.targets))
            .slice(0, 4)
            .map((b: any) => ({
              weekStart: Math.max(1, Math.round(Number(b.weekStart) || 1)),
              weekEnd: Math.max(1, Math.round(Number(b.weekEnd) || 1)),
              targets: (b.targets || []).slice(0, 2).map((t: unknown) => String(t)),
              donors: Array.isArray(b.tradeoff?.donorMuscles)
                ? b.tradeoff.donorMuscles.slice(0, 2).map((t: unknown) => String(t))
                : [],
              mode:
                b.tradeoff?.mode === 'reduce_direct_to_floor' ||
                b.tradeoff?.mode === 'remove_direct_when_indirect_covers_floor'
                  ? b.tradeoff.mode
                  : 'none',
            })),
        );
      }
      if (snap.cycleId) setCycId(String(snap.cycleId));
      if (Array.isArray(snap.weakPoints))
        setWeakPoints(
          snap.weakPoints.map((t: unknown) => String(t)).filter((t: string) => ARM_MUSCLES.includes(t as any)),
        );
      // 2026-12: restore терял workMax и бенчмарки — после reload/загрузки варианта
      // пересборка шла без введённых максимумов. Заменяем/чистим прошлые значения.
      const wmSnap =
        snap.workMax && typeof snap.workMax === 'object' ? (snap.workMax as Record<string, unknown>) : null;
      const nextWorkMax: Record<string, string> = {};
      if (wmSnap) {
        for (const [k, v] of Object.entries(wmSnap)) {
          const n = Number(v);
          if (Number.isFinite(n) && n > 0 && isArmWorkMaxKey(k)) nextWorkMax[k] = String(n);
        }
      }
      // Волна 20 (review): per-exercise веса лежат в snap.workMaxByExercise (в workMax
      // их нет — armWorkMaxOnly их отфильтровывает). Восстанавливаем, иначе профиль-
      // ключи ниже стирались и max по exerciseId молча терялся после reload/варианта.
      const wmExSnap =
        snap.workMaxByExercise && typeof snap.workMaxByExercise === 'object'
          ? (snap.workMaxByExercise as Record<string, unknown>)
          : null;
      if (wmExSnap) {
        const exIds = new Set((ARM_EXERCISES as any[]).map((e) => String(e.id)));
        for (const [k, v] of Object.entries(wmExSnap)) {
          const n = Number(v);
          if (Number.isFinite(n) && n > 0 && exIds.has(k)) nextWorkMax[k] = String(n);
        }
      }
      // 2026-12: явная очистка workMax переживает variant/reload. Старые снапшоты
      // без clearedWorkMax: ключ профиля, которого нет в workMax снапшота, тоже
      // считаем очищенным — иначе профиль воскрешает удалённый максимум.
      if (Array.isArray(snap.clearedWorkMax)) {
        for (const raw of snap.clearedWorkMax) {
          const k = String(raw);
          if (isArmWorkMaxKey(k)) nextWorkMax[k] = '';
        }
      }
      for (const k of Object.keys(profileWorkMaxRef.current)) {
        // Только ARM-мышцы/алиасы: exercise-id ключи профиля в snap.workMax не входят
        // (они восстановлены из workMaxByExercise выше) — иначе чистка их стирала.
        if (!isArmWorkMaxKey(k)) continue;
        if (!wmSnap || !Object.prototype.hasOwnProperty.call(wmSnap, k)) nextWorkMax[k] = '';
      }
      setWorkMaxEdit(nextWorkMax);
      const benchSnap = snap.bench && typeof snap.bench === 'object' ? (snap.bench as Record<string, unknown>) : null;
      const restoreBench = (key: string, set: (v: string) => void, keepZero = false) => {
        const raw = benchSnap?.[key];
        const n = Number(raw);
        if (raw != null && raw !== '' && Number.isFinite(n) && (n !== 0 || keepZero)) set(String(n));
        else set('');
      };
      restoreBench('rtKg', setProBenchRt);
      restoreBench('axleKg', setProBenchAxle);
      restoreBench('pinchKg', setProBenchPinch);
      restoreBench('hubKg', setProBenchHub);
      restoreBench('wristCurlLb', setProBenchWristLb);
      restoreBench('pronHoldSec', setProBenchPron);
      restoreBench('sideKg', setProBenchSide);
      restoreBench('cupHoldSec', setProBenchCupHold);
      restoreBench('cocLevel', setProBenchCoc, true);
      const medSnap = Array.isArray(snap.medleyAttempts) ? (snap.medleyAttempts as any[]) : [];
      const nextMedKg = ['', '', ''];
      const nextMedOk = [true, true, true];
      for (const a of medSnap) {
        if (!a || typeof a !== 'object') continue;
        const idx = Number((a as any).eventIdx);
        if (!Number.isInteger(idx) || idx < 0 || idx >= nextMedKg.length) continue;
        const w = Number((a as any).weightKg);
        if (Number.isFinite(w) && w > 0) nextMedKg[idx] = String(w);
        nextMedOk[idx] = (a as any).success !== false;
      }
      setMedAttKg(nextMedKg);
      setMedAttOk(nextMedOk);
      // Калибровочная форма: берём последний замер из снапшота, иначе дефолты.
      const calSnap =
        Array.isArray(snap.calibration) && snap.calibration.length
          ? (snap.calibration[snap.calibration.length - 1] as any)
          : null;
      if (calSnap && typeof calSnap === 'object') {
        const calWeight = Number(calSnap.weightKg);
        const calRepsN = Number(calSnap.reps);
        const calRirN = Number(calSnap.rir);
        const calHoldN = Number(calSnap.holdSec);
        const calCocN = Number(calSnap.cocLevel);
        setCalEx((typeof calSnap.exercise === 'string' ? calSnap.exercise : 'wrist_curl') as ArmCalibrationExercise);
        setCalW(Number.isFinite(calWeight) && calWeight > 0 ? String(calWeight) : '');
        setCalReps(Number.isFinite(calRepsN) && calRepsN > 0 ? String(calRepsN) : '6');
        setCalRir(calSnap.rir != null && Number.isFinite(calRirN) ? String(calRirN) : '2');
        setCalHold(Number.isFinite(calHoldN) && calHoldN > 0 ? String(calHoldN) : '15');
        setCalCoc(calSnap.cocLevel != null && Number.isFinite(calCocN) ? String(calCocN) : '2');
      } else {
        setCalEx('wrist_curl');
        setCalW('');
        setCalReps('6');
        setCalRir('2');
        setCalHold('15');
        setCalCoc('2');
      }
      // sRPE — дневник (не вход плана), proElbow — вход (elbowPain или diary).
      setProSrpe('');
      let elbowSnap = '';
      if (snap.elbowPain != null && snap.elbowPain !== '') {
        const ep = Number(snap.elbowPain);
        if (Number.isFinite(ep) && ep > 0) elbowSnap = String(ep);
      } else if (Array.isArray(snap.diary)) {
        for (let i = snap.diary.length - 1; i >= 0; i--) {
          const d = snap.diary[i] as any;
          if (d && d.elbowPain != null && d.elbowPain !== '') {
            const ep = Number(d.elbowPain);
            if (Number.isFinite(ep) && ep > 0) {
              elbowSnap = String(ep);
              break;
            }
          }
        }
      }
      setProElbow(elbowSnap);
    } catch {
      /* тихо */
    }
  }, []);

  // 28.11.2026 (review): восстановленный после reload план поднимал только builtPlan —
  // на шаге «Параметры» стояли дефолты, и повторная сборка молча строила ДРУГОЙ план.
  // Один раз на монтирование восстанавливаем и форму из inputSnapshot.
  const restoredFormRef = React.useRef(false);
  React.useEffect(() => {
    if (restoredFormRef.current) return;
    restoredFormRef.current = true;
    const snap = builtPlan?.inputSnapshot;
    if (snap && typeof snap === 'object') {
      try {
        restoreUiFromSnapshot(snap, {
          fallbackWeeks: Array.isArray((builtPlan as any)?.weeks) ? (builtPlan as any).weeks.length : null,
        });
      } catch {
        /* битый снапшот не должен ломать экран */
      }
    }
  }, [builtPlan, restoreUiFromSnapshot]);

  // Wave 15: одиночная сборка плана тоже уходит в Worker (как у BB) — в jsdom/
  // старом WebView остаётся синхронный путь (isArmBuildWorkerSupported=false).
  const [buildingPlan, setBuildingPlan] = useState(false);
  const buildSeqRef = React.useRef(0);
  React.useEffect(() => {
    try {
      if (isArmBuildWorkerSupported()) prewarmArmBuildWorker();
    } catch {
      /* старый WebView: sync-fallback */
    }
    return () => {
      buildSeqRef.current++;
    };
  }, []);

  const handleBuild = () => {
    // P0-1: нормализуем «Недель» при сборке — в процессе набора поле может
    // содержать ещё невалидную строку, а план должен получить число.
    const weeksParsed = parseInt(weeksInput, 10);
    const weeksSafe = Number.isFinite(weeksParsed) ? Math.max(2, Math.min(52, weeksParsed)) : weeks;
    if (weeksSafe !== weeks) setWeeks(weeksSafe);
    if (weeksInput !== String(weeksSafe)) setWeeksInput(String(weeksSafe));
    const pid = patternId || best?.id || ARM_SPLIT_PATTERNS[0].id;
    try {
      const recoveryBase: any = {
        bodyFat: profileSnapshot.bodyFat,
        leanMass: profileSnapshot.leanMass,
        hrvMs: profileSnapshot.hrvMs,
        sleepHours: profileSnapshot.sleepHours,
        stressLevel: profileSnapshot.stressLevel,
        profileWeight: profileSnapshot.bodyWeightKg,
        profileAge: profileSnapshot.ageYears,
      };
      // Волна 20: свежие носимые (при согласии ARM) перекрывают ручной сон/HRV в
      // recovery-входе билдера; стресс и незаполненные поля остаются ручными.
      const recovery: any = armReadinessWearable
        ? mergeWearableIntoArmReadiness(recoveryBase, armReadinessWearable)
        : recoveryBase;
      const profilePatch = armBuilderProfilePatch(profileSnapshot);
      // 26.10.2026: sex приходит из профиля (адаптер) — до этого UI читал
      // profile.personal.sex (undefined всегда), женщине строился мужской
      // весовой класс/%WR/темп сгонки. Вход билдера тоже получает sex.
      const sex = profileSnapshot.sex;
      // Кросс-мезо: прошлый план другой дисциплины/старше 120 дней не должен
      // подменять веса; причина пропуска честно едет в flash (аудит 2026-12).
      const continuity = topContinuity
        ? (() => {
            try {
              return armContinuityPlan({
                raw: localStorage.getItem('he_arm_last_plan'),
                discipline: discipline as string,
                builtAt: localStorage.getItem('he_arm_plan_built_at'),
              });
            } catch {
              return { plan: null, reason: 'empty' as const };
            }
          })()
        : null;
      const continuityNote =
        continuity?.reason === 'discipline'
          ? armL(' · кросс-мезо пропущен: прошлый план другой дисциплины')
          : continuity?.reason === 'age'
            ? armL(' · кросс-мезо пропущен: прошлый план старше 120 дней')
            : '';
      const cutSnapIn: any =
        builtPlan?.inputSnapshot && typeof builtPlan.inputSnapshot === 'object' ? builtPlan.inputSnapshot : null;
      const buildInput: any = {
        discipline: discipline as any,
        patternId: pid,
        level,
        goal: goal as any,
        technique: technique as any,
        weeks: weeksSafe,
        daysPerWeek,
        sex,
        gripFocus: gripFocus as any,
        // P2: снаряд платформы реально влияет на пул хвата (только армлифтинг).
        gripImplement: (discipline as string) === 'armlifting' ? (proPlatImpl as any) : undefined,
        // PRO-PLAN: стиль прогрессии / старты в плане / база-якорь (пусто = как раньше).
        progressionStyle: progStyle !== 'auto' ? (progStyle as any) : undefined,
        peaks: peaks.length ? peaks : undefined,
        planStartWeek: isIsoDate(planStartDate) ? planStartDate : localIsoDate(),
        legsAnchor: legsAnchor || undefined,
        rotationMode: rotMode || undefined,
        intensityTechniques: intensityT || undefined,
        ...(strictDays ? { strictDays: true } : {}),
        readinessAutoApply,
        returnToLoad: returnToLoadInput,
        ...({
          returnToLoadDays: hasReturnToLoadInput ? proClearDaysNum : undefined,
          returnToLoadPain: proPain.trim() !== '' && Number.isFinite(Number(proPain)) ? Number(proPain) : undefined,
        } as any),
        mevFloorZeroMuscles: mevFloorZeroMuscles.length ? mevFloorZeroMuscles : undefined,
        checkins: checkins.length ? checkins : undefined,
        readinessStatus:
          pro7Readiness?.status === 'red' || pro7Readiness?.status === 'yellow' || pro7Readiness?.status === 'green'
            ? pro7Readiness.status
            : undefined,
        // 26.10.2026 (§8 п.1): ER:IR risk из диагностики → приоритет shoulder_stab
        shoulderPriority: diagShoulderRisk || undefined,
        // Волна 20: данные хаба/факта реально доезжают до билдера.
        painMonitor: proPainMonitor || undefined,
        acwrDangerMuscles: diagAcwrDangerMuscles.length ? diagAcwrDangerMuscles : undefined,
        acwrRatio: pro7AcwrSafeRatio,
        adaptiveTaper: true,
        mevCalibration: mevCalibration ?? undefined,
        ...(Object.keys(workMaxByExercise).length ? { workMaxByExercise } : {}),
        ...profilePatch,
        weakPoints,
        // P1-3 было→стало: фокус-мышца даёт ×1.3 только вместе с включённой
        // специализацией; иначе движок «специализировал» план без согласия.
        focusGroup: specialization ? focusGroup || undefined : undefined,
        specialization,
        // P0-3: явные блоки специализации (цели/доноры по неделям) — только когда заданы.
        specializationSchedule: specialization && specBlocks.length ? specBlocksToSchedule(specBlocks) : undefined,
        workMax: armWorkMax,
        // BB parity: лабораторный множитель MRV/предупреждения и питание из data-link.
        labMrvMultiplier: labAdjust.mrvMultiplier,
        labWarnings: labAdjust.warnings,
        ...profileNutritionInputs,
        // Аудит 2026-11: калибровочная неделя 1 и тестовая неделя каждые N нед.
        calibrationPending: calPending || undefined,
        // Волна 21 (P1 10a): калибровка из сохранённого снапшота — часть входа
        // одиночной сборки, как и годовой (иначе пересборка теряла workMax-патч).
        calibration: snapshotCalibration || undefined,
        testWeekEvery: parseFloat(testEvery) > 0 ? parseFloat(testEvery) : undefined,
        // Аудит 2026-11: +1 упражнение к лимиту сессии для частоты 2×/нед.
        coveragePriority: covPrio || undefined,
        bicepsEmphasis: bicepsEmph || undefined,
        // P0-2 было→стало: при выключенном разделе PED дозы/интенсивность не уходят
        // в сборку (саммари честно пишет «Выкл»), а не меняют план скрытно.
        pedDoses: showPed && Object.keys(pedDoses).length ? pedDoses : undefined,
        courseIntensity: showPed ? courseIntensity : undefined,
        bodyFat: recovery.bodyFat,
        leanMass: recovery.leanMass,
        hrvMs: recovery.hrvMs,
        sleepHours: recovery.sleepHours,
        stressLevel: recovery.stressLevel,
        // PRO A–J (пустые строки = не задано; вес/возраст добираются из профиля)
        bodyWeightKg:
          parseFloat(proBw) > 0
            ? parseFloat(proBw)
            : ((recovery as any).bodyWeightKg ?? (recovery as any).profileWeight),
        ageYears: parseFloat(proAge) > 0 ? parseFloat(proAge) : (recovery as any).profileAge,
        arm: (proArm === 'left' || proArm === 'right' ? proArm : 'both') as any,
        leftKg: parseFloat(proLeft) > 0 ? parseFloat(proLeft) : undefined,
        rightKg: parseFloat(proRight) > 0 ? parseFloat(proRight) : undefined,
        competitionDateIso: proDate || undefined,
        targetWeightKg: parseFloat(proTargetW) > 0 ? parseFloat(proTargetW) : undefined,
        // P2: safety-поля сгонки из сохранённого снимка (отдельных полей формы нет) —
        // пересборка плана их сохраняет, превью и билдер видят одинаковый вход.
        ...(cutSnapIn && Array.isArray(cutSnapIn.weightCutMethods)
          ? { weightCutMethods: cutSnapIn.weightCutMethods.map((x: unknown) => String(x)) }
          : {}),
        ...(cutSnapIn && typeof cutSnapIn.weightCutSupervised === 'boolean'
          ? { weightCutSupervised: cutSnapIn.weightCutSupervised }
          : {}),
        ...(cutSnapIn && typeof cutSnapIn.weightCutGuardianConsent === 'boolean'
          ? { weightCutGuardianConsent: cutSnapIn.weightCutGuardianConsent }
          : {}),
        supermatch: proSupermatch || undefined,
        strapExpected: proStrap || undefined,
        // Wave-1 Э1.5: Para реально доезжает до плана (иначе был write-only вход).
        paraClass: proPara !== 'none' ? proPara : undefined,
        sparring:
          proSpar === 'off'
            ? undefined
            : { intensityPct: Number(proSpar) as any, partnerDeltaKg: parseFloat(proSparDelta) || 0 },
        elbowPain: parseFloat(proElbow) > 0 ? parseFloat(proElbow) : undefined,
        // P0-1: живой sRPE-дневник + ручные сигналы (ACWR/CNS/боль работают в сборке).
        diary: buildArmDiaryInput(proSrpe, proElbow),
        // P0-1: факт дневника для per-muscle кросс-мезо ставки (используется с previousPlan).
        diarySessions: diarySessions.length ? (diarySessions as any) : undefined,
        bench: benchInput,
        // TOP T1–T8 (не задано = выключено, план как раньше)
        oppStyle: topOpp !== 'unknown' ? topOpp : undefined,
        oppHand: topOppHand !== 'unknown' ? topOppHand : undefined,
        weightDeltaKg: parseFloat(topWD) !== 0 && Number.isFinite(parseFloat(topWD)) ? parseFloat(topWD) : undefined,
        rfd: topRfd || undefined,
        explosivePct: parseFloat(topExpl) > 0 ? parseFloat(topExpl) : undefined,
        gripAuto: topGripAuto || undefined,
        gripWeek: parseInt(topGripWeek) > 0 ? parseInt(topGripWeek) : undefined,
        gripPhase: topGripPhase !== 'auto' ? topGripPhase : undefined,
        ladderFrom: topLadder || undefined,
        ladderValue: parseFloat(topLadderVal) > 0 ? parseFloat(topLadderVal) : undefined,
        contestSim: topSim || undefined,
        // CYCLES (пусто/выкл = дефолтный путь, план как раньше)
        cycleId: cycId || undefined,
        cycleConsent: cycConsent || undefined,
        correctionPct: parseFloat(cycCorr) >= 0 && parseFloat(cycCorr) <= 5 ? parseFloat(cycCorr) : undefined,
        // PRO-5: раздельные ставки (приоритет над legacy-коррекцией) + RPE/синглы/hook-кап
        cyclePctPerWeek: parseFloat(cycPct) >= 0 && parseFloat(cycPct) <= 5 ? parseFloat(cycPct) : undefined,
        mesoRatePct: parseFloat(cycMeso) >= 0 && parseFloat(cycMeso) <= 5 ? parseFloat(cycMeso) : undefined,
        rpeParity: cycRpe || undefined,
        larrattStepKg: cycSingles && parseFloat(cycStep) > 0 ? parseFloat(cycStep) : undefined,
        hookCapSets: parseFloat(cycHookCap) > 0 ? parseFloat(cycHookCap) : undefined,
        cocWorking: cycCoc || undefined,
        flatPyramid: cycFlat || undefined,
        // 26.10.2026 было→стало: стартовый вес пирамиды брался из поля «Результат
        // (кг/с)» лестницы — одно поле на два смысла, «25 с» давало пирамиду 25 кг.
        flatPyramidWeightKg: cycFlat && parseFloat(cycFlatW) > 0 ? parseFloat(cycFlatW) : undefined,
        bloodflow: cycBlood || undefined,
        neverFail: cycNever || undefined,
        heavySingles: cycSingles || undefined,
        pumpkinArm: (cycPumpkin === 'left' || cycPumpkin === 'right' ? cycPumpkin : undefined) as any,
        brzenkMode: cycBrzenk || undefined,
        akimovHook: cycAkimov || undefined,
        compPeriod: cycAkimov && cycComp ? true : undefined,
        medleyId: cycMedley || undefined,
        forMode: cycFor || undefined,
        forSpecialization: cycFor ? (cycForSpec as any) : undefined,
        // R8: ось и попытки — только при явном вводе, иначе движок их не видит
        axisCheck: cycAxisOn
          ? {
              ...(axTrunk ? { trunkRotatedTowardAttack: true } : {}),
              ...(axMisalign ? { wristElbowShoulderAligned: false } : {}),
              ...(axBehind ? { wristBehindShoulder: true } : {}),
              ...(axDorsal ? { wristExtendedDorsally: true } : {}),
              ...(axCold ? { coldNoWarmup: true } : {}),
              ...(axDefense ? { fightingFromDefense: true } : {}),
              ...(axSideMax ? { sideMaxAttempt: true } : {}),
            }
          : undefined,
        // PRO-5: разминка выполнена (только при явном флажке; иначе warmup-gate требует блок)
        warmupDone: cycAxisOn && axCold && axWarm ? true : undefined,
        medleyAttempts: cycMedley
          ? medAttKg
              .map((kg, i) => ({ eventIdx: i, weightKg: parseFloat(kg) || 0, success: medAttOk[i] !== false }))
              .filter((a) => a.weightKg > 0)
          : undefined,
        tableSession: (discipline as string) === 'armwrestling' ? true : undefined,
        tendonFuel: (discipline as string) === 'armwrestling' ? true : undefined,
        calStartIso: proDate || undefined,
        calPriority: topCalPrio,
        calSeries: topCalSeries,
        cnsCheck: topHeavy !== '' || topPullH !== '' ? true : undefined,
        heavyGripThisWeek: parseInt(topHeavy) >= 0 ? parseInt(topHeavy) : undefined,
        hoursSinceHeavyPull: parseFloat(topPullH) > 0 ? parseFloat(topPullH) : undefined,
        previousPlan: topContinuity ? loadArmContinuityPlan(discipline as string) : undefined,
        bouts: readStoredArmBouts(),
      };
      const applyBuiltPlan = (rawPlan: any) => {
        let plan: any = rawPlan;
        plan = finalizeArmPlan(plan, { level });
        // Волна 20/21: инъекции видят тот же итоговый максимум, что и билдер
        // (бенчи → workMax → калибровка из снапшота в пустые ключи).
        const injectionWorkMax = effectiveArmWorkMax({
          workMax: armWorkMax,
          bench: benchInput,
          calibration: (rawPlan?.inputSnapshot as any)?.calibration ?? snapshotCalibration,
        });
        // PRO инъекция 12 мёртвых точек (если пришли из хаба) — parity с TA
        try {
          const toInject: ArmWeakPoint[] = diagWeakPoints.length
            ? diagWeakPoints
            : (() => {
                try {
                  const raw = armHealthGet('he_arm_last_weakpoints');
                  if (raw) {
                    const arr = JSON.parse(raw);
                    if (Array.isArray(arr) && arr.length) return arr as ArmWeakPoint[];
                  }
                } catch {
                  /* битый JSON в хранилище — считаем, что мёртвых точек нет */
                }
                return [];
              })();
          if (toInject.length) {
            // доза из диагностики (нет ключей — базовый путь)
            const doseOpts: {
              causes?: Record<string, any>;
              rankedIds?: Record<string, string[]>;
              tendonOverload?: boolean;
              waveWeek?: number;
              specSets?: Record<string, Record<number, number>>;
              dayMap?: Record<string, string>;
            } = {};
            try {
              const cRaw = armHealthGet('he_arm_last_causes');
              const rRaw = armHealthGet('he_arm_last_rankedids');
              if (cRaw) {
                const c = JSON.parse(cRaw);
                if (c && typeof c === 'object') doseOpts.causes = c;
              }
              if (rRaw) {
                const r = JSON.parse(rRaw);
                if (r && typeof r === 'object') doseOpts.rankedIds = r;
              }
              // D5 PRO-2: v2-флаги моста (валидация; мусор — тихо без флага)
              try {
                if (armHealthGet('he_arm_last_tendon') === '1') doseOpts.tendonOverload = true;
                const wRaw = armHealthGet('he_arm_last_wave');
                const w = wRaw != null ? Math.round(Number(wRaw)) : NaN;
                if (Number.isFinite(w) && w >= 1 && w <= 3) doseOpts.waveWeek = w;
              } catch {
                /* флаги дозы (tendon/wave) — необязательные: без них базовый путь дозы */
              }
              // Аудит 2026-10 раунд-2: спец-блок хаба (сеты по неделям блока + dayMap) —
              // было write-only, теперь применяется в инъекции ниже.
              try {
                const sRaw = armHealthGet('he_arm_last_spec_sets');
                if (sRaw) {
                  const s = JSON.parse(sRaw);
                  if (s && typeof s === 'object') doseOpts.specSets = s;
                }
                const dRaw = armHealthGet('he_arm_last_daymap');
                if (dRaw) {
                  const dm = JSON.parse(dRaw);
                  if (dm && typeof dm === 'object') doseOpts.dayMap = dm;
                }
              } catch {
                /* spec_sets/daymap — необязательные: битый JSON игнорируем */
              }
            } catch {
              /* доза из хранилища — best-effort: без ключей инъекция идёт базовым путём */
            }
            // PRO-PLAN: инъекция во ВСЕ недели плана (не только первую) — коррекция
            // сопровождает весь мезоцикл, а не исчезает с 1-й недели. Делод-скип и
            // per-day dedup остаются в движке.
            const specByPlanWeek = specTargetSetsByPlanWeek(doseOpts.specSets, plan, toInject as ArmWeakPoint[]);
            const inj = injectArmCorrections(plan, toInject as ArmWeakPoint[], {
              level,
              workMax: injectionWorkMax,
              weekIdxs: (plan.weeks || []).map((_: any, i: number) => i),
              ...doseOpts,
              ...(Object.keys(specByPlanWeek).length ? { targetSetsByWeek: specByPlanWeek } : {}),
              ...(doseOpts.dayMap ? { dayMap: doseOpts.dayMap } : {}),
            });
            plan = inj.plan;
            if (inj.injected > 0)
              plan.rationale = [...(plan.rationale || []), `Инъекция мёртвых точек: ${inj.notes.join(' · ')}`];
          }
        } catch {
          /* инъекция мёртвых точек — best-effort: сбой не должен ломать сборку плана */
        }
        // PRO-5 real: волна хват-коррекций армлифтинга — ТОЛЬКО дисциплина armlifting
        try {
          if ((discipline as string) === 'armlifting' && armliftCorrections.items.length) {
            const allWeekIdxs = (plan.weeks || []).map((_: any, i: number) => i);
            const inj = armliftCorrections.spec.length
              ? applyArmliftSpecWave(plan, armliftCorrections.spec, armliftCorrections.items, {
                  level,
                  workMax: injectionWorkMax,
                  weekIdxs: allWeekIdxs,
                  weakArmNote: (armliftCorrections as any).weakArmNote,
                  orderNote: (armliftCorrections as any).orderNote,
                })
              : injectArmliftCorrections(plan, armliftCorrections.items, {
                  level,
                  workMax: injectionWorkMax,
                  weekIdxs: allWeekIdxs,
                  weakArmNote: (armliftCorrections as any).weakArmNote,
                  orderNote: (armliftCorrections as any).orderNote,
                });
            plan = inj.plan;
            if (inj.injected > 0 || inj.notes.length) {
              plan.rationale = [...(plan.rationale || []), `Армлифтинг-коррекции: ${inj.notes.join(' · ')}`];
            }
            const cp = (armliftCorrections as any).completeness as { pct: number; missing: string[] } | undefined;
            if (cp && typeof cp.pct === 'number') {
              const tag =
                cp.pct < 100
                  ? ` · полнота ${cp.pct}% — довбей: ${cp.missing?.join(', ') || ''}`
                  : ` · полнота ${cp.pct}%`;
              plan.rationale = [...(plan.rationale || []), `Диагностика полнота:${tag}`];
            }
          }
        } catch {
          /* инъекция хват-коррекций — best-effort: сбой не должен ломать сборку плана */
        }
        // 2026-12 P1: инъекции (weak-point/armlifting) добавляют сеты после
        // билдера — caps возврата к нагрузке применяем повторно (идемпотентно),
        // чтобы инъецированные тяжёлые веса/длинные холды тоже были под потолком.
        if (returnToLoadInput) applyArmReturnToLoadCapsToPlan(plan, returnToLoadInput);
        // 2026-12: явная очистка workMax в снапшоте — restore не воскресит профиль.
        try {
          const clearedWorkMax = Object.keys(workMaxEdit).filter(
            (k) => String(workMaxEdit[k] ?? '').trim() === '' && isArmWorkMaxKey(k),
          );
          plan.inputSnapshot = {
            ...(plan.inputSnapshot && typeof plan.inputSnapshot === 'object' ? plan.inputSnapshot : {}),
            clearedWorkMax,
          };
        } catch {
          /* снимок не критичен для плана */
        }
        plan = refreshArmPlanSnapshot(plan, level);
        setBuiltPlan(plan);
        const persisted = persistArmPlan(plan);
        // P0-1: дата старта плана — база недельных окон для «План vs факт».
        // Только при успешной записи: иначе старый he_arm_last_plan выглядел бы
        // «свежим» и кросс-мезо тянул бы старые веса (review 2026-12).
        if (persisted) {
          try {
            localStorage.setItem('he_arm_plan_built_at', localIsoDate());
          } catch {
            /* noop */
          }
        }
        setWeekSel(1);
        resetArmEditsState();
        setReplanPlan(null);
        setReplanResult(null);
        setStep('plan');
        const injInfo = diagWeakPoints.length ? armL(` + ${diagWeakPoints.join(', ')} инъекция`) : '';
        flash(
          persisted
            ? armL(`✅ План собран: ${armL(plan.pattern.name)}, ${plan.weeks.length} нед${injInfo}${continuityNote}`)
            : armL(
                `⚠ План собран (${armL(plan.pattern.name)}, ${plan.weeks.length} нед), но не сохранён: хранилище недоступно/переполнено${injInfo}${continuityNote}`,
              ),
        );
      };
      if (!isArmBuildWorkerSupported()) {
        applyBuiltPlan(buildArmPlan(buildInput));
        return;
      }
      // Worker-путь: результат применяем только если это последняя сборка
      // (повторный клик/новый запуск не даёт старому ответу перезаписать план).
      const seq = ++buildSeqRef.current;
      setBuildingPlan(true);
      buildArmPlanAsync(buildInput)
        .then((raw) => {
          if (seq !== buildSeqRef.current) return;
          try {
            applyBuiltPlan(raw);
          } catch (e: any) {
            flash(armL(`❌ Ошибка: ${armL(String(e?.message || e))}`));
          }
        })
        .catch((e: any) => {
          if (seq === buildSeqRef.current) flash(armL(`❌ Ошибка: ${armL(String(e?.message || e))}`));
        })
        .finally(() => {
          if (seq === buildSeqRef.current) setBuildingPlan(false);
        });
    } catch (e: any) {
      flash(armL(`❌ Ошибка: ${armL(String(e?.message || e))}`));
    }
  };

  const toggleWeak = (m: string) => {
    setWeakPoints((prev) => (prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m].slice(0, 2)));
  };
  // Стабильные колбэки для мемо-списков (иначе memo бесполезно)
  const pickSplit = React.useCallback((id: string) => setPatternId(id), []);
  // Выбор именного цикла ставит его недели → exact-fit без согласия.
  // Иначе движок молча строил generic («цикл нельзя собрать»).
  const cycIdRef = React.useRef(cycId);
  cycIdRef.current = cycId;
  const pickCycleId = React.useCallback((id: string) => {
    if (!id) {
      setCycId('');
      return;
    }
    if (cycIdRef.current === id) {
      setCycId('');
      return;
    }
    setCycId(id);
    try {
      const c = ARM_CYCLE_LIBRARY.find((x) => x.id === id);
      if (c && c.weeks > 0) setWeeks(Math.max(2, Math.min(52, c.weeks)));
    } catch {
      /* недели цикла — необязательная деталь: сбой поиска не ломает выбор */
    }
  }, []);

  // Wave 11: единое применение записи библиотеки (сплит/цикл) — общее для
  // «Выбрать» и «⚡ Выбрать и собрать». false — запись отклонена (flash уже показан).
  const applyProgramEntry = (entry: ArmProgramEntry): boolean => {
    try {
      if (!entry || typeof entry !== 'object' || (entry.kind !== 'split' && entry.kind !== 'cycle')) {
        flash(armL('⚠ Не удалось применить программу: неизвестная запись'));
        return false;
      }
      const title = String(entry.title || entry.id || '—');
      const planInput = armProgramToPlanInput(entry);
      const planWeeks = Number(planInput.weeks);
      if (!Number.isFinite(planWeeks) || planWeeks <= 0) {
        flash(armL(`⚠ Не удалось применить «${armL(title)}»: некорректная длительность`));
        return false;
      }
      const weeksSafe = Math.max(2, Math.min(52, Math.round(planWeeks)));
      if (entry.kind === 'split') {
        const pid = planInput.patternId;
        if (!pid || !ARM_SPLIT_PATTERNS.some((p) => p.id === pid)) {
          flash(armL(`⚠ Не удалось применить «${armL(title)}»: сплит не найден`));
          return false;
        }
        if (
          planInput.discipline === 'armwrestling' ||
          planInput.discipline === 'armlifting' ||
          planInput.discipline === 'hybrid'
        ) {
          setDiscipline(planInput.discipline);
        }
        if (entry.level !== 'any' && (LEVELS as readonly string[]).includes(planInput.level)) setLevel(planInput.level);
        setPatternId(pid);
        setWeeks(weeksSafe);
        // Wave 11: one-click сборка читает weeksInput (а не только weeks) — синхронизируем сразу.
        setWeeksInput(String(weeksSafe));
        setCycId('');
        flash(armL(`📚 Выбрано: ${armL(title)} · ${planInput.weeks} нед — проверьте параметры и соберите план`));
        return true;
      }
      const cid = planInput.cycleId;
      if (!cid || !ARM_CYCLE_LIBRARY.some((c) => c.id === cid)) {
        flash(armL(`⚠ Не удалось применить «${armL(title)}»: цикл не найден`));
        return false;
      }
      if (
        planInput.discipline === 'armwrestling' ||
        planInput.discipline === 'armlifting' ||
        planInput.discipline === 'hybrid'
      ) {
        setDiscipline(planInput.discipline);
      }
      setCycId(cid);
      setWeeks(weeksSafe);
      setWeeksInput(String(weeksSafe));
      flash(armL(`📚 Выбран цикл: ${armL(title)} · ${planInput.weeks} нед — проверьте параметры и соберите план`));
      return true;
    } catch (e: any) {
      flash(armL(`⚠ Не удалось применить программу: ${armL(String(e?.message || e))}`));
      return false;
    }
  };

  // Wave 9: выбор из библиотеки готовых программ (циклы + сплиты) — подставляет параметры.
  const handleProgramPick = (entry: ArmProgramEntry) => {
    applyProgramEntry(entry);
  };

  // Wave 11: «⚡ Выбрать и собрать» — параметры применяются setState-ами, поэтому
  // handleBuild запускаем в эффекте ПОСЛЕ коммита новых значений. nonce меняется
  // на каждый клик → эффект срабатывает даже если запись совпала с текущими
  // параметрами; pending снимается до вызова (без цикла), handleBuildRef даёт
  // эффекту свежее замыкание рендера (patternId/weeks/weeksInput/cycId/level/...).
  const [programBuildNonce, setProgramBuildNonce] = useState(0);
  const pendingProgramBuildRef = React.useRef(false);
  const handleBuildRef = React.useRef(handleBuild);
  handleBuildRef.current = handleBuild;
  React.useEffect(() => {
    if (!pendingProgramBuildRef.current) return;
    pendingProgramBuildRef.current = false;
    handleBuildRef.current();
  }, [programBuildNonce]);
  const handleProgramPickBuild = (entry: ArmProgramEntry) => {
    if (!applyProgramEntry(entry)) return;
    pendingProgramBuildRef.current = true;
    setProgramBuildNonce((n) => n + 1);
  };

  // №1: ручные правки упражнений (overlay; сбрасываются при пересборке)
  const [armEdits, setArmEdits] = useState<Record<string, ArmExerciseEdit>>({});
  // Wave 6: undo/redo правок (снимки armEdits, до 20 шагов) + поиск замены.
  const [armEditsUndo, setArmEditsUndo] = useState<Array<Record<string, ArmExerciseEdit>>>([]);
  const [armEditsRedo, setArmEditsRedo] = useState<Array<Record<string, ArmExerciseEdit>>>([]);
  const committedEditsRef = React.useRef('');
  // P2-2: подпись последней неудачной записи плана — ошибку хранилища показываем один раз.
  const persistFailRef = React.useRef('');
  const [editOpen, setEditOpen] = useState<string | null>(null);
  const [swapQuery, setSwapQuery] = useState<string>('');
  // Wave 7: массовая правка — то же имя упражнения в других неделях плана.
  const [propagateEdit, setPropagateEdit] = useState<boolean>(false);
  // Wave 6: пересчёт остатка по факту дневника (overlay поверх базы, как правки).
  const [replanPlan, setReplanPlan] = useState<any>(null);
  const [replanResult, setReplanResult] = useState<any>(null);
  // P1a: монотонный счётчик применённых пересчётов — сигнатура persist-эффекта
  // должна меняться на каждом новом replan (иначе второй пересчёт не сохранялся).
  const [replanNonce, setReplanNonce] = useState<number>(0);
  const armEditsRef = React.useRef<Record<string, ArmExerciseEdit>>({});
  armEditsRef.current = armEdits;
  const EDIT_HISTORY_LIMIT = 20;
  const applyArmEditsEdit = (updater: (prev: Record<string, ArmExerciseEdit>) => Record<string, ArmExerciseEdit>) => {
    const prev = armEditsRef.current;
    const next = updater(prev);
    if (next === prev) return;
    armEditsRef.current = next;
    setArmEditsUndo((stack) => [...stack.slice(-(EDIT_HISTORY_LIMIT - 1)), prev]);
    setArmEditsRedo([]);
    setArmEdits(next);
  };
  const resetArmEditsState = () => {
    armEditsRef.current = {};
    setArmEdits({});
    setArmEditsUndo([]);
    setArmEditsRedo([]);
    setEditOpen(null);
    setSwapQuery('');
    setPropagateEdit(false);
  };
  const undoArmEdit = () => {
    if (armEditsUndo.length === 0) return;
    const prev = armEditsUndo[armEditsUndo.length - 1];
    const current = armEditsRef.current;
    armEditsRef.current = prev;
    setArmEditsUndo(armEditsUndo.slice(0, -1));
    setArmEditsRedo((stack) => [...stack.slice(-(EDIT_HISTORY_LIMIT - 1)), current]);
    setArmEdits(prev);
  };
  const redoArmEdit = () => {
    if (armEditsRedo.length === 0) return;
    const next = armEditsRedo[armEditsRedo.length - 1];
    const current = armEditsRef.current;
    armEditsRef.current = next;
    setArmEditsRedo(armEditsRedo.slice(0, -1));
    setArmEditsUndo((stack) => [...stack.slice(-(EDIT_HISTORY_LIMIT - 1)), current]);
    setArmEdits(next);
  };
  // №2: сохранённые варианты
  const [armVariants, setArmVariants] = useState<ArmPlanVariant[]>(() => loadArmVariants());
  const [variantName, setVariantName] = useState('');
  const [cmpIds, setCmpIds] = useState<string[]>([]);
  const jsonPlanInputRef = React.useRef<HTMLInputElement | null>(null);
  const cmpDiff = useMemo(() => {
    if (cmpIds.length !== 2) return null;
    const va = armVariants.find((v) => v.id === cmpIds[0]);
    const vb = armVariants.find((v) => v.id === cmpIds[1]);
    if (!va || !vb) return null;
    return { names: [va.name, vb.name] as [string, string], diff: compareArmVariants(va.plan, vb.plan) };
  }, [cmpIds, armVariants]);
  // Год: серия → блоки (preview) → сборка каждого buildArmBlock
  const [yearSeries, setYearSeries] = useState<string>('local');
  const [yearWeeks, setYearWeeks] = useState<number>(52);
  // P0-1: тот же управляемый ввод, что у «Недель» (кламп — blur/debounce-сборка).
  const [yearWeeksInput, setYearWeeksInput] = useState<string>('52');
  useEffect(() => {
    setYearWeeksInput(String(yearWeeks));
  }, [yearWeeks]);
  const [yearSuggest, setYearSuggest] = useState<boolean>(true);
  const [yearBuilt, setYearBuilt] = useState<any[] | null>(null);
  const [yearBusy, setYearBusy] = useState(false);
  const yearBlocks = useMemo(() => {
    try {
      return buildArmYearBlocks(
        yearSeries,
        Math.max(4, Math.min(52, yearWeeks || 52)),
        {},
        { suggestCycles: yearSuggest, discipline },
      );
    } catch {
      return [];
    }
  }, [yearSeries, yearWeeks, yearSuggest, discipline]);
  const YEAR_SERIES = [
    { id: 'local', label: armL('Локальный') },
    { id: 'waf_worlds', label: 'WAF Worlds' },
    { id: 'east_vs_west', label: 'East-vs-West' },
    { id: 'super_series', label: 'Super Series' },
  ] as const;
  // Wave 6: read-only потребитель годового оверлея армлифтинга (пишет армлифтинг-хаб;
  // перенос в блоки — вручную, без авто-мутации).
  // P3: читаем на каждом рендере шага «Год» (хелпер дешёвый, без согласия → null) —
  // иначе отзыв согласия не сбрасывал бы закешированный overlay до смены шага.
  let armliftAnnualOverlay: ReturnType<typeof loadArmliftAnnualOverlay> = null;
  if (step === 'year') {
    try {
      armliftAnnualOverlay = loadArmliftAnnualOverlay();
    } catch {
      armliftAnnualOverlay = null;
    }
  }
  const armliftAnnualRange = useMemo(() => {
    if (!armliftAnnualOverlay) return null;
    const start = Number(armliftAnnualOverlay.startWeek) > 0 ? Math.round(Number(armliftAnnualOverlay.startWeek)) : 1;
    const weeksList = Array.isArray(armliftAnnualOverlay.weeks) ? armliftAnnualOverlay.weeks : [];
    const end = weeksList.length
      ? Math.max(start, ...weeksList.map((w: any) => (Number(w?.week) > 0 ? Number(w.week) : start)))
      : start;
    // P3: учитываем ВСЕ пересекающиеся блоки года, а не только первый.
    const overlaps: Array<{ phase: string; from: number; to: number; blockFrom: number; blockTo: number }> = [];
    let from = 1;
    for (const b of yearBlocks as any[]) {
      const len = Number(b?.weeks) || 0;
      if (len <= 0) continue;
      const to = from + len - 1;
      if (start <= to && end >= from) {
        overlaps.push({
          phase: String(b.phase || ''),
          from: Math.max(start, from),
          to: Math.min(end, to),
          blockFrom: from,
          blockTo: to,
        });
      }
      from = to + 1;
    }
    const coveredSet = new Set<number>();
    for (const o of overlaps) for (let w = o.from; w <= o.to; w++) coveredSet.add(w);
    const totalWeeks = Math.max(0, end - start + 1);
    const coveredCount = Math.min(totalWeeks, coveredSet.size);
    const coverage: 'full' | 'partial' | 'none' =
      totalWeeks > 0 && coveredCount >= totalWeeks ? 'full' : coveredCount > 0 ? 'partial' : 'none';
    const rangesText = (weeks: number[]): string => {
      const sorted = [...weeks].sort((a, b) => a - b);
      const out: string[] = [];
      let lo: number | null = null;
      let hi: number | null = null;
      for (const w of sorted) {
        if (lo == null || hi == null) {
          lo = w;
          hi = w;
          continue;
        }
        if (w === hi + 1) {
          hi = w;
          continue;
        }
        out.push(lo === hi ? `${lo}` : `${lo}–${hi}`);
        lo = w;
        hi = w;
      }
      if (lo != null && hi != null) out.push(lo === hi ? `${lo}` : `${lo}–${hi}`);
      return out.join(', ');
    };
    const coveredRanges = rangesText(Array.from(coveredSet));
    const uncovered: number[] = [];
    for (let w = start; w <= end; w++) if (!coveredSet.has(w)) uncovered.push(w);
    const uncoveredRanges = rangesText(uncovered);
    // P3: только спец-недели (фокус или note «…спец…»), не поддержание фаз.
    const allFocusWeeks = weeksList.filter(
      (w: any) => (Array.isArray(w?.focus) && w.focus.length > 0) || /спец/i.test(String(w?.note || '')),
    );
    const focusWeeks = allFocusWeeks.slice(0, 6).map((w: any) => {
      const bits: string[] = [];
      if (Array.isArray(w.focus) && w.focus.length) bits.push(w.focus.join('/'));
      if (w.note) bits.push(String(w.note));
      return `Н${w.week}${bits.length ? `: ${bits.join(' — ')}` : ''}`;
    });
    // P3-7: не обрезаем список молча — показываем счётчик остатка.
    if (allFocusWeeks.length > 6) focusWeeks.push(`+${allFocusWeeks.length - 6}`);
    return { start, end, overlaps, coverage, coveredRanges, uncoveredRanges, focusWeeks };
  }, [armliftAnnualOverlay, yearBlocks]);
  const editsCount = Object.keys(armEdits).length;
  const viewPlan = useMemo(() => {
    const base = replanPlan ?? builtPlan;
    const candidate = applyArmEdits(base, armEdits, armWorkMax);
    return candidate === base ? base : refreshArmPlanSnapshot(candidate, level);
  }, [replanPlan, builtPlan, armEdits, armWorkMax, level]);
  // Волна 21 (P1 10a): единственный источник калибровки в конструкторе — снапшот
  // сохранённого/загруженного плана (отдельного массива calibration в форме нет:
  // ручная форма пишет рассчитанные значения в workMax). Fallback на него нужен
  // одиночной сборке, инъекциям и ручной добивке — effectiveArmWorkMax докидывает
  // патч только в пустые ключи (явный workMax/бенчи приоритетнее).
  const snapshotCalibration =
    (viewPlan?.inputSnapshot as any)?.calibration ?? (builtPlan?.inputSnapshot as any)?.calibration;
  // Wave 10: профиль оборудования и сводка доступности плана под него.
  const gymProfile = armGymProfileOrDefault(gymProfileId);
  const gymFit = useMemo(() => {
    try {
      return summarizeArmGymFit(viewPlan, gymProfileId);
    } catch {
      return null;
    }
  }, [viewPlan, gymProfileId]);
  // P2-4: якорь календаря для пересчёта по факту — та же дата старта из
  // inputSnapshot.planStartWeek, что читает движок (arm-replan). Без неё
  // прожитого префикса по календарю нет: честно пересчитываем весь план с Н1.
  const replanHasStartAnchor = (() => {
    const raw = String((viewPlan as any)?.inputSnapshot?.planStartWeek || (viewPlan as any)?.planStartWeek || '');
    return isIsoDate(raw);
  })();
  // Замкнутый контур калибровки: заполненные замеры тестовой недели → workMax.
  const testWeekCal = useMemo(() => {
    try {
      return calibrationFromTestWeek(viewPlan, {
        bodyWeightKg: parseFloat(proBw) || profileSnapshot.bodyWeightKg,
      });
    } catch {
      return null;
    }
  }, [viewPlan, proBw, profileSnapshot.bodyWeightKg]);
  // План↔факт / выполнение / аудит покрытия — по ПРАВЛЕНОМУ плану (viewPlan):
  // ручные правки меняют сеты, и базовый builtPlan врал бы в «План vs факт»
  // и в выборе худшей точки, тогда как печать/CSV ушли из viewPlan.
  const factFeedback = useMemo(() => {
    try {
      return viewPlan ? armFactFeedback(viewPlan, diarySessions as any, { windowDays: 28 }) : null;
    } catch {
      return null;
    }
  }, [viewPlan, diarySessions]);
  const compliance = useMemo(() => {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('he_arm_plan_built_at') : null;
      // Приоритет: явная дата начала плана → дата сборки → сегодня.
      const week1 = /^\d{4}-\d{2}-\d{2}$/.test(planStartDate)
        ? planStartDate
        : raw && /^\d{4}-\d{2}-\d{2}$/.test(raw)
          ? raw
          : localIsoDate();
      return viewPlan ? armPlanCompliance(viewPlan, diarySessions as any, week1) : null;
    } catch {
      return null;
    }
  }, [viewPlan, diarySessions, planStartDate]);
  // Wave 5: per-exercise разбор «план ↔ факт» (сеты/RIR/RPE) — те же план, дневник и week1.
  const setFeedback = useMemo(() => {
    try {
      if (!viewPlan) return [];
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('he_arm_plan_built_at') : null;
      const week1 = /^\d{4}-\d{2}-\d{2}$/.test(planStartDate)
        ? planStartDate
        : raw && /^\d{4}-\d{2}-\d{2}$/.test(raw)
          ? raw
          : localIsoDate();
      return armSetFeedbackFromFacts({
        plan: viewPlan,
        facts: diarySessions as any,
        week1Iso: week1,
        todayIso: localIsoDate(),
      });
    } catch {
      return [];
    }
  }, [viewPlan, diarySessions, planStartDate]);
  const setFeedbackTop = useMemo(() => {
    const priority: Record<string, number> = { behind: 0, missed: 1, ahead: 2 };
    return setFeedback
      .filter((r) => r.status !== 'on_track' && r.status !== 'no_data')
      .sort((a, b) => (priority[a.status] ?? 9) - (priority[b.status] ?? 9))
      .slice(0, 4);
  }, [setFeedback]);
  // Wave 7: калибровка MEV по факту подходов (движок arm-mev-calibration; эвристика).
  const mevCalibration = useMemo(() => {
    try {
      return calibrateArmMevFromFact(setFeedback, { level });
    } catch {
      return null;
    }
  }, [setFeedback, level]);
  // Паритет ББ/ТА: аудит покрытия 12 мёртвых точек прямо в конструкторе.
  const planAudit = useMemo(() => {
    try {
      return viewPlan ? auditArmPlan(viewPlan) : null;
    } catch {
      return null;
    }
  }, [viewPlan]);
  // P2: оценка качества/безопасности плана 0–100 (scoreArmPlan) — компактная
  // карточка рядом с «План vs факт»; веса подшкал — практика/эвристика.
  const planScore = useMemo(() => {
    try {
      return viewPlan ? scoreArmPlan(viewPlan) : null;
    } catch {
      return null;
    }
  }, [viewPlan]);
  // Wave 7: корректирующий микро-блок по недостающим точкам аудита (или диагностике) —
  // 4 нед; фазы/дозы — практика/эвристика движка, не медицинская норма.
  const correctiveBlock = useMemo(() => {
    try {
      const missing = (planAudit?.missing || []).filter((w) => isArmWeakPoint(String(w)));
      const diag = (diagWeakPoints || []).filter((w) => isArmWeakPoint(String(w)));
      const points = missing.length ? missing : diag;
      return buildArmCorrectiveBlock({
        weakPoints: points,
        weeks: 4,
        level,
        discipline,
        equipment: profileSnapshot.equipment,
        injuries: profileSnapshot.injuries,
      });
    } catch {
      return null;
    }
  }, [planAudit, diagWeakPoints, level, discipline, profileSnapshot.equipment, profileSnapshot.injuries]);
  // P3-6: добивка идёт в injectionBase (replanPlan ?? builtPlan), а не во viewPlan —
  // аудит для кнопки/подписи считаем по той же базе, иначе «худшая точка» расходится
  // с реальным планом инъекции.
  const injectionBase = replanPlan ?? builtPlan;
  const injectionAudit = useMemo(() => {
    try {
      return injectionBase ? auditArmPlan(injectionBase) : null;
    } catch {
      return null;
    }
  }, [injectionBase]);
  const injectionMissing = injectionAudit?.missing ?? [];
  // P1-5 было→стало: overlay-правки больше НЕ запекаются обратно в builtPlan.
  // Раньше effect коммитил viewPlan в builtPlan, и «Сбросить правки»/↩ возвращал
  // уже правленый план. Теперь builtPlan — база, viewPlan — база+правки;
  // в хранилище пишется актуальный план (правленый), а при снятии правок — база.
  useEffect(() => {
    if (!builtPlan || !viewPlan) return;
    // P1a: replanNonce в сигнатуре — каждый новый применённый пересчёт меняет
    // подпись (``replan#1`` → ``replan#2``); снятие replan возвращает базовую подпись.
    const replanTag = replanPlan ? `replan#${replanNonce}` : '';
    const signature = `${replanTag}${editsCount > 0 ? JSON.stringify(armEdits) : ''}`;
    if (signature === committedEditsRef.current) return;
    const hadEdits = committedEditsRef.current !== '';
    const prevSignature = committedEditsRef.current;
    committedEditsRef.current = signature;
    // P2-2: запись может не удаться (quota/private mode) — не теряем изменение молча:
    // откатываем подпись (следующий рендер повторит запись) и показываем ошибку один
    // раз на подпись.
    let saved = true;
    if (!signature) {
      if (hadEdits) saved = persistArmPlan(builtPlan);
    } else {
      saved = persistArmPlan(viewPlan);
    }
    if (saved) {
      persistFailRef.current = '';
      return;
    }
    committedEditsRef.current = prevSignature;
    if (persistFailRef.current !== signature) {
      persistFailRef.current = signature;
      flash(armL('⚠ Не удалось сохранить план в хранилище (доступно/переполнено)'));
    }
  }, [builtPlan, viewPlan, editsCount, armEdits, replanPlan, replanNonce]);
  // Гейт экспорта — единый движковый helper: только safety-blocked[] и структурные
  // errors[]; MRV-overflow (status blocked без blocked[]) экспорт не запрещает (аудит 2026-12).
  const exportBlockReasons = useMemo(() => {
    try {
      return viewPlan ? armPlanExportBlockReasons(viewPlan) : [];
    } catch {
      return [];
    }
  }, [viewPlan]);
  const exportBlocked = exportBlockReasons.length > 0;
  const flashExportError = (e: unknown, fallback: string) => {
    if (e instanceof ArmPlanExportBlockedError) {
      flash(armL(`⛔ Экспорт заблокирован: ${armLDeep(e.reasons).join('; ')}`));
      return;
    }
    flash(fallback);
  };
  // Wave 6: пересчёт остатка мезоцикла по факту дневника (с выбранной недели).
  const replanFromFact = () => {
    try {
      if (!viewPlan) {
        flash(armL('⚠ План не собран — пересчёт по факту недоступен'));
        return;
      }
      const facts = Array.isArray(diarySessions) ? (diarySessions as any) : [];
      if (facts.length === 0) {
        flash(armL('⚠ Нет записей дневника — пересчёт по факту недоступен'));
        return;
      }
      // P2-3: вход всегда из базы без overlay пересчёта — иначе повторный клик
      // накапливал бы шаг RIR/весов по тем же фактам.
      const baseForReplan = replanPlan && builtPlan ? applyArmEdits(builtPlan, armEdits, armWorkMax) : viewPlan;
      const result = replanArmMesoFromFact(baseForReplan, facts, {
        // P1b: при заданной дате старта и weekSel=1 не фиксируем fromWeek — движок
        // берёт первую незавершённую неделю по календарю (прожитые недели заморожены).
        // P2-4: без даты старта календаря нет — явный Н1 и честная подсказка в UI.
        fromWeek: weekSel > 1 ? weekSel : replanHasStartAnchor ? undefined : 1,
        todayIso: localIsoDate(),
      });
      setReplanResult(result);
      if (result.changed) {
        // Правки уже учтены в viewPlan → после пересчёта overlay-правки снимаем,
        // чтобы не применить их повторно поверх нового плана.
        resetArmEditsState();
        setReplanNonce((n) => n + 1);
        setReplanPlan(result.plan);
        flash(armL(`🔄 Остаток пересчитан по факту: с Н${result.fromWeek}, изменений ${result.changes.length}`));
      } else {
        flash(armL('🔄 Изменений нет — план оставлен без изменений'));
      }
    } catch (e: any) {
      flash(armL(`⚠ Пересчёт по факту не удался: ${armL(String(e?.message || e))}`));
    }
  };

  // Wave 10: адаптация выбранной недели под профиль оборудования (зал/дом/поездка):
  // заменяет недоступные упражнения доступными той же мышцы/класса, остальные недели
  // не трогает; overlay-правки/пересчёт снимаются, план пишется в хранилище.
  const adaptArmWeekToGymProfile = () => {
    try {
      if (!builtPlan) {
        flash(armL('⚠ План не собран — сначала соберите план'));
        return;
      }
      const profile = armGymProfileOrDefault(gymProfileId);
      const res = buildArmTravelWeek(viewPlan, weekSel, gymProfileId);
      if (!res.week) {
        setGymAdaptNotes(res.notes);
        flash(armL(`⚠ Неделя ${weekSel} не найдена — адаптация не применена`));
        return;
      }
      setGymAdaptNotes(res.notes);
      if (res.changed === 0 && res.removed === 0) {
        flash(armL(`✅ ${armL(profile.label)}: изменений нет — неделя ${weekSel} уже доступна`));
        return;
      }
      // База — viewPlan (уже с ручными правками и активным replan-overlay): иначе
      // правки/replan на остальных неделях молча терялись бы, а неделя 1 смешивалась
      // с непересчитанным builtPlan. Overlay после применения снимается (правки «запекаются»).
      let nextPlan: any;
      try {
        nextPlan = JSON.parse(JSON.stringify(viewPlan));
      } catch {
        nextPlan = { ...viewPlan, weeks: Array.isArray(viewPlan.weeks) ? [...viewPlan.weeks] : [] };
      }
      nextPlan.weeks = (Array.isArray(nextPlan.weeks) ? nextPlan.weeks : []).map((w: any) =>
        w && Number(w.week) === Number(weekSel) ? res.week : w,
      );
      try {
        const note = `Профиль «${profile.label}»: Н${weekSel} адаптирована (замен: ${res.changed}, снято: ${res.removed}).`;
        nextPlan.rationale = [...(Array.isArray(nextPlan.rationale) ? nextPlan.rationale : []), note];
      } catch {
        /* rationale необязателен */
      }
      // После замен/снятий пересчитываем снимок плана (validation/report/metrics),
      // иначе экспортный гейт и оценка качества остаются от старого состава недели.
      try {
        nextPlan = refreshArmPlanSnapshot(nextPlan, nextPlan?.level || nextPlan?.inputSnapshot?.level || level);
      } catch {
        /* пересчёт снимка недоступен — оставляем план как есть, честно */
      }
      setBuiltPlan(nextPlan);
      resetArmEditsState();
      setReplanPlan(null);
      setReplanResult(null);
      committedEditsRef.current = '';
      const persisted = persistArmPlan(nextPlan);
      flash(
        persisted
          ? armL(`🏋️ ${armL(profile.label)}: Н${weekSel} адаптирована — замен: ${res.changed}, снято: ${res.removed}`)
          : armL(
              `⚠ ${armL(profile.label)}: Н${weekSel} адаптирована (замен: ${res.changed}, снято: ${res.removed}), но не сохранено: хранилище недоступно/переполнено`,
            ),
      );
    } catch (e: any) {
      flash(armL(`⚠ Не удалось адаптировать неделю: ${armL(String(e?.message || e))}`));
    }
  };

  // Wave 14: общий шаг нормализации + пересчёта снимка для импорта JSON и
  // загрузки варианта. Ошибка проверки — не повод применять сырой план:
  // возвращаем честную причину, вызывающий код показывает flash и прерывается.
  const snapshotArmPlanForApply = (normalizedPlan: any): { ok: true; plan: any } | { ok: false; error: string } => {
    try {
      const prepared = refreshArmPlanSnapshot(
        normalizedPlan,
        normalizedPlan?.level || normalizedPlan?.inputSnapshot?.level || level,
      );
      if (!prepared || typeof prepared !== 'object' || !prepared.validation) {
        return { ok: false, error: armL('снимок валидации не построен') };
      }
      return { ok: true, plan: prepared };
    } catch (e: any) {
      return { ok: false, error: e?.message || String(e) };
    }
  };

  const prepareArmPlanForApply = (rawPlan: any): { ok: true; plan: any } | { ok: false; error: string } => {
    const normalized = normalizeImportedArmPlan(rawPlan);
    if (!normalized.ok) return normalized;
    return snapshotArmPlanForApply(normalized.plan);
  };

  const applyValidatedArmPlan = (next: any): boolean => {
    setBuiltPlan(next);
    const persisted = persistArmPlan(next);
    try {
      restoreUiFromSnapshot((next as any)?.inputSnapshot, {
        fallbackWeeks: Array.isArray(next?.weeks) ? next.weeks.length : null,
      });
    } catch {
      /* тихо */
    }
    resetArmEditsState();
    setReplanPlan(null);
    setReplanResult(null);
    setReplanNonce((n) => n + 1);
    committedEditsRef.current = '';
    setWeekSel(1);
    setStep('plan');
    return persisted;
  };

  // Wave 8: импорт JSON-плана (формат export-json { version, exportedAt, plan }
  // или сырой план { pattern, weeks[] }). Валидация — как loadPersistedArmPlan:
  // plain-объект, pattern-объект, непустой weeks[]; поток применения — как загрузка варианта.
  const applyImportedArmPlan = (plan: any, fallbackName?: string) => {
    const prepared = prepareArmPlanForApply(plan);
    if (!prepared.ok) {
      flash(armL(`⚠ Не удалось проверить импортированный план: ${prepared.error}`));
      return;
    }
    const next = prepared.plan;
    const persisted = applyValidatedArmPlan(next);
    const name = String(next?.pattern?.name || next?.pattern?.id || fallbackName || armL('план'));
    const weeksN = Array.isArray(next?.weeks) ? next.weeks.length : 0;
    flash(
      persisted
        ? armL(`📥 Импортировано: ${armL(name)} · ${weeksN} нед`)
        : armL(`⚠ Импортировано: ${armL(name)} · ${weeksN} нед, но не сохранено: хранилище недоступно/переполнено`),
    );
  };

  const importArmPlanJson = (rawText: string, fileName?: string) => {
    if (rawText.length > 2 * 1024 * 1024) {
      flash(
        armL(
          `⚠ Файл слишком большой (${(rawText.length / (1024 * 1024)).toFixed(1)} МБ, максимум 2 МБ) — импорт отменён`,
        ),
      );
      return;
    }
    let parsed: any;
    try {
      parsed = JSON.parse(rawText);
    } catch (e: any) {
      flash(armL(`⚠ Не удалось прочитать JSON: ${armL(String(e?.message || e))}`));
      return;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      flash(armL('⚠ В файле нет плана (нужен JSON-объект с plan или weeks[])'));
      return;
    }
    const candidate = parsed && Array.isArray(parsed.plan?.weeks) ? parsed.plan : parsed;
    const valid =
      candidate &&
      typeof candidate === 'object' &&
      !Array.isArray(candidate) &&
      Array.isArray(candidate.weeks) &&
      candidate.weeks.length > 0 &&
      candidate.pattern &&
      typeof candidate.pattern === 'object' &&
      !Array.isArray(candidate.pattern);
    if (!valid) {
      flash(armL('⚠ В файле нет плана (нужен plan с pattern и непустым массивом weeks[])'));
      return;
    }
    const weeksValid = candidate.weeks.every(
      (w: any) =>
        w &&
        typeof w === 'object' &&
        !Array.isArray(w) &&
        Array.isArray(w.sessions) &&
        w.sessions.every(
          (s: any) =>
            s &&
            typeof s === 'object' &&
            !Array.isArray(s) &&
            Array.isArray(s.exercises) &&
            s.exercises.every((ex: any) => ex && typeof ex === 'object' && !Array.isArray(ex)),
        ),
    );
    if (!weeksValid) {
      flash(armL('⚠ Не удалось прочитать план: недели/сессии повреждены'));
      return;
    }
    const normalized = normalizeImportedArmPlan(candidate);
    if (!normalized.ok) {
      flash(armL(`⚠ Не удалось прочитать план: ${normalized.error}`));
      return;
    }
    applyImportedArmPlan(normalized.plan, fileName);
  };

  const handleArmPlanJsonFile = (f: File | null | undefined) => {
    if (!f) return;
    const readText = (): Promise<string> => {
      try {
        const t = (f as any).text;
        if (typeof t === 'function') return t.call(f);
      } catch {
        /* File.text() может отсутствовать/упасть — fallback на FileReader */
      }
      return new Promise((res, rej) => {
        try {
          const rd = new FileReader();
          rd.onload = () => res(String(rd.result || ''));
          rd.onerror = () => rej(new Error('read'));
          rd.readAsText(f);
        } catch (err) {
          rej(err);
        }
      });
    };
    readText()
      .then((txt) => importArmPlanJson(txt, f?.name))
      .catch(() => flash(armL('⚠ Не удалось прочитать файл')));
  };

  const curWeek = viewPlan?.weeks?.find((w: any) => w.week === weekSel) || viewPlan?.weeks?.[0];

  // Wave 7 (P1b): адаптивный тейпер по готовности/ACWR + реальному окну до старта
  // и хвостовому окну плана (taperStateFor — как у билдера, эвристика). Недели до
  // старта берём только для настоящей будущей даты (иначе weeksUntilStart клампит
  // прошлое к 1). Для non-classic пресета цикла множители к плану не применяются
  // (хвост режет кривая финализатора) — карточка это честно отражает (1/1), но
  // только если цикл реально применён билдером: fit === 'exact' || cycleConsent.
  const adaptiveTaper = useMemo(() => {
    try {
      let weeksUntilMeet: number | undefined;
      const meetIso = String(proDate || '').trim();
      if (isIsoDate(meetIso) && meetIso > localIsoDate()) {
        const w = weeksUntilStart(undefined, meetIso);
        if (w != null && Number.isInteger(w) && w >= 1) weeksUntilMeet = w;
      }
      let baseWeeks: number | undefined;
      const plan: any = viewPlan ?? builtPlan;
      if (plan) {
        // Волна 20 (review): то же окно, что у билдера — taperStateFor по trailing
        // фазам deload/peaking (раньше превью брало peakWindows.leadWeeks и w.taper,
        // из-за чего карточка могла расходиться с применённым к плану окном).
        const ws: any[] = Array.isArray(plan.weeks) ? plan.weeks : [];
        if (ws.length) {
          const phaseMap: Record<number, string> = {};
          ws.forEach((w: any) => {
            const no = Number(w?.week);
            if (Number.isFinite(no)) phaseMap[no] = String(w?.phase || 'accumulation');
          });
          const st = taperStateFor(phaseMap, ws.length);
          if (st.hasTail) baseWeeks = Math.min(4, Math.max(1, st.tailPhases.length));
        }
      }
      const res = buildArmAdaptiveTaper({
        readiness: pro7Readiness ?? null,
        acwr: pro7AcwrSafeRatio ?? null,
        ...(weeksUntilMeet != null ? { weeksUntilMeet } : {}),
        ...(baseWeeks != null ? { baseWeeks } : {}),
      });
      const snap: any = plan?.inputSnapshot;
      const snapCycleId = String(snap?.cycleId ?? '').trim();
      const formCycleId = String(cycId ?? '').trim();
      // Legacy пустая строка cycleId в снимке не глушит выбор в форме.
      const planCycleId = snapCycleId || formCycleId;
      const usingFormCycle = !snapCycleId && !!formCycleId;
      const snapWeeksRaw = Number(snap?.weeks);
      const planWeeksCount = Array.isArray(plan?.weeks) && plan.weeks.length ? plan.weeks.length : weeks;
      const fitWeeks = usingFormCycle
        ? Math.max(1, Math.min(52, Math.round(weeks || planWeeksCount)))
        : Number.isFinite(snapWeeksRaw) && snapWeeksRaw > 0
          ? Math.max(1, Math.min(52, Math.round(snapWeeksRaw)))
          : Math.max(1, Math.min(52, Math.round(planWeeksCount)));
      const cycle = planCycleId ? getArmCycle(planCycleId) : undefined;
      const cyclePreset = cycle?.taperPreset;
      // Условие билдера (arm-builder.engine.ts): цикл применён только при exact-fit
      // или явном согласии на extend/shrink. Non-exact без согласия → generic-план,
      // адаптивные множители превью реально применяются (не 1/1).
      const cycleConsent = usingFormCycle ? cycConsent === true : snap?.cycleConsent === true;
      const cycleApplied = !!cycle && (fitCycleToWeeks(planCycleId, fitWeeks).fit === 'exact' || cycleConsent === true);
      const cycleOwnsTaper = cycleApplied && !!cyclePreset && cyclePreset !== 'classic' && cyclePreset !== 'none';
      if (!cycleOwnsTaper) return res;
      return {
        ...res,
        volumeMult: 1,
        intensityMult: 1,
        notes: [
          ...res.notes,
          'Хвост плана управляется пресетом цикла — адаптивные множители объёма/интенсивности к плану не применены.',
        ],
        rationale: [
          ...res.rationale,
          'Рекомендация движка показана для справки; в плане действует кривая пресета цикла (множители 1/1).',
        ],
      };
    } catch {
      return null;
    }
  }, [pro7Readiness, pro7AcwrSafeRatio, proDate, viewPlan, builtPlan, cycId, cycConsent, weeks]);

  // Дашборд выдачи — чистые производные плана (логики нет).
  const planDash = useMemo(() => {
    try {
      if (!viewPlan) return null;
      const weeks = viewPlan.weeks;
      const sess = weeks.flatMap((w: any) => w.sessions);
      const table = sess.filter((s: any) => s.tableTime).length;
      const tableSets = sess.reduce(
        (a: number, s: any) => a + s.exercises.reduce((x: number, e: any) => x + (e.isTable ? e.sets || 0 : 0), 0),
        0,
      );
      const allSets = sess.reduce(
        (a: number, s: any) => a + s.exercises.reduce((x: number, e: any) => x + (e.sets || 0), 0),
        0,
      );
      const light = weeks.filter(
        (w: any) => w.deload || w.phase === 'deload' || w.taper || w.phase === 'peaking',
      ).length;
      const ex = sess.reduce((a: number, s: any) => a + s.exercises.length, 0);
      const vol = weeks.map((w: any) =>
        w.sessions.reduce(
          (a: number, s: any) => a + s.exercises.reduce((x: number, e: any) => x + (e.sets || 0), 0),
          0,
        ),
      );
      const volMax = Math.max(1, ...vol);
      const metrics = viewPlan.metrics;
      return {
        weeks: weeks.length,
        sess: sess.length,
        tablePct: sess.length ? Math.round((table / sess.length) * 100) : 0,
        tableVolumePct: allSets ? Math.round((tableSets / allSets) * 100) : 0,
        tableMinutesPct: metrics?.tableMinutesShare == null ? null : Math.round(metrics.tableMinutesShare * 100),
        light,
        ex,
        vol,
        volMax,
      };
    } catch {
      return null;
    }
  }, [viewPlan]);

  // Саммари аккордеонов — чистые производные для шапки (логики нет).
  const summWeak = weakPoints.length
    ? weakPoints.map((m) => armL(ARM_MUSCLE_RU[m] || m)).join(' + ')
    : armL('Не выбрано');
  const summPed = !showPed
    ? armL('Выкл')
    : Object.keys(pedDoses).length
      ? armL(`${Object.values(pedDoses).reduce((a, b) => a + (Number(b) || 0), 0)} мг/нед`)
      : armL('Вкл');
  // Счётчик — только ARM-мышцы/алиасы (exercise-id из restore workMaxByExercise
  // не входят в 6 полей формы и не должны раздувать «N/6 задано»).
  const summWm = armL(
    `${Object.entries(workMaxEdit).filter(([k, v]) => v !== '' && isArmWorkMaxKey(k)).length}/6 задано`,
  );
  const proArmL = proArm === 'both' ? armL('обе') : proArm === 'left' ? armL('левая') : armL('правая');
  const summPro = armL(`${proBw || '—'} кг · ${proArmL} · ${proDate || armL('без даты')}`);
  const summTop =
    [
      topOpp !== 'unknown' && armL('матчап'),
      topRfd && 'RFD',
      topSim && 'sim',
      topContinuity && 'cross-meso',
      topGripAuto && armL('авто-RPE'),
      topLadder && armL('лестница'),
    ]
      .filter(Boolean)
      .join(' · ') || armL('Выкл');
  const summCyc = cycId
    ? (() => {
        try {
          return armL(ARM_CYCLE_LIBRARY.find((c) => c.id === cycId)?.name || cycId);
        } catch {
          return cycId;
        }
      })()
    : armL('Обычный план');
  const rankedCycles = useMemo(() => {
    try {
      // №6: весь каталог в пикере (не топ-3) — выбор из всех 19 без селекта
      return rankArmCycles({ discipline, level, goal, weeks, daysPerWeek, gripFocus });
    } catch {
      return [];
    }
  }, [discipline, level, goal, weeks, daysPerWeek, gripFocus]);
  const CYC_LEVEL_RU: Record<string, string> = {
    beginner: 'Новичок',
    intermediate: 'Средний',
    advanced: 'Продвинутый',
    enhanced: 'На курсе',
  };
  const CYC_PHASE_RU: Record<string, string> = {
    accumulation: 'накопление',
    intensification: 'интенсификация',
    deload: 'делод',
    peaking: 'пик',
  };
  /** Фазы годовых блоков (base/strength/peaking/transition) — по-русски в UI. */
  const YEAR_PHASE_RU: Record<string, string> = {
    base: 'База',
    strength: 'Сила',
    peaking: 'Пик',
    transition: 'Переход',
  };
  /** Фазы возврата к нагрузке после боли (arm-types ArmReturnPhase) — по-русски. */
  const RETURN_PHASE_RU: Record<string, string> = {
    hold: 'удержание',
    isometric: 'изометрия',
    low_load: 'лёгкая нагрузка',
    build: 'наращивание',
    return: 'возврат',
    load: 'полная нагрузка',
  };

  const GRIP_GROUPS: Array<{ title: string; ids: ArmImplement[] }> = [
    { title: '✊ Support — удержание', ids: ['rolling_thunder', 'apollon_axle', 'farmer_handles', 'fat_gripz'] },
    { title: '🤏 Pinch — щипок', ids: ['saxon_bar', 'pinch_block', 'ironmind_block', 'hub'] },
    { title: '🗜 Crush — дробление', ids: ['coc_bullet'] },
  ];
  const summFocus = (() => {
    try {
      return armL(GRIP_FOCI.find((g) => g.id === gripFocus)?.label || gripFocus) || gripFocus;
    } catch {
      return gripFocus;
    }
  })();
  /** P2-15: %/нед вне 0–5 движок молча отбрасывает — UI обязан сказать это вслух. */
  const pctOutOfRange = (raw: string) => {
    if (String(raw).trim() === '') return false;
    const n = parseFloat(raw);
    return !(Number.isFinite(n) && n >= 0 && n <= 5);
  };

  return (
    <AdRoot rootClass="train-arm" busy={buildingPlan}>
      <div style={PLANNER_HEAD_BAR}>
        <span style={PLANNER_HEAD_TITLE}>{armL('🤝 Арм-конструктор')}</span>
        <ArmLangToggle compact />
        {best ? (
          <span className="ad-hero-side" style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <div
              className="ad-hero-score"
              aria-hidden
              style={{
                minWidth: 56,
                textAlign: 'center',
                padding: '6px 10px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                background: 'var(--accent-soft)',
                border: '1px solid var(--accent-line)',
                boxShadow: 'none',
              }}
            >
              <b style={{ fontSize: 20, fontWeight: 800, color: 'var(--accent)', fontVariantNumeric: 'tabular-nums' }}>
                {rankedShown[0]?.score ?? 0}
              </b>
              <span
                style={{
                  display: 'block',
                  fontSize: 10,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  color: 'var(--text-muted)',
                }}
              >
                {armL('баллов')}
              </span>
            </div>
            <div
              className="ad-hero-name"
              style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)', lineHeight: 1.3, minWidth: 0 }}
            >
              {armL(best.name)}
              <span
                style={{
                  display: 'block',
                  fontSize: 11,
                  fontWeight: 500,
                  color: 'var(--text-dim)',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {armL('лучший сплит · ')}
                {daysPerWeek}
                {armL(' дн/нед')}
              </span>
            </div>
          </span>
        ) : null}
      </div>

      <div style={PLANNER_STEP_NAV_WRAP}>
        <PlannerStepNav
          dataNav="arm"
          steps={STEP_DEFS.map((s) => ({ ...s, label: armL(s.label) }))}
          groups={STEP_GROUPS}
          active={step}
          onSelect={(id) => {
            buzzStep();
            setStep(id as Step);
          }}
          navAttrs={{ 'data-arm': 'steps', className: 'ad-steps' }}
          pillClassName="ad-step"
        />
      </div>

      {msg && (
        <div className="ad-toast" data-arm="msg" role="status" style={PLANNER_FLASH}>
          {armL(msg)}
        </div>
      )}

      {step === 'params' && (
        <AdCard className="ad-stepview">
          <AdSec title={armL('🎛 Параметры')}>
            <div className="ad-list">
              <div>
                <div className="ad-fl">{armL('Дисциплина')}</div>
                <div className="ad-chips">
                  {DISCIPLINES.map((d) => (
                    <AdChip key={d.id} active={discipline === d.id} onClick={() => setDiscipline(d.id)}>
                      {armL(d.label)}
                    </AdChip>
                  ))}
                </div>
              </div>
              <div>
                <div className="ad-fl">{armL('Техника (стол)')}</div>
                <div className="ad-chips">
                  {TECHNIQUES.map((t) => (
                    <AdChip key={t.id} active={technique === t.id} onClick={() => setTechnique(t.id)}>
                      {armL(t.label)}
                    </AdChip>
                  ))}
                </div>
              </div>
              <div>
                <div className="ad-fl">{armL('Уровень')}</div>
                <div className="ad-chips">
                  {[
                    { id: 'beginner', label: armL('Новичок') },
                    { id: 'intermediate', label: armL('Средний') },
                    { id: 'advanced', label: armL('Продвинутый') },
                    { id: 'enhanced', label: armL('На курсе') },
                  ].map((l) => (
                    <AdChip key={l.id} active={level === l.id} onClick={() => setLevel(l.id)}>
                      {l.label}
                    </AdChip>
                  ))}
                </div>
              </div>
              <div>
                <div className="ad-fl">{armL('Цель')}</div>
                <div className="ad-chips">
                  {GOALS.map((g) => (
                    <AdChip key={g.id} active={goal === g.id} onClick={() => setGoal(g.id)}>
                      {armL(g.label)}
                    </AdChip>
                  ))}
                </div>
              </div>
              <AdGrid cols="2">
                <AdField label={armL('Недель')}>
                  <input
                    type="number"
                    min={2}
                    max={52}
                    value={weeksInput}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setWeeksInput(raw);
                      const n = parseInt(raw, 10);
                      if (Number.isFinite(n) && n >= 2 && n <= 52) setWeeks(n);
                    }}
                    onBlur={() => {
                      const n = parseInt(weeksInput, 10);
                      const next = Number.isFinite(n) ? Math.max(2, Math.min(52, n)) : weeks;
                      setWeeks(next);
                      setWeeksInput(String(next));
                    }}
                  />
                </AdField>
                <AdField label={armL('Дней/нед')}>
                  <input
                    type="number"
                    min={2}
                    max={6}
                    value={daysPerWeek}
                    onChange={(e) => setDaysPerWeek(Math.max(2, Math.min(6, parseInt(e.target.value) || 4)))}
                  />
                </AdField>
              </AdGrid>
            </div>
          </AdSec>

          {discipline !== 'armwrestling' && (
            <AdSec title={armL('Хват-фокус')} collapsible defaultOpen={false} summary={summFocus}>
              <div className="ad-chips">
                {GRIP_FOCI.map((g) => (
                  <AdChip key={g.id} active={gripFocus === g.id} onClick={() => setGripFocus(g.id)}>
                    {armL(g.label)}
                  </AdChip>
                ))}
              </div>
            </AdSec>
          )}

          <AdCta>
            <AdBtn variant="primary" block hero onClick={() => setStep('athlete')}>
              {armL('Далее: Атлет →')}
            </AdBtn>
            <div className="ad-muted">
              {armL('Лучший сплит: ')}
              <b>{best?.name || '—'}</b> ({rankedShown[0]?.score ?? 0}
              {armL(' баллов)')}
            </div>
          </AdCta>
        </AdCard>
      )}

      {step === 'athlete' && (
        <AdCard className="ad-stepview">
          <AdSec
            title={armL('🎯 Слабые зоны (1–2)')}
            hint={armL('Специализация ×1.3 — мышцы')}
            collapsible
            defaultOpen
            summary={summWeak}
            status={weakPoints.length ? 'ok' : undefined}
          >
            <div className="ad-chips">
              {[
                'wrist_flexors',
                'pronators',
                'supinators',
                'brachialis',
                'risers',
                'grip_support',
                'grip_pinch',
                'side_pressure',
                'back_pressure',
              ].map((m) => (
                <AdChip key={m} active={weakPoints.includes(m)} onClick={() => toggleWeak(m)}>
                  {ARM_MUSCLE_RU[m] || m}
                </AdChip>
              ))}
            </div>
            <AdSwitch
              checked={specialization}
              onChange={setSpecialization}
              label={armL('Специализация (цель ×1.3, блоки ниже)')}
            />
            {specialization && (
              <div>
                <div className="ad-fl">{armL('Фокус-мышца (×1.3 без выбора целей)')}</div>
                <div className="ad-chips">
                  <AdChip active={focusGroup === ''} onClick={() => setFocusGroup('')}>
                    {armL('— нет')}
                  </AdChip>
                  {[
                    'wrist_flexors',
                    'pronators',
                    'supinators',
                    'brachialis',
                    'risers',
                    'grip_support',
                    'grip_pinch',
                    'side_pressure',
                    'back_pressure',
                  ].map((m) => (
                    <AdChip key={m} active={focusGroup === m} onClick={() => setFocusGroup(focusGroup === m ? '' : m)}>
                      {ARM_MUSCLE_RU[m] || m}
                    </AdChip>
                  ))}
                </div>
              </div>
            )}
            {specialization && <span className="ad-tip">{armL(String(specPreview.rationale || ''))}</span>}
            {orthoFlagsLine && <AdBanner tone="warn">{orthoFlagsLine}</AdBanner>}
            {specialization && (
              <div data-arm="spec-blocks">
                <div className="ad-muted">
                  {armL('Блоки специализации: недели → цели → доноры (пусто = legacy-блок 6 нед + баланс).')}
                </div>
                {specBlocks.map((b, i) => (
                  <div key={i} className="ad-sec ad-bio" data-arm="spec-block" data-valid="na">
                    <div
                      className="ad-row"
                      style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'flex-end' }}
                    >
                      <AdField label={armL('С нед')}>
                        <input
                          type="number"
                          min={1}
                          max={weeks}
                          value={b.weekStart}
                          aria-label={armL(`Начало блока ${i + 1}`)}
                          onChange={(e) =>
                            updateSpecBlock(i, {
                              weekStart: Math.max(1, Math.min(weeks, parseInt(e.target.value) || 1)),
                            })
                          }
                          style={{ width: 70 }}
                        />
                      </AdField>
                      <AdField label={armL('По нед')}>
                        <input
                          type="number"
                          min={1}
                          max={weeks}
                          value={b.weekEnd}
                          aria-label={armL(`Конец блока ${i + 1}`)}
                          onChange={(e) =>
                            updateSpecBlock(i, { weekEnd: Math.max(1, Math.min(weeks, parseInt(e.target.value) || 1)) })
                          }
                          style={{ width: 70 }}
                        />
                      </AdField>
                      <AdSheetSelect
                        label={armL('Доноры')}
                        hook="spec-donor-mode"
                        value={b.mode}
                        onChange={(v) => updateSpecBlock(i, { mode: v as UiSpecBlock['mode'] })}
                        options={[
                          { id: 'none', label: armL('— без снятия (цель сама)'), desc: armL('доноры не трогаются') },
                          {
                            id: 'reduce_direct_to_floor',
                            label: armL('Снять до MEV'),
                            desc: armL('изоляции доноров вниз до минимального объёма'),
                          },
                          {
                            id: 'remove_direct_when_indirect_covers_floor',
                            label: armL('Снять до MEV (агрессивно)'),
                            desc: armL('дополнительно −1 сет изоляций'),
                          },
                        ]}
                      />
                      <AdBtn
                        variant="ghost"
                        onClick={() => removeSpecBlock(i)}
                        aria-label={armL(`Убрать блок ${i + 1}`)}
                      >
                        {armL('✕ Блок')}
                      </AdBtn>
                    </div>
                    <div className="ad-muted">{armL('Цели блока (1–2):')}</div>
                    <div className="ad-chips">
                      {ARM_MUSCLES.map((m) => (
                        <AdChip
                          key={m}
                          active={b.targets.includes(m)}
                          onClick={() =>
                            updateSpecBlock(i, {
                              targets: b.targets.includes(m)
                                ? b.targets.filter((x) => x !== m)
                                : [...b.targets, m].slice(0, 2),
                            })
                          }
                        >
                          {ARM_MUSCLE_RU[m] || m}
                        </AdChip>
                      ))}
                    </div>
                    <div className="ad-muted">{armL('Доноры (0–2, только при «Снять до MEV»):')}</div>
                    <div className="ad-chips">
                      {ARM_MUSCLES.map((m) => (
                        <AdChip
                          key={m}
                          active={b.donors.includes(m)}
                          onClick={() =>
                            updateSpecBlock(i, {
                              donors: b.donors.includes(m)
                                ? b.donors.filter((x) => x !== m)
                                : [...b.donors, m].slice(0, 2),
                            })
                          }
                        >
                          {ARM_MUSCLE_RU[m] || m}
                        </AdChip>
                      ))}
                    </div>
                  </div>
                ))}
                <AdBtn variant="dark" block onClick={addSpecBlock}>
                  {armL('＋ Добавить блок специализации')}
                </AdBtn>
                {specSchedulePreview && (
                  <span className="ad-tip" data-arm="spec-preview">
                    {armL(String(specSchedulePreview.rationale || ''))}
                  </span>
                )}
              </div>
            )}
          </AdSec>
          <AdSec
            title={armL('🧩 MEV-floor для 0-сетовых мышц')}
            hook="mev-zero-muscles"
            collapsible
            defaultOpen={false}
            summary={mevFloorZeroMuscles.length ? armL(`${mevFloorZeroMuscles.length} мышц`) : armL('выкл')}
          >
            <div className="ad-muted">{armL('MEV-floor для мышц с 0 сетов (экспериментально, практика)')}</div>
            <div className="ad-chips">
              {ARM_MUSCLES.map((m) => (
                <AdChip
                  key={m}
                  active={mevFloorZeroMuscles.includes(m)}
                  aria-label={`MEV-floor: ${ARM_MUSCLE_RU[m] || m}`}
                  onClick={() =>
                    setMevFloorZeroMuscles((prev) => (prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]))
                  }
                >
                  {ARM_MUSCLE_RU[m] || m}
                </AdChip>
              ))}
            </div>
          </AdSec>
          {diagWeakPoints.length > 0 && (
            <AdBanner tone="warn">
              <b>{armL('🎯 Мёртвые точки из диагностики (инъекция 3× @% в план)')}</b>
              <div className="ad-row">
                {diagWeakPoints.map((wp) => (
                  <span key={wp} className="ad-tag">
                    {ARM_BIOMECH[wp as ArmWeakPoint]?.label || wp}
                  </span>
                ))}
              </div>
              <div className="ad-row">
                <AdBtn
                  variant="dark"
                  onClick={() => {
                    setDiagWeakPoints([]);
                    try {
                      armHealthRemove('he_arm_last_weakpoints');
                      armHealthRemove('he_arm_last_causes');
                      armHealthRemove('he_arm_last_rankedids');
                    } catch {
                      /* очистка ключей диагностики — best-effort */
                    }
                  }}
                >
                  {armL('✕ Сбросить мёртвые точки')}
                </AdBtn>
                <span className="ad-muted">
                  {armL('Инъекция: без дублей в один день, бюджет 85, лимит плеча учтён')}
                </span>
              </div>
            </AdBanner>
          )}
          {(armliftCorrections.items.length > 0 || (armliftCorrections.movement?.lines.length ?? 0) > 0) &&
            (discipline as string) === 'armlifting' && (
              <AdBanner tone="info">
                <b>
                  {armL('🏋️ Хват-коррекции из армлифтинг-диагностики (волной ')}
                  {armliftCorrections.spec.length || 1}
                  {armL(' нед в план при сборке)')}
                </b>
                {armliftCorrections.items.length > 0 && (
                  <div className="ad-row">
                    {armliftCorrections.items.map((c) => (
                      <span key={c.exId} className="ad-tag">
                        {armL((ARM_EXERCISES as any[]).find((e) => e.id === c.exId)?.name || c.exId)} {c.sets}×
                        {c.dayTag || ''}
                      </span>
                    ))}
                    {armliftCorrections.weakArmNote && <span className="ad-tag">{armliftCorrections.weakArmNote}</span>}
                  </div>
                )}
                {(armliftCorrections.movement?.lines.length ?? 0) > 0 && (
                  <div className="ad-row" data-arm="armlift-movement-card">
                    {(armliftCorrections.movement?.lines ?? []).map((ln, i) => (
                      <span key={i} className="ad-tag">
                        {ln}
                      </span>
                    ))}
                  </div>
                )}
                <div className="ad-row">
                  <AdBtn
                    variant="dark"
                    onClick={() => {
                      setArmliftCorrections({ items: [], spec: [] });
                      try {
                        armHealthRemove('he_armlifting_corrections');
                      } catch {
                        /* очистка хват-коррекций — best-effort */
                      }
                    }}
                  >
                    {armL('✕ Сбросить хват-коррекции')}
                  </AdBtn>
                  <span className="ad-muted">
                    {armL('Инъекция: без дублей в один день, бюджет, кап сессии 8, делод-скип')}
                  </span>
                </div>
              </AdBanner>
            )}

          <AdSec
            title={armL('💉 На курсе (PED)')}
            hint={armL(
              `TendonCap 1.2× (сухожилия медленнее); recovery/HRV, сон, стресс — уже в бюджете. Лаб-множитель MRV: ×${labAdjust.mrvMultiplier.toFixed(2)}${
                labAdjust.warnings.length ? armL(` · предупреждений: ${labAdjust.warnings.length}`) : ''
              }.`,
            )}
            collapsible
            defaultOpen={false}
            summary={summPed}
            status={showPed ? 'ok' : undefined}
          >
            <AdSwitch checked={showPed} onChange={setShowPed} label={armL('💉 На курсе (PED)')} />
            {(labAdjust.mrvMultiplier < 1 || labAdjust.warnings.length > 0) && (
              <div className="ad-tip" data-arm="lab-adjust">
                {armL('🧪 Лаборатория: MRV ×')}
                {labAdjust.mrvMultiplier.toFixed(2)}
                {labAdjust.intensityNote ? ` · ${armL(String(labAdjust.intensityNote))}` : ''}
                {labAdjust.warnings.map((w, i) => (
                  <div key={i}>• {armL(w)}</div>
                ))}
              </div>
            )}
            {showPed && (
              <>
                <div>
                  <div className="ad-fl">{armL('Интенсивность курса')}</div>
                  <div className="ad-chips">
                    {[
                      { id: 'mild', label: armL('Мягкий') },
                      { id: 'moderate', label: armL('Средний') },
                      { id: 'heavy', label: armL('Тяжёлый') },
                    ].map((o) => (
                      <AdChip
                        key={o.id}
                        active={courseIntensity === o.id}
                        onClick={() => setCourseIntensity(o.id as any)}
                      >
                        {o.label}
                      </AdChip>
                    ))}
                  </div>
                </div>
                <AdGrid cols="2">
                  {[
                    ['test_e', armL('Тест энантат мг/нед')],
                    ['tren_a', armL('Тренболон мг/нед')],
                    ['bold_u', armL('Болденон мг/нед')],
                  ].map(([k, label]) => (
                    <AdField key={k} label={label}>
                      <input
                        type="number"
                        value={pedDoses[k] ?? ''}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          setPedDoses((prev) => {
                            const n = { ...prev };
                            if (Number.isFinite(v) && v > 0) n[k] = v;
                            else delete n[k];
                            return n;
                          });
                        }}
                        placeholder="0"
                      />
                    </AdField>
                  ))}
                </AdGrid>
                {pedMethodology && (
                  <div data-arm="ped-methodology" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {pedMethodology.sections.map((s) => (
                      <div key={s.id} className="ad-tip" data-arm={`ped-meth-${s.id}`}>
                        <div className="ad-sec-t">{armL(s.title)}</div>
                        {s.lines.map((ln, i) => (
                          <div key={i} className="ad-finding" data-level="info">
                            {armL(ln)}
                          </div>
                        ))}
                        <div className="ad-muted" data-arm="ped-meth-rationale">
                          {armL(s.rationale)}
                        </div>
                      </div>
                    ))}
                    {pedMethodology.warnings.length > 0 && (
                      <div data-arm="ped-meth-warnings">
                        <AdBanner tone="warn">
                          {pedMethodology.warnings.map((w, i) => (
                            <div key={i}>{armL(w)}</div>
                          ))}
                        </AdBanner>
                      </div>
                    )}
                    <div className="ad-tip" data-arm="ped-meth-disclaimer">
                      {Array.from(new Set([...pedMethodology.honestyNotes, ARM_PED_HONESTY_DISCLAIMER])).map((n, i) => (
                        <div key={i}>{armL(n)}</div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </AdSec>

          <AdSec
            title={armL('🏋️ Рабочие максимумы (для прогрессии веса)')}
            hint={armL('Веса теперь используются в плане (вес = workMax × %; PRO: тяж 82%, техника 60%, памп 68%).')}
            collapsible
            defaultOpen={false}
            summary={summWm}
            status={Object.values(workMaxEdit).some((v) => v !== '') ? 'ok' : undefined}
          >
            <AdGrid cols="3">
              {[
                ['wrist_flexors', armL('Кисть (кг)')],
                ['pronators', armL('Пронация (кг)')],
                ['supinators', armL('Супинация (кг)')],
                ['brachialis', armL('Брахиалис (кг)')],
                ['grip_support', armL('Support RT/Axle (кг)')],
                ['grip_pinch', armL('Pinch (кг)')],
              ].map(([k, label]) => (
                <AdField key={k} label={label}>
                  <input
                    value={workMaxEdit[k] || ''}
                    onChange={(e) => setWorkMaxEdit((prev) => ({ ...prev, [k]: e.target.value }))}
                    placeholder="—"
                    inputMode="decimal"
                  />
                </AdField>
              ))}
            </AdGrid>
            {/* Аудит 2026-11: калибровка workMax одним тестом (5–8 повт @RIR 2 / холд). */}
            <div
              data-arm="calibration"
              style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--border-subtle)' }}
            >
              <div className="ad-sec-t">{armL('🧪 Калибровка (один замер → workMax)')}</div>
              <AdGrid cols="3">
                <AdField label={armL('Тест')}>
                  <EditorPopupSelect
                    ariaLabel={armL('Тест калибровки')}
                    title={armL('Тест калибровки')}
                    value={calEx}
                    options={[
                      { id: 'wrist_curl', label: armL('Сгибание кисти 5–8') },
                      { id: 'pronation_hold', label: armL('Пронация — холд') },
                      { id: 'cup_hold', label: armL('Cup — холд') },
                      { id: 'rolling_thunder', label: 'Rolling Thunder' },
                      { id: 'side_press', label: armL('Боковое') },
                      { id: 'coc', label: armL('Эспандер CoC') },
                    ]}
                    onChange={(value) => {
                      const v = value as ArmCalibrationExercise;
                      setCalEx(v);
                      // RT/боковое — сингл по протоколу; кисть — 5–8 повторов.
                      if (v === 'rolling_thunder' || v === 'side_press') setCalReps('1');
                      else if (v === 'wrist_curl') setCalReps('6');
                    }}
                    buttonStyle={{
                      width: '100%',
                      minHeight: 48,
                      padding: '10px 12px',
                      borderRadius: 'var(--ad-r-sm, 10px)',
                      background: 'var(--ad-field)',
                      border: '1px solid var(--ad-edge2)',
                      color: 'var(--ad-text)',
                      fontSize: 15,
                      textAlign: 'left',
                    }}
                  />
                </AdField>
                {calEx === 'coc' ? (
                  <AdField label={armL('Уровень CoC (0…4)')}>
                    <input
                      aria-label={armL('Уровень CoC')}
                      value={calCoc}
                      onChange={(e) => setCalCoc(e.target.value)}
                      inputMode="decimal"
                    />
                  </AdField>
                ) : (
                  <AdField label={armL('Вес, кг')}>
                    <input
                      aria-label={armL('Вес калибровки')}
                      value={calW}
                      onChange={(e) => setCalW(e.target.value)}
                      inputMode="decimal"
                      placeholder="—"
                    />
                  </AdField>
                )}
                {calEx === 'pronation_hold' || calEx === 'cup_hold' ? (
                  <AdField label={armL('Холд, с')}>
                    <input
                      aria-label={armL('Холд калибровки')}
                      value={calHold}
                      onChange={(e) => setCalHold(e.target.value)}
                      inputMode="decimal"
                    />
                  </AdField>
                ) : calEx === 'coc' ? (
                  <AdField label={armL('Заметка')}>
                    <span className="ad-muted">{armL('оценка по ступени')}</span>
                  </AdField>
                ) : (
                  <>
                    <AdField label={armL('Повторы')}>
                      <input
                        aria-label={armL('Повторы калибровки')}
                        value={calReps}
                        onChange={(e) => setCalReps(e.target.value)}
                        inputMode="numeric"
                      />
                    </AdField>
                    <AdField label="RIR">
                      <input
                        aria-label={armL('RIR калибровки')}
                        value={calRir}
                        onChange={(e) => setCalRir(e.target.value)}
                        inputMode="numeric"
                      />
                    </AdField>
                  </>
                )}
              </AdGrid>
              <AdBtn
                variant="ghost"
                block
                data-arm="calibration-apply"
                onClick={() => {
                  const entry: any = { exercise: calEx };
                  const w = parseFloat(calW);
                  if (Number.isFinite(w) && w > 0) entry.weightKg = w;
                  if (calEx === 'coc') {
                    // Без клампа: движок отклонит уровень вне 0…4 и покажет «не распознано».
                    const lvl = parseFloat(calCoc);
                    entry.cocLevel = Number.isFinite(lvl) ? lvl : 0;
                  } else if (calEx === 'pronation_hold' || calEx === 'cup_hold') {
                    entry.holdSec = parseFloat(calHold) || 0;
                  } else {
                    // Пустые повторы ≠ 1: для сгибания кисти максимум не из чего считать.
                    const reps = parseInt(calReps, 10);
                    if (Number.isFinite(reps)) entry.reps = reps;
                    entry.rir = parseFloat(calRir) || 0;
                  }
                  const res = calibrateArmWorkMax([entry], {
                    bodyWeightKg: parseFloat(proBw) || profileSnapshot.bodyWeightKg,
                  });
                  const patch = Object.entries(res.workMaxPatch);
                  if (!patch.length) {
                    flash(armL('⚠ Калибровка: нужны вес и повторы/холд — иначе максимум не из чего считать'));
                    return;
                  }
                  setWorkMaxEdit((prev) => {
                    const next = { ...prev };
                    // Не понижаем уже заданный максимум прокси-замером (cup-холд vs сгибание).
                    for (const [k, v] of patch) next[k] = String(Math.max(Number(prev[k]) || 0, v));
                    return next;
                  });
                  if (res.level) setLevel(BENCH_LEVEL_TO_ARM[res.level] || level);
                  flash(
                    armL(
                      `🧪 Калибровка (${res.confidence}): ${patch
                        .map(([k, v]) => armL(`${armL(ARM_MUSCLE_RU[k] || k)} ${v} кг`))
                        .join(', ')}`,
                    ),
                  );
                }}
              >
                {armL('🧪 Рассчитать workMax')}
              </AdBtn>
              <AdBtn
                variant="ghost"
                block
                data-arm="calibration-from-test"
                disabled={!testWeekCal || testWeekCal.entries.length === 0}
                onClick={() => {
                  const res = testWeekCal?.result;
                  if (!testWeekCal || !res || testWeekCal.entries.length === 0) {
                    flash(armL('⚠ В тестовой неделе нет заполненных замеров — впишите вес/время в упражнения теста'));
                    return;
                  }
                  const patch = Object.entries(res.workMaxPatch);
                  if (!patch.length) {
                    flash(armL('⚠ Замеры тестовой недели не распознаны — нужны вес и повторы/холд'));
                    return;
                  }
                  // Тот же max-мерж, что и у ручной калибровки: прокси-замер не понижает максимум.
                  setWorkMaxEdit((prev) => {
                    const next = { ...prev };
                    for (const [k, v] of patch) next[k] = String(Math.max(Number(prev[k]) || 0, v));
                    return next;
                  });
                  if (res.level) setLevel(BENCH_LEVEL_TO_ARM[res.level] || level);
                  flash(
                    armL(
                      `🧪 Из тестовой недели (${res.confidence}): ${armCountName(
                        patch.length,
                        RU_MEASUREMENTS,
                        lang,
                        ['measurement', 'measurements'],
                        ['medición', 'mediciones'],
                      )} → ${patch.map(([k, v]) => armL(`${armL(ARM_MUSCLE_RU[k] || k)} ${v} кг`)).join(', ')}${
                        res.level
                          ? armL(
                              ` · уровень ${armL(
                                ARM_LEVEL_LABEL[BENCH_LEVEL_TO_ARM[res.level] || res.level] ||
                                  BENCH_LEVEL_TO_ARM[res.level] ||
                                  res.level,
                              )}`,
                            )
                          : ''
                      } — пересоберите план`,
                    ),
                  );
                }}
              >
                {armL('🧪 Взять из тестовой недели')}
              </AdBtn>
              <AdSwitch
                checked={calPending}
                onChange={setCalPending}
                label={armL('Неделя 1 — калибровочная (тестовый блок, workMax пока нет)')}
              />
              <div className="ad-row" style={{ display: 'flex', gap: 8, alignItems: 'end', marginTop: 6 }}>
                <AdField label={armL('Тестовая неделя каждые N нед (0 = выкл)')}>
                  <input
                    aria-label={armL('Тестовая неделя каждые N недель')}
                    value={testEvery}
                    onChange={(e) => setTestEvery(e.target.value)}
                    inputMode="numeric"
                    style={{ width: 90 }}
                  />
                </AdField>
              </div>
              <AdSwitch
                checked={covPrio}
                onChange={setCovPrio}
                label={armL('Приоритет покрытия: +2 упражнения в сессии, частота 2×/нед')}
              />
              {covPrio && (
                <div className="ad-muted" style={{ fontSize: 11 }} data-arm="coverage-hint">
                  {armL('Сессия станет 8–9 упражнений (дольше на ~10–15 мин). По умолчанию — канон 6–7.')}
                </div>
              )}
              <AdSwitch
                checked={bicepsEmph}
                onChange={setBicepsEmph}
                label={armL('Акценты головок бицепса: наклон / скамья Скотта по неделям')}
              />
            </div>
            {/* Roadmap §5 п.8: технический курикулум — 8 дриллов, стадии, чек-лист ошибок. */}
            <div
              data-arm="technique"
              style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--border-subtle)' }}
            >
              <div className="ad-sec-t">{armL('🧭 Техника: курикулум (1 дрилл/нед)')}</div>
              <div className="ad-muted" style={{ fontSize: 12, marginBottom: 6 }}>
                {armL('Прогрессия — практика: изометрия → 70% → 90% → 100%. Сначала чек-лист ошибок, потом вес.')}
              </div>
              {Array.isArray((viewPlan as any)?.techniqueCurriculum) &&
                (viewPlan as any).techniqueCurriculum.length > 0 && (
                  <div className="ad-muted" style={{ fontSize: 12, marginBottom: 6 }} data-arm="technique-plan">
                    {armL('В плане:')}{' '}
                    {(() => {
                      const list = (viewPlan as any).techniqueCurriculum as Array<any>;
                      const first = list[0];
                      return armL(
                        `${armCountName(
                          list.length,
                          RU_DRILLS,
                          lang,
                          ['drill', 'drills'],
                          ['ejercicio', 'ejercicios'],
                        )}. Неделя ${first.week}: ${armL(first.name)} — ${armL(first.label)}${
                          first.embeddedIn ? ` → «${first.embeddedIn}»` : ''
                        }.`,
                      );
                    })()}
                  </div>
                )}
              <details>
                <summary
                  style={{ cursor: 'pointer', fontSize: 13, minHeight: 44, display: 'flex', alignItems: 'center' }}
                >
                  {armL('8 дриллов и чек-лист ошибок')}
                </summary>
                <ul style={{ margin: '6px 0 0 16px', padding: 0, fontSize: 12 }}>
                  {ARM_TECHNIQUE_DRILLS.map((d) => (
                    <li key={d.id} style={{ marginBottom: 6 }}>
                      <b>{armL(d.name)}</b> — {armL(d.focus)}
                      <div className="ad-muted">
                        {armL('Ошибки: ')}
                        {armLDeep(d.errors).join('; ')}
                      </div>
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          </AdSec>

          <AdSec
            title={armL('🏆 PRO: старт WAF')}
            hint={armL('Руки L/R · бенчи · дневник · спарринг')}
            collapsible
            defaultOpen={false}
            summary={summPro}
            status={proBw || proAge || proDate || proLeft || proRight ? 'ok' : undefined}
          >
            <AdGrid cols="3">
              <AdField label={armL('Вес, кг')}>
                <input value={proBw} onChange={(e) => setProBw(e.target.value)} placeholder="84" inputMode="decimal" />
              </AdField>
              <AdField label={armL('Возраст')}>
                <input
                  value={proAge}
                  onChange={(e) => setProAge(e.target.value)}
                  placeholder="30"
                  inputMode="numeric"
                />
              </AdField>
              <div>
                <div className="ad-fl">{armL('Рука')}</div>
                <div className="ad-chips">
                  {[
                    { id: 'both', label: armL('Обе (2 зачёта)') },
                    { id: 'left', label: armL('Левая') },
                    { id: 'right', label: armL('Правая') },
                  ].map((o) => (
                    <AdChip key={o.id} active={proArm === o.id} onClick={() => setProArm(o.id)}>
                      {o.label}
                    </AdChip>
                  ))}
                </div>
              </div>
              {/* Wave-1 Э1.5: Para доезжает до плана. Подписи классов — официальные
                  аббревиатуры WAF, поэтому чипы помечены кодом, а не расшифровкой. */}
              <div>
                <div className="ad-fl">{armL('Para-класс WAF (паралимпийские классы)')}</div>
                <div className="ad-chips">
                  {(['none', 'PID', 'PIU', 'PIDH', 'PIUH', 'VI', 'HI', 'CPD', 'CPU'] as WafParaClass[]).map((p) => (
                    <AdChip key={p} active={proPara === p} onClick={() => setProPara(p)}>
                      {p === 'none' ? armL('Нет') : p}
                    </AdChip>
                  ))}
                </div>
              </div>
              <AdField label={armL('Дата старта')}>
                <input type="date" value={proDate} onChange={(e) => setProDate(e.target.value)} />
              </AdField>
              <AdField label={armL('Целевой вес, кг')}>
                <input
                  value={proTargetW}
                  onChange={(e) => setProTargetW(e.target.value)}
                  placeholder="85"
                  inputMode="decimal"
                />
              </AdField>
              <div>
                <div className="ad-fl">{armL('Спарринг')}</div>
                <div className="ad-chips">
                  {[
                    { id: 'off', label: armL('Выкл') },
                    { id: '70', label: armL('70% техника') },
                    { id: '90', label: armL('90% контроль') },
                    { id: '100', label: armL('100% (тяжёлая неделя)') },
                  ].map((o) => (
                    <AdChip key={o.id} active={proSpar === o.id} onClick={() => setProSpar(o.id)}>
                      {o.label}
                    </AdChip>
                  ))}
                </div>
              </div>
              <AdField label={armL('Сила левой, кг')}>
                <input
                  value={proLeft}
                  onChange={(e) => setProLeft(e.target.value)}
                  placeholder="—"
                  inputMode="decimal"
                />
              </AdField>
              <AdField label={armL('Сила правой, кг')}>
                <input
                  value={proRight}
                  onChange={(e) => setProRight(e.target.value)}
                  placeholder="—"
                  inputMode="decimal"
                />
              </AdField>
              <AdField label={armL('Партнёр Δ, кг')}>
                <input
                  value={proSparDelta}
                  onChange={(e) => setProSparDelta(e.target.value)}
                  placeholder="0"
                  inputMode="decimal"
                />
              </AdField>
              <AdField label={armL('RT бенч, кг')}>
                <input
                  value={proBenchRt}
                  onChange={(e) => setProBenchRt(e.target.value)}
                  placeholder="—"
                  inputMode="decimal"
                />
              </AdField>
              <AdField label={armL('Axle, кг')}>
                <input
                  value={proBenchAxle}
                  onChange={(e) => setProBenchAxle(e.target.value)}
                  placeholder="—"
                  inputMode="decimal"
                />
              </AdField>
              <AdField label={armL('Щипок, кг')}>
                <input
                  value={proBenchPinch}
                  onChange={(e) => setProBenchPinch(e.target.value)}
                  placeholder="—"
                  inputMode="decimal"
                />
              </AdField>
              <AdField label={armL('Hub, кг')}>
                <input
                  data-arm="bench-hub"
                  value={proBenchHub}
                  onChange={(e) => setProBenchHub(e.target.value)}
                  placeholder="—"
                  inputMode="decimal"
                />
              </AdField>
              <AdField label={armL('Сгибание кисти, фунт')}>
                <input
                  value={proBenchWristLb}
                  onChange={(e) => setProBenchWristLb(e.target.value)}
                  placeholder="—"
                  inputMode="decimal"
                />
              </AdField>
              <AdField label={armL('Пронация, с')}>
                <input
                  value={proBenchPron}
                  onChange={(e) => setProBenchPron(e.target.value)}
                  placeholder="—"
                  inputMode="numeric"
                />
              </AdField>
              <AdField label={armL('Боковое, кг')}>
                <input
                  value={proBenchSide}
                  onChange={(e) => setProBenchSide(e.target.value)}
                  placeholder="—"
                  inputMode="decimal"
                />
              </AdField>
              <AdField label={armL('Cup-холд, с')}>
                <input
                  value={proBenchCupHold}
                  onChange={(e) => setProBenchCupHold(e.target.value)}
                  placeholder="—"
                  inputMode="numeric"
                />
              </AdField>
              <AdField label={armL('CoC (уровень)')}>
                <input
                  value={proBenchCoc}
                  onChange={(e) => setProBenchCoc(e.target.value)}
                  placeholder="0…4"
                  inputMode="decimal"
                />
              </AdField>
              <AdField label={armL('sRPE (дневник)')}>
                <input
                  value={proSrpe}
                  onChange={(e) => setProSrpe(e.target.value)}
                  placeholder="—"
                  inputMode="decimal"
                />
              </AdField>
              <AdField label={armL('Боль локтя 0-10')}>
                <input
                  value={proElbow}
                  onChange={(e) => setProElbow(e.target.value)}
                  placeholder="—"
                  inputMode="decimal"
                />
              </AdField>
            </AdGrid>
            <div className="ad-row">
              <AdSwitch checked={proSupermatch} onChange={setProSupermatch} label={armL('Суперматч best-of-5/6')} />
              <AdSwitch checked={proStrap} onChange={setProStrap} label={armL('Ожидается ремень')} />
            </div>
            {(proBw || proAge || proPara !== 'none') &&
              (() => {
                try {
                  const card = buildWafStartCard({
                    sex: profileSnapshot.sex,
                    ageYears: parseFloat(proAge) || 30,
                    bodyWeightKg: parseFloat(proBw) || 80,
                    arm: proArm as any,
                    para: proPara,
                  });
                  return (
                    <div className="ad-tip">
                      WAF {armL(WAF_AGE_GROUP_RU[card.ageGroup] || card.ageGroup)}
                      {armL(' · кат. ')}
                      {armL(card.weightClass.label)}
                      {card.weightClass.label !== 'Open' ? armL(' кг') : ''} · {armL(card.weighInNote)}
                      {proPara !== 'none' ? ` · Para ${proPara}` : ''}
                      {card.weightNote ? (
                        <div className="ad-finding" data-level="warn" data-arm="waf-weight-note">
                          ⚠ {armL(card.weightNote)}
                        </div>
                      ) : null}
                      {card.eligibilityNote ? (
                        <div className="ad-finding" data-level="warn" data-arm="waf-eligibility-note">
                          {armL(card.eligibilityNote)}
                        </div>
                      ) : null}
                      {card.approxNote ? (
                        <div className="ad-finding" data-level="warn" data-arm="waf-approx-note">
                          ⚠ {armL(card.approxNote)}
                        </div>
                      ) : null}
                      {card.multiEntryNote ? (
                        <div className="ad-muted" data-arm="waf-multi-entry">
                          {card.multiEntryNote}
                        </div>
                      ) : null}
                    </div>
                  );
                } catch {
                  return null;
                }
              })()}
            {proSupermatch &&
              (() => {
                const sm = buildSupermatchPlan({ level });
                return (
                  <div className="ad-tip">
                    {armL('Суперматч: ')}
                    {sm.rounds.length}
                    {armL(' раундов × ')}
                    {sm.rounds[0]?.fightSec}
                    {armL('с / отдых ')}
                    {sm.rounds[0]?.restSec}
                    {armL('с · TUT ')}
                    {sm.totalTimeUnderTensionSec}
                    {armL('с — пин-холды в слабом углу + скорость.')}
                  </div>
                );
              })()}
            {proLeft &&
              proRight &&
              (() => {
                try {
                  const b = planBilateralVolume({
                    leftKg: parseFloat(proLeft),
                    rightKg: parseFloat(proRight),
                    baseSets: 10,
                    mrvSets: 16,
                  });
                  if (b.asymmetryPct == null) return null;
                  return (
                    <div className="ad-tip">
                      {armL('L/R: асимметрия ')}
                      {b.asymmetryPct}% — {armL(b.note)}
                    </div>
                  );
                } catch {
                  return null;
                }
              })()}
            {proBw &&
              proTargetW &&
              proDate &&
              (() => {
                try {
                  // P1-8 было→стало: превью «Сгонка» считало недели от сегодня и
                  // игнорировало дату начала плана — теперь якорь planStartDate.
                  // Только будущая валидная дата старта (прошлое/сегодня не даём
                  // weeksUntilStart клампить к 1 неделе); якорь позже старта — отказ.
                  if (!isIsoDate(proDate)) {
                    return <div className="ad-tip">{armL('Сгонка: дата старта некорректна — не рассчитана.')}</div>;
                  }
                  if (proDate <= localIsoDate()) {
                    return (
                      <div className="ad-tip">
                        {armL('Сгонка: дата старта уже прошла или сегодня — не рассчитана.')}
                      </div>
                    );
                  }
                  const anchor = isIsoDate(planStartDate) ? planStartDate : undefined;
                  if (anchor && anchor > proDate) {
                    return (
                      <div className="ad-tip">{armL('Сгонка: дата начала плана позже старта — не рассчитана.')}</div>
                    );
                  }
                  const weeksOut = weeksUntilStart(anchor, proDate);
                  // P2: превью сгонки передаёт те же safety-поля, что builder-input:
                  // возраст из формы/профиля, методы/наблюдение/согласие — из inputSnapshot
                  // (отдельных полей формы для них нет; без снимка поведение прежнее).
                  const cutSnap: any =
                    viewPlan?.inputSnapshot && typeof viewPlan.inputSnapshot === 'object'
                      ? viewPlan.inputSnapshot
                      : builtPlan?.inputSnapshot && typeof builtPlan.inputSnapshot === 'object'
                        ? builtPlan.inputSnapshot
                        : null;
                  const previewAge = parseFloat(proAge) > 0 ? parseFloat(proAge) : profileSnapshot.ageYears;
                  const cut = planWeightCut({
                    startKg: parseFloat(proBw),
                    targetKg: parseFloat(proTargetW),
                    weeksOut,
                    sex: profileSnapshot.sex,
                    ...(previewAge != null && Number.isFinite(Number(previewAge))
                      ? { ageYears: Number(previewAge) }
                      : {}),
                    ...(Array.isArray(cutSnap?.weightCutMethods)
                      ? { methods: cutSnap.weightCutMethods.map((x: unknown) => String(x)) }
                      : {}),
                    ...(typeof cutSnap?.weightCutSupervised === 'boolean'
                      ? { supervisedByDoctor: cutSnap.weightCutSupervised }
                      : {}),
                    ...(typeof cutSnap?.weightCutGuardianConsent === 'boolean'
                      ? { guardianConsent: cutSnap.weightCutGuardianConsent }
                      : {}),
                  });
                  return (
                    <div className="ad-tip">
                      {armL('Сгонка: ')}
                      {armL(cut.note)}
                    </div>
                  );
                } catch {
                  return null;
                }
              })()}
            <div>
              <div className="ad-muted">
                {armL('WAF-фолы (')}
                {WAF_FOULS_OUT_AFTER}
                {armL(' фола = поражение):')}
              </div>
              <div className="ad-chips">
                {WAF_FOULS.map((f) => (
                  <span
                    key={f.id}
                    title={armL(`${armL(f.what)} Профилактика: ${armL(f.prevention)}`)}
                    className="ad-tag"
                  >
                    {armL(f.name)}
                  </span>
                ))}
              </div>
            </div>
          </AdSec>

          <AdCta>
            <AdBtn variant="primary" block hero onClick={() => setStep('grip')}>
              {armL('Далее: Стол и хват →')}
            </AdBtn>
            <AdBtn variant="ghost" block onClick={() => setStep('params')}>
              {armL('← Назад')}
            </AdBtn>
          </AdCta>
        </AdCard>
      )}

      {step === 'grip' && (
        <AdCard className="ad-stepview">
          <div>
            <ArmTechniqueCard
              onApplyWeak={(ws) => setWeakPoints(ws.slice(0, 2))}
              onSaveError={() => flash(armL('⚠ Не сохранено: хранилище недоступно'))}
            />
          </div>

          <ArmGripCard
            onApplyWeak={(ws) => setWeakPoints(ws.slice(0, 2))}
            onSaveError={() => flash(armL('⚠ Не сохранено: хранилище недоступно'))}
          />
          <div className="ad-muted">
            {armL('Рекомендация — ')}
            {armL(best?.name || '')}.
          </div>
          {GRIP_GROUPS.map((g) => (
            <AdSec
              key={g.title}
              title={armL(g.title)}
              hook="grip-group"
              collapsible
              defaultOpen={false}
              summary={armL(`${g.ids.length} снар.`)}
            >
              <div className="ad-list">
                {g.ids.map((id) => {
                  const spec = GRIP_IMPLEMENTS[id];
                  if (!spec) return null;
                  return (
                    <div key={id} className="ad-sec ad-bio" data-valid="na" data-arm="grip-impl">
                      <div className="ad-row">
                        <span>
                          <b>{armL(spec.name)}</b>
                        </span>
                        <span className="ad-tag ad-angle">⌀{spec.diameterMm}</span>
                        {spec.rotating ? <span className="ad-tag">{armL('вращ.')}</span> : null}
                        <span className="ad-tag">{armL(spec.allowedGrips.join('/'))}</span>
                        {spec.strapsAllowed ? (
                          <span className="ad-tag">{armL('лямки ✓')}</span>
                        ) : (
                          <span className="ad-tag">{armL('без лямок')}</span>
                        )}
                      </div>
                      <div className="ad-volbar" aria-hidden>
                        <span style={{ width: `${Math.min(100, Math.round((spec.diameterMm / 76) * 100))}%` }} />
                      </div>
                      <div className="ad-muted">{armL(spec.description)}</div>
                    </div>
                  );
                })}
              </div>
            </AdSec>
          ))}
          <AdSec
            title={armL('🥇 TOP: матчап · скорость')}
            hint={armL('Лестница · sim · календарь')}
            collapsible
            defaultOpen={false}
            summary={summTop}
            status={
              topOpp !== 'unknown' || topRfd || topSim || topContinuity || topGripAuto || topLadder || cycId
                ? 'ok'
                : undefined
            }
          >
            <AdGrid cols="3">
              <div>
                <div className="ad-fl">{armL('Стиль оппонента')}</div>
                <div className="ad-chips">
                  {[
                    { id: 'unknown', label: armL('Неизвестен') },
                    { id: 'hook', label: armL('Хук') },
                    { id: 'toproll', label: armL('Топролл') },
                    { id: 'press', label: armL('Пресс') },
                    { id: 'balanced', label: armL('Универсал') },
                  ].map((o) => (
                    <AdChip key={o.id} active={topOpp === o.id} onClick={() => setTopOpp(o.id)}>
                      {o.label}
                    </AdChip>
                  ))}
                </div>
              </div>
              <div>
                <div className="ad-fl">{armL('Рука оппонента')}</div>
                <div className="ad-chips">
                  {[
                    { id: 'unknown', label: armL('Неизвестно') },
                    { id: 'high', label: armL('Верхний') },
                    { id: 'low', label: armL('Нижний') },
                    { id: 'neutral', label: armL('Нейтраль') },
                  ].map((o) => (
                    <AdChip key={o.id} active={topOppHand === o.id} onClick={() => setTopOppHand(o.id)}>
                      {o.label}
                    </AdChip>
                  ))}
                </div>
              </div>
              <AdField label={armL('Оппонент Δ, кг (+ тяжелее)')}>
                <input value={topWD} onChange={(e) => setTopWD(e.target.value)} placeholder="0" inputMode="decimal" />
              </AdField>
              <AdSheetSelect
                label={armL('Имплемент (лестница)')}
                value={topLadder}
                onChange={setTopLadder}
                hook="top-ladder"
                options={[
                  { id: '', label: '—' },
                  { id: 'fat_gripz', label: 'Fat Gripz', desc: armL('Накладки 50мм') },
                  { id: 'rolling_thunder', label: 'Rolling Thunder', desc: armL('Вращающаяся ручка 60мм') },
                  { id: 'apollon_axle', label: 'Axle', desc: armL('Apollon Axle 2″ (51 мм)') },
                  { id: 'saxon_bar', label: 'Saxon', desc: armL('Щипок 76мм') },
                  { id: 'pinch_block', label: 'Pinch Block', desc: armL('Блок щипок') },
                  { id: 'hub', label: 'Hub', desc: armL('Хаб IronMind') },
                  { id: 'coc_bullet', label: 'CoC Bullet', desc: armL('Эспандер + патрон') },
                ]}
              />
              <AdField label={armL('Результат (кг/с)')}>
                <input
                  value={topLadderVal}
                  onChange={(e) => setTopLadderVal(e.target.value)}
                  placeholder="—"
                  inputMode="decimal"
                />
              </AdField>
              <div>
                <div className="ad-fl">{armL('Приоритет старта')}</div>
                <div className="ad-chips">
                  {[
                    { id: 'A', label: armL('A (тейпер 3н)') },
                    { id: 'B', label: armL('B (тейпер 2н)') },
                    { id: 'C', label: armL('C (без тейпера)') },
                  ].map((o) => (
                    <AdChip key={o.id} active={topCalPrio === o.id} onClick={() => setTopCalPrio(o.id)}>
                      {o.label}
                    </AdChip>
                  ))}
                </div>
              </div>
              <div>
                <div className="ad-fl">{armL('Серия')}</div>
                <div className="ad-chips">
                  {[
                    { id: 'local', label: armL('Локальный') },
                    { id: 'waf_worlds', label: 'WAF Worlds' },
                    { id: 'east_vs_west', label: 'East-vs-West' },
                    { id: 'super_series', label: 'Super Series' },
                  ].map((o) => (
                    <AdChip key={o.id} active={topCalSeries === o.id} onClick={() => setTopCalSeries(o.id)}>
                      {o.label}
                    </AdChip>
                  ))}
                </div>
              </div>
              <AdSheetSelect
                label={armL('Grip-RPE неделя')}
                value={topGripWeek}
                onChange={setTopGripWeek}
                options={[
                  { id: '', label: armL('Авто') },
                  { id: '1', label: armL('1 (объём)') },
                  { id: '2', label: armL('2 (объём)') },
                  { id: '3', label: armL('3 (интенс.)') },
                  { id: '4', label: armL('4 (делоад)') },
                ]}
              />
              <AdSheetSelect
                label={armL('Grip-RPE фаза')}
                value={topGripPhase}
                onChange={setTopGripPhase}
                options={[
                  { id: 'auto', label: armL('Авто') },
                  { id: 'volume', label: armL('Объём RPE7') },
                  { id: 'intensification', label: armL('Интенс. RPE8') },
                  { id: 'peak', label: armL('Пик RPE9') },
                  { id: 'deload', label: armL('Делоад') },
                ]}
              />
              <AdField label={armL('Тяж. хвата/нед (CNS)')}>
                <input
                  value={topHeavy}
                  onChange={(e) => setTopHeavy(e.target.value)}
                  placeholder="—"
                  inputMode="numeric"
                />
              </AdField>
              <AdField label={armL('Часов с тяж. тяг')}>
                <input
                  value={topPullH}
                  onChange={(e) => setTopPullH(e.target.value)}
                  placeholder="72"
                  inputMode="decimal"
                />
              </AdField>
            </AdGrid>
            <div className="ad-row">
              <AdSwitch checked={topRfd} onChange={setTopRfd} label={armL('RFD-скорость (5×3 RPE8)')} />
              <AdSwitch checked={topSim} onChange={setTopSim} label={armL('Симуляция старта — неделя')} />
              <AdSwitch
                checked={topContinuity}
                onChange={setTopContinuity}
                label={armL('🔗 С прошлого плана (+2.5% веса)')}
              />
              <AdSwitch checked={topGripAuto} onChange={setTopGripAuto} label={armL('🌊 Grip-RPE авто-волна')} />
            </div>
            {topRfd && rfdEstimated && (
              <div className="ad-tip">
                {armL('⚠ F100 здесь — ')}
                <b>{armL('оценка')}</b>{' '}
                {armL(
                  ' по пробе «сила + время» (реконструкция), а не отсечка прибора на 100 мс. Она выбирает тип RFD-сессии и дозу, поэтому относитесь к ней как к ориентиру: доведите F100 до измеренного (FB5k / высокоскоростная камера) — и блок станет точнее.',
                )}
              </div>
            )}
            {(topOpp !== 'unknown' || topWD) &&
              (() => {
                try {
                  const mp = profileOpponent({
                    myTechnique: technique,
                    oppStyle: topOpp,
                    oppHand: topOppHand,
                    weightDeltaKg: parseFloat(topWD) || 0,
                    strapExpected: proStrap,
                  });
                  return (
                    <div className="ad-tip">
                      {armL('Матчап: ')}
                      {armL(mp.note)}
                      {armL(' Приоритет:')}{' '}
                      {mp.priorityMuscles
                        .slice(0, 3)
                        .map((m: string) => armL(ARM_MUSCLE_RU[m as keyof typeof ARM_MUSCLE_RU] || m))
                        .join(', ')}
                      .
                    </div>
                  );
                } catch {
                  return null;
                }
              })()}
            {topLadder &&
              (() => {
                try {
                  const sex = profileSnapshot.sex || 'male';
                  return (
                    <div className="ad-tip">{armL(ladderAdvice(topLadder, parseFloat(topLadderVal) || 0, sex))}</div>
                  );
                } catch {
                  return null;
                }
              })()}
            {proDate &&
              topSim &&
              (() => {
                try {
                  const sim = buildContestSimWeek({
                    level,
                    discipline,
                    strapExpected: proStrap,
                    targetKg: parseFloat(proTargetW) || undefined,
                    supermatch: proSupermatch,
                  });
                  return (
                    <div className="ad-tip">
                      {armL(sim.note)}
                      {armL(' Чеклист: ')}
                      {armLDeep(sim.checklist).slice(0, 3).join(' · ')}.
                    </div>
                  );
                } catch {
                  return null;
                }
              })()}
            {proDate &&
              (() => {
                try {
                  const cal = buildArmCalendar({ startIso: proDate, priority: topCalPrio, series: topCalSeries });
                  const year = topCalSeries !== 'local' ? superSeriesYear(topCalSeries) : null;
                  return (
                    <div className="ad-tip">
                      {armL('Календарь: ')}
                      {armL(cal.note)}
                      {year ? armL(` Год: ${armL(year.note)}.`) : ''}
                    </div>
                  );
                } catch {
                  return null;
                }
              })()}
            {(topGripWeek || topGripPhase !== 'auto') &&
              (() => {
                try {
                  const g = buildGripRpe({
                    week: parseInt(topGripWeek) || 1,
                    phase: topGripPhase !== 'auto' ? topGripPhase : undefined,
                  });
                  return (
                    <div className="ad-tip">
                      Grip-RPE: {armL(g.note)}
                      {armL(' Экстензоры ')}
                      {g.extensor.sets}×{g.extensor.reps}
                      {armL(' обязательно.')}
                    </div>
                  );
                } catch {
                  return null;
                }
              })()}
          </AdSec>

          <AdCta>
            <AdBtn variant="primary" block hero onClick={() => setStep('split')}>
              {armL('Далее: Сплит и цикл →')}
            </AdBtn>
            <AdBtn variant="ghost" block onClick={() => setStep('athlete')}>
              {armL('← Назад')}
            </AdBtn>
          </AdCta>
        </AdCard>
      )}

      {step === 'split' && (
        <AdCard className="ad-stepview">
          <AdSec
            title={armL('🗓 Выбор сплита')}
            hint={armL(`Ранжирование по уровню/цели/технике/хвату/дням (${daysPerWeek}/нед). Зелёный — лучший.`)}
          >
            <AdSwitch
              checked={strictDays}
              onChange={setStrictDays}
              label={armL(`Только точная частота ${daysPerWeek}×/нед`)}
            />
            <SplitList ranked={rankedShown} patternId={patternId} onPick={pickSplit} />
            {/* 26.10.2026 (§11 п.2): частота и ёмкость дня — отдельным отчётом,
                а не только скорингом (раньше пользователь не видел ни того, ни другого). */}
            {rankedShown.length > 0 && (
              <div className="ad-tip" data-arm="split-report">
                {armLDeep(armSplitReport(rankedShown[0], level).lines).join(' · ')}
              </div>
            )}
          </AdSec>
          <AdSec
            title={armL('📚 Именной цикл')}
            hint={armL('Выбор цикла ставит его недели (точное совпадение, согласие не нужно). Пусто = обычный план.')}
            collapsible
            defaultOpen={false}
            summary={summCyc}
            status={cycId ? 'ok' : undefined}
          >
            {rankedCycles.length > 0 && (
              <CyclePickerList
                items={rankedCycles}
                cycId={cycId}
                onPick={pickCycleId}
                levelRu={CYC_LEVEL_RU}
                phaseRu={CYC_PHASE_RU}
              />
            )}
            <AdGrid cols="2">
              <AdSheetSelect
                label={armL('Цикл')}
                value={cycId}
                onChange={pickCycleId}
                hook="cycle-select"
                options={[
                  { id: '', label: armL('— обычный план —'), desc: armL('параметрический план без шаблона') },
                  ...ARM_CYCLE_LIBRARY.map((c) => ({
                    id: c.id,
                    label: armL(`${armL(c.name)} (${c.weeks}н)`),
                    desc: armL(`${c.daysPerWeek}×/нед · ${c.rpe}`),
                  })),
                ]}
              />
              <AdSheetSelect
                label={armL('Медли (армлифтинг)')}
                value={cycMedley}
                onChange={setCycMedley}
                options={[{ id: '', label: '—' }, ...ARM_MEDLEYS.map((m) => ({ id: m.id, label: m.name }))]}
              />
              <AdField label={armL('Коррекция %/нед (СРЦ 0.5)')}>
                <input
                  value={cycCorr}
                  onChange={(e) => setCycCorr(e.target.value)}
                  placeholder="0.5"
                  inputMode="decimal"
                />
                {pctOutOfRange(cycCorr) && (
                  <span className="ad-tip" data-arm="pct-range-warn">
                    {armL('⚠ Вне 0–5 %/нед — не применено')}
                  </span>
                )}
              </AdField>
              <AdField label={armL('PRO-5: цикл %/нед (вместо коррекции)')}>
                <input
                  value={cycPct}
                  onChange={(e) => setCycPct(e.target.value)}
                  placeholder="—"
                  inputMode="decimal"
                  aria-label={armL('Цикл процентов в неделю')}
                />
                {pctOutOfRange(cycPct) && (
                  <span className="ad-tip" data-arm="pct-range-warn">
                    {armL('⚠ Вне 0–5 %/нед — не применено')}
                  </span>
                )}
              </AdField>
              <AdField label={armL('PRO-5: мезо-ставка % (кросс-мезо)')}>
                <input
                  value={cycMeso}
                  onChange={(e) => setCycMeso(e.target.value)}
                  placeholder="—"
                  inputMode="decimal"
                  aria-label={armL('Мезо-ставка процентов')}
                />
                {pctOutOfRange(cycMeso) && (
                  <span className="ad-tip" data-arm="pct-range-warn">
                    {armL('⚠ Вне 0–5 %/нед — не применено')}
                  </span>
                )}
              </AdField>
              <AdSheetSelect
                label={armL('CoC рабочий')}
                value={cycCoc}
                onChange={setCycCoc}
                options={[
                  { id: '', label: '—' },
                  { id: 'guide', label: 'Guide', desc: armL('разминка') },
                  { id: 'sport', label: 'Sport', desc: armL('база') },
                  { id: 'trainer', label: 'Trainer', desc: armL('переходный') },
                  { id: 'no1', label: '№1' },
                  { id: 'no1_5', label: '№1.5' },
                  { id: 'no2', label: '№2' },
                  { id: 'no2_5', label: '№2.5' },
                  { id: 'no3', label: '№3', desc: armL('элита') },
                ]}
              />
              <div>
                <div className="ad-fl">{armL('Тыквенная рука (Ларратт)')}</div>
                <div className="ad-chips">
                  {[
                    { id: '', label: '—' },
                    { id: 'left', label: armL('Левая') },
                    { id: 'right', label: armL('Правая') },
                  ].map((o) => (
                    <AdChip key={o.id || 'none'} active={cycPumpkin === o.id} onClick={() => setCycPumpkin(o.id)}>
                      {o.label}
                    </AdChip>
                  ))}
                </div>
              </div>
            </AdGrid>
            <div className="ad-row">
              <AdSwitch
                checked={cycConsent}
                onChange={setCycConsent}
                label={armL('Согласен на растяжение/сжатие цикла')}
              />
              <AdSwitch checked={cycFlat} onChange={setCycFlat} label={armL('Плоская пирамида (Бомпа)')} />
              <AdSwitch checked={cycBlood} onChange={setCycBlood} label={armL('Приток крови 100×')} />
              <AdSwitch checked={cycNever} onChange={setCycNever} label={armL('Без отказов')} />
              <AdSwitch checked={cycSingles} onChange={setCycSingles} label={armL('Тяжёлые синглы 17–18')} />
              <AdSwitch checked={cycRpe} onChange={setCycRpe} label={armL('PRO-5: RIR по StrengthLog')} />
              {cycSingles && (
                <AdField label={armL('PRO-5: микрошаг синглов кг')}>
                  <input
                    value={cycStep}
                    onChange={(e) => setCycStep(e.target.value)}
                    placeholder="0.57"
                    inputMode="decimal"
                    aria-label={armL('Микрошаг синглов кг')}
                  />
                </AdField>
              )}
              {cycFlat && (
                <AdField label={armL('Стартовый вес пирамиды, кг')}>
                  <input
                    value={cycFlatW}
                    onChange={(e) => setCycFlatW(e.target.value)}
                    placeholder="—"
                    inputMode="decimal"
                    aria-label={armL('Стартовый вес пирамиды кг')}
                  />
                </AdField>
              )}
              <AdField label={armL('PRO-5: hook-кап сетов/нед')}>
                <input
                  value={cycHookCap}
                  onChange={(e) => setCycHookCap(e.target.value)}
                  placeholder="12"
                  inputMode="decimal"
                  aria-label={armL('Hook-кап сетов в неделю')}
                />
              </AdField>
              <AdSwitch checked={cycBrzenk} onChange={setCycBrzenk} label={armL('Брзенк 1+1')} />
              <AdSwitch checked={cycAkimov} onChange={setCycAkimov} label={armL('Акимов-крюк')} />
              {cycAkimov && <AdSwitch checked={cycComp} onChange={setCycComp} label={armL('Соревн. период')} />}
              <AdSwitch checked={cycFor} onChange={setCycFor} label={armL('ФОР-7 (для продвинутых)')} />
              <AdSwitch checked={cycAxisOn} onChange={setCycAxisOn} label={armL('Ось humerus-2026')} />
              {cycFor && (
                <AdSheetSelect
                  label={armL('ФОР-домен')}
                  value={cycForSpec}
                  onChange={setCycForSpec}
                  options={[
                    { id: 'support', label: armL('Поддержка') },
                    { id: 'crush', label: armL('Дробление') },
                    { id: 'pinch', label: armL('Щипок') },
                    { id: 'open', label: armL('Открытый') },
                    { id: 'wrist', label: armL('Кисть') },
                  ]}
                />
              )}
            </div>
            {cycAxisOn && (
              <AdSec title={armL('Ось кисть–локоть–плечо (что было):')}>
                <div className="ad-row">
                  <AdSwitch checked={axTrunk} onChange={setAxTrunk} label={armL('Скрут корпуса в атаку')} />
                  <AdSwitch checked={axMisalign} onChange={setAxMisalign} label={armL('Ось разорвана')} />
                  <AdSwitch checked={axBehind} onChange={setAxBehind} label={armL('Запястье позади плеча')} />
                  <AdSwitch checked={axDorsal} onChange={setAxDorsal} label={armL('Кисть разогнута назад')} />
                  <AdSwitch checked={axCold} onChange={setAxCold} label={armL('Холод без разминки')} />
                  {axCold && (
                    <AdSwitch
                      checked={axWarm}
                      onChange={setAxWarm}
                      label={armL('PRO-5: разминка 10–15 мин выполнена')}
                    />
                  )}
                  <AdSwitch checked={axDefense} onChange={setAxDefense} label={armL('Борьба из защиты')} />
                  <AdSwitch checked={axSideMax} onChange={setAxSideMax} label={armL('Макс бокового')} />
                </div>
              </AdSec>
            )}
            {cycMedley &&
              (() => {
                let events: Array<{ implement: string }> = [];
                try {
                  events = (getMedley(cycMedley)?.events || []) as Array<{ implement: string }>;
                } catch {
                  events = [];
                }
                if (!events.length) return null;
                return (
                  <AdSec title={armL('Попытки медли (факт → сводка):')}>
                    {events.map((ev, i) => (
                      <div key={i} className="ad-check">
                        {armL(ARM_IMPLEMENT_LABEL[ev.implement] || ev.implement)}
                        <input
                          aria-label={armL(`Попытка ${i + 1} кг`)}
                          value={medAttKg[i] || ''}
                          onChange={(e) => setMedAttKg((prev) => prev.map((v, j) => (j === i ? e.target.value : v)))}
                          placeholder={armL('кг')}
                          inputMode="decimal"
                        />
                        <button
                          type="button"
                          className="ad-chip"
                          data-active={medAttOk[i] !== false}
                          data-tone="green"
                          aria-pressed={medAttOk[i] !== false}
                          aria-label={armL(`Попытка ${i + 1} удачна`)}
                          onClick={() => setMedAttOk((prev) => prev.map((v, j) => (j === i ? v === false : v)))}
                          style={{ minHeight: 44 }}
                        >
                          {medAttOk[i] !== false ? armL('✓ зачёт') : armL('✕ срыв')}
                        </button>
                      </div>
                    ))}
                  </AdSec>
                );
              })()}
            {cycId &&
              (() => {
                try {
                  const f = fitCycleToWeeks(cycId, weeks);
                  const c = getArmCycle(cycId);
                  const prev = c
                    ? consentPreview({ fit: f.fit, cycleWeeks: c.weeks, targetWeeks: weeks, cycleName: c.name })
                    : null;
                  // PRO-5 P7: несочетаемый сплит чинится в 1 клик (вместо голого warning).
                  const splitFix = (() => {
                    try {
                      if (!c) return null;
                      const cur = patternId
                        ? (ARM_SPLIT_PATTERNS.find((p) => p.id === patternId) ?? ARM_SPLIT_PATTERNS[0])
                        : ARM_SPLIT_PATTERNS[0];
                      const curPerWeek = (cur.sessionsPerRotation * 7) / Math.max(1, cur.rotationDays);
                      if (Math.abs(curPerWeek - c.daysPerWeek) < 2) return null;
                      const sug = suggestSplitForCycle(
                        {
                          id: c.id,
                          name: c.name,
                          daysPerWeek: c.daysPerWeek,
                          tablePerWeek: c.tablePerWeek,
                          discipline: c.discipline,
                        },
                        ARM_SPLIT_PATTERNS as any,
                      );
                      if (!sug || sug.id === patternId) return null;
                      return sug;
                    } catch {
                      return null;
                    }
                  })();
                  return (
                    <>
                      <div className="ad-tip">
                        {armL('Цикл: ')}
                        {lang === 'ru' ? localizeArmCycleFitText(f.note) : armL(String(f.note))}
                        {f.needsConsent && !cycConsent ? armL(' — поставьте согласие или недели = длине цикла.') : ''}
                      </div>
                      {prev &&
                        prev.lines.map((l, i) => (
                          <div key={i} className="ad-tip" data-arm="consent-preview">
                            {armL(l)}
                          </div>
                        ))}
                      {splitFix && (
                        <AdBtn variant="ghost" block onClick={() => pickSplit(splitFix.id)} data-arm="split-fix">
                          {armL('🔧 Подходит сплит «')}
                          {armL(splitFix.name)}
                          {armL('» — применить в 1 клик')}
                        </AdBtn>
                      )}
                    </>
                  );
                } catch {
                  return null;
                }
              })()}
          </AdSec>
          {/* Wave 9: библиотека программ; lazyMount — список не дублирует названия сплитов в DOM, пока секция закрыта. */}
          <AdSec
            title={armL('📚 Библиотека программ')}
            hint={armL('27 циклов + 20 сплитов: поиск и фильтры — выбор сразу подставит параметры')}
            hook="program-library"
            collapsible
            defaultOpen={false}
            lazyMount
          >
            <div className="ad-chips" style={{ marginBottom: 8 }}>
              <AdBtn
                type="button"
                variant="ghost"
                data-arm="program-library-expand"
                onClick={() => setLibraryScreenOpen(true)}
              >
                {armL('⛶ Открыть полноэкранную библиотеку')}
              </AdBtn>
            </div>
            <ArmProgramLibraryPicker onPick={handleProgramPick} onPickBuild={handleProgramPickBuild} />
            <ArmProgramLibraryScreen
              open={libraryScreenOpen}
              onClose={() => setLibraryScreenOpen(false)}
              onPick={handleProgramPick}
              onPickBuild={handleProgramPickBuild}
            />
          </AdSec>
          {/* Wave 10: профиль оборудования (зал/дом/поездка), сводка доступности и адаптация недели. */}
          <AdSec
            title={armL('🏋️ Зал и поездки')}
            hint={armL(
              'Профиль оборудования: что доступно в плане и точечная адаптация выбранной недели под дом/поездку (эвристика по каталогу).',
            )}
            hook="gym-profile"
            collapsible
            defaultOpen={false}
            summary={armL(gymProfile.label)}
          >
            <div className="ad-chips" data-arm="gym-profiles">
              {ARM_GYM_PROFILES.map((p) => (
                <AdChip
                  key={p.id}
                  data-arm={`gym-profile-${p.id}`}
                  active={gymProfileId === p.id}
                  onClick={() => {
                    setGymProfileId(p.id);
                    setGymAdaptNotes([]);
                    try {
                      localStorage.setItem(ARM_GYM_PROFILE_KEY, p.id);
                    } catch {
                      /* квота/приватный режим — выбор остаётся в памяти */
                    }
                  }}
                >
                  {armL(p.label)}
                </AdChip>
              ))}
            </div>
            <div className="ad-tip" data-arm="gym-profile-desc">
              {armL(gymProfile.description)}
            </div>
            {!builtPlan || !viewPlan ? (
              <div className="ad-tip" data-arm="gym-no-plan">
                {armL('План ещё не собран — соберите план, чтобы увидеть доступность упражнений для профиля «')}
                {armL(gymProfile.label)}
                ».
              </div>
            ) : (
              <>
                {gymFit && (
                  <>
                    <div className="ad-tip" data-arm="gym-fit" style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {armL('Доступно ')}
                      {gymFit.available}/{gymFit.total}
                      {armL(' упражнений; замены:')} {gymFit.replacements.filter((r) => r.suggestion !== '').length}
                      {gymFit.unavailable.length > 0 ? armL(` · недоступно: ${gymFit.unavailable.length}`) : ''}
                    </div>
                    {gymFit.unavailable.length > 0 && (
                      <div className="ad-muted" data-arm="gym-unavailable" style={{ fontSize: 10.5, lineHeight: 1.45 }}>
                        {armL('Недоступно:')}{' '}
                        {gymFit.unavailable
                          .slice(0, 4)
                          .map((u) =>
                            armL(
                              `${armL(u.exerciseName)} (Н${u.week}${
                                u.muscle ? ` · ${armL(ARM_MUSCLE_RU[u.muscle] || u.muscle)}` : ''
                              })`,
                            ),
                          )
                          .join(' | ')}
                        {gymFit.unavailable.length > 4 ? ` · +${gymFit.unavailable.length - 4}` : ''}
                      </div>
                    )}
                  </>
                )}
                {gymFit &&
                  gymFit.unavailable.length > 0 &&
                  Array.isArray(viewPlan.weeks) &&
                  viewPlan.weeks.some((w: any) => Number(w?.week) === Number(weekSel)) && (
                    <AdBtn
                      variant="dark"
                      block
                      type="button"
                      data-arm="gym-adapt-week"
                      onClick={adaptArmWeekToGymProfile}
                    >
                      {armL('🏋️ Адаптировать неделю ')}
                      {weekSel}
                    </AdBtn>
                  )}
              </>
            )}
            {gymAdaptNotes.length > 0 && (
              <div className="ad-tip" data-arm="gym-adapt-notes" role="status">
                {gymAdaptNotes.map((n, i) => (
                  <div key={i}>{armL(n)}</div>
                ))}
              </div>
            )}
            {gymProfile.notes.map((n, i) => (
              <div
                key={`gym-note-${i}`}
                className="ad-muted"
                data-arm="gym-profile-note"
                style={{ fontSize: 10.5, lineHeight: 1.45 }}
              >
                {armL(n)}
              </div>
            ))}
          </AdSec>
          {/* PRO-PLAN: стиль прогрессии, старты внутри плана, база-якорь. */}
          <AdSec
            title={armL('🎯 Периодизация и старты')}
            hint={armL('Стиль прогрессии, старты внутри ОДНОГО плана (тейпер-окна + восстановление) и база-якорь.')}
            collapsible
            defaultOpen={false}
            summary={armL(
              `${progStyle === 'auto' ? armL('Авто') : progStyle === 'linear' ? armL('Линейная') : progStyle === 'double' ? armL('Двойная') : armL('Волновая')} · стартов: ${peaks.length}`,
            )}
            status={peaks.length ? 'ok' : undefined}
          >
            <div className="ad-chips" data-arm="prog-style">
              {[
                { id: 'auto', label: armL('Авто (цикл/линейная)') },
                { id: 'linear', label: armL('Линейная %/нед') },
                { id: 'double', label: armL('Двойная прогрессия') },
                { id: 'wave', label: armL('Волновая в блоке') },
              ].map((o) => (
                <AdChip key={o.id} active={progStyle === o.id} onClick={() => setProgStyle(o.id)}>
                  {o.label}
                </AdChip>
              ))}
            </div>
            {progStyle === 'auto' &&
              cycId &&
              (() => {
                try {
                  const c = getArmCycle(cycId);
                  if (c && c.correctionPctDefault > 0)
                    return (
                      <div className="ad-tip" data-arm="prog-cycle-note">
                        {armL('Дефолт цикла: +')}
                        {c.correctionPctDefault}
                        {armL('%/нед (переопределяется полем «цикл %/нед»).')}
                      </div>
                    );
                } catch {
                  /* тихий */
                }
                return null;
              })()}
            {progStyle === 'double' && (
              <div className="ad-tip">
                {armL(
                  'Double: повторы +1/нед в блоке (до +3), вес +2.5% между блоками — профессиональная двойная прогрессия.',
                )}
              </div>
            )}
            {progStyle === 'wave' && (
              <div className="ad-tip">
                {armL('Wave: тяжёлая/средняя/лёгкая недели внутри блока — плотность без отказа.')}
              </div>
            )}
            <AdSwitch
              checked={legsAnchor}
              onChange={setLegsAnchor}
              label={armL('База-якорь: присед/тяга/фермер 1×/нед (LegsCore)')}
            />
            <AdSwitch
              checked={rotMode}
              onChange={setRotMode}
              label={armL('🔁 Ротация упражнений по неделям (3 варианта группы)')}
            />
            <AdSwitch
              checked={intensityT}
              onChange={setIntensityT}
              label={armL('💧 Drop-set на памп-изоляции (гипертрофия)')}
            />
            {proDate &&
              peaks.length === 0 &&
              (() => {
                try {
                  const rawDate = String(proDate || '').trim();
                  const dateValid = isIsoDate(rawDate);
                  const todayIso = localIsoDate();
                  if (!dateValid) {
                    return (
                      <div className="ad-tip">
                        {armL('Дата старта ')}
                        {rawDate || '—'}
                        {armL(' некорректна — авто-пик не строится, только гейты готовности.')}
                      </div>
                    );
                  }
                  if (rawDate <= todayIso) {
                    return (
                      <div className="ad-tip">
                        {armL('Дата старта ')}
                        {rawDate}
                        {armL(' уже прошла или сегодня — авто-пик не строится, только гейты готовности.')}
                      </div>
                    );
                  }
                  const anchorIso = isIsoDate(planStartDate) ? planStartDate : undefined;
                  if (anchorIso && anchorIso > rawDate) {
                    return (
                      <div className="ad-tip">
                        {armL('Дата начала плана ')}
                        {anchorIso}
                        {armL(' позже старта ')}
                        {rawDate}
                        {armL(' — авто-пик не строится, только гейты готовности.')}
                      </div>
                    );
                  }
                  const wOut = weeksUntilStart(anchorIso, rawDate);
                  if (wOut == null || !Number.isFinite(wOut) || wOut < 1) {
                    return (
                      <div className="ad-tip">
                        {armL('Дата старта ')}
                        {rawDate}
                        {armL(': недели до старта не рассчитаны — авто-пик не строится, только гейты готовности.')}
                      </div>
                    );
                  }
                  if (wOut <= weeks) {
                    const pw = Math.max(1, Math.min(weeks, Math.round(wOut)));
                    return (
                      <AdBtn
                        variant="dark"
                        block
                        data-arm="auto-peak"
                        onClick={() =>
                          setPeaks([
                            {
                              week: pw,
                              priority: (['A', 'B', 'C'].includes(topCalPrio) ? topCalPrio : 'A') as 'A' | 'B' | 'C',
                              name: armL('Старт из даты'),
                            },
                          ])
                        }
                      >
                        {armL('🏁 Авто-пик из даты старта: Н')}
                        {pw} ({wOut}
                        {armL(' нед)')}
                      </AdBtn>
                    );
                  }
                  return (
                    <div className="ad-tip">
                      {armL('Дата старта ')}
                      {rawDate}
                      {armL(' вне окна плана (')}
                      {wOut}
                      {armL(' нед) — авто-пик не строится, только гейты готовности.')}
                    </div>
                  );
                } catch {
                  return null;
                }
              })()}
            <div className="ad-row" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <AdField label={armL('Дата начала плана (опц.)')}>
                <input
                  type="date"
                  value={planStartDate}
                  onChange={(e) => setPlanStartDate(e.target.value)}
                  aria-label={armL('Дата начала плана')}
                />
              </AdField>
              <AdField label={armL(`Неделя старта (1–${weeks})`)}>
                <input
                  value={peakWeekInput}
                  onChange={(e) => setPeakWeekInput(e.target.value)}
                  placeholder={armL('напр. 12')}
                  inputMode="numeric"
                  aria-label={armL('Неделя старта')}
                  style={{ width: 110 }}
                />
              </AdField>
              <AdField label={armL('Название (опц.)')}>
                <input
                  value={peakNameInput}
                  onChange={(e) => setPeakNameInput(e.target.value)}
                  placeholder={armL('Чемпионат')}
                  aria-label={armL('Название старта')}
                  style={{ width: 140 }}
                />
              </AdField>
              <div>
                <div className="ad-fl">{armL('Приоритет')}</div>
                <div className="ad-chips">
                  {[
                    { id: 'A', label: armL('A · главный') },
                    { id: 'B', label: armL('B · контроль') },
                    { id: 'C', label: armL('C · тренировочный') },
                  ].map((o) => (
                    <AdChip
                      key={o.id}
                      active={peakPrioInput === o.id}
                      onClick={() => setPeakPrioInput(o.id as 'A' | 'B' | 'C')}
                    >
                      {o.label}
                    </AdChip>
                  ))}
                </div>
              </div>
              <AdBtn variant="dark" onClick={addPeak}>
                {armL('＋ Добавить старт')}
              </AdBtn>
            </div>
            {peaks.length > 0 && (
              <div className="ad-list" data-arm="peak-list">
                {peaks.map((p) => (
                  <div key={p.week} className="ad-tip" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span>
                      {armL('🏁 Н')}
                      {p.week} ·{' '}
                      {p.priority === 'A'
                        ? armL('главный (тейпер 3 нед + восстановление)')
                        : p.priority === 'B'
                          ? armL('контрольный (2 нед + восстановление)')
                          : armL('тренировочный (шарпенинг 85%, без восстановления)')}
                    </span>
                    <button
                      type="button"
                      className="ad-chip"
                      data-arm="peak-remove"
                      onClick={() => removePeak(p.week)}
                      aria-label={armL(`Убрать старт недели ${p.week}`)}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
            {peaksPreview?.notes.map((n, i) => (
              <div key={i} className="ad-tip" data-arm="peak-note">
                {armL(n)}
              </div>
            ))}
          </AdSec>
          <AdCta>
            <AdBtn variant="primary" block hero disabled={buildingPlan} onClick={handleBuild}>
              {buildingPlan ? armL('⏳ Собираем…') : armL('⚡ Собрать план')}
            </AdBtn>
            {builtPlan && (
              <AdBtn variant="ghost" block onClick={() => setStep('plan')}>
                {armL('Далее: План →')}
              </AdBtn>
            )}
            <AdBtn variant="ghost" block onClick={() => setStep('grip')}>
              {armL('← Назад')}
            </AdBtn>
            <div className="ad-muted">
              {armL('Лучший сплит: ')}
              <b>{armL(best?.name || '—')}</b> ({rankedShown[0]?.score ?? 0}
              {armL(' баллов) ·')}{' '}
              {armLDeep(rankedShown[0]?.rationale || [])
                .slice(0, 2)
                .join(' · ')}
            </div>
          </AdCta>
        </AdCard>
      )}

      {step === 'plan' && (
        <AdCard className="ad-stepview">
          {!builtPlan ? (
            <AdEmpty
              icon="📋"
              title={armL('План не собран.')}
              sub={armL(
                'Нажми «⚡ Собрать план» на шаге «Сплит и цикл» — соберём периодизацию 3/2/1 с лимитом сухожилий и защитой плечевой кости.',
              )}
            >
              <AdBtn variant="primary" block onClick={() => setStep('split')}>
                {armL('📚 К «Сплит и цикл»')}
              </AdBtn>
              <AdBtn variant="ghost" block onClick={() => setStep('params')}>
                {armL('🎛 К параметрам')}
              </AdBtn>
            </AdEmpty>
          ) : (
            <>
              <AdSec
                title={armL(`📋 План — ${armL(builtPlan.pattern.name)}`)}
                hint={armL('Недели — сетка сверху; ниже выбранная неделя с сессиями и упражнениями.')}
              >
                <div className="ad-row" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                  <span className="ad-tag">
                    {armL(DISCIPLINES.find((d) => d.id === discipline)?.label || discipline)}
                  </span>
                  <span className="ad-tag">{armL(TECHNIQUES.find((t) => t.id === technique)?.label || technique)}</span>
                  <span className="ad-tag">
                    {level === 'beginner'
                      ? armL('Новичок')
                      : level === 'intermediate'
                        ? armL('Средний')
                        : level === 'advanced'
                          ? armL('Продвинутый')
                          : armL('На курсе')}
                  </span>
                  <span className="ad-tag">{armL(GOALS.find((g) => g.id === goal)?.label || goal)}</span>
                  {weakPoints.length > 0 && (
                    <span className="ad-tag">🎯 {weakPoints.map((m) => armL(ARM_MUSCLE_RU[m] || m)).join(' + ')}</span>
                  )}
                  {cycId ? (
                    <span className="ad-tag">
                      📚 {armL(ARM_CYCLE_LIBRARY.find((c) => c.id === cycId)?.name || cycId)}
                    </span>
                  ) : null}
                </div>
                {planDash && (
                  <div className="ad-stats" data-arm="plan-dash">
                    <div className="ad-stat">
                      <div className="ad-stat-v">{planDash.weeks}</div>
                      <div className="ad-stat-l">{armL('Недель')}</div>
                    </div>
                    <div className="ad-stat">
                      <div className="ad-stat-v">{planDash.sess}</div>
                      <div className="ad-stat-l">{armL('Сессий')}</div>
                      <div className="ad-stat-s">
                        {planDash.ex}
                        {armL(' упр.')}
                      </div>
                    </div>
                    <div className="ad-stat">
                      <div className="ad-stat-v">{planDash.tablePct}%</div>
                      <div className="ad-stat-l">{armL('Стол')}</div>
                    </div>
                    <div className="ad-stat">
                      <div className="ad-stat-v">{planDash.light}</div>
                      <div className="ad-stat-l">{armL('Делод/пик')}</div>
                    </div>
                  </div>
                )}
                <div className="ad-strip" data-arm="week-pills">
                  {builtPlan.weeks.map((w: any) => {
                    const v = planDash && planDash.vol[w.week - 1] != null ? planDash.vol[w.week - 1] : 0;
                    const h = planDash ? Math.max(8, Math.round((v / planDash.volMax) * 100)) : 8;
                    return (
                      <button
                        key={w.week}
                        className="ad-wpill"
                        data-active={weekSel === w.week}
                        data-phase={w.phase}
                        onClick={() => {
                          setWeekSel(w.week);
                          setPropagateEdit(false);
                        }}
                        aria-label={armL(
                          `Неделя ${w.week}, сетов ${v}${w.peak ? armL(`, старт ${w.peak.priority}`) : ''}${
                            w.block ? armL(`, блок ${w.block}`) : ''
                          }`,
                        )}
                        title={`${w.block ? `🧱 ${w.block}` : ''}${
                          w.peak ? armL(` · 🏁 старт ${w.peak.priority}`) : ''
                        }`}
                      >
                        <span className="ad-wpill-bar" aria-hidden>
                          <span className="ad-wpill-fill" style={{ height: `${h}%` }} />
                        </span>
                        <span className="ad-wpill-t" style={{ fontVariantNumeric: 'tabular-nums' }}>
                          {w.peak ? '🏁 ' : ''}
                          {armL('Н')}
                          {w.week} · {v}{' '}
                          {w.phase === 'deload' ? armL('· делод') : w.phase === 'peaking' ? armL('· пик') : ''}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div
                  className="ad-row"
                  data-arm="replan-bar"
                  style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}
                >
                  <AdBtn
                    variant="dark"
                    type="button"
                    data-arm="replan-from-fact"
                    disabled={!viewPlan || diarySessions.length === 0}
                    aria-label={armL('Пересчитать остаток по факту дневника')}
                    title={
                      diarySessions.length
                        ? weekSel > 1
                          ? armL(`Пересчитать остаток плана с недели ${weekSel} по факту дневника`)
                          : replanHasStartAnchor
                            ? armL('Пересчитать остаток плана с первой незавершённой недели по календарю')
                            : armL('Дата старта не задана — пересчитать весь план с недели 1 по факту дневника')
                        : armL('Нет записей дневника — пересчёт по факту недоступен')
                    }
                    onClick={replanFromFact}
                  >
                    {armL('🔄 Пересчитать остаток по факту')}
                  </AdBtn>
                  <span className="ad-muted" data-arm="replan-hint" style={{ fontSize: 10.5 }}>
                    {diarySessions.length
                      ? weekSel > 1
                        ? armL(`Остаток с Н${weekSel}; недели до Н${weekSel} не меняются`)
                        : replanHasStartAnchor
                          ? armL('Остаток с первой незавершённой недели по календарю; прожитые недели не меняются')
                          : armL('Дата старта не задана — пересчёт всего плана с недели 1')
                      : armL('Нет записей дневника — пересчёт недоступен')}
                  </span>
                </div>
                {replanResult && (
                  <div className="ad-tip" data-arm="replan-result" role="status">
                    <b>
                      {replanResult.changed
                        ? armL(
                            `🔄 Пересчитано с Н${replanResult.fromWeek}: заморожено нед ${replanResult.frozenWeeks}, остаток нед ${replanResult.rebuiltWeeks}`,
                          )
                        : armL('🔄 Изменений нет — план оставлен без изменений')}
                    </b>
                    {armReplanLines(replanResult).length > 0 && (
                      <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                        {armReplanLines(replanResult).map((line, i) => (
                          <li key={i}>{line}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </AdSec>
              {curWeek && (
                <AdSec
                  title={armL(
                    `🗓 Неделя ${curWeek.week} — ${armL(CYC_PHASE_RU[curWeek.phase] || curWeek.phase)}${
                      curWeek.deload && curWeek.phase !== 'deload' ? armL(' (делод)') : ''
                    }`,
                  )}
                  status={curWeek.deload ? 'warn' : undefined}
                >
                  {curWeek.block && (
                    <div className="ad-tip" data-arm="week-block">
                      {armL('🧱 Блок: ')}
                      {curWeek.block}
                    </div>
                  )}
                  {curWeek.peak && (
                    <div className="ad-tip" data-arm="week-peak">
                      {armL('🏁 Старт (')}
                      {curWeek.peak.priority}): {curWeek.peak.name}
                      {armL(' — тейпер-окно, объём срезан, RIR поднят.')}
                    </div>
                  )}
                  <div
                    className="ad-row"
                    data-arm="edit-history"
                    style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}
                  >
                    {editsCount > 0 && (
                      <span className="ad-tag">
                        {armL('✏️ Правки: ')}
                        {editsCount}
                        {armL(' упр.')}
                      </span>
                    )}
                    <AdBtn
                      variant="ghost"
                      type="button"
                      data-arm="edit-undo"
                      disabled={armEditsUndo.length === 0}
                      aria-label={armL('Отменить последнюю правку')}
                      onClick={undoArmEdit}
                    >
                      {armL('↶ Отменить')}
                    </AdBtn>
                    <AdBtn
                      variant="ghost"
                      type="button"
                      data-arm="edit-redo"
                      disabled={armEditsRedo.length === 0}
                      aria-label={armL('Повторить отменённую правку')}
                      onClick={redoArmEdit}
                    >
                      {armL('↷ Повторить')}
                    </AdBtn>
                    {editsCount > 0 && (
                      <AdBtn
                        variant="ghost"
                        type="button"
                        data-arm="edits-reset"
                        onClick={() => {
                          resetArmEditsState();
                          setReplanPlan(null);
                          setReplanResult(null);
                        }}
                      >
                        {armL('Сбросить правки')}
                      </AdBtn>
                    )}
                  </div>
                  {curWeek.note && <div className="ad-tip">📝 {armL(curWeek.note)}</div>}
                  <div className="ad-sess-list">
                    {curWeek.sessions.map((sess: any, si: number) => (
                      <div
                        key={si}
                        className="ad-sess"
                        style={
                          CHAR_EDGE[sess.character]
                            ? { borderLeft: `4px solid ${CHAR_EDGE[sess.character]}` }
                            : undefined
                        }
                      >
                        <div className="ad-sess-h">
                          <span className="ad-sess-num" aria-hidden>
                            {si + 1}
                          </span>
                          <span className="ad-sess-tt">
                            <span className="ad-sess-name">
                              {armL('День ')}
                              {si + 1} · {sess.sessionTag}
                            </span>
                            <span className="ad-sess-sub">
                              <span className="ad-tag" data-ch={sess.character}>
                                {sess.character}
                              </span>
                              {sess.tableTime ? (
                                <span className="ad-tag" data-ch="table">
                                  {armL('🖐️ стол')}
                                </span>
                              ) : (
                                ''
                              )}
                              <span className="ad-muted" style={{ display: 'inline' }}>
                                {sess.exercises.length}
                                {armL(' упр.')}
                              </span>
                            </span>
                          </span>
                        </div>
                        {sess.note && <div className="ad-muted">📝 {armL(sess.note)}</div>}
                        {sess.exercises.map((ex: any, ei: number) => {
                          const why = armWhyForExercise(ex);
                          return (
                            <div key={ei} className="ad-ex">
                              <div className="ad-ex-top">
                                <span className="ad-ex-nm">
                                  {armL(ex.name)} <span>· {armL(ARM_MUSCLE_RU[ex.muscle] || ex.muscle)}</span>{' '}
                                  {ex.isTable ? '🖐️' : ''}{' '}
                                  {ex.workingAngle
                                    ? armL(
                                        `· РУ ${ex.workingAngle.elbowDeg}° ${armL(
                                          ANGLE_DIRECTION_RU[ex.workingAngle.direction] || ex.workingAngle.direction,
                                        )}`,
                                      )
                                    : ''}
                                </span>
                                <span className="ad-ex-vl">
                                  <b style={{ fontVariantNumeric: 'tabular-nums' }}>
                                    {ex.sets}×{ex.repsRange?.[0] ?? '—'}-{ex.repsRange?.[1] ?? ex.repsRange?.[0] ?? '—'}
                                  </b>{' '}
                                  <span className="ad-tag" style={rirTint(ex.rir)}>
                                    RIR{ex.rir}
                                  </span>
                                  {ex.holdSeconds ? (
                                    <span className="ad-tag">
                                      {armL('холд ')}
                                      {ex.holdSeconds}
                                      {armL('с')}
                                    </span>
                                  ) : (
                                    ''
                                  )}
                                  {ex.workSets?.[0]?.weight > 0 ? (
                                    <span className="ad-wtag">
                                      ≈{ex.workSets[0].weight}
                                      {armL(' кг')}
                                    </span>
                                  ) : (
                                    ''
                                  )}
                                  {armEdits[armEditKey(curWeek.week, si, ei)] ? (
                                    <span className="ad-tag" data-arm="ex-edited">
                                      ✏️
                                    </span>
                                  ) : (
                                    ''
                                  )}{' '}
                                  <button
                                    type="button"
                                    className="ad-chip"
                                    data-arm="ex-edit-toggle"
                                    aria-expanded={editOpen === armEditKey(curWeek.week, si, ei)}
                                    aria-label={armL(`Править ${armL(ex.name)}`)}
                                    onClick={() => {
                                      const key = armEditKey(curWeek.week, si, ei);
                                      if (editOpen === key) {
                                        setEditOpen(null);
                                      } else {
                                        setEditOpen(key);
                                        setSwapQuery('');
                                      }
                                      setPropagateEdit(false);
                                    }}
                                    style={{ minHeight: 44, padding: '8px 12px' }}
                                  >
                                    ✏️
                                  </button>
                                </span>
                              </div>
                              {Array.isArray(ex.warmupSets) && ex.warmupSets.length > 0 && (
                                <div
                                  className="ad-muted"
                                  data-arm="ex-warmup"
                                  style={{ fontVariantNumeric: 'tabular-nums' }}
                                >
                                  {armL('🔥 Разминка: ')}
                                  {ex.warmupSets.map((w: any) => `${w.load}×${w.reps}`).join(' → ')}
                                </div>
                              )}
                              {ex.comment &&
                                /RFD-скорость|Симуляция старта|унилатерально|Table-IQ|пережим|негативы|🔄 Замена|🧭 Техника/.test(
                                  ex.comment,
                                ) && <div className="ad-tip">💡 {armL(ex.comment)}</div>}
                              {why && (
                                <>
                                  <div
                                    className="ad-muted"
                                    data-arm="ex-why-short"
                                    style={{ fontSize: 10.5, lineHeight: 1.45, marginTop: 4 }}
                                  >
                                    <b>{armL(why.what)}</b> · {armL(why.why)}
                                  </div>
                                  {(() => {
                                    const q = armExerciseQuality(why.id);
                                    return q ? (
                                      <div
                                        className="ad-muted"
                                        data-arm="ex-quality"
                                        style={{
                                          fontSize: 10.5,
                                          lineHeight: 1.45,
                                          marginTop: 2,
                                          fontVariantNumeric: 'tabular-nums',
                                        }}
                                      >
                                        {armL(armExerciseQualityLine(q))}
                                      </div>
                                    ) : null;
                                  })()}
                                  <details
                                    className="ad-muted"
                                    data-arm="ex-why"
                                    style={{ fontSize: 10.5, lineHeight: 1.45, marginTop: 2 }}
                                  >
                                    <summary style={{ cursor: 'pointer' }}>{armL('Ошибки и источник')}</summary>
                                    <div>⚠ {armL(why.mistakes)}</div>
                                    {Array.isArray(why.cues) && why.cues.length > 0 && (
                                      <div data-arm="ex-why-cues">
                                        {armL('🧠 Техника: ')}
                                        {armLDeep(why.cues).join(' · ')}
                                      </div>
                                    )}
                                    {(() => {
                                      const parts = [why.tempo, why.peak, why.stretch].filter(Boolean) as string[];
                                      const unique = parts.filter(
                                        (p, i) => i === 0 || !parts.slice(0, i).some((prev) => prev.includes(p)),
                                      );
                                      return unique.length ? (
                                        <div data-arm="ex-why-tempo">{armLDeep(unique).join(' · ')}</div>
                                      ) : null;
                                    })()}
                                    {why.progression ? (
                                      <div>
                                        {armL('Прогрессия: ')}
                                        {armL(why.progression)}
                                      </div>
                                    ) : null}
                                    {why.source ? (
                                      <div>
                                        {armL('Источник: ')}
                                        {armL(why.source)}
                                      </div>
                                    ) : null}
                                  </details>
                                </>
                              )}
                              {ex.workSets?.[0]?.weight > 0 && ex.sets > 1 && (
                                <div className="ad-volbar" aria-hidden>
                                  <span style={{ width: `${Math.min(100, Math.round((ex.sets / 5) * 100))}%` }} />
                                </div>
                              )}
                              {editOpen === armEditKey(curWeek.week, si, ei) &&
                                (() => {
                                  const ekey = armEditKey(curWeek.week, si, ei);
                                  const cur = armEdits[ekey] || {};
                                  const cands = swapCandidatesFor(ex);
                                  const swapQ = swapQuery.trim().toLowerCase();
                                  const shownCands = swapQ
                                    ? cands.filter((c) =>
                                        `${c.name} ${armL(c.name)} ${c.equipment || ''} ${c.difficulty || ''}`
                                          .toLowerCase()
                                          .includes(swapQ),
                                      )
                                    : cands;
                                  // Wave 7: то же имя упражнения в других неделях плана — цели массовой правки.
                                  const sameOtherWeekKeys: string[] = [];
                                  for (const wk of viewPlan?.weeks || []) {
                                    if (wk?.week === curWeek.week) continue;
                                    (wk?.sessions || []).forEach((sess2: any, si2: number) => {
                                      (sess2?.exercises || []).forEach((e2: any, ei2: number) => {
                                        if (e2?.name === ex.name) sameOtherWeekKeys.push(armEditKey(wk.week, si2, ei2));
                                      });
                                    });
                                  }
                                  const setEd = (patch: Partial<ArmExerciseEdit>) =>
                                    applyArmEditsEdit((prev) => {
                                      const nextCur = { ...(prev[ekey] || cur), ...patch };
                                      const next: Record<string, ArmExerciseEdit> = { ...prev, [ekey]: nextCur };
                                      if (propagateEdit) {
                                        // P2b: на другие недели едет только изменённый delta-patch,
                                        // а не накопленные правки текущей недели (иначе старый вес/повторы
                                        // перезаписывали независимые правки целевых недель).
                                        for (const k of sameOtherWeekKeys) {
                                          next[k] = { ...(prev[k] || {}), ...patch };
                                        }
                                      }
                                      return next;
                                    });
                                  return (
                                    <div
                                      data-arm="ex-editor"
                                      style={{
                                        display: 'flex',
                                        gap: 8,
                                        flexWrap: 'wrap',
                                        alignItems: 'flex-end',
                                        marginTop: 6,
                                        padding: '8px 10px',
                                        borderRadius: 'var(--ath-radius-sm, 10px)',
                                        background: 'var(--surface-2)',
                                        border: '1px solid var(--border-subtle)',
                                      }}
                                    >
                                      <AdField label={armL('Сеты')}>
                                        <input
                                          type="number"
                                          aria-label={armL(`Сеты ${armL(ex.name)}`)}
                                          min={1}
                                          max={20}
                                          value={cur.sets ?? ex.sets}
                                          onChange={(e) => {
                                            const v = parseInt(e.target.value, 10);
                                            // P2-14: 0 UI не разрешает — движок всё равно
                                            // нормализует его в 1, «показано ≠ применено».
                                            setEd({
                                              sets: Number.isFinite(v) ? Math.max(1, Math.min(20, v)) : ex.sets,
                                            });
                                          }}
                                          style={{ width: 64 }}
                                        />
                                      </AdField>
                                      <AdField label={armL('Повт')}>
                                        <input
                                          type="number"
                                          aria-label={armL(`Повторы ${armL(ex.name)}`)}
                                          min={1}
                                          max={30}
                                          value={cur.reps ?? ex.repsRange?.[0] ?? ''}
                                          onChange={(e) => {
                                            const v = parseInt(e.target.value);
                                            if (Number.isFinite(v)) setEd({ reps: Math.max(1, Math.min(30, v)) });
                                          }}
                                          style={{ width: 64 }}
                                        />
                                      </AdField>
                                      <AdField label={armL('Вес, кг')}>
                                        <input
                                          type="number"
                                          aria-label={armL(`Вес ${armL(ex.name)}`)}
                                          min={0}
                                          max={500}
                                          inputMode="decimal"
                                          value={cur.weight ?? ex.workSets?.[0]?.weight ?? 0}
                                          onChange={(e) => {
                                            const v = parseFloat(e.target.value);
                                            if (Number.isFinite(v)) setEd({ weight: Math.max(0, v) });
                                          }}
                                          style={{ width: 76 }}
                                        />
                                      </AdField>
                                      {cands.length > 0 && (
                                        <>
                                          <AdField label={armL('Поиск замены')}>
                                            <input
                                              type="search"
                                              aria-label={armL(`Поиск замены для ${armL(ex.name)}`)}
                                              placeholder={armL('имя или снаряд')}
                                              value={swapQuery}
                                              onChange={(e) => setSwapQuery(e.target.value)}
                                              style={{ width: 140 }}
                                            />
                                          </AdField>
                                          <AdField label={armL('Замена (та же группа / по мышце)')}>
                                            <EditorPopupSelect
                                              ariaLabel={armL(`Замена для ${armL(ex.name)}`)}
                                              title={armL('Замена упражнения')}
                                              value={cur.swapId ?? ''}
                                              options={[
                                                { id: '', label: armL('— как в плане —') },
                                                ...shownCands.map((c) => ({
                                                  id: c.id,
                                                  label:
                                                    c.fallback && c.equipment
                                                      ? `${armL(c.name)} · ${armL(
                                                          ARM_EQUIP_RU[c.equipment] || c.equipment,
                                                        )}${
                                                          c.difficulty
                                                            ? ` · ${armL(
                                                                ARM_EXERCISE_DIFFICULTY_RU[c.difficulty] ||
                                                                  c.difficulty,
                                                              )}`
                                                            : ''
                                                        }`
                                                      : armL(c.name),
                                                })),
                                              ]}
                                              onChange={(v) => setEd({ swapId: v || undefined })}
                                              buttonStyle={{
                                                width: '100%',
                                                maxWidth: 220,
                                                minHeight: 48,
                                                padding: '10px 12px',
                                                borderRadius: 'var(--ad-r-sm, 10px)',
                                                background: 'var(--ad-field)',
                                                border: '1px solid var(--ad-edge2)',
                                                color: 'var(--ad-text)',
                                                fontSize: 15,
                                                textAlign: 'left',
                                              }}
                                            />
                                          </AdField>
                                          <div
                                            className="ad-muted"
                                            data-arm="swap-meta"
                                            style={{ fontSize: 10.5, flexBasis: '100%' }}
                                          >
                                            {armL('Замены:')}{' '}
                                            {cands
                                              .slice(0, 4)
                                              .map(
                                                (c) =>
                                                  `${armL(c.name)}${
                                                    c.equipment
                                                      ? ` · ${armL(ARM_EQUIP_RU[c.equipment] || c.equipment)}`
                                                      : ''
                                                  }${
                                                    c.difficulty
                                                      ? ` · ${armL(
                                                          ARM_EXERCISE_DIFFICULTY_RU[c.difficulty] || c.difficulty,
                                                        )}`
                                                      : ''
                                                  }`,
                                              )
                                              .join(' | ')}
                                          </div>
                                          {shownCands.length > 0 && (
                                            <div
                                              className="ad-muted"
                                              data-arm="swap-sfr"
                                              style={{
                                                fontSize: 10.5,
                                                flexBasis: '100%',
                                                fontVariantNumeric: 'tabular-nums',
                                              }}
                                            >
                                              {armL('SFR-эвристика замен:')}{' '}
                                              {shownCands
                                                .slice(0, 4)
                                                .map((c) => {
                                                  const q = armExerciseQuality(c.id);
                                                  return q
                                                    ? `${armL(c.name)} — Tier ${q.tier} · SFR ${q.sfr}/5`
                                                    : armL(c.name);
                                                })
                                                .join(' | ')}
                                            </div>
                                          )}
                                          {swapQ && shownCands.length === 0 && (
                                            <div
                                              className="ad-muted"
                                              data-arm="swap-no-match"
                                              style={{ fontSize: 10.5, flexBasis: '100%' }}
                                            >
                                              {armL('Нет замен по запросу «')}
                                              {swapQuery}»
                                            </div>
                                          )}
                                        </>
                                      )}
                                      <AdChip
                                        type="button"
                                        data-arm="edit-propagate"
                                        active={propagateEdit}
                                        disabled={sameOtherWeekKeys.length === 0}
                                        aria-label={armL(`Применить к другим неделям ${armL(ex.name)}`)}
                                        onClick={() => setPropagateEdit((v) => !v)}
                                      >
                                        {armL('Применить к другим неделям')}
                                      </AdChip>
                                      <button
                                        type="button"
                                        className="ad-chip"
                                        aria-label={armL(`Сбросить правку ${armL(ex.name)}`)}
                                        onClick={() =>
                                          applyArmEditsEdit((prev) => {
                                            // P2b: при включённой массовой правке ↩ снимает правку
                                            // упражнения в текущей неделе и во всех других неделях с тем же
                                            // именем (одна запись истории — один undo возвращает всё).
                                            const keys = propagateEdit ? [ekey, ...sameOtherWeekKeys] : [ekey];
                                            if (!keys.some((k) => k in prev)) return prev;
                                            const n = { ...prev };
                                            for (const k of keys) delete n[k];
                                            return n;
                                          })
                                        }
                                        style={{ minHeight: 44, padding: '8px 12px' }}
                                      >
                                        ↩
                                      </button>
                                    </div>
                                  );
                                })()}
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </AdSec>
              )}
              <AdCta>
                <AdBtn variant="primary" block hero onClick={() => setStep('quality')}>
                  {armL('Далее: Проверка →')}
                </AdBtn>
                <AdBtn variant="ghost" block onClick={() => setStep('split')}>
                  {armL('← Назад')}
                </AdBtn>
              </AdCta>
            </>
          )}
        </AdCard>
      )}

      {step === 'quality' && !builtPlan && (
        <AdCard className="ad-stepview">
          <AdEmpty
            icon="🏋️"
            title={armL('План не собран.')}
            sub={armL(
              'Нажми «⚡ Собрать план» на шаге «Сплит и цикл» — здесь появятся гейты качества, тепловая карта и веса.',
            )}
          >
            <AdBtn variant="primary" block onClick={() => setStep('split')}>
              {armL('📚 К «Сплит и цикл»')}
            </AdBtn>
          </AdEmpty>
        </AdCard>
      )}
      {step === 'quality' && builtPlan && (
        <AdCard data-arm="quality-card" className="ad-stepview">
          <>
            <AdSec title={armL('📊 Качество')}>
              <div className="ad-muted">
                <b>{armL(viewPlan.report?.summary || '')}</b>
              </div>
              <div className="ad-stats">
                <div className="ad-stat">
                  <div className="ad-stat-v">{armL('Фазы')}</div>
                  <div className="ad-stat-s">{armLDeep(viewPlan.report?.phaseRationale || []).join(' · ')}</div>
                </div>
                <div className="ad-stat">
                  <div className="ad-stat-v">{armL('Объём')}</div>
                  <div className="ad-stat-s">{armLDeep(viewPlan.report?.volumeSummary || []).join(' · ')}</div>
                </div>
              </div>
              {viewPlan.validation && (
                <div className="ad-list" data-arm="gates">
                  {viewPlan.validation.errors.length > 0 && (
                    <div className="ad-sec ad-bio" data-valid="bad" data-arm="gate-errors">
                      <div className="ad-sec-t">
                        {armL('❌ Ошибки (')}
                        {viewPlan.validation.errors.length})
                      </div>
                      {viewPlan.validation.errors.map((e: string, i: number) => (
                        <div key={i} className="ad-finding" data-level="critical">
                          {armL(e)}
                        </div>
                      ))}
                    </div>
                  )}
                  {(viewPlan.validation.blocked || []).length > 0 && (
                    <div className="ad-sec ad-bio" data-valid="bad" data-arm="gates-blocked">
                      <div className="ad-sec-t">
                        {armL('⛔ Блоки safety (')}
                        {(viewPlan.validation.blocked || []).length})
                      </div>
                      {(viewPlan.validation.blocked || []).map((b: string, i: number) => (
                        <div key={i} className="ad-finding" data-level="critical">
                          {armL(b)}
                        </div>
                      ))}
                    </div>
                  )}
                  {(() => {
                    const groups = groupWarnings(viewPlan.validation.warnings || []);
                    const cards: React.ReactNode[] = [];
                    for (const k of GUARD_KEYS) {
                      const list = groups[k];
                      cards.push(
                        <div
                          key={k}
                          className="ad-sec ad-bio"
                          data-valid={list.length ? 'warn' : 'ok'}
                          data-arm={`gate-${k}`}
                        >
                          <div className="ad-sec-t">
                            {armL(GATE_META[k].title)} {list.length ? `· ${list.length}` : armL('· ✓ чисто')}
                          </div>
                          {list.slice(0, 5).map((w: string, i: number) => (
                            <div key={i} className="ad-finding" data-level="warn">
                              {armL(w)}
                            </div>
                          ))}
                          {list.length > 5 && (
                            <div className="ad-muted">
                              +{list.length - 5}
                              {armL(' ещё')}
                            </div>
                          )}
                        </div>,
                      );
                    }
                    for (const k of EXTRA_KEYS) {
                      const list = groups[k];
                      if (!list.length) continue;
                      cards.push(
                        <div key={k} className="ad-sec ad-bio" data-valid="na" data-arm={`gate-${k}`}>
                          <div className="ad-sec-t">
                            {armL(GATE_META[k].title)} · {list.length}
                          </div>
                          {list.slice(0, 5).map((w: string, i: number) => (
                            <div key={i} className="ad-finding" data-level={k === 'other' ? 'ok' : 'warn'}>
                              {armL(w)}
                            </div>
                          ))}
                          {list.length > 5 && (
                            <div className="ad-muted">
                              +{list.length - 5}
                              {armL(' ещё')}
                            </div>
                          )}
                        </div>,
                      );
                    }
                    return cards;
                  })()}
                  {viewPlan.validation.status === 'ok' && (
                    <AdBanner tone="ok">{armL('✓ Валидация пройдена (MRV, humerus, UCL, shoulder, tendon).')}</AdBanner>
                  )}
                  {viewPlan.validation.status === 'warning' && (
                    <AdBanner tone="warn">
                      {armL('⚠ Есть предупреждения: план можно экспортировать после проверки.')}
                    </AdBanner>
                  )}
                  {viewPlan.validation.status === 'blocked' && (
                    <AdBanner tone="bad" hook="quality-blocked">
                      {armL('⛔ Safety-блокер: исправьте ограничения до экспорта.')}
                    </AdBanner>
                  )}
                </div>
              )}
              <div data-arm="report-lines">
                {viewPlan.report?.techniqueRationale.map((r: string, i: number) => (
                  <div key={i} className="ad-finding" data-level="info">
                    {armL(r)}
                  </div>
                ))}
                {viewPlan.report?.gripRationale.map((r: string, i: number) => (
                  <div key={i} className="ad-finding" data-level="info">
                    {armL(r)}
                  </div>
                ))}
              </div>
            </AdSec>
            <div>
              <ArmHeatmap plan={viewPlan} onToast={flash} />
            </div>
            <ArmRulebookPanel
              discipline={discipline}
              sex={profileSnapshot.sex}
              weightKg={parseFloat(proBw) || profileSnapshot.bodyWeightKg}
              ageYears={parseFloat(proAge) || profileSnapshot.ageYears}
            />
            <div data-arm="pro7-card">
              <AdSec title={armL('🩺 Готовность к нагрузке (ACWR, боль, возвращение)')} hook="pro7">
                <AdGrid cols="2">
                  <AdField label={armL('Боль локоть, 0–10')}>
                    <input
                      value={proPain}
                      onChange={(e) => setProPain(e.target.value)}
                      inputMode="numeric"
                      placeholder="0"
                      aria-label={armL('Боль локоть')}
                    />
                  </AdField>
                  <AdField label={armL('Безболевых дней')}>
                    <input
                      value={proClearDays}
                      onChange={(e) => setProClearDays(e.target.value)}
                      inputMode="numeric"
                      placeholder="0"
                      aria-label={armL('Безболевых дней')}
                    />
                  </AdField>
                </AdGrid>
                <AdSwitch
                  checked={readinessAutoApply}
                  onChange={setReadinessAutoApply}
                  label={armL('Авто-применять жёлтую готовность (нед. 1: объём ×0.85, RIR+1 — практика)')}
                />
                <div className="ad-muted" data-arm="pro7-srpe">
                  {armL('sRPE последней сессии берётся из дневника тренировок: ')}
                  {proSrpe || '—'}.
                </div>
                {armReadinessWearable && (
                  <div className="ad-muted" data-arm="pro7-wearable" style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {armL(
                      `⌚ Носимые (свежие, учтены в готовности): ${
                        armReadinessWearable.sleepHours != null ? armL(`сон ${armReadinessWearable.sleepHours} ч`) : ''
                      }${
                        armReadinessWearable.sleepHours != null && armReadinessWearable.morningHRV != null ? ' · ' : ''
                      }${
                        armReadinessWearable.morningHRV != null ? armL(`HRV ${armReadinessWearable.morningHRV} мс`) : ''
                      }`,
                    )}
                  </div>
                )}
                <div className="ad-list" data-arm="pro7-signals">
                  {pro7Acwr && (
                    <div
                      className="ad-finding"
                      data-level={pro7Acwr.zone === 'dangerous' ? 'bad' : pro7Acwr.zone === 'caution' ? 'warn' : 'ok'}
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                    >
                      ACWR {pro7Acwr.value.toFixed(2)} — {armL(ACWR_ZONE_RU[pro7Acwr.zone] || pro7Acwr.zone)} ·{' '}
                      {armL(pro7Acwr.method)}
                    </div>
                  )}
                  {pro7Readiness && pro7Readiness.status !== 'unknown' && (
                    <div
                      className="ad-finding"
                      data-level={
                        pro7Readiness.status === 'red' ? 'bad' : pro7Readiness.status === 'yellow' ? 'warn' : 'ok'
                      }
                    >
                      {armL('Готовность:')}{' '}
                      {pro7Readiness.status === 'red'
                        ? armL('красная')
                        : pro7Readiness.status === 'yellow'
                          ? armL('жёлтая')
                          : armL('зелёная')}{' '}
                      {armL('· действие:')}{' '}
                      {pro7Readiness.action === 'hold'
                        ? armL('стоп')
                        : pro7Readiness.action === 'modify'
                          ? armL('снизить нагрузку')
                          : armL('продолжать')}
                      {pro7Readiness.reasons.length
                        ? ` · ${armLDeep(pro7Readiness.reasons).slice(0, 2).join('; ')}`
                        : ''}
                    </div>
                  )}
                  {pro7Return && (
                    <div
                      className="ad-finding"
                      data-level={
                        !pro7Return.allowed
                          ? 'bad'
                          : pro7Return.phase === 'hold' || pro7Return.phase === 'isometric'
                            ? 'warn'
                            : 'ok'
                      }
                    >
                      {armL('Возврат к нагрузке: фаза «')}
                      {armL(RETURN_PHASE_RU[pro7Return.phase] || pro7Return.phase)}» ·{' '}
                      {pro7Return.allowed
                        ? armL(`можно до ${pro7Return.maxLoadPct}%`)
                        : armL(`стоп — нагрузка не разрешена, до ${pro7Return.maxLoadPct}%`)}{' '}
                      · RIR ≥ {pro7Return.minRir} · {armL(pro7Return.recommendation)}
                      {returnToLoadInput
                        ? armL(' · ограничения применены к плану')
                        : armL(' · введите дни без боли, чтобы ограничения применялись к плану')}
                    </div>
                  )}
                  {!pro7Acwr && (
                    <div className="ad-muted">
                      {armL(
                        'sRPE-сессий в дневнике нет — ACWR не считается (метод из дневника тренировок, не из замеров помоста).',
                      )}
                    </div>
                  )}
                </div>
                <AdBanner tone="info">
                  {armL('ACWR danger из дневника ')}
                  <b>{armL('автоматически')}</b>{' '}
                  {armL(
                    ' делает первую неделю разгрузочной при сборке. Жёлтая готовность снижает объём недели 1 (×0.85, RIR+1 — практика) только при включённом переключателе «Авто-применять жёлтую готовность»; остальные сигналы — рекомендация: объём/веса меняйте на шаге «План».',
                  )}
                </AdBanner>
              </AdSec>
            </div>
            {/* Wave 7: адаптивный тейпер по готовности/ACWR (arm-adaptive-taper) — режим/недели/множители. */}
            <AdSec
              title={armL('📉 Адаптивный тейпер')}
              hook="adaptive-taper"
              collapsible
              defaultOpen={false}
              summary={
                adaptiveTaper
                  ? armL(
                      `${armL(ARM_ADAPTIVE_TAPER_MODE_RU[adaptiveTaper.mode] || adaptiveTaper.mode)} · ${adaptiveTaper.weeks} нед`,
                    )
                  : armL('нет данных')
              }
              status={adaptiveTaper && adaptiveTaper.mode !== 'standard' ? 'warn' : undefined}
            >
              {adaptiveTaper ? (
                <>
                  <div className="ad-tip" data-arm="adaptive-taper-line" style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {armL(
                      `Режим: ${armL(ARM_ADAPTIVE_TAPER_MODE_RU[adaptiveTaper.mode] || adaptiveTaper.mode)} · ${adaptiveTaper.weeks} нед · объём ×${adaptiveTaper.volumeMult} · интенсивность ×${adaptiveTaper.intensityMult}`,
                    )}
                  </div>
                  <div className="ad-list" data-arm="adaptive-taper-notes">
                    {adaptiveTaper.notes.map((line, i) => (
                      <div key={i} className="ad-finding" data-level="info">
                        {armL(line)}
                      </div>
                    ))}
                  </div>
                  <div className="ad-list" data-arm="adaptive-taper-rationale">
                    {adaptiveTaper.rationale.map((line, i) => (
                      <div key={i} className="ad-muted" style={{ fontSize: 11 }}>
                        {armL(line)}
                      </div>
                    ))}
                  </div>
                  <div className="ad-muted" data-arm="adaptive-taper-note" style={{ fontSize: 10.5 }}>
                    {armL('Режимы и множители — практика/эвристика, не медицинская норма.')}
                  </div>
                </>
              ) : (
                <div className="ad-muted" data-arm="adaptive-taper-empty">
                  {armL('Тейпер недоступен: нет входов готовности/ACWR.')}
                </div>
              )}
            </AdSec>
            {/* P1-10: недельный чек-ин (вес/сон/энергия/боль) — тренд + разгрузка при боли. */}
            <div data-arm="checkin-card">
              <AdSec
                title={armL('🗓 Чек-ин недели')}
                hook="checkin"
                collapsible
                defaultOpen={false}
                summary={
                  checkins.length
                    ? armL(`записей: ${checkins.length} · боль ${checkinTrend?.painAvgLast2 ?? '—'}/10`)
                    : armL('нет записей')
                }
                status={checkinTrend?.painWarn ? 'warn' : undefined}
              >
                <AdGrid cols="2">
                  <AdField label={armL('Вес, кг')}>
                    <input
                      inputMode="decimal"
                      value={ciWeight}
                      onChange={(e) => setCiWeight(e.target.value)}
                      aria-label={armL('Чек-ин вес')}
                      placeholder="—"
                    />
                  </AdField>
                  <AdField label={armL('Сон, ч')}>
                    <input
                      inputMode="decimal"
                      value={ciSleep}
                      onChange={(e) => setCiSleep(e.target.value)}
                      aria-label={armL('Чек-ин сон')}
                      placeholder="—"
                    />
                  </AdField>
                  <AdField label={armL('Энергия 0–10')}>
                    <input
                      inputMode="numeric"
                      value={ciEnergy}
                      onChange={(e) => setCiEnergy(e.target.value)}
                      aria-label={armL('Чек-ин энергия')}
                      placeholder="—"
                    />
                  </AdField>
                  <AdField label={armL('Боль локтя 0–10')}>
                    <input
                      inputMode="numeric"
                      value={ciPain}
                      onChange={(e) => setCiPain(e.target.value)}
                      aria-label={armL('Чек-ин боль')}
                      placeholder="—"
                    />
                  </AdField>
                </AdGrid>
                <AdBtn
                  variant="primary"
                  block
                  data-arm="checkin-save"
                  onClick={() => {
                    const w = Math.max(1, Math.min(weeks, checkinWeek));
                    const entry: ArmWeeklyCheckin = {
                      id: `armci-${Date.now()}`,
                      week: w,
                      dateIso: localIsoDate(),
                      ...(parseFloat(ciWeight) > 0 ? { weightKg: parseFloat(ciWeight) } : {}),
                      ...(parseFloat(ciSleep) > 0 ? { sleepHours: parseFloat(ciSleep) } : {}),
                      ...(ciEnergy !== '' && parseFloat(ciEnergy) >= 0 ? { energy010: parseFloat(ciEnergy) } : {}),
                      ...(ciPain !== '' && parseFloat(ciPain) >= 0 ? { elbowPain010: parseFloat(ciPain) } : {}),
                    };
                    const next = saveArmCheckin(entry);
                    // saveArmCheckin отдаёт [] при отказе/без согласия или сбое хранилища:
                    // не показываем «сохранён», если запись реально не легла.
                    if (!next.some((c) => c.id === entry.id)) {
                      flash(
                        armL(
                          '⚠ Чек-ин не сохранён: включите согласие на хранение замеров в Арм-диагностике или освободите хранилище',
                        ),
                      );
                      return;
                    }
                    setCheckins(next);
                    setCiSleep('');
                    setCiEnergy('');
                    setCiPain('');
                    flash(armL(`🗓 Чек-ин недели ${w} сохранён`));
                  }}
                >
                  {armL('💾 Сохранить чек-ин недели ')}
                  {checkinWeek}
                </AdBtn>
                {checkinTrend && checkins.length > 0 && (
                  <>
                    <div className="ad-tip" data-arm="checkin-trend">
                      {armLDeep(checkinTrend.notes).join(' ')}
                    </div>
                    <div className="ad-list" data-arm="checkin-rows">
                      {checkins.slice(0, 4).map((c) => (
                        <div
                          key={c.id}
                          className="ad-finding"
                          data-level={Number(c.elbowPain010) >= 4 ? 'warn' : 'ok'}
                          style={{ fontVariantNumeric: 'tabular-nums' }}
                        >
                          {armL('Н')}
                          {c.week} · {c.dateIso} · {c.weightKg ? armL(`${c.weightKg} кг`) : '—'}
                          {armL(' · сон ')}
                          {c.sleepHours ?? '—'} {armL('· энергия ')}
                          {c.energy010 ?? '—'}
                          {armL(' · боль ')}
                          {c.elbowPain010 ?? '—'}
                          <button
                            type="button"
                            className="ad-chip"
                            data-arm="checkin-remove"
                            aria-label={armL(`Убрать чек-ин недели ${c.week}`)}
                            onClick={() => {
                              const next = removeArmCheckin(c.id);
                              if (!next) {
                                flash(
                                  armL(
                                    '⚠ чек-ин не удалён: нужно согласие на хранение замеров или хранилище недоступно',
                                  ),
                                );
                                return;
                              }
                              setCheckins(next);
                            }}
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                    </div>
                  </>
                )}
                {checkins.length === 0 && (
                  <div className="ad-muted">
                    {armL(
                      'Самооценка недели: вес, сон, энергия, боль локтя. Боль ≥4 две недели → первая неделя следующего плана разгрузочная.',
                    )}
                  </div>
                )}
              </AdSec>
            </div>
            {/* P0-1: контур «план ↔ факт» — e1RM по дневнику + выполнение по неделям. */}
            <div data-arm="plan-fact-card">
              <AdSec
                title={armL('📈 План vs факт (дневник)')}
                hook="plan-fact"
                collapsible
                defaultOpen={false}
                summary={
                  factFeedback?.muscles?.length
                    ? armL(
                        `мышц с фактом: ${factFeedback.muscles.filter((f) => f.status !== 'no_data').length}/${factFeedback.muscles.length}`,
                      )
                    : armL('нет записей')
                }
                status={factFeedback?.stalled?.length ? 'warn' : undefined}
              >
                {factFeedback && factFeedback.muscles.length > 0 ? (
                  <>
                    <div className="ad-tip" data-arm="fact-summary">
                      {armL(factFeedback.summary)}
                    </div>
                    <div className="ad-list" data-arm="fact-rows">
                      {factFeedback.muscles.slice(0, 8).map((f) => (
                        <div
                          key={f.muscle}
                          className="ad-finding"
                          data-level={f.status === 'stalled' ? 'bad' : f.status === 'beat' ? 'ok' : 'warn'}
                          style={{ fontVariantNumeric: 'tabular-nums' }}
                        >
                          {armL(ARM_MUSCLE_RU[f.muscle] || f.muscle)}
                          {armL(': план ')}
                          {f.plannedE1rmKg}
                          {armL(' → факт ')}
                          {f.factE1rmKg} e1RM (Δ {f.deltaPct >= 0 ? '+' : ''}
                          {f.deltaPct}%) ·{' '}
                          {f.action === 'increase'
                            ? armL('ставка мезо')
                            : f.action === 'hold'
                              ? armL('держим')
                              : f.action === 'back_off'
                                ? armL('−2% и проверка')
                                : armL('нет данных')}
                        </div>
                      ))}
                    </div>
                    {compliance && (
                      <div className="ad-strip" data-arm="compliance" aria-label={armL('Выполнение по неделям')}>
                        {compliance.weeks.map((w) => (
                          <span
                            key={w.week}
                            className="ad-ph"
                            data-phase={
                              w.status === 'done'
                                ? 'accumulation'
                                : w.status === 'partial'
                                  ? 'intensification'
                                  : w.status === 'missed'
                                    ? 'peaking'
                                    : 'deload'
                            }
                            title={armL(`Н${w.week}: ${w.factSets}/${w.plannedSets} сетов (${w.pct}%)`)}
                          >
                            {w.week}
                          </span>
                        ))}
                      </div>
                    )}
                    {compliance && (
                      <div className="ad-muted" data-arm="compliance-note">
                        {armL(compliance.note)}
                      </div>
                    )}
                    <AdBtn
                      variant="dark"
                      block
                      data-arm="fact-apply"
                      onClick={() => {
                        setTopContinuity(true);
                        flash(
                          armL(
                            '✅ Факт будет учтён в следующем плане (кросс-мезо: beat → ставка, on_track → держим, stalled → −2%).',
                          ),
                        );
                      }}
                    >
                      {armL('🔄 Учесть факт в следующем плане (per-muscle ставка)')}
                    </AdBtn>
                  </>
                ) : (
                  <div className="ad-muted">
                    {armL('Дневник пуст или нет рабочих весов — факт появится после первых записей.')}
                  </div>
                )}
                {compliance && (
                  <div
                    className="ad-muted"
                    data-arm="plan-fact-depth"
                    style={{ fontVariantNumeric: 'tabular-nums', fontSize: 11, marginTop: 6 }}
                  >
                    {armL('Тоннаж: ')}
                    {Math.round(Number(compliance.tonnageKg) || 0)}
                    {armL(' кг · Ср. RIR: ')}
                    {compliance.avgRir ?? '—'} · Adherence: {compliance.adherencePct ?? '—'}
                    {armL('% · Вне плана: ')}
                    {compliance.unmatchedSessions ?? 0}
                  </div>
                )}
                <div data-arm="set-feedback" style={{ marginTop: 6 }}>
                  {setFeedbackTop.length > 0 ? (
                    <div className="ad-list">
                      {setFeedbackTop.map((r, i) => (
                        <div
                          key={`${r.week}-${r.exerciseName}-${i}`}
                          className="ad-finding"
                          data-status={r.status}
                          data-level={
                            r.status === 'behind' || r.status === 'missed'
                              ? 'bad'
                              : r.status === 'ahead'
                                ? 'ok'
                                : 'warn'
                          }
                          style={{ fontVariantNumeric: 'tabular-nums' }}
                        >
                          {armL('Н')}
                          {r.week} · {armL(r.exerciseName)}: {armL(r.suggestion)}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="ad-muted" data-arm="set-feedback-empty" style={{ fontSize: 11 }}>
                      {armL('Пока нет данных по сетам/RIR — заполните дневник')}
                    </div>
                  )}
                  {setFeedback.length > 0 && (
                    <div className="ad-muted" data-arm="set-feedback-summary" style={{ fontSize: 10.5 }}>
                      {armLDeep(armSetFeedbackSummary(setFeedback)).join(' ')}
                    </div>
                  )}
                </div>
              </AdSec>
            </div>
            {/* Wave 7: калибровка MEV по факту подходов (arm-mev-calibration) — рядом с «План vs факт». */}
            <AdSec
              title={armL('📐 MEV-калибровка по факту')}
              hook="mev-calibration"
              collapsible
              defaultOpen={false}
              summary={
                mevCalibration && mevCalibration.perMuscle.length > 0
                  ? `↑${mevCalibration.perMuscle.filter((r) => r.status === 'raised').length} ↓${
                      mevCalibration.perMuscle.filter((r) => r.status === 'lowered').length
                    }`
                  : armL('нет данных')
              }
              status={
                mevCalibration?.perMuscle.some((r) => r.status === 'raised' || r.status === 'lowered')
                  ? 'warn'
                  : undefined
              }
            >
              {mevCalibration && mevCalibration.perMuscle.length > 0 ? (
                <>
                  <div className="ad-list" data-arm="mev-rows">
                    {mevCalibration.perMuscle.map((r) => (
                      <div
                        key={r.muscle}
                        className="ad-finding"
                        data-level={r.status === 'raised' ? 'ok' : r.status === 'lowered' ? 'warn' : 'info'}
                        data-arm="mev-row"
                        style={{ fontVariantNumeric: 'tabular-nums' }}
                      >
                        <b>
                          {armL(ARM_MUSCLE_RU[r.muscle] || r.muscle)}: {armL(ARM_MEV_STATUS_RU[r.status] || r.status)} ·
                          Δ {r.deltaSets > 0 ? '+' : ''}
                          {r.deltaSets}
                          {armL(' сет')}
                          {r.mevBase != null && r.mevSuggested != null ? ` · MEV ${r.mevBase}→${r.mevSuggested}` : ''}
                        </b>
                        <div className="ad-muted" style={{ fontSize: 10.5 }}>
                          {armL(r.note)}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="ad-list" data-arm="mev-summary">
                    {mevCalibration.summary.map((line, i) => (
                      <div key={i} className="ad-muted" style={{ fontSize: 11 }}>
                        {armL(line)}
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="ad-muted" data-arm="mev-empty">
                  {armL('Нет данных факта для калибровки — заполните дневник')}
                </div>
              )}
              <div className="ad-muted" data-arm="mev-note" style={{ fontSize: 10.5 }}>
                {armL(ARM_MEV_CALIBRATION_LABEL)}{' '}
                {armL(' — правило большинства по факт-строкам дневника (эвристика движка arm-mev-calibration).')}
              </div>
            </AdSec>
            {/* P2: качество/безопасность плана 0–100 (scoreArmPlan) — компактно рядом с «План vs факт». */}
            <AdSec
              title={armL('⭐ Качество плана')}
              hook="plan-score"
              collapsible
              defaultOpen={false}
              summary={
                planScore
                  ? armL(`${planScore.score}/100 · ${armL(ARM_PLAN_SCORE_BAND_RU[planScore.band] || planScore.band)}`)
                  : armL('нет плана')
              }
              status={planScore && planScore.band === 'weak' ? 'warn' : undefined}
            >
              {planScore ? (
                <>
                  <div className="ad-tip" data-arm="plan-score-line" style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {armL('Качество плана: ')}
                    {planScore.score}/100 · {armL(ARM_PLAN_SCORE_BAND_RU[planScore.band] || planScore.band)}
                  </div>
                  <div className="ad-list" data-arm="plan-score-summary">
                    {planScore.summary.slice(0, 3).map((line, i) => (
                      <div key={i} className="ad-muted" style={{ fontSize: 11 }}>
                        {armL(line)}
                      </div>
                    ))}
                  </div>
                  <div className="ad-muted" data-arm="plan-score-note" style={{ fontSize: 10.5 }}>
                    {armL('Веса подшкал — практика/эвристика репозитория, не медицинское заключение.')}
                  </div>
                </>
              ) : (
                <div className="ad-muted">{armL('Оценка появится после сборки плана.')}</div>
              )}
            </AdSec>
            {/* Wave 7: недельная сводка качества из scoreArmPlan (сеты/флаги по неделям). */}
            <AdSec
              title={armL('📅 Недельный отчёт качества')}
              hook="weekly-report"
              collapsible
              defaultOpen={false}
              summary={planScore ? armL(`${planScore.weekly.length} нед`) : armL('нет плана')}
            >
              {planScore && planScore.weekly.length > 0 ? (
                <div className="ad-list" data-arm="weekly-report-rows">
                  {planScore.weekly.map((w) => (
                    <div
                      key={w.week}
                      className="ad-finding"
                      data-level={w.flags.length ? 'warn' : 'ok'}
                      data-arm="weekly-report-row"
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                    >
                      {armL('Н')}
                      {w.week} · {w.sets}
                      {armL(' сетов · ')}
                      {w.flags.length ? armLDeep(w.flags).join(' · ') : armL('без флагов')}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="ad-muted" data-arm="weekly-report-empty">
                  {armL('Недельная сводка появится после сборки плана.')}
                </div>
              )}
            </AdSec>
            {/* Wave 7: корректирующий микро-блок (buildArmCorrectiveBlock) по недостающим точкам. */}
            <AdSec
              title={armL('🩹 Корректирующий микро-блок')}
              hook="corrective-block"
              collapsible
              defaultOpen={false}
              summary={
                correctiveBlock && correctiveBlock.weeks.length
                  ? armL(`${correctiveBlock.weeks.length} нед · точек: ${correctiveBlock.weakPoints.length}`)
                  : armL('нет слабых точек')
              }
              status={correctiveBlock && correctiveBlock.weeks.length ? 'warn' : undefined}
            >
              {correctiveBlock && correctiveBlock.weeks.length > 0 ? (
                <>
                  <div className="ad-list" data-arm="corrective-weeks">
                    {correctiveBlock.weeks.map((w) => (
                      <div
                        key={w.week}
                        className="ad-finding"
                        data-level="info"
                        data-arm="corrective-week"
                        style={{ fontVariantNumeric: 'tabular-nums' }}
                      >
                        <b>
                          {armL('Н')}
                          {w.week} · {armL(ARM_CORRECTIVE_PHASE_LABEL[w.phase] || w.phase)}
                          {armL(' · фокус: ')}
                          {armLDeep(w.focus).join(', ')}
                        </b>
                        <div style={{ marginTop: 2 }}>
                          {w.exercises.slice(0, 4).map((ex, i) => (
                            <span key={`${ex.id}-${i}`} style={{ display: 'block' }}>
                              {`${armL(ex.name)} — ${ex.sets}×${ex.repsRange?.[0] ?? '—'}-${ex.repsRange?.[1] ?? ex.repsRange?.[0] ?? '—'}`}
                              {ex.holdSeconds ? armL(` · hold ${ex.holdSeconds} с`) : ''}
                              {` · ${ex.loadPct}%`}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                  {correctiveBlock.rationale.length > 0 && (
                    <div className="ad-list" data-arm="corrective-rationale">
                      {correctiveBlock.rationale.map((line, i) => (
                        <div key={i} className="ad-muted" style={{ fontSize: 11 }}>
                          {armL(line)}
                        </div>
                      ))}
                    </div>
                  )}
                  {correctiveBlock.warnings.length > 0 && (
                    <div className="ad-list" data-arm="corrective-warnings">
                      {correctiveBlock.warnings.map((line, i) => (
                        <div key={i} className="ad-finding" data-level="warn">
                          {armL(line)}
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="ad-muted" data-arm="corrective-note" style={{ fontSize: 10.5 }}>
                    {armL('Фазы/дозы — практика/эвристика репозитория, не медицинская норма.')}
                  </div>
                </>
              ) : (
                <div className="ad-muted" data-arm="corrective-empty">
                  {planAudit
                    ? armL('Корректирующий блок не построен: недостающих точек аудита нет или нет данных для них.')
                    : armL('Сначала соберите план — блок строится по недостающим точкам аудита.')}
                </div>
              )}
            </AdSec>
            {/* Паритет ББ/ТА: аудит покрытия 12 мёртвых точек (+ добивка в 1 клик). */}
            <div data-arm="plan-audit-card">
              <AdSec
                title={armL('🎯 Покрытие 12 точек (аудит плана)')}
                hook="plan-audit"
                collapsible
                defaultOpen={false}
                summary={
                  planAudit
                    ? armL(`${planAudit.coveragePct}% · стол ${Math.round(planAudit.tableRatio * 100)}%`)
                    : armL('нет плана')
                }
                status={planAudit && planAudit.missing.length ? 'warn' : undefined}
              >
                {planAudit ? (
                  <>
                    <div className="ad-tip" data-arm="plan-audit-cover" style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {armL('Покрытие: ')}
                      {planAudit.covered.length}
                      {armL('/12 точек (')}
                      {planAudit.coveragePct}
                      {armL('%) · стол')} {Math.round(planAudit.tableRatio * 100)}
                      {armL('% / зал ')}
                      {100 - Math.round(planAudit.tableRatio * 100)}% · static {planAudit.staticSets} / dynamic{' '}
                      {armCountName(planAudit.dynamicSets, RU_SETS, lang, ['set', 'sets'], ['serie', 'series'])}.
                    </div>
                    <div className="ad-chips" data-arm="plan-audit-points">
                      {ARM_WEAK_POINTS.map((wp) => (
                        <span
                          key={wp}
                          className="ad-tag"
                          data-covered={planAudit.covered.includes(wp) ? 'true' : 'false'}
                          style={{ fontVariantNumeric: 'tabular-nums' }}
                        >
                          {wp} {planAudit.byPoint[wp]?.sets || 0}
                        </span>
                      ))}
                    </div>
                    {injectionMissing.length > 0 && (
                      <AdBtn
                        variant="dark"
                        block
                        data-arm="plan-audit-worst"
                        onClick={() => {
                          try {
                            // P1-5: добивка идёт в БАЗУ (builtPlan), правки остаются overlay —
                            // иначе «Сбросить правки» уже не вернёт план без добивки.
                            // P1c: при активном пересчёте база — replanPlan: аудит и добивка
                            // не должны молча терять overlay пересчёта.
                            // P3-6: missing берём из аудита injectionBase, а не viewPlan.
                            const worst = worstArmPoint(injectionBase, injectionMissing);
                            if (!worst) {
                              flash(armL('⚠ Дыра не определена'));
                              return;
                            }
                            const inj = injectArmCorrections(injectionBase, [worst], {
                              level,
                              // Волна 20/21: ручная добивка видит тот же итоговый максимум
                              // (бенчи → workMax → калибровка из снапшота в пустые ключи).
                              workMax: effectiveArmWorkMax({
                                workMax: armWorkMax,
                                bench: benchInput,
                                calibration: snapshotCalibration,
                              }),
                              weekIdxs: (injectionBase.weeks || []).map((_: any, i: number) => i),
                            });
                            // Волна 20 (review): ручная добивка — тоже пост-builder инъекция;
                            // caps возврата к нагрузке применяем и здесь (идемпотентно).
                            if (returnToLoadInput) applyArmReturnToLoadCapsToPlan(inj.plan, returnToLoadInput);
                            const next = refreshArmPlanSnapshot(inj.plan, level);
                            if (replanPlan) {
                              setReplanPlan(next);
                            } else {
                              setBuiltPlan(next);
                              setReplanPlan(null);
                              setReplanResult(null);
                            }
                            // Правки остаются overlay на новой базе — сбрасываем подпись,
                            // чтобы effect переписал в хранилище актуальный viewPlan.
                            committedEditsRef.current = '';
                            persistArmPlan(next);
                            flash(armL(`💉 Добито: ${armL(String(worst))} (${inj.injected} упражн., все недели)`));
                          } catch (e: any) {
                            flash(armL(`⚠ ${armL(String(e?.message || e))}`));
                          }
                        }}
                      >
                        {armL('💉 Добить худшую точку (')}
                        {injectionMissing[0]}
                        {armL(') во все недели')}
                      </AdBtn>
                    )}
                    {planAudit.duplicates.length > 0 && (
                      <div className="ad-muted">
                        {armL('Дубли (3+ сессии):')}{' '}
                        {planAudit.duplicates
                          .map((id: string) =>
                            armL(
                              String(
                                ((ARM_EXERCISES as any[]).find((e) => e.id === id)?.name as string | undefined) || id,
                              ),
                            ),
                          )
                          .join(', ')}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="ad-muted">{armL('План не собран — аудит появится после сборки.')}</div>
                )}
              </AdSec>
            </div>
            {editsCount > 0 && (
              <div className="ad-muted">
                {armL('✏️ Правки: ')}
                {editsCount}
                {armL(' упр. — гейты и отчёт по базовому плану.')}
              </div>
            )}
            <AdBanner tone="warn">
              <b>{armL('4 гейта:')}</b>{' '}
              {armL(
                ' humerus (side ≤3 сета/упр, ≤10%/нед, RIR≥2) · UCL (hook n00b) · shoulder (≥4, 12-20, RIR≥2) · tendon (12/16/18/22) — все в валидации.',
              )}
            </AdBanner>
            {/* CTA шага — одна, внизу карточки «Веса — детали» (ниже): дубль
                «Далее: Экспорт» здесь разрывал шаг и прятал веса под кнопкой. */}
          </>
        </AdCard>
      )}
      {step === 'quality' && builtPlan && (
        <AdCard data-arm="weights-card" className="ad-stepview">
          <AdSec
            title={armL('🏋️ Веса — детали')}
            hint={armL(
              'Веса из рабочих максимумов ARM (BB-ключи профиля сюда не попадают). Если пусто — вес по RIR (0 кг), масса тела максимумом не считается. Прогрессия: тяж 82%, техника 60%, памп 68% от максимума. Для grip — support/pinch отдельно.',
            )}
          >
            <>
              <div className="ad-stats">
                {Object.entries(armWorkMaxDisplay)
                  .filter(([k]) => k !== 'default')
                  .map(([k, v]) => (
                    <div key={k} className="ad-stat">
                      <div className="ad-stat-v">
                        {String(v)}
                        {armL(' кг')}
                      </div>
                      {/* P2-11: латинские ключи движка — по-русски. `default` не показываем:
                          движок больше не трактует его как максимум каждой мышцы.
                          Легаси-алиасы — из локальной карты; exercise-id остаётся как есть. */}
                      <div className="ad-stat-l">{armL(WORKMAX_ALIAS_RU[k] || ARM_MUSCLE_RU[k] || k)}</div>
                    </div>
                  ))}
              </div>
              {Object.keys(armWorkMaxDisplay).filter((k) => k !== 'default').length === 0 && (
                <div className="ad-muted">
                  {armL(
                    'Максимумы не заданы — введи их в «Параметры»; без них вес по RIR (0 кг), масса тела максимумом не считается.',
                  )}
                </div>
              )}
              <div className="ad-muted">
                {armL('Пример веса в плане (неделя 1, тяж):')}{' '}
                {(() => {
                  try {
                    const ex = viewPlan.weeks[0]?.sessions[0]?.exercises[0];
                    if (!ex) return '—';
                    return armL(
                      `${armL(ex.name)} — ${ex.workSets[0]?.weight ?? 0} кг × ${ex.workSets[0]?.reps} RIR${ex.rir} (${ex.tempoSpec})`,
                    );
                  } catch {
                    return '—';
                  }
                })()}
              </div>
              {discipline === 'armlifting' && (
                <AdSec title={armL('🏟 Помост: план попыток (опенер 90 / 96 / 102%)')} hook="platform">
                  <AdGrid cols="2">
                    <AdSheetSelect
                      label={armL('Снаряд')}
                      value={proPlatImpl}
                      onChange={setProPlatImpl}
                      options={Object.entries(PLATFORM_WR).map(([id, r]) => {
                        const nm = String((r as any).name || id);
                        return {
                          id,
                          label:
                            platformIsInternal(id) && !nm.includes('ориентир') ? armL(`${nm} (ориентир)`) : armL(nm),
                        };
                      })}
                    />
                    <AdField label={armL('Цель, кг')}>
                      <input
                        value={proPlatTarget}
                        onChange={(e) => setProPlatTarget(e.target.value)}
                        placeholder="100"
                        inputMode="decimal"
                      />
                    </AdField>
                  </AdGrid>
                  <div className="ad-muted">
                    {(() => {
                      const t = parseFloat(proPlatTarget);
                      if (!(t > 0)) return armL('Введите цель — покажем раскладку попыток и %WR.');
                      const att = planAttempts(t);
                      const wr = platformWrFor(proPlatImpl, profileSnapshot.sex || 'male');
                      const pct = Math.round((t / wr) * 1000) / 10;
                      const lvl =
                        pct >= 90 ? armL('элита') : pct >= 70 ? armL('соревновательный уровень') : armL('база');
                      const orientir = platformIsInternal(proPlatImpl);
                      return (
                        <>
                          <div className="ad-hero-side" data-arm="platform-wr">
                            <div className="ad-hero-score" aria-hidden>
                              <b>{pct}%</b>
                              <span>{orientir ? armL('ориентир') : 'WR'}</span>
                            </div>
                            <div className="ad-hero-name">
                              {armL('цель ')}
                              {t}
                              {armL(' кг · ')}
                              {orientir ? armL(`ориентир ${wr}`) : `WR ${wr}`}
                              {armL(' кг')}
                              <span>
                                {lvl}
                                {armL(' · опенер ')}
                                {att[0]}
                                {armL(' кг')}
                              </span>
                            </div>
                            <span className="ad-tag" data-sev={pct >= 90 ? 'ok' : pct >= 70 ? 'warn' : 'bad'}>
                              {lvl}
                            </span>
                          </div>
                          <div className="ad-volbar" aria-hidden>
                            <span style={{ width: `${Math.min(100, pct)}%` }} />
                          </div>
                          <div className="ad-stats">
                            {att.map((a: number, i: number) => (
                              <div key={i} className="ad-stat">
                                <div className="ad-stat-v">
                                  {a}
                                  {armL(' кг')}
                                </div>
                                <div className="ad-stat-l">
                                  {armL('Попытка ')}
                                  {i + 1}
                                </div>
                                <div className="ad-stat-s">{[90, 96, 102][i]}%</div>
                              </div>
                            ))}
                          </div>
                          {armL(
                            `Попытки: ${att.join(' / ')} кг · ${
                              orientir
                                ? armL(`ориентир ${wr} кг · цель ${pct}% ориентира`)
                                : armL(`WR ${wr} кг · цель ${pct}% WR`)
                            } — ${lvl}. Формат и последствия промаха зависят от регламента события.`,
                          )}
                        </>
                      );
                    })()}
                  </div>
                  <AdBtn
                    variant="ghost"
                    block
                    onClick={() => {
                      if (typeof document === 'undefined') return;
                      const input = document.createElement('input');
                      input.type = 'file';
                      input.accept = '.csv,.txt,.json,application/json,text/csv';
                      input.onchange = () => {
                        const f = input.files?.[0];
                        if (!f) return;
                        const reader = new FileReader();
                        reader.onload = () => {
                          const text = String(reader.result || '');
                          const isJson =
                            /\.json$/i.test(f.name) || text.trim().startsWith('{') || text.trim().startsWith('[');
                          const impSex = profileSnapshot.sex || 'male';
                          const parsed = isJson
                            ? parseArmResultJson(text, impSex)
                            : parseArmResultCsv(text, proPlatImpl, impSex);
                          if (parsed.errors.length > 0) {
                            flash(armL(`⚠ Импорт результатов: ${armL(String(parsed.errors[0]))}`));
                            return;
                          }
                          if (parsed.entries.length === 0) {
                            flash(armL('⚠ Импорт результатов: распознанных попыток нет.'));
                            return;
                          }
                          const log = applyArmResultImport(parsed, profileSnapshot.sex || 'male');
                          const impLabel = ARM_IMPLEMENT_LABEL[parsed.implement] || parsed.implement;
                          const pctKind = platformIsInternal(parsed.implement) ? armL('ориентир') : 'WR';
                          flash(
                            armL(
                              `📥 Импортировано попыток: ${parsed.entries.length} · снаряд ${armL(
                                String(impLabel),
                              )} · лучший ${parsed.bestKg} кг (${parsed.wrPct}% ${pctKind})${
                                parsed.warnings.length ? armL(` · замечаний: ${parsed.warnings.length}`) : ''
                              } · в журнале ${log.length}`,
                            ),
                          );
                          setPlatformTick((t) => t + 1);
                        };
                        reader.onerror = () => flash(armL('⚠ Импорт результатов: файл не прочитан.'));
                        reader.readAsText(f);
                      };
                      input.click();
                    }}
                  >
                    {armL('📥 Импорт результатов соревнований (CSV/JSON)')}
                  </AdBtn>
                  <div className="ad-muted" data-arm="platform-import-note">
                    {armL('Формат: CSV «снаряд,попытка,вес,результат» (1/0, да/нет) либо JSON')}{' '}
                    {`{ date, implement, attempts: [{ weightKg, success }] }`}
                    {armL(
                      '. Попадёт в журнал помоста с датой соревнования; ничего не угадывается — нераспознанное отбрасывается.',
                    )}
                  </div>
                  {platformLog.length > 0 && (
                    <div className="ad-list" data-arm="platform-log" style={{ marginTop: 6 }}>
                      <div className="ad-muted">{armL('Журнал помоста (последние 3):')}</div>
                      {platformLog.slice(-3).map((e: any, i: number) => (
                        <div
                          key={`${e.date}-${e.implement}-${i}`}
                          className="ad-finding"
                          data-level={e.success ? 'ok' : 'warn'}
                          style={{ fontVariantNumeric: 'tabular-nums' }}
                        >
                          {armL(ARM_IMPLEMENT_LABEL[e.implement] || e.implement || '—')} · {e.date} · {e.weightKg}{' '}
                          {armL(' кг ·')} {e.success ? armL('взят') : armL('промах')} · {e.wrPct ?? 0}%{' '}
                          {platformIsInternal(e.implement) ? armL('ориентир') : 'WR'}
                        </div>
                      ))}
                    </div>
                  )}
                </AdSec>
              )}
              <AdBtn variant="primary" block disabled={buildingPlan} onClick={handleBuild}>
                {armL('🔄 Пересобрать с весами')}
              </AdBtn>
              <AdCta>
                <AdBtn variant="primary" block hero onClick={() => setStep('export')}>
                  {armL('Далее: Экспорт →')}
                </AdBtn>
                <AdBtn variant="ghost" block onClick={() => setStep('plan')}>
                  {armL('← Назад')}
                </AdBtn>
              </AdCta>
            </>
          </AdSec>
        </AdCard>
      )}
      {step === 'export' && (
        <AdCard className="ad-stepview">
          <input
            type="file"
            accept="application/json,.json"
            aria-label={armL('Импорт плана JSON')}
            style={{ display: 'none' }}
            ref={jsonPlanInputRef}
            onChange={(e) => {
              const input = e.target as HTMLInputElement;
              const f = input.files?.[0];
              input.value = '';
              handleArmPlanJsonFile(f);
            }}
          />
          {!builtPlan ? (
            <AdEmpty
              icon="📤"
              title={armL('План не собран.')}
              sub={armL('Собери план на шаге «Сплит и цикл» — здесь появятся печать, календарь и обоснование.')}
            >
              <AdBtn variant="primary" block onClick={() => setStep('split')}>
                {armL('📚 К «Сплит и цикл»')}
              </AdBtn>
              <AdBtn variant="ghost" block onClick={() => setStep('params')}>
                {armL('🎛 К параметрам')}
              </AdBtn>
              <AdBtn
                variant="ghost"
                block
                data-arm="import-json"
                style={{ minHeight: 48 }}
                onClick={() => jsonPlanInputRef.current?.click()}
              >
                {armL('📥 Импорт JSON плана')}
              </AdBtn>
            </AdEmpty>
          ) : (
            <>
              <AdSec
                title={armL(`📤 Экспорт — ${armL(builtPlan.pattern.name)}`)}
                hint={armL('Печать · .ics · CSV · XLSX · копировать сводку')}
              >
                {exportBlocked && (
                  <AdBanner tone="bad" hook="export-blocked">
                    {armL('⛔ Экспорт заблокирован: ')}
                    {armLDeep(exportBlockReasons).join(' · ') || armL('план содержит safety-блокеры')}
                    {armL('. Сначала исправьте их в разделе «Качество».')}
                  </AdBanner>
                )}
                <div
                  className="ad-row"
                  data-arm="export-actions"
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(130px,1fr))',
                    gap: 8,
                    marginTop: 8,
                  }}
                >
                  <AdBtn
                    variant="primary"
                    disabled={exportBlocked}
                    onClick={async () => {
                      try {
                        assertArmPlanExportable(viewPlan);
                        let diag: any = null;
                        try {
                          const raw = armHealthGet('he_arm_last_diagnostics');
                          if (raw) diag = JSON.parse(raw);
                        } catch {
                          /* битый снимок диагностики — печать идёт без него */
                        }
                        try {
                          const trials = loadForceTrials();
                          const stats = buildWeeklyStats(trials, 12);
                          const ft = fatigueTrend(stats);
                          const tr = forceTrend(stats);
                          if (diag) {
                            diag.fatigue = ft?.text;
                            diag.trend = tr?.text;
                          }
                        } catch {
                          /* тренд усталости/силы — необязательное дополнение к печати */
                        }
                        let proSummary: any = null;
                        try {
                          if (builtPlan?.inputSnapshot) proSummary = buildArmProSummary(builtPlan.inputSnapshot);
                        } catch {
                          proSummary = null;
                        }
                        /** PRO-6 M12: движение армлифтинга из пака (единый ридер). */
                        const almPackLines = readArmliftMovementPack();
                        const armliftMovement = almPackLines.length ? almPackLines : null;
                        const html = buildArmPrintHtml(
                          viewPlan,
                          {
                            findings: diag?.findings,
                            humerusWarnings: diag?.humerusWarnings,
                            balanceWarnings: diag?.balanceWarnings,
                            asymmetryPct: diag?.asymmetryPct,
                            benchLevel: diag?.benchLevel,
                            fatigue: diag?.fatigue,
                            trend: diag?.trend,
                            info: [...(diag?.info ?? []), ...annotationLines.map((l) => `🎥 ${l}`)],
                            movement: diag?.movement,
                            armliftMovement,
                          },
                          proSummary,
                        );
                        const out = await printHtmlApk(html, `arm-plan-${localIsoDate()}.html`);
                        flash(shareOutcomeLabel(out));
                      } catch (e) {
                        flashExportError(e, armL(`⚠ Печать: ${armL(String((e as any)?.message || e))}`));
                      }
                    }}
                    style={{ minHeight: 48 }}
                  >
                    {armL('🖨 Печать')}
                  </AdBtn>
                  <AdBtn
                    variant="ghost"
                    disabled={exportBlocked}
                    style={{ minHeight: 48 }}
                    onClick={async () => {
                      try {
                        assertArmPlanExportable(viewPlan);
                        // P1-7 было→стало: .ics ставил события от сегодня; движок уже
                        // принимает второй аргумент — передаём дату начала плана.
                        const icsStart = /^\d{4}-\d{2}-\d{2}$/.test(planStartDate) ? planStartDate : undefined;
                        const ics = buildArmIcs(viewPlan, icsStart);
                        const out = await saveTextFileApk('arm-plan.ics', ics, 'text/calendar;charset=utf-8');
                        flash(shareOutcomeLabel(out));
                      } catch (e) {
                        flashExportError(e, `⚠ ICS: ${armL(String((e as any)?.message || e))}`);
                      }
                    }}
                  >
                    📅 .ics
                  </AdBtn>
                  <AdBtn
                    variant="ghost"
                    disabled={exportBlocked}
                    data-arm="export-csv"
                    onClick={async () => {
                      try {
                        assertArmPlanExportable(viewPlan);
                        const csv = buildArmPlanCsv(viewPlan);
                        const out = await saveCsvApk('arm-plan.csv', csv);
                        flash(shareOutcomeLabel(out));
                      } catch (e: any) {
                        flashExportError(e, `⚠ CSV: ${armL(String(e?.message || e))}`);
                      }
                    }}
                  >
                    📊 .csv
                  </AdBtn>
                  <AdBtn
                    variant="ghost"
                    disabled={exportBlocked}
                    data-arm="export-xlsx"
                    style={{ minHeight: 48 }}
                    onClick={async () => {
                      try {
                        assertArmPlanExportable(viewPlan);
                        // Ленивая загрузка тяжёлого XLSX-экспорта — только по клику.
                        const { downloadArmXlsx } = await import('../../../engines/arm/arm-xlsx-export');
                        // APK-путь: core/apk-share (Documents+Share), web — <a download>.
                        const res = await downloadArmXlsx(viewPlan);
                        if (res === 'xlsx') flash(armL('✅ XLSX плана выгружен'));
                        else if (res === 'xls') flash(armL('✅ XLS (HTML) плана выгружен'));
                        else flash(armL('⚠ XLSX не удалось'));
                      } catch (e) {
                        flashExportError(e, armL('⚠ XLSX не удалось'));
                      }
                    }}
                  >
                    📊 XLSX
                  </AdBtn>
                  <AdBtn
                    variant="ghost"
                    disabled={exportBlocked}
                    data-arm="export-json"
                    style={{ minHeight: 48 }}
                    onClick={async () => {
                      try {
                        assertArmPlanExportable(viewPlan);
                        const pat = String(viewPlan?.pattern?.id || viewPlan?.pattern?.name || 'plan').replace(
                          /[^\w.-]+/g,
                          '-',
                        );
                        const weeksN = Array.isArray(viewPlan?.weeks) ? viewPlan.weeks.length : 0;
                        // P3: inputSnapshot — один раз (внутри plan) и без цепочки previousPlan.
                        let exportSnapshot: any = viewPlan?.inputSnapshot;
                        if (exportSnapshot && typeof exportSnapshot === 'object' && 'previousPlan' in exportSnapshot) {
                          exportSnapshot = { ...exportSnapshot };
                          delete exportSnapshot.previousPlan;
                        }
                        const exportPlan =
                          exportSnapshot && exportSnapshot !== viewPlan?.inputSnapshot
                            ? { ...viewPlan, inputSnapshot: exportSnapshot }
                            : viewPlan;
                        const json = JSON.stringify(
                          {
                            version: 1,
                            exportedAt: new Date().toISOString(),
                            plan: exportPlan,
                          },
                          null,
                          2,
                        );
                        const out = await saveTextFileApk(
                          `arm-plan-${pat}-${weeksN}w.json`,
                          json,
                          'application/json;charset=utf-8',
                        );
                        flash(shareOutcomeLabel(out));
                      } catch (e) {
                        flashExportError(e, `⚠ JSON: ${armL(String((e as any)?.message || e))}`);
                      }
                    }}
                  >
                    {armL('🗄 JSON плана')}
                  </AdBtn>
                  <AdBtn
                    variant="ghost"
                    disabled={exportBlocked}
                    data-arm="export-md"
                    style={{ minHeight: 48 }}
                    onClick={async () => {
                      try {
                        assertArmPlanExportable(viewPlan);
                        const md = buildArmCoachReportMd(viewPlan, { todayIso: localIsoDate() });
                        const out = await saveTextFileApk(
                          armCoachReportFileName(viewPlan, localIsoDate()),
                          md,
                          'text/markdown;charset=utf-8',
                        );
                        flash(shareOutcomeLabel(out));
                      } catch (e) {
                        flashExportError(e, `⚠ Markdown: ${armL(String((e as any)?.message || e))}`);
                      }
                    }}
                  >
                    {armL('📝 Markdown-отчёт')}
                  </AdBtn>
                  <AdBtn
                    variant="ghost"
                    data-arm="import-json"
                    style={{ minHeight: 48 }}
                    onClick={() => jsonPlanInputRef.current?.click()}
                  >
                    {armL('📥 Импорт JSON плана')}
                  </AdBtn>
                  <AdBtn
                    variant="ghost"
                    disabled={exportBlocked}
                    onClick={async () => {
                      const tot = (viewPlan.weeks || []).reduce(
                        (a: number, w: any) =>
                          a +
                          (w.sessions || []).reduce(
                            (x: number, s: any) =>
                              x + (s.exercises || []).reduce((y: number, e: any) => y + (e.sets || 0), 0),
                            0,
                          ),
                        0,
                      );

                      const lines = [
                        armL(`🤝 Арм-план — ${armL(viewPlan.pattern.name)} (${viewPlan.weeks.length} нед)`),
                        [
                          armL(DISCIPLINES.find((d) => d.id === discipline)?.label || discipline),
                          armL(TECHNIQUES.find((t) => t.id === technique)?.label || technique),
                          armL(ARM_LEVEL_LABEL[level] || level),
                          armL(GOALS.find((g) => g.id === goal)?.label || goal),
                        ].join(' · '),
                        weakPoints.length
                          ? armL(`Слабые: ${weakPoints.map((m) => armL(ARM_MUSCLE_RU[m] || m)).join(', ')}`)
                          : armL('Без специализации'),
                        cycId ? armL(`Цикл: ${armL(getArmCycle(cycId)?.name || cycId)}`) : armL('Обычный план'),
                        ...(Array.isArray(viewPlan.blocks) && viewPlan.blocks.length
                          ? [
                              armL(
                                `Блоки: ${viewPlan.blocks
                                  .map((b: any) => `${armL(b.name)} (${b.weekStart}–${b.weekEnd})`)
                                  .join(' → ')}`,
                              ),
                            ]
                          : []),
                        ...(Array.isArray(viewPlan.peakWindows) && viewPlan.peakWindows.length
                          ? [
                              armL(
                                `Старты: ${viewPlan.peakWindows
                                  .map((p: any) => armL(`Н${p.week} (${p.priority})`))
                                  .join(', ')}`,
                              ),
                            ]
                          : []),
                        armL(
                          `Всего: ${armCountName(tot, RU_SETS, lang, ['set', 'sets'], ['serie', 'series'])} · стол-сессии ${
                            planDash ? planDash.tablePct : '—'
                          }% · объём ${planDash ? planDash.tableVolumePct : '—'}% · минуты ${
                            planDash?.tableMinutesPct == null ? armL('нет данных') : `${planDash.tableMinutesPct}%`
                          }`,
                        ),
                        (viewPlan.weeks || [])
                          .map((w: any) =>
                            armL(
                              `Н${w.week} (${armL(CYC_PHASE_RU[w.phase] || w.phase)}): ${(w.sessions || []).reduce(
                                (x: number, s: any) =>
                                  x + (s.exercises || []).reduce((y: number, e: any) => y + (e.sets || 0), 0),
                                0,
                              )}`,
                            ),
                          )
                          .join(' · '),
                        // Заметки/видео к упражнениям — тот же источник, что у печати.
                        ...annotationLines.map((l) => `🎥 ${armL(l)}`),
                      ];
                      // Движение схватки из диагностики (тот же diag, что у печати)
                      try {
                        const raw = armHealthGet('he_arm_last_diagnostics');
                        const dg = raw ? JSON.parse(raw) : null;
                        const mv = dg?.movement;
                        if (mv && typeof mv === 'object') {
                          const bits: string[] = [];
                          if (mv.matchPhase) bits.push(armL(`фаза ${matchPhaseRu(mv.matchPhase)}`));
                          if (mv.startNote) bits.push(armL('старт'));
                          if (mv.vectorNote) bits.push(armL('векторы'));
                          if (mv.tableStrengthNote) bits.push(armL('сила стола'));
                          if (mv.foulNote) bits.push(armL('фолы'));
                          if (bits.length) lines.push(armL(`🥋 Движение: ${bits.join(' · ')}`));
                          if (mv.humerusDangerNote) lines.push(`⛔ ${armL(String(mv.humerusDangerNote))}`);
                        }
                      } catch {
                        /* noop */
                      }
                      // PRO-6 M12: движение армлифтинга из пака (тот же ридер, что у печати)
                      const almSummaryLines = readArmliftMovementPack();
                      if (almSummaryLines.length)
                        lines.push(armL(`🏋️ Движение: ${armLDeep(almSummaryLines).join(' · ')}`));
                      const txt = lines.join('\n');
                      try {
                        assertArmPlanExportable(viewPlan);
                        const out = await copyOrShareText(txt, armL('Сводка арм-плана'));
                        if (out === 'copied') flash(armL('✅ Сводка скопирована'));
                        else if (out === 'shared') flash(armL('📤 Сводка отправлена'));
                        else flash(armL('⚠ Не удалось скопировать'));
                      } catch (e) {
                        flashExportError(e, armL('⚠ Не удалось скопировать'));
                      }
                    }}
                    style={{ minHeight: 48 }}
                  >
                    {armL('📋 Копировать сводку')}
                  </AdBtn>
                </div>
              </AdSec>
              <AdSec
                title={armL('💾 Варианты плана')}
                hint={armL('Сохранить текущий (с правками), загрузить, удалить. Кап 10.')}
                collapsible
                defaultOpen={false}
                summary={`${armVariants.length}/10`}
              >
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                  <AdField label={armL('Название варианта')}>
                    <input
                      aria-label={armL('Название варианта')}
                      value={variantName}
                      onChange={(e) => setVariantName(e.target.value)}
                      placeholder={armL(`${armL(viewPlan.pattern.name)} · ${viewPlan.weeks.length} нед`)}
                      style={{ minWidth: 180 }}
                    />
                  </AdField>
                  <AdBtn
                    variant="primary"
                    disabled={exportBlocked}
                    onClick={() => {
                      const name =
                        variantName.trim() ||
                        armL(
                          `${armL(viewPlan.pattern.name)} · ${viewPlan.weeks.length} нед · ${new Date().toLocaleDateString(
                            lang === 'en' ? 'en-GB' : lang === 'es' ? 'es-ES' : 'ru-RU',
                          )}`,
                        );

                      const v: ArmPlanVariant = {
                        id: `armv-${Date.now()}`,
                        name,
                        dateIso: new Date().toISOString(),
                        plan: viewPlan,
                      };
                      const next = [v, ...armVariants].slice(0, 10);
                      setArmVariants(next);
                      // P2-12: quota/приватный режим — не показываем ложный успех.
                      const savedOk = saveArmVariants(next);
                      setVariantName('');
                      flash(
                        savedOk
                          ? armL(`💾 Вариант сохранён: ${armL(name)}`)
                          : armL('⚠ Не сохранено: хранилище переполнено (вариант пропадёт после перезагрузки)'),
                      );
                    }}
                  >
                    {armL('💾 Сохранить вариант')}
                    {editsCount > 0 ? armL(' (с правками)') : ''}
                  </AdBtn>
                </div>
                {armVariants.length === 0 ? (
                  <div className="ad-muted">{armL('Вариантов пока нет.')}</div>
                ) : (
                  <div className="ad-list" data-arm="variants-list">
                    {armVariants.map((v) => (
                      <div key={v.id} className="ad-sec ad-bio" data-valid="na">
                        <div
                          className="ad-row"
                          style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}
                        >
                          <span style={{ flex: 1 }}>
                            <b>{v.name}</b>{' '}
                            <span className="ad-muted">
                              · {(v.plan?.weeks || []).length}
                              {armL(' нед · ')}
                              {String(v.dateIso || '').slice(0, 10)}
                            </span>
                          </span>
                          <AdChip
                            active={cmpIds.includes(v.id)}
                            onClick={() => {
                              setCmpIds((prev) => {
                                if (prev.includes(v.id)) return prev.filter((x) => x !== v.id);
                                return [...prev, v.id].slice(-2);
                              });
                            }}
                            aria-label={armL(`Сравнить ${v.name}`)}
                          >
                            ⇄
                          </AdChip>
                          <AdBtn
                            variant="ghost"
                            // P1-6 было→стало: загрузка сохранённого варианта НЕ гейтится
                            // exportBlocked — иначе blocked-план не даёт выйти из блокера.
                            aria-label={armL(`Загрузить ${v.name}`)}
                            style={{ minWidth: 48, minHeight: 48 }}
                            onClick={() => {
                              const normalized = normalizeImportedArmPlan(v.plan);
                              if (!normalized.ok) {
                                flash(armL(`⚠ Не удалось загрузить вариант «${v.name}»: ${normalized.error}`));
                                return;
                              }
                              const prepared = snapshotArmPlanForApply(normalized.plan);
                              if (!prepared.ok) {
                                flash(armL(`⚠ Не удалось загрузить вариант «${v.name}»: ${prepared.error}`));
                                return;
                              }
                              const persisted = applyValidatedArmPlan(prepared.plan);
                              flash(
                                persisted
                                  ? armL(`📥 Вариант загружен: ${v.name}`)
                                  : armL(
                                      `⚠ Вариант загружен: ${v.name}, но не сохранён: хранилище недоступно/переполнено`,
                                    ),
                              );
                            }}
                          >
                            📥
                          </AdBtn>
                          <AdBtn
                            variant="ghost"
                            // Wave 14 (review): гейт по ТЕКУЩЕМУ плану не должен блокировать
                            // скачивание здорового варианта: каждый вариант проверяется
                            // prepareArmPlanForApply + assertArmPlanExportable в обработчике.
                            aria-label={armL(`Скачать ${v.name} JSON`)}
                            style={{ minWidth: 48, minHeight: 48 }}
                            onClick={async () => {
                              try {
                                // 18.12.2026 (audit P1): легаси-вариант в localStorage может
                                // не иметь validation — нормализуем и пересчитываем снимок,
                                // чтобы гейт экспорта не был обойдён; сырой план не скачиваем.
                                const prepared = prepareArmPlanForApply(v.plan);
                                if (!prepared.ok) {
                                  flash(armL(`⚠ Вариант не прошёл проверку: ${prepared.error}`));
                                  return;
                                }
                                assertArmPlanExportable(prepared.plan);
                                const out = await saveTextFileApk(
                                  `arm-plan-${v.id}.json`,
                                  JSON.stringify({ ...v, plan: prepared.plan }, null, 2),
                                  'application/json;charset=utf-8',
                                );
                                flash(shareOutcomeLabel(out));
                              } catch (e) {
                                flashExportError(e, armL('⚠ Не удалось скачать'));
                              }
                            }}
                          >
                            📤
                          </AdBtn>
                          <AdBtn
                            variant="ghost"
                            aria-label={armL(`Удалить ${v.name}`)}
                            style={{ minWidth: 48, minHeight: 48 }}
                            onClick={() => {
                              const next = armVariants.filter((x) => x.id !== v.id);
                              if (saveArmVariants(next)) {
                                setArmVariants(next);
                                flash(armL('🗑 Вариант удалён'));
                              } else {
                                flash(armL('⚠ Не удалён: хранилище недоступно/переполнено'));
                              }
                            }}
                          >
                            ✕
                          </AdBtn>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {cmpDiff?.diff && (
                  <div
                    data-arm="variants-diff"
                    style={{
                      marginTop: 8,
                      padding: '8px 10px',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      background: 'var(--surface-2)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div className="ad-sec-t">
                      ⇄ {cmpDiff.names[0]} vs {cmpDiff.names[1]}
                    </div>
                    <div className="ad-muted" style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {armL('Недели ')}
                      {cmpDiff.diff.weeksA} → {cmpDiff.diff.weeksB}
                      {armL(' · Сеты ')}
                      {cmpDiff.diff.setsA} → {cmpDiff.diff.setsB} (
                      {cmpDiff.diff.setsB - cmpDiff.diff.setsA >= 0 ? '+' : ''}
                      {cmpDiff.diff.setsB - cmpDiff.diff.setsA})
                    </div>
                    <div className="ad-muted">
                      {armL('Фазы A: ')}
                      {cmpDiff.diff.phasesA ? armLDeep(cmpDiff.diff.phasesA.split('→')).join('→') : '—'}
                    </div>
                    <div className="ad-muted">
                      {armL('Фазы B: ')}
                      {cmpDiff.diff.phasesB ? armLDeep(cmpDiff.diff.phasesB.split('→')).join('→') : '—'}
                    </div>
                    {cmpDiff.diff.rows
                      .filter((r) => r.d !== 0)
                      .slice(0, 12)
                      .map((r) => (
                        <div
                          key={r.muscle}
                          className="ad-finding"
                          data-level="info"
                          style={{ fontVariantNumeric: 'tabular-nums' }}
                        >
                          {armL(ARM_MUSCLE_RU[r.muscle] || r.muscle)}: {r.a} → {r.b} ({r.d >= 0 ? '+' : ''}
                          {r.d})
                        </div>
                      ))}
                    {cmpDiff.diff.rows.every((r) => r.d === 0) && (
                      <div className="ad-muted">{armL('Объёмы идентичны.')}</div>
                    )}
                    {cmpDiff.diff.weightRows.length > 0 && (
                      <div data-arm="variants-diff-weights" className="ad-list" style={{ marginTop: 6 }}>
                        <div className="ad-muted">{armL('Веса верхнего сета (кг):')}</div>
                        {cmpDiff.diff.weightRows.slice(0, 10).map((r) => (
                          <div
                            key={r.name}
                            className="ad-finding"
                            data-level="info"
                            style={{ fontVariantNumeric: 'tabular-nums' }}
                          >
                            {armL(r.name)}: {r.a} → {r.b} ({r.d >= 0 ? '+' : ''}
                            {r.d})
                          </div>
                        ))}
                      </div>
                    )}
                    {cmpDiff.diff.rirRows.length > 0 && (
                      <div data-arm="variants-diff-rir" className="ad-list" style={{ marginTop: 6 }}>
                        <div className="ad-muted">{armL('RIR (средний):')}</div>
                        {cmpDiff.diff.rirRows.slice(0, 10).map((r) => (
                          <div
                            key={r.name}
                            className="ad-finding"
                            data-level="info"
                            style={{ fontVariantNumeric: 'tabular-nums' }}
                          >
                            {armL(r.name)}: {r.a} → {r.b} ({r.d >= 0 ? '+' : ''}
                            {r.d})
                          </div>
                        ))}
                      </div>
                    )}
                    {cmpDiff.diff.exRows.some((r) => r.status !== 'в обоих') && (
                      <div data-arm="variants-diff-ex" className="ad-list" style={{ marginTop: 6 }}>
                        <div className="ad-muted">{armL('Состав упражнений:')}</div>
                        {cmpDiff.diff.exRows
                          .filter((r) => r.status !== 'в обоих')
                          .map((r) => (
                            <div key={r.name} className="ad-finding" data-level="warn">
                              {armL(r.name)} — {armL(r.status)}
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                )}
                <div style={{ marginTop: 8 }}>
                  <AdField label={armL('Импорт варианта из JSON-файла')}>
                    <input
                      type="file"
                      accept="application/json,.json"
                      style={{ minHeight: 48 }}
                      // P1-6: импорт валидного варианта — путь спасения из blocked-плана.
                      aria-label={armL('Импорт варианта JSON')}
                      onChange={(e) => {
                        const f = (e.target as HTMLInputElement).files?.[0];
                        if (!f) return;
                        (e.target as HTMLInputElement).value = '';
                        const readText = (): Promise<string> => {
                          try {
                            const t = (f as any).text;
                            if (typeof t === 'function') return t.call(f);
                          } catch {
                            /* File.text() может отсутствовать/упасть — fallback на FileReader */
                          }
                          return new Promise((res, rej) => {
                            try {
                              const rd = new FileReader();
                              rd.onload = () => res(String(rd.result || ''));
                              rd.onerror = () => rej(new Error('read'));
                              rd.readAsText(f);
                            } catch (err) {
                              rej(err);
                            }
                          });
                        };
                        readText()
                          .then((txt: string) => {
                            try {
                              const j = JSON.parse(txt);
                              const plan = j && Array.isArray(j.weeks) ? j : j?.plan;
                              if (!plan || !Array.isArray(plan.weeks) || !plan.pattern) {
                                flash(armL('⚠ В файле нет арм-плана'));
                                return;
                              }
                              const prepared = prepareArmPlanForApply(plan);
                              if (!prepared.ok) {
                                flash(armL(`⚠ Не удалось проверить импортированный вариант: ${prepared.error}`));
                                return;
                              }
                              const v: ArmPlanVariant = {
                                id: `armv-${Date.now()}`,
                                name: String(
                                  j?.name || plan?.pattern?.name || prepared.plan?.pattern?.name || armL('Импорт'),
                                ).slice(0, 80),
                                dateIso: new Date().toISOString(),
                                plan: prepared.plan,
                              };
                              const next = [v, ...armVariants].slice(0, 10);
                              if (saveArmVariants(next)) {
                                setArmVariants(next);
                                flash(armL(`📥 Импортирован: ${v.name}`));
                              } else {
                                flash(armL('⚠ Не импортирован: хранилище недоступно/переполнено'));
                              }
                            } catch {
                              flash(armL('⚠ Битый JSON-файл'));
                            }
                          })
                          .catch(() => flash(armL('⚠ Не удалось прочитать файл')));
                      }}
                    />
                  </AdField>
                </div>
              </AdSec>
              <ArmAnnotationsPanel
                plan={viewPlan}
                lines={annotationLines}
                onChanged={() => setAnnotationTick((t) => t + 1)}
              />
              <AdSec
                title={armL('📖 Обоснование')}
                collapsible
                defaultOpen={false}
                summary={armL(`${(builtPlan.rationale || []).length} причин`)}
              >
                <div data-arm="rationale">
                  {(builtPlan.rationale || []).map((r: string, i: number) => (
                    <div key={i} className="ad-finding" data-level="info">
                      {armL(r)}
                    </div>
                  ))}
                </div>
              </AdSec>
              <AdSec title={armL('📊 Сводка')} collapsible defaultOpen={false} summary={armL('фазы · объём')}>
                <div className="ad-muted">
                  <b>{armL(viewPlan.report?.summary || '')}</b>
                </div>
                <div data-arm="report-lines">
                  {viewPlan.report?.techniqueRationale.map((r: string, i: number) => (
                    <div key={i} className="ad-finding" data-level="info">
                      {armL(r)}
                    </div>
                  ))}
                  {viewPlan.report?.gripRationale.map((r: string, i: number) => (
                    <div key={i} className="ad-finding" data-level="info">
                      {armL(r)}
                    </div>
                  ))}
                </div>
              </AdSec>
              <AdCta>
                <AdBtn variant="primary" block hero onClick={() => setStep('year')}>
                  {armL('Далее: Год →')}
                </AdBtn>
                <AdBtn variant="ghost" block onClick={() => setStep('quality')}>
                  {armL('← Назад')}
                </AdBtn>
              </AdCta>
            </>
          )}
        </AdCard>
      )}
      {step === 'year' && (
        <AdCard className="ad-stepview">
          <AdSec
            title={armL('🗓 Год по блокам')}
            hint={armL(
              'Серия задаёт блоки: база → сила → пик (+тейпер для приоритетов A/B). Каждый блок собирается своим планом, а весь год уходит в общий годовой план (направление «Арм») — превью блоков остаётся здесь.',
            )}
          >
            {armliftAnnualOverlay && armliftAnnualRange && (
              <div className="ad-tip" data-arm="armlift-annual-overlay">
                <b>{armL('🏋️ Армлифтинг-оверлей:')}</b>
                {armL(' старт нед ')}
                {armliftAnnualRange.start}
                {armliftAnnualRange.focusWeeks.length
                  ? armL(` · фокус: ${armLDeep(armliftAnnualRange.focusWeeks).join(' · ')}`)
                  : armL(' · фокус: поддержание фаз')}
                {' · '}
                {armL('перенесите/учтите в блоке вручную (авто-мутации нет).')}
                {armliftAnnualRange.coverage === 'none' ? (
                  <div className="ad-muted" data-arm="armlift-annual-overlay-hint" data-coverage="none">
                    {armL('Блоки года не покрывают недели оверлея ')}
                    {`${armliftAnnualRange.start}–${armliftAnnualRange.end}`}
                    {armL(' — перенесите фокус вручную.')}
                  </div>
                ) : armliftAnnualRange.coverage === 'partial' ? (
                  <div className="ad-muted" data-arm="armlift-annual-overlay-hint" data-coverage="partial">
                    {armL('Блоки года')}{' '}
                    {armliftAnnualRange.overlaps
                      .map((o) =>
                        armL(`«${armL(YEAR_PHASE_RU[o.phase] || o.phase)}» (нед ${o.blockFrom}–${o.blockTo})`),
                      )
                      .join(', ')}{' '}
                    {armL('покрывают недели оверлея ')}
                    {`${armliftAnnualRange.start}–${armliftAnnualRange.end}`}
                    {armL(' частично: покрыто')} {armliftAnnualRange.coveredRanges}
                    {armL(', не покрыто ')}
                    {armliftAnnualRange.uncoveredRanges}
                    {armL(' — учтите фокус при сборке.')}
                  </div>
                ) : (
                  <div className="ad-muted" data-arm="armlift-annual-overlay-hint" data-coverage="full">
                    {armliftAnnualRange.overlaps.length === 1 ? (
                      <>
                        {armL('Блок года «')}
                        {armL(
                          YEAR_PHASE_RU[armliftAnnualRange.overlaps[0].phase] || armliftAnnualRange.overlaps[0].phase,
                        )}
                        {armL('» (нед ')}
                        {`${armliftAnnualRange.overlaps[0].blockFrom}–${armliftAnnualRange.overlaps[0].blockTo}`}
                        {armL(') покрывает недели оверлея ')}
                        {`${armliftAnnualRange.start}–${armliftAnnualRange.end}`}
                        {armL(' — учтите фокус при сборке.')}
                      </>
                    ) : (
                      <>
                        {armL('Блоки года')}{' '}
                        {armliftAnnualRange.overlaps
                          .map((o) =>
                            armL(`«${armL(YEAR_PHASE_RU[o.phase] || o.phase)}» (нед ${o.blockFrom}–${o.blockTo})`),
                          )
                          .join(', ')}{' '}
                        {armL('покрывают недели оверлея ')}
                        {`${armliftAnnualRange.start}–${armliftAnnualRange.end}`}
                        {armL(' — учтите фокус при сборке.')}
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
            <AdGrid cols="2">
              <div>
                <div className="ad-fl">{armL('Серия')}</div>
                <div className="ad-chips">
                  {YEAR_SERIES.map((o) => (
                    <AdChip
                      key={o.id}
                      active={yearSeries === o.id}
                      onClick={() => {
                        setYearSeries(o.id);
                        setYearBuilt(null);
                      }}
                    >
                      {o.label}
                    </AdChip>
                  ))}
                </div>
              </div>
              <AdField label={armL('Недель в году')}>
                <input
                  type="number"
                  min={4}
                  max={52}
                  value={yearWeeksInput}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setYearWeeksInput(raw);
                    const n = parseInt(raw, 10);
                    if (Number.isFinite(n) && n >= 4 && n <= 52) {
                      setYearWeeks(n);
                      setYearBuilt(null);
                    }
                  }}
                  onBlur={() => {
                    const n = parseInt(yearWeeksInput, 10);
                    const next = Number.isFinite(n) ? Math.max(4, Math.min(52, n)) : yearWeeks;
                    setYearWeeks(next);
                    setYearWeeksInput(String(next));
                  }}
                />
              </AdField>
            </AdGrid>
            <AdSwitch
              checked={yearSuggest}
              onChange={(v) => {
                setYearSuggest(v);
                setYearBuilt(null);
              }}
              label={armL('Именные циклы в блоках (авто-подгонка вкл)')}
            />
            <div className="ad-list" data-arm="year-blocks">
              {yearBlocks.map((b: any) => (
                <div key={b.blockKey} className="ad-sec ad-bio" data-valid="na">
                  <div className="ad-row" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span>
                      <b>{armL(YEAR_PHASE_RU[b.phase] || b.phase)}</b>{' '}
                      <span className="ad-muted">
                        · {b.weeks}
                        {armL(' нед · приоритет ')}
                        {b.priority}
                      </span>
                    </span>
                    <span className="ad-tag">{armL(String(b.focus || ''))}</span>
                  </div>
                  {b.suggestedCycleId && (
                    <div className="ad-tip">
                      {armL('💡 Цикл: ')}
                      {armL(String(b.suggestedCycleNote || b.suggestedCycleId || ''))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </AdSec>
          {yearBuilt && (
            <AdSec
              title={armL('📊 Итог года')}
              collapsible
              defaultOpen={true}
              summary={armCountName(yearBuilt.length, RU_BLOCKS, lang, ['block', 'blocks'], ['bloque', 'bloques'])}
            >
              <div className="ad-list" data-arm="year-result">
                {yearBuilt.map((r: any, ri: number) => (
                  <div key={r.blockKey} className="ad-sec ad-bio" data-valid={r.warnings.length ? 'warn' : 'ok'}>
                    <div className="ad-row" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <span>
                        <b>{armL(YEAR_PHASE_RU[yearBlocks[ri]?.phase] || YEAR_PHASE_RU[r.phase] || r.blockKey)}</b>{' '}
                        <span className="ad-muted">
                          · {r.weeks.length}
                          {armL(' нед')}
                          {r.taperApplied ? armL(' · тейпер') : ''}
                          {r.peakApplied ? armL(' · пик') : ''}
                        </span>
                      </span>
                      {r.warnings.length > 0 && <span className="ad-tag">⚠ {r.warnings.length}</span>}
                    </div>
                    {r.warnings.slice(0, 3).map((w: string, i: number) => (
                      <div key={i} className="ad-finding" data-level="warn">
                        {armL(w)}
                      </div>
                    ))}
                    <div className="ad-tip" data-arm="annual-workmax">
                      {armYearWorkMaxLine(r.workMaxUsed, r.workMaxSource)}
                    </div>
                  </div>
                ))}
              </div>
            </AdSec>
          )}
          <AdCta>
            <AdBtn
              variant="primary"
              block
              hero
              disabled={yearBusy}
              onClick={async () => {
                if (yearBusy) return;
                setYearBusy(true);
                try {
                  // yield кадра: тяжёлая сборка не фризит UI, видна busy-строка
                  await new Promise((r) => setTimeout(r, 30));
                  // 2026-12: год собирается вне главного потока (worker), с sync-fallback.
                  // Сборка блоков — arm-build-worker-handler.ts: для каждого блока
                  // buildArmBlock(...) последовательно; workMax следующего переносится
                  // из предыдущего собранного (тот же гейт, что у buildAnnualPlan §5 P2).
                  // Волна 20: годовой вход получает те же свежие носимые, что и одиночная сборка.
                  const annualRecoveryBase = {
                    hrvMs: profileSnapshot.hrvMs,
                    sleepHours: profileSnapshot.sleepHours,
                    stressLevel: profileSnapshot.stressLevel,
                  };
                  const annualRecovery: any = armReadinessWearable
                    ? mergeWearableIntoArmReadiness(annualRecoveryBase, armReadinessWearable)
                    : annualRecoveryBase;
                  const configs = (yearBlocks as any[]).map((b: any) => ({
                    blockKey: b.blockKey,
                    weeks: b.weeks,
                    phase: b.phase,
                    priority: b.priority,
                    cfg: {
                      // 26.10.2026 было→стало: год собирался БЕЗ травм/оборудования/мобильности
                      // и цели — профиль с исключённым grip_support получал хватовые блоки,
                      // «Масса предплечья» молча превращалась в strength (buildArmBlock берёт
                      // цель из фазы). Теперь общий профиль-патч + goal/sex/daysPerWeek едут в блок.
                      ...armBuilderProfilePatch(profileSnapshot),
                      discipline,
                      level,
                      technique,
                      gripFocus,
                      workMax: armWorkMax,
                      labMrvMultiplier: labAdjust.mrvMultiplier,
                      labWarnings: labAdjust.warnings,
                      ...profileNutritionInputs,
                      weakPoints,
                      focusGroup: specialization ? focusGroup || undefined : undefined,
                      specialization,
                      patternId: patternId || undefined,
                      goal,
                      sex: profileSnapshot.sex,
                      daysPerWeek,
                      // Восстановление/возраст — иначе годовой блок строился с
                      // recoveryMult=1 и без masters-делод (review 2026-12).
                      bodyFat: profileSnapshot.bodyFat,
                      leanMass: profileSnapshot.leanMass,
                      hrvMs: annualRecovery.hrvMs,
                      sleepHours: annualRecovery.sleepHours,
                      stressLevel: profileSnapshot.stressLevel,
                      ageYears: parseFloat(proAge) > 0 ? parseFloat(proAge) : profileSnapshot.ageYears,
                      planStartWeek: isIsoDate(planStartDate) ? planStartDate : localIsoDate(),
                      competitionDate: proDate || undefined,
                      axisCheck: cycAxisOn
                        ? {
                            ...(axTrunk ? { trunkRotatedTowardAttack: true } : {}),
                            ...(axMisalign ? { wristElbowShoulderAligned: false } : {}),
                            ...(axBehind ? { wristBehindShoulder: true } : {}),
                            ...(axDorsal ? { wristExtendedDorsally: true } : {}),
                            ...(axCold ? { coldNoWarmup: true } : {}),
                            ...(axDefense ? { fightingFromDefense: true } : {}),
                            ...(axSideMax ? { sideMaxAttempt: true } : {}),
                          }
                        : undefined,
                      warmupDone: cycAxisOn && axCold && axWarm ? true : undefined,
                      elbowPain: parseFloat(proElbow) || undefined,
                      hookCapSets: parseFloat(cycHookCap) > 0 ? parseFloat(cycHookCap) : undefined,
                      testWeekEvery: parseFloat(testEvery) > 0 ? parseFloat(testEvery) : undefined,
                      coveragePriority: covPrio || undefined,
                      // PRO-PLAN/PRO-5/калибровка/бенчи/профиль — сквозной pass-through в годовой блок.
                      calibration: (viewPlan?.inputSnapshot as any)?.calibration,
                      calibrationPending: calPending || undefined,
                      bicepsEmphasis: bicepsEmph || undefined,
                      progressionStyle: progStyle !== 'auto' ? (progStyle as any) : undefined,
                      peaks: peaks.length ? peaks : undefined,
                      rotationMode: rotMode || undefined,
                      intensityTechniques: intensityT || undefined,
                      legsAnchor: legsAnchor || undefined,
                      checkins: checkins.length ? checkins : undefined,
                      readinessStatus:
                        pro7Readiness?.status === 'red' ||
                        pro7Readiness?.status === 'yellow' ||
                        pro7Readiness?.status === 'green'
                          ? pro7Readiness.status
                          : undefined,
                      readinessAutoApply,
                      returnToLoad: returnToLoadInput,
                      returnToLoadDays: hasReturnToLoadInput ? proClearDaysNum : undefined,
                      returnToLoadPain:
                        proPain.trim() !== '' && Number.isFinite(Number(proPain)) ? Number(proPain) : undefined,
                      mevFloorZeroMuscles: mevFloorZeroMuscles.length ? mevFloorZeroMuscles : undefined,
                      shoulderPriority: diagShoulderRisk || undefined,
                      // Волна 20: живые поля формы/хаба/факта доезжают до годового блока.
                      diary: buildArmDiaryInput(proSrpe, proElbow),
                      diarySessions: diarySessions.length ? (diarySessions as any) : undefined,
                      bodyWeightKg: parseFloat(proBw) > 0 ? parseFloat(proBw) : profileSnapshot.bodyWeightKg,
                      targetWeightKg: parseFloat(proTargetW) > 0 ? parseFloat(proTargetW) : undefined,
                      leftKg: parseFloat(proLeft) > 0 ? parseFloat(proLeft) : undefined,
                      rightKg: parseFloat(proRight) > 0 ? parseFloat(proRight) : undefined,
                      paraClass: proPara !== 'none' ? proPara : undefined,
                      supermatch: proSupermatch || undefined,
                      strapExpected: proStrap || undefined,
                      oppStyle: topOpp !== 'unknown' ? topOpp : undefined,
                      oppHand: topOppHand !== 'unknown' ? topOppHand : undefined,
                      weightDeltaKg:
                        parseFloat(topWD) !== 0 && Number.isFinite(parseFloat(topWD)) ? parseFloat(topWD) : undefined,
                      explosivePct: parseFloat(topExpl) > 0 ? parseFloat(topExpl) : undefined,
                      cnsCheck: topHeavy !== '' || topPullH !== '' ? true : undefined,
                      heavyGripThisWeek: parseInt(topHeavy) >= 0 ? parseInt(topHeavy) : undefined,
                      hoursSinceHeavyPull: parseFloat(topPullH) > 0 ? parseFloat(topPullH) : undefined,
                      bouts: readStoredArmBouts(),
                      specializationSchedule:
                        specialization && specBlocks.length ? specBlocksToSchedule(specBlocks) : undefined,
                      previousPlan: topContinuity ? loadArmContinuityPlan(discipline as string) : undefined,
                      calStartIso: proDate || undefined,
                      calPriority: topCalPrio,
                      calSeries: topCalSeries,
                      painMonitor: proPainMonitor || undefined,
                      acwrDangerMuscles: diagAcwrDangerMuscles.length ? diagAcwrDangerMuscles : undefined,
                      mevCalibration: mevCalibration ?? undefined,
                      adaptiveTaper: true,
                      acwrRatio: pro7AcwrSafeRatio,
                      workMaxByExercise: Object.keys(workMaxByExercise).length ? workMaxByExercise : undefined,
                      bench: benchInput,
                      equipment: profileSnapshot.equipment,
                      injuries: profileSnapshot.injuries,
                      mobilityRestrictions: profileSnapshot.mobilityRestrictions,
                      taperEnabled: b.priority !== 'C',
                      competitionPriority: b.priority,
                      cycleId: yearSuggest ? b.suggestedCycleId : undefined,
                      cycleConsent: yearSuggest ? true : undefined,
                      sparring:
                        proSpar === 'off'
                          ? undefined
                          : { intensityPct: Number(proSpar) as any, partnerDeltaKg: parseFloat(proSparDelta) || 0 },
                      forMode: cycFor || undefined,
                      forSpecialization: cycFor ? (cycForSpec as any) : undefined,
                    } as any,
                  }));
                  const res: any[] = await buildArmYearAsync(configs, { level });
                  setYearBuilt(res);
                  const warns = res.reduce((a: number, r: any) => a + (r.warnings || []).length, 0);
                  // PRO-7 P0: тот же год уходит в ОБЩИЙ годовой план (annual-training),
                  // а не остаётся превью внутри конструктора. Макро строится из тех же
                  // блоков через armYearBlocksToMacro — единый источник, без второй копии.
                  let annualNote = armL('общий годовой план не записан');
                  try {
                    const totalWeeks = yearBlocks.reduce((a: number, b: any) => a + (b.weeks || 0), 0);
                    const macro = armYearBlocksToMacro(yearBlocks as any, totalWeeks || undefined);
                    let plan = annualPlanFromMacro(macro, { level, workMax: armWorkMax, weakPoints });
                    for (const src of yearBlocks as any[]) {
                      const builtRow = res.find((r: any) => r.blockKey === src.blockKey);
                      const wmForBlock = builtRow?.workMaxUsed as Record<string, number> | undefined;
                      // 01.12.2026: ref.blockKey — layout-ключ макро (blk0-…-comparm-local-1),
                      // а src.blockKey — только competitionId. Писать по сырому src.blockKey
                      // значит молча терять конфиг: setAnnualBlockConfig не найдёт блок.
                      const targetKey =
                        plan.blocks.find((pb) => (pb.ref as any).competitionId === src.blockKey)?.ref.blockKey ||
                        src.blockKey;
                      plan = setAnnualBlockConfig(plan, targetKey, {
                        ...armBuilderProfilePatch(profileSnapshot),
                        discipline,
                        level,
                        technique,
                        gripFocus,
                        labMrvMultiplier: labAdjust.mrvMultiplier,
                        labWarnings: labAdjust.warnings,
                        ...profileNutritionInputs,
                        // Даты старта/старта — как в превью: persisted-блок без них терял
                        // losing-gate/дату-якорь (review 2026-12-16).
                        planStartWeek: isIsoDate(planStartDate) ? planStartDate : localIsoDate(),
                        competitionDate: proDate || undefined,
                        weakPoints,
                        focusGroup: specialization ? focusGroup || undefined : undefined,
                        specialization,
                        patternId: patternId || undefined,
                        goal,
                        sex: profileSnapshot.sex,
                        daysPerWeek,
                        bodyFat: profileSnapshot.bodyFat,
                        leanMass: profileSnapshot.leanMass,
                        hrvMs: annualRecovery.hrvMs,
                        sleepHours: annualRecovery.sleepHours,
                        stressLevel: profileSnapshot.stressLevel,
                        ageYears: parseFloat(proAge) > 0 ? parseFloat(proAge) : profileSnapshot.ageYears,
                        axisCheck: cycAxisOn
                          ? {
                              ...(axTrunk ? { trunkRotatedTowardAttack: true } : {}),
                              ...(axMisalign ? { wristElbowShoulderAligned: false } : {}),
                              ...(axBehind ? { wristBehindShoulder: true } : {}),
                              ...(axDorsal ? { wristExtendedDorsally: true } : {}),
                              ...(axCold ? { coldNoWarmup: true } : {}),
                              ...(axDefense ? { fightingFromDefense: true } : {}),
                              ...(axSideMax ? { sideMaxAttempt: true } : {}),
                            }
                          : undefined,
                        warmupDone: cycAxisOn && axCold && axWarm ? true : undefined,
                        elbowPain: parseFloat(proElbow) || undefined,
                        hookCapSets: parseFloat(cycHookCap) > 0 ? parseFloat(cycHookCap) : undefined,
                        testWeekEvery: parseFloat(testEvery) > 0 ? parseFloat(testEvery) : undefined,
                        coveragePriority: covPrio || undefined,
                        // PRO-PLAN/PRO-5/калибровка/бенчи/профиль — persist в общий годовой план.
                        calibration: (viewPlan?.inputSnapshot as any)?.calibration,
                        calibrationPending: calPending || undefined,
                        bicepsEmphasis: bicepsEmph || undefined,
                        progressionStyle: progStyle !== 'auto' ? (progStyle as any) : undefined,
                        peaks: peaks.length ? peaks : undefined,
                        rotationMode: rotMode || undefined,
                        intensityTechniques: intensityT || undefined,
                        legsAnchor: legsAnchor || undefined,
                        checkins: checkins.length ? checkins : undefined,
                        readinessStatus:
                          pro7Readiness?.status === 'red' ||
                          pro7Readiness?.status === 'yellow' ||
                          pro7Readiness?.status === 'green'
                            ? pro7Readiness.status
                            : undefined,
                        readinessAutoApply,
                        returnToLoad: returnToLoadInput,
                        returnToLoadDays: hasReturnToLoadInput ? proClearDaysNum : undefined,
                        returnToLoadPain:
                          proPain.trim() !== '' && Number.isFinite(Number(proPain)) ? Number(proPain) : undefined,
                        mevFloorZeroMuscles: mevFloorZeroMuscles.length ? mevFloorZeroMuscles : undefined,
                        shoulderPriority: diagShoulderRisk || undefined,
                        // Волна 20: живые поля формы/хаба/факта persist в общий годовой план.
                        diary: buildArmDiaryInput(proSrpe, proElbow),
                        diarySessions: diarySessions.length ? (diarySessions as any) : undefined,
                        bodyWeightKg: parseFloat(proBw) > 0 ? parseFloat(proBw) : profileSnapshot.bodyWeightKg,
                        targetWeightKg: parseFloat(proTargetW) > 0 ? parseFloat(proTargetW) : undefined,
                        leftKg: parseFloat(proLeft) > 0 ? parseFloat(proLeft) : undefined,
                        rightKg: parseFloat(proRight) > 0 ? parseFloat(proRight) : undefined,
                        paraClass: proPara !== 'none' ? proPara : undefined,
                        supermatch: proSupermatch || undefined,
                        strapExpected: proStrap || undefined,
                        oppStyle: topOpp !== 'unknown' ? topOpp : undefined,
                        oppHand: topOppHand !== 'unknown' ? topOppHand : undefined,
                        weightDeltaKg:
                          parseFloat(topWD) !== 0 && Number.isFinite(parseFloat(topWD)) ? parseFloat(topWD) : undefined,
                        explosivePct: parseFloat(topExpl) > 0 ? parseFloat(topExpl) : undefined,
                        cnsCheck: topHeavy !== '' || topPullH !== '' ? true : undefined,
                        heavyGripThisWeek: parseInt(topHeavy) >= 0 ? parseInt(topHeavy) : undefined,
                        hoursSinceHeavyPull: parseFloat(topPullH) > 0 ? parseFloat(topPullH) : undefined,
                        bouts: readStoredArmBouts(),
                        specializationSchedule:
                          specialization && specBlocks.length ? specBlocksToSchedule(specBlocks) : undefined,
                        previousPlan: topContinuity ? loadArmContinuityPlan(discipline as string) : undefined,
                        calStartIso: proDate || undefined,
                        calPriority: topCalPrio,
                        calSeries: topCalSeries,
                        painMonitor: proPainMonitor || undefined,
                        acwrDangerMuscles: diagAcwrDangerMuscles.length ? diagAcwrDangerMuscles : undefined,
                        mevCalibration: mevCalibration ?? undefined,
                        adaptiveTaper: true,
                        acwrRatio: pro7AcwrSafeRatio,
                        workMaxByExercise: Object.keys(workMaxByExercise).length ? workMaxByExercise : undefined,
                        bench: benchInput,
                        equipment: profileSnapshot.equipment,
                        injuries: profileSnapshot.injuries,
                        mobilityRestrictions: profileSnapshot.mobilityRestrictions,
                        // Тейпер: недели не фиксируем (undefined → defaultTaper по
                        // competitionPriority A=3/B=2), иначе persisted-блок получал
                        // 2 недели против 3 в превью (review 2026-12).
                        taper: { enabled: src.priority !== 'C' },
                        competitionPriority: src.priority,
                        cycleId: yearSuggest ? src.suggestedCycleId : undefined,
                        cycleConsent: yearSuggest ? true : undefined,
                        sparring:
                          proSpar === 'off'
                            ? undefined
                            : { intensityPct: Number(proSpar) as any, partnerDeltaKg: parseFloat(proSparDelta) || 0 },
                        forMode: cycFor || undefined,
                        forSpecialization: cycFor ? (cycForSpec as any) : undefined,
                        // 01.12.2026: вычисленный перенос сериализуем в persisted-план;
                        // пустой workMax не пишем — он отключил бы штатный перенос
                        // buildAnnualPlan (§5 P2) для блоков без профильных максимумов.
                        ...(hasArmWorkMaxData(wmForBlock) ? { workMax: wmForBlock } : {}),
                        // Перенос помечаем, чтобы пересборка downstream не
                        // зафиксировала старое значение (2026-12).
                        workMaxAuto:
                          builtRow?.workMaxSource === 'prev' || builtRow?.workMaxSource === 'mixed' ? true : undefined,
                        workMaxExplicit:
                          builtRow?.workMaxSource === 'mixed' ? builtRow?.workMaxExplicit || undefined : undefined,
                      } as any);
                    }
                    const outcome = buildAnnualPlan(plan, macro);
                    // Переполнение localStorage не должно выглядеть успехом: событие
                    // save-функции приходит синхронно, ловим локально (аудит 2026-12).
                    let quotaFailed = false;
                    const onQuota = () => {
                      quotaFailed = true;
                    };
                    try {
                      window.addEventListener('he-annual-plan-quota-error', onQuota);
                      saveAnnualTrainingPlan(outcome.plan);
                    } finally {
                      window.removeEventListener('he-annual-plan-quota-error', onQuota);
                    }
                    annualNote = quotaFailed
                      ? armL(
                          'общий годовой план НЕ сохранён: переполнение localStorage (освободите место и соберите год заново)',
                        )
                      : armL(
                          `в общий годовой план: собрано ${outcome.built}, пропущено ${outcome.skipped}, ошибок ${outcome.failed}`,
                        );
                    if (!quotaFailed && outcome.errors.length)
                      annualNote += armL(` · первая: ${outcome.errors[0].blockKey} — ${outcome.errors[0].message}`);
                  } catch (ae: any) {
                    annualNote = armL(`в общий годовой план не записан: ${armL(String(ae?.message || ae))}`);
                  }
                  flash(
                    armL(
                      `🗓 Год собран: ${armCountName(
                        res.length,
                        RU_BLOCKS,
                        lang,
                        ['block', 'blocks'],
                        ['bloque', 'bloques'],
                      )} · тейпер ${res.filter((r: any) => r.taperApplied).length} · предупр. ${warns} · ${annualNote}`,
                    ),
                  );
                } catch (e: any) {
                  flash(armL(`❌ Год: ${armL(String(e?.message || e))}`));
                } finally {
                  setYearBusy(false);
                }
              }}
            >
              {yearBusy ? armL('⏳ Собираем год…') : armL('🗓 Собрать год')}
            </AdBtn>
            <AdBtn variant="ghost" block onClick={() => setStep('export')}>
              {armL('← Назад')}
            </AdBtn>
          </AdCta>
        </AdCard>
      )}
    </AdRoot>
  );
}
