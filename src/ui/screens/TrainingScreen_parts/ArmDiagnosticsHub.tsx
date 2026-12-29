/** ArmDiagnosticsHub.tsx — ХАБ диагностики армрестлинга/армлифтинга PRO MAX (без рисков).
 * 5 подвкладок: Grip | Wrist/Rotation | Pressure | Strength(Dynamic+Bench) | Recovery(Tendon/ACWR)
 * - Углы РУ/РА/РН (ручной ввод) + VBT + Force + Dynamic F/t F100/F500 + asymmetry + benchmarks + fatigue + ACWR (факт, без оценок риска)
 * - Детали + info (без score/verification/уровней) + table 3/2/1 + tendon факт
 * - Видео: карточка «видео → углы» (BlazePose, 10 кадров) даёт диапазон/медиану плеча/локтя/кисти;
 *   ручной ввод углов остаётся, остальное — из замеров и дневника
 * - Вывод в Арм-конструктор via planner-bridge (weakpoints)
 *
 * Структура 1-в-1 с ТА-хабом (WLDiagnosticsHub): герой (шапка+чипы+параметры+как пользоваться)
 * → ряд табов с «Применить» → контент таба → «Итог и применение» → нижняя панель действий.
 */
import { localIsoDate } from '../../../core/local-date';
import { ruCount, RU_CORRECTIONS, type RuPluralForms } from '../../../engines/ru-plural';
import { getProfile } from '../../../core/profile-manager';
import React, { useMemo, useState, useEffect } from 'react';
import {
  diagnoseArmWeakDetailed,
  expandLegacyWeakPoints,
  LEGACY_TO_DETAILED,
} from '../../../engines/arm/arm-weakpoint.engine';
import { getArmLandmarks, tendonWeeklyLimit } from '../../../engines/arm/arm-volume-landmarks.engine';
import { armTendonBudgetFor } from '../../../engines/arm/arm-tendon-budget.engine';
import { checkHumerusGuard, checkWristBalance } from '../../../engines/arm/arm-injury-guard.engine';
import { tableWeekKind } from '../../../engines/arm/arm-table.engine';
import { buildArmDiagnosticsReport } from '../../../engines/arm/arm-diagnostics-hub.engine';
import {
  estimateArmAngles,
  validateArmAngles,
  recommendAnglesForTechnique,
  isAnglesVerified,
} from '../../../engines/arm/arm-motion-capture.engine';
import { estimateForceVector } from '../../../engines/arm/arm-force-capture.engine';
import { diagnoseVbt } from '../../../engines/arm/arm-vbt-capture.engine';
import { buildDynamicReport } from '../../../engines/arm/arm-dynamic-force.engine';
import {
  loadForceTrials,
  addForceTrial,
  buildWeeklyStats,
  fatigueTrend,
  forceTrend,
} from '../../../engines/arm/arm-force-history.store';
import { resolveArmLevelByTests } from '../../../engines/arm/arm-benchmarks.engine';
import { ARM_MUSCLE_RU } from '../../../engines/arm/arm-types';
import { applyToPlanner } from './planner-bridge';
import {
  AdRoot,
  AdCard,
  AdBtn,
  AdSteps,
  AdChip,
  AdSec,
  AdBanner,
  AdField,
  AdGrid,
  AdSwitch,
} from './arm-design-system';
import './arm-diag-lab.css';
import { TAB_DEFS } from './arm-hub-shared';
import type { HubTab, TiqBout } from './arm-hub-shared';
import { HubHead, HubOutput, HubP0Panel, HubAction, HubActionBar, HubTabNext, HubScenarios } from './arm-hub-panels';
import { HubGripTab, HubWristTab } from './arm-hub-tabs1';
import { HubPressureTab, HubStrengthTab, HubRecoveryTab } from './arm-hub-tabs2';
import { HubCorrectionTab } from './arm-hub-correction-tab';
import { refreshArmPlanSnapshot } from '../../../engines/arm/arm-plan-snapshot.engine';
import {
  ARM_BIOMECH,
  type ArmWeakPoint,
  isArmWeakPoint,
  vbtThresholdForWeakPoint,
  phaseForArmAngle,
  autoValidateArmAngles,
} from '../../../engines/arm/arm-biomechanics.engine';
import { ARM_CORRECTIONS } from '../../../engines/arm/arm-weakpoint-corrections';
import { auditArmPlan, worstArmPoint } from '../../../engines/arm/arm-plan-audit.engine';
import { buildArmReport } from '../../../engines/arm/arm-report.engine';
import { armDiagNextActions, armDiagNextActionsSummaryI18n } from '../../../engines/arm/arm-diag-next-actions.engine';
import { armSetFeedbackFromFacts } from '../../../engines/arm/arm-set-feedback.engine';
import {
  buildArmRecommendations,
  type ArmRecommendationsResult,
} from '../../../engines/arm/arm-recommendations.engine';
import { diagnoseArmWeakCause } from '../../../engines/arm/arm-weak-cause.engine';
import { rankCorrectionsForArm } from '../../../engines/arm/arm-correction-rank.engine';
import { doseLabel } from '../../../engines/arm/arm-correction-dose.engine';
import {
  doseForCauseV2,
  roleLabel,
  preventiveFor,
  shouldUseDoseV2,
} from '../../../engines/arm/arm-correction-pro2.engine';
import { simulateArmInjection } from '../../../engines/arm/arm-simulator.engine';
import { buildArmSpecBlock } from '../../../engines/arm/arm-spec-block.engine';
import {
  injectArmCorrections,
  saveArmPlanPrev,
  loadArmPlanPrev,
  clearArmPlanPrev,
  pushArmPlanHistory,
  loadArmPlanHistory,
  restoreArmPlanHistory,
} from '../../../engines/arm/arm-diagnostics-injection.engine';
import {
  detectArmWeakByE1rm,
  armVolumeHistory28d,
  armPointsForMuscles,
} from '../../../engines/arm/arm-diary-weak-detection.engine';
import { loadHubDiarySessions } from '../../../engines/hub-diary.engine';
import {
  assessArmMobility,
  mobilityFailForWeakPoint,
  applyArmMobilityToProfile,
} from '../../../engines/arm/arm-mobility.engine';
import { autoregArmFromDiary, type ArmDiaryDay } from '../../../engines/arm/arm-diary-autoreg.engine';
import { checkUCLGuard, checkShoulderGuard, checkTendonGuard } from '../../../engines/arm/arm-injury-guard.engine';
import {
  planBilateralVolume,
  loadBilateralHist,
  saveBilateralEntry,
  bilateralTrend,
} from '../../../engines/arm/arm-bilateral.engine';
import { scorePlatform, planAttempts, loadPlatformLog } from '../../../engines/arm/arm-platform.engine';
import { computeArmPerMuscleACWR, worstArmAcwrZone, armAcwrSummary } from '../../../engines/arm/arm-acwr.engine';
import { buildArmDiagnosticsHtml, buildArmDiagnosticsCsv } from '../../../engines/arm/arm-diagnostics-export.engine';
import { armPlanExportBlockReasons, buildArmIcs } from '../../../engines/arm/arm-export.engine';
import { applyArmReturnToLoadCapsToPlan } from '../../../engines/arm/arm-builder.engine';
import { buildArmBridgeData } from '../../../engines/arm/arm-bridge-payload.engine';
import { loadRedFlags, redFlagLabels } from '../../../engines/arm/arm-redflags.store';
import { readHumerusBridge } from '../../../engines/arm/arm-pro5-safety.engine';
import { wafSeniorClassFor } from '../../../engines/arm/arm-norms-table.engine';
import { analyzeTableIq, tableIqTrend } from '../../../engines/arm/arm-table-iq.engine';
import { profileOpponent } from '../../../engines/arm/arm-matchup.engine';
import { diagnoseMatchPhase } from '../../../engines/arm/arm-match-phases.engine';
import { assessStartReaction } from '../../../engines/arm/arm-start-reaction.engine';
import { analyzeVectorTimeline } from '../../../engines/arm/arm-vector-timeline.engine';
import { assessTableStrength } from '../../../engines/arm/arm-table-strength.engine';
import { assessHumerusDanger } from '../../../engines/arm/arm-humerus-checklist.engine';
import { assessFoulRisk } from '../../../engines/arm/arm-foul-risk.engine';
import { buildRehabPlan } from '../../../engines/arm/arm-rehab.engine';
import { loadArmMeasureHistory } from '../../../engines/arm/arm-force-history.store';
import { scoreArm, scoreLabel } from '../../../engines/arm/arm-scoring.engine';
import { loadSRPESessions } from '../../../engines/pro/srpe-store';
import { toDailyLoads, acuteChronicRatio } from '../../../engines/pro/training-load.engine';
import { haptics } from '../../../core/native-bridge';
import { printHtmlApk, shareOutcomeLabel, saveTextFileApk, saveCsvApk } from '../../../core/apk-share';
import { OrthoScreenCard } from './OrthoScreenCard';
import { erIrVerdict } from '../../../engines/arm/arm-shoulder-erir.engine';
import type { ArmPoseSummary } from '../../../engines/cv/pose-angles.engine';
import { hasArmPoseSummaryCore } from '../../../engines/cv/pose-angles.engine';
import { ARM_CONSENT_KEY, armConsentGranted, clearArmHealthStorage } from '../../../engines/arm/arm-consent';
import {
  seedArmFieldsFromMeasurements,
  syncHubFieldsToArmMeasurements,
} from '../../../engines/arm/arm-measurements-bridge';
import {
  armPainMonitor,
  armPainMonitorNote,
  ARM_PAIN_MONITOR_DISCLAIMER,
  type ArmPainMonitorResult,
} from '../../../engines/arm/arm-pain-monitor.engine';
import { assessArmReadiness } from '../../../engines/arm/arm-readiness.engine';
import {
  ARM_WEARABLE_STALE_NOTE,
  armWearableFreshness,
  armWearableSummary,
  mergeWearableIntoArmReadiness,
  parseArmWearableImport,
  readArmWearableDaily,
  type ArmWearableDaily,
} from '../../../engines/arm/arm-wearable.engine';
import { WEARABLE_UPDATED_EVENT, saveWearableDaily } from '../../../core/health-telemetry-bridge';
import { armL, useArmLang } from '../../../data/arm-i18n';

const STORAGE_KEY = 'he_arm_diagnostics_hub_v4';

/** «N слово» с локализованным словом (RU — прежний ruCount байт-в-байт). */
function armCount(n: number, forms: RuPluralForms, re: RegExp): string {
  return ruCount(n, forms).replace(re, (w) => armL(w));
}

/** Строка сводки рекомендаций: «СТОП/ВНИМАНИЕ/ИНФО: текст» — по частям, прочее — словарём. */
function armRecSummaryLine(line: string): string {
  const m = /^(СТОП|ВНИМАНИЕ|ИНФО): (.*)$/.exec(line);
  if (m) return `${armL(m[1])}: ${armL(m[2])}`;
  return armL(line);
}

/** Примечание боль-монитора: RU — строка движка байт-в-байт; EN/ES — из переведённых частей. */
function armPainNoteText(pm: ArmPainMonitorResult, lang: string): string {
  if (lang === 'ru') return armPainMonitorNote(pm);
  const verdict = pm.verdict === 'no_data' ? armL('нет данных') : armL(PAIN_VERDICT_RU[pm.verdict] || pm.verdict);
  const reasons =
    Array.isArray(pm.reasons) && pm.reasons.length
      ? ` — ${pm.reasons
          .slice(0, 2)
          .map((r) => armL(r))
          .join('; ')}`
      : '';
  return `${armL('Боль-мониторинг ARM')} [${verdict}]: ${armL(pm.nextStep)}${reasons}`;
}

/** Опциональное число из строкового поля хаба: пусто/нечисло → undefined (не 0). */
function parseOptionalNumber(raw: string): number | undefined {
  const s = String(raw ?? '').trim();
  if (!s) return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

/** Боль 0..10: пусто/нечисло/вне диапазона → undefined (не 0 и не отрицательное). */
function parsePainScore(raw: string): number | undefined {
  const n = parseOptionalNumber(raw);
  if (n === undefined || n < 0 || n > 10) return undefined;
  return n;
}

/** Сон (часы): пусто/нечисло/вне (0; 24] → undefined. */
function parseSleepHours(raw: string): number | undefined {
  const n = parseOptionalNumber(raw);
  if (n === undefined || n <= 0 || n > 24) return undefined;
  return n;
}

// Тестовые замеры (RT/Axle/pinch, TIQ, матчап) — данные здоровья: читаем и пишем
// только после явного согласия ('1'). Без marker или при отказе '0' — дефолты.
function hasArmConsentRefusal(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(ARM_CONSENT_KEY) === '0';
  } catch {
    return false;
  }
}

// TOP T1/T7b: Table-IQ журнал + матчап (отдельные ключи, v4-стейт не трогаем)
const TIQ_KEY = 'he_arm_table_iq';
const MU_KEY = 'he_arm_matchup';
function loadTiq(): TiqBout[] {
  try {
    if (!armConsentGranted()) return [];
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(TIQ_KEY) : null;
    const j = raw ? JSON.parse(raw) : [];
    return Array.isArray(j) ? j.filter((b) => b && typeof b === 'object').slice(0, 60) : [];
  } catch {
    return [];
  }
}
function saveTiq(bouts: TiqBout[], consent: boolean): void {
  try {
    if (consent && armConsentGranted() && typeof localStorage !== 'undefined')
      localStorage.setItem(TIQ_KEY, JSON.stringify(bouts.slice(0, 60)));
  } catch {
    /* запись Table-IQ — best-effort: без согласия/квоты не пишем */
  }
}
function loadMu(): { opp: string; hand: string; wd: string } {
  try {
    if (!armConsentGranted()) return { opp: 'unknown', hand: 'unknown', wd: '' };
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(MU_KEY) : null;
    const j = raw ? JSON.parse(raw) : {};
    return {
      opp: String((j as any).opp || 'unknown'),
      hand: String((j as any).hand || 'unknown'),
      wd: String((j as any).wd || ''),
    };
  } catch {
    return { opp: 'unknown', hand: 'unknown', wd: '' };
  }
}
function saveMu(mu: { opp: string; hand: string; wd: string }, consent: boolean): void {
  try {
    if (consent && armConsentGranted() && typeof localStorage !== 'undefined')
      localStorage.setItem(MU_KEY, JSON.stringify(mu));
  } catch {
    /* запись мю-состояния — best-effort: без согласия/квоты не пишем */
  }
}
// D4: персистентность P1/P2-состояния (отдельный ключ, v4-стейт не трогаем)
const P1_KEY = 'he_arm_diagnostics_hub_p1';
function loadP1State(): Record<string, any> {
  try {
    if (!armConsentGranted()) return {};
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(P1_KEY) : null;
    const j = raw ? JSON.parse(raw) : {};
    return j && typeof j === 'object' ? j : {};
  } catch {
    return {};
  }
}

/** Явный сброс: ключи тестовых замеров (v4, P1, TIQ, матчап, red-flags, сценарии, чек-ины, заметки). */
function clearArmHealthKeys(): void {
  // Единый список ARM health-ключей (включая армлифтинг-хаб): смена согласия
  // в одном хабе не открывает скрытые данные другого.
  clearArmHealthStorage();
}

/** Короткая подпись снимка плана из журнала: паттерн/недели/дата/размер (если парсится). */
function planHistoryPreview(raw: string): string {
  try {
    const j = JSON.parse(raw);
    const plan = j?.plan?.weeks ? j.plan : j?.weeks ? j : null;
    if (!plan) return armL('план не распознан');
    const bits: string[] = [];
    const pat = plan.pattern?.name || plan.pattern?.id || plan.name;
    if (pat) bits.push(String(pat));
    if (Array.isArray(plan.weeks) && plan.weeks.length) bits.push(armL(`${plan.weeks.length} нед`));
    const date = String(plan.planStartDate || plan.inputSnapshot?.planStartWeek || j?.planStartDate || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) bits.push(date);
    bits.push(armL(`${Math.max(0.1, Math.round((raw.length / 1024) * 10) / 10)} КБ`));
    return bits.join(' · ');
  } catch {
    return armL('битый JSON');
  }
}

type ArmDiagState = {
  rtKg: string;
  axleKg: string;
  axleImpl: string;
  excalKg: string;
  pinchSec: string;
  sideKg: string;
  backKg: string;
  leftKg: string;
  rightKg: string;
  bwKg: string;
  sex: string;
  weightClass: string;
  ageBand: string;
  cup: boolean;
  rising: boolean;
  /** Слабость щипка/большого пальца (self-report, без числовых норм). */
  thumb: boolean;
  /** Слабость ульнарной девиации (self-report). */
  ulnar: boolean;
  pron: boolean;
  sup: boolean;
  side: boolean;
  back: boolean;
  weakPoints: ArmWeakPoint[]; // 12 мёртвых точек
  technique: string;
  level: string;
  elbowDeg: string;
  forearmDeg: string;
  wristDeg: string;
  direction: 'to_little' | 'to_middle' | 'to_thumb';
  vbtWeight: string;
  vbtReps: string;
  vbtVel: string;
  /** PRO-3 P1: скорость 2-го подхода — честный loss между замерами (пусто = оценка best≈ввод+0.2). */
  vbtVel2: string;
  // dynamic: 4 trials
  fingerKg: string;
  fingerMs: string;
  hammerKg: string;
  hammerMs: string;
  hookKg: string;
  hookMs: string;
  cupKg: string;
  cupMs: string;
  /** Аудит 2026-10 раунд-2: измеримый t0.5F (мс до половины силы) на каждый из 4 тестов.
   *  Он задаёт ГРАДИЕНТ — главный предиктор взрывной силы (PoinT GO RFD-2026).
   *  Пусто = оценка (~42% времени), помечается `~оц` в выводе. */
  fingerT05Ms?: string;
  hammerT05Ms?: string;
  hookT05Ms?: string;
  cupT05Ms?: string;
  wristCurlLb: string;
  pronHoldSec: string;
  cupHoldSec: string;
  cocLevel: string;
  /** 26.10.2026: баланс ротаторов плеча (Pascoa 2026) — сила внешней/внутренней
   *  ротации одним способом замера (Нм или кг). Пусто = finding не пишется. */
  erKg?: string;
  irKg?: string;
  /** P2: фаза срыва схватки setup/start/mid/pin — бонус ранжиру (пусто = без бонуса). */
  failurePoint?: string;
  /** D2 PRO-2: неделя микро-волны коррекции 1/2/3 (пусто = без волны, байт-в-байт). */
  corrWave?: string;
};

const DEFAULT_STATE: ArmDiagState = {
  rtKg: '',
  axleKg: '',
  axleImpl: 'saxon',
  excalKg: '',
  pinchSec: '',
  sideKg: '',
  backKg: '',
  leftKg: '',
  rightKg: '',
  bwKg: '80',
  sex: 'male',
  weightClass: '',
  ageBand: '',
  cup: false,
  rising: false,
  thumb: false,
  ulnar: false,
  pron: false,
  sup: false,
  side: false,
  back: false,
  weakPoints: [],
  technique: 'balanced',
  level: 'intermediate',
  elbowDeg: '110',
  forearmDeg: '90',
  wristDeg: '10',
  direction: 'to_middle',
  vbtWeight: '',
  vbtReps: '',
  vbtVel: '',
  vbtVel2: '',
  fingerKg: '',
  fingerMs: '',
  hammerKg: '',
  hammerMs: '',
  hookKg: '',
  hookMs: '',
  cupKg: '',
  cupMs: '',
  wristCurlLb: '',
  pronHoldSec: '',
  cupHoldSec: '',
  cocLevel: '',
  failurePoint: '',
  corrWave: '',
  erKg: '',
  irKg: '',
};

/** Загрузка v4/v3/v2 состояния (только при явном согласии '1'). */
function loadDiagnosticsStateRaw(): ArmDiagState {
  try {
    // Явное согласие '1': без marker или при отказе '0' старые замеры (включая
    // legacy v2/v3) не читаем — после reload скрытые значения не всплывают.
    if (!armConsentGranted()) return DEFAULT_STATE;
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      // миграция: гарантируем weakPoints массив
      if (!Array.isArray(parsed.weakPoints)) parsed.weakPoints = [];
      // E15 P2: валидация формы — только канонические 12 точек, макс 3
      parsed.weakPoints = parsed.weakPoints
        .filter((w: unknown) => typeof w === 'string' && isArmWeakPoint(w))
        .slice(0, 3);
      return { ...DEFAULT_STATE, ...parsed };
    }
    const v3 = localStorage.getItem('he_arm_diagnostics_hub_v3');
    if (v3) {
      const parsed = JSON.parse(v3);
      // v3 → v4: развернуть legacy booleans в weakPoints
      const legacy: string[] = [];
      if (parsed.cup) legacy.push('cup');
      if (parsed.rising) legacy.push('rising');
      if (parsed.pron) legacy.push('pronation');
      if (parsed.sup) legacy.push('supination');
      if (parsed.side) legacy.push('side');
      if (parsed.back) legacy.push('back');
      const expanded = expandLegacyWeakPoints(legacy);
      return { ...DEFAULT_STATE, ...parsed, weakPoints: expanded.slice(0, 3) };
    }
    const v2 = localStorage.getItem('he_arm_diagnostics_hub_v2');
    if (v2) return { ...DEFAULT_STATE, ...JSON.parse(v2), weakPoints: [] };
  } catch {
    /* битый JSON или недоступное хранилище — стартуем с DEFAULT_STATE */
  }
  return DEFAULT_STATE;
}

/** Legacy-поле `axleKg` зависит от исполнения: apollon → axleKg, иначе Saxon → saxonKg. */
function armDiagMeasurementsView(s: ArmDiagState): Record<string, any> {
  const out: Record<string, any> = { ...s };
  if (s.axleImpl !== 'apollon') {
    out.saxonKg = s.axleKg;
    delete out.axleKg;
  } else {
    out.saxonKg = '';
  }
  return out;
}

/**
 * Загрузка v4/v3/v2 + seed замеров из единого профиля ARM-R15 (только при согласии).
 * Seed только для чистого хаба (без своего сохранения): сохранённые пустые поля —
 * это осознанно очищенные значения, их не воскрешаем.
 */
function loadDiagnosticsState(): ArmDiagState {
  const base = loadDiagnosticsStateRaw();
  if (!armConsentGranted()) return base;
  let hasStored = false;
  try {
    hasStored = !!(
      localStorage.getItem(STORAGE_KEY) ||
      localStorage.getItem('he_arm_diagnostics_hub_v3') ||
      localStorage.getItem('he_arm_diagnostics_hub_v2')
    );
  } catch {
    hasStored = false;
  }
  if (hasStored) return base;
  const seeded = seedArmFieldsFromMeasurements(armDiagMeasurementsView(base));
  const { saxonKg, axleKg: seededAxle, ...restSeeded } = seeded;
  const axle = base.axleImpl !== 'apollon' ? saxonKg || base.axleKg : seededAxle || base.axleKg;
  return { ...base, ...restSeeded, axleKg: axle };
}

/** Русские подписи вердикта болевого монитора (data-verdict остаётся машинным). */
const PAIN_VERDICT_RU: Record<string, string> = {
  ok: 'норма',
  caution: 'осторожно',
  deload: 'разгрузка',
  stop: 'стоп-нагрузка',
};

/** Человеческие подписи слабых точек (вместо сырых id движка в тостах/подписях). */
function armWeakPointLabel(wp: string): string {
  return armL(ARM_BIOMECH[wp as ArmWeakPoint]?.label || wp);
}

/** Человеческие подписи источников рекомендаций (вместо сырых id `arm-*`). */
const REC_SOURCE_RU: Record<string, string> = {
  'arm-acwr': 'нагрузка (ACWR)',
  'arm-pain-monitor': 'монитор боли',
  'arm-plan-score': 'оценка плана',
  'arm-readiness': 'готовность',
  'arm-recommendations': 'рекомендации',
  'arm-set-feedback': 'обратная связь по подходам',
  'arm-waf-2026': 'WAF 2026',
  'waf-approx': 'WAF (приблизительно)',
  'waf-eligibility': 'WAF (допуск)',
  'waf-multi-entry': 'WAF (несколько попыток)',
};

export interface ArmDiagnosticsHubProps {
  /** Стартовая внутренняя вкладка (deep-link из «Студии диагностики»); по умолчанию — «Хват». */
  initialTab?: HubTab;
}

export const ArmDiagnosticsHub: React.FC<ArmDiagnosticsHubProps> = ({ initialTab }) => {
  const lang = useArmLang();
  const [state, setState] = useState<ArmDiagState>(loadDiagnosticsState);
  const [consent, setConsentState] = useState<boolean>(armConsentGranted);
  // Внешний грант согласия (другой хаб/вкладка): не перезаписываем его свежие
  // сохранённые данные нашими дефолтами, загруженными пока consent был '0'.
  const skipExternalGrantPersistRef = React.useRef(0);
  // ARM-R15: предыдущее сохранённое состояние — чтобы отличать очистку поля от первого рендера.
  const prevMeasureStateRef = React.useRef<ArmDiagState | null>(null);
  // Маркер — источник истины для чипа: другой хаб/сессия может сменить его при смонтированном.
  const consentOn = armConsentGranted();
  const [tab, setTab] = useState<HubTab>(() =>
    initialTab && TAB_DEFS.some((t) => t.id === initialTab) ? initialTab : 'grip',
  );
  const [toast, setToast] = useState<string>('');
  const [forceHistoryTick, setForceHistoryTick] = useState(0);
  useEffect(() => {
    const bump = () => setForceHistoryTick((n) => n + 1);
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === 'he_profile_v2' || e.key === 'he_workout_log_v2') bump();
    };
    window.addEventListener('profile-updated', bump);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('profile-updated', bump);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  useEffect(() => {
    try {
      const p = getProfile() as any;
      const bw = Number(p?.bodyweight ?? p?.weightKg ?? p?.settings?.bodyweight);
      const sx = p?.sex ?? p?.settings?.sex;
      setState((prev) => {
        const nextBw = !prev.bwKg && Number.isFinite(bw) && bw > 0 ? String(bw) : prev.bwKg;
        const nextSex = !prev.sex && (sx === 'male' || sx === 'female') ? sx : prev.sex;
        if (nextBw === prev.bwKg && nextSex === prev.sex) return prev;
        return { ...prev, bwKg: nextBw, sex: nextSex };
      });
    } catch {
      /* ignore */
    }
  }, []);
  const [humerusTick, setHumerusTick] = useState(0);
  const [humerusAxisOkState, setHumerusAxisOkState] = useState<boolean | null>(null);
  const [healthEpoch, setHealthEpoch] = useState(0);
  const p1saved = useMemo(loadP1State, []);
  const [specWeeks, setSpecWeeks] = useState(String((p1saved as any).specWeeks ?? '6'));
  const [injectMsg, setInjectMsg] = useState('');
  const [planNonce, setPlanNonce] = useState(0);
  const [planHistoryNonce, setPlanHistoryNonce] = useState(0);
  const [wearableTick, setWearableTick] = useState(0);
  // wave 11: импорт CSV/JSON носимого (health-данные — только при согласии ARM)
  const [wearableImportText, setWearableImportText] = useState('');
  const [wearableImportMsg, setWearableImportMsg] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);
  // P2-9: маркер согласия мог отозвать другой ARM-хаб, пока этот смонтирован.
  const consentLostMsg = armL('Согласие ARM отозвано — health-данные не сохранены (работаем в памяти)');
  const showConsentLost = () => {
    setToast(consentLostMsg);
    setTimeout(() => setToast(''), 3000);
  };
  // Паритет с ТА/стронгом: ⭐ предпочитаемое упражнение коррекции на мёртвую точку.
  // Реально влияет: идёт первым в rankedIds инъекции и в preferredExerciseIds моста.
  const [armPrefCorr, setArmPrefCorrState] = useState<Record<string, string>>(() => {
    // ⭐-предпочтение — тоже health-данные: читаем только при явном согласии.
    if (!armConsentGranted()) return {};
    try {
      const raw = localStorage.getItem('he_arm_preferred_corr_v1');
      const p = raw ? JSON.parse(raw) : {};
      return p && typeof p === 'object' ? p : {};
    } catch {
      return {};
    }
  });
  const setArmPrefCorr = (wp: string, id: string) => {
    if (consent && !armConsentGranted()) showConsentLost();
    setArmPrefCorrState((prev) => {
      const next = { ...prev };
      if (next[wp] === id) delete next[wp];
      else next[wp] = id;
      try {
        // Без согласия выбор живёт в памяти, в хранилище не пишется.
        if (consent && armConsentGranted()) localStorage.setItem('he_arm_preferred_corr_v1', JSON.stringify(next));
      } catch {
        /* noop */
      }
      return next;
    });
  };
  const [hasInjectPrev, setHasInjectPrev] = useState<boolean>(() => {
    try {
      return !!localStorage.getItem('he_arm_plan_saved_prev');
    } catch {
      return false;
    }
  });
  // Живой аудит плана: конструктор сохранил план (или инъекция/откат) → перечитать
  useEffect(() => {
    const bump = () => {
      setPlanNonce((n) => n + 1);
      setHasInjectPrev(
        (() => {
          try {
            return !!localStorage.getItem('he_arm_plan_saved_prev');
          } catch {
            return false;
          }
        })(),
      );
    };
    try {
      window.addEventListener('he-arm-plan-saved', bump as EventListener);
      window.addEventListener('storage', bump as EventListener);
    } catch {
      /* noop */
    }
    return () => {
      try {
        window.removeEventListener('he-arm-plan-saved', bump as EventListener);
        window.removeEventListener('storage', bump as EventListener);
      } catch {
        /* noop */
      }
    };
  }, []);
  // wave 10/13: синхронизация носимого (health-telemetry-bridge) + возврат вкладки
  // (visibilitychange → visible, focus) + таймер полуночи → перечитать карточку.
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
  const [bilatTick, setBilatTick] = useState(0);
  // Аудит 2026-10 раунд-3: циклы видео-трека (vMax) → источник VBT-потери без ручного ввода
  const [trackCycles, setTrackCycles] = useState<any[]>([]);
  // Результат видео-разбора углов живёт в хабе: переключение таба его не стирает
  const [poseSummary, setPoseSummary] = useState<ArmPoseSummary | null>(null);
  const [mobWristFlex, setMobWristFlex] = useState((p1saved as any).mobWristFlex !== false);
  const [mobWristExt, setMobWristExt] = useState((p1saved as any).mobWristExt !== false);
  const [mobPron, setMobPron] = useState((p1saved as any).mobPron !== false);
  const [mobSup, setMobSup] = useState((p1saved as any).mobSup !== false);
  const [mobElbow, setMobElbow] = useState((p1saved as any).mobElbow !== false);
  const [mobRetest, setMobRetest] = useState<'' | 'better' | 'same'>(((p1saved as any).mobRetest as any) || '');
  const [mobMsg, setMobMsg] = useState('');
  // D1: боли + сон; D4: попытка помоста
  const [painElbow, setPainElbow] = useState(String((p1saved as any).painElbow ?? ''));
  const [painWrist, setPainWrist] = useState(String((p1saved as any).painWrist ?? ''));
  const [sleepHours, setSleepHours] = useState(String((p1saved as any).sleepHours ?? ''));
  const [attKg, setAttKg] = useState(String((p1saved as any).attKg ?? ''));
  const [attOk, setAttOk] = useState(true);
  const [attTick, setAttTick] = useState(0);
  // TOP T1/T7b: матчап + Table-IQ журнал (свои ключи)
  const [tiq, setTiq] = useState<TiqBout[]>(() => loadTiq());
  const [tiqFouls, setTiqFouls] = useState('');
  const [tiqWin, setTiqWin] = useState(true);
  const [tiqSlip, setTiqSlip] = useState(false);
  const [tiqStrap, setTiqStrap] = useState(false);
  const [tiqCenter, setTiqCenter] = useState('');
  const [tiqFinish, setTiqFinish] = useState('');
  const [muState, setMuState] = useState(() => loadMu());
  // TOP T5b: return-to-pull (локальное состояние, без персиста)
  const [rhInjury, setRhInjury] = useState('none');
  const [rhWeeks, setRhWeeks] = useState('');
  const [rhPain, setRhPain] = useState('');
  const [rhSurg, setRhSurg] = useState(false);
  // Болевой монитор 24/48ч — локальное состояние, без storage
  const [pmBefore, setPmBefore] = useState('');
  const [pmDuring, setPmDuring] = useState('');
  const [pmMorning, setPmMorning] = useState('');
  const [pmDay, setPmDay] = useState<'training' | 'rest'>('training');
  const [pmNight, setPmNight] = useState(false);
  const [pmSharp, setPmSharp] = useState(false);
  // Движение схватки P1–P6 (персист в P1_KEY, v4-стейт не трогаем)
  const [mvPhase, setMvPhase] = useState(String((p1saved as any).mvPhase ?? ''));
  const [mvDetail, setMvDetail] = useState(String((p1saved as any).mvDetail ?? ''));
  const [stReaction, setStReaction] = useState(String((p1saved as any).stReaction ?? ''));
  const [stFalse, setStFalse] = useState(String((p1saved as any).stFalse ?? ''));
  const [stCenter, setStCenter] = useState(String((p1saved as any).stCenter ?? ''));
  const [vecSR, setVecSR] = useState(String((p1saved as any).vecSR ?? ''));
  const [vecSP, setVecSP] = useState(String((p1saved as any).vecSP ?? ''));
  const [vecSB, setVecSB] = useState(String((p1saved as any).vecSB ?? ''));
  const [vecSS, setVecSS] = useState(String((p1saved as any).vecSS ?? ''));
  const [vecMR, setVecMR] = useState(String((p1saved as any).vecMR ?? ''));
  const [vecMP, setVecMP] = useState(String((p1saved as any).vecMP ?? ''));
  const [vecMB, setVecMB] = useState(String((p1saved as any).vecMB ?? ''));
  const [vecMS, setVecMS] = useState(String((p1saved as any).vecMS ?? ''));
  const [vecPR, setVecPR] = useState(String((p1saved as any).vecPR ?? ''));
  const [vecPP, setVecPP] = useState(String((p1saved as any).vecPP ?? ''));
  const [vecPB, setVecPB] = useState(String((p1saved as any).vecPB ?? ''));
  const [vecPS, setVecPS] = useState(String((p1saved as any).vecPS ?? ''));
  const [tsWrist, setTsWrist] = useState(String((p1saved as any).tsWrist ?? ''));
  const [tsPron, setTsPron] = useState(String((p1saved as any).tsPron ?? ''));
  const [tsRising, setTsRising] = useState(String((p1saved as any).tsRising ?? ''));
  const [tsPin, setTsPin] = useState(String((p1saved as any).tsPin ?? ''));
  const [tsR1, setTsR1] = useState(String((p1saved as any).tsR1 ?? ''));
  const [tsR3, setTsR3] = useState(String((p1saved as any).tsR3 ?? ''));
  const [flElbow, setFlElbow] = useState(String((p1saved as any).flElbow ?? ''));
  const [flShoulder, setFlShoulder] = useState(String((p1saved as any).flShoulder ?? ''));
  const [flPeg, setFlPeg] = useState(String((p1saved as any).flPeg ?? ''));
  const [flClean, setFlClean] = useState(String((p1saved as any).flClean ?? ''));
  const [flLosing, setFlLosing] = useState(String((p1saved as any).flLosing ?? ''));
  const [dgLosing, setDgLosing] = useState((p1saved as any).dgLosing === true);
  const [dgSideMax, setDgSideMax] = useState((p1saved as any).dgSideMax === true);
  const [dgFatigue, setDgFatigue] = useState((p1saved as any).dgFatigue === true);
  const [dgPress, setDgPress] = useState((p1saved as any).dgPress === true);
  const [dgElbow, setDgElbow] = useState(String((p1saved as any).dgElbow ?? ''));
  /** Сброс health-данных в памяти (отзыв согласия / wipe): старые значения не должны
   *  воскреснуть при повторном согласии или записаться effects'ами. */
  const resetHealthInMemory = () => {
    setState(DEFAULT_STATE);
    setTiq([]);
    setMuState({ opp: 'unknown', hand: 'unknown', wd: '' });
    setSpecWeeks('6');
    setMobWristFlex(true);
    setMobWristExt(true);
    setMobPron(true);
    setMobSup(true);
    setMobElbow(true);
    setMobRetest('');
    setMobMsg('');
    setPainElbow('');
    setPainWrist('');
    setSleepHours('');
    setAttKg('');
    setAttOk(true);
    setAttTick((x) => x + 1);
    setRhInjury('none');
    setRhWeeks('');
    setRhPain('');
    setRhSurg(false);
    setPmBefore('');
    setPmDuring('');
    setPmMorning('');
    setPmDay('training');
    setPmNight(false);
    setPmSharp(false);
    setMvPhase('');
    setMvDetail('');
    setStReaction('');
    setStFalse('');
    setStCenter('');
    setVecSR('');
    setVecSP('');
    setVecSB('');
    setVecSS('');
    setVecMR('');
    setVecMP('');
    setVecMB('');
    setVecMS('');
    setVecPR('');
    setVecPP('');
    setVecPB('');
    setVecPS('');
    setTsWrist('');
    setTsPron('');
    setTsRising('');
    setTsPin('');
    setTsR1('');
    setTsR3('');
    setFlElbow('');
    setFlShoulder('');
    setFlPeg('');
    setFlClean('');
    setFlLosing('');
    setDgLosing(false);
    setDgSideMax(false);
    setDgFatigue(false);
    setDgPress(false);
    setDgElbow('');
    setArmPrefCorrState({});
    setTrackCycles([]);
    setPoseSummary(null);
    setHasInjectPrev(false);
    setForceHistoryTick((x) => x + 1);
    setBilatTick((x) => x + 1);
    setWearableImportText('');
    setWearableImportMsg(null);
  };
  /** Явное согласие: '1' включает запись, '0' фиксирует отказ (переживает reload). */
  const changeConsent = (next: boolean) => {
    // Внешний отзыв маркера без sync-события: локальный state ещё «дано»,
    // а маркер уже '0'. Повторное согласие не должно воскресить старые
    // in-memory health-значения — сбрасываем их, как при обычном отзыве.
    const externalRevoke = consent && !armConsentGranted();
    try {
      if (typeof localStorage !== 'undefined') {
        if (next) {
          // Согласие после отказа/без marker: старые скрытые health-ключи обоих
          // ARM-хабов удаляем явно, чтобы '0'→'1' их не воскрешал.
          if (!armConsentGranted()) clearArmHealthKeys();
          localStorage.setItem(ARM_CONSENT_KEY, '1');
        } else {
          localStorage.setItem(ARM_CONSENT_KEY, '0');
        }
      }
    } catch {
      /* noop */
    }
    setConsentState(next);
    if (!next || (next && externalRevoke)) {
      // Отзыв очищает in-memory health-значения: иначе повторное согласие без
      // wipe записало бы старые данные обратно.
      resetHealthInMemory();
    }
    // Consent сменился: панели health-данных (red-flags, сценарии) перемонтируются
    // и перечитывают хранилище — иначе в памяти оставались бы старые/пустые списки.
    setHealthEpoch((x) => x + 1);
  };
  const addTiqBout = () => {
    const today = (() => {
      try {
        return localIsoDate();
      } catch {
        return '';
      }
    })();
    const fp =
      mvPhase === 'setup' || mvPhase === 'readygo' || mvPhase === 'start' || mvPhase === 'mid' || mvPhase === 'pin'
        ? mvPhase
        : undefined;
    const b: TiqBout = {
      fouls: Math.max(0, Math.round(Number(tiqFouls) || 0)),
      win: tiqWin,
      slip: tiqSlip,
      strap: tiqStrap,
      centerHoldSec: tiqCenter ? Number(tiqCenter) : undefined,
      finishSec: tiqWin && tiqFinish ? Number(tiqFinish) : undefined,
      dateIso: today || undefined,
      ...(fp ? { failPhase: fp } : {}),
      ...(mvDetail.trim() ? { failDetail: mvDetail.trim().slice(0, 120) } : {}),
    };
    if (consent && !armConsentGranted()) showConsentLost();
    setTiq((prev) => {
      const next = [...prev, b].slice(-60);
      saveTiq(next, consent);
      return next;
    });
    setTiqFouls('');
    setTiqWin(true);
    setTiqSlip(false);
    setTiqStrap(false);
    setTiqCenter('');
    setTiqFinish('');
  };
  /** Явное удаление сохранённых health-замеров: все ARM health-ключи, in-memory
   *  значения → дефолт, marker '0'. */
  const wipeArmData = () => {
    clearArmHealthKeys();
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(ARM_CONSENT_KEY, '0');
    } catch {
      /* noop */
    }
    setConsentState(false);
    // Wipe → перемонтировать health-панели: red-flags/сценарии не должны остаться
    // в state и «воскреснуть» при следующем сохранении после повторного согласия.
    setHealthEpoch((x) => x + 1);
    resetHealthInMemory();
    setToast(armL('🗑 Сохранённые замеры удалены — согласие отозвано'));
    setTimeout(() => setToast(''), 3000);
  };
  // Маркер согласия — источник истины: внешний отзыв/выдача (другой хаб/вкладка)
  // синхронизирует state по focus/storage/visibilitychange, не дожидаясь reload.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncConsent = () => {
      const actual = armConsentGranted();
      if (actual === consent) return;
      if (actual && !consent) {
        // Внешний грант: гидратируем сохранённые данные другого хаба (v4/P1/TIQ/
        // матчап/предпочтение), чтобы следующая правка не затёрла их дефолтами.
        setState(loadDiagnosticsState());
        try {
          setTiq(loadTiq());
          setMuState(loadMu());
          const rawPref = localStorage.getItem('he_arm_preferred_corr_v1');
          const pref = rawPref ? JSON.parse(rawPref) : {};
          setArmPrefCorrState(pref && typeof pref === 'object' ? pref : {});
        } catch {
          /* noop */
        }
        const h = loadP1State() as any;
        const str = (v: unknown, d = '') => (v == null ? d : String(v));
        setSpecWeeks(str(h.specWeeks, '6'));
        setMobWristFlex(h.mobWristFlex !== false);
        setMobWristExt(h.mobWristExt !== false);
        setMobPron(h.mobPron !== false);
        setMobSup(h.mobSup !== false);
        setMobElbow(h.mobElbow !== false);
        setMobRetest(h.mobRetest === 'better' || h.mobRetest === 'same' ? h.mobRetest : '');
        setPainElbow(str(h.painElbow));
        setPainWrist(str(h.painWrist));
        setSleepHours(str(h.sleepHours));
        setAttKg(str(h.attKg));
        setMvPhase(str(h.mvPhase));
        setMvDetail(str(h.mvDetail));
        setStReaction(str(h.stReaction));
        setStFalse(str(h.stFalse));
        setStCenter(str(h.stCenter));
        setVecSR(str(h.vecSR));
        setVecSP(str(h.vecSP));
        setVecSB(str(h.vecSB));
        setVecSS(str(h.vecSS));
        setVecMR(str(h.vecMR));
        setVecMP(str(h.vecMP));
        setVecMB(str(h.vecMB));
        setVecMS(str(h.vecMS));
        setVecPR(str(h.vecPR));
        setVecPP(str(h.vecPP));
        setVecPB(str(h.vecPB));
        setVecPS(str(h.vecPS));
        setTsWrist(str(h.tsWrist));
        setTsPron(str(h.tsPron));
        setTsRising(str(h.tsRising));
        setTsPin(str(h.tsPin));
        setTsR1(str(h.tsR1));
        setTsR3(str(h.tsR3));
        setFlElbow(str(h.flElbow));
        setFlShoulder(str(h.flShoulder));
        setFlPeg(str(h.flPeg));
        setFlClean(str(h.flClean));
        setFlLosing(str(h.flLosing));
        setDgLosing(h.dgLosing === true);
        setDgSideMax(h.dgSideMax === true);
        setDgFatigue(h.dgFatigue === true);
        setDgPress(h.dgPress === true);
        setDgElbow(str(h.dgElbow));
        skipExternalGrantPersistRef.current = 2;
      }
      if (!actual) {
        // Внешний отзыв: сбрасываем и возможный незакрытый счётчик skip-эффектов.
        skipExternalGrantPersistRef.current = 0;
        resetHealthInMemory();
      }
      setConsentState(actual);
      setHealthEpoch((x) => x + 1);
    };
    const onStorage = (e: StorageEvent) => {
      if (!e || e.key == null || e.key === ARM_CONSENT_KEY) syncConsent();
    };
    const onVisibility = () => syncConsent();
    try {
      window.addEventListener('storage', onStorage as EventListener);
      window.addEventListener('focus', syncConsent as EventListener);
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
    } catch {
      /* noop */
    }
    return () => {
      try {
        window.removeEventListener('storage', onStorage as EventListener);
        window.removeEventListener('focus', syncConsent as EventListener);
        if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
      } catch {
        /* noop */
      }
    };
  }, [consent]);
  useEffect(() => {
    // Без согласия тестовые замеры в хранилище не пишутся — состояние живёт в памяти.
    // Маркер читаем в момент записи: другой хаб мог отозвать согласие при смонтированном.
    if (!consent || !armConsentGranted()) return;
    if (skipExternalGrantPersistRef.current > 0) {
      skipExternalGrantPersistRef.current--;
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      // ARM-R15: единый профиль замеров получает непустые значения хаба (axle по исполнению),
      // а явно очищенные поля удаляются из профиля.
      const prev = prevMeasureStateRef.current;
      syncHubFieldsToArmMeasurements(armDiagMeasurementsView(state), {
        previous: prev ? armDiagMeasurementsView(prev) : null,
      });
      prevMeasureStateRef.current = state;
    } catch {
      /* запись состояния и синк замеров — best-effort: сбой хранилища не ломает хаб */
    }
  }, [state, consent]);

  // D4: персистентность P1/P2-полей (отдельный ключ)
  useEffect(() => {
    // Без согласия персональные данные (боль/сон/замеры) не пишутся.
    if (!consent || !armConsentGranted()) return;
    if (skipExternalGrantPersistRef.current > 0) {
      skipExternalGrantPersistRef.current--;
      return;
    }
    try {
      localStorage.setItem(
        P1_KEY,
        JSON.stringify({
          specWeeks,
          mobWristFlex,
          mobWristExt,
          mobPron,
          mobSup,
          mobElbow,
          mobRetest,
          painElbow,
          painWrist,
          sleepHours,
          attKg,
          mvPhase,
          mvDetail,
          stReaction,
          stFalse,
          stCenter,
          vecSR,
          vecSP,
          vecSB,
          vecSS,
          vecMR,
          vecMP,
          vecMB,
          vecMS,
          vecPR,
          vecPP,
          vecPB,
          vecPS,
          tsWrist,
          tsPron,
          tsRising,
          tsPin,
          tsR1,
          tsR3,
          flElbow,
          flShoulder,
          flPeg,
          flClean,
          flLosing,
          dgLosing,
          dgSideMax,
          dgFatigue,
          dgPress,
          dgElbow,
        }),
      );
    } catch {
      /* запись P1-полей — best-effort: сбой хранилища не ломает хаб */
    }
  }, [
    specWeeks,
    mobWristFlex,
    mobWristExt,
    mobPron,
    mobSup,
    mobElbow,
    mobRetest,
    painElbow,
    painWrist,
    sleepHours,
    attKg,
    mvPhase,
    mvDetail,
    stReaction,
    stFalse,
    stCenter,
    vecSR,
    vecSP,
    vecSB,
    vecSS,
    vecMR,
    vecMP,
    vecMB,
    vecMS,
    vecPR,
    vecPP,
    vecPB,
    vecPS,
    tsWrist,
    tsPron,
    tsRising,
    tsPin,
    tsR1,
    tsR3,
    flElbow,
    flShoulder,
    flPeg,
    flClean,
    flLosing,
    dgLosing,
    dgSideMax,
    dgFatigue,
    dgPress,
    dgElbow,
    consent,
  ]);

  // P2-9: маркер согласия отозван внешним хабом — health-ключи не пишем,
  // честно сообщаем, что введённое остаётся только в памяти.
  useEffect(() => {
    if (!(consent && !armConsentGranted())) return;
    setToast(consentLostMsg);
    const t = setTimeout(() => setToast(''), 3000);
    return () => clearTimeout(t);
  }, [consent, state]);

  // ACWR from diary — факт без зон.
  // Реактивность: дневник sRPE и план перечитываются при storage/план-событиях
  // (planNonce) и сбросе health-in-memory (forceHistoryTick/consent/healthEpoch).
  const acwr = useMemo(() => {
    try {
      const srpe = loadSRPESessions();
      if (srpe.length < 2) return null;
      const r = acuteChronicRatio(toDailyLoads(srpe as any));
      return { ratio: Math.round(r.ratio * 100) / 100 };
    } catch {
      return null;
    }
  }, [forceHistoryTick, planNonce, consent, healthEpoch]);

  const tendonAcwr = useMemo(() => {
    try {
      const srpe: any[] = loadSRPESessions() as any;
      if (srpe.length < 3) return null;
      const tendonOnly = srpe.filter((s: any) => {
        if (!s.exercises) return true;
        const TENDON = new Set([
          'wrist_flexors',
          'wrist_extensors',
          'pronators',
          'supinators',
          'risers',
          'thumb',
          'ulnar_deviators',
          'radial_deviators',
        ]);
        return (s.exercises as any[]).some((e: any) => TENDON.has(e.muscle));
      });
      if (tendonOnly.length < 3) return null;
      const dl = toDailyLoads(tendonOnly as any);
      if (dl.length < 5) return null;
      const r = acuteChronicRatio(dl as any);
      return { ratio: Math.round(r.ratio * 100) / 100 };
    } catch {
      return null;
    }
  }, [forceHistoryTick, planNonce, consent, healthEpoch]);

  const diag = useMemo(
    () =>
      diagnoseArmWeakDetailed({
        weakTest: {
          cupFails: state.cup,
          risingFails: state.rising,
          thumbFails: state.thumb,
          ulnarFails: state.ulnar,
          pronationFails: state.pron,
          supinationFails: state.sup,
          sidePressureFails: state.side,
          backPressureFails: state.back,
          gripSupportMaxKg: state.rtKg ? parseFloat(state.rtKg) : undefined,
          gripAxleMaxKg: state.axleKg ? parseFloat(state.axleKg) : undefined,
          pinchHoldSec: state.pinchSec ? parseFloat(state.pinchSec) : undefined,
        },
        weakPoints: state.weakPoints,
        technique: state.technique,
      }),
    [
      state.cup,
      state.rising,
      state.thumb,
      state.ulnar,
      state.pron,
      state.sup,
      state.side,
      state.back,
      state.rtKg,
      state.axleKg,
      state.pinchSec,
      state.technique,
      state.weakPoints,
    ],
  );

  const bwNum = parseFloat(state.bwKg) || 80;
  // PRO-3 P3: класс по полу (раньше wafWeightClassFor — только мужская сетка)
  const weightClassAuto = state.weightClass || wafSeniorClassFor(bwNum, state.sex).cls;

  // локально с bw/sex/weightClass для корректного sideRef
  const forceVecPro = useMemo(
    () =>
      estimateForceVector({
        rtKg: state.rtKg ? parseFloat(state.rtKg) : undefined,
        axleKg: state.axleKg ? parseFloat(state.axleKg) : undefined,
        // 26.10.2026: знаменатель акселя — реальный снаряд замера (Saxon 133 = внутренний
        // ориентир; Apollon = WR 237.5/137.9). Одно поле «axleKg» на два разных снаряда
        // давало расхождение %WR между хабом и помостом.
        axleImplement: (state.axleImpl === 'apollon' ? 'apollon_axle' : 'saxon_bar') as any,
        pinchSec: state.pinchSec ? parseFloat(state.pinchSec) : undefined,
        sideKg: state.sideKg ? parseFloat(state.sideKg) : undefined,
        backKg: state.backKg ? parseFloat(state.backKg) : undefined,
        leftKg: state.leftKg ? parseFloat(state.leftKg) : undefined,
        rightKg: state.rightKg ? parseFloat(state.rightKg) : undefined,
        bodyWeightKg: bwNum,
        sex: state.sex,
        weightClass: weightClassAuto,
      } as any),
    [
      state.rtKg,
      state.axleKg,
      state.axleImpl,
      state.pinchSec,
      state.sideKg,
      state.backKg,
      state.leftKg,
      state.rightKg,
      bwNum,
      state.sex,
      weightClassAuto,
    ],
  );

  const angles = useMemo(() => {
    const e = parseFloat(state.elbowDeg);
    const fr = parseFloat(state.forearmDeg);
    const wr = parseFloat(state.wristDeg);
    return estimateArmAngles({
      elbowDeg: Number.isFinite(e) ? e : 110,
      forearmDeg: Number.isFinite(fr) ? fr : 90,
      wristDeg: Number.isFinite(wr) ? wr : 10,
      direction: state.direction,
    });
  }, [state.elbowDeg, state.forearmDeg, state.wristDeg, state.direction]);

  const angleValid = useMemo(() => validateArmAngles(angles), [angles]);
  const recAngles = useMemo(() => recommendAnglesForTechnique(state.technique), [state.technique]);
  const autoPoint = useMemo(() => {
    try {
      return phaseForArmAngle({
        elbowDeg: angles.elbowDeg,
        wristDeg: angles.wristDeg,
        forearmDeg: angles.forearmDeg,
        technique: state.technique,
      });
    } catch {
      return null;
    }
  }, [angles.elbowDeg, angles.wristDeg, angles.forearmDeg, state.technique]);

  const vbt = useMemo(() => {
    const w = parseFloat(state.vbtWeight);
    const r = parseInt(state.vbtReps, 10);
    const v = parseFloat(state.vbtVel);
    const wp0 = state.weakPoints[0];
    const ex0 = (() => {
      try {
        return wp0 ? ARM_CORRECTIONS[wp0]?.exercises[0] : undefined;
      } catch {
        return undefined;
      }
    })();
    if (!Number.isFinite(w) || !Number.isFinite(r) || !Number.isFinite(v)) {
      // Аудит 2026-10 раунд-3: без ручного ввода скоростей берём их из видео-трека —
      // лучший и последний цикл дают честный loss (раньше трекер был тупиком: его vMax
      // никто не потреблял, и VBT-потеря требовала ручного ввода).
      const cyc = (trackCycles || []).filter((c: any) => Number.isFinite(Number(c?.vMax)) && Number(c.vMax) > 0);
      if (cyc.length >= 2) {
        const best = Math.max(...cyc.map((c: any) => Number(c.vMax)));
        const last = Number(cyc[cyc.length - 1].vMax);
        return diagnoseVbt([
          { weight: 0, reps: 0, velocityMs: best, exerciseId: ex0, weakPoint: wp0 } as any,
          { weight: 0, reps: 0, velocityMs: last, exerciseId: ex0, weakPoint: wp0 } as any,
        ]);
      }
      return diagnoseVbt([]);
    }
    // PRO-3 P1 + аудит 2026-10: два РЕАЛЬНЫХ замера — честный loss.
    // Было: при одном замере подставлялся синтетический `v+0.2`, и loss = 0.2/(v+0.2)
    // давал 25% при v=0.6 (зона stop — «риск tendon») из воздуха. Честнее: loss = null.
    const v2 = parseFloat((state as any).vbtVel2);
    if (Number.isFinite(v2) && v2 > 0) {
      return diagnoseVbt([
        { weight: w, reps: r, velocityMs: v, exerciseId: ex0, weakPoint: wp0 } as any,
        { weight: w, reps: r, velocityMs: v2, exerciseId: ex0, weakPoint: wp0 } as any,
      ]);
    }
    return diagnoseVbt([{ weight: w, reps: r, velocityMs: v, exerciseId: ex0, weakPoint: wp0 } as any]);
  }, [state.vbtWeight, state.vbtReps, state.vbtVel, (state as any).vbtVel2, state.weakPoints, trackCycles]);

  // E9 P1: какие пороги сейчас действуют на VBT-карточке
  const vbtThP0 = useMemo(() => {
    const wp0 = state.weakPoints[0];
    if (!wp0) return null;
    try {
      return vbtThresholdForWeakPoint(wp0);
    } catch {
      return null;
    }
  }, [state.weakPoints]);

  const anglesVerified = isAnglesVerified(angles);

  // Dynamic trials (Bezkorovainyi 4 теста)
  const dynamicTrials = useMemo(() => {
    const arr: any[] = [];
    // Аудит 2026-10 раунд-2: 4-й аргумент — измеримый t0.5F (время до половины силы);
    // он переводит градиент из оценки в измерение (PoinT GO RFD-2026).
    const mk = (ex: string, kgS: string, msS: string, tS?: string) => {
      const kg = parseFloat(kgS);
      const ms = parseFloat(msS);
      const t = parseFloat(String(tS ?? ''));
      if (Number.isFinite(kg) && kg > 0 && Number.isFinite(ms) && ms > 0) {
        arr.push({
          exercise: ex,
          forceKg: kg,
          timeMs: ms,
          bwKg: bwNum,
          ...(Number.isFinite(t) && t > 0 ? { t05FMs: t } : {}),
        });
      }
    };
    mk('finger_flex', state.fingerKg, state.fingerMs, state.fingerT05Ms);
    mk('hammer', state.hammerKg, state.hammerMs, state.hammerT05Ms);
    mk('hook', state.hookKg, state.hookMs, state.hookT05Ms);
    mk('cup', state.cupKg, state.cupMs, state.cupT05Ms);
    // если есть left/right отдельно — добавим как отдельные точки для асимметрии (если оба введены)
    if (state.leftKg && state.rightKg) {
      const lk = parseFloat(state.leftKg);
      const rk = parseFloat(state.rightKg);
      if (Number.isFinite(lk) && Number.isFinite(rk) && lk > 0 && rk > 0) {
        // добавим hook left/right для asymmetry calc.
        // Аудит 2026-10: помечаем synthetic — иначе единственная найденная проба `hook`
        // считала бы ftIndex/tMax/explosivePct от RT-килограммов с выдуманным временем.
        arr.push({ exercise: 'hook', forceKg: lk, timeMs: 1200, bwKg: bwNum, hand: 'left', synthetic: true } as any);
        arr.push({ exercise: 'hook', forceKg: rk, timeMs: 1200, bwKg: bwNum, hand: 'right', synthetic: true } as any);
      }
    }
    return arr;
  }, [
    state.fingerKg,
    state.fingerMs,
    state.fingerT05Ms,
    state.hammerKg,
    state.hammerMs,
    state.hammerT05Ms,
    state.hookKg,
    state.hookMs,
    state.hookT05Ms,
    state.cupKg,
    state.cupMs,
    state.cupT05Ms,
    state.leftKg,
    state.rightKg,
    bwNum,
  ]);

  const dynamicReport = useMemo(() => buildDynamicReport(dynamicTrials as any), [dynamicTrials]);

  // Benchmarks auto-level
  const benchRes = useMemo(
    () =>
      resolveArmLevelByTests({
        wristCurlLb: state.wristCurlLb ? parseFloat(state.wristCurlLb) : undefined,
        pronHoldSec: state.pronHoldSec ? parseFloat(state.pronHoldSec) : undefined,
        cupHoldSec: state.cupHoldSec ? parseFloat(state.cupHoldSec) : undefined,
        cocLevel: state.cocLevel ? parseFloat(state.cocLevel) : undefined,
        rtKg: state.rtKg ? parseFloat(state.rtKg) : undefined,
        sideKg: state.sideKg ? parseFloat(state.sideKg) : undefined,
        bwKg: bwNum,
      }),
    [state.wristCurlLb, state.pronHoldSec, state.cupHoldSec, state.cocLevel, state.rtKg, state.sideKg, bwNum],
  );

  const forceHistory = useMemo(() => {
    try {
      const trials = consent ? loadForceTrials() : [];
      const stats = buildWeeklyStats(trials, 12);
      return { trials, stats, fatigue: fatigueTrend(stats), trend: forceTrend(stats) };
    } catch {
      return { trials: [], stats: [], fatigue: null, trend: null };
    }
  }, [forceHistoryTick, consent]);

  // Tendon sets + table ratio now from derived estimates (not hardcoded 2/4)
  // tendon/table из реального builtPlan (he_arm_plan_saved || he_arm_last_plan) — факт, иначе честный null
  const derivedTendon = useMemo(() => {
    try {
      const raw =
        typeof localStorage !== 'undefined'
          ? localStorage.getItem('he_arm_plan_saved') || localStorage.getItem('he_arm_last_plan')
          : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        const weeks: any[] = parsed?.plan?.weeks || parsed?.weeks || [];
        if (weeks.length) {
          // Аудит 2026-11: кап применяется к КОНДИЦИОНИРОВАНИЮ (изометрия/холды), а не к
          // сумме всех tendon-сетов. Спортивная работа (стол/пронация/кисть) — без капа.
          let worstCond = 0;
          let worstSport = 0;
          for (const wk of weeks) {
            const exercises = (wk?.sessions || []).flatMap((s: any) => s?.exercises || []);
            const budget = armTendonBudgetFor(exercises, String(state.level || 'intermediate'));
            if (budget.conditioningSets > worstCond) worstCond = budget.conditioningSets;
            if (budget.sportSets > worstSport) worstSport = budget.sportSets;
          }
          if (worstCond > 0 || worstSport > 0) return { conditioning: worstCond, sport: worstSport };
        }
      }
    } catch {
      /* ошибка расчёта или битый JSON — бюджет не считаем */
    }
    return null;
  }, [state.cup, state.pron, state.sup, benchRes.level, forceHistoryTick, planNonce, state.level]);

  const derivedTendonSport = derivedTendon?.sport ?? null;
  const derivedTendonCond = derivedTendon?.conditioning ?? null;

  const derivedTable = useMemo(() => {
    try {
      const raw =
        typeof localStorage !== 'undefined'
          ? localStorage.getItem('he_arm_plan_saved') || localStorage.getItem('he_arm_last_plan')
          : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        const weeks: any[] = parsed?.plan?.weeks || parsed?.weeks || [];
        if (weeks.length) {
          let totalTable = 0,
            totalSess = 0;
          for (const wk of weeks) {
            const sess = wk?.sessions || [];
            totalTable += sess.filter((s: any) => s.tableTime).length;
            totalSess += sess.length;
          }
          if (totalSess > 0) {
            // Аудит 2026-12: стол-сессии реального плана как есть (было округление
            // доли до четвертей при захардкоженном total = 4 — 1 из 3 превращалось в 25%).
            return { table: totalTable, total: totalSess };
          }
        }
      }
    } catch {
      /* ошибка расчёта или битый JSON — долю стола не выдумываем */
    }
    // Аудит 2026-10: без плана доля стола не выдумывается (было 2/4 по технике/уровню)
    return null;
  }, [state.technique, state.level, forceHistoryTick, planNonce]);

  // ── P0 PRO: план → аудит → причины → топ-3 → Δ → спец-блок → дневник ──
  const armPlan = useMemo(() => {
    try {
      const raw =
        typeof localStorage !== 'undefined'
          ? localStorage.getItem('he_arm_plan_saved') || localStorage.getItem('he_arm_last_plan')
          : null;
      if (!raw) return null;
      const j = JSON.parse(raw);
      if (j?.plan?.weeks) return j.plan;
      if (j?.weeks) return j;
      return null;
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planNonce, forceHistoryTick]);

  const report = useMemo(
    () =>
      buildArmDiagnosticsReport({
        weakTest: {
          cupFails: state.cup,
          risingFails: state.rising,
          thumbFails: state.thumb,
          ulnarFails: state.ulnar,
          pronationFails: state.pron,
          supinationFails: state.sup,
          sidePressureFails: state.side,
          backPressureFails: state.back,
          gripSupportMaxKg: state.rtKg ? parseFloat(state.rtKg) : undefined,
          gripAxleMaxKg: state.axleKg ? parseFloat(state.axleKg) : undefined,
          pinchHoldSec: state.pinchSec ? parseFloat(state.pinchSec) : undefined,
        },
        weakPoints: state.weakPoints as any,
        // Аудит 2026-11: без реального плана отчёт всегда шёл в ветку «план не
        // подключён» — humerus/balance-предупреждения были пустыми.
        actualPlan: armPlan,
        angles: {
          elbowDeg: Number.isFinite(parseFloat(state.elbowDeg)) ? parseFloat(state.elbowDeg) : 110,
          wristDeg: Number.isFinite(parseFloat(state.wristDeg)) ? parseFloat(state.wristDeg) : 10,
          forearmDeg: Number.isFinite(parseFloat(state.forearmDeg)) ? parseFloat(state.forearmDeg) : 90,
        },
        hasVideo: hasArmPoseSummaryCore(poseSummary),
        hasVbt: !!(state.vbtWeight && state.vbtVel),
        hasGripHistory: (() => {
          try {
            // Только пробы с валидной датой (статистика недель): legacy-записи
            // без даты не дают «история есть», но пустой график.
            return consent && buildWeeklyStats(loadForceTrials(), 12).length > 0;
          } catch {
            return false;
          }
        })(),
        grip: {
          rtKg: state.rtKg ? parseFloat(state.rtKg) : undefined,
          axleKg: state.axleKg ? parseFloat(state.axleKg) : undefined,
          pinchSec: state.pinchSec ? parseFloat(state.pinchSec) : undefined,
          sideKg: state.sideKg ? parseFloat(state.sideKg) : undefined,
          backKg: state.backKg ? parseFloat(state.backKg) : undefined,
          leftKg: state.leftKg ? parseFloat(state.leftKg) : undefined,
          rightKg: state.rightKg ? parseFloat(state.rightKg) : undefined,
        } as any,
        vbtRecords:
          state.vbtWeight && state.vbtVel
            ? (() => {
                const wp0 = (state.weakPoints as any)[0];
                const ex0 = (() => {
                  try {
                    return wp0 ? (ARM_CORRECTIONS as any)[wp0]?.exercises[0] : undefined;
                  } catch {
                    return undefined;
                  }
                })();
                const mk = (vel: number) => ({
                  weight: parseFloat(state.vbtWeight),
                  reps: parseInt(state.vbtReps || '5', 10),
                  velocityMs: vel,
                  exerciseId: ex0,
                  weakPoint: wp0,
                });
                // Аудит 2026-10: без второго замера loss не выдумывается (было mk(v+0.2) → фантомный stop)
                const v2raw = parseFloat((state as any).vbtVel2);
                if (Number.isFinite(v2raw) && v2raw > 0) return [mk(parseFloat(state.vbtVel)), mk(v2raw)];
                return [mk(parseFloat(state.vbtVel))];
              })()
            : [],
        level: state.level,
        technique: state.technique,
        tableSessions: derivedTable?.table ?? null,
        totalSessions: derivedTable?.total ?? null,
        tendonSets: derivedTendonCond,
        tendonSportSets: derivedTendonSport,
        anglesVerified,
        sex: state.sex,
        weightClass: weightClassAuto,
        bodyWeightKg: bwNum,
        benchLevel: benchRes.level,
        // 26.10.2026: баланс ротаторов плеча (Pascoa 2026) — только по факту замера
        erIr:
          parseFloat(state.erKg || '') > 0 && parseFloat(state.irKg || '') > 0
            ? { erKg: parseFloat(state.erKg || '0'), irKg: parseFloat(state.irKg || '0') }
            : undefined,
      } as any),
    [
      state.cup,
      state.rising,
      state.thumb,
      state.ulnar,
      state.pron,
      state.sup,
      state.side,
      state.back,
      state.weakPoints,
      armPlan,
      state.level,
      state.technique,
      state.sex,
      consent,
      state.elbowDeg,
      state.wristDeg,
      state.forearmDeg,
      state.vbtWeight,
      state.vbtReps,
      state.vbtVel,
      (state as any).vbtVel2,
      state.rtKg,
      state.axleKg,
      state.pinchSec,
      state.sideKg,
      state.backKg,
      state.leftKg,
      state.rightKg,
      state.erKg,
      state.irKg,
      derivedTable,
      derivedTendonCond,
      derivedTendonSport,
      anglesVerified,
      weightClassAuto,
      bwNum,
      benchRes.level,
      forceHistoryTick,
      poseSummary,
    ],
  );

  const armAudit = useMemo(() => {
    try {
      return auditArmPlan(armPlan as any);
    } catch {
      return null;
    }
  }, [armPlan]);

  const armWorst = useMemo(() => {
    try {
      return worstArmPoint(armPlan as any, state.weakPoints as any);
    } catch {
      return null;
    }
  }, [armPlan, state.weakPoints]);

  // ── «Что делать дальше»: приоритетная цепочка из данных хаба ──────────────
  // Отчёт плана: сохранённый snapshot.report или честный пересчёт buildArmReport
  // (минимальный план без pattern может не пересчитаться — тогда null, не падаем).
  const armNextReport = useMemo(() => {
    if (!armPlan) return null;
    try {
      const existing = (armPlan as any).report;
      if (existing && typeof existing === 'object' && Array.isArray(existing.warnings)) return existing;
      return buildArmReport(armPlan as any);
    } catch {
      return null;
    }
  }, [armPlan]);

  // Аудит для next-actions: покрытие/дубли из auditArmPlan + предупреждения
  // validation (включая blocked/errors) + humerus/balance из отчёта диагностики.
  // Движок при наличии audit не читает plan.validation сам — поэтому сливаем сюда.
  const armNextAudit = useMemo(() => {
    const out: any = {};
    if (armAudit) {
      for (const k of [
        'missing',
        'duplicates',
        'coveragePct',
        'warnings',
        'tendonWarnings',
        'humerusWarnings',
        'balanceWarnings',
      ]) {
        if ((armAudit as any)[k] !== undefined) out[k] = (armAudit as any)[k];
      }
    }
    const addList = (key: string, values: unknown) => {
      if (!Array.isArray(values) || values.length === 0) return;
      const prev: any[] = Array.isArray(out[key]) ? out[key] : [];
      const seen = new Set(prev.map((v) => String(JSON.stringify(v))));
      const next = [...prev];
      for (const v of values) {
        const sig = String(JSON.stringify(v));
        if (v == null || seen.has(sig)) continue;
        seen.add(sig);
        next.push(v);
      }
      if (next.length) out[key] = next;
    };
    const v = (armPlan as any)?.validation;
    if (v && typeof v === 'object') {
      addList('warnings', v.warnings);
      addList('warnings', v.blocked);
      addList('warnings', v.errors);
      addList('tendonWarnings', v.tendonWarnings);
      addList('humerusWarnings', v.humerusWarnings);
      addList('balanceWarnings', v.balanceWarnings);
      addList('mrvOverflow', v.mrvOverflow);
    }
    const diagReport: any = report;
    if (diagReport && typeof diagReport === 'object') {
      addList('humerusWarnings', diagReport.humerusWarnings);
      addList('balanceWarnings', diagReport.balanceWarnings);
    }
    return Object.keys(out).length ? out : null;
  }, [armAudit, armPlan, report]);

  // Журнал снимков плана (N-шаговая история перезаписей; не health-данные — без consent-гейта).
  const planHistory = useMemo(() => {
    try {
      return loadArmPlanHistory();
    } catch {
      return [];
    }
  }, [planNonce, planHistoryNonce, forceHistoryTick, healthEpoch]);

  // wave 10: носимые (HRV/сон) — health-данные: читаем только при явном согласии ARM
  // и пересчитываем на тиках/событии синхронизации/возврате вкладки/полуночи.
  const armWearable = useMemo<ArmWearableDaily | null>(() => {
    if (!(consent && armConsentGranted())) return null;
    try {
      return readArmWearableDaily();
    } catch {
      return null;
    }
  }, [consent, forceHistoryTick, planNonce, healthEpoch, wearableTick]);

  // Локальная дата пересчитывается на каждом рендере и входит в deps: хаб,
  // оставленный открытым за полночь, перечитывается по таймеру полуночи и
  // возврату вкладки (visibilitychange/focus), не держит вчерашнюю «свежесть».
  const todayIsoP0 = localIsoDate();
  const armWearableInfo = useMemo(() => armWearableSummary(armWearable, todayIsoP0), [armWearable, todayIsoP0]);

  // В готовность ARM носимые попадают только при согласии и свежей дате (сегодня):
  // устаревшие данные показываем с предупреждением, но в оценке не используем.
  const readinessWearable = useMemo(() => {
    if (!(consent && armConsentGranted())) return null;
    if (!armWearable) return null;
    if (armWearableFreshness(armWearable, todayIsoP0) !== 'fresh') return null;
    if (armWearable.morningHRV == null && armWearable.sleepHours == null) return null;
    return armWearable;
  }, [armWearable, consent, todayIsoP0]);

  // Эффективный сон для готовности и причин слабых точек: свежие носимые
  // перекрывают ручной P1-сон (та же семантика, что в armReadinessP0).
  const effSleepP0 = useMemo(() => {
    try {
      const sl = parseSleepHours(sleepHours);
      const base: { sleepHours?: number } = sl != null ? { sleepHours: sl } : {};
      const merged = readinessWearable ? mergeWearableIntoArmReadiness(base, readinessWearable) : base;
      return merged.sleepHours ?? null;
    } catch {
      return null;
    }
  }, [sleepHours, readinessWearable]);

  // Готовность ARM из реальных полей хаба (сон/боль из P1, sRPE-дневник, ACWR, свежие носимые).
  // Пусто → unknown (честно, без выдуманных метрик).
  const armReadinessP0 = useMemo(() => {
    try {
      const days: Array<ArmDiaryDay & { shoulderPain?: number; handPain?: number }> = [];
      try {
        const srpe: any[] = loadSRPESessions() as any;
        for (const s of (srpe || []).slice(-7)) {
          const day: ArmDiaryDay = { dateIso: String(s?.date || '').slice(0, 10) };
          const r = Number(s?.sRPE ?? s?.srpe);
          if (Number.isFinite(r) && r >= 1 && r <= 10) day.srpe = r;
          const vl = Number(s?.velocityLossPct);
          if (Number.isFinite(vl) && vl > 0) day.velocityLossPct = vl;
          if (day.srpe != null || day.velocityLossPct != null) days.push(day);
        }
      } catch {
        /* noop */
      }
      const pe = parsePainScore(painElbow);
      const pw = parsePainScore(painWrist);
      if (pe != null || pw != null) {
        const last = days.length ? days[days.length - 1] : { dateIso: '' };
        if (pe != null) last.elbowPain = pe;
        if (pw != null) last.wristPain = pw;
        if (!days.length) days.push(last);
      }
      const sl = parseSleepHours(sleepHours);
      const manualBase: { sleepHours?: number; hrvMs?: number } = sl != null ? { sleepHours: sl } : {};
      const base =
        readinessWearable != null ? mergeWearableIntoArmReadiness(manualBase, readinessWearable) : manualBase;
      const acwrRatio = acwr && Number.isFinite(Number((acwr as any).ratio)) ? Number((acwr as any).ratio) : undefined;
      return assessArmReadiness({
        diary: days.length ? days : null,
        ...(base.sleepHours != null ? { sleepHours: base.sleepHours } : {}),
        ...(base.hrvMs != null ? { hrvMs: base.hrvMs } : {}),
        ...(acwrRatio != null ? { acwrRatio } : {}),
      });
    } catch {
      try {
        return assessArmReadiness();
      } catch {
        return null;
      }
    }
  }, [sleepHours, painElbow, painWrist, acwr, forceHistoryTick, planNonce, readinessWearable]);

  // Болевой монитор 24/48ч (локальный ввод, без storage).
  const painMonitor = useMemo(() => {
    try {
      return armPainMonitor({
        painBefore: parsePainScore(pmBefore),
        painDuring: parsePainScore(pmDuring),
        painNextMorning: parsePainScore(pmMorning),
        day: pmDay,
        nightPain: pmNight,
        sharp: pmSharp,
      });
    } catch {
      return null;
    }
  }, [pmBefore, pmDuring, pmMorning, pmDay, pmNight, pmSharp]);

  const diarySessionsP0 = useMemo(() => {
    // ROUND-10: живой дневник — he_workout_log_v2; легаси-ключи больше не пишутся,
    // а пустой `'[]'` в них раньше глушил чтение (единый адаптер — hub-diary.engine).
    try {
      return loadHubDiarySessions();
    } catch {
      return [];
    }
  }, [forceHistoryTick]);

  const nextActions = (() => {
    try {
      const flags = consent && armConsentGranted() ? redFlagLabels(loadRedFlags()) : [];
      const savedRtl = (armPlan as any)?.inputSnapshot?.returnToLoad;
      const returnToLoad = savedRtl && typeof savedRtl === 'object' && !Array.isArray(savedRtl) ? savedRtl : null;
      return armDiagNextActions({
        redFlags: flags,
        report: armNextReport as any,
        readiness: armReadinessP0,
        acwr: acwr ? { ratio: (acwr as any).ratio } : null,
        returnToLoad,
        audit: armNextAudit,
        plan: armPlan as any,
        hasConsent: consent,
        hasData:
          !!armPlan ||
          diarySessionsP0.length > 0 ||
          !!acwr ||
          (!!armReadinessP0 && armReadinessP0.status !== 'unknown'),
      });
    } catch {
      return [];
    }
  })();
  const nextSummary = armDiagNextActionsSummaryI18n(nextActions, armL);

  // ── wave 9: сводка «план ↔ факт» для агрегатора рекомендаций ────────────
  const setFeedbackP0 = useMemo(() => {
    if (!armPlan) return [];
    try {
      // Якорь недели 1 — как в конструкторе (ArmAutoConstructor): явная дата
      // старта плана → дата сборки he_arm_plan_built_at → сегодня. Без якоря
      // многонедельный план без planStartWeek отдавал бы только no_data.
      const explicitRaw = String(
        (armPlan as any)?.inputSnapshot?.planStartWeek || (armPlan as any)?.planStartDate || '',
      ).slice(0, 10);
      let builtRaw = '';
      try {
        builtRaw = String(localStorage.getItem('he_arm_plan_built_at') || '').slice(0, 10);
      } catch {
        /* storage недоступен — падаем на сегодня */
      }
      const todayIso = localIsoDate();
      const week1Iso = /^\d{4}-\d{2}-\d{2}$/.test(explicitRaw)
        ? explicitRaw
        : /^\d{4}-\d{2}-\d{2}$/.test(builtRaw)
          ? builtRaw
          : todayIso;
      return armSetFeedbackFromFacts({
        plan: armPlan as any,
        facts: diarySessionsP0 as any,
        week1Iso,
        todayIso,
      });
    } catch {
      return [];
    }
  }, [armPlan, diarySessionsP0]);

  // WAF-профиль из общего he_profile_v2 (возраст/вес/пол): без явных возраста,
  // веса и пола заметки WAF не строим — движок подставил бы дефолты (не выдумываем).
  const wafProfileP0 = useMemo(() => {
    try {
      const p = JSON.parse(localStorage.getItem('he_profile_v2') || '{}');
      const personal = p?.settings?.personal ?? p?.personal ?? {};
      const age = Number(personal.age ?? p?.age);
      const weight = Number(personal.weight ?? p?.weight);
      const sexRaw = String(personal.sex ?? p?.sex ?? '').toLowerCase();
      const sex = sexRaw === 'female' ? 'female' : sexRaw === 'male' ? 'male' : '';
      if (!Number.isFinite(age) || age <= 0 || !Number.isFinite(weight) || weight <= 0 || !sex) return null;
      return { ageYears: age, bodyWeightKg: weight, sex };
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forceHistoryTick, healthEpoch]);

  const recommendations = useMemo<ArmRecommendationsResult>(() => {
    try {
      const acwrRatio =
        acwr && Number.isFinite(Number((acwr as any).ratio)) && Number((acwr as any).ratio) > 0
          ? Number((acwr as any).ratio)
          : null;
      return buildArmRecommendations({
        plan: armPlan,
        setFeedback: setFeedbackP0,
        readiness: armReadinessP0,
        acwr: acwrRatio,
        pain: painMonitor,
        waf: wafProfileP0,
        discipline: (armPlan as any)?.discipline ?? null,
      });
    } catch {
      return { items: [], summary: [], sections: [] };
    }
  }, [armPlan, setFeedbackP0, armReadinessP0, acwr, painMonitor, wafProfileP0]);

  const diaryTrendsP0 = useMemo(() => {
    try {
      return detectArmWeakByE1rm(diarySessionsP0 as any);
    } catch {
      return [];
    }
  }, [diarySessionsP0]);

  const diarySuggestP0 = useMemo(() => {
    try {
      return armPointsForMuscles(diaryTrendsP0.filter((t) => t.status !== 'ok').map((t) => t.muscle));
    } catch {
      return [];
    }
  }, [diaryTrendsP0]);

  // ── P1: мобильность (E10), авторегуляция/гварды (E11), bilateral (E12) ──
  const armMobility = useMemo(
    () =>
      assessArmMobility({
        wristFlexOk: mobWristFlex,
        wristExtOk: mobWristExt,
        pronOk: mobPron,
        supOk: mobSup,
        elbowExtOk: mobElbow,
        reverseRetest: mobRetest,
      }),
    [mobWristFlex, mobWristExt, mobPron, mobSup, mobElbow, mobRetest],
  );

  const autoregP0 = useMemo(() => {
    try {
      const srpe: any[] = loadSRPESessions() as any;
      const days: ArmDiaryDay[] = srpe.slice(-7).map((s: any) => ({
        dateIso: String(s.date || '').slice(0, 10),
        srpe: Number(s.sRPE ?? s.srpe ?? 0),
        velocityLossPct: vbt.velocityLossPct,
      }));
      if (!days.length) return null;
      // D1: ручные боли вешаем на последний день (max-правило движка)
      const pe = parseFloat(painElbow);
      const pw = parseFloat(painWrist);
      const lastD = days[days.length - 1];
      if (Number.isFinite(pe) && pe > 0) lastD.elbowPain = pe;
      if (Number.isFinite(pw) && pw > 0) lastD.wristPain = pw;
      return autoregArmFromDiary(days);
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vbt.velocityLossPct, forceHistoryTick, painElbow, painWrist]);

  // TOP wave-10: CNS-индикатор тяжёлых (RPE≥8 за 7 дней) из sRPE
  const cnsHeavyP0 = useMemo(() => {
    try {
      const srpe: any[] = loadSRPESessions() as any;
      const last7 = srpe.slice(-7);
      if (!last7.length) return null;
      const heavy = last7.filter((s: any) => Number(s.sRPE ?? s.srpe ?? 0) >= 8).length;
      return { total: last7.length, heavy };
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forceHistoryTick]);

  const guardsP0 = useMemo(() => {
    const empty = { ucl: [] as string[], shoulder: [] as string[], tendon: [] as string[], humerus: [] as string[] };
    if (!armPlan) return empty;
    try {
      return {
        ucl: checkUCLGuard({ weeks: (armPlan as any).weeks, level: state.level } as any),
        shoulder: checkShoulderGuard(armPlan as any),
        tendon: checkTendonGuard({ weeks: (armPlan as any).weeks, level: state.level } as any),
        humerus: checkHumerusGuard(armPlan as any),
      };
    } catch {
      return empty;
    }
  }, [armPlan, state.level]);

  const bilatP0 = useMemo(() => {
    try {
      const lk = state.leftKg ? parseFloat(state.leftKg) : undefined;
      const rk = state.rightKg ? parseFloat(state.rightKg) : undefined;
      // R1: база/кап из landmarks уровня (wrist_flexors), а не хардкод 10/18
      const lm = getArmLandmarks(state.level, 'wrist_flexors');
      return planBilateralVolume({ leftKg: lk, rightKg: rk, baseSets: lm.mav, mrvSets: lm.mrv });
    } catch {
      return null;
    }
  }, [state.leftKg, state.rightKg, state.level]);

  const bilatHistP0 = useMemo(() => {
    try {
      return loadBilateralHist();
    } catch {
      return [];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bilatTick, consent, healthEpoch]);

  const bilatTrendP0 = useMemo(() => {
    try {
      return bilateralTrend(bilatHistP0);
    } catch {
      return null;
    }
  }, [bilatHistP0]);

  // ── D2: per-muscle ACWR из дневника; D3: контекст профиля для ранжира ──
  const perMuscleAcwrP0 = useMemo(() => {
    try {
      return computeArmPerMuscleACWR(diarySessionsP0 as any);
    } catch {
      return computeArmPerMuscleACWR([]);
    }
  }, [diarySessionsP0]);

  const perMuscleAcwrSumP0 = useMemo(() => {
    try {
      return armAcwrSummary(perMuscleAcwrP0);
    } catch {
      return { danger: [] as string[], caution: [] as string[] };
    }
  }, [perMuscleAcwrP0]);

  const profileCtxP0 = useMemo(() => {
    try {
      const p = JSON.parse(localStorage.getItem('he_profile_v2') || '{}');
      const eq = p?.settings?.training?.equipment ?? p?.training?.equipment;
      const h = p?.settings?.health?.mobilityRestrictions ?? p?.health?.mobilityRestrictions;
      const t = p?.settings?.training?.mobilityRestrictions ?? p?.training?.mobilityRestrictions;
      return {
        equipment: (Array.isArray(eq) ? eq.map(String).filter(Boolean) : undefined) as string[] | undefined,
        mobility: Array.from(new Set([...(Array.isArray(h) ? h : []), ...(Array.isArray(t) ? t : [])].map(String))),
      };
    } catch {
      return { equipment: undefined as string[] | undefined, mobility: [] as string[] };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forceHistoryTick]);

  // D4: журнал попыток помоста
  const attHistP0 = useMemo(() => {
    try {
      return consent ? loadPlatformLog() : [];
    } catch {
      return [];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attTick, consent]);

  // ── P2 E13: помост %WR + попытки; E15: снапшоты замеров ──
  const platformP0 = useMemo(() => {
    const rt = parseFloat(state.rtKg);
    if (!Number.isFinite(rt) || rt <= 0) return null;
    try {
      // Аудит 2026-10 раунд-2 было→стало: скармливалась ОДНА искусственная удачная попытка
      // `[{ attempt:1, weightKg: rt, success:true }]` — attemptsUsed всегда 1, реальный журнал
      // (включая провалы) в расчёт не шёл, и «все сорваны» недостижимо.
      const log = (() => {
        try {
          return consent ? loadPlatformLog() : [];
        } catch {
          return [];
        }
      })().filter(
        (e: any) =>
          (e?.implement || 'rolling_thunder') === 'rolling_thunder' &&
          Number.isFinite(Number(e?.weightKg)) &&
          e.weightKg > 0,
      );
      const attempts = log.length
        ? log.map((e: any, i: number) => ({
            attempt: i + 1,
            weightKg: Number(e.weightKg),
            success: e.success !== false,
          }))
        : [{ attempt: 1, weightKg: rt, success: true }];
      const res = scorePlatform({ implement: 'rolling_thunder', sex: state.sex, attempts });
      return {
        ...res,
        fromLog: log.length > 0,
        plan: planAttempts(log.length ? Math.max(...log.map((e: any) => Number(e.weightKg))) : rt),
      };
    } catch {
      return null;
    }
  }, [state.rtKg, state.sex, attTick, consent]);

  const [measureTick, setMeasureTick] = useState(0);
  const measureHistP0 = useMemo(() => {
    try {
      return consent ? loadArmMeasureHistory() : [];
    } catch {
      return [];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measureTick, forceHistoryTick, consent]);

  // E16 P2 + D4: критический side-gate (scoring-floor) ИЛИ фактический humerus-гейт плана
  const criticalSideP0 = useMemo(() => {
    try {
      const hasSide = state.weakPoints.some((p) => p === 'side_mid' || p === 'side_pin');
      if (!hasSide) return false;
      const sc = (report as any)?.scoring;
      if (sc && sc.score <= 49) {
        const floors: string[] = sc.floors || [];
        if (floors.some((f) => /side|humerus/i.test(f))) return true;
      }
      // D4: gate напрямую от плана (работает и без scoring)
      if (guardsP0.humerus.length > 0) return true;
      return false;
    } catch {
      return false;
    }
  }, [report, state.weakPoints, guardsP0]);

  const armCausesP0 = useMemo(() => {
    const out: Record<string, ReturnType<typeof diagnoseArmWeakCause>> = {};
    try {
      const hist = armVolumeHistory28d(diarySessionsP0 as any) as Record<string, number[]>;
      for (const wp of state.weakPoints) {
        const bio = ARM_BIOMECH[wp];
        // Аудит 2026-10 было→стало: брался `sets` — сумма по ВСЕМ неделям плана, а пороги
        // weak-cause («0–2 сета — не покрыта») недельные → на длинном плане причина «объём»
        // не выявлялась никогда. Теперь последняя рабочая неделя.
        const fact = armAudit?.byPoint?.[wp]?.setsLastWeek ?? null;
        const m0 = bio?.weakMuscles?.[0];
        const h = (m0 && (hist as any)[m0]) || [];
        const trend = diaryTrendsP0.find((t) => bio?.weakMuscles?.includes(t.muscle));
        const th = vbtThresholdForWeakPoint(wp);
        // D2: худшая ACWR-зона — глобальная vs per-muscle точки
        const gz = acwr ? (acwr.ratio >= 1.5 ? 'danger' : acwr.ratio >= 1.3 ? 'caution' : 'ok') : null;
        const pmz = worstArmAcwrZone(perMuscleAcwrP0, bio?.weakMuscles || []);
        const rankZ = (z: string) => (z === 'danger' || z === 'dangerous' ? 2 : z === 'caution' ? 1 : 0);
        const acwrMerged = [gz, pmz].filter((z): z is string => !!z).sort((a, b) => rankZ(b) - rankZ(a))[0] ?? null;
        // D1: сон (эффективный: свежие носимые перекрывают ручной P1-сон); D3: бенч-уровень + side/back vs ref
        const sleepNum = effSleepP0 ?? Number.NaN;
        const sideRef = Math.max(30, bwNum * 0.6);
        const backRef = Math.max(40, bwNum * 0.8);
        const sideKgNum = parseFloat(state.sideKg);
        const backKgNum = parseFloat(state.backKg);
        const sideR = Number.isFinite(sideKgNum) && sideKgNum > 0 ? sideKgNum / sideRef : null;
        const backR = Number.isFinite(backKgNum) && backKgNum > 0 ? backKgNum / backRef : null;
        const refRatio = wp.startsWith('side_')
          ? sideR
          : wp.startsWith('back_')
            ? backR
            : sideR != null && backR != null
              ? Math.min(sideR, backR)
              : (sideR ?? backR);
        out[wp] = diagnoseArmWeakCause({
          point: wp,
          factSetsWeek: fact,
          hist28: h.length ? h : fact != null ? [fact] : [],
          e1rmDeltaPct: trend ? trend.deltaPct : null,
          e1rmSessions: trend ? trend.sessions : 0,
          acwrZone: acwrMerged,
          tendonAcwrZone: tendonAcwr
            ? tendonAcwr.ratio >= 1.5
              ? 'danger'
              : tendonAcwr.ratio >= 1.3
                ? 'caution'
                : 'ok'
            : null,
          mobilityFail: mobilityFailForWeakPoint(armMobility.fails, wp),
          vbtLossPct: vbt.velocityLossPct,
          vbtWarnPct: th.warnPct,
          // Аудит 2026-10: ранжир и причина теперь смотрят на ОДИН канон stopPct (было warn+10)
          vbtStopPct: th.stopPct,
          sleepHours: Number.isFinite(sleepNum) ? sleepNum : null,
          benchLevel: benchRes.level,
          sideBackRefRatio: refRatio,
        });
      }
    } catch {
      /* noop */
    }
    return out;
  }, [
    state.weakPoints,
    armAudit,
    diarySessionsP0,
    diaryTrendsP0,
    acwr,
    tendonAcwr,
    vbt.velocityLossPct,
    armMobility,
    perMuscleAcwrP0,
    effSleepP0,
    sleepHours,
    benchRes.level,
    state.sideKg,
    state.backKg,
    bwNum,
  ]);

  const armTop3P0 = useMemo(() => {
    const out: Record<string, ReturnType<typeof rankCorrectionsForArm>> = {};
    try {
      const inPlan: string[] = [];
      if (armPlan)
        for (const w of (armPlan as any).weeks || [])
          for (const s of (w as any).sessions || [])
            for (const ex of (s as any).exercises || [])
              if ((ex as any).exerciseId) inPlan.push(String((ex as any).exerciseId));
      // D1: углы вне диапазона per-point (ручные замеры; тихо при мусоре)
      let invalidAngles: Set<string> = new Set();
      try {
        const elbow = parseFloat(state.elbowDeg);
        const fore = parseFloat(state.forearmDeg);
        const wrist = parseFloat(state.wristDeg);
        if ([elbow, fore, wrist].some((n) => Number.isFinite(n))) {
          const rows = autoValidateArmAngles({ elbow, wrist, forearm: fore } as any, state.weakPoints as any);
          for (const r of rows) if (!r.valid) invalidAngles.add(String(r.weakPoint));
        }
      } catch {
        /* noop — ранжир без углового бонуса */
      }
      for (const wp of state.weakPoints) {
        // D3: оборудование и мобильность из профиля + локальный ROM-тест
        const mobMerged = Array.from(new Set([...(profileCtxP0.mobility || []), ...armMobility.fails]));
        out[wp] = rankCorrectionsForArm(wp, {
          level: state.level,
          cause: armCausesP0[wp]?.cause,
          asymPct: report.asymmetryPct ?? (dynamicReport as any)?.asymmetry?.asymmetryPct ?? null,
          inPlanIds: inPlan,
          equipment: profileCtxP0.equipment,
          mobilityRestrictions: mobMerged,
          failurePoint: state.failurePoint || null,
          matchPhase: mvPhase || null,
          angleOutOfRange: invalidAngles.has(wp),
          vbtLossPct: Number.isFinite(Number((vbt as any)?.velocityLossPct))
            ? Number((vbt as any).velocityLossPct)
            : null,
        });
      }
    } catch {
      /* noop */
    }
    return out;
  }, [
    state.weakPoints,
    state.level,
    armCausesP0,
    armPlan,
    report.asymmetryPct,
    dynamicReport,
    profileCtxP0,
    armMobility,
    state.failurePoint,
    mvPhase,
    state.elbowDeg,
    state.forearmDeg,
    state.wristDeg,
    vbt,
  ]);

  // ⭐-предпочтение первым в порядке точки (идёт в rankedIds инъекции и preferredExerciseIds моста)
  const orderedTopFor = (wp: string): any[] => {
    const top = ((armTop3P0 as any)?.[wp] || []) as any[];
    const pref = armPrefCorr[wp];
    if (!pref) return top;
    const hit = top.filter((t) => String(t.id) === pref);
    return hit.length ? [...hit, ...top.filter((t) => String(t.id) !== pref)] : top;
  };
  const orderedTopByPointFor = (points: string[]): Record<string, any[]> => {
    const out: Record<string, any[]> = {};
    for (const p of points) out[p] = orderedTopFor(p);
    return out;
  };

  const armSpecP0 = useMemo(() => {
    try {
      return buildArmSpecBlock({
        weakPoints: state.weakPoints as any,
        level: state.level,
        weeks: parseInt(specWeeks) || 6,
        technique: state.technique,
      });
    } catch {
      return null;
    }
  }, [state.weakPoints, state.level, specWeeks, state.technique]);

  const handleInjectP0 = () => {
    // P2-8: инъекция строит коррекции из health-данных (weakPoints/causes/ACWR) —
    // без явного согласия (state + marker) в план не пишем.
    if (!(consent && armConsentGranted())) {
      const msg = armL('Инъекция использует health-данные — включите согласие ARM');
      setInjectMsg(msg);
      setToast(msg);
      setTimeout(() => setInjectMsg(''), 3000);
      setTimeout(() => setToast(''), 3000);
      return;
    }
    const points = state.weakPoints;
    if (!points.length) {
      setInjectMsg(armL('Выбери 1-3 мёртвые точки — нечего вставлять'));
      setTimeout(() => setInjectMsg(''), 2500);
      return;
    }
    let raw: string | null = null;
    try {
      raw = localStorage.getItem('he_arm_plan_saved') || localStorage.getItem('he_arm_last_plan');
    } catch {
      /* noop */
    }
    if (!raw) {
      setInjectMsg(armL('Нет плана арм — собери в Арм-конструкторе, потом вставляй'));
      setTimeout(() => setInjectMsg(''), 2500);
      return;
    }
    let parsed: any = null;
    try {
      parsed = JSON.parse(raw);
    } catch {
      setInjectMsg(armL('План в хранилище битый — пересобери'));
      setTimeout(() => setInjectMsg(''), 2500);
      return;
    }
    const plan = parsed?.plan?.weeks ? parsed.plan : parsed?.weeks ? parsed : null;
    if (!plan) {
      setInjectMsg(armL('План не распознан — пересобери'));
      setTimeout(() => setInjectMsg(''), 2500);
      return;
    }
    const idx = (plan.weeks || []).map((_: any, i: number) => i).filter((i: number) => !(plan.weeks[i] as any)?.deload);
    const targetSets: Record<string, number> = {};
    const targetSetsByWeek: Record<number, Record<string, number>> = {};
    try {
      const sb = buildArmSpecBlock({
        weakPoints: points as any,
        level: state.level,
        weeks: parseInt(specWeeks) || 6,
        technique: state.technique,
      });
      const w0 = sb.weeks[0];
      if (w0)
        for (const p of points) if ((w0.targetSets as any)?.[p] != null) targetSets[p] = (w0.targetSets as any)[p];
      // Аудит 2026-10: волна спец-блока доезжает до плана по номерам недель (было: только неделя-1)
      for (let k = 0; k < idx.length && k < sb.weeks.length; k++) {
        const planWeek = Number((plan.weeks[idx[k]] as any)?.week) || idx[k] + 1;
        targetSetsByWeek[planWeek] = sb.weeks[k].targetSets as any;
      }
    } catch {
      /* noop */
    }
    let working = plan;
    let injected = 0;
    let skipped = 0;
    // E16 P2 + D4: scoring-floor ИЛИ фактический humerus-гейт плана
    const scoringFloors: string[] = ((report as any)?.scoring?.floors || []) as string[];
    const scoringScore: number | null = ((report as any)?.scoring?.score ?? null) as number | null;
    const scoringGate =
      scoringScore != null && scoringScore <= 49 && scoringFloors.some((f) => /side|humerus/i.test(f));
    let planGate = false;
    try {
      planGate = checkHumerusGuard(working as any).length > 0;
    } catch {
      /* noop */
    }
    const gatedSide = (scoringGate || planGate) && points.some((p) => p === 'side_mid' || p === 'side_pin');
    // П.1: порядок ранжира едет в план (топ-3 первыми, затем остаток базы)
    const rankedIds: Record<string, string[]> = {};
    try {
      for (const p of points) {
        const top = orderedTopFor(p).map((t: any) => String(t.id));
        const rest = ((ARM_CORRECTIONS as any)?.[p]?.exercises || []).map(String);
        rankedIds[p] = [...top, ...rest].filter((v, i, a) => a.indexOf(v) === i);
      }
    } catch {
      /* noop */
    }
    // доза по причине едет в план (без причины — база ARM_CORRECTIONS)
    const causes: Record<string, any> = {};
    try {
      for (const p of points) {
        const c = (armCausesP0 as any)?.[p]?.cause;
        if (typeof c === 'string' && c) causes[p] = c;
      }
    } catch {
      /* noop */
    }
    // D2 PRO-2: tendon-флаг авто из tendon-ACWR (≥1.3 caution), волна из corrWave-селекта
    const tendonOverload = (() => {
      try {
        return Number((tendonAcwr as any)?.ratio) >= 1.3;
      } catch {
        return false;
      }
    })();
    const waveW = parseInt(String((state as any).corrWave || ''), 10);
    const waveWeek = Number.isFinite(waveW) && waveW >= 1 && waveW <= 3 ? waveW : null;
    try {
      const r = injectArmCorrections(working, points as any, {
        weekIdxs: idx,
        targetSets,
        targetSetsByWeek,
        level: state.level,
        gatedSideIso: gatedSide,
        rankedIds,
        causes,
        tendonOverload,
        ...(waveWeek != null ? { waveWeek } : {}),
      });
      working = r.plan;
      injected = r.injected;
      skipped = r.skippedBudget + r.skippedDup + r.skippedHumerus + (r.skippedInjury ?? 0);
    } catch {
      /* noop */
    }
    if (!injected) {
      setInjectMsg(armL(`⊘ Не вставлено (скипов: ${skipped} — бюджет/дубли/humerus/травма-мобильность)`));
      setTimeout(() => setInjectMsg(''), 3000);
      return;
    }
    try {
      working.rationale = [...(working.rationale || []), armL(`Арм-диагностика P0: инъекция (${points.join(', ')})`)];
      // 28.11.2026 (review): после инъекции пересчитываем снимок, иначе хабы
      // видят устаревшие validation/metrics/report (и экспорт «разрешён» по
      // старому blocked, хотя инъекция могла нарушить травму/мобильность).
      // Если у сохранённого плана есть return-to-load капы — переприменяем после
      // инъекции коррекций (как конструктор после hub-инъекций).
      try {
        const rtl = (working as any)?.inputSnapshot?.returnToLoad;
        if (rtl && typeof rtl === 'object' && Number.isFinite(Number(rtl.maxLoadPct))) {
          applyArmReturnToLoadCapsToPlan(working, rtl);
        }
      } catch {
        /* опционально */
      }
      try {
        working = refreshArmPlanSnapshot(working, state.level);
      } catch {
        /* опционально */
      }
      const payload = JSON.stringify(parsed?.plan?.weeks ? { ...parsed, plan: working } : working);
      // План — обязателен: конструктор читает he_arm_last_plan, поэтому оба ключа
      // пишем в одном required-блоке; при сбое полу-запись откатываем (review wave 6).
      const prevSavedRaw = localStorage.getItem('he_arm_plan_saved');
      const prevLastRaw = localStorage.getItem('he_arm_last_plan');
      const restoreKey = (key: string, value: string | null): void => {
        try {
          if (value == null) localStorage.removeItem(key);
          else localStorage.setItem(key, value);
        } catch {
          /* noop — best-effort откат полу-записи */
        }
      };
      try {
        localStorage.setItem('he_arm_plan_saved', payload);
        localStorage.setItem('he_arm_last_plan', payload);
      } catch {
        restoreKey('he_arm_plan_saved', prevSavedRaw);
        restoreKey('he_arm_last_plan', prevLastRaw);
        throw new Error('plan write failed');
      }
      // Журнал/prev: снимок текущего (до инъекции) плана — только после успешной записи плана.
      try {
        pushArmPlanHistory(raw);
      } catch {
        /* noop */
      }
      try {
        saveArmPlanPrev(raw);
      } catch {
        /* noop */
      }
    } catch {
      setInjectMsg(armL('Не удалось записать план (хранилище недоступно/переполнено)'));
      setTimeout(() => setInjectMsg(''), 2500);
      return;
    }
    setHasInjectPrev(true);
    setPlanNonce((n) => n + 1);
    try {
      window.dispatchEvent(new Event('he-arm-plan-saved'));
    } catch {
      /* noop */
    }
    setInjectMsg(
      armL(
        `✓ Вставлено коррекций: ${injected} (нед: ${(plan.weeks || []).length})${gatedSide ? armL(' · 🔴 side gated: только ремень/изометрия') : ''}`,
      ),
    );
    setTimeout(() => setInjectMsg(''), 3000);
  };

  const handleRollbackP0 = () => {
    let message = armL('↩ План восстановлен до инъекции');
    let ok = false;
    try {
      const prev = loadArmPlanPrev();
      if (prev) {
        let cur: string | null = null;
        try {
          cur = localStorage.getItem('he_arm_plan_saved') || localStorage.getItem('he_arm_last_plan');
        } catch {
          /* noop */
        }
        // Оба ключа плана обязательны (конструктор читает he_arm_last_plan): при сбое
        // полу-запись откатываем, журнал/prev не трогаем (review wave 6).
        const prevSavedRaw = localStorage.getItem('he_arm_plan_saved');
        const prevLastRaw = localStorage.getItem('he_arm_last_plan');
        const restoreKey = (key: string, value: string | null): void => {
          try {
            if (value == null) localStorage.removeItem(key);
            else localStorage.setItem(key, value);
          } catch {
            /* noop — best-effort откат полу-записи */
          }
        };
        try {
          localStorage.setItem('he_arm_plan_saved', prev);
          localStorage.setItem('he_arm_last_plan', prev);
        } catch {
          restoreKey('he_arm_plan_saved', prevSavedRaw);
          restoreKey('he_arm_last_plan', prevLastRaw);
          throw new Error('plan write failed');
        }
        // Журнал: текущий план перед перезаписью — снимком, только после успешной записи плана.
        try {
          if (cur && cur !== prev) pushArmPlanHistory(cur);
        } catch {
          /* noop */
        }
        clearArmPlanPrev();
        ok = true;
      } else {
        // 1-шагового снимка нет — откат по последнему снимку журнала.
        const hist = loadArmPlanHistory();
        if (!hist.length) {
          setInjectMsg(armL('⚠ Не удалось восстановить план: снимков нет'));
          setTimeout(() => setInjectMsg(''), 2500);
          return;
        }
        if (!restoreArmPlanHistory(hist.length - 1)) {
          setInjectMsg(armL('⚠ Не удалось записать план (хранилище недоступно/переполнено)'));
          setTimeout(() => setInjectMsg(''), 2500);
          return;
        }
        message = armL('↩ План восстановлен из журнала');
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      setInjectMsg(armL('⚠ Не удалось записать план (хранилище недоступно/переполнено)'));
      setTimeout(() => setInjectMsg(''), 2500);
      return;
    }
    setHasInjectPrev(false);
    setPlanNonce((n) => n + 1);
    setPlanHistoryNonce((n) => n + 1);
    try {
      window.dispatchEvent(new Event('he-arm-plan-saved'));
    } catch {
      /* noop */
    }
    setInjectMsg(message);
    setTimeout(() => setInjectMsg(''), 2500);
  };

  /** Откат к снимку журнала (новые снимки — сверху, кнопка у 3 новейших). */
  const handleRollbackHistoryP0 = (idx: number) => {
    const restored = restoreArmPlanHistory(idx);
    if (!restored) {
      setInjectMsg(armL('⚠ Не удалось восстановить снимок плана'));
      setTimeout(() => setInjectMsg(''), 2500);
      return;
    }
    try {
      clearArmPlanPrev();
    } catch {
      /* noop */
    }
    setHasInjectPrev(false);
    setPlanNonce((n) => n + 1);
    setPlanHistoryNonce((n) => n + 1);
    try {
      window.dispatchEvent(new Event('he-arm-plan-saved'));
    } catch {
      /* noop */
    }
    setInjectMsg(armL(`↩ План восстановлен из журнала (снимок ${idx + 1})`));
    setTimeout(() => setInjectMsg(''), 2500);
  };

  // ── P2 E14: экспорт HTML/CSV ──
  const exportDataP0 = () => {
    const scoring = (report as any).scoring as
      { score: number; level: string; verification: number; floors: string[] } | undefined;
    return {
      date: localIsoDate(),
      level: state.level,
      technique: state.technique,
      score: scoring?.score ?? null,
      scoreLevel: scoring?.level ?? null,
      verificationPct: scoring ? Math.round(scoring.verification * 100) : null,
      floors: scoring?.floors ?? [],
      asymmetryPct: report.asymmetryPct ?? null,
      forceTotal: forceVecPro.totalScore ?? null,
      dynamicTactic: (dynamicReport as any)?.tactic ?? null,
      acwr: acwr?.ratio ?? null,
      tendonAcwr: tendonAcwr?.ratio ?? null,
      points: state.weakPoints.map((wp) => {
        const card = ((diag as any).biomechCards || []).find((c: any) => c.weakPoint === wp);
        const cause = (armCausesP0 as any)[wp];
        const top = (orderedTopFor(wp) || []).map((t: any) => ({ id: t.id, score: t.score }));
        const topId = top.length ? String(top[0].id) : null;
        // E1: доза v2 теми же флагами, что инъекция (tendon авто + волна из corrWave)
        const tendonOv = (() => {
          try {
            return Number((tendonAcwr as any)?.ratio) >= 1.3;
          } catch {
            return false;
          }
        })();
        const wSel = parseInt(String((state as any).corrWave || ''), 10);
        const waveW = Number.isFinite(wSel) && wSel >= 1 && wSel <= 3 ? wSel : null;
        let doseStr: string | undefined;
        try {
          const c = cause && typeof cause.cause === 'string' ? cause.cause : null;
          const d = shouldUseDoseV2(c, state.level, { tendonOverload: tendonOv })
            ? doseForCauseV2(wp, c, { level: state.level, tendonOverload: tendonOv })
            : null;
          if (d) doseStr = doseLabel(d);
        } catch {
          /* noop */
        }
        let prevStr: string | undefined;
        try {
          const p = preventiveFor(wp);
          if (p) prevStr = `${p.id} (${p.label})`;
        } catch {
          /* noop */
        }
        let sim: string | undefined;
        try {
          const cs: Record<string, any> = cause && typeof cause.cause === 'string' ? { [wp]: cause.cause } : {};
          const simOpts: Record<string, any> = { level: state.level };
          if (Object.keys(cs).length) simOpts.causes = cs;
          if (tendonOv) simOpts.tendonOverload = true;
          if (waveW != null) simOpts.waveWeek = waveW;
          // Аудит 2026-10: симулятор получает тот же порядок кандидатов и dayMap, что инъекция
          simOpts.rankedIds = orderedTopFor(wp).map((t: any) => String(t.id));
          if (armSpecP0?.dayMap) simOpts.dayMap = armSpecP0.dayMap;
          sim = simulateArmInjection(armPlan as any, wp, null, simOpts)?.summary;
        } catch {
          /* noop */
        }
        let spec1: number | undefined;
        try {
          spec1 = armSpecP0?.weeks[0]?.targetSets[wp];
        } catch {
          /* noop */
        }
        return {
          weakPoint: wp,
          label: card?.label || wp,
          angleRangeDeg: card?.angleRangeDeg,
          keyJoint: card?.keyJoint,
          cause: cause ? `${cause.cause} (${Math.round(cause.confidence * 100)}%)` : undefined,
          causeFix: cause?.fix,
          topCorrections: top,
          doseLabel: doseStr,
          topRole: topId ? roleLabel(topId) : undefined,
          preventive: prevStr,
          simDelta: sim,
          specSetsWeek1: spec1,
        };
      }),
      injectionNotes: (report as any).corrections?.map(
        (c: any) =>
          `${c.weakPoint} → ${c.exercises[0]} @${Math.round(c.intensityPct * 100)}% ${armL('в')} ${c.dayTags[0]}`,
      ),
      // TOP wave-10: матчап + Table-IQ + rehab в экспорт
      matchup: (() => {
        try {
          if (muState.opp === 'unknown' && !muState.wd) return null;
          const mp = profileOpponent({
            myTechnique: state.technique,
            oppStyle: muState.opp,
            oppHand: muState.hand,
            weightDeltaKg: parseFloat(muState.wd) || 0,
          });
          return { note: mp.note, priority: mp.priorityMuscles.slice(0, 3), gameplan: mp.gameplan.slice(0, 2) };
        } catch {
          return null;
        }
      })(),
      tableIq: (() => {
        try {
          if (!tiq.length) return null;
          const iq = analyzeTableIq({ bouts: tiq });
          return { note: iq.note, levers: iq.levers, trend: tableIqTrend(tiq).note };
        } catch {
          return null;
        }
      })(),
      rehab: (() => {
        try {
          if (rhInjury === 'none') return null;
          const rh = buildRehabPlan({
            injury: rhInjury,
            weeksSince: parseFloat(rhWeeks) || 0,
            pain: parseFloat(rhPain) || 0,
            surgery: rhSurg,
          });
          return { note: rh.note, phase: rh.phase, title: rh.current.title };
        } catch {
          return null;
        }
      })(),
      // PRO-3 P4: red-flags в экспорт
      redFlags: (() => {
        try {
          return redFlagLabels(loadRedFlags());
        } catch {
          return [];
        }
      })(),
      // Движение схватки P1–P6 в экспорт (только заполненное)
      movement: (() => {
        try {
          const m: any = {};
          if (mvPhaseDiag && (mvPhaseDiag as any).phase) m.matchPhase = (mvPhaseDiag as any).note;
          if (mvStart && (mvStart as any).level !== 'nodata') m.start = (mvStart as any).note;
          if (mvVector && (mvVector as any).hasData) m.vector = (mvVector as any).note;
          if (mvStrength && (mvStrength as any).filledCount > 0) m.tableStrength = (mvStrength as any).note;
          if (mvFoul && ((mvFoul as any).topCause || (mvFoul as any).foulRate != null)) m.foul = (mvFoul as any).note;
          if (mvDanger && (mvDanger as any).stop) m.danger = (mvDanger as any).note;
          return Object.keys(m).length ? m : null;
        } catch {
          return null;
        }
      })(),
    };
  };

  /** Общий consent-гейт: без явного согласия health-payload не покидает хаб. */
  const requireConsent = (
    message = armL('Нет согласия на хранение замеров — экспорт недоступен'),
    channel: 'inject' | 'toast' = 'inject',
  ): boolean => {
    if (consent && armConsentGranted()) return true;
    if (channel === 'toast') {
      setToast(message);
      setTimeout(() => setToast(''), 3000);
    } else {
      setInjectMsg(message);
      setTimeout(() => setInjectMsg(''), 3000);
    }
    return false;
  };

  // АПК: downloadArmFile кладёт Blob в <a download> — в Capacitor WebView файл уходит
  // в никуда (см. core/apk-share.ts). Поэтому выгрузки идут через saveTextFileApk/
  // saveCsvApk: native → Documents + Share, web → обычное скачивание.
  const handleExportHtmlP0 = async () => {
    if (!requireConsent()) return;
    try {
      const o = await saveTextFileApk(
        `arm-diagnostics-${localIsoDate()}.html`,
        buildArmDiagnosticsHtml(exportDataP0() as any),
        'text/html;charset=utf-8',
      );
      setInjectMsg(shareOutcomeLabel(o));
      setTimeout(() => setInjectMsg(''), 2500);
    } catch {
      setInjectMsg(armL('⚠ HTML не собран — проверь замеры'));
      setTimeout(() => setInjectMsg(''), 2500);
    }
  };

  const handleExportCsvP0 = async () => {
    if (!requireConsent()) return;
    try {
      const o = await saveCsvApk(
        `arm-diagnostics-${localIsoDate()}.csv`,
        buildArmDiagnosticsCsv(exportDataP0() as any),
      );
      setInjectMsg(shareOutcomeLabel(o));
      setTimeout(() => setInjectMsg(''), 2500);
    } catch {
      setInjectMsg(armL('⚠ CSV не собран — проверь замеры'));
      setTimeout(() => setInjectMsg(''), 2500);
    }
  };

  // ROUND-10: ICS-календарь арм-плана (движок `buildArmIcs` был мёртвым — не подключён в UI)
  const handleExportIcsP0 = async () => {
    if (!requireConsent()) return;
    try {
      if (!armPlan) {
        setInjectMsg(armL('⚠ Нет арм-плана — сначала собери в Арм-конструкторе'));
        setTimeout(() => setInjectMsg(''), 2500);
        return;
      }
      const reasons = armPlanExportBlockReasons(armPlan as any);
      if (reasons.length > 0) {
        setInjectMsg(armL(`⛔ Экспорт заблокирован: ${reasons.join(' · ')}`));
        setTimeout(() => setInjectMsg(''), 3500);
        return;
      }
      // P1-7: без якоря события начинались «сегодня». Берём дату старта плана
      // (канон — inputSnapshot.planStartWeek), иначе сохранённый planStartDate.
      const savedPlanStart = (() => {
        try {
          const raw = localStorage.getItem('he_arm_plan_saved') || localStorage.getItem('he_arm_last_plan');
          const j = raw ? JSON.parse(raw) : null;
          return String(j?.planStartDate || j?.inputSnapshot?.planStartWeek || '').slice(0, 10);
        } catch {
          return '';
        }
      })();
      const planStartRaw = String(
        (armPlan as any)?.inputSnapshot?.planStartWeek ||
          (armPlan as any)?.planStartWeek ||
          (armPlan as any)?.planStartDate ||
          savedPlanStart ||
          '',
      ).slice(0, 10);
      const planStartIso = /^\d{4}-\d{2}-\d{2}$/.test(planStartRaw) ? planStartRaw : undefined;
      const ics = buildArmIcs(armPlan as any, planStartIso);
      const o = await saveTextFileApk(`arm-plan-${localIsoDate()}.ics`, ics, 'text/calendar;charset=utf-8');
      setInjectMsg(shareOutcomeLabel(o));
      setTimeout(() => setInjectMsg(''), 2500);
    } catch {
      setInjectMsg(armL('⚠ Не удалось создать календарь .ics'));
      setTimeout(() => setInjectMsg(''), 2500);
    }
  };

  /** АПК-безопасная печать: window.open().print() в Capacitor WebView не работает
   *  (см. core/apk-share.ts) — там .html сохраняется в Documents + Share. */
  const handlePrintP0 = async () => {
    if (!requireConsent()) return;
    try {
      const o = await printHtmlApk(
        buildArmDiagnosticsHtml(exportDataP0() as any),
        `arm-diagnostics-${localIsoDate()}.html`,
      );
      setInjectMsg(shareOutcomeLabel(o));
      setTimeout(() => setInjectMsg(''), 2500);
    } catch {
      /* noop */
    }
  };

  const mockGuard = useMemo(() => {
    // превью гвардов учитывает и чипы 12 точек, а не только legacy-чекбоксы (паритет с движком отчёта)
    const sideOn = state.side || state.weakPoints.some((wp) => wp === 'side_mid' || wp === 'side_pin');
    const pronOn = state.pron || state.weakPoints.some((wp) => wp === 'pron_open' || wp === 'pron_lock');
    const supOn = state.sup || state.weakPoints.some((wp) => wp === 'sup_cup' || wp === 'sup_drag');
    const mockPlan: any = {
      weeks: [
        { week: 1, sessions: [{ exercises: [{ muscle: 'side_pressure', sets: sideOn ? 8 : 3 }] }] },
        { week: 2, sessions: [{ exercises: [{ muscle: 'side_pressure', sets: sideOn ? 8 : 3 }] }] },
      ],
    };
    // Аудит 2026-11: при реальном плане гвард humerus считается по нему, а не по 2-недельному
    // макету — иначе «✓ Нет риска» мог противоречить реальному guardsP0.
    const hasRealPlan = !!armPlan;
    const mockWristPlan: any = {
      weeks: [
        {
          week: 1,
          sessions: [
            {
              exercises: [
                { muscle: 'pronators', sets: pronOn ? 6 : 4 },
                { muscle: 'supinators', sets: supOn ? 2 : 4 },
              ],
            },
          ],
        },
      ],
    };
    return {
      humerus: hasRealPlan ? guardsP0.humerus : checkHumerusGuard(mockPlan),
      // Баланс тоже по реальному плану: макет показывал соотношение только из
      // legacy-чипов и мог расходиться с pron/sup в собранном плане.
      balance: checkWristBalance((hasRealPlan ? armPlan : mockWristPlan) as any),
      mock: !hasRealPlan,
    };
  }, [state.side, state.pron, state.sup, state.weakPoints, armPlan, guardsP0]);

  const landmarks = useMemo(() => {
    const lvl = state.level as any;
    return {
      wrist: getArmLandmarks(lvl, 'wrist_flexors'),
      pron: getArmLandmarks(lvl, 'pronators'),
      side: getArmLandmarks(lvl, 'side_pressure'),
      grip: getArmLandmarks(lvl, 'grip_support'),
    };
  }, [state.level]);

  // Движение схватки P1–P6: чистые вычисления из строк ввода (факт, без оценок риска)
  const numOrNull = (v: string): number | null => {
    if (v == null || String(v).trim() === '') return null;
    const n = Number(String(v).replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  };
  const mvPhaseDiag = useMemo(() => {
    try {
      return diagnoseMatchPhase({ failPhase: mvPhase || null, failDetail: mvDetail || null });
    } catch {
      return null;
    }
  }, [mvPhase, mvDetail]);
  const mvStart = useMemo(() => {
    try {
      return assessStartReaction({
        reactionMs: numOrNull(stReaction),
        falseStarts: numOrNull(stFalse) ?? 0,
        centerTakeoverMs: numOrNull(stCenter),
      });
    } catch {
      return null;
    }
  }, [stReaction, stFalse, stCenter]);
  const mvVector = useMemo(() => {
    try {
      return analyzeVectorTimeline({
        start: { rising: numOrNull(vecSR), pron: numOrNull(vecSP), back: numOrNull(vecSB), side: numOrNull(vecSS) },
        mid: { rising: numOrNull(vecMR), pron: numOrNull(vecMP), back: numOrNull(vecMB), side: numOrNull(vecMS) },
        pin: { rising: numOrNull(vecPR), pron: numOrNull(vecPP), back: numOrNull(vecPB), side: numOrNull(vecPS) },
      });
    } catch {
      return null;
    }
  }, [vecSR, vecSP, vecSB, vecSS, vecMR, vecMP, vecMB, vecMS, vecPR, vecPP, vecPB, vecPS]);
  const mvStrength = useMemo(() => {
    try {
      return assessTableStrength({
        wristFlexKg: numOrNull(tsWrist),
        pronKg: numOrNull(tsPron),
        risingKg: numOrNull(tsRising),
        pinHoldSec: numOrNull(tsPin),
        round1Sec: numOrNull(tsR1),
        round3Sec: numOrNull(tsR3),
      });
    } catch {
      return null;
    }
  }, [tsWrist, tsPron, tsRising, tsPin, tsR1, tsR3]);
  const mvFoul = useMemo(() => {
    try {
      return assessFoulRisk({
        elbowLift: numOrNull(flElbow),
        shoulderLine: numOrNull(flShoulder),
        pegLoss: numOrNull(flPeg),
        slipClean: numOrNull(flClean) ?? 0,
        slipLosing: numOrNull(flLosing) ?? 0,
        foulHistory: tiq.reduce((s, b) => s + (Number((b as any).fouls ?? 0) || 0), 0),
        bouts: tiq.length || null,
        // Аудит 2026-10: фальстарты P2 доезжают до фол-профиля (было вечное «нет данных»)
        falseStart: numOrNull(stFalse),
      });
    } catch {
      return null;
    }
  }, [flElbow, flShoulder, flPeg, flClean, flLosing, tiq, stFalse]);
  const mvDanger = useMemo(() => {
    try {
      return assessHumerusDanger({
        losing: dgLosing || null,
        sideMax: dgSideMax || null,
        elbowDeg: numOrNull(dgElbow),
        fatigue: dgFatigue || null,
        teen: state.ageBand === 'teen' || null,
        pressAttempt: dgPress || null,
        // Аудит 2026-10 было→стало: axisOk жёстко передавался null — две самые серьёзные
        // стоп-ветки («ось разбита», «пресс на разбитой оси») не срабатывали НИКОГДА.
        // Теперь ось берётся из чек-листа `he_arm_humerus_checks` (нет данных → null).
        // Три состояния: явный fail → false, явный pass → true, не отмечено → null.
        axisOk: (() => {
          try {
            if (armConsentGranted()) {
              const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('he_arm_humerus_checks') : null;
              if (raw) {
                const j = JSON.parse(raw);
                const failed: unknown = j?.failed;
                const passed: unknown = j?.passed;
                if (Array.isArray(failed) && failed.map(String).includes('axis')) return false;
                if (Array.isArray(passed) && passed.map(String).includes('axis')) return true;
              }
            }
            // Без согласия (или до первой записи) — in-memory состояние чек-листа.
            return humerusAxisOkState;
          } catch {
            return humerusAxisOkState;
          }
        })(),
      });
    } catch {
      return null;
    }
  }, [
    dgLosing,
    dgSideMax,
    dgFatigue,
    dgPress,
    dgElbow,
    state.ageBand,
    forceHistoryTick,
    consent,
    healthEpoch,
    humerusTick,
    humerusAxisOkState,
  ]);

  const toggleWeakPoint = (wp: ArmWeakPoint) => {
    try {
      void haptics('light');
    } catch {
      /* no-op */
    }
    // PRO-3 P6: 4-я точка вслух (раньше slice молча отбрасывал)
    if (!state.weakPoints.includes(wp) && state.weakPoints.length >= 3) {
      setToast(
        armL(
          `Взяты первые 3 (${state.weakPoints.map(armWeakPointLabel).join(', ')}) — ${armWeakPointLabel(wp)} вне топ-3: убери одну точку, чтобы добавить`,
        ),
      );
      setTimeout(() => setToast(''), 3000);
      return;
    }
    setState((s) => {
      const has = s.weakPoints.includes(wp);
      let next = has ? s.weakPoints.filter((x) => x !== wp) : ([...s.weakPoints, wp].slice(0, 3) as ArmWeakPoint[]);
      // keep 3 max (parity TA/BB)
      if (!has && next.length > 3) next = next.slice(0, 3);
      return { ...s, weakPoints: next };
    });
  };
  const clearWeakPoints = () => setState((s) => ({ ...s, weakPoints: [] }));

  const applyToConstructor = () => {
    if (!requireConsent(armL('Нет согласия на хранение замеров — передача в конструктор недоступна'), 'toast')) return;
    const groups = diag.weakMuscles.slice(0, 2);
    const extra = (dynamicReport as any)?.metrics
      ? Object.entries((dynamicReport as any).metrics)
          .filter(([_, v]: any) => v && v.fMax < 30)
          .map(([k]) =>
            k === 'finger_flex'
              ? 'risers'
              : k === 'hammer'
                ? 'brachialis'
                : k === 'hook'
                  ? 'supinators'
                  : 'wrist_flexors',
          )
      : [];
    const finalGroups = groups.length ? groups : extra.slice(0, 2);
    const weakPoints = (diag as any).weakPoints as ArmWeakPoint[] | undefined;
    const hasPoints = weakPoints && weakPoints.length > 0;
    if (finalGroups.length === 0 && !hasPoints) {
      setToast(armL('Слабые зоны не выявлены — выбери мёртвые точки или провалы/4 теста силы'));
      setTimeout(() => setToast(''), 2500);
      return;
    }
    const toApply = finalGroups.length ? finalGroups : groups;
    // R1: payload через чистый билдер (база + причины/топ/spec/мобильность/ACWR/bilateral/попытки)
    const payload: any = buildArmBridgeData({
      groups: toApply,
      technique: state.technique,
      weakPoints: weakPoints || [],
      biomechCards: (diag as any).biomechCards || [],
      corrections: (report as any).corrections || [],
      scoring: (report as any).scoring,
      diag: state,
      angles,
      force: forceVecPro,
      vbt,
      dynamic: dynamicReport,
      bench: benchRes,
      tendon: derivedTendonCond,
      findings: report.findings,
      humerus: report.humerusWarnings,
      balance: report.balanceWarnings,
      asymmetry: report.asymmetryPct,
      info: report.info,
      weakCauses: armCausesP0 as any,
      // ⭐ первым — мост ставит предпочитаемое упражнение первым (preferredExerciseIds)
      topByPoint: (weakPoints && weakPoints.length ? orderedTopByPointFor(weakPoints) : armTop3P0) as any,
      spec: armSpecP0 as any,
      mobilityFails: armMobility.fails,
      acwrDanger: perMuscleAcwrSumP0.danger,
      // 24/48ч болевой монитор: сырые вводы локальной карточки (разбор тот же, что в painMonitor memo)
      painMonitor: {
        painBefore: parsePainScore(pmBefore),
        painDuring: parsePainScore(pmDuring),
        painNextMorning: parsePainScore(pmMorning),
        day: pmDay,
        nightPain: pmNight,
        sharp: pmSharp,
      },
      // D5 PRO-2: v2-флаги дозы/волны в мост (приёмник применит к инъекции)
      tendonOverload: (() => {
        try {
          return Number((tendonAcwr as any)?.ratio) >= 1.3;
        } catch {
          return false;
        }
      })(),
      waveWeek: (() => {
        const w = parseInt(String((state as any).corrWave || ''), 10);
        return Number.isFinite(w) && w >= 1 && w <= 3 ? w : null;
      })(),
      // 26.10.2026 (§8 п.1): ER:IR risk → конструктор поднимает приоритет shoulder_stab
      shoulderRisk: (() => {
        try {
          const er = parseFloat(state.erKg || ''),
            ir = parseFloat(state.irKg || '');
          if (!(er > 0) || !(ir > 0)) return false;
          const v = erIrVerdict({ erKg: er, irKg: ir });
          return v.zone === 'risk';
        } catch {
          return false;
        }
      })(),
      bilateral: bilatP0
        ? { weakArm: bilatP0.weakArm, weakSets: bilatP0.weakSets, strongSets: bilatP0.strongSets }
        : null,
      attempts: attHistP0,
      // PRO-3 P4: red-flags скрининга — в конструктор
      redFlags: (() => {
        try {
          return loadRedFlags();
        } catch {
          return [];
        }
      })(),
      // Движение схватки P1–P6 — в конструктор (только заполненное)
      matchPhase: mvPhase || null,
      startNote: mvStart && (mvStart as any).level !== 'nodata' ? (mvStart as any).note : null,
      vectorNote: mvVector && (mvVector as any).hasData ? (mvVector as any).note : null,
      foulNote: mvFoul && ((mvFoul as any).topCause || (mvFoul as any).foulRate != null) ? (mvFoul as any).note : null,
      tableStrengthNote: mvStrength && (mvStrength as any).filledCount > 0 ? (mvStrength as any).note : null,
      humerusDangerNote: mvDanger && (mvDanger as any).stop ? (mvDanger as any).note : null,
    });
    // доза в мост: порядок ранжира по точкам (приёмник применит + дозу по armWeakCauses)
    try {
      const ranked: Record<string, string[]> = {};
      for (const wp of weakPoints || []) {
        const top = orderedTopFor(wp).map((t: any) => String(t.id));
        const rest = ((ARM_CORRECTIONS as any)?.[wp]?.exercises || []).map(String);
        const order = [...top, ...rest].filter((v, i, a) => a.indexOf(v) === i);
        if (order.length) ranked[wp] = order;
      }
      if (Object.keys(ranked).length) (payload as any).armRankedIds = ranked;
    } catch {
      /* noop */
    }
    // TOP: матчап + Table-IQ едут в конструктор тем же payload (аддитивно)
    try {
      (payload as any).armMatchup = {
        oppStyle: muState.opp,
        oppHand: muState.hand,
        weightDeltaKg: parseFloat(muState.wd) || 0,
      };
      if (tiq.length) (payload as any).armBouts = tiq;
      // TOP wave-13: профиль (L/R, вес, RT) + динамика → RFD
      const lp = parseFloat(state.leftKg);
      const rp = parseFloat(state.rightKg);
      const bw = parseFloat(state.bwKg);
      const rt = parseFloat(state.rtKg);
      if (
        (Number.isFinite(lp) && lp > 0) ||
        (Number.isFinite(rp) && rp > 0) ||
        (Number.isFinite(bw) && bw > 0) ||
        (Number.isFinite(rt) && rt > 0)
      ) {
        (payload as any).armProfile = {
          ...(Number.isFinite(lp) && lp > 0 ? { leftKg: lp } : {}),
          ...(Number.isFinite(rp) && rp > 0 ? { rightKg: rp } : {}),
          ...(Number.isFinite(bw) && bw > 0 ? { bwKg: bw } : {}),
          ...(Number.isFinite(rt) && rt > 0 ? { rtKg: rt } : {}),
        };
      }
      try {
        const mets = Object.values((dynamicReport as any)?.metrics || {}) as any[];
        const expl = mets
          .filter((m) => m && Number.isFinite(Number(m.explosivePct)))
          .map((m) => Number(m.explosivePct));
        if (expl.length) {
          // Wave-0 Э0.5: explosivePct = доля F100. Если отсечки прибора на 100 мс не было, движок
          // РЕКОНСТРУИРУЕТ F100 по пробе «сила+время» (arm-dynamic-force.engine.ts:60-68). Такое
          // значение выбирает тип RFD-сессии и дозу в конструкторе, поэтому флаг оценки едет
          // вместе с числом — иначе оценка выглядит как измерение.
          const estimated = mets.some((m) => m && m.f100Estimated === true);
          (payload as any).armRfd = {
            explosivePct: Math.round((expl.reduce((a, b) => a + b, 0) / expl.length) * 10) / 10,
            f100Estimated: estimated,
          };
        }
      } catch {
        /* RFD из динамики — необязательное поле моста: сбой не ломает payload */
      }
      // PRO-5 №5: humerus-чеклист → ось/warmup моста (только затронутый чеклист)
      try {
        const hb = readHumerusBridge((k) => {
          try {
            return typeof localStorage !== 'undefined' ? localStorage.getItem(k) : null;
          } catch {
            return null;
          }
        });
        if (hb) {
          if (hb.armAxisCheck) (payload as any).armAxisCheck = hb.armAxisCheck;
          if (hb.armWarmupDone === true) (payload as any).armWarmupDone = true;
        }
      } catch {
        /* humerus-чеклист недоступен — ось/warmup не добавляем */
      }
    } catch {
      /* матчап/профиль/Table-IQ — best-effort: сбой не ломает отправку в конструктор */
    }
    applyToPlanner({
      kind: 'weakpoints',
      label: armL(
        `Арм диагностика: ${
          weakPoints && weakPoints.length
            ? weakPoints.map(armWeakPointLabel).join(', ')
            : toApply.map((g: any) => armL(ARM_MUSCLE_RU[g as any] || g)).join(', ')
        }`,
      ),
      data: payload,
      source: 'intellectual',
    });
    const label = hasPoints
      ? weakPoints!.map(armWeakPointLabel).join(', ')
      : toApply.map((g: any) => armL(ARM_MUSCLE_RU[g as any] || g)).join(', ');
    setToast(
      armL(
        `✓ Применено в Арм-конструктор: ${label} ${
          hasPoints
            ? `(${armCount((diag as any).biomechCards?.length || 0, RU_CORRECTIONS, /(коррекция|коррекции|коррекций)/)})`
            : ''
        }`,
      ),
    );
    setTimeout(() => setToast(''), 3000);
    try {
      window.dispatchEvent(new CustomEvent('planning-track-open', { detail: 'arm' } as any));
      localStorage.setItem('he_training_planning_track', 'arm');
    } catch {
      /* событие/трек недоступны (тест/приватный режим) — молча */
    }
  };

  const handleAddTrialsToHistory = () => {
    if (!(consent && armConsentGranted())) {
      setToast(
        armL(
          consent && !armConsentGranted()
            ? 'Согласие ARM отозвано — история замеров не сохранена'
            : 'Без согласия история замеров не сохраняется — включите согласие выше',
        ),
      );
      setTimeout(() => setToast(''), 2500);
      return;
    }
    if (!dynamicTrials.length) {
      setToast(armL('Заполни 4 теста: кг и мс'));
      setTimeout(() => setToast(''), 2000);
      return;
    }
    for (const t of dynamicTrials) {
      if ((t as any).hand) continue; // asymmetry duplicates skip
      addForceTrial({
        exercise: t.exercise as any,
        forceKg: t.forceKg,
        timeMs: t.timeMs,
        bwKg: bwNum,
        dateIso: localIsoDate(),
      });
    }
    setForceHistoryTick((x) => x + 1);
    setToast(
      armL(
        `✓ Сохранено ${armCount(dynamicTrials.filter((t: any) => !t.hand).length, ['проба', 'пробы', 'проб'], /(проба|пробы|проб)/)} в историю (avg/max/min график)`,
      ),
    );
    setTimeout(() => setToast(''), 2500);
  };

  // legacy-чекбокс зеркалится в чипы 12 точек (единый видимый выбор): вкл — добавляет развёртку (до 3), выкл — убирает её
  const toggleLegacy = (k: 'cup' | 'rising' | 'pron' | 'sup' | 'side' | 'back') => {
    try {
      void haptics('light');
    } catch {
      /* no-op */
    }
    // PRO-3 P6: молча отброшенные развёртки — вслух
    if (!(state as any)[k]) {
      const legacyKey = k === 'pron' ? 'pronation' : k === 'sup' ? 'supination' : k;
      const expanded = LEGACY_TO_DETAILED[legacyKey] || [];
      const fresh = expanded.filter((p) => !state.weakPoints.includes(p));
      const room = 3 - state.weakPoints.length;
      if (fresh.length > room) {
        const dropped = fresh.slice(Math.max(0, room));
        setToast(armL(`Взяты первые 3 — вне топ-3: ${dropped.join(', ')} (убери точку, чтобы добавить)`));
        setTimeout(() => setToast(''), 3000);
      }
    }
    setState((s) => {
      const turningOn = !(s as any)[k];
      const legacyKey = k === 'pron' ? 'pronation' : k === 'sup' ? 'supination' : k;
      const expanded = LEGACY_TO_DETAILED[legacyKey] || [];
      let wp = [...s.weakPoints];
      if (turningOn) {
        for (const p of expanded) if (!wp.includes(p)) wp.push(p);
        wp = wp.slice(0, 3);
      } else {
        wp = wp.filter((p) => !expanded.includes(p));
      }
      return { ...s, [k]: turningOn, weakPoints: wp } as ArmDiagState;
    });
  };

  const tablePreview = Array.from({ length: 6 }, (_, i) => {
    const wk = i + 1;
    const kind = tableWeekKind(wk, 12);
    return { wk, kind };
  });

  // нейтральный заголовок + scoring оверлей (PRO, как TA)
  const hasWeak = report.weakMuscles.length > 0 || state.weakPoints.length > 0;
  const scoring = (report as any).scoring as ReturnType<typeof scoreArm> | undefined;
  const showScoring = !!scoring && (scoring.verification > 0 || scoring.floors.length > 0);

  // Презентационный контекст для arm-hub-tabs/panels (вычислено выше, тела 1-в-1).
  const setMob = (key: string, v: boolean) => {
    const map: Record<string, (b: boolean) => void> = {
      mobWristFlex: setMobWristFlex,
      mobWristExt: setMobWristExt,
      mobPron: setMobPron,
      mobSup: setMobSup,
      mobElbow: setMobElbow,
    };
    map[key]?.(v);
  };
  const mob = { mobWristFlex, mobWristExt, mobPron, mobSup, mobElbow };
  const rh = { injury: rhInjury, weeks: rhWeeks, pain: rhPain, surg: rhSurg };
  const setRh = (p: { injury?: string; weeks?: string; pain?: string; surg?: boolean }) => {
    if (p.injury !== undefined) setRhInjury(p.injury);
    if (p.weeks !== undefined) setRhWeeks(p.weeks);
    if (p.pain !== undefined) setRhPain(p.pain);
    if (p.surg !== undefined) setRhSurg(p.surg);
  };
  const undoTiqBout = () => {
    if (consent && !armConsentGranted()) showConsentLost();
    setTiq((prev) => {
      const next = prev.slice(0, -1);
      saveTiq(next, consent);
      return next;
    });
  };
  const clearTiqBouts = () => {
    if (consent && !armConsentGranted()) showConsentLost();
    setTiq([]);
    saveTiq([], consent);
  };
  // PRO-3 P5: полный рестор сценария — замена журнала схваток целиком
  const saveTiqAll = (bouts: TiqBout[]) => {
    if (consent && !armConsentGranted()) showConsentLost();
    const clean = Array.isArray(bouts) ? bouts.filter((b) => b && typeof b === 'object').slice(0, 60) : [];
    setTiq(clean);
    saveTiq(clean, consent);
  };
  // Без согласия матчап остаётся только в памяти (тот же гейт, что у замеров).
  const saveMuGated = (mu: { opp: string; hand: string; wd: string }) => {
    if (consent && !armConsentGranted()) showConsentLost();
    saveMu(mu, consent);
  };
  const onSaveBilat = () => {
    if (!(consent && armConsentGranted())) {
      setToast(
        armL(
          consent && !armConsentGranted()
            ? 'Согласие ARM отозвано — история L/R не сохранена'
            : 'Без согласия история L/R не сохраняется — включите согласие выше',
        ),
      );
      setTimeout(() => setToast(''), 2500);
      return;
    }
    const lk = parseFloat(state.leftKg);
    const rk = parseFloat(state.rightKg);
    if (Number.isFinite(lk) && Number.isFinite(rk) && lk > 0 && rk > 0) {
      saveBilateralEntry(lk, rk);
      setBilatTick((x) => x + 1);
    }
  };
  /** Wave 11: импорт CSV/JSON носимого в общий ключ he_wearable_daily (только по согласию ARM). */
  const importArmWearableText = () => {
    const fail = (text: string) => setWearableImportMsg({ tone: 'warn', text });
    if (!(consent && armConsentGranted())) {
      const msg = armL('Импорт носимого доступен только при включённом согласии ARM');
      fail(msg);
      setToast(msg);
      setTimeout(() => setToast(''), 3000);
      return;
    }
    const text = wearableImportText.trim();
    if (!text) {
      fail(armL('Вставьте CSV или JSON носимого (date,hrv,rhr,sleep,steps)'));
      return;
    }
    let res: ReturnType<typeof parseArmWearableImport>;
    try {
      res = parseArmWearableImport(text);
    } catch {
      res = { ok: false, daily: null, importedDays: [], error: 'Не удалось распознать данные носимого' };
    }
    if (!res.ok || !res.daily) {
      fail(armL(res.error || 'Не удалось распознать данные носимого'));
      return;
    }
    const saveFailMsg = 'Не удалось сохранить данные носимого (хранилище недоступно/переполнено)';
    try {
      // Wave 11 (reviewer P1): как в BbWearableSyncBar — сохраняем ВСЕ распознанные дни
      // в историю (по ней считается персональный HRV-baseline), последний — дневной снимок.
      const rows = Array.isArray(res.importedDays) ? res.importedDays : [];
      // Снимок истории до записи: saveWearableDaily глотает ошибки хранилища и не
      // бросает, поэтому частичную запись (история записалась, дневной ключ — нет)
      // определяем по фактическому изменению he_wearable_history_v1.
      let histBefore = '';
      try {
        histBefore = localStorage.getItem('he_wearable_history_v1') || '';
      } catch {
        histBefore = '';
      }
      for (const row of rows.slice(0, -1)) saveWearableDaily(row, { appendHistory: true });
      let saved: ReturnType<typeof saveWearableDaily> = null;
      try {
        saved = saveWearableDaily(res.daily, { appendHistory: true });
      } catch {
        saved = null;
      }
      // saveWearableDaily возвращает исходный payload без syncedAt при сбое —
      // проверяем и возврат, и фактическую запись дневного ключа.
      const persisted = readArmWearableDaily();
      const expectedDate = res.daily.date;
      const persistedOk =
        !!saved && !!saved.syncedAt && !!persisted && (!expectedDate || persisted.date === expectedDate);
      if (!persistedOk) {
        let historyChanged = false;
        try {
          historyChanged = (localStorage.getItem('he_wearable_history_v1') || '') !== histBefore;
        } catch {
          historyChanged = false;
        }
        fail(historyChanged ? armL(`${saveFailMsg}; часть дней могла остаться в истории`) : armL(saveFailMsg));
        return;
      }
    } catch {
      fail(armL(saveFailMsg));
      return;
    }
    setWearableImportText('');
    setWearableTick((n) => n + 1);
    const days = res.importedDays.length;
    const date = res.daily.date || '—';
    const source = res.daily.source || '—';
    const msg = armL(`Импортировано: дней ${days} · дата ${date} · источник ${source}`);
    setWearableImportMsg({ tone: 'ok', text: msg });
    setToast(`⌚ ${msg}`);
    setTimeout(() => setToast(''), 3000);
  };

  const onResetDynamic = () => {
    const s = {
      fingerKg: '',
      fingerMs: '',
      fingerT05Ms: '',
      hammerKg: '',
      hammerMs: '',
      hammerT05Ms: '',
      hookKg: '',
      hookMs: '',
      hookT05Ms: '',
      cupKg: '',
      cupMs: '',
      cupT05Ms: '',
    };
    setState((prev) => ({ ...prev, ...s }));
  };
  const onMobToProfile = () => {
    const s = applyArmMobilityToProfile(armMobility.restrictions);
    setMobMsg(
      s === 'OK'
        ? armL('✓ Мобильность → профиль')
        : s === 'NO_CONSENT'
          ? armL('Мобильность не записана: включите согласие ARM')
          : armL('⚠ Мобильность не сохранена (ошибка хранилища)'),
    );
    setTimeout(() => setMobMsg(''), 2500);
  };
  const H: any = {
    state,
    setState,
    report,
    diag,
    angles,
    angleValid,
    anglesVerified,
    recAngles,
    autoPoint,
    hasWeak,
    scoring,
    showScoring,
    weightClassAuto,
    benchRes,
    forceVecPro,
    toast,
    bwNum,
    applyToConstructor,
    tab,
    setTab,
    toggleWeakPoint,
    clearWeakPoints,
    toggleLegacy,
    platformP0,
    measureHistP0,
    setMeasureTick,
    attKg,
    setAttKg,
    attOk,
    setAttOk,
    setAttTick,
    attHistP0,
    vbt,
    vbtThP0,
    vbtThresholdForWeakPoint,
    mockGuard,
    tablePreview,
    muState,
    setMuState,
    saveMu: saveMuGated,
    consent,
    tiq,
    tiqFouls,
    setTiqFouls,
    tiqWin,
    setTiqWin,
    tiqSlip,
    setTiqSlip,
    tiqStrap,
    setTiqStrap,
    tiqCenter,
    setTiqCenter,
    tiqFinish,
    setTiqFinish,
    addTiqBout,
    undoTiqBout,
    clearTiqBouts,
    setTiq,
    saveTiqAll,
    dynamicReport,
    bilatP0,
    bilatTrendP0,
    bilatHistP0,
    onSaveBilat,
    handleAddTrialsToHistory,
    onResetDynamic,
    forceHistory,
    acwr,
    tendonAcwr,
    landmarks,
    tendonWeeklyLimit,
    perMuscleAcwrSumP0,
    armMobility,
    mob,
    setMob,
    mobRetest,
    setMobRetest,
    onMobToProfile,
    mobMsg,
    painElbow,
    setPainElbow,
    painWrist,
    setPainWrist,
    sleepHours,
    setSleepHours,
    autoregP0,
    cnsHeavyP0,
    guardsP0,
    armPlan,
    rh,
    setRh,
    buildRehabPlanFn: buildRehabPlan,
    scoreLabel,
    specWeeks,
    setSpecWeeks,
    armAudit,
    armWorst,
    armCausesP0,
    armTop3P0,
    armSpecP0,
    armPrefCorr,
    setArmPrefCorr,
    corrV2: (() => {
      try {
        return {
          tendonOverload: Number((tendonAcwr as any)?.ratio) >= 1.3,
          waveWeek: (() => {
            const w = parseInt(String((state as any).corrWave || ''), 10);
            return Number.isFinite(w) && w >= 1 && w <= 3 ? w : null;
          })(),
        };
      } catch {
        return { tendonOverload: false, waveWeek: null };
      }
    })(),
    diaryTrendsP0,
    diarySuggestP0,
    handleInjectP0,
    hasInjectPrev,
    handleRollbackP0,
    handleExportHtmlP0,
    handlePrintP0,
    handleExportCsvP0,
    handleExportIcsP0,
    injectMsg,
    criticalSideP0,
    mvPhase,
    setMvPhase,
    mvDetail,
    setMvDetail,
    mvPhaseDiag,
    stReaction,
    setStReaction,
    stFalse,
    setStFalse,
    stCenter,
    setStCenter,
    mvStart,
    vecSR,
    setVecSR,
    vecSP,
    setVecSP,
    vecSB,
    setVecSB,
    vecSS,
    setVecSS,
    vecMR,
    setVecMR,
    vecMP,
    setVecMP,
    vecMB,
    setVecMB,
    vecMS,
    setVecMS,
    vecPR,
    setVecPR,
    vecPP,
    setVecPP,
    vecPB,
    setVecPB,
    vecPS,
    setVecPS,
    mvVector,
    tsWrist,
    setTsWrist,
    tsPron,
    setTsPron,
    tsRising,
    setTsRising,
    tsPin,
    setTsPin,
    tsR1,
    setTsR1,
    tsR3,
    setTsR3,
    mvStrength,
    flElbow,
    setFlElbow,
    flShoulder,
    setFlShoulder,
    flPeg,
    setFlPeg,
    flClean,
    setFlClean,
    flLosing,
    setFlLosing,
    mvFoul,
    dgLosing,
    setDgLosing,
    dgSideMax,
    setDgSideMax,
    dgFatigue,
    setDgFatigue,
    dgPress,
    setDgPress,
    dgElbow,
    setDgElbow,
    mvDanger,
    onHumerusChanged: (checks?: { failed?: string[]; passed?: string[] }) => {
      if (checks) {
        const failed = Array.isArray(checks.failed) ? checks.failed.map(String) : [];
        const passed = Array.isArray(checks.passed) ? checks.passed.map(String) : [];
        setHumerusAxisOkState(failed.includes('axis') ? false : passed.includes('axis') ? true : null);
      }
      setHumerusTick((n) => n + 1);
    },
    onTrackCycles: setTrackCycles,
    trackCycles,
    poseSummary,
    setPoseSummary,
  };

  return (
    <AdRoot rootClass="train-armdiag" maxWidth={860}>
      {/* 1 — герой: иконка/заголовок/чипы/параметры/как пользоваться (как в ТА) */}
      <HubHead H={H} />

      {/* 1b — согласие: тестовые замеры хранятся на устройстве только после явного согласия */}
      <div className="dl-callout arm-consent-card">
        <div data-arm="arm-consent" data-on={consentOn ? 'true' : 'false'}>
          <div style={{ fontSize: 12, lineHeight: 1.45 }}>
            {consentOn
              ? armL('🔒 Замеры и тестовые данные (RT/Axle/pinch, TIQ, матчап) сохраняются только на этом устройстве.')
              : armL(
                  'Замеры и тестовые данные (RT/Axle/pinch, TIQ, матчап) хранятся локально только с согласия. Пока его нет, хаб работает, но ничего не записывает.',
                )}
          </div>
          {!consentOn && hasArmConsentRefusal() && (
            <div data-arm="arm-consent-refusal-note" style={{ marginTop: 6, fontSize: 11, lineHeight: 1.4 }}>
              {armL('Старые скрытые замеры будут удалены при включении согласия')}
            </div>
          )}
          <div className="ad-chips" style={{ marginTop: 8 }}>
            <AdChip
              active={consentOn}
              tone={consentOn ? 'green' : undefined}
              data-arm="arm-consent-toggle"
              aria-label={armL('Согласие на хранение замеров')}
              onClick={() => changeConsent(!consentOn)}
            >
              {consentOn ? armL('✓ Согласие дано — выключить') : armL('Дать согласие на локальное хранение')}
            </AdChip>
            {consentOn && (
              <AdBtn
                variant="danger"
                data-arm="arm-consent-wipe"
                aria-label={armL('Удалить сохранённые замеры')}
                onClick={wipeArmData}
              >
                {armL('Удалить сохранённые замеры')}
              </AdBtn>
            )}
          </div>
        </div>
      </div>

      {/* 2 — ряд табов + «Применить» (1-в-1 с ТА) */}
      <AdCard>
        <div className="ad-hub-tabbar" data-arm="hub-tabbar">
          <AdSteps
            steps={TAB_DEFS.map((t) => ({ id: t.id, label: `${t.icon} ${armL(t.label)}` }))}
            active={tab}
            onSelect={(id) => setTab(id as HubTab)}
            hook="hub-tabs"
            numbered={false}
          />
          <AdBtn
            variant="amber"
            data-arm="hub-apply-top"
            aria-label={armL('Применить в Арм-конструктор')}
            onClick={applyToConstructor}
          >
            {armL('→ Применить')}
          </AdBtn>
        </div>

        {/* Tab content — key remount даёт enter-переход панели */}
        <div key={tab} className="ad-tabpanel" data-arm="hub-tabpanel">
          {tab === 'grip' && <HubGripTab H={H} />}

          {tab === 'strength' && <HubStrengthTab H={H} />}

          {tab === 'wrist' && <HubWristTab H={H} />}

          {tab === 'pressure' && <HubPressureTab H={H} />}

          {tab === 'recovery' && <HubRecoveryTab H={H} />}
          {tab === 'recovery' && (
            <div style={{ marginTop: 8 }} data-arm="ortho-screen">
              <OrthoScreenCard compact />
            </div>
          )}

          {tab === 'correction' && <HubCorrectionTab H={H} />}
        </div>
        <HubTabNext H={H} />
      </AdCard>

      {/* 3 — итог и применение: сводка + P0 + сценарии + мост (в ТА это блок «📦 Что уедет» + нижний ряд) */}
      <AdCard>
        <HubOutput H={H} />
        <HubP0Panel key={`p0-${consent ? '1' : '0'}-${healthEpoch}`} H={H} />
        <AdSec
          key={`plan-history-${planHistory.length ? 'has' : 'empty'}`}
          title={armL('🗂 Журнал плана')}
          hook="plan-history"
          collapsible
          defaultOpen={planHistory.length > 0}
          summary={planHistory.length ? armL(`снимков: ${planHistory.length}`) : armL('пусто')}
        >
          {planHistory.length === 0 ? (
            <div className="ad-muted">
              {armL('Пока пусто: снимок текущего плана сохраняется перед инъекцией коррекций и откатом.')}
            </div>
          ) : (
            <div className="ad-list">
              {planHistory
                .map((raw, idx) => ({ raw, idx }))
                .reverse()
                .map(({ raw, idx }, pos) => (
                  <div
                    key={idx}
                    data-arm="plan-history-entry"
                    data-index={idx}
                    style={{
                      display: 'flex',
                      gap: 8,
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div className="ad-muted" style={{ fontSize: 11 }}>
                      <b>
                        {armL('Снимок')} {idx + 1}
                      </b>{' '}
                      · {planHistoryPreview(raw)}
                    </div>
                    {pos < 3 && (
                      <AdBtn
                        variant="dark"
                        data-arm="plan-history-rollback"
                        data-index={idx}
                        onClick={() => handleRollbackHistoryP0(idx)}
                      >
                        {armL('Откатить')}
                      </AdBtn>
                    )}
                  </div>
                ))}
            </div>
          )}
        </AdSec>
        <HubScenarios key={`scen-${consent ? '1' : '0'}-${healthEpoch}`} H={H} />
        <HubAction H={H} />
      </AdCard>

      {/* 1c — что делать дальше: приоритетная цепочка шагов из данных диагностики */}
      <AdCard>
        <div data-arm="hub-next-actions">
          <div className="ad-sec-t">{armL('🧭 Что делать дальше')}</div>
          {nextSummary.length > 0 && (
            <div className="ad-muted" data-arm="hub-next-actions-summary">
              {armL(nextSummary[0])}
            </div>
          )}
          {readinessWearable && (
            <div className="ad-muted" data-arm="readiness-wearable">
              {armL('Готовность учитывает носимое')}
              {readinessWearable.sleepHours != null ? armL(`: сон ${readinessWearable.sleepHours} ч`) : ''}
              {readinessWearable.morningHRV != null
                ? armL(`${readinessWearable.sleepHours != null ? ' · ' : ': '}HRV ${readinessWearable.morningHRV} мс`)
                : ''}
            </div>
          )}
          {nextActions.slice(0, 5).map((a) => {
            const tone = a.severity === 'stop' ? 'bad' : a.severity === 'warn' ? 'warn' : 'info';
            const target = a.targetTab && TAB_DEFS.some((t) => t.id === a.targetTab) ? (a.targetTab as HubTab) : null;
            return (
              <div
                key={a.id}
                data-arm="next-action"
                data-action-id={a.id}
                data-severity={a.severity}
                style={{ marginTop: 6 }}
              >
                <AdBanner tone={tone}>
                  <div>
                    <b>{armL(a.title)}</b>
                  </div>
                  <div className="ad-muted">{armL(a.detail)}</div>
                  {target ? (
                    <AdBtn
                      variant={a.severity === 'stop' ? 'danger' : 'dark'}
                      data-arm="next-action-go"
                      data-target-tab={target}
                      onClick={() => setTab(target)}
                    >
                      {armL(a.actionLabel)}
                    </AdBtn>
                  ) : (
                    <div className="ad-tip">{armL(a.actionLabel)}</div>
                  )}
                </AdBanner>
              </div>
            );
          })}
        </div>
      </AdCard>

      {/* 1d — рекомендации ARM: приоритетная сводка из сигналов хаба (wave 9) */}
      <AdCard>
        <AdSec
          title={armL('📋 Рекомендации ARM')}
          hook="recommendations"
          collapsible
          defaultOpen={false}
          summary={
            recommendations.items.length > 0
              ? `${armCount(recommendations.items.length, ['пункт', 'пункта', 'пунктов'], /(пунктов|пункта|пункт)/)}${
                  recommendations.items[0]?.severity === 'stop'
                    ? armL(' · есть стоп')
                    : recommendations.items[0]?.severity === 'warn'
                      ? armL(' · есть предупреждения')
                      : ''
                }`
              : armL('нет пунктов')
          }
        >
          {recommendations.items.length === 0 ? (
            <div className="ad-muted" data-arm="rec-empty">
              {armL('Пока нет рекомендаций: сигналов недостаточно — заполните дневник и замеры.')}
            </div>
          ) : (
            <>
              {recommendations.summary.length > 0 && (
                <div className="ad-muted" data-arm="rec-summary">
                  {recommendations.summary.map((line, idx) => (
                    <div key={idx}>{armRecSummaryLine(line)}</div>
                  ))}
                </div>
              )}
              {recommendations.sections.map((sec) => (
                <div key={sec.id} data-arm="rec-section" data-section={sec.id} style={{ marginTop: 8 }}>
                  <div className="ad-sec-t" style={{ fontSize: 11 }}>
                    {armL(sec.title)}
                  </div>
                  {sec.items.map((item) => {
                    const tone = item.severity === 'stop' ? 'bad' : item.severity === 'warn' ? 'warn' : 'info';
                    return (
                      <div
                        key={item.id}
                        data-arm="rec-item"
                        data-rec-id={item.id}
                        data-section={item.section}
                        data-severity={item.severity}
                        data-priority={item.priority}
                        style={{ marginTop: 6 }}
                      >
                        <AdBanner tone={tone}>
                          <div>{armL(item.text)}</div>
                          <div className="ad-muted" data-arm="rec-source">
                            {armL('источник:')} {armL(REC_SOURCE_RU[item.source] || item.source)}
                          </div>
                        </AdBanner>
                      </div>
                    );
                  })}
                </div>
              ))}
            </>
          )}
        </AdSec>
      </AdCard>

      {/* 1e — носимые (HRV/сон): health-данные, только при явном согласии ARM (wave 10) */}
      <AdCard>
        <AdSec
          title={armL('⌚ Носимые (HRV/сон)')}
          hook="wearable"
          collapsible
          defaultOpen={false}
          summary={
            !(consent && armConsentGranted())
              ? armL('нужно согласие')
              : !armWearableInfo.available
                ? armL('нет данных')
                : armWearableInfo.freshness === 'stale'
                  ? armL('устарели')
                  : armWearableInfo.factor != null
                    ? armL(`фактор ${armWearableInfo.factor.toFixed(2)}`)
                    : armL('есть данные')
          }
        >
          {!(consent && armConsentGranted()) ? (
            <div className="ad-muted" data-arm="wearable-consent">
              {armL(
                'Нужно согласие на локальное хранение замеров: данные носимого (HRV/сон) — health-данные и без согласия не читаются.',
              )}
            </div>
          ) : (
            <>
              {!armWearableInfo.available ? (
                <div className="ad-muted" data-arm="wearable-empty">
                  {armL(
                    'Нет данных носимого — импорт из Health Connect/Apple Health/Garmin в профиле (Huawei Health — через Health Connect; CSV/JSON с выбором источника «Huawei Health» — в блоке синхронизации BB)',
                  )}
                </div>
              ) : (
                <>
                  <div data-arm="wearable-lines" data-freshness={armWearableInfo.freshness}>
                    {armWearableInfo.lines.map((line, idx) => (
                      <div key={idx} className={idx === 0 ? undefined : 'ad-muted'}>
                        {armL(line)}
                      </div>
                    ))}
                  </div>
                  {armWearableInfo.freshness === 'stale' && (
                    <div style={{ marginTop: 8 }}>
                      <AdBanner tone="warn" hook="wearable-stale">
                        <div>{armL(ARM_WEARABLE_STALE_NOTE)}</div>
                      </AdBanner>
                    </div>
                  )}
                  <div className="ad-muted" data-arm="wearable-note" style={{ marginTop: 6 }}>
                    {armL(armWearableInfo.note)}
                  </div>
                </>
              )}
              <div
                data-arm="wearable-import"
                style={{ marginTop: 10, paddingTop: 8, borderTop: '1px dashed var(--ad-edge2)' }}
              >
                <div className="ad-sec-t" style={{ fontSize: 11 }}>
                  {armL('📥 Импорт')}
                </div>
                <AdField label={armL('CSV или JSON носимого (date,hrv,rhr,sleep,steps)')}>
                  <textarea
                    className="ad-mono"
                    data-arm="wearable-import-text"
                    aria-label={armL('Импорт данных носимого (CSV или JSON)')}
                    rows={3}
                    value={wearableImportText}
                    onChange={(e) => setWearableImportText(e.target.value)}
                    placeholder="date,hrv,rhr,sleep,steps / JSON Garmin·Apple Health·Oura·Whoop"
                  />
                </AdField>
                <div style={{ marginTop: 6 }}>
                  <AdBtn data-arm="wearable-import-btn" onClick={importArmWearableText}>
                    {armL('⌚ Импортировать носимые')}
                  </AdBtn>
                </div>
                {wearableImportMsg && (
                  <div style={{ marginTop: 6 }}>
                    <AdBanner tone={wearableImportMsg.tone} hook="wearable-import-result">
                      {wearableImportMsg.text}
                    </AdBanner>
                  </div>
                )}
                <div className="ad-muted" style={{ marginTop: 6, fontSize: 11, lineHeight: 1.4 }}>
                  {armL(
                    'Данные носимого — общий локальный ключ ARM и ББ; импорт и показ в ARM — только при согласии ARM (ББ читает тот же ключ по своим правилам)',
                  )}
                </div>
              </div>
            </>
          )}
        </AdSec>
      </AdCard>

      {/* 1f — болевой монитор 24/48ч: локальный ввод, правило Silbernagel/BB */}
      <AdCard>
        <AdSec
          title={armL('🩹 Болевой монитор 24/48ч')}
          hook="pain-monitor"
          collapsible
          defaultOpen={false}
          summary={
            painMonitor
              ? painMonitor.verdict === 'no_data'
                ? armL('нет данных')
                : armL(PAIN_VERDICT_RU[painMonitor.verdict] || painMonitor.verdict)
              : '—'
          }
        >
          <div className="ad-muted" style={{ marginBottom: 8 }}>
            {armL(
              'Боль до / во время / на следующее утро (0–10). Практика/эвристика, не диагноз; при острой боли — к врачу.',
            )}
          </div>
          <AdGrid cols="3">
            <AdField label={armL('Боль до тренировки, 0–10')}>
              <input
                data-arm="pain-monitor-before"
                aria-label={armL('Боль до тренировки, 0–10')}
                inputMode="numeric"
                min={0}
                max={10}
                value={pmBefore}
                onChange={(e) => setPmBefore(e.target.value)}
                placeholder="—"
              />
            </AdField>
            <AdField label={armL('Боль во время, 0–10')}>
              <input
                data-arm="pain-monitor-during"
                aria-label={armL('Боль во время, 0–10')}
                inputMode="numeric"
                min={0}
                max={10}
                value={pmDuring}
                onChange={(e) => setPmDuring(e.target.value)}
                placeholder="—"
              />
            </AdField>
            <AdField label={armL('Боль на следующее утро, 0–10')}>
              <input
                data-arm="pain-monitor-morning"
                aria-label={armL('Боль на следующее утро, 0–10')}
                inputMode="numeric"
                min={0}
                max={10}
                value={pmMorning}
                onChange={(e) => setPmMorning(e.target.value)}
                placeholder="—"
              />
            </AdField>
          </AdGrid>
          <div className="ad-row" style={{ marginTop: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <div className="ad-chips" role="group" aria-label={armL('День замера')}>
              <AdChip
                active={pmDay === 'training'}
                data-arm="pain-monitor-day-training"
                onClick={() => setPmDay('training')}
              >
                {armL('Тренировка')}
              </AdChip>
              <AdChip active={pmDay === 'rest'} data-arm="pain-monitor-day-rest" onClick={() => setPmDay('rest')}>
                {armL('Отдых')}
              </AdChip>
            </div>
            <AdSwitch checked={pmNight} onChange={setPmNight} label={armL('Ночная боль')} />
            <AdSwitch checked={pmSharp} onChange={setPmSharp} label={armL('Резкая боль')} />
          </div>
          {painMonitor ? (
            <div style={{ marginTop: 8 }}>
              <AdBanner
                tone={
                  painMonitor.verdict === 'ok'
                    ? 'ok'
                    : painMonitor.verdict === 'caution'
                      ? 'warn'
                      : painMonitor.verdict === 'deload' || painMonitor.verdict === 'stop'
                        ? 'bad'
                        : 'info'
                }
                hook="pain-monitor-verdict"
              >
                <div data-verdict={painMonitor.verdict} data-should-train={painMonitor.shouldTrain ? 'true' : 'false'}>
                  <b>
                    {armL(
                      painMonitor.verdict === 'ok'
                        ? 'норма — можно'
                        : painMonitor.verdict === 'caution'
                          ? 'осторожно — удержать'
                          : painMonitor.verdict === 'deload'
                            ? 'разгрузка — снизить'
                            : painMonitor.verdict === 'stop'
                              ? 'стоп-нагрузка'
                              : 'нет данных',
                    )}
                  </b>
                </div>
                <div className="ad-muted">
                  {painMonitor.verdict === 'no_data'
                    ? armL('Заполните поля — оценка по протоколу 24/48ч (практика/не диагноз)')
                    : painMonitor.shouldTrain
                      ? armL(`Можно тренироваться: да · ${painMonitor.nextStep}`)
                      : armL(`Можно тренироваться: нет · ${painMonitor.nextStep}`)}
                </div>
                <ul data-arm="pain-monitor-reasons" style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                  {painMonitor.reasons.map((r, i) => (
                    <li key={i} className="ad-muted" style={{ fontSize: 11, lineHeight: 1.45 }}>
                      {armL(r)}
                    </li>
                  ))}
                </ul>
                <div className="ad-muted" style={{ marginTop: 4 }}>
                  {armPainNoteText(painMonitor, lang)}
                </div>
              </AdBanner>
            </div>
          ) : null}
          <div className="ad-tip" data-arm="pain-monitor-disclaimer" style={{ marginTop: 6 }}>
            {armL(ARM_PAIN_MONITOR_DISCLAIMER)}
          </div>
        </AdSec>
      </AdCard>

      {/* 4 — нижняя панель действий: применить + экспорт (как в ТА) */}
      <HubActionBar H={H} />
    </AdRoot>
  );
};

export default ArmDiagnosticsHub;
