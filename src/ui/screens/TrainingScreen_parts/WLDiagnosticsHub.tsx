/** WLDiagnosticsHub.tsx — ТА-диагностика — хаб движения PRO (v2)
 *  Рывок 5 фаз + взятие 3 + толчок 3 × числовые углы (биомеханика) + bar path PRO (Vorobyev типы + метрики + SRD)
 *  + VBT peak zones (PLOS 2026) + FvR2 (Sandau) + OHS 6-сегментов + асимметрия + IMTP/ISPP + diary e1RM + RSS scoring
 *  + LIMITER-коррекции + траектория/углы вручную (Enode) + apply в StrengthSportConstructor (weightlifting)
 */
import React, { useMemo, useState, useEffect } from 'react';
import { Icon, type IconName } from '../../kit/Icon';
import { WL_WEAKPOINT_LABELS, WL_WEAKPOINT_CORRECTION, type WLWeakPoint } from '../../../engines/strength-sport/strength-sport-weakpoint';
import { TA_BIOMECH, diagnoseTAWeakPoint, autoValidateAnglesFromPose, autoOHSFromPose, diagnoseJerkDip } from '../../../engines/strength-sport/strength-sport-biomechanics.engine';
import { diagnoseBarPath, type BarPathDeviation, BAR_PATH_LABELS } from '../../../engines/strength-sport/strength-sport-diagnostics';
import { classifyTrajectoryType, computeBarPathMetrics, diagnoseBarPathFromMetrics, isRealChange, correctEnodeHorizontal, type BarPathMetrics } from '../../../engines/strength-sport/strength-sport-barpath.engine';
import { analyzeBarTracking, loadBarTracking, saveBarTracking, videoQualityForCapture } from '../../../engines/strength-sport/strength-sport-video.engine';
import { VideoHubLinkCard } from './VideoHubLinkCard';
import { optimalFvSlopeForPmax, vbtEwma, TA_PEAK_VELOCITY_ZONES, taVthresNorms, computeFvR2, taZoneForVelocity, thresholdForTALift, velocityTypeForLift, diagnoseVelocityLossSS, vbtRecommendationSS } from '../../../engines/strength-sport/strength-sport-vbt.engine';
import { applyToPlanner } from './planner-bridge';
import './wl-diag-lab.css';
import { useDiagT } from './diagnostic-studio-i18n';
import { isSystemVelocitySuspect } from '../../../engines/strength-sport/strength-sport-ta-velocity-guard.engine';
import { attemptBaseDivergence, SNATCH_PREDICTORS, CJ_PREDICTORS } from '../../../engines/strength-sport/strength-sport-ta-strength-base.engine';
import { diagnosePullPhaseProfile } from '../../../engines/strength-sport/strength-sport-ta-pull-phase.engine';
import { individualMVT, predict1RMFromProfile } from '../../../engines/strength-sport/strength-sport-ta-mvt.engine';
import { PopupSelect } from '../SRCBBScreen_parts/TrainingPopups';
import { loadSRPESessions } from '../../../engines/pro/srpe-store';
import { toDailyLoads, acuteChronicRatio } from '../../../engines/pro/training-load.engine';
import { scoreTA } from '../../../engines/strength-sport/strength-sport-scoring.engine';
import { assessOHS, OHS_NORMS, appendOHSSnapshot, ohsScoreTrend, TA_OHS_HIST_KEY, diagnoseKneeToWallBilateral, type OHSSnapshot } from '../../../engines/strength-sport/strength-sport-ohs.engine';
import { calibrateLVP, saveLVPProfile } from '../../../engines/strength-sport/strength-sport-lvp-calibration.engine';
import { LIMITER_OPTIONS } from '../../../engines/pro/limiter-calculator.engine';
import { parsePoseAnglesCsv, summarizePoseAngles, avgAnglesOfSummary } from '../../../engines/strength-sport/strength-sport-pose.engine';
import { sinclairCoefficient, sinclairTotal, qPoints, qMasters, qAgeScale, appendTAProgress, taProgressTrend, loadTAProgress, saveTAProgress, type TAProgressEntry } from '../../../engines/strength-sport/strength-sport-ta-progress.engine';
import { buildWLDiagnosticsHtml, buildWLCsv } from '../../../engines/strength-sport/strength-sport-wl-export.engine';
import { detectTAWeakFromDiary, candidateTAWeakPointsFromDiary } from '../../../engines/strength-sport/strength-sport-diary-integration.engine';
import { loadHubDiarySessions } from '../../../engines/hub-diary.engine';
import { auditTAPlan, hubTabForPhase, TA_CORE_PHASES, TA_AUX_PHASES } from '../../../engines/strength-sport/strength-sport-ta-plan-audit.engine';
import { diagnoseTAWeakCause, TA_WEAK_CAUSE_LABELS } from '../../../engines/strength-sport/strength-sport-ta-weak-cause.engine';
import { rankCorrectionsForTA } from '../../../engines/strength-sport/strength-sport-ta-correction-rank.engine';
import { simulateTACorrection } from '../../../engines/strength-sport/strength-sport-ta-simulator.engine';
import { buildTASpecBlock } from '../../../engines/strength-sport/strength-sport-ta-spec-block.engine';
import { diagnoseTAAnthro } from '../../../engines/strength-sport/strength-sport-ta-anthro.engine';
import { diagnoseSplitJerkAsymmetry, appendSplitJerkSnapshot, splitJerkTrend, type SplitJerkSnapshot } from '../../../engines/strength-sport/strength-sport-ta-asymmetry.engine';
import { planTAAttempts, taTotalsJumpNote } from '../../../engines/strength-sport/strength-sport-ta-attempts.engine';
import { diagnoseTAImtp, IMTP_PROTOCOL_CHECKLIST, IMTP_CLEAN_TRANSFER_NOTE, impulseVerdict } from '../../../engines/strength-sport/strength-sport-ta-imtp.engine';
import { buildTAIcs } from '../../../engines/strength-sport/strength-sport-ta-ics.engine';
import { buildTAAnnualOverlay, saveTAAnnualOverlay } from '../../../engines/strength-sport/strength-sport-ta-annual-bridge.engine';
import { OrthoScreenCard } from './OrthoScreenCard';
import { injectTAWeakPoints, snapshotTAPlanForInject, rollbackTAPlanInject, hasTAPlanPrev } from '../../../engines/strength-sport/strength-sport-ta-injection.engine';
import { pciFromTrackings, persistingAsymmetry } from '../../../engines/strength-sport/strength-sport-ta-bar-consistency.engine';
import { jerkAclFlags } from '../../../engines/strength-sport/strength-sport-ta-jerk-safety.engine';
import { meetPlan } from '../../../engines/strength-sport/strength-sport-ta-meet-strategy.engine';
import { ymaxVerdict, ymaxZone as ymaxZoneOf, femalePhaseNorm, femaleLevelOf, femalePhaseVerdict } from '../../../engines/strength-sport/strength-sport-ta-norms.engine';
import { shrinkMVT, mvtPosterior, isVelocityShiftReal, velocityMetricFlag, mvtRetestNote, TA_POPULATION_MVT } from '../../../engines/strength-sport/strength-sport-ta-mvt.engine';
import { imtpEnduranceDrop } from '../../../engines/strength-sport/strength-sport-ta-imtp.engine';
import { correctivesForWeakPoint, correctiveSessionFor, correctiveBlockFor, correctivesByError, tagsForBarMetrics, tagsForVelocityLoss, tagsForMobility, TA_ERROR_TAG_RU, correctiveById, correctiveExportLines, protocolForPreferred, correctionOrderFor, complexesForWeakPoint, complexExportLines, primersForWeakPoint, correctiveHowNot, estimateCorrectiveKg, seasonPhaseForCompetition } from '../../../engines/strength-sport/strength-sport-ta-corrective.engine';
import { turnoverDiag, jerkDriveDiag, pullPowerBalance, lvpBallisticNote, movementOfWeak, mixedWaveNote, TA_MOVEMENT_RU } from '../../../engines/strength-sport/strength-sport-ta-v5.engine';
import { appendTAPhaseSnapshot, taPhaseTrend, loadTAPhaseHistory, saveTAPhaseHistory, type TAPhaseSnapshot } from '../../../engines/strength-sport/strength-sport-ta-phase-history.engine';
import { appendTAPullPower, taPullPowerTrend, loadTAPullPower, saveTAPullPower } from '../../../engines/strength-sport/strength-sport-ta-pullpower-history.engine';
import { ymaxNormForBodyweight } from '../../../engines/strength-sport/strength-sport-ta-norms.engine';
import { printHtmlApk, shareOutcomeLabel, saveTextFileApk, saveCsvApk } from '../../../core/apk-share';
import { localIsoDate } from '../../../core/local-date';
import { ruCount, RU_POINTS, RU_SETS } from '../../../engines/ru-plural';

const STORAGE_KEY = 'he_wl_diagnostics_hub_v1';

export type WLTab = 'snatch' | 'clean' | 'jerk' | 'aux' | 'mobility' | 'vbt' | 'video' | 'correction';

type WLState = {
  snatchWeak: WLWeakPoint[];
  cleanWeak: WLWeakPoint[];
  jerkWeak: WLWeakPoint[];
  // V9-B: вспомогательные фазы (присед/тяги/жим)
  auxWeak: WLWeakPoint[];
  barPath: BarPathDeviation | '';
  barLift: string;
  leftMax: string;
  rightMax: string;
  vbtWeight: string;
  vbtVel: string;
  vbtBest: string;
  vbtLast: string;
  vbtVthres: string;
  fvrLoad80: string;
  fvrVmax80: string;
  fvrLoad110: string;
  fvrVmax110: string;
  fvrHAcc: string;
  // V7-A: движение FvR-замера (рывковая/толчковая тяга)
  fvrLift: 'snatch' | 'clean';
  // LVP ramp 50/65/75/90
  lvpLift: string;
  lvp50: string;
  lvp65: string;
  lvp75: string;
  lvp90: string;
  lvpResult: string;
  // OHS 6 segments
  ohsHeelsFlat: boolean;
  ohsKneeValgus: boolean;
  ohsHipBelowParallel: boolean;
  ohsTrunkUpright: boolean;
  ohsArmsOverMidfoot: boolean;
  ohsLumbarNeutral: boolean;
  // (V9: удалены legacy overheadSquat/ankleDorsiflex — писать их было нечему с v1.)
  // W8: knee-to-wall двусторонний (L/R), в assessOHS идёт худшая сторона
  kneeToWallL: string;
  kneeToWallR: string;
  ankleDeg: string;
  heelRetest: '' | 'better' | 'same';
  // IMTP
  imtpKg: string;
  isppKg: string;
  // Bar path metrics (ручной ввод)
  xLoopCm: string;
  yMaxCm: string;
  peakVelMs: string;
  // E3: предпочитаемая коррекция на фазу (идёт первой в инъекцию E6)
  preferredCorr: Record<string, string>;
  // PRO-добивка П3: доза выбранного комплекса на фазу (перебивает дозу библиотеки при вставке)
  preferredComplexProto: Record<string, { sets: number; reps: number; pct: number }>;
  // E7: jerk dip метрики + bfPCA сводка
  jerkDipCm: string;
  jerkDipMs: string;
  bfPattern: string;
  // E8: углы суставов с видео (CSV трекера поз)
  poseCsv: string;
  // E9: антропометрия ТА
  anthroHeight: string;
  anthroArmSpan: string;
  anthroShoulder: string;
  // E11: split-jerk ноги (левая/правая впереди)
  jerkLeftFwd: string;
  jerkRightFwd: string;
  // E12: заявки и скорости стандарта для попыток
  taSnatchMax: string;
  taCjMax: string;
  taVelStd: string;
  taVelToday: string;
  taStrategy: string;
  // W7: лучшие подсобки для силового кросс-чека (контекст тренера, Sandau&Kipp 2025)
  taPullBest: string;
  taSquat3: string;
  taOhpBest: string;
  // E13: IMTP/RFD ввод
  imtpRfd: string;
  imtpDur: string;
  imtpCountermove: boolean;
  // V4: первая тяга + импульс + выносливость силы
  ifpKg: string;
  imtpImpulse: string;
  endurFirst: string;
  endurLast: string;
  // V4-добой-3: старт transition IPST (Rochau 2025)
  ipstKg: string;
  // V4: ACL-флаги dip толчка
  jerkValgus: boolean;
  jerkRotation: boolean;
  deepDip: boolean;
  // V4-добой: метрика скорости LVP (mean/peak путать нельзя)
  velMetric: '' | 'mean' | 'peak';
  // V4-добой: факт фаз женского рывка (против нормы уровня)
  femFinalAcc: string;
  femHipDeg: string;
  // V6-B3: ручной вес для IMTP (при пустом профиле)
  imtpBw: string;
  // V4-B/V6-B1: ноты последней инъекции (идут в экспорт, персистятся с состоянием хаба)
  lastInjectNotes: string[];
  // V10-A: недели годового синка (персистятся)
  annualStartWeek: string;
  annualEndWeek: string;
  // W4: метаданные съёмки для флага качества xLoop (Shah 2026)
  videoHeightM: string;
  videoDistM: string;
  videoSide: '' | 'left' | 'front' | 'right';
  videoDevice: '' | 'enode' | 'phone';
  progBw: string;
  progSnatch: string;
  progCj: string;
  progSex: '' | 'male' | 'female';
  // V8: цикл коэффициентов Sinclair (пусто = текущий)
  progCycle: '' | '2025-2028' | '2021-2024';
  // V5: turnover/catch + баланс тяг + глубокий толчок + возраст
  turnoverMs: string;
  catchKneeDeg: string;
  pullPowerW: string;
  jerkCatchBackCm: string;
  jerkDipFast: boolean;
  jerkHipFast: boolean;
  progAge: string;
};

const DEFAULT_STATE: WLState = {
  snatchWeak: [], cleanWeak: [], jerkWeak: [],
  // V9-B: вспомогательные фазы
  auxWeak: [],
  barPath: '', barLift: 'snatch',
  leftMax: '', rightMax: '',
  vbtWeight: '', vbtVel: '', vbtBest: '', vbtLast: '', vbtVthres: '',
  fvrLoad80: '', fvrVmax80: '', fvrLoad110: '', fvrVmax110: '', fvrHAcc: '0.8',
  // V7-A: движение FvR-замера
  fvrLift: 'snatch' as 'snatch' | 'clean',
  lvpLift: 'snatch', lvp50: '2.70', lvp65: '2.15', lvp75: '1.80', lvp90: '1.55', lvpResult: '',
  ohsHeelsFlat: true, ohsKneeValgus: false, ohsHipBelowParallel: true, ohsTrunkUpright: true, ohsArmsOverMidfoot: true, ohsLumbarNeutral: true,
  kneeToWallL: '', kneeToWallR: '', ankleDeg: '',
  heelRetest: '',
  imtpKg: '', isppKg: '',
  xLoopCm: '', yMaxCm: '', peakVelMs: '',
  preferredCorr: {},
  preferredComplexProto: {},
  jerkDipCm: '', jerkDipMs: '', bfPattern: '',
  // E8: углы суставов с видео (CSV трекера поз)
  poseCsv: '',
  // E9: антропометрия ТА
  anthroHeight: '', anthroArmSpan: '', anthroShoulder: '',
  // E11: split-jerk ноги
  jerkLeftFwd: '', jerkRightFwd: '',
  // E12: заявки/скорости/стратегия
  taSnatchMax: '', taCjMax: '', taVelStd: '', taVelToday: '', taStrategy: 'balanced',
  // W7: подсобки (персистятся)
  taPullBest: '', taSquat3: '', taOhpBest: '',
  // E13: IMTP/RFD
  imtpRfd: '', imtpDur: '', imtpCountermove: false,
  // V4: первая тяга + импульс + выносливость
  ifpKg: '', imtpImpulse: '', endurFirst: '', endurLast: '',
  // V4-добой-3: старт transition IPST
  ipstKg: '',
  // V4: ACL-флаги
  jerkValgus: false, jerkRotation: false, deepDip: false,
  // V4-добой: метрика скорости LVP (mean/peak путать нельзя)
  velMetric: '' as '' | 'mean' | 'peak',
  // V4-добой: факт фаз женского рывка
  femFinalAcc: '', femHipDeg: '',
  // V6-B3: ручной вес IMTP
  imtpBw: '',
  // W4: метаданные съёмки (персистятся)
  videoHeightM: '',
  videoDistM: '',
  videoSide: '' as '' | 'left' | 'front' | 'right',
  videoDevice: '' as '' | 'enode' | 'phone',
  progBw: '', progSnatch: '', progCj: '', progSex: '' as '' | 'male' | 'female',
  // V8: цикл Sinclair (пусто = текущий 2025-2028)
  progCycle: '' as '' | '2025-2028' | '2021-2024',
  // V5: turnover/catch + баланс тяг + глубокий толчок + возраст
  turnoverMs: '', catchKneeDeg: '', pullPowerW: '',
  jerkCatchBackCm: '', jerkDipFast: false, jerkHipFast: false,
  progAge: '',
  // V6-B1: старые сохранения без поля → []
  lastInjectNotes: [],
  // V10-A: недели годового синка (персистятся; раньше терялись при remount)
  annualStartWeek: '1',
  annualEndWeek: '',
};

const TAB_DEFS: Array<{ id: WLTab; label: string; icon: IconName; desc: string }> = [
  { id: 'snatch', label: 'Рывок', icon: 'kettlebell', desc: '5 фаз + углы' },
  { id: 'clean', label: 'Взятие', icon: 'dumbbell', desc: '3 фазы + ISPP' },
  { id: 'jerk', label: 'Толчок', icon: 'zap', desc: '3 фазы + drive' },
  { id: 'aux', label: 'База', icon: 'layers', desc: 'присед/тяги/жим' },
  { id: 'vbt', label: 'VBT/FvR', icon: 'activity', desc: 'пик-зоны + FvR2' },
  { id: 'video', label: 'Видео', icon: 'camera', desc: 'Траектория/углы вручную' },
  { id: 'mobility', label: 'Мобильность', icon: 'move', desc: 'OHS 6 + асимметрия' },
  { id: 'correction', label: 'Коррекция', icon: 'target', desc: 'упражнения + дозы' },
];

const WL_TAB_PANEL_META: Record<WLTab, { kicker: string; title: string; hint: string }> = {
  snatch: {
    kicker: '01 · Рывок',
    title: 'Разбор рывка по 5 фазам',
    hint: 'Отметь слабые фазы — раскроются сустав, углы, мышцы, причина и топ-3 коррекции. Ниже — bar path, метрики и кинематика.',
  },
  clean: {
    kicker: '02 · Взятие',
    title: 'Взятие: 3 фазы, ISPP и IMTP/RFD',
    hint: 'Фазы взятия, предиктор силы с пола и профиль силы против взрыва.',
  },
  jerk: {
    kicker: '03 · Толчок',
    title: 'Толчок: dip, drive и фиксация',
    hint: 'Фазы толчка, dip-метрика и ACL-флаги безопасности.',
  },
  aux: {
    kicker: '04 · База',
    title: 'База: присед, тяги, жим',
    hint: 'Вспомогательные фазы разбираются так же, как двоеборье.',
  },
  vbt: {
    kicker: '05 · VBT / FvR',
    title: 'Скорость, пиковые зоны и FvR2',
    hint: 'Пиковые зоны, потеря скорости, профиль сила–скорость и попытки на старт.',
  },
  video: {
    kicker: '06 · Видео',
    title: 'Видео и трекинг грифа',
    hint: 'Ссылка на видеоразбор, геометрия съёмки, ручные метрики и углы из CSV.',
  },
  mobility: {
    kicker: '07 · Мобильность',
    title: 'OHS, голеностоп и асимметрия',
    hint: 'Скрининг 6 сегментов, knee-to-wall, антропометрия и ножницы толчка.',
  },
  correction: {
    kicker: '08 · Коррекция',
    title: 'Коррекция: фаза → причина → упражнения',
    hint: 'Структурированный план с дозами, комплексами, праймерами и инъекцией в план.',
  },
};

export interface WLDiagnosticsHubProps {
  /** Стартовая внутренняя вкладка (deep-link из «Студии диагностики»); по умолчанию — «Рывок». */
  initialTab?: WLTab;
}

const WL_TAB_EN: Record<string, string> = {
  snatch: 'Snatch',
  clean: 'Clean',
  jerk: 'Jerk',
  aux: 'Basics',
  vbt: 'VBT/FvR',
  video: 'Video',
  mobility: 'Mobility',
  correction: 'Correction',
};

export const WLDiagnosticsHub: React.FC<WLDiagnosticsHubProps> = ({ initialTab }) => {
  const { t: dgT, locale: dgLocale } = useDiagT();
  const [state, setState] = useState<WLState>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const merged = { ...DEFAULT_STATE, ...(raw ? JSON.parse(raw) : {}) };
      // W8: миграция одностороннего kneeToWallCm → L/R (значение — в обе стороны)
      try {
        const legacy = (merged as any).kneeToWallCm as string | undefined;
        if ((!merged.kneeToWallL && !merged.kneeToWallR) && legacy) {
          merged.kneeToWallL = legacy;
          merged.kneeToWallR = legacy;
        }
        delete (merged as any).kneeToWallCm;
      } catch { /* noop */ }
      // E9: пустые антропо-поля — из профиля (разово, ручной ввод приоритетнее)
      try {
        const p = JSON.parse(localStorage.getItem('he_profile_v2') || '{}');
        const personal = p?.personal ?? p?.settings?.personal ?? {};
        if (!merged.anthroArmSpan && Number.isFinite(personal.armSpanCm)) merged.anthroArmSpan = String(personal.armSpanCm);
        if (!merged.anthroShoulder && Number.isFinite(personal.shoulderWidthCm)) merged.anthroShoulder = String(personal.shoulderWidthCm);
        if (!merged.anthroHeight && Number.isFinite(personal.height)) merged.anthroHeight = String(personal.height);
        // V5-П1: возраст — из профиля разово, ручной ввод приоритетнее
        if (!merged.progAge && Number.isFinite(personal.age) && (personal.age as number) > 0) merged.progAge = String(Math.floor(personal.age as number));
      } catch { /* noop */ }
      return merged;
    } catch {}
    return DEFAULT_STATE;
  });
  const [tab, setTab] = useState<WLTab>(() =>
    initialTab && TAB_DEFS.some((t) => t.id === initialTab) ? initialTab : 'snatch',
  );
  const [toast, setToast] = useState<string>('');
  const [toastTone, setToastTone] = useState<'ok' | 'warn'>('ok');
  const showToast = (msg: string, tone: 'ok' | 'warn' = 'ok') => { setToastTone(tone); setToast(msg); };
  // Импорт Kinovea CSV удалён 2026-09-27 — новых треков в историю не пишется.
  // Ранее сохранённые треки (loadBarTracking) всё ещё читаются для PCI/тренда.
  // Нонс перечитывания плана ТА из хранилища (инъекция/откат меняют его мимо мемов)
  const [planNonce, setPlanNonce] = useState(0);
  useEffect(() => {
    const bump = () => setPlanNonce((n) => n + 1);
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === 'he_profile_v2' || e.key === 'he_strength_sport_plan_v1') bump();
    };
    window.addEventListener('profile-updated', bump);
    window.addEventListener('storage', onStorage);
    window.addEventListener('he-strength-sport-plan-saved', bump);
    return () => {
      window.removeEventListener('profile-updated', bump);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('he-strength-sport-plan-saved', bump);
    };
  }, []);
  // E6: флаг снапшота до инъекции (откат)
  const [hasInjectPrev, setHasInjectPrev] = useState<boolean>(() => {
    try { return hasTAPlanPrev(); } catch { return false; }
  });
  // (V10-A: annualStartWeek/annualEndWeek переехали в WLState — персистятся.)

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
  }, [state]);

  const acwr = useMemo(() => {
    try {
      const srpe = loadSRPESessions();
      if (srpe.length < 2) return null;
      return acuteChronicRatio(toDailyLoads(srpe as any));
    } catch { return null; }
  }, []);

  const diaryWeaks = useMemo(() => {
    try {
      // ROUND-10: единый адаптер (живой he_workout_log_v2; легаси — только фолбэк)
      return detectTAWeakFromDiary(loadHubDiarySessions() as any);
    } catch { return []; }
  }, []);

  const diaryPhases = useMemo(() => {
    try {
      const logs = loadHubDiarySessions();
      const sn = candidateTAWeakPointsFromDiary(logs as any, 'snatch');
      const cl = candidateTAWeakPointsFromDiary(logs as any, 'clean');
      const jk = candidateTAWeakPointsFromDiary(logs as any, 'jerk');
      return [...sn, ...cl, ...jk].slice(0, 3);
    } catch { return []; }
  }, []);

  const weakPoints = useMemo(() => {
    const all: WLWeakPoint[] = [...state.snatchWeak, ...state.cleanWeak, ...state.jerkWeak, ...state.auxWeak];
    return Array.from(new Set(all)).slice(0, 3);
  }, [state.snatchWeak, state.cleanWeak, state.jerkWeak, state.auxWeak]);

  const barPathDiag = useMemo(() => {
    if (!state.barPath) return null;
    return diagnoseBarPath(state.barLift, state.barPath as BarPathDeviation);
  }, [state.barPath, state.barLift]);

  const barMetrics: BarPathMetrics | null = useMemo(() => {
    const xLoop = parseFloat(state.xLoopCm);
    const yMax = parseFloat(state.yMaxCm);
    const vMax = parseFloat(state.peakVelMs);
    if (!Number.isFinite(xLoop) && !Number.isFinite(yMax) && !Number.isFinite(vMax)) return null;
    return {
      xMin: -xLoop / 2 || 0,
      xMax: xLoop / 2 || 0,
      xLoop: Number.isFinite(xLoop) ? xLoop : 0,
      yMax: Number.isFinite(yMax) ? yMax : 0,
      vMax: Number.isFinite(vMax) ? vMax : 0,
      trajectoryType: 'unknown',
    };
  }, [state.xLoopCm, state.yMaxCm, state.peakVelMs]);

  const barMetricsDiag = useMemo(() => barMetrics ? diagnoseBarPathFromMetrics(barMetrics, state.barLift) : null, [barMetrics, state.barLift]);

  const asymmetry = useMemo(() => {
    const l = parseFloat(state.leftMax);
    const r = parseFloat(state.rightMax);
    if (!Number.isFinite(l) || !Number.isFinite(r) || !l || !r) return null;
    const diff = Math.abs(l - r) / Math.max(l, r) * 100;
    return { diff: Math.round(diff * 10) / 10, isAsym: diff >= 7, isCrit: diff >= 12, weaker: l < r ? 'left' : 'right' };
  }, [state.leftMax, state.rightMax]);

  // W8: двусторонний knee-to-wall — в assessOHS идёт худшая сторона
  const ktw = useMemo(() => {
    try {
      const l = state.kneeToWallL ? parseFloat(state.kneeToWallL) : null;
      const r = state.kneeToWallR ? parseFloat(state.kneeToWallR) : null;
      return diagnoseKneeToWallBilateral(l, r);
    } catch { return { lDeg: null, rDeg: null, asymCm: null, isAsym: false, worseCm: null, text: null }; }
  }, [state.kneeToWallL, state.kneeToWallR]);

  const ohs = useMemo(() => assessOHS({
    heelsFlat: state.ohsHeelsFlat, kneeValgus: state.ohsKneeValgus, hipBelowParallel: state.ohsHipBelowParallel,
    trunkUpright: state.ohsTrunkUpright, armsOverMidfoot: state.ohsArmsOverMidfoot, lumbarNeutral: state.ohsLumbarNeutral,
    kneeToWallCm: ktw.worseCm,
    ankleDorsiflexDeg: state.ankleDeg ? parseFloat(state.ankleDeg) : null,
    heelRaiseRetest: state.heelRetest === 'better' ? true : state.heelRetest === 'same' ? false : null,
  }), [state.ohsHeelsFlat, state.ohsKneeValgus, state.ohsHipBelowParallel, state.ohsTrunkUpright, state.ohsArmsOverMidfoot, state.ohsLumbarNeutral, ktw, state.ankleDeg, state.heelRetest]);

  // W5: ранжир проваленных OHS-сегментов по риску (скрининг, не диагноз)
  const ohsRiskRank = useMemo(() => {
    try {
      const tier: Record<string, 'high' | 'med' | 'low'> = { lumbar: 'high', knee: 'high', hip: 'high', trunk: 'med', ankle: 'med', arm: 'low' };
      const failed = (ohs.segments || []).filter(s => !s.pass);
      if (!failed.length) return null;
      const names: Record<string, string> = { lumbar: 'поясница', knee: 'колени', hip: 'таз', trunk: 'корпус', ankle: 'голеностоп', arm: 'руки' };
      const byTier = (t: 'high' | 'med' | 'low') => failed.filter(s => tier[s.segment] === t).map(s => names[s.segment] || s.segment);
      return { high: byTier('high'), med: byTier('med'), low: byTier('low') };
    } catch { return null; }
  }, [ohs]);

  const vbtLoss = useMemo(() => {
    const best = parseFloat(state.vbtBest);
    const last = parseFloat(state.vbtLast);
    if (!Number.isFinite(best) || !Number.isFinite(last) || !best) return null;
    const lift = state.barLift || 'snatch';
    const thr = thresholdForTALift(lift) as any;
    const r = diagnoseVelocityLossSS(best, last, thr, state.vbtWeight ? parseFloat(state.vbtWeight) : undefined, lift);
    return r;
  }, [state.vbtBest, state.vbtLast, state.vbtWeight, state.barLift]);

  const vbtZone = useMemo(() => {
    const vel = parseFloat(state.vbtVel || state.peakVelMs);
    if (!Number.isFinite(vel)) return null;
    const lift = state.barLift.includes('clean') ? 'clean' : state.barLift.includes('jerk') ? 'jerk' : 'snatch';
    return taZoneForVelocity(vel, lift);
  }, [state.vbtVel, state.peakVelMs, state.barLift]);

  // W3: barbell-гейт — все скорости хаба только со штанги (Suchomel 2025)
  const velGuard = useMemo(() => {
    const cands: Array<[number | null, string]> = [
      [parseFloat(state.vbtVel), 'пик'], [parseFloat(state.vbtBest), 'best'],
      [parseFloat(state.vbtLast), 'last'], [parseFloat(state.peakVelMs), 'vmax'],
      [parseFloat(state.fvrVmax80), 'vmax80'], [parseFloat(state.fvrVmax110), 'vmax110'],
      [parseFloat(state.lvp50), 'lvp50'], [parseFloat(state.lvp65), 'lvp65'],
      [parseFloat(state.lvp75), 'lvp80'], [parseFloat(state.lvp90), 'lvp90'],
      [parseFloat(state.taVelStd), 'пик-стандарт'], [parseFloat(state.taVelToday), 'пик-сегодня'],
    ];
    for (const [v, tag] of cands) {
      if (v != null && Number.isFinite(v)) {
        const r = isSystemVelocitySuspect(v, state.barLift || state.lvpLift);
        if (r.suspect) return { ...r, tag };
      }
    }
    return { suspect: false, reason: null as string | null, tag: '' };
  }, [state.vbtVel, state.vbtBest, state.vbtLast, state.peakVelMs, state.fvrVmax80, state.fvrVmax110, state.lvp50, state.lvp65, state.lvp75, state.lvp90, state.taVelStd, state.taVelToday, state.barLift, state.lvpLift]);

  const fvr = useMemo(() => {
    const l80 = parseFloat(state.fvrLoad80), v80 = parseFloat(state.fvrVmax80), l110 = parseFloat(state.fvrLoad110), v110 = parseFloat(state.fvrVmax110), h = parseFloat(state.fvrHAcc), vt = parseFloat(state.vbtVthres);
    if (![l80, v80, l110, v110, h, vt].every(Number.isFinite)) return null;
    return computeFvR2({ load80: l80, vmax80: v80, load110: l110, vmax110: v110, hAcc: h || 0.8, vThres: vt });
  }, [state.fvrLoad80, state.fvrVmax80, state.fvrLoad110, state.fvrVmax110, state.fvrHAcc, state.vbtVthres]);

  const isppRatio = useMemo(() => {
    const imtp = parseFloat(state.imtpKg), ispp = parseFloat(state.isppKg);
    if (!Number.isFinite(imtp) || !Number.isFinite(ispp) || !imtp) return null;
    return ispp / imtp;
  }, [state.imtpKg, state.isppKg]);

  // E7: вес из профиля (для drivePower толчка) + jerk dip + FvR-оптимум + VBT-тренд истории
  const profileWeightKg = useMemo(() => {
    try {
      const p = JSON.parse(localStorage.getItem('he_profile_v2') || '{}');
      const w = p?.settings?.personal?.weight ?? p?.personal?.weight;
      return Number.isFinite(w) && w > 0 ? w : undefined;
    } catch { return undefined; }
  }, []);
  // E10: пол из профиля — женские нормы (Type3, VBT-бенчмарки)
  const profileSex = useMemo(() => {
    try {
      const p = JSON.parse(localStorage.getItem('he_profile_v2') || '{}');
      const s = p?.settings?.personal?.sex ?? p?.personal?.sex;
      return s === 'female' || s === 'male' ? s : null;
    } catch { return null; }
  }, []);

  // V3: прогресс двоеборья + Sinclair
  const [progHist, setProgHist] = useState<TAProgressEntry[]>(() => {
    try { return loadTAProgress(); } catch { return []; }
  });
  const progSexEff = state.progSex || profileSex || 'male';
  // V8: цикл коэффициентов (дефолт — текущий)
  const progCycleEff = (state.progCycle === '2021-2024' ? '2021-2024' : '2025-2028') as '2025-2028' | '2021-2024';
  const progCalc = useMemo(() => {
    try {
      const bw = state.progBw ? parseFloat(state.progBw) : (profileWeightKg ?? NaN);
      const sn = state.progSnatch ? parseFloat(state.progSnatch) : NaN;
      const cj = state.progCj ? parseFloat(state.progCj) : NaN;
      if (!Number.isFinite(bw) || bw <= 0 || !Number.isFinite(sn) || !Number.isFinite(cj) || sn <= 0 || cj <= 0) return null;
      const total = Math.round((sn + cj) * 10) / 10;
      const ageEff = state.progAge ? parseFloat(state.progAge) : null;
      return { bw, sn, cj, total, cycle: progCycleEff, coeff: sinclairCoefficient(bw, progSexEff, progCycleEff), sinclair: sinclairTotal(total, bw, progSexEff, progCycleEff), q: qPoints(total, bw, progSexEff), qm: qMasters(total, bw, progSexEff, ageEff) };
    } catch { return null; }
  }, [state.progBw, state.progSnatch, state.progCj, state.progAge, progSexEff, progCycleEff, profileWeightKg]);
  const progTrend = useMemo(() => {
    try { return taProgressTrend(progHist, progSexEff, progCycleEff); } catch { return null; }
  }, [progHist, progSexEff, progCycleEff]);
  const takeProgSnapshot = () => {
    if (!progCalc) {
      showToast('Введи вес + рывок + толчок — снимать нечего');
      setTimeout(() => showToast(''), 2000);
      return;
    }
    const entry: TAProgressEntry = {
      date: localIsoDate(),
      bodyweightKg: progCalc.bw, snatchKg: progCalc.sn, cleanJerkKg: progCalc.cj, cycle: progCalc.cycle,
    };
    setProgHist(prev => {
      const next = appendTAProgress(prev, entry);
      try { saveTAProgress(next); } catch { /* noop */ }
      return next;
    });
    showToast(`Снимок ${entry.date}: сумма ${progCalc.total} · Sinclair ${progCalc.sinclair ?? '—'}`);
    setTimeout(() => showToast(''), 2500);
  };

  const jerkDip = useMemo(() => {
    const cm = parseFloat(state.jerkDipCm), ms = parseFloat(state.jerkDipMs);
    if (!Number.isFinite(cm) || !Number.isFinite(ms)) return null;
    return diagnoseJerkDip(cm, ms, profileWeightKg);
  }, [state.jerkDipCm, state.jerkDipMs, profileWeightKg]);
  const fvrOptimal = useMemo(() => {
    if (!fvr) return null;
    const opt = optimalFvSlopeForPmax(fvr.Pmax);
    const diff = Math.round((fvr.slope - opt) * 100) / 100;
    return { opt, diff, forceDom: fvr.slope < opt };
  }, [fvr]);

  // E12: попытки на старт (заявка; рывок по умолчанию из FvR snatchTh)
  // W1: уровень для полосы читаем напрямую (taLevel-мем ниже по файлу — TDZ)
  const hubLevelForBand = (): string => {
    try {
      const raw = localStorage.getItem('he_strength_sport_plan_v1');
      if (!raw) return 'intermediate';
      const j = JSON.parse(raw);
      const p = j?.weeksData ? j : j?.plan?.weeksData ? j.plan : null;
      return (p as any)?.inputSnapshot?.level ?? (p as any)?.level ?? 'intermediate';
    } catch { return 'intermediate'; }
  };
  const attemptArgs = useMemo(() => {
    const strat = state.taStrategy === 'conservative' || state.taStrategy === 'aggressive' ? state.taStrategy : 'balanced';
    const std = state.taVelStd ? parseFloat(state.taVelStd) : null;
    const today = state.taVelToday ? parseFloat(state.taVelToday) : null;
    return { strat, std, today };
  }, [state.taStrategy, state.taVelStd, state.taVelToday]);
  const snatchAttempts = useMemo(() => {
    try {
      const manual = state.taSnatchMax ? parseFloat(state.taSnatchMax) : NaN;
      // V7-A: FvR-дефолт только из рывковой тяги (clean-замер — другая модель)
      const fvrBase = state.fvrLift === 'snatch' ? fvr?.snatchTh ?? null : null;
      const base = Number.isFinite(manual) && manual > 0 ? manual : fvrBase;
      if (base == null) return null;
      return planTAAttempts({ declaredMaxKg: base, strategy: attemptArgs.strat as any, peakVelStandard: attemptArgs.std, peakVelToday: attemptArgs.today, level: hubLevelForBand() });
    } catch { return null; }
  }, [state.taSnatchMax, state.fvrLift, fvr, attemptArgs, planNonce]);
  const cjAttempts = useMemo(() => {
    try {
      const manual = state.taCjMax ? parseFloat(state.taCjMax) : NaN;
      if (!Number.isFinite(manual) || manual <= 0) return null;
      return planTAAttempts({ declaredMaxKg: manual, strategy: attemptArgs.strat as any, peakVelStandard: attemptArgs.std, peakVelToday: attemptArgs.today, level: hubLevelForBand() });
    } catch { return null; }
  }, [state.taCjMax, attemptArgs, planNonce]);
  // W7: расхождение ручной заявки рывка vs FvR-базы (вне ±RMSE — флаг)
  const snatchDiv = useMemo(() => {
    try {
      const manual = state.taSnatchMax ? parseFloat(state.taSnatchMax) : null;
      const fvrBase = state.fvrLift === 'snatch' ? fvr?.snatchTh ?? null : null;
      return attemptBaseDivergence(fvrBase, manual, 'snatch');
    } catch { return { divergent: false, diffKg: null, rmseKg: 3, text: null }; }
  }, [state.taSnatchMax, state.fvrLift, fvr]);
  const barTrend = useMemo(() => {
    try {
      const hist = loadBarTracking();
      if (!hist.length) return null;
      const vels = hist.map(h => h.vmax).filter(v => Number.isFinite(v) && v > 0);
      if (vels.length < 2) return null;
      const last = vels.slice(-5);
      return { from: last[0], to: last[last.length - 1], ewma: vbtEwma(vels), n: vels.length };
    } catch { return null; }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // E8: углы с видео → сводка + автовалидация фаз + OHS-прогноз
  const poseSummary = useMemo(() => {
    try {
      if (!state.poseCsv.trim()) return null;
      return summarizePoseAngles(parsePoseAnglesCsv(state.poseCsv));
    } catch { return null; }
  }, [state.poseCsv]);
  const poseValidation = useMemo(() => {
    try {
      if (!poseSummary) return [];
      return autoValidateAnglesFromPose(avgAnglesOfSummary(poseSummary), weakPoints.length ? weakPoints : undefined);
    } catch { return []; }
  }, [poseSummary, weakPoints]);
  const poseOhs = useMemo(() => {
    try {
      if (!poseSummary) return null;
      return autoOHSFromPose(avgAnglesOfSummary(poseSummary));
    } catch { return null; }
  }, [poseSummary]);

  // V4-C: LVP-sparkline (точки 50/65/80/90 из ramp-ввода)
  const lvpSpark = useMemo(() => {
    try {
      const pts = [
        { pct: 50, v: parseFloat(state.lvp50) }, { pct: 65, v: parseFloat(state.lvp65) },
        { pct: 80, v: parseFloat(state.lvp75) }, { pct: 90, v: parseFloat(state.lvp90) },
      ].filter(p => Number.isFinite(p.v) && p.v > 0);
      if (pts.length < 2) return null;
      const vs = pts.map(p => p.v);
      const lo = Math.min(...vs), hi = Math.max(...vs);
      const W = 120, H = 36;
      const xy = pts.map((p, i) => {
        const x = pts.length === 1 ? W / 2 : (i / (pts.length - 1)) * (W - 8) + 4;
        const y = hi === lo ? H / 2 : H - 4 - ((p.v - lo) / (hi - lo)) * (H - 8);
        return `${Math.round(x)},${Math.round(y * 10) / 10}`;
      });
      return { pts: xy.join(' '), n: pts.length };
    } catch { return null; }
  }, [state.lvp50, state.lvp65, state.lvp75, state.lvp90]);

  // V4: живой LVP-профиль из ramp-ввода → индивидуальный MVT → оценка 1RM
  const lvpLiveProfile = useMemo(() => {
    try {
      const pts = [
        { pct: 0.5, velocity: parseFloat(state.lvp50) }, { pct: 0.65, velocity: parseFloat(state.lvp65) },
        { pct: 0.8, velocity: parseFloat(state.lvp75) }, { pct: 0.9, velocity: parseFloat(state.lvp90) },
      ].filter(p => Number.isFinite(p.velocity) && p.velocity > 0) as Array<{ pct: number; velocity: number }>;
      if (pts.length < 3) return null;
      return calibrateLVP(state.lvpLift, pts);
    } catch { return null; }
  }, [state.lvp50, state.lvp65, state.lvp75, state.lvp90, state.lvpLift]);
  const mvtLive = useMemo(() => {
    try { return lvpLiveProfile ? individualMVT(lvpLiveProfile) : null; } catch { return null; }
  }, [lvpLiveProfile]);
  const mvtEst = useMemo(() => {
    try {
      const w = state.vbtWeight ? parseFloat(state.vbtWeight) : NaN;
      const v = state.vbtVel ? parseFloat(state.vbtVel) : NaN;
      if (!lvpLiveProfile || !Number.isFinite(w) || !Number.isFinite(v)) return null;
      return predict1RMFromProfile(lvpLiveProfile, w, v);
    } catch { return null; }
  }, [lvpLiveProfile, state.vbtWeight, state.vbtVel]);

  // V4: честный MVT-2 — shrinkage + SDD + перетест (Swinton 2026; Thompson/Weakley)
  // V4-добой-2 (П4): posterior из остатков регрессии — primary, shrinkage — fallback.
  const mvtHonest = useMemo(() => {
    try {
      if (!mvtLive || !mvtLive.valid) return null;
      const n = lvpLiveProfile?.points?.length ?? 0;
      const shr = shrinkMVT(mvtLive.mvt, TA_POPULATION_MVT, n, mvtLive.r2);
      const post = lvpLiveProfile ? mvtPosterior(lvpLiveProfile) : null;
      const shake = state.vbtVel && state.vbtBest ? isVelocityShiftReal(parseFloat(state.vbtBest), parseFloat(state.vbtVel)) : null;
      return { shr, post, shake };
    } catch { return null; }
  }, [mvtLive, lvpLiveProfile, state.vbtVel, state.vbtBest]);
  // V4-добой: живая мета калибровки LVP (дата + вес) → перетест-напоминание
  const calibMeta = useMemo(() => {
    try {
      const raw = localStorage.getItem('he_ta_lvp_calib_meta_v1');
      const m = raw ? JSON.parse(raw) : null;
      if (!m || typeof m.date !== 'string') return null;
      return { date: m.date as string, bw: typeof m.bw === 'number' ? m.bw : null };
    } catch { return null; }
  }, [planNonce, state.lvpResult]);
  const retestNote = useMemo(() => {
    try {
      if (!calibMeta) return null;
      const days = Math.floor((Date.now() - new Date(calibMeta.date + 'T00:00:00').getTime()) / 86400000);
      const weeks = days >= 0 ? days / 7 : null;
      const curBw = state.progBw ? parseFloat(state.progBw) : profileWeightKg ?? null;
      const dBw = curBw != null && calibMeta.bw != null ? curBw - calibMeta.bw : null;
      return mvtRetestNote(weeks, dBw);
    } catch { return null; }
  }, [calibMeta, state.progBw, profileWeightKg]);
  const velFlag = useMemo(() => velocityMetricFlag(state.velMetric || null), [state.velMetric]);
  // V4-добой: вердикт факта женского рывка против нормы уровня (уровень — прямым чтением стора, мемы ниже — TDZ)
  const femVerdict = useMemo(() => {
    try {
      const t = state.femFinalAcc ? parseFloat(state.femFinalAcc) : null;
      const h = state.femHipDeg ? parseFloat(state.femHipDeg) : null;
      if ((t == null || !Number.isFinite(t)) && (h == null || !Number.isFinite(h))) return null;
      let lv = 'intermediate';
      try {
        const raw = localStorage.getItem('he_strength_sport_plan_v1');
        const j = raw ? JSON.parse(raw) : null;
        const p = j?.weeksData ? j : j?.plan?.weeksData ? j.plan : null;
        lv = (p as any)?.inputSnapshot?.level ?? (p as any)?.level ?? 'intermediate';
      } catch { /* noop */ }
      return femalePhaseVerdict(femaleLevelOf(lv), t, h);
    } catch { return null; }
  }, [state.femFinalAcc, state.femHipDeg, planNonce]);

  // E9: антропометрия → хват/старт
  const anthro = useMemo(() => {
    try {
      return diagnoseTAAnthro({
        heightCm: state.anthroHeight ? parseFloat(state.anthroHeight) : null,
        armSpanCm: state.anthroArmSpan ? parseFloat(state.anthroArmSpan) : null,
        shoulderCm: state.anthroShoulder ? parseFloat(state.anthroShoulder) : null,
      });
    } catch { return null; }
  }, [state.anthroHeight, state.anthroArmSpan, state.anthroShoulder]);

  // E11: split-jerk асимметрия + история
  const [jerkHist, setJerkHist] = useState<SplitJerkSnapshot[]>(() => {
    try {
      const raw = localStorage.getItem('he_ta_split_jerk_hist');
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.filter(s => s && typeof s.date === 'string') : [];
    } catch { return []; }
  });
  const jerkAsym = useMemo(() => {
    try {
      return diagnoseSplitJerkAsymmetry({
        leftForwardKg: state.jerkLeftFwd ? parseFloat(state.jerkLeftFwd) : null,
        rightForwardKg: state.jerkRightFwd ? parseFloat(state.jerkRightFwd) : null,
      });
    } catch { return null; }
  }, [state.jerkLeftFwd, state.jerkRightFwd]);
  const jerkTrend = useMemo(() => { try { return splitJerkTrend(jerkHist); } catch { return null; } }, [jerkHist]);
  const takeJerkSnapshot = () => {
    if (!jerkAsym) {
      showToast('Введи оба максимума ножниц — снимать нечего');
      setTimeout(() => showToast(''), 2000);
      return;
    }
    const entry: SplitJerkSnapshot = {
      date: localIsoDate(),
      leftKg: parseFloat(state.jerkLeftFwd), rightKg: parseFloat(state.jerkRightFwd), diffPct: jerkAsym.diffPct,
    };
    setJerkHist(prev => {
      const next = appendSplitJerkSnapshot(prev, entry);
      try { localStorage.setItem('he_ta_split_jerk_hist', JSON.stringify(next)); } catch { /* noop */ }
      return next;
    });
    showToast(`Снимок ножниц ${entry.date} сохранён`);
    setTimeout(() => showToast(''), 2000);
  };

  // V4-C: история OHS-скринингов
  const [ohsHist, setOhsHist] = useState<OHSSnapshot[]>(() => {
    try {
      const raw = localStorage.getItem(TA_OHS_HIST_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.filter(s => s && typeof s.date === 'string') : [];
    } catch { return []; }
  });
  const ohsTrend = useMemo(() => { try { return ohsScoreTrend(ohsHist); } catch { return null; } }, [ohsHist]);
  // V5-V6: re-screen слабых фаз (снимки + тренд «ушло/висит/новое», как OHS/ножницы)
  const [phaseHist, setPhaseHist] = useState<TAPhaseSnapshot[]>(() => {
    try { return loadTAPhaseHistory(); } catch { return []; }
  });
  const phaseTrend = useMemo(() => { try { return taPhaseTrend(phaseHist); } catch { return null; } }, [phaseHist]);
  // V5-П3: история мощности второй тяги (снимки Вт + тренд «было/стало»)
  const [powerHist, setPowerHist] = useState<Array<{ date: string; watts: number }>>(() => {
    try { return loadTAPullPower(); } catch { return []; }
  });
  const powerTrend = useMemo(() => { try { return taPullPowerTrend(powerHist); } catch { return null; } }, [powerHist]);
  const takePowerSnapshot = () => {
    const w = state.pullPowerW ? parseFloat(state.pullPowerW) : NaN;
    if (!Number.isFinite(w) || w <= 0) {
      showToast('Введи мощность 2-й тяги (Вт) — снимать нечего');
      setTimeout(() => showToast(''), 2000);
      return;
    }
    const entry = { date: localIsoDate(), watts: Math.round(w) };
    setPowerHist(prev => {
      const next = appendTAPullPower(prev, entry);
      try { saveTAPullPower(next); } catch { /* noop */ }
      return next;
    });
    showToast(`Снимок мощности ${entry.date}: ${entry.watts}Вт`);
    setTimeout(() => showToast(''), 2000);
  };  const takePhaseSnapshot = () => {
    if (!weakPoints.length) {
      showToast('Выбери 1-3 слабые фазы — снимать нечего');
      setTimeout(() => showToast(''), 2000);
      return;
    }
    const entry: TAPhaseSnapshot = { date: localIsoDate(), weakPoints: [...weakPoints] };
    setPhaseHist(prev => {
      const next = appendTAPhaseSnapshot(prev, entry);
      try { saveTAPhaseHistory(next); } catch { /* noop */ }
      return next;
    });
    showToast(`Снимок фаз ${entry.date}: ${entry.weakPoints.join(', ')}`);
    setTimeout(() => showToast(''), 2000);
  };
  const takeOhsSnapshot = () => {
    const entry: OHSSnapshot = {
      date: localIsoDate(),
      score: ohs.totalScore, failed: ohs.failed, level: ohs.level,
    };
    setOhsHist(prev => {
      const next = appendOHSSnapshot(prev, entry);
      try { localStorage.setItem(TA_OHS_HIST_KEY, JSON.stringify(next)); } catch { /* noop */ }
      return next;
    });
    showToast(`Снимок OHS ${entry.date}: ${entry.score}/6 сохранён`);
    setTimeout(() => showToast(''), 2000);
  };

  const scoring = useMemo(() => scoreTA({
    weakCount: weakPoints.length,
    asymmetryPct: asymmetry?.diff ?? null,
    barPathDeviation: state.barPath || null,
    vbtLossPct: vbtLoss?.lossPct ?? (state.vbtVel ? (parseFloat(state.vbtVel) < 1.3 ? 12 : null) : null),
    mobilityFails: ohs.failed,
    imtpRatio: isppRatio,
    sex: profileSex,
    hasVideo: !!barMetrics,
    hasVbt: !!vbtLoss || !!state.vbtVel,
    hasMobility: ohs.failed !== 6,
  }), [weakPoints.length, asymmetry, state.barPath, vbtLoss, state.vbtVel, ohs.failed, isppRatio, profileSex, barMetrics]);

  const score = scoring.score;
  const level = scoring.level;


  // E1: аудит текущего плана ТА (he_strength_sport_plan_v1) — покрытие фаз
  // E4: сам план отдельно — для симуляции Δ
  const planData = useMemo(() => {
    try {
      const raw = localStorage.getItem('he_strength_sport_plan_v1');
      if (!raw) return null;
      const j = JSON.parse(raw);
      return j?.weeksData ? j : j?.plan?.weeksData ? j.plan : null;
    } catch { return null; }
  }, [planNonce]);
  const planAudit = useMemo(() => auditTAPlan(planData), [planData]);

  const toggleWeak = (group: 'snatch' | 'clean' | 'jerk' | 'aux', wp: WLWeakPoint) => {
    setState(s => {
      const key = group === 'snatch' ? 'snatchWeak' : group === 'clean' ? 'cleanWeak' : group === 'jerk' ? 'jerkWeak' : 'auxWeak';
      const arr = (s as any)[key] as WLWeakPoint[];
      const has = arr.includes(wp);
      const next = has ? arr.filter(x => x !== wp) : [...arr, wp].slice(0, 2);
      return { ...s, [key]: next };
    });
  };

  // E1: худшая фаза плана → открыть на разбор (parity BB selectWorstExercise)
  const selectWorstPhase = () => {
    const wp = planAudit.worstPhase;
    if (!wp) return;
    const grp = hubTabForPhase(wp);
    setTab(grp);
    setState(s => {
      const key = grp === 'snatch' ? 'snatchWeak' : grp === 'clean' ? 'cleanWeak' : grp === 'jerk' ? 'jerkWeak' : 'auxWeak';
      const arr = (s as any)[key] as WLWeakPoint[];
      if (arr.includes(wp)) return s;
      return { ...s, [key]: [...arr, wp].slice(0, 2) };
    });
    showToast(`Худшая фаза плана: ${wp} — открыта на разбор`);
    setTimeout(() => showToast(''), 2500);
  };

  // E13: IMTP/RFD-профиль (вес: ручной ввод → профиль)
  const imtpResult = useMemo(() => {
    try {
      // IMTP-ввод живёт в clean-табе (кг силы), RFD/длительность/вес — здесь же
      const hasAny = state.imtpKg || state.imtpRfd || state.imtpDur || state.imtpCountermove || state.imtpBw || state.ifpKg || state.imtpImpulse || state.ipstKg;
      if (!hasAny) return null;
      const manualBw = state.imtpBw ? parseFloat(state.imtpBw) : NaN;
      return diagnoseTAImtp({
        peakForceN: state.imtpKg ? parseFloat(state.imtpKg) * 9.81 : null,
        bodyweightKg: (Number.isFinite(manualBw) && manualBw > 0 ? manualBw : null) ?? profileWeightKg ?? null,
        rfdNs: state.imtpRfd ? parseFloat(state.imtpRfd) : null,
        durationS: state.imtpDur ? parseFloat(state.imtpDur) : null,
        countermovement: state.imtpCountermove || null,
        // V4: первая тяга + импульс
        ifpPeakN: state.ifpKg ? parseFloat(state.ifpKg) * 9.81 : null,
        impulseNs: state.imtpImpulse ? parseFloat(state.imtpImpulse) : null,
        // V4-добой-3: старт transition
        ipstPeakN: state.ipstKg ? parseFloat(state.ipstKg) * 9.81 : null,
      });
    } catch { return null; }
  }, [state.imtpKg, state.imtpRfd, state.imtpDur, state.imtpCountermove, state.imtpBw, state.ifpKg, state.imtpImpulse, state.ipstKg, profileWeightKg]);

  // V4-добой-2 (П5): вердикт импульса против норм Bustamante 2024
  const impulseNote = useMemo(() => {
    try {
      const v = state.imtpImpulse ? parseFloat(state.imtpImpulse) : null;
      if (v == null || !Number.isFinite(v)) return null;
      return impulseVerdict(v, progSexEff);
    } catch { return null; }
  }, [state.imtpImpulse, progSexEff]);
  // V4: консистентность траектории (PCI) + персист из истории трекинга
  // V5-V8: rough-съёмки вне PCI (Shah 2026 — несравнимая перспектива); старые записи без тега — как ok
  const pciBlock = useMemo(() => {
    try {
      const hist = loadBarTracking();
      const okHist = hist.filter((h) => (h as any).quality !== 'rough');
      const roughN = hist.length - okHist.length;
      const loops = okHist.map((h) => h.xLoop).filter((v) => Number.isFinite(v));
      const cur = parseFloat(state.xLoopCm);
      const curQ = videoQualityForCapture({
        heightM: state.videoHeightM ? parseFloat(state.videoHeightM) : null,
        distM: state.videoDistM ? parseFloat(state.videoDistM) : null,
        side: state.videoSide || null, device: state.videoDevice || null,
      }).flag;
      const all = Number.isFinite(cur) && cur > 0 && curQ !== 'rough' ? [...loops, cur] : loops;
      if (all.length < 2) return { pci: null, persist: { persisting: false, n: all.length, text: null }, roughN };
      // V4-добой: персист по знаковому xBias истории (старые записи без xBias — скип)
      const biases = okHist.map((h) => (typeof h.xBias === 'number' && Number.isFinite(h.xBias) ? h.xBias : null)).filter((v): v is number => v != null);
      return { pci: pciFromTrackings(all), persist: persistingAsymmetry(biases), roughN };
    } catch { return { pci: null, persist: { persisting: false, n: 0, text: null }, roughN: 0 }; }
  }, [state.xLoopCm, state.videoHeightM, state.videoDistM, state.videoSide, state.videoDevice]);

  // V4: ACL-гард dip + выносливость силы + стратегия старта + нормы
  const aclGuard = useMemo(() => {
    try {
      return jerkAclFlags({ kneeValgus: state.jerkValgus, kneeRotation: state.jerkRotation, hamDeficit: imtpResult?.profile === 'strength_deficit', deepDip: state.deepDip });
    } catch { return null; }
  }, [state.jerkValgus, state.jerkRotation, state.deepDip, imtpResult]);
  const endurBlock = useMemo(() => {
    try {
      if (!state.endurFirst.trim() || !state.endurLast.trim()) return null;
      const f = state.endurFirst.split(/[,;\s]+/).map(Number);
      const l = state.endurLast.split(/[,;\s]+/).map(Number);
      return imtpEnduranceDrop(f, l);
    } catch { return null; }
  }, [state.endurFirst, state.endurLast]);
  const ymaxNote = useMemo(() => {
    try {
      const y = parseFloat(state.yMaxCm);
      if (!Number.isFinite(y)) return null;
      const bw = state.progBw ? parseFloat(state.progBw) : profileWeightKg ?? null;
      return ymaxVerdict(y, bw, progSexEff);
    } catch { return null; }
  }, [state.yMaxCm, state.progBw, profileWeightKg, progSexEff]);
  // Wave-0 Э0.7: глиф по факту зоны, а не предупреждение перед вердиктом «в норме весовой»
  const ymaxZone = useMemo(() => {
    try {
      const y = parseFloat(state.yMaxCm);
      const bw = state.progBw ? parseFloat(state.progBw) : profileWeightKg ?? null;
      return ymaxZoneOf(y, bw, progSexEff);
    } catch { return 'noData' as const; }
  }, [state.yMaxCm, state.progBw, profileWeightKg, progSexEff]);

  // V5-V1: уход под штангу + приём (белый лист V3/V4 — тяги покрыты, turnover нет)
  const turnoverNote = useMemo(() => {
    try {
      const t = state.turnoverMs ? parseFloat(state.turnoverMs) : null;
      const k = state.catchKneeDeg ? parseFloat(state.catchKneeDeg) : null;
      const y = parseFloat(state.yMaxCm);
      if ((t == null || !Number.isFinite(t)) && (k == null || !Number.isFinite(k)) && !Number.isFinite(y)) return null;
      return turnoverDiag({ yMaxCm: Number.isFinite(y) ? y : null, turnoverMs: t, catchKneeDeg: k, lift: state.barLift });
    } catch { return null; }
  }, [state.turnoverMs, state.catchKneeDeg, state.yMaxCm, state.barLift]);
  // V5-V3: баланс тяг (Tunçel 2025 — низкий Hmax + мощность = маркер успеха)
  const pullBalanceNote = useMemo(() => {
    try {
      const y = parseFloat(state.yMaxCm);
      if (!Number.isFinite(y) || y <= 0) return null;
      const bw = state.progBw ? parseFloat(state.progBw) : profileWeightKg ?? null;
      const norm = ymaxNormForBodyweight(bw, progSexEff);
      if (!norm) return null;
      const w = state.pullPowerW ? parseFloat(state.pullPowerW) : null;
      return pullPowerBalance({ yMaxCm: y, normLo: norm.lo, normHi: norm.hi, secondPullW: w, bwKg: bw });
    } catch { return null; }
  }, [state.yMaxCm, state.progBw, state.pullPowerW, profileWeightKg, progSexEff]);
  // V5-V2: глубокий толчок (Nagao 2026 — catch-back + drive + dip-скорость)
  const jerkDriveNote = useMemo(() => {
    try {
      const cb = state.jerkCatchBackCm ? parseFloat(state.jerkCatchBackCm) : null;
      if ((cb == null || !Number.isFinite(cb)) && !state.jerkDipFast && !state.jerkHipFast) return null;
      return jerkDriveDiag({ catchBackCm: cb, hipFast: state.jerkHipFast || null, dipFast: state.jerkDipFast || null });
    } catch { return null; }
  }, [state.jerkCatchBackCm, state.jerkDipFast, state.jerkHipFast]);
  // V5-V4: баллистик-оговорка лёгким весам LVP (Thompson 2025)
  const ballisticNote = useMemo(() => {
    try {
      const pts = [50, 65, 80, 90].filter((_, i) => {
        const v = [state.lvp50, state.lvp65, state.lvp75, state.lvp90][i];
        return v && Number.isFinite(parseFloat(v)) && parseFloat(v) > 0;
      });
      if (!pts.length) return null;
      return lvpBallisticNote(state.lvpLift, Math.min(...pts));
    } catch { return null; }
  }, [state.lvpLift, state.lvp50, state.lvp65, state.lvp75, state.lvp90]);
  // V5-V5: возрастная шкала (USAW с 2025 — Q-youth / Q-points / Q-masters)
  const ageScaleNote = useMemo(() => {
    try {
      const a = state.progAge ? parseFloat(state.progAge) : null;
      if (a == null || !Number.isFinite(a)) return null;
      return qAgeScale(a);
    } catch { return null; }
  }, [state.progAge]);
  // V5-V7: анти-смешивание волны (Torokhtiy 2025 — рывок/взятие по разным дням)
  const waveMixNote = useMemo(() => {
    try { return mixedWaveNote(weakPoints); } catch { return null; }
  }, [weakPoints]);
  const pullPhase = useMemo(() => {
    try {
      const lift = state.barLift.includes('clean') ? 'clean' : 'snatch';
      return diagnosePullPhaseProfile({
        lift,
        isppRatio,
        imtpStrengthDeficit: imtpResult?.profile === 'strength_deficit',
        vbtLossPct: vbtLoss?.lossPct ?? null,
        imtpExplosiveDeficit: imtpResult?.profile === 'explosive_deficit',
      });
    } catch { return { weakestSubPhase: 'unknown' as const, confidence: 'low' as const, linkWeak: null, text: '' }; }
  }, [state.barLift, isppRatio, imtpResult, vbtLoss]);

  // E2: причина слабой фазы (объём/техника/мобильность/усталость/сила)
  const causeFor = (wp: WLWeakPoint) => {
    try {
      const cov = planAudit.byPhase[wp];
      const perWeek = cov && planAudit.workWeeks > 0 ? cov.sets / planAudit.workWeeks : null;
      return diagnoseTAWeakCause({
        zone: wp,
        factSetsPerWeek: perWeek,
        acwrZone: acwr?.zone ?? null,
        vbtLossPct: vbtLoss?.lossPct ?? null,
        ohsFailed: ohs.failed,
        isppRatio,
        barPathDeviation: state.barPath || null,
        imtpStrengthDeficit: imtpResult?.profile === 'strength_deficit',
        // W7: расхождение заявки и FvR-базы — сигнал сила/техника
        baseDivergenceKg: snatchDiv.divergent ? snatchDiv.diffKg : null,
      });
    } catch { return null; }
  };

  // E3: оборудование и мобильность из профиля — фильтр ранжира (parity BB profileEquipment)
  const profileEquipment = useMemo(() => {
    try {
      const p = JSON.parse(localStorage.getItem('he_profile_v2') || '{}');
      const eq = p?.settings?.training?.equipment ?? p?.training?.equipment;
      if (Array.isArray(eq)) { const c = eq.map((s: any) => String(s)).filter(Boolean); return c.length ? c : undefined; }
      return undefined;
    } catch { return undefined; }
  }, []);
  const profileMobility = useMemo(() => {
    try {
      const p = JSON.parse(localStorage.getItem('he_profile_v2') || '{}');
      const m = p?.settings?.training?.mobilityRestrictions ?? p?.training?.mobilityRestrictions ?? p?.health?.mobilityRestrictions;
      return Array.isArray(m) ? m.map((s: any) => String(s)) : [];
    } catch { return []; }
  }, []);

  // E3: топ-3 коррекции фазы + выбор предпочитаемой (идёт первой в E6)
  const top3For = (wp: WLWeakPoint) => {
    try {
      const c = causeFor(wp);
      return rankCorrectionsForTA(wp, { equipment: profileEquipment, mobilityRestrictions: profileMobility, cause: c?.cause ?? null, seasonPhase });
    } catch { return []; }
  };
  const togglePreferredCorr = (wp: WLWeakPoint, id: string) => {
    setState(s => {
      const cur = { ...(s.preferredCorr || {}) };
      const cxp = { ...(s.preferredComplexProto || {}) };
      if (cur[wp] === id) { delete cur[wp]; delete cxp[wp]; }
      else { cur[wp] = id; delete cxp[wp]; }
      return { ...s, preferredCorr: cur, preferredComplexProto: cxp };
    });
  };
  // PRO-добивка П3: выбор комплекса — injectId идёт первым + доза комплекса
  const togglePreferredComplex = (wp: WLWeakPoint, complexId: string) => {
    try {
      const cx = complexesForWeakPoint(wp).find(c => c.id === complexId);
      if (!cx) return;
      setState(s => {
        const cur = { ...(s.preferredCorr || {}) };
        const cxp = { ...(s.preferredComplexProto || {}) };
        if (cur[wp] === cx.injectId && cxp[wp]) { delete cur[wp]; delete cxp[wp]; }
        else { cur[wp] = cx.injectId; cxp[wp] = { sets: cx.protocol.sets, reps: cx.protocol.reps, pct: cx.protocol.pct }; }
        return { ...s, preferredCorr: cur, preferredComplexProto: cxp };
      });
    } catch { /* noop */ }
  };
  const top3Block = (wp: WLWeakPoint) => {
    const top = top3For(wp);
    if (!top.length) return null;
    const pref = (state.preferredCorr || {})[wp];
    return (
      <div className="wl-card wl-card--compact wl-card--tip wl-mt-6">
        <div className="wl-subhead wl-tone-info wl-mb-4"><Icon name="target" size={13} aria-hidden /> Топ-3 коррекции {pref ? '· выбрана' : '· нажми на звезду — пойдёт первой в план'}</div>
        {top.map(c => {
          const d = planData ? simulateTACorrection(planData, { weakPoint: wp, corrId: c.id, sets: c.protocol.sets, reps: c.protocol.reps }) : null;
          return (
          <div key={c.id} className="wl-row wl-mt-3">
            <button type="button" onClick={() => togglePreferredCorr(wp, c.id)} aria-pressed={pref === c.id} aria-label={`Выбрать ${c.name}`} className="wl-star"><Icon name="star" size={15} aria-hidden /></button>
            <div className="wl-grow wl-note">{c.name} <span className="wl-inline wl-strong wl-tone-info">{c.protocol.sets}×{c.protocol.reps} @{c.protocol.pct}%</span>{d ? <span className="wl-inline"> · Δ {d.summary}</span> : null}</div>
          </div>
          );
        })}
      </div>
    );
  };

  // E6: уровень и спец-блок превью (волна по рабочим неделям плана)
  const taLevel = useMemo(() => {
    try {
      const p: any = planData;
      return p?.inputSnapshot?.level ?? p?.level ?? 'intermediate';
    } catch { return 'intermediate'; }
  }, [planData]);
  // PRO-добивка П2: фаза сезона из даты старта плана (0–21 день → comp)
  const seasonPhase = useMemo(() => {
    try {
      const p: any = planData;
      const cd = p?.inputSnapshot?.competitionDate ?? p?.competitionDate ?? null;
      return seasonPhaseForCompetition(cd || null);
    } catch { return null; }
  }, [planData]);
  const specPreview = useMemo(() => {
    try {
      const wks = Math.max(4, Math.min(8, planAudit.workWeeks || 6));
      return buildTASpecBlock({ weakPoints, level: taLevel, weeks: wks });
    } catch { return null; }
  }, [weakPoints, taLevel, planAudit.workWeeks]);

  // V4: стратегия старта (опенер 92–94% + прыжки + bomb-out; Nature 2024)
  // V4-добой: рывок подтягивается из FvR-базы при пустой ручной заявке (как snatchAttempts)
  const meetBlock = useMemo(() => {
    try {
      const fvrBase = state.fvrLift === 'snatch' ? fvr?.snatchTh ?? null : null;
      const snRaw = state.taSnatchMax ? parseFloat(state.taSnatchMax) : NaN;
      const sn = Number.isFinite(snRaw) && snRaw > 0 ? snRaw : fvrBase;
      const cj = state.taCjMax ? parseFloat(state.taCjMax) : null;
      if ((sn == null || !(sn > 0)) && (cj == null || !(cj > 0))) return null;
      return meetPlan({ snatchMaxKg: sn, cjMaxKg: cj, level: taLevel });
    } catch { return null; }
  }, [state.taSnatchMax, state.taCjMax, state.fvrLift, fvr, taLevel]);

  // E6: инъекция коррекций в сохранённый план (все рабочие недели + спец-блок + откат)
  const handleInjectToPlan = () => {
    const zones = weakPoints.slice(0, 3);
    if (!zones.length) {
      showToast('Выбери 1-3 слабые фазы — нечего вставлять');
      setTimeout(() => showToast(''), 2000);
      return;
    }
    if (!planData) {
      showToast('Нет плана ТА — собери в ТА-конструкторе, потом вставляй коррекции');
      setTimeout(() => showToast(''), 2500);
      return;
    }
    const protocols: Record<string, { sets?: number; reps?: number; pct?: number }> = {};
    for (const wp of zones) {
      try {
        // PRO-добивка П3: доза выбранного комплекса бьёт дозу библиотеки
        const cxp = (state.preferredComplexProto || {})[wp];
        if (cxp && cxp.sets > 0) {
          protocols[wp] = { sets: cxp.sets, reps: cxp.reps, pct: cxp.pct };
          continue;
        }
        const prefId = (state.preferredCorr || {})[wp];
        // C8: доза вставки = доза карточки Коррекции (библиотека), fallback — ранжир
        let libProto: { sets: number; reps: number; pct: number } | null = null;
        try {
          const cause = causeFor(wp)?.cause ?? null;
          libProto = protocolForPreferred(wp, prefId, cause, taLevel, profileMobility, { equipment: profileEquipment, seasonPhase });
        } catch { libProto = null; }
        if (libProto) {
          protocols[wp] = { sets: libProto.sets, reps: libProto.reps, pct: libProto.pct };
        } else {
          const t = top3For(wp);
          const pick = (prefId && t.find(c => c.id === prefId)) || t[0];
          if (pick) protocols[wp] = { sets: pick.protocol.sets, reps: pick.protocol.reps, pct: pick.protocol.pct };
        }
      } catch { /* noop */ }
    }
    const weekIdxs = (planData.weeksData || []).map((_: any, i: number) => i);
    let r;
    try {
      r = injectTAWeakPoints(planData, zones, {
        weekIdxs,
        preferredCorr: state.preferredCorr || {},
        protocols,
        targetSetsByWeek: specPreview ? specPreview.weeks.map(w => w.targetSets) : undefined,
        dayMap: specPreview ? specPreview.dayMap : undefined,
      });
    } catch {
      showToast('Ошибка инъекции — план не тронут');
      setTimeout(() => showToast(''), 2500);
      return;
    }
    if (!r.injected) {
      showToast(`Не вставлено (бюджет-скип: ${r.skippedBudget}, дубли: ${r.skippedDup})`, 'warn');
      setTimeout(() => showToast(''), 3000);
      setState(s => ({ ...s, lastInjectNotes: r.notes || [] }));
      return;
    }
    try { snapshotTAPlanForInject(); } catch { /* noop */ }
    try {
      r.plan.rationale = [...(r.plan.rationale || []), ...(specPreview ? specPreview.rationale : [])];
      const raw = localStorage.getItem('he_strength_sport_plan_v1');
      const j = raw ? JSON.parse(raw) : null;
      const out = j && j.weeksData ? r.plan : { ...(j || {}), plan: r.plan };
      localStorage.setItem('he_strength_sport_plan_v1', JSON.stringify(out));
    } catch {
      showToast('Не влезло в хранилище — очисти старые планы');
      setTimeout(() => showToast(''), 2500);
      return;
    }
    setHasInjectPrev(true);
    setPlanNonce(n => n + 1);
    setState(s => ({ ...s, lastInjectNotes: r.notes || [] }));
    showToast(`Вставлено коррекций: ${r.injected} (нед: ${r.plan.weeksData.length}, скип-бюджет: ${r.skippedBudget}, дубли: ${r.skippedDup})`);
    setTimeout(() => showToast(''), 3000);
    try {
      window.dispatchEvent(new CustomEvent('planning-track-open', { detail: 'strength' } as any));
      localStorage.setItem('he_training_planning_track', 'strength');
      localStorage.setItem('he_strength_sport_mode', 'weightlifting');
    } catch { /* noop */ }
  };

  const handleRollbackInject = () => {
    // V6-B2: был ли снапшот до попытки (stale = план пересобран после инъекции)
    let hadPrev = false;
    try { hadPrev = hasTAPlanPrev(); } catch { /* noop */ }
    try {
      if (!rollbackTAPlanInject()) {
        setHasInjectPrev(false);
        showToast(hadPrev ? 'План пересобран после инъекции — откат недоступен' : 'Снапшота нет — откатывать нечего');
        setTimeout(() => showToast(''), 2500);
        return;
      }
    } catch { /* noop */ }
    setHasInjectPrev(false);
    setPlanNonce(n => n + 1);
    showToast('План восстановлен до инъекции');
    setTimeout(() => showToast(''), 2500);
  };

  // E15: календарь спец-блока (.ics)
  const handleExportIcs = () => {
    if (!specPreview || !specPreview.weeks.length) {
      showToast('Выбери слабые фазы — календарь строить не из чего');
      setTimeout(() => showToast(''), 2000);
      return;
    }
    const ics = buildTAIcs(specPreview);
    if (!ics) {
      showToast('Календарь не построен');
      setTimeout(() => showToast(''), 2000);
      return;
    }
    saveTextFileApk(`ta-spec-${localIsoDate()}.ics`, ics, 'text/calendar;charset=utf-8')
      .then((o) => {
        showToast(
          o === 'failed'
            ? 'ICS календарь не сохранён'
            : `${shareOutcomeLabel(o)} · ICS календарь (${specPreview.totalWeeks} нед)`,
          o === 'failed' ? 'warn' : 'ok',
        );
        setTimeout(() => showToast(''), 2000);
      })
      .catch(() => {
        showToast('ICS календарь не сохранён', 'warn');
        setTimeout(() => showToast(''), 2000);
      });
  };

  // E16: годовой синк (overlay своим ключом, чужой annual не трогаем)
  const handleAnnualSync = () => {
    if (!specPreview || !specPreview.weeks.length) {
      showToast('Выбери слабые фазы — синкать нечего');
      setTimeout(() => showToast(''), 2000);
      return;
    }
    const start = parseInt(state.annualStartWeek, 10);
    const startWeek = Number.isFinite(start) && start >= 1 && start <= 52 ? start : 1;
    // V7-C: явный конец года (иначе длина спец-блока); хвост — «поддержание фаз»
    const endRaw = parseInt(state.annualEndWeek, 10);
    const totalYearWeeks = Number.isFinite(endRaw) && endRaw > startWeek
      ? Math.min(52 - startWeek + 1, endRaw - startWeek + 1)
      : undefined;
    const weeks = buildTAAnnualOverlay(specPreview, { startWeek, ...(totalYearWeeks != null ? { totalYearWeeks } : {}) });
    if (!weeks || !saveTAAnnualOverlay(weeks, startWeek)) {
      showToast('Годовой синк не записан');
      setTimeout(() => showToast(''), 2000);
      return;
    }
    showToast(`Оверлей ТА сохранён локально: нед ${startWeek}–${startWeek + weeks.length - 1} · he_ta_annual_sync_v1. Годовой план из циклов читает его: фокус-недели попадут в блоки года при сборке.`);
    setTimeout(() => showToast(''), 2500);
  };

  const applyToConstructor = () => {
    if (weakPoints.length === 0) {
      showToast('Слабые фазы не выбраны — нечего применять');
      setTimeout(() => showToast(''), 2500);
      return;
    }
    // Include numeric biomech + scoring metadata for builder
    const biomechDetails = weakPoints.map(wp => diagnoseTAWeakPoint(wp)).filter(Boolean);
    applyToPlanner({
      kind: 'weakpoints',
      label: `ТА диагностика: ${weakPoints.join(', ')}`,
      data: {
        groups: weakPoints,
        plWeakPoints: weakPoints.map(wp => ({ lift: wp.split('_')[0], weakPoint: wp })),
        wlWeakPoints: weakPoints,
        barPath: state.barPath,
        vbt: state.vbtVel || state.vbtBest,
        // VBT для ТА-конструктора числами (строка vbt выше — legacy, не убирать):
        // скаляр режет объём/RIR, история {all:[best,last]} идёт в EWMA-гейты билда.
        ...(vbtLoss && vbtLoss.lossPct > 0 ? { velocityLossPct: vbtLoss.lossPct } : {}),
        ...(parseFloat(state.vbtBest) > 0 && parseFloat(state.vbtLast) > 0
          ? { velocityHistory: { all: [parseFloat(state.vbtBest), parseFloat(state.vbtLast)] } }
          : {}),
        score, level, verification: scoring.verification,
        biomech: biomechDetails,
        ohs: { totalScore: ohs.totalScore, failed: ohs.failed },
        asymmetry: asymmetry?.diff ?? null,
        fvr: fvr ? { snatchTh: fvr.snatchTh, Pmax: fvr.Pmax } : null,
        // E5/E6: спец-блок + предпочитаемые + причины (конструктор игнорирует неизвестные — safe)
        taSpecBlock: specPreview,
        taPreferredCorr: state.preferredCorr || {},
        taWeakCauses: Object.fromEntries(weakPoints.map(wp => { try { return [wp, causeFor(wp)?.cause ?? null]; } catch { return [wp, null]; } })),
        // C9: детальные строки коррекции (имя + доза + кью + источник) — в rationale конструктора
        // PRO-добивка П4: + строки праймеров разминки (в инъекцию штанги не идут — только текст)
        taCorrectiveDetail: weakPoints.flatMap(wp => {
          try {
            const causeMap: Record<string, string> = {};
            try { causeMap[wp] = causeFor(wp)?.cause ?? ''; } catch { causeMap[wp] = ''; }
            return correctiveExportLines(wp, (causeMap[wp] || null) as any, taLevel, profileMobility, { equipment: profileEquipment, seasonPhase });
          } catch { return []; }
        }).slice(0, 9).concat(weakPoints.flatMap(wp => {
          // Д3: топ-1 комплекс фазы — в выдачу строкой (объём плана не трогает)
          try {
            let cause: string | null = null;
            try { cause = causeFor(wp)?.cause ?? null; } catch { cause = null; }
            return complexExportLines(wp, cause as any).slice(0, 1);
          } catch { return []; }
        })).concat(weakPoints.flatMap(wp => {
          try {
            return primersForWeakPoint(wp).slice(0, 2).map(p => `Разминка ${WL_WEAKPOINT_LABELS[wp] || wp}: ${p.nameRu} ${p.dose} · ${p.cue}`);
          } catch { return []; }
        }).slice(0, 6)),
        // V5-A: попытки + Sinclair (информационно для конструктора/дневника)
        ...(snatchAttempts || cjAttempts ? { taAttempts: { ...(snatchAttempts ? { snatch: snatchAttempts.attempts } : {}), ...(cjAttempts ? { cj: cjAttempts.attempts } : {}) } } : {}),
        ...(progCalc && progCalc.sinclair != null ? { taSinclair: { total: progCalc.total, value: progCalc.sinclair, cycle: progCalc.cycle, q: progCalc.q ?? null, qm: progCalc.qm ?? null } } : {}),
      } as any,
      source: 'intellectual',
    });
    showToast(`Применено в ТА-конструктор: ${weakPoints.map(w => WL_WEAKPOINT_LABELS[w] || w).join(', ')} (score ${score})`);
    setTimeout(() => showToast(''), 3000);
    try {
      window.dispatchEvent(new CustomEvent('planning-track-open', { detail: 'strength' } as any));
      localStorage.setItem('he_training_planning_track', 'strength');
      localStorage.setItem('he_strength_sport_mode', 'weightlifting');
    } catch {}
  };


  // E9: размах/плечи → профиль (рост остаётся вводом хаба)
  const applyAnthroToProfile = () => {
    try {
      const raw = localStorage.getItem('he_profile_v2');
      const p = raw ? JSON.parse(raw) : {};
      const personal = p.personal ?? p.settings?.personal ?? {};
      const span = parseFloat(state.anthroArmSpan), sho = parseFloat(state.anthroShoulder);
      if (Number.isFinite(span) && span > 0) personal.armSpanCm = span;
      if (Number.isFinite(sho) && sho > 0) personal.shoulderWidthCm = sho;
      if (p.personal) p.personal = personal;
      else if (p.settings?.personal) p.settings.personal = personal;
      else p.personal = personal;
      localStorage.setItem('he_profile_v2', JSON.stringify(p));
      try { window.dispatchEvent(new CustomEvent('profile-updated')); } catch {}
      showToast('Размах/плечи → профиль');
      setTimeout(() => showToast(''), 2000);
    } catch {
      // Wave-0 Э0.4: был пустой catch — пользователь не видел, что запись в профиль не вышла
      showToast('Не записано в профиль — хранилище переполнено', 'warn');
      setTimeout(() => showToast(''), 3000);
    }
  };

  const applyMobilityToProfile = () => {
    const restrictions: string[] = [];
    if (!state.ohsHeelsFlat) restrictions.push('ankle');
    if (state.ohsKneeValgus) restrictions.push('hip');
    if (!state.ohsHipBelowParallel) restrictions.push('hip');
    if (!state.ohsTrunkUpright) restrictions.push('hip');
    if (!state.ohsArmsOverMidfoot) restrictions.push('shoulder');
    if (!state.ohsLumbarNeutral) restrictions.push('lower_back');
    if (ktw.worseCm != null && ktw.worseCm < 12) restrictions.push('ankle');
    if (state.ankleDeg && Number.isFinite(parseFloat(state.ankleDeg)) && parseFloat(state.ankleDeg) < 35) restrictions.push('ankle');
    const uniq = [...new Set(restrictions)];
    try {
      const raw = localStorage.getItem('he_profile_v2');
      const p = raw ? JSON.parse(raw) : {};
      p.health = p.health || {};
      p.health.mobilityRestrictions = uniq;
      p.training = p.training || {};
      (p.training as any).mobilityRestrictions = uniq;
      p.settings = p.settings || {};
      p.settings.training = p.settings.training || {};
      p.settings.training.mobilityRestrictions = uniq;
      localStorage.setItem('he_profile_v2', JSON.stringify(p));
      try { window.dispatchEvent(new CustomEvent('profile-updated')); } catch {}
      showToast(`Мобильность ${uniq.join(', ') || 'OK'} → профиль (учтётся в ТА-плане)`);
      setTimeout(() => showToast(''), 2500);
    } catch {
      // Wave-0 Э0.4: был пустой catch при обещании «учтётся в ТА-плане»
      showToast('Ограничения НЕ записаны в профиль — они не учтутся в плане', 'warn');
      setTimeout(() => showToast(''), 3500);
    }
  };

  // E14: обогащённый снапshot (причины + биомеханика + топ-3 + попытки)
  const exportSnap = () => {
    const base = { weakPoints, score, level, verification: scoring.verification, barPath: state.barPath || null, vbt: state.vbtVel || state.vbtBest || null, ohs: { totalScore: ohs.totalScore, failed: ohs.failed }, asymmetryPct: asymmetry?.diff ?? null, fvr: fvr ? { snatchTh: fvr.snatchTh, Pmax: fvr.Pmax } : null, findings: scoring.findings.map(f => f.text) } as any;
    try {
      base.sex = profileSex;
      base.causes = Object.fromEntries(weakPoints.map(wp => { try { return [wp, causeFor(wp)?.cause ?? '']; } catch { return [wp, '']; } }));
      base.biomech = weakPoints.map(wp => {
        try {
          const b = diagnoseTAWeakPoint(wp);
          if (!b) return null;
          return { weakPoint: wp, label: b.label, joint: b.joint, angleRange: `${b.angleRangeDeg[0]}-${b.angleRangeDeg[1]}°`, weakMuscles: b.weakMuscles.join(', '), reason: b.biomechanicalReason };
        } catch { return null; }
      }).filter(Boolean);
      base.corrections = weakPoints.flatMap(wp => {
        try {
          const pref = (state.preferredCorr || {})[wp];
          const top = top3For(wp);
          const ordered = pref ? [...top.filter(c => c.id === pref), ...top.filter(c => c.id !== pref)] : top;
          return ordered.map(c => { const lib = correctiveById(c.id); return { weakPoint: wp, corrId: c.id, name: c.name, protocol: `${c.protocol.sets}×${c.protocol.reps} @${c.protocol.pct}%`, ...(lib ? { cue: lib.cues[0] || '', source: lib.source } : {}) }; });
        } catch { return []; }
      });
      try {
        const causeMap: Record<string, string> = {};
        for (const wp of weakPoints) { try { causeMap[wp] = causeFor(wp)?.cause ?? ''; } catch { causeMap[wp] = ''; } }
        base.correctiveDetail = weakPoints.flatMap(wp => { try { return correctiveExportLines(wp, (causeMap[wp] || null) as any, taLevel, profileMobility, { equipment: profileEquipment, seasonPhase }); } catch { return []; } })
          .concat(weakPoints.flatMap(wp => { try { return complexExportLines(wp, (causeMap[wp] || null) as any).slice(0, 1); } catch { return []; } }))
          .concat(weakPoints.flatMap(wp => { try { return primersForWeakPoint(wp).slice(0, 2).map(p => `Разминка ${WL_WEAKPOINT_LABELS[wp] || wp}: ${p.nameRu} ${p.dose} · ${p.cue}`); } catch { return []; } }));
      } catch { /* noop */ }
      if (snatchAttempts || cjAttempts) base.attempts = { ...(snatchAttempts ? { snatch: snatchAttempts.attempts } : {}), ...(cjAttempts ? { cj: cjAttempts.attempts } : {}) };
      // V4-B/V6-B1: ноты последней инъекции + Sinclair прогресса (ноты персистятся в WLState)
      const injectNotes = Array.isArray(state.lastInjectNotes) ? state.lastInjectNotes : [];
      if (injectNotes.length) base.injectionNotes = [...injectNotes];
      // W5: заметки хаба в экспорт (доминантность + OHS риск-рамка + дисклеймер)
      const hubNotes: string[] = ['Взятие — force-доминантно (Arauz 2025)', 'OHS: скрининг, не диагноз'];
      try {
        if (ohsRiskRank) {
          const parts: string[] = [];
          if (ohsRiskRank.high.length) parts.push(`высокий риск: ${ohsRiskRank.high.join(', ')}`);
          if (ohsRiskRank.med.length) parts.push(`средний риск: ${ohsRiskRank.med.join(', ')}`);
          if (ohsRiskRank.low.length) parts.push(`низкий риск: ${ohsRiskRank.low.join(', ')}`);
          if (parts.length) hubNotes.push(`OHS риск: ${parts.join(' · ')}`);
        }
      } catch { /* noop */ }
      // W4: качество съёмки в экспорт
      try {
        if (videoQuality.flag !== 'unknown') hubNotes.push(`Видео ${videoQuality.flag}: ${videoQuality.reason}`);
      } catch { /* noop */ }
      // W7: расхождение базы и силовые лучшие в экспорт
      try {
        if (snatchDiv.divergent && snatchDiv.text) hubNotes.push(`Кросс-чек: ${snatchDiv.text}`);
        const bests: string[] = [];
        if (state.taPullBest) bests.push(`тяга ${state.taPullBest}`);
        if (state.taSquat3) bests.push(`присед3 ${state.taSquat3}`);
        if (state.taOhpBest) bests.push(`жим ${state.taOhpBest}`);
        if (bests.length) hubNotes.push(`Силовые: ${bests.join(' · ')}`);
      } catch { /* noop */ }
      // W8: голеностоп L/R в экспорт
      try {
        if (ktw.text) hubNotes.push(`Голеностоп: ${ktw.text}`);
      } catch { /* noop */ }
      // V4: индивидуальный MVT + оценка в экспорт
      try {
        if (mvtLive && mvtLive.valid) {
          hubNotes.push(`MVT индивид.: ${mvtLive.mvt} м/с (r² ${mvtLive.r2})${mvtEst ? ` · ${mvtEst.note}` : ''}`);
        }
        if (mvtHonest?.post) hubNotes.push(`MVT posterior: ${mvtHonest.post.note}`);
        else if (mvtHonest?.shr) hubNotes.push(`MVT честный: ${mvtHonest.shr.note}`);
        if (mvtHonest?.shake === false) hubNotes.push('Сдвиг скорости в пределах шума ±0.06 м/с — не прогресс');
      } catch { /* noop */ }
      // V4 PRO-v4: PCI + IFP/импульс + ACL + стратегия + нормы + выносливость
      try {
        if (pciBlock.pci) hubNotes.push(`PCI: ${pciBlock.pci.text}`);
        if (pciBlock.persist.persisting && pciBlock.persist.text) hubNotes.push(`Персист: ${pciBlock.persist.text}`);
        if (imtpResult?.ifpRatio != null) hubNotes.push(`IFP/IMTP ${imtpResult.ifpRatio} (сила с пола)`);
        if (imtpResult?.hasImpulse) hubNotes.push('Импульс 0–200мс записан (переносим между девайсами)');
        if (impulseNote) hubNotes.push(impulseNote);
        if (imtpResult?.chainNote) hubNotes.push(imtpResult.chainNote);
        if (aclGuard) hubNotes.push(`Dip-ACL: ${aclGuard.text}`);
        if (meetBlock) hubNotes.push(`Старт: рывок ${meetBlock.snatchOpener}, взятие ${meetBlock.cjOpener}`);
        if (ymaxNote) hubNotes.push(ymaxNote);
        // V5: turnover/catch + баланс тяг + глубокий толчок + LVP-баллистика + возраст + re-screen + PCI-честность + анти-смешивание
        try {
          if (turnoverNote) hubNotes.push(`Turnover: ${turnoverNote.text}`);
          if (pullBalanceNote) hubNotes.push(`Баланс тяг: ${pullBalanceNote}`);
          if (jerkDriveNote) hubNotes.push(`Толчок-drive: ${jerkDriveNote}`);
          if (ballisticNote) hubNotes.push(ballisticNote);
          if (ageScaleNote) hubNotes.push(ageScaleNote.note);
          if (phaseTrend) hubNotes.push(phaseTrend.text);
          try {
            if (powerTrend) hubNotes.push(powerTrend.text);
          } catch { /* noop */ }
          if (pciBlock.roughN > 0) hubNotes.push(`PCI честный: rough-съёмки вне расчёта (${pciBlock.roughN})`);
          if (waveMixNote) hubNotes.push(waveMixNote);
        } catch { /* noop */ }
        if (endurBlock) hubNotes.push(endurBlock.text);
        if (femVerdict) hubNotes.push(femVerdict);
        if (retestNote) hubNotes.push(retestNote);
        if (velFlag) hubNotes.push(`Метрика скорости: ${velFlag}`);
      } catch { /* noop */ }
      base.notes = hubNotes;
      if (progCalc && progCalc.sinclair != null) base.sinclair = { total: progCalc.total, coeff: progCalc.coeff, value: progCalc.sinclair, cycle: progCalc.cycle, qm: progCalc.qm ?? null };
      if (progCalc && progCalc.q != null) hubNotes.push(`Q-points ${progCalc.q} (USAW Best Lifter с 2025)`);
      if (progCalc && progCalc.qm != null) hubNotes.push(`Q-masters ${progCalc.qm} (Q-points × возрастной коэффициент, IMWA с 2025)`);
    } catch { /* noop — базовый снап */ }
    return base;
  };

  // АПК: downloadWLHtml/downloadWLCsv кладут Blob в <a download> и в Capacitor WebView
  // файл уходит в никуда (см. core/apk-share.ts) — идём через saveTextFileApk/saveCsvApk.
  // Имя файла — по канону дат (localIsoDate), раньше был UTC-срез (вечером — вчера).
  const handleExport = async () => {
    try {
      const html = buildWLDiagnosticsHtml(exportSnap());
      const o = await saveTextFileApk(`ta-diagnostics-${localIsoDate()}.html`, html, 'text/html;charset=utf-8');
      showToast(shareOutcomeLabel(o), o === 'failed' ? 'warn' : 'ok');
      setTimeout(() => showToast(''), 2000);
    } catch { showToast('HTML не собран', 'warn'); setTimeout(() => showToast(''), 2000); }
  };
  const handleExportCsv = async () => {
    try {
      const o = await saveCsvApk(`ta-diagnostics-${localIsoDate()}.csv`, buildWLCsv(exportSnap()));
      showToast(shareOutcomeLabel(o), o === 'failed' ? 'warn' : 'ok');
      setTimeout(() => showToast(''), 2000);
    } catch { showToast('CSV не собран', 'warn'); setTimeout(() => showToast(''), 2000); }
  };

  // V4-C: печать сводки (то же HTML, что в экспорте; W6: APK-шапка со скором)
  const handlePrint = async () => {
    try {
      // АПК: window.open().print() в Capacitor WebView не работает (см. core/apk-share.ts) —
      // printHtmlApk на native сохраняет .html в Documents + Share, на web — окно печати.
      const o = await printHtmlApk(
        buildWLDiagnosticsHtml(exportSnap(), { apkHeader: true }),
        `ta-diagnostics-${localIsoDate()}.html`,
      );
      showToast(shareOutcomeLabel(o), o === 'failed' ? 'warn' : 'ok');
      setTimeout(() => showToast(''), 2500);
    } catch {
      showToast('Печать недоступна — скачай HTML');
      setTimeout(() => showToast(''), 2500);
    }
  };

  // W4: флаг качества съёмки (Shah 2026 — перспектива меняет xLoop)
  const videoQuality = useMemo(() => {
    try {
      const h = state.videoHeightM ? parseFloat(state.videoHeightM) : null;
      const d = state.videoDistM ? parseFloat(state.videoDistM) : null;
      return videoQualityForCapture({ heightM: h, distM: d, side: state.videoSide || null, device: state.videoDevice || null });
    } catch { return { flag: 'unknown' as const, reason: '' }; }
  }, [state.videoHeightM, state.videoDistM, state.videoSide, state.videoDevice]);

  // Lifter limiter suggestions for selected phase (top 2)
  const limiterForPhase = useMemo(() => {
    const wp = weakPoints[0];
    if (!wp) return [];
    // Map WL phase → limiter category: off_floor → start_specific, mid → speed_strength, catch → stabilization, overhead→ stabilization
    let cat = 'speed_strength';
    if (wp.includes('off_floor') || wp.includes('pull_start')) cat = 'start_specific';
    else if (wp.includes('catch') || wp.includes('overhead')) cat = 'stabilization';
    else if (wp.includes('mid')) cat = 'speed_strength';
    const opts = LIMITER_OPTIONS.filter(o => o.category === cat as any).slice(0, 2);
    return opts;
  }, [weakPoints]);

  return (
    <div className="wl-lab train-wldiag">
      {/* Header */}
      <header className="wl-hero">
        <div className="wl-hero-top">
          <div className="wl-hero-icon" aria-hidden="true"><Icon name="kettlebell" size={22} aria-hidden /></div>
          <div className="wl-hero-copy">
            <div className="wl-eyebrow">Тяжёлая атлетика · хаб движения PRO</div>
            <div className="wl-title" role="heading" aria-level={3}>{dgT('ТА-диагностика — хаб движения PRO', 'Weightlifting diagnostics — movement PRO hub')}</div>
            <p className="wl-desc">Рывок 5 фаз + взятие 3 + толчок 3 + база 5 × числовые углы + bar path PRO (Vorobyev типы, SRD) + VBT пиковые зоны + FvR2 + OHS 6 + траектория/углы вручную.</p>
          </div>
          <div className="wl-hero-side">
            <div className="wl-score">
              <div className="wl-score-ring" data-level={level}>{score}</div>
              <div className="wl-score-sub wl-score-level" data-level={level}>{level === 'ok' ? 'ОК' : level === 'warn' ? 'WARN' : 'CRITICAL'} · v{scoring.verification}</div>
            </div>
          </div>
        </div>
        <div className="wl-chips wl-hero-chips" aria-label="Сводка ТА-диагностики">
          <span className={`wl-chip ${acwr?.zone === 'dangerous' ? 'wl-chip--danger' : acwr?.zone === 'caution' ? 'wl-chip--warn' : acwr ? 'wl-chip--ok' : ''}`}>ACWR {acwr ? acwr.ratio.toFixed(2) : '—'} {acwr ? <span className="wl-dot" data-tone={acwr.zone === 'dangerous' ? 'danger' : acwr.zone === 'caution' ? 'warn' : 'ok'} aria-hidden="true" /> : ''}</span>
          <span className={`wl-chip ${weakPoints.length ? 'wl-chip--accent' : ''}`}>{weakPoints.length ? ruCount(weakPoints.length, ['слабая фаза', 'слабые фазы', 'слабых фаз']) : 'баланс'}</span>
          <span className={`wl-chip ${state.barPath ? 'wl-chip--warn' : ''}`}>{state.barPath ? BAR_PATH_LABELS[state.barPath as BarPathDeviation] : 'bar path —'}</span>
          <span className={`wl-chip ${vbtZone ? 'wl-chip--ok' : ''}`}>{vbtZone ? `VBT ${vbtZone}` : 'VBT —'}</span>
          <span className={`wl-chip ${ohs.level === 'ok' ? 'wl-chip--ok' : 'wl-chip--danger'}`}>OHS {ohs.totalScore}/6</span>
          {scoring.floors.length > 0 && <span className="wl-chip wl-chip--danger">floor: {scoring.floors[0]}</span>}
        </div>
        {diaryWeaks.length > 0 && <div className="wl-hero-line"><Icon name="notebook" size={14} aria-hidden /> Дневник группы: {diaryWeaks.map(w => `${w.label} ${w.deltaPct}%`).join(', ')}</div>}
        {diaryPhases.length > 0 && <div className="wl-hero-line"><Icon name="notebook" size={14} aria-hidden /> Дневник фазы (reps≤2 → max moment, 3-5 → mid): {diaryPhases.map(wp => WL_WEAKPOINT_LABELS[wp as WLWeakPoint] || wp).join(' · ')} <span>(phaseForReps)</span></div>}
        <div className="wl-callout wl-hero-hint"><span>Выбери слабые фазы (числовые углы + биомеханика) + bar path с метриками (SRD 4/6см) + VBT/FvR2 → получи RSS-скор, verification и точечные коррекции. Кнопка <b>«Применить в ТА-конструктор»</b> отправит фазы с biomech в планировщик (mode:weightlifting).</span></div>
        {limiterForPhase.length > 0 && <div className="wl-callout wl-callout--accent"><span><Icon name="info" size={14} aria-hidden /> Лимитеры для {WL_WEAKPOINT_LABELS[weakPoints[0]]}: {limiterForPhase.map(o => `${o.label} (${o.method.slice(0, 40)}…)`).join(' · ')}</span></div>}
        {toast && <div className={`wl-callout wl-toast ${toastTone === 'warn' ? 'wl-callout--warn' : 'wl-callout--ok'}`} role="status"><span>{toast}</span></div>}
      </header>

      {/* Tabs */}
      <div className="wl-tabs" role="group" aria-label={dgT('Модули ТА-диагностики', 'Weightlifting diagnostic modules')}>
        {TAB_DEFS.map(t => (
          <button type="button" key={t.id} data-wl="tab" onClick={() => setTab(t.id as any)} aria-pressed={tab === t.id} className={`wl-tab ${tab === t.id ? 'is-active' : ''}`}>
            <Icon name={t.icon} size={16} aria-hidden /> {dgLocale === 'en' ? WL_TAB_EN[t.id] ?? t.label : t.label}
          </button>
        ))}
      </div>

      <div className="wl-actionbar wl-applybar">
        <div className="wl-actionbar-grow wl-applybar-copy">
          <div className="wl-kicker">Мост в конструктор</div>
          <p className="wl-applybar-hint">Выбранные фазы, причины и коррекции уходят в ТА-конструктор (weightlifting).</p>
        </div>
        <button type="button" data-wl="apply" onClick={applyToConstructor} className="wl-btn wl-btn--primary wl-apply-btn">→ Применить в ТА-конструктор</button>
      </div>

      <section className="wl-panel" aria-label={`Модуль: ${WL_TAB_PANEL_META[tab].title}`}>
        <div className="wl-panel-head">
          <div className="wl-panel-head-copy">
            <div className="wl-kicker">{WL_TAB_PANEL_META[tab].kicker}</div>
            <div className="wl-panel-title" role="heading" aria-level={4}>{WL_TAB_PANEL_META[tab].title}</div>
            <p className="wl-panel-hint">{WL_TAB_PANEL_META[tab].hint}</p>
          </div>
        </div>
        {tab === 'snatch' && (
          <div className="wl-tab-body">
            <div className="wl-section-title">Рывок — 5 фаз (числовые углы + биомеханика)</div>
            <div className="wl-row wl-mb-8">
              {(['snatch_off_floor', 'snatch_mid', 'snatch_pull_under', 'snatch_catch', 'snatch_overhead'] as WLWeakPoint[]).map(wp => (
                <button type="button" key={wp} data-wl="weak" onClick={() => toggleWeak('snatch', wp)} aria-pressed={state.snatchWeak.includes(wp)} className="wl-pill">{WL_WEAKPOINT_LABELS[wp]}</button>
              ))}
            </div>
            {state.snatchWeak.map(wp => {
              const bio = diagnoseTAWeakPoint(wp);
              return (
                <div key={wp} className="wl-card wl-mb-6">
                  <div className="wl-subhead">{WL_WEAKPOINT_LABELS[wp]} <span className="wl-inline">· {bio?.joint} {bio?.angleRangeDeg[0]}-{bio?.angleRangeDeg[1]}° · {bio?.keyJoint}</span></div>
                  <div className="wl-note">{bio?.weakMuscles.join(', ')} {bio?.references.join(' · ') ? `· ${bio?.references.join(', ')}` : ''}</div>
                  <div className="wl-note wl-mt-4">{bio?.biomechanicalReason}</div>
                  <div className="wl-note wl-tone-info wl-mt-4">{(WL_WEAKPOINT_CORRECTION[wp] || []).join(' · ')} {bio?.loadCues ? `· ${bio?.loadCues}` : ''}</div>
                  {(() => { const c = causeFor(wp); return c ? <div className="wl-note wl-tone-warn wl-mt-4"><Icon name="search" size={13} aria-hidden /> Причина: {TA_WEAK_CAUSE_LABELS[c.cause]} ({c.confidence}) — {c.text}</div> : null; })()}
                  {top3Block(wp)}
                </div>
              );
            })}
            <div className="wl-card wl-mt-8">
              <div className="wl-subhead">Bar path — рывок (Vorobyev типы + метрики)</div>
              <div className="wl-row wl-mt-6">
                <PopupSelect label="Движение" value={state.barLift} onChange={v => setState(s => ({ ...s, barLift: v }))} options={[
                  { id: 'snatch', label: 'Рывок' }, { id: 'clean', label: 'Взятие' }, { id: 'jerk', label: 'Толчок' }, { id: 'squat', label: 'Присед' },
                ]} />
                <PopupSelect label="Отклонение" value={state.barPath} onChange={v => setState(s => ({ ...s, barPath: v as any }))} options={[
                  { id: '', label: '— нет отклонения' },
                  { id: 'forward', label: 'Уход вперёд' }, { id: 'backward', label: 'Уход назад' }, { id: 'loop', label: 'Петля' },
                  { id: 'early_pull', label: 'Ранняя тяга' }, { id: 'soft_lockout', label: 'Мягкий замок' },
                ]} />
                <input data-wl="num" placeholder="xLoop см" value={state.xLoopCm} onChange={e => setState(s => ({ ...s, xLoopCm: e.target.value }))} className="wl-input wl-input--narrow" />
                <input data-wl="num" placeholder="vmax м/с" value={state.peakVelMs} onChange={e => setState(s => ({ ...s, peakVelMs: e.target.value }))} className="wl-input wl-input--narrow" />
              </div>
              {barPathDiag?.weak && <div className="wl-note wl-tone-warn wl-mt-6">→ {WL_WEAKPOINT_LABELS[barPathDiag.weak]} · {barPathDiag.corrections.join(' · ')}</div>}
              {barMetricsDiag && <div className={`wl-note wl-mt-4 ${(barMetricsDiag.severity === 'ok' ? 'wl-tone-ok' : (barMetricsDiag.severity === 'warn' ? 'wl-tone-warn' : 'wl-tone-danger'))}`}>{barMetricsDiag.text} {barMetrics?.xLoop ? `(SRD ${isRealChange(barMetrics.xLoop) ? 'реально' : 'в пределах шума'})` : ''}</div>}
              {(() => {
                try {
                  if (!barMetricsDiag || barMetricsDiag.severity === 'ok') return null;
                  const t = tagsForBarMetrics(barMetrics?.xLoop ?? null, state.barLift);
                  if (!t.tags.length) return null;
                  const names = t.tags.flatMap(tag => correctivesByError(tag).slice(0, 2).map(e => e.nameRu));
                  const uniq = [...new Set(names)].slice(0, 3);
                  if (!uniq.length) return null;
                  return (
                    <div data-wl="corrective-snatch" className="wl-card wl-card--tip wl-note wl-mt-6">
                      <Icon name="target" size={13} aria-hidden /> Петля → ошибка: {t.tags.map(tag => TA_ERROR_TAG_RU[tag]).join(' · ')} → гасится: {uniq.join(' · ')}
                      <button type="button" onClick={() => setTab('correction')} className="wl-btn wl-btn--info wl-btn--block wl-mt-6">→ Открыть Коррекцию</button>
                    </div>
                  );
                } catch { return null; }
              })()}
              {barMetrics && (() => {
                const liftKey = ((state.barLift as string) || 'snatch') as keyof typeof TA_PEAK_VELOCITY_ZONES;
                const hasZone = Boolean(TA_PEAK_VELOCITY_ZONES[liftKey] ?? TA_PEAK_VELOCITY_ZONES.snatch);
                return (
                  <div className="wl-note wl-mt-4">
                    Метрика: xLoop {videoQuality.flag === 'rough' ? '≈' : ''}{barMetrics.xLoop}см yMax {barMetrics.yMax}см vmax {barMetrics.vMax} м/с{' '}
                    {hasZone ? `· зона ${taZoneForVelocity(barMetrics.vMax, liftKey as any)}` : ''}
                  </div>
                );
              })()}
              {ymaxNote && <div data-wl="ymax-norm" data-wl-zone={ymaxZone} className="wl-note wl-mt-4">{ymaxZone === 'ok' ? <Icon name="ruler" size={13} aria-hidden /> : <Icon name="alertTriangle" size={13} aria-hidden />} {ymaxNote}</div>}
              <div className="wl-grid wl-grid--auto-fit wl-mt-6">
                <label className="wl-field">Уход, мс<br /><input data-wl="turnover" value={state.turnoverMs} onChange={e => setState(s => ({ ...s, turnoverMs: e.target.value }))} placeholder="420" className="wl-mt-4 wl-input" /></label>
                <label className="wl-field">Сед, колено °<br /><input data-wl="turnover" value={state.catchKneeDeg} onChange={e => setState(s => ({ ...s, catchKneeDeg: e.target.value }))} placeholder="75" className="wl-mt-4 wl-input" /></label>
                <label className="wl-field">Мощн. 2-й тяги, Вт<br /><input data-wl="turnover" value={state.pullPowerW} onChange={e => setState(s => ({ ...s, pullPowerW: e.target.value }))} placeholder="1800" className="wl-mt-4 wl-input" /></label>
              </div>
              {turnoverNote && <div data-wl="turnover-note" className={`wl-note wl-mt-4 ${(turnoverNote.overpull ? 'wl-tone-warn' : 'wl-tone-ok')}`}><Icon name="refresh" size={13} aria-hidden /> {turnoverNote.text}</div>}
              {pullBalanceNote && <div data-wl="pull-balance" className="wl-note wl-mt-4"><Icon name="scale" size={13} aria-hidden /> {pullBalanceNote}</div>}
              <div className="wl-row wl-mt-6">
                <button type="button" data-wl="power-snap" onClick={takePowerSnapshot} className="wl-btn wl-btn--warn"><Icon name="zap" size={14} aria-hidden /> Снимок мощности</button>
                {powerTrend ? <span data-wl="power-trend" className="wl-inline">{powerTrend.text}</span> : <span className="wl-inline">2+ замера покажут динамику Вт</span>}
              </div>
              {profileSex === 'female' && <div className="wl-note wl-tone-info wl-mt-4">Норма фазы по уровню ({femaleLevelOf(taLevel)}): финал-ускорение {femalePhaseNorm(femaleLevelOf(taLevel)).finalAccS.join('–')}с · таз {femalePhaseNorm(femaleLevelOf(taLevel)).hipAmortDeg.join('–')}° (Slobozhanskyi 2025)</div>}
              {profileSex === 'female' && (
                <div className="wl-grid wl-grid--2 wl-mt-6">
                  <label className="wl-field">Финал-ускорение, с<br /><input data-wl="fem-fact" value={state.femFinalAcc} onChange={e => setState(s => ({ ...s, femFinalAcc: e.target.value }))} placeholder="0.95" className="wl-mt-4 wl-input" /></label>
                  <label className="wl-field">Таз в амортизации, °<br /><input data-wl="fem-fact" value={state.femHipDeg} onChange={e => setState(s => ({ ...s, femHipDeg: e.target.value }))} placeholder="136" className="wl-mt-4 wl-input" /></label>
                </div>
              )}
              {femVerdict && <div data-wl="fem-verdict" className={`wl-note wl-mt-4 ${(femVerdict.startsWith('\u2713') ? 'wl-tone-ok' : 'wl-tone-warn')}`}>{femVerdict}</div>}
            </div>
          </div>
        )}

        {tab === 'clean' && (
          <div className="wl-tab-body">
            <div className="wl-section-title">Взятие — 3 фазы + ISPP (предиктор 81%)</div>
            <div className="wl-row wl-mb-8">
              {(['clean_off_floor', 'clean_mid', 'clean_catch'] as WLWeakPoint[]).map(wp => (
                <button type="button" key={wp} data-wl="weak" onClick={() => toggleWeak('clean', wp)} aria-pressed={state.cleanWeak.includes(wp)} className="wl-pill">{WL_WEAKPOINT_LABELS[wp]}</button>
              ))}
            </div>
            {state.cleanWeak.map(wp => {
              const bio = diagnoseTAWeakPoint(wp);
              return (
                <div key={wp} className="wl-card wl-mb-6">
                  <div className="wl-subhead">{WL_WEAKPOINT_LABELS[wp]} <span className="wl-inline">· {bio?.angleRangeDeg[0]}-{bio?.angleRangeDeg[1]}°</span></div>
                  <div className="wl-note">{bio?.weakMuscles.join(', ')}</div>
                  <div className="wl-note wl-mt-4">{bio?.biomechanicalReason}</div>
                  <div className="wl-note wl-tone-info">{(WL_WEAKPOINT_CORRECTION[wp] || []).join(' · ')}</div>
                  {(() => { const c = causeFor(wp); return c ? <div className="wl-note wl-tone-warn wl-mt-4"><Icon name="search" size={13} aria-hidden /> Причина: {TA_WEAK_CAUSE_LABELS[c.cause]} ({c.confidence}) — {c.text}</div> : null; })()}
                  {top3Block(wp)}
                </div>
              );
            })}
            <div className="wl-grid wl-grid--2 wl-grid--gap8 wl-mt-8">
              <label className="wl-field">IMTP кг<br /><input value={state.imtpKg} onChange={e => setState(s => ({ ...s, imtpKg: e.target.value }))} placeholder="250" className="wl-mt-4 wl-input" /></label>
              <label className="wl-field">ISPP кг<br /><input value={state.isppKg} onChange={e => setState(s => ({ ...s, isppKg: e.target.value }))} placeholder="220" className="wl-mt-4 wl-input" /></label>
            </div>
            {isppRatio != null && <div className={`wl-note wl-mt-4 ${(isppRatio < 0.85 ? 'wl-tone-warn' : 'wl-tone-ok')}`}>ISPP/IMTP {(isppRatio * 100).toFixed(0)}% {isppRatio < 0.85 ? '— слабый отрыв (приоритет дефицит)' : '— норма'}</div>}
            <div className="wl-note wl-mt-4">ISPP предиктор 81% дисп. рывка/толчка (Essex). Норма ISPP ≥85% IMTP.</div>
            {pullPhase.weakestSubPhase !== 'unknown' && (
              <div data-wl="pull-phase" className="wl-card wl-card--tip wl-mt-6">
                <div className="wl-note"><Icon name="flask" size={13} aria-hidden /> Тяга: слабее {pullPhase.weakestSubPhase === 'first' ? 'первая (изометрия)' : pullPhase.weakestSubPhase === 'second' ? 'вторая (скорость)' : 'передача (transition)'} — {pullPhase.text}</div>
                {pullPhase.linkWeak && (
                  <button type="button" data-wl="pull-phase-open" onClick={() => {
                    const grp = hubTabForPhase(pullPhase.linkWeak as WLWeakPoint) as 'snatch' | 'clean' | 'jerk' | 'aux';
                    setTab(grp);
                    toggleWeak(grp, pullPhase.linkWeak as WLWeakPoint);
                  }} className="wl-btn wl-btn--info wl-mt-6">
                    <Icon name="target" size={14} aria-hidden /> Открыть фазу на разбор
                  </button>
                )}
              </div>
            )}
            {/* E13: IMTP/RFD-профиль */}
            <div className="wl-card wl-mt-8">
              <div className="wl-subhead">IMTP/RFD — профиль силы vs взрыва{profileWeightKg ? ` · вес ${profileWeightKg}кг` : ' · вес задай в профиле'}</div>
              <div className="wl-grid wl-grid--auto-fit wl-grid--gap8 wl-mt-6">
                <label className="wl-field">RFD Н/с (0–200мс)<br /><input value={state.imtpRfd} onChange={e => setState(s => ({ ...s, imtpRfd: e.target.value }))} placeholder="7000" className="wl-mt-4 wl-input" /></label>
                <label className="wl-field">Длительность с<br /><input value={state.imtpDur} onChange={e => setState(s => ({ ...s, imtpDur: e.target.value }))} placeholder="4" className="wl-mt-4 wl-input" /></label>
                <label className="wl-field">Вес кг<br /><input value={state.imtpBw} onChange={e => setState(s => ({ ...s, imtpBw: e.target.value }))} placeholder={profileWeightKg ? String(profileWeightKg) : '90'} className="wl-mt-4 wl-input" /></label>
                <label className="wl-field">IFP кг (первая тяга)<br /><input data-wl="ifp" value={state.ifpKg} onChange={e => setState(s => ({ ...s, ifpKg: e.target.value }))} placeholder="180" className="wl-mt-4 wl-input" /></label>
                <label className="wl-field">Импульс Н·с (0–200)<br /><input data-wl="impulse" value={state.imtpImpulse} onChange={e => setState(s => ({ ...s, imtpImpulse: e.target.value }))} placeholder="650" className="wl-mt-4 wl-input" /></label>
                <label className="wl-field">IPST кг (transition)<br /><input data-wl="ipst" value={state.ipstKg} onChange={e => setState(s => ({ ...s, ipstKg: e.target.value }))} placeholder="200" className="wl-mt-4 wl-input" /></label>
              </div>
              <button type="button" data-wl="imtp-dip" onClick={() => setState(s => ({ ...s, imtpCountermove: !s.imtpCountermove }))} aria-pressed={state.imtpCountermove} aria-label="Был dip перед тягой"
                className="wl-toggle wl-toggle--danger">
                <span aria-hidden className="wl-check">{state.imtpCountermove ? <Icon name="check" size={14} aria-hidden /> : null}</span>
                <span className="wl-tight">Был dip/пружина перед тягой (инвалидирует тест)</span>
              </button>
              {imtpResult && <div className={`wl-note wl-mt-6 ${(imtpResult.profile === 'balanced' ? 'wl-tone-ok' : 'wl-tone-warn')}`}>{imtpResult.relForce != null ? `${imtpResult.relForce}×BW · ` : ''}{imtpResult.verdict}</div>}
              {imtpResult?.warnings.map((w, i) => <div key={i} className="wl-note wl-tone-danger wl-mt-4"><Icon name="alertTriangle" size={13} aria-hidden /> {w}</div>)}
              {impulseNote && <div data-wl="impulse-norm" className={`wl-note wl-mt-4 ${(impulseNote.startsWith('Импульс') && impulseNote.includes('ниже') ? 'wl-tone-warn' : 'wl-tone-ok')}`}><Icon name="zap" size={13} aria-hidden /> {impulseNote}</div>}
              {imtpResult?.chainNote && <div data-wl="iso-chain" className="wl-note wl-mt-4"><Icon name="layers" size={13} aria-hidden /> {imtpResult.chainNote}</div>}
              <div className="wl-note wl-mt-6"><Icon name="list" size={13} aria-hidden /> Протокол: {IMTP_PROTOCOL_CHECKLIST.join(' · ')}</div>
              <div className="wl-note wl-mt-2">{IMTP_CLEAN_TRANSFER_NOTE}</div>
              <div className="wl-card wl-card--quiet wl-mt-6">
                <div className="wl-subhead">Выносливость силы 10×5с/10с (опция, Grover 2024)</div>
                <div className="wl-grid wl-grid--2 wl-mt-6">
                  <label className="wl-field">Первые 3 пика (Н, через запятую)<br /><input data-wl="endur" value={state.endurFirst} onChange={e => setState(s => ({ ...s, endurFirst: e.target.value }))} placeholder="4000,3950,3900" className="wl-mt-4 wl-input" /></label>
                  <label className="wl-field">Последние 3 пика (Н)<br /><input data-wl="endur" value={state.endurLast} onChange={e => setState(s => ({ ...s, endurLast: e.target.value }))} placeholder="3200,3150,3100" className="wl-mt-4 wl-input" /></label>
                </div>
                {endurBlock && <div className={`wl-note wl-mt-4 ${(endurBlock.limited ? 'wl-tone-warn' : 'wl-tone-ok')}`}>{endurBlock.text}</div>}
              </div>
            </div>
          </div>
        )}

        {tab === 'jerk' && (
          <div className="wl-tab-body">
            <div className="wl-section-title">Толчок — 3 фазы (dip 8-12см критичен)</div>
            <div className="wl-row wl-mb-8">
              {(['jerk_dip', 'jerk_drive', 'jerk_lockout'] as WLWeakPoint[]).map(wp => (
                <button type="button" key={wp} data-wl="weak" onClick={() => toggleWeak('jerk', wp)} aria-pressed={state.jerkWeak.includes(wp)} className="wl-pill">{WL_WEAKPOINT_LABELS[wp]}</button>
              ))}
            </div>
            {state.jerkWeak.map(wp => {
              const bio = diagnoseTAWeakPoint(wp);
              return <div key={wp} className="wl-card wl-mb-6"><div className="wl-subhead">{WL_WEAKPOINT_LABELS[wp]} <span className="wl-inline">· {bio?.angleRangeDeg.join('-')}°</span></div><div className="wl-note wl-mt-4">{bio?.biomechanicalReason}</div><div className="wl-note wl-tone-info">{(WL_WEAKPOINT_CORRECTION[wp] || []).join(' · ')}</div>{(() => { const c = causeFor(wp); return c ? <div className="wl-note wl-tone-warn wl-mt-4"><Icon name="search" size={13} aria-hidden /> Причина: {TA_WEAK_CAUSE_LABELS[c.cause]} ({c.confidence}) — {c.text}</div> : null; })()}{top3Block(wp)}</div>;
            })}
            {/* E7: jerk dip метрики (Zhang: оптимум 8-12см за 0.15-0.25с) */}
            <div className="wl-card wl-mt-8">
              <div className="wl-subhead">Dip-метрика толчка</div>
              <div className="wl-grid wl-grid--2 wl-grid--gap8 wl-mt-6">
                <label className="wl-field">Глубина dip см<br /><input value={state.jerkDipCm} onChange={e => setState(s => ({ ...s, jerkDipCm: e.target.value }))} placeholder="10" className="wl-mt-4 wl-input" /></label>
                <label className="wl-field">Время dip мс<br /><input value={state.jerkDipMs} onChange={e => setState(s => ({ ...s, jerkDipMs: e.target.value }))} placeholder="200" className="wl-mt-4 wl-input" /></label>
              </div>
              {jerkDip && <div className={`wl-note wl-mt-6 ${(jerkDip.isOptimal ? 'wl-tone-ok' : 'wl-tone-warn')}`}>Dip {jerkDip.dipCm}см за {jerkDip.dipTimeMs}мс · скорость {jerkDip.dipVelocityMs} м/с{jerkDip.drivePowerW ? ` · drive ~${jerkDip.drivePowerW}Вт` : ''} — {jerkDip.recommendation}</div>}
              <div className="wl-grid wl-grid--2 wl-mt-6">
                <label className="wl-field">Увод назад в catch, см<br /><input data-wl="jerk-drive" value={state.jerkCatchBackCm} onChange={e => setState(s => ({ ...s, jerkCatchBackCm: e.target.value }))} placeholder="5" className="wl-mt-4 wl-input" /></label>
                <div className="wl-row wl-row--end">
                  <button type="button" data-wl="jerk-drive" onClick={() => setState(s => ({ ...s, jerkDipFast: !s.jerkDipFast }))} aria-pressed={state.jerkDipFast} aria-label="Быстрое сгибание коленей в dip" className="wl-pill">Быстрый dip</button>
                  <button type="button" data-wl="jerk-drive" onClick={() => setState(s => ({ ...s, jerkHipFast: !s.jerkHipFast }))} aria-pressed={state.jerkHipFast} aria-label="Взрывное разгибание таза в drive" className="wl-pill">Взрыв таза</button>
                </div>
              </div>
              {jerkDriveNote && <div data-wl="jerk-drive-note" className="wl-note wl-mt-4"><Icon name="activity" size={13} aria-hidden /> {jerkDriveNote} (Nagao 2026)</div>}
              <div className="wl-row wl-mt-6">
                {([['jerkValgus', 'Вальгус колена в dip'], ['jerkRotation', 'Ротация колена внутрь'], ['deepDip', 'Глубокий/проваленный dip']] as const).map(([key, label]) => (
                  <button type="button" key={key} data-wl="jerk-acl" onClick={() => setState(s => ({ ...s, [key]: !(s as any)[key] } as any))} aria-pressed={(state as any)[key]} className="wl-pill">{label}</button>
                ))}
              </div>
              {aclGuard && <div data-wl="jerk-acl-note" className={`wl-note wl-mt-4 ${(aclGuard.level === 'stop' ? 'wl-tone-danger' : 'wl-tone-warn')}`}>{aclGuard.text}</div>}
            </div>
          </div>
        )}

        {tab === 'aux' && (
          <div className="wl-tab-body">
            <div className="wl-section-title">База — присед/тяги/жим (5 фаз, разбор как в двоеборье)</div>
            <div className="wl-row wl-mb-8">
              {(['squat_bottom', 'squat_mid', 'pull_start', 'pull_lockout', 'press_start'] as WLWeakPoint[]).map(wp => (
                <button type="button" key={wp} data-wl="weak" onClick={() => toggleWeak('aux', wp)} aria-pressed={state.auxWeak.includes(wp)} className="wl-pill">{WL_WEAKPOINT_LABELS[wp]}</button>
              ))}
            </div>
            {state.auxWeak.map(wp => {
              const bio = diagnoseTAWeakPoint(wp);
              return (
                <div key={wp} className="wl-card wl-mb-6">
                  <div className="wl-subhead">{WL_WEAKPOINT_LABELS[wp]} <span className="wl-inline">· {bio?.joint} {bio?.angleRangeDeg[0]}-{bio?.angleRangeDeg[1]}° · {bio?.keyJoint}</span></div>
                  <div className="wl-note">{bio?.weakMuscles.join(', ')} {bio?.references.join(' · ') ? `· ${bio?.references.join(', ')}` : ''}</div>
                  <div className="wl-note wl-mt-4">{bio?.biomechanicalReason}</div>
                  <div className="wl-note wl-tone-info wl-mt-4">{(WL_WEAKPOINT_CORRECTION[wp] || []).join(' · ')} {bio?.loadCues ? `· ${bio?.loadCues}` : ''}</div>
                  {(() => { const c = causeFor(wp); return c ? <div className="wl-note wl-tone-warn wl-mt-4"><Icon name="search" size={13} aria-hidden /> Причина: {TA_WEAK_CAUSE_LABELS[c.cause]} ({c.confidence}) — {c.text}</div> : null; })()}
                  {top3Block(wp)}
                </div>
              );
            })}
          </div>
        )}

        {tab === 'vbt' && (
          <div className="wl-tab-body">
            <div className="wl-section-title">VBT — пиковые зоны (PLOS 2026) + FvR2 (Sandau)</div>
            <div className="wl-grid wl-grid--2 wl-grid--gap8">
              <label className="wl-field">Вес штанги кг<br /><input value={state.vbtWeight} onChange={e => setState(s => ({ ...s, vbtWeight: e.target.value }))} placeholder="100" className="wl-mt-4 wl-input" /></label>
              <label className="wl-field">Пиковая скорость м/с (штанга)<br /><input value={state.vbtVel} onChange={e => setState(s => ({ ...s, vbtVel: e.target.value }))} placeholder="1.75" className="wl-mt-4 wl-input" /></label>
            </div>
            {vbtZone && <div className="wl-note wl-tone-ok wl-mt-4">Зона {vbtZone} (все &gt;80% &gt;1.3 м/с — PLOS 2026). Для рывка absolute 1.3-1.75 м/с.</div>}
            {velGuard.suspect && <div data-wl="vel-guard" className="wl-note wl-tone-warn wl-mt-4"><Icon name="alertTriangle" size={13} aria-hidden /> {velGuard.tag}: {velGuard.reason}</div>}
            {profileSex === 'female' && <div className="wl-note wl-tone-info wl-mt-4">Женские бенчмарки пика: рывок 1.5–1.8 · взятие 1.3–1.6 м/с (PoinT GO); Type3-траектория — вариант нормы (Hiskia 53% ЧМ).</div>}
            <div className="wl-grid wl-grid--2 wl-grid--gap8 wl-mt-8">
              <label className="wl-field">Best м/с (штанга)<br /><input value={state.vbtBest} onChange={e => setState(s => ({ ...s, vbtBest: e.target.value }))} placeholder="1.90" className="wl-mt-4 wl-input" /></label>
              <label className="wl-field">Last м/с (штанга)<br /><input value={state.vbtLast} onChange={e => setState(s => ({ ...s, vbtLast: e.target.value }))} placeholder="1.55" className="wl-mt-4 wl-input" /></label>
            </div>
            {vbtLoss && <div className="wl-card wl-card--ok wl-mt-6"><div className={`wl-subhead ${(vbtLoss.exceeded ? 'wl-tone-danger' : 'wl-tone-ok')}`}>Потеря {vbtLoss.lossPct}% · {vbtLoss.zone} · {vbtLoss.recommendation} {vbtLoss.e1RMByVelocity ? `· e1RM ${vbtLoss.e1RMByVelocity}кг` : ''}</div><div className="wl-note">Порог {thresholdForTALift(state.barLift)}% для ТА-power (vs 20% для силы). {vbtRecommendationSS(vbtLoss.lossPct, state.barLift).action}</div></div>}
            <div className="wl-card wl-mt-10">
              <div className="wl-subhead">FvR2 — прогноз {state.fvrLift === 'clean' ? 'взятия (оценка)' : 'рывка ±1.5кг'} (Sandau)</div>
              <div className="wl-row wl-mt-6">
                {(['snatch', 'clean'] as const).map(lf => (
                  <button type="button" key={lf} onClick={() => setState(s => ({ ...s, fvrLift: lf }))} aria-pressed={state.fvrLift === lf} className="wl-pill">{lf === 'snatch' ? 'Рывковая тяга' : 'Толчковая тяга'}</button>
                ))}
              </div>
              <div className="wl-grid wl-grid--auto-fit wl-mt-6">
                <label className="wl-field">Нагр80 кг<br /><input value={state.fvrLoad80} onChange={e => setState(s => ({ ...s, fvrLoad80: e.target.value }))} placeholder="80" className="wl-input" /></label>
                <label className="wl-field">Vmax80 м/с (штанга)<br /><input value={state.fvrVmax80} onChange={e => setState(s => ({ ...s, fvrVmax80: e.target.value }))} placeholder="1.95" className="wl-input" /></label>
                <label className="wl-field">hAcc м<br /><input value={state.fvrHAcc} onChange={e => setState(s => ({ ...s, fvrHAcc: e.target.value }))} placeholder="0.8" className="wl-input" /></label>
                <label className="wl-field">Нагр110 кг<br /><input value={state.fvrLoad110} onChange={e => setState(s => ({ ...s, fvrLoad110: e.target.value }))} placeholder="110" className="wl-input" /></label>
                <label className="wl-field">Vmax110 м/с (штанга)<br /><input value={state.fvrVmax110} onChange={e => setState(s => ({ ...s, fvrVmax110: e.target.value }))} placeholder="1.45" className="wl-input" /></label>
                <label className="wl-field">Vthres м/с (штанга)<br /><input value={state.vbtVthres} onChange={e => setState(s => ({ ...s, vbtVthres: e.target.value }))} placeholder="1.85" className="wl-input" /></label>
              </div>
              {fvr ? <div className="wl-note wl-tone-ok wl-mt-6">{state.fvrLift === 'clean' ? 'CleanTh' : 'SnatchTh'} {fvr.snatchTh}кг · Pmax {fvr.Pmax}Вт · v0 {fvr.v0} м/с · F0 {fvr.F0}Н · slope {fvr.slope}{state.fvrLift === 'clean' ? ' · оценка (валидировано только для рывка, Sandau 2021)' : ''}</div> : <div className="wl-note wl-mt-6">Норма vThres {state.fvrLift}: {taVthresNorms(profileSex)[state.fvrLift].min}-{taVthresNorms(profileSex)[state.fvrLift].max} (opt {taVthresNorms(profileSex)[state.fvrLift].optimal})</div>}
              {fvr && fvrOptimal && <div className={`wl-note wl-mt-4 ${(fvrOptimal.forceDom ? 'wl-tone-warn' : 'wl-tone-ok')}`}>FvR-профиль: slope {fvr.slope} vs оптимум {fvrOptimal.opt} (Δ {fvrOptimal.diff > 0 ? '+' : ''}{fvrOptimal.diff}) — {fvrOptimal.forceDom ? 'force-доминантен → приоритет скорость (вис/прыжки)' : 'сбалансирован'}</div>}
              <div className="wl-note wl-mt-4">Взятие — force-доминантно (Arauz 2025): при равном slope приоритет силе, IMTP ближе ко взятию, чем к рывку.</div>
            {/* E12: попытки на старт 90/96/102 + readiness −2.5 */}
            <div className="wl-card wl-mt-10">
              <div className="wl-subhead"><Icon name="award" size={13} aria-hidden /> Попытки на старт{fvr && state.fvrLift === 'snatch' ? ` · рывок из FvR: ${fvr.snatchTh}кг` : ''}</div>
              <div className="wl-grid wl-grid--2 wl-mt-6">
                <label className="wl-field">Заявка рывок кг<br /><input data-wl="attempt-sn" value={state.taSnatchMax} onChange={e => setState(s => ({ ...s, taSnatchMax: e.target.value }))} placeholder={fvr && state.fvrLift === 'snatch' ? String(fvr.snatchTh) : '100'} className="wl-input" /></label>
                <label className="wl-field">Заявка толчок кг<br /><input data-wl="attempt-cj" value={state.taCjMax} onChange={e => setState(s => ({ ...s, taCjMax: e.target.value }))} placeholder="125" className="wl-input" /></label>
                <label className="wl-field">Пик стандарт м/с (штанга)<br /><input value={state.taVelStd} onChange={e => setState(s => ({ ...s, taVelStd: e.target.value }))} placeholder="1.90" className="wl-input" /></label>
                <label className="wl-field">Пик сегодня м/с (штанга)<br /><input value={state.taVelToday} onChange={e => setState(s => ({ ...s, taVelToday: e.target.value }))} placeholder="1.85" className="wl-input" /></label>
              </div>
              <div className="wl-row wl-mt-6">
                {(['conservative', 'balanced', 'aggressive'] as const).map(st => (
                  <button type="button" key={st} onClick={() => setState(s => ({ ...s, taStrategy: st }))} aria-pressed={attemptArgs.strat === st} className="wl-pill">{st === 'conservative' ? 'Осторожно' : st === 'balanced' ? 'Баланс' : 'Риск'}</button>
                ))}
              </div>
              {snatchAttempts && <div className="wl-note wl-tone-ok wl-mt-6">Рывок: {snatchAttempts.attempts[0]} / {snatchAttempts.attempts[1]} / {snatchAttempts.attempts[2]} (±{snatchAttempts.bandKg}){snatchAttempts.readinessCut ? ' (−2.5 readiness)' : ''}</div>}
              {cjAttempts && <div className="wl-note wl-tone-ok wl-mt-4">Толчок: {cjAttempts.attempts[0]} / {cjAttempts.attempts[1]} / {cjAttempts.attempts[2]} (±{cjAttempts.bandKg}){cjAttempts.readinessCut ? ' (−2.5 readiness)' : ''}</div>}
              {(snatchAttempts?.readinessNote || cjAttempts?.readinessNote) && <div className="wl-note wl-tone-warn wl-mt-4"><Icon name="alertTriangle" size={13} aria-hidden /> {snatchAttempts?.readinessNote || cjAttempts?.readinessNote}</div>}
              {(snatchAttempts || cjAttempts) && (
                <div data-wl="attempt-jumps" className="wl-note wl-mt-4">
                  {snatchAttempts && <div><Icon name="ruler" size={13} aria-hidden /> Рывок: {taTotalsJumpNote(snatchAttempts.attempts)}</div>}
                  {cjAttempts && <div><Icon name="ruler" size={13} aria-hidden /> Толчок: {taTotalsJumpNote(cjAttempts.attempts)}</div>}
                </div>
              )}
              {snatchDiv.divergent && <div data-wl="base-div" className="wl-note wl-tone-warn wl-mt-4"><Icon name="scale" size={13} aria-hidden /> {snatchDiv.text}</div>}
              {meetBlock && <div data-wl="meet-plan" className="wl-card wl-card--ok wl-note wl-mt-6"><Icon name="award" size={13} aria-hidden /> Старт: рывок опенер {meetBlock.snatchOpener > 0 ? `${meetBlock.snatchOpener} +${meetBlock.snatchJumps[0]}/+${meetBlock.snatchJumps[1]}` : '—'} · взятие опенер {meetBlock.cjOpener > 0 ? `${meetBlock.cjOpener} +${meetBlock.cjJumps[0]}/+${meetBlock.cjJumps[1]}` : '—'} · {meetBlock.notes[1]}</div>}
              <div className="wl-grid wl-grid--auto-fit wl-mt-6">
                <label className="wl-field">Тяга лучшая, кг<br /><input data-wl="num" value={state.taPullBest} onChange={e => setState(s => ({ ...s, taPullBest: e.target.value }))} placeholder="120" className="wl-input" /></label>
                <label className="wl-field">Присед 3RM, кг<br /><input data-wl="num" value={state.taSquat3} onChange={e => setState(s => ({ ...s, taSquat3: e.target.value }))} placeholder="140" className="wl-input" /></label>
                <label className="wl-field">Жим стоя 1RM, кг<br /><input data-wl="num" value={state.taOhpBest} onChange={e => setState(s => ({ ...s, taOhpBest: e.target.value }))} placeholder="70" className="wl-input" /></label>
              </div>
              <div className="wl-note wl-mt-4">Предикторы (Sandau&Kipp 2025): рывок — {SNATCH_PREDICTORS.join(' + ')}; толчок — {CJ_PREDICTORS.join(' + ')}.</div>
              {!snatchAttempts && !cjAttempts && <div className="wl-note wl-mt-6">Введи заявку (рывок подтянется из FvR) — получишь 90/96/102. Просадка пика &gt;0.15 м/с срежет −2.5кг.</div>}
            </div>
            </div>
            <div className="wl-note wl-mt-6">Пороги ТА: power 10%, strength 15% (не 20%). Все absolute &gt;1.3 м/с — generic startingStrength недействителен (Wood 2026).</div>
            <div className="wl-card wl-card--tip wl-mt-10">
              <div className="wl-subhead wl-tone-info">LVP ramp — индивидуальный профиль (PLOS Wood 2026)</div>
              <div className="wl-grid wl-grid--auto-fit wl-grid--end wl-mt-6">
                <PopupSelect label="Лифт" value={state.lvpLift} onChange={v => setState(s => ({ ...s, lvpLift: v }))} options={[
                  { id: 'snatch', label: 'Рывок' }, { id: 'clean', label: 'Толчок' }, { id: 'squat', label: 'Присед' },
                  { id: 'deadlift', label: 'Тяга' }, { id: 'yoke_walk', label: 'Йок' },
                ]} />
                <label className="wl-field">50% м/с (штанга)<br/><input value={state.lvp50} onChange={e=> setState(s=>({...s, lvp50:e.target.value}))} placeholder="2.70" className="wl-input" /></label>
                <label className="wl-field">65% м/с (штанга)<br/><input value={state.lvp65} onChange={e=> setState(s=>({...s, lvp65:e.target.value}))} placeholder="2.15" className="wl-input" /></label>
                <label className="wl-field">80% м/с (штанга)<br/><input value={state.lvp75} onChange={e=> setState(s=>({...s, lvp75:e.target.value}))} placeholder="1.80" className="wl-input" /></label>
                <label className="wl-field">90% м/с (штанга)<br/><input value={state.lvp90} onChange={e=> setState(s=>({...s, lvp90:e.target.value}))} placeholder="1.55" className="wl-input" /></label>
              </div>
              <div className="wl-row wl-mt-8">
                <button type="button" data-wl="lvp-cal" onClick={()=> {
                  const pts = [{pct:0.5, velocity:parseFloat(state.lvp50)}, {pct:0.65, velocity:parseFloat(state.lvp65)}, {pct:0.80, velocity:parseFloat(state.lvp75)}, {pct:0.90, velocity:parseFloat(state.lvp90)}].filter(p=> Number.isFinite(p.velocity) && p.velocity>0) as any;
                  const res = calibrateLVP(state.lvpLift, pts);
                  if (res) {
                    saveLVPProfile(res);
                    try {
                      const bwNow = state.progBw ? parseFloat(state.progBw) : (profileWeightKg ?? null);
                      localStorage.setItem('he_ta_lvp_calib_meta_v1', JSON.stringify({ date: localIsoDate(), bw: Number.isFinite(bwNow as number) ? bwNow : null }));
                    } catch {}
                    const mvtVal = individualMVT(res)?.mvt;
                    const est = state.vbtWeight && state.vbtVel
                      ? predict1RMFromProfile(res, parseFloat(state.vbtWeight), parseFloat(state.vbtVel))
                      : null;
                    const estTxt = est ? `e1RM≈${est.e1rmKg}кг` : `MVT ${mvtVal ?? '—'} м/с`;
                    setState(s => ({ ...s, lvpResult: `r² ${res.r2} ${res.valid ? 'ок' : 'вне диапазона'} slope ${res.slope} → ${estTxt} | ${velocityTypeForLift(state.lvpLift)}` }));
                    showToast(`LVP ${state.lvpLift} r² ${res.r2} ${res.valid ? 'ок' : 'вне диапазона'}`);
                    setTimeout(() => showToast(''), 2000);
                  }
                  else { setState(s=>({...s, lvpResult: 'Ошибка: нужно ≥3 точки, spread ≥0.2, slope<0' })); }
                }} className="wl-btn wl-btn--primary">Калибровать LVP</button>
                <span className="wl-inline">{state.lvpResult}</span>
              </div>
              {/* V4: индивидуальный MVT + оценка 1RM по текущей скорости */}
              {mvtLive ? (
                <div data-wl="mvt" className={`wl-note wl-mt-6 ${(mvtLive.valid ? 'wl-tone-ok' : 'wl-tone-warn')}`}>
                  {mvtLive.valid ? `MVT ${mvtLive.mvt} м/с (r² ${mvtLive.r2}, индивид.)` : `MVT: ${mvtLive.reason}`}
                  {mvtLive.valid && mvtEst && <span> · {mvtEst.note}</span>}
                  {mvtLive.valid && !mvtEst && <span> · введи вес + пик (штанга) выше — посчитаем 1RM</span>}
                  {mvtHonest?.post ? <span> · {mvtHonest.post.note}</span> : mvtHonest?.shr ? <span> · {mvtHonest.shr.note} (Swinton 2026)</span> : null}
                  {mvtHonest?.shake === false && <span> · сдвиг скорости в пределах шума ±0.06</span>}
                  {retestNote ? <span> · {retestNote}</span> : <span> · перекалибруй ramp после блока 4+ нед / ΔBW 3+ кг</span>}
                </div>
              ) : (
                <div className="wl-note wl-mt-6">MVT: введи ≥3 точки ramp — индивидуальный порог точнее популяционного (García-Ramos 2023c).</div>
              )}
              <div className="wl-row wl-mt-6">
                {(['mean', 'peak'] as const).map(m => (
                  <button type="button" key={m} data-wl="vel-metric" onClick={() => setState(s => ({ ...s, velMetric: s.velMetric === m ? '' : m }))} aria-pressed={state.velMetric === m} className="wl-pill">{m === 'mean' ? 'Средняя (mean)' : 'Пиковая (peak)'}</button>
                ))}
              </div>
              {velFlag && <div data-wl="vel-metric-flag" className="wl-note wl-tone-warn wl-mt-4"><Icon name="alertTriangle" size={13} aria-hidden /> {velFlag}</div>}
              {ballisticNote && <div data-wl="lvp-ballistic" className="wl-note wl-tone-warn wl-mt-4"><Icon name="activity" size={13} aria-hidden /> {ballisticNote}</div>}
              <div className="wl-note wl-mt-4">Population → individual приоритет: `velocityForSS` сначала ищет `he_lv_profile_ss_v1` (Wood 2026 individual). {velocityTypeForLift(state.lvpLift)==='peak'?'peak':'mpv'} badge.</div>
              {lvpSpark && <div className="wl-mt-6"><svg width="120" height="36" role="img" aria-label={`LVP ${ruCount(lvpSpark.n, RU_POINTS)}`}><polyline points={lvpSpark.pts} fill="none" strokeWidth="2" /></svg></div>}
            </div>
           </div>
         )}

         {tab === 'video' && (
          <div className="wl-tab-body">
            <div className="wl-section-title">Bar tracking — видео-разбор и ручные метрики</div>
            <div className="wl-mb-8">
              <VideoHubLinkCard
                sport="wl"
                lift={state.barLift}
                returnTab="wl_diagnostics_hub"
                returnLabel="ТА-диагностику"
                onSyncResult={(r) => {
                  setState(s => ({
                    ...s,
                    xLoopCm: r.barXLoopCm != null ? String(r.barXLoopCm) : s.xLoopCm,
                    yMaxCm: r.romCm != null ? String(r.romCm) : s.yMaxCm,
                    peakVelMs: r.barVelocity != null ? String(r.barVelocity) : s.peakVelMs,
                  }));
                }}
              />
            </div>
            <div className="wl-note wl-mb-6">Chavda 2024: Enode вертикаль r²=0.99, горизонталь bias → correction Intercept+Slope.</div>
            {pciBlock.pci && <div data-wl="pci" className={`wl-note wl-mt-6 ${(pciBlock.pci.level === 'elite' || pciBlock.pci.level === 'intermediate' ? 'wl-tone-ok' : 'wl-tone-warn')}`}><Icon name="refresh" size={13} aria-hidden /> {pciBlock.pci.text} (история трекинга, PoinT GO 2026){pciBlock.roughN > 0 ? ` · rough-съёмки вне расчёта: ${pciBlock.roughN} (Shah 2026)` : ''}</div>}
            {pciBlock.persist.persisting && <div data-wl="pci-persist" className="wl-note wl-tone-danger wl-mt-4"><Icon name="alertTriangle" size={13} aria-hidden /> {pciBlock.persist.text}</div>}
            {/* W4: метаданные съёмки → флаг качества xLoop */}
            <div className="wl-card wl-mt-6">
              <div className="wl-subhead"><Icon name="camera" size={13} aria-hidden /> Съёмка — геометрия для xLoop (Shah 2026)</div>
              <div className="wl-grid wl-grid--auto-fit wl-mt-6">
                <label className="wl-field">Высота камеры, м<br /><input data-wl="num" value={state.videoHeightM} onChange={e => setState(s => ({ ...s, videoHeightM: e.target.value }))} placeholder="1.2" className="wl-mt-4 wl-input" /></label>
                <label className="wl-field">Дистанция, м<br /><input data-wl="num" value={state.videoDistM} onChange={e => setState(s => ({ ...s, videoDistM: e.target.value }))} placeholder="4" className="wl-mt-4 wl-input" /></label>
              </div>
              <div className="wl-row wl-mt-6">
                {([['left', 'Сбоку ←'], ['front', 'Спереди'], ['right', 'Сбоку →']] as const).map(([id, label]) => (
                  <button type="button" key={id} data-wl="video-side" onClick={() => setState(s => ({ ...s, videoSide: s.videoSide === id ? '' : id }))} aria-pressed={state.videoSide === id} className="wl-pill">{label}</button>
                ))}
                {([['enode', 'Enode'], ['phone', 'Телефон']] as const).map(([id, label]) => (
                  <button type="button" key={id} data-wl="video-device" onClick={() => setState(s => ({ ...s, videoDevice: s.videoDevice === id ? '' : id }))} aria-pressed={state.videoDevice === id} className="wl-pill">{label}</button>
                ))}
              </div>
              <div data-wl="video-quality" className={`wl-note wl-mt-6 ${(videoQuality.flag === 'ok' ? 'wl-tone-ok' : (videoQuality.flag === 'rough' ? 'wl-tone-warn' : ''))}`}>
                {videoQuality.flag === 'ok' ? <Icon name="checkCircle" size={13} aria-hidden /> : videoQuality.flag === 'rough' ? <Icon name="alertCircle" size={13} aria-hidden /> : null}{videoQuality.reason}
              </div>
            </div>
            {/* bfPattern больше не вычисляется (Kinovea-разбор удалён 2026-09-27) —
                остаётся только чтение значения, сохранённого до этой даты. */}
            {state.bfPattern && <div className="wl-note wl-tone-info wl-mt-6"><Icon name="ruler" size={13} aria-hidden /> {state.bfPattern} (Kipp 2024: P1 +0.42 лучше, P3 −0.38 хуже) · из прежнего разбора CSV</div>}
            {barTrend && <div className="wl-note wl-mt-4"><Icon name="chart" size={13} aria-hidden /> История трекинга ({barTrend.n}): vmax {barTrend.from} → {barTrend.to} м/с · EWMA {barTrend.ewma}</div>}
            <div className="wl-grid wl-grid--auto-fit wl-mt-8">
              <label className="wl-field">xLoop см<br /><input value={state.xLoopCm} onChange={e => setState(s => ({ ...s, xLoopCm: e.target.value }))} placeholder="3.2" className="wl-mt-4 wl-input" /></label>
              <label className="wl-field">yMax см<br /><input value={state.yMaxCm} onChange={e => setState(s => ({ ...s, yMaxCm: e.target.value }))} placeholder="85" className="wl-mt-4 wl-input" /></label>
              <label className="wl-field">vMax м/с (штанга)<br /><input value={state.peakVelMs} onChange={e => setState(s => ({ ...s, peakVelMs: e.target.value }))} placeholder="1.85" className="wl-mt-4 wl-input" /></label>
            </div>
            {barMetrics && <div className="wl-card wl-card--ok wl-mt-6"><div className={`wl-subhead ${(barMetricsDiag?.severity === 'ok' ? 'wl-tone-ok' : (barMetricsDiag?.severity === 'warn' ? 'wl-tone-warn' : 'wl-tone-danger'))}`}>{barMetricsDiag?.text}</div><div className="wl-note">Enode correction: {correctEnodeHorizontal(barMetrics.xLoop).toFixed(1)}см (bias). SRD: turnover {isRealChange(barMetrics.xLoop, 'turnover') ? 'реально >4см' : '≤4см норма'} · catch {isRealChange(barMetrics.xLoop, 'catch') ? 'реально >6см' : '≤6см норма'}</div></div>}
            {barMetrics?.trajectoryType && barMetrics.trajectoryType !== 'unknown' && <div className="wl-note wl-tone-info wl-mt-4">Тип {barMetrics.trajectoryType}</div>}
            {(() => {
              try {
                // П1: объединённые теги — петля + VBT-просадка + мобильность (а не только xLoop)
                // Д4: + пик скорости (vMax <1.3 → слабый финал)
                const t = tagsForBarMetrics(barMetrics?.xLoop ?? null, state.barLift, { vMaxMs: parseFloat(state.peakVelMs) });
                const vt = tagsForVelocityLoss(vbtLoss?.lossPct ?? null, state.barLift);
                let ktwMin: number | null = null;
                try {
                  const l = parseFloat(state.kneeToWallL);
                  const r = parseFloat(state.kneeToWallR);
                  const vals = [l, r].filter((v) => Number.isFinite(v));
                  ktwMin = vals.length ? Math.min(...vals) : null;
                } catch { ktwMin = null; }
                const mt = tagsForMobility(ohs.failed, ktwMin, state.barLift);
                const allTags = [...new Set([...t.tags, ...vt.tags, ...mt.tags])];
                if (!allTags.length) return null;
                const names = allTags.flatMap(tag => correctivesByError(tag).slice(0, 2).map(e => e.nameRu));
                const uniq = [...new Set(names)].slice(0, 3);
                if (!uniq.length) return null;
                const sev = [t.severity, vt.severity, mt.severity].includes('critical') ? 'danger' : 'warn';
                const src: string[] = [];
                if (t.tags.length) src.push(`петля ${t.text || ''}`.trim());
                if (vt.tags.length) src.push(`VBT ${vt.text || ''}`.trim());
                if (mt.tags.length) src.push(`мобильность: ${mt.text || ''}`.trim());
                return (
                  <div data-wl="corrective-video" className="wl-card wl-note wl-mt-6" data-tone={sev}>
                    Замер → ошибка: {allTags.map(tag => TA_ERROR_TAG_RU[tag]).join(' · ')} → гасится: {uniq.join(' · ')}
                    <div className="wl-note wl-note--dim wl-mt-2">{src.join(' · ')}</div>
                    <button type="button" onClick={() => setTab('correction')} className="wl-btn wl-btn--info wl-btn--block wl-mt-6">→ Открыть Коррекцию</button>
                  </div>
                );
              } catch { return null; }
            })()}
            {/* E8: углы суставов с видео (CSV трекера поз) → автовалидация фаз + OHS-прогноз */}
            <div className="wl-card wl-mt-8">
              <div className="wl-subhead"><Icon name="ruler" size={13} aria-hidden /> Углы с видео — вставь CSV трекера (t,hip,knee,ankle,shoulder)</div>
              <textarea value={state.poseCsv} onChange={e => setState(s => ({ ...s, poseCsv: e.target.value }))} placeholder="t,hip,knee,ankle,shoulder&#10;0,100,80,40,160&#10;0.1,95,70,38,155" className="wl-textarea" />
              {poseSummary && (
                <div className="wl-mt-6">
                  <div className="wl-note">Кадров: {poseSummary.n} · колено {poseSummary.knee ? `${poseSummary.knee.min}–${poseSummary.knee.max}° (ср ${poseSummary.knee.avg}°)` : '—'} · таз {poseSummary.hip ? `ср ${poseSummary.hip.avg}°` : '—'} · голеностоп {poseSummary.ankle ? `ср ${poseSummary.ankle.avg}°` : '—'} · плечо {poseSummary.shoulder ? `ср ${poseSummary.shoulder.avg}°` : '—'}</div>
                  {poseValidation.length > 0 && <div className="wl-mt-4">{poseValidation.map(v => <div key={v.weakPoint} className={`wl-note wl-mt-2 ${(v.valid ? 'wl-tone-ok' : 'wl-tone-warn')}`}>{v.valid ? <Icon name="checkCircle" size={13} aria-hidden /> : <Icon name="alertTriangle" size={13} aria-hidden />} {v.recommendation}</div>)}</div>}
                  {poseOhs && <div className="wl-note wl-mt-4">OHS-прогноз по углам: {poseOhs.score}/6 ({poseOhs.level}) — сверь чекбоксы в табе «Мобильность» вручную</div>}
                </div>
              )}
              {state.poseCsv.trim() && !poseSummary && <div className="wl-note wl-tone-danger wl-mt-4">CSV не распознан — нужно ≥2 строк t,hip,knee,ankle,shoulder</div>}
            </div>
          </div>
        )}

        {tab === 'mobility' && (
          <div className="wl-tab-body">
            <div className="wl-section-title">Мобильность — OHS 6 сегментов (FMS/NASM + PoinT GO)</div>
            <div className="wl-grid wl-grid--auto-fit wl-mb-8">
              {([
                { id: 'heels', label: 'Пятки плоско', on: state.ohsHeelsFlat, set: (v: boolean) => setState(s => ({ ...s, ohsHeelsFlat: v })) },
                { id: 'valgus', label: 'Колени без вальгуса', on: !state.ohsKneeValgus, set: (v: boolean) => setState(s => ({ ...s, ohsKneeValgus: !v })) },
                { id: 'hip', label: 'Таз ниже параллели', on: state.ohsHipBelowParallel, set: (v: boolean) => setState(s => ({ ...s, ohsHipBelowParallel: v })) },
                { id: 'trunk', label: 'Корпус upright', on: state.ohsTrunkUpright, set: (v: boolean) => setState(s => ({ ...s, ohsTrunkUpright: v })) },
                { id: 'arms', label: 'Руки над стопой', on: state.ohsArmsOverMidfoot, set: (v: boolean) => setState(s => ({ ...s, ohsArmsOverMidfoot: v })) },
                { id: 'lumbar', label: 'Нейтраль поясницы', on: state.ohsLumbarNeutral, set: (v: boolean) => setState(s => ({ ...s, ohsLumbarNeutral: v })) },
              ] as const).map(o => (
                <button type="button" key={o.id} data-wl="ohs-card" onClick={() => o.set(!o.on)} aria-pressed={o.on} aria-label={`OHS: ${o.label}`}
                  className="wl-toggle">
                  <span aria-hidden className="wl-check">{o.on ? <Icon name="check" size={14} aria-hidden /> : null}</span>
                  <span className="wl-tight">{o.label}</span>
                </button>
              ))}
            </div>
            <div className="wl-card wl-card--ok wl-mb-8">
              <div className={`wl-subhead ${(ohs.level === 'ok' ? 'wl-tone-ok' : (ohs.level === 'warn' ? 'wl-tone-warn' : 'wl-tone-danger'))}`}>OHS {ohs.totalScore}/6 {ohs.level.toUpperCase()} · fail {ohs.failed} {ohs.primaryDriver ? `· драйвер ${ohs.primaryDriver}` : ''}</div>
              <div className="wl-note wl-mt-4">{ohs.recommendation} {ohs.needsPhysio ? '· нужен физио' : ''}</div>
              <div className="wl-note wl-mt-4">Скрининг, не диагноз: провалы — повод проверить, а не ярлык.</div>
              {ohsRiskRank && (ohsRiskRank.high.length + ohsRiskRank.med.length + ohsRiskRank.low.length > 0) && (
                <div data-wl="ohs-risk" className="wl-note wl-mt-4">
                  Риск по сегментам:{ohsRiskRank.high.length ? <> <span className="wl-dot" data-tone="danger" aria-hidden="true" /> {ohsRiskRank.high.join(', ')}</> : null}{ohsRiskRank.med.length ? <> <span className="wl-dot" data-tone="warn" aria-hidden="true" /> {ohsRiskRank.med.join(', ')}</> : null}{ohsRiskRank.low.length ? <> <span className="wl-dot" data-tone="ok" aria-hidden="true" /> {ohsRiskRank.low.join(', ')}</> : null}
                </div>
              )}
              <div className="wl-note wl-mt-4">Нормы OHS_NORMS knee-to-wall ≥{OHS_NORMS.kneeToWallCm.optimal}см (cutoff {OHS_NORMS.kneeToWallCm.cutoff}), ankle {OHS_NORMS.ankleDeg.range}, hip {OHS_NORMS.hipFlexion}°/IR {OHS_NORMS.hipIR}°, shoulder {OHS_NORMS.shoulderFlexion}°</div>
            </div>
            {/* V4-C: история OHS */}
            <div className="wl-row wl-mb-8">
              <button type="button" data-wl="ohs-snap" onClick={takeOhsSnapshot} className="wl-btn wl-btn--ok"><Icon name="camera" size={14} aria-hidden /> Снимок OHS ({ohs.totalScore}/6)</button>
              {ohsTrend && <span className="wl-inline">Тренд ({ohsTrend.n}): {ohsTrend.delta > 0 ? '+' : ''}{ohsTrend.delta} {ohsTrend.delta >= 0 ? <Icon name="checkCircle" size={13} aria-hidden /> : <Icon name="alertTriangle" size={13} aria-hidden />}</span>}
            </div>
            <div className="wl-grid wl-grid--2 wl-grid--gap8 wl-mb-8">
              <label className="wl-field">Knee-to-wall Л, см<br /><input data-wl="ktw-l" value={state.kneeToWallL} onChange={e => setState(s => ({ ...s, kneeToWallL: e.target.value }))} placeholder="12" className="wl-mt-4 wl-input" /></label>
              <label className="wl-field">Knee-to-wall П, см<br /><input data-wl="ktw-r" value={state.kneeToWallR} onChange={e => setState(s => ({ ...s, kneeToWallR: e.target.value }))} placeholder="12" className="wl-mt-4 wl-input" /></label>
              <label className="wl-field">Голеностоп °<br /><input value={state.ankleDeg} onChange={e => setState(s => ({ ...s, ankleDeg: e.target.value }))} placeholder="35" className="wl-mt-4 wl-input" /></label>
            </div>
            {ktw.text && <div data-wl="ktw" className={`wl-note wl-mb-8 ${(ktw.isAsym ? 'wl-tone-warn' : 'wl-tone-ok')}`}><Icon name="ruler" size={13} aria-hidden /> {ktw.text} (1см ≈3.6°; гонио-катофф &lt;18.5°)</div>}
            <div className="wl-row wl-mb-8">
              <span className="wl-inline">Heel-raise retest 2.5см</span>
              <button type="button" onClick={() => setState(s => ({ ...s, heelRetest: 'better' }))} aria-pressed={state.heelRetest === 'better'} className="wl-pill">Лучше</button>
              <button type="button" onClick={() => setState(s => ({ ...s, heelRetest: 'same' }))} aria-pressed={state.heelRetest === 'same'} className="wl-pill">Без изменений</button>
              <button type="button" onClick={() => setState(s => ({ ...s, heelRetest: '' }))} className="wl-pill">Сброс</button>
            </div>
            <div className="wl-grid wl-grid--2 wl-grid--gap8">
              <label className="wl-field">Левая макс кг<br /><input value={state.leftMax} onChange={e => setState(s => ({ ...s, leftMax: e.target.value }))} placeholder="100" className="wl-mt-4 wl-input" /></label>
              <label className="wl-field">Правая макс кг<br /><input value={state.rightMax} onChange={e => setState(s => ({ ...s, rightMax: e.target.value }))} placeholder="102" className="wl-mt-4 wl-input" /></label>
            </div>
            {asymmetry && (
              <div className="wl-card wl-card--ok wl-mt-8">
                <div className={`wl-subhead ${(asymmetry.isCrit ? 'wl-tone-danger' : (asymmetry.isAsym ? 'wl-tone-warn' : 'wl-tone-ok'))}`}>Асимметрия {asymmetry.diff}% {asymmetry.isCrit ? 'CRITICAL ≥12%' : asymmetry.isAsym ? 'WARN ≥7%' : '— норма <7%'} {asymmetry.isAsym ? `→ слабее ${asymmetry.weaker}` : ''}</div>
                <div className="wl-note">Пороги Bezkorovainyi 7.16% квалиф /12.47% элита.</div>
              </div>
            )}
            {(() => {
              try {
                const mob = weakPoints.filter(wp => { try { return causeFor(wp)?.cause === 'mobility'; } catch { return false; } });
                // П1: точечные теги мобильности (OHS/KTW → упражнения), даже без выбранных фаз
                let ktwMin: number | null = null;
                try {
                  const l = parseFloat(state.kneeToWallL);
                  const r = parseFloat(state.kneeToWallR);
                  const vals = [l, r].filter((v) => Number.isFinite(v));
                  ktwMin = vals.length ? Math.min(...vals) : null;
                } catch { ktwMin = null; }
                const liftForMob = weakPoints[0] ? String(weakPoints[0]) : 'snatch_catch';
                const mt = tagsForMobility(ohs.failed, ktwMin, liftForMob);
                const mtNames = mt.tags.length
                  ? [...new Set(mt.tags.flatMap(tag => correctivesByError(tag).slice(0, 2).map(e => e.nameRu)))].slice(0, 3)
                  : [];
                if (!mob.length && !mtNames.length) return null;
                return (
                  <div data-wl="corrective-mobility" className="wl-card wl-card--tip wl-note wl-mt-8">
                    {mob.length > 0 && <div><Icon name="target" size={13} aria-hidden /> Причина — мобильность: {mob.map(wp => WL_WEAKPOINT_LABELS[wp] || wp).join(' · ')} → в Коррекции подобраны щадящие дозы (−5%)</div>}
                    {mtNames.length > 0 && <div className={mob.length ? 'wl-mt-4' : undefined}><Icon name="ruler" size={13} aria-hidden /> {mt.text} → гасится: {mtNames.join(' · ')}</div>}
                    <button type="button" onClick={() => setTab('correction')} className="wl-btn wl-btn--info wl-btn--block wl-mt-6">→ Открыть Коррекцию</button>
                  </div>
                );
              } catch { return null; }
            })()}
            {/* E9: антропометрия → хват/старт */}
            <div className="wl-card wl-mt-8">
              <div className="wl-subhead"><Icon name="ruler" size={13} aria-hidden /> Антропометрия — хват рывка</div>
              <div className="wl-grid wl-grid--auto-fit wl-mt-6">
                <label className="wl-field">Рост см<br /><input value={state.anthroHeight} onChange={e => setState(s => ({ ...s, anthroHeight: e.target.value }))} placeholder="180" className="wl-mt-4 wl-input" /></label>
                <label className="wl-field">Размах см<br /><input value={state.anthroArmSpan} onChange={e => setState(s => ({ ...s, anthroArmSpan: e.target.value }))} placeholder="182" className="wl-mt-4 wl-input" /></label>
                <label className="wl-field">Плечи см<br /><input value={state.anthroShoulder} onChange={e => setState(s => ({ ...s, anthroShoulder: e.target.value }))} placeholder="42" className="wl-mt-4 wl-input" /></label>
              </div>
              {anthro
                ? <div className="wl-mt-6"><div className="wl-note wl-tone-info">Размах {anthro.diffCm > 0 ? '+' : ''}{anthro.diffCm}см → {anthro.gripAdvice}</div><div className="wl-note wl-mt-2">{anthro.startAdvice}</div></div>
                : <div className="wl-note wl-mt-6">Введи рост + размах — посчитаем хват (Everett: широкий хват = риск промаха назад).</div>}
              <button type="button" data-wl="anthro-profile" onClick={applyAnthroToProfile} className="wl-btn wl-btn--info wl-btn--block wl-mt-6">→ Размах/плечи в профиль</button>
            </div>
            {/* E11: split-jerk ножницы L/R */}
            <div className="wl-card wl-mt-8">
              <div className="wl-subhead"><Icon name="move" size={13} aria-hidden /> Ножницы толчка — левая/правая впереди</div>
              <div className="wl-grid wl-grid--2 wl-grid--gap8 wl-mt-6">
                <label className="wl-field">Левая впереди кг<br /><input value={state.jerkLeftFwd} onChange={e => setState(s => ({ ...s, jerkLeftFwd: e.target.value }))} placeholder="95 нож" className="wl-mt-4 wl-input" /></label>
                <label className="wl-field">Правая впереди кг<br /><input value={state.jerkRightFwd} onChange={e => setState(s => ({ ...s, jerkRightFwd: e.target.value }))} placeholder="100 нож" className="wl-mt-4 wl-input" /></label>
              </div>
              {jerkAsym && <div className={`wl-note wl-mt-6 ${(jerkAsym.isCrit ? 'wl-tone-danger' : (jerkAsym.isAsym ? 'wl-tone-warn' : 'wl-tone-ok'))}`}>Ножницы {jerkAsym.diffPct}% {jerkAsym.isCrit ? 'CRITICAL ≥12%' : jerkAsym.isAsym ? 'WARN ≥7%' : '— норма'} — {jerkAsym.text}</div>}
              {jerkTrend && <div className="wl-note wl-mt-4">Тренд разницы ({jerkTrend.n} зам.): {jerkTrend.deltaPp > 0 ? '+' : ''}{jerkTrend.deltaPp} п.п. {jerkTrend.deltaPp <= 0 ? '— выравнивается' : '— растёт'}</div>}
              {(() => {
                try {
                  if (!jerkAsym?.isAsym) return null;
                  const names = [...new Set(correctivesByError('split_asym').slice(0, 2).map(e => e.nameRu))].slice(0, 3);
                  if (!names.length) return null;
                  return (
                    <div data-wl="corrective-split" className="wl-card wl-card--tip wl-note wl-mt-6">
                      <Icon name="target" size={13} aria-hidden /> Ножницы {jerkAsym.diffPct}% (≥7%) — асимметрия: {names.join(' · ')}
                      <button type="button" onClick={() => setTab('correction')} className="wl-btn wl-btn--info wl-btn--block wl-mt-6">→ Открыть Коррекцию</button>
                    </div>
                  );
                } catch { return null; }
              })()}
              <button type="button" data-wl="jerk-snap" onClick={takeJerkSnapshot} className="wl-btn wl-btn--info wl-btn--block wl-mt-6"><Icon name="camera" size={14} aria-hidden /> Снимок ножниц</button>
            </div>
            <button type="button" data-wl="ohs-profile" onClick={applyMobilityToProfile} className={`wl-btn wl-btn--lg wl-btn--block wl-mt-8 ${(ohs.failed > 0 ? 'wl-btn--info' : 'wl-btn--ok')}`}>→ Применить OHS в профиль {ohs.failed ? `(${ohs.failed}/6 → ${ohs.primaryDriver || 'ограничения'})` : '(OK)'}</button>
            <div className="wl-mt-8" data-wl="ortho-screen">
              <OrthoScreenCard compact />
            </div>
          </div>
        )}

        {tab === 'correction' && (
          <div className="wl-tab-body" data-wl="corrective">
            <div className="wl-section-title"><Icon name="target" size={15} aria-hidden /> Коррекция движений — структурировано: фаза → причина → упражнения с дозами</div>
            {!weakPoints.length && <div className="wl-card wl-note">Выбери 1–3 слабые фазы в табах Рывок/Взятие/Толчок/База — здесь соберётся коррекционный план с техникой и дозами.</div>}
            {weakPoints.length > 0 && (() => {
              let ordered: WLWeakPoint[] = weakPoints;
              try {
                const sev: Record<string, number> = {};
                for (const wp of weakPoints) {
                  try {
                    const c = causeFor(wp);
                    sev[wp] = c?.confidence === 'high' ? 3 : c?.confidence === 'med' ? 2 : 1;
                  } catch { sev[wp] = 0; }
                }
                ordered = correctionOrderFor(weakPoints, sev);
              } catch { ordered = weakPoints; }
              return (
                <div data-wl="corrective-order" className="wl-card wl-card--tip wl-note wl-mb-8">
                  <Icon name="target" size={13} aria-hidden /> Порядок коррекции (сначала раннее и грубое): {ordered.map((w, i) => `${i + 1}. ${WL_WEAKPOINT_LABELS[w] || w}`).join(' → ')}
                  {seasonPhase === 'comp' && <div className="wl-note wl-tone-warn wl-mt-2"><Icon name="award" size={13} aria-hidden /> Старт ≤21 дня: дозы −5%, силовые пики притоплены — только техника и праймеры</div>}
                  <div className="wl-note wl-note--dim wl-mt-2">Пересним фаз через 4–6 нед (кнопка «Фазы: снимок» ниже) — «ушло/висит» покажет что сработало</div>
                </div>
              );
            })()}
            {weakPoints.map(wp => {
              let cause: string | null = null;
              try { cause = causeFor(wp)?.cause ?? null; } catch { cause = null; }
              let list: ReturnType<typeof correctivesForWeakPoint> = [];
              try { list = correctivesForWeakPoint(wp, { cause: cause as any, level: taLevel, mobilityRestrictions: profileMobility, equipment: profileEquipment, fatigueSensitive: cause === 'fatigue', seasonPhase, limit: 5 }); } catch { list = []; }
              const pref = (state.preferredCorr || {})[wp];
              return (
                <div key={wp} data-wl="corrective-phase" className="wl-card wl-mb-8">
                  <div className="wl-subhead">[{TA_MOVEMENT_RU[movementOfWeak(wp)]}] {WL_WEAKPOINT_LABELS[wp] || wp}{cause ? <span className="wl-inline wl-tone-warn"> · причина: {(TA_WEAK_CAUSE_LABELS as Record<string, string>)[cause as string] || cause}</span> : null}</div>
                  {list.map(c => {
                    const d = planData ? simulateTACorrection(planData, { weakPoint: wp, corrId: c.id, sets: c.protocolAdj.sets, reps: c.protocolAdj.reps }) : null;
                    const isPref = pref === c.id;
                    const howNot = (() => { try { return correctiveHowNot(c.id); } catch { return null; } })();
                    const kg = (() => {
                      try {
                        const wm = (planData as any)?.workMax || {};
                        return estimateCorrectiveKg(c.id, c.protocolAdj.pct, wm);
                      } catch { return null; }
                    })();
                    return (
                      <div key={c.id} data-wl="corrective-pick" className="wl-card wl-card--compact wl-card--tip wl-mt-6" data-pref={isPref}>
                        <div className="wl-row">
                          <button type="button" onClick={() => togglePreferredCorr(wp, c.id)} aria-pressed={isPref} aria-label={`Выбрать ${c.nameRu}`} className="wl-star"><Icon name="star" size={16} aria-hidden /></button>
                          <div className="wl-subhead">{c.nameRu} <span className="wl-inline wl-tone-info">{c.protocolAdj.sets}×{c.protocolAdj.reps} @{c.protocolAdj.pct}%{kg ? ` (≈${kg} кг)` : ''} · RIR{c.protocolAdj.rir} · отдых {c.protocolAdj.restSeconds}с</span></div>
                        </div>
                        <div className="wl-note wl-mt-4"><Icon name="target" size={13} aria-hidden /> {c.cues[0] || ''}{c.cues[1] ? ` · ${c.cues[1]}` : ''}</div>
                        {howNot && <div className="wl-note wl-tone-danger wl-mt-2"><Icon name="alertTriangle" size={13} aria-hidden /> {howNot}</div>}
                        <div className="wl-note wl-mt-2"><Icon name="arrowUp" size={13} aria-hidden /> {c.progression} · <Icon name="arrowDown" size={13} aria-hidden /> {c.regression}</div>
                        <div className="wl-note wl-note--dim wl-mt-2">{c.matchReason} · {c.source}{d ? ` · Δ ${d.summary}` : ''}</div>
                      </div>
                    );
                  })}
                  {(() => {
                    let cxs: ReturnType<typeof complexesForWeakPoint> = [];
                    let prims: ReturnType<typeof primersForWeakPoint> = [];
                    try { cxs = complexesForWeakPoint(wp, { cause: cause as any }); } catch { cxs = []; }
                    try { prims = primersForWeakPoint(wp); } catch { prims = []; }
                    if (!cxs.length && !prims.length) return null;
                    return (
                      <div className="wl-mt-6">
                        {cxs.slice(0, 2).map(cx => {
                          const isCxPref = (state.preferredCorr || {})[wp] === cx.injectId && !!(state.preferredComplexProto || {})[wp];
                          const cxKg = (() => {
                            try {
                              const wm = (planData as any)?.workMax || {};
                              return estimateCorrectiveKg(cx.injectId, cx.protocol.pct, wm);
                            } catch { return null; }
                          })();
                          return (
                            <div key={cx.id} data-wl="corrective-complex" className="wl-card wl-card--compact wl-card--tip wl-note wl-mt-4" data-pref={isCxPref}>
                              <div className="wl-row">
                                <button type="button" onClick={() => togglePreferredComplex(wp, cx.id)} aria-pressed={isCxPref} aria-label={`Вставить комплекс ${cx.nameRu}`} className="wl-star"><Icon name="star" size={16} aria-hidden /></button>
                                <div className="wl-grow"><Icon name="layers" size={13} aria-hidden /> Комплекс: {cx.nameRu} ({cx.parts.join(' + ')}) — {cx.protocol.sets}×{cx.protocol.reps} @{cx.protocol.pct}%{cxKg ? ` (≈${cxKg} кг)` : ''} · {cx.cue}</div>
                              </div>
                            </div>
                          );
                        })}
                        {prims.slice(0, 3).length > 0 && (
                          <div data-wl="corrective-primer" className="wl-card wl-card--compact wl-card--ok wl-note wl-mt-4">
                            <Icon name="flame" size={13} aria-hidden /> Разминка-праймер (до работы): {prims.slice(0, 3).map(p => `${p.nameRu} ${p.dose}`).join(' · ')}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              );
            })}
            {weakPoints.length > 0 && (() => {
              let steps: ReturnType<typeof correctiveSessionFor> = [];
              let block: ReturnType<typeof correctiveBlockFor> = [];
              try {
                const causeMap: Record<string, any> = {};
                for (const wp of weakPoints) { try { causeMap[wp] = causeFor(wp)?.cause ?? null; } catch { causeMap[wp] = null; } }
                steps = correctiveSessionFor(weakPoints, causeMap, { level: taLevel, mobilityRestrictions: profileMobility, equipment: profileEquipment, fatigueSensitive: Object.values(causeMap).some((c) => c === 'fatigue'), seasonPhase });
                block = correctiveBlockFor(weakPoints, Math.max(4, Math.min(8, planAudit.workWeeks || 6)), { causeByWeak: causeMap as any, level: taLevel, mobilityRestrictions: profileMobility, equipment: profileEquipment, fatigueSensitive: Object.values(causeMap).some((c) => c === 'fatigue'), seasonPhase });
              } catch { steps = []; block = []; }
              return (
                <div className="wl-card wl-card--ok wl-mb-8">
                  <div className="wl-subhead wl-tone-ok"><Icon name="list" size={13} aria-hidden /> Коррекционная сессия 20–30 мин (техника → сила → стабильность)</div>
                  {steps.map(s => <div key={s.order} className="wl-note wl-mt-3">{s.order}. {s.nameRu} — {s.protocol.sets}×{s.protocol.reps} @{s.protocol.pct}% · {s.cue}</div>)}
                  {block.length > 0 && <div className="wl-note wl-mt-6"><Icon name="calendar" size={13} aria-hidden /> Волна {block.length} нед: {block.map(w => `Н${w.week} ${w.focus.split(' — ')[0]}`).join(' → ')}</div>}
                  {waveMixNote && <div data-wl="wave-mix" className="wl-note wl-tone-warn wl-mt-4"><Icon name="refresh" size={13} aria-hidden /> {waveMixNote}</div>}
                  <button type="button" data-wl="inject" onClick={handleInjectToPlan} className="wl-btn wl-btn--primary wl-btn-block wl-mt-8"><Icon name="syringe" size={14} aria-hidden /> Вставить коррекции в план (отмеченные — первыми)</button>
                </div>
              );
            })()}
          </div>
        )}
      </section>

      {/* Summary */}
      <section className="wl-panel wl-summary" aria-label="Итог и экспорт">
        <div className="wl-panel-head wl-summary-head">
          <div>
            <div className="wl-kicker">Итог</div>
            <div className="wl-panel-title" role="heading" aria-level={4}>Сводка, аудит плана и экспорт</div>
            <p className="wl-panel-hint">Выбранные фазы, покрытие плана, спец-блок, Sinclair и выгрузка отчёта.</p>
          </div>
        </div>
        <div className="wl-summary-line">Выбрано: {weakPoints.length ? weakPoints.map(w => WL_WEAKPOINT_LABELS[w] || w).join(' · ') : '— баланс'} {asymmetry?.isAsym ? `· асимметрия ${asymmetry.diff}%` : ''} · score {score} · ver {scoring.verification} {scoring.floors.join(' · ')}</div>
        <div className="wl-summary-findings">{scoring.findings.map(f => f.text).join(' · ')}</div>
        {/* E1: аудит плана ТА */}
        <div className="wl-card wl-mb-8">
          <div className="wl-subhead">
            <Icon name="list" size={13} aria-hidden /> Аудит плана: {planAudit.hasPlan ? `покрытие фаз ${planAudit.coveredCount}/${planAudit.totalCore} (${planAudit.coveragePct}%) · сетов ${planAudit.totalSets} · тоннаж ${(planAudit.totalTonnage / 1000).toFixed(1)}т` : 'план ТА не собран — собери в ТА-конструкторе'}
          </div>
          {planAudit.hasPlan && planAudit.missing.length > 0 && <div className="wl-note wl-tone-warn wl-mt-4">Нет в плане: {planAudit.missing.map(w => WL_WEAKPOINT_LABELS[w] || w).join(' · ')}</div>}
          {planAudit.hasPlan && planAudit.missing.length === 0 && <div className="wl-note wl-tone-ok wl-mt-4">Все 11 фаз двоеборья покрыты</div>}
          {planAudit.hasPlan && (
            <div data-wl="coverage" className="wl-row wl-row--gap4 wl-mt-6">
              {TA_CORE_PHASES.map(wp => {
                const c = planAudit.byPhase[wp];
                const isWorst = planAudit.worstPhase === wp;
                const short = ({ snatch_off_floor: 'рыв.отрыв', snatch_mid: 'рыв.серед', snatch_pull_under: 'рыв.уход', snatch_catch: 'рыв.сед', snatch_overhead: 'рыв.верх', clean_off_floor: 'вз.отрыв', clean_mid: 'вз.серед', clean_catch: 'вз.сед', jerk_dip: 'dip', jerk_drive: 'drive', jerk_lockout: 'замок' } as Record<string, string>)[wp] || wp;
                return (
                  <span key={wp} title={`${c.label}: ${ruCount(c.sets, RU_SETS)}`} className={`wl-chip-mini ${(isWorst ? 'wl-chip-mini--danger' : c.covered ? 'wl-chip-mini--ok' : '')}`}>{short} {c.sets}</span>
                );
              })}
            </div>
          )}
          {/* V7-B: вспомогательные фазы (присед/тяги/жим) — только покрытие, без разбора */}
          {planAudit.hasPlan && (
            <div className="wl-note wl-mt-6">
              Вспомогательные: {TA_AUX_PHASES.map(wp => {
                const c = planAudit.byPhase[wp];
                const short = ({ squat_bottom: 'прис.низ', squat_mid: 'прис.серед', pull_start: 'тяга.старт', pull_lockout: 'тяга.замок', press_start: 'жим.старт' } as Record<string, string>)[wp] || wp;
                return `${short} ${c.sets}`;
              }).join(' · ')} (разбор — через OHS/VBT)
            </div>
          )}
          {planAudit.hasPlan && planAudit.worstPhase && (
            <button type="button" data-wl="worst" onClick={selectWorstPhase} className="wl-btn wl-btn--info wl-mt-6">
              <Icon name="target" size={13} aria-hidden /> Худшая фаза: {WL_WEAKPOINT_LABELS[planAudit.worstPhase] || planAudit.worstPhase} ({ruCount(planAudit.byPhase[planAudit.worstPhase].sets, RU_SETS)}) → разобрать
            </button>
          )}
        </div>
        {level === 'critical' && <div className="wl-card wl-card--danger wl-note wl-tone-danger wl-mb-8"><Icon name="alertTriangle" size={14} aria-hidden /> CRITICAL — план будет урезан (MRV gate) и требует коррекции до пика. Рекомендуется OHS + VBT retest.</div>}
        {/* E5/E6: спец-блок + инъекция в план + откат */}
        {specPreview && specPreview.weakPoints.length > 0 && (
          <div className="wl-card wl-card--tip wl-mb-8">
            <div className="wl-subhead wl-tone-info"><Icon name="calendar" size={13} aria-hidden /> Спец-блок {specPreview.totalWeeks} нед: {specPreview.weeks.map(w => `Н${w.week} ${Object.values(w.targetSets)[0]}×5`).join(' · ')}</div>
            <div className="wl-note wl-mt-2">{specPreview.rationale[0]}</div>
            <div className="wl-row wl-mt-6">
              <button type="button" data-wl="inject" onClick={handleInjectToPlan} className="wl-btn wl-btn--primary wl-btn-grow"><Icon name="syringe" size={14} aria-hidden /> Вставить коррекции в план ({ruCount(specPreview.weakPoints.length, ['фаза', 'фазы', 'фаз'])} × все нед)</button>
              <button type="button" data-wl="ics" onClick={handleExportIcs} className="wl-btn wl-btn--lg"><Icon name="calendar" size={14} aria-hidden /> ICS</button>
              <label className="wl-field wl-field--inline">с нед<input data-wl="num" value={state.annualStartWeek} onChange={e => setState(s => ({ ...s, annualStartWeek: e.target.value }))} placeholder="1" className="wl-input wl-input--tiny" /></label>
              <label className="wl-field wl-field--inline">по<input data-wl="num" value={state.annualEndWeek} onChange={e => setState(s => ({ ...s, annualEndWeek: e.target.value }))} placeholder="—" className="wl-input wl-input--tiny" /></label>
              <button type="button" data-wl="annual" onClick={handleAnnualSync} className="wl-btn wl-btn--lg"><Icon name="calendar" size={14} aria-hidden /> В годовой синк</button>
              {hasInjectPrev && <button type="button" data-wl="rollback" onClick={handleRollbackInject} className="wl-btn wl-btn--lg"><Icon name="refresh" size={14} aria-hidden /> Откат</button>}
            </div>
          </div>
        )}
        {/* V3: прогресс двоеборья + Sinclair */}
        <div className="wl-card wl-mb-8">
          <div className="wl-subhead"><Icon name="chart" size={13} aria-hidden /> Прогресс двоеборья + Sinclair (IWF {progCycleEff})</div>
          <div className="wl-note wl-mt-2">Коэффициенты олимпийского цикла {progCycleEff} — при смене цикла сверь на iwf.sport</div>
          <div className="wl-grid wl-grid--auto-fit wl-mt-6">
            <label className="wl-field">Вес кг<br /><input value={state.progBw} onChange={e => setState(s => ({ ...s, progBw: e.target.value }))} placeholder={profileWeightKg ? String(profileWeightKg) : '80'} className="wl-mt-4 wl-input" /></label>
            <label className="wl-field">Рывок кг<br /><input value={state.progSnatch} onChange={e => setState(s => ({ ...s, progSnatch: e.target.value }))} placeholder="100" className="wl-mt-4 wl-input" /></label>
            <label className="wl-field">Толчок кг<br /><input value={state.progCj} onChange={e => setState(s => ({ ...s, progCj: e.target.value }))} placeholder="125" className="wl-mt-4 wl-input" /></label>
            <label className="wl-field">Возраст<br /><input data-wl="prog-age" value={state.progAge} onChange={e => setState(s => ({ ...s, progAge: e.target.value }))} placeholder="25" className="wl-mt-4 wl-input" /></label>
          </div>
          <div className="wl-row wl-mt-6">
            {(['male', 'female'] as const).map(sx => (
              <button type="button" key={sx} onClick={() => setState(s => ({ ...s, progSex: sx }))} aria-pressed={progSexEff === sx} className="wl-pill">{sx === 'male' ? 'Муж' : 'Жен'}</button>
            ))}
            {(['2025-2028', '2021-2024'] as const).map(cy => (
              <button type="button" key={cy} onClick={() => setState(s => ({ ...s, progCycle: cy }))} aria-pressed={progCycleEff === cy} className="wl-pill">{cy}</button>
            ))}
            <button type="button" data-wl="prog-snap" onClick={takeProgSnapshot} className="wl-btn wl-btn--info wl-ml-auto"><Icon name="camera" size={14} aria-hidden /> Снимок</button>
          </div>
          {progCalc && <div className="wl-note wl-tone-ok wl-mt-6">Сумма {progCalc.total}кг · коэфф {progCalc.coeff?.toFixed(4)} · Sinclair {progCalc.sinclair} ({progCalc.cycle}){progCalc.q != null ? ` · Q-points ${progCalc.q}` : ''}{progCalc.qm != null ? ` · Q-masters ${progCalc.qm}` : ''}</div>}
          {progTrend && <div className="wl-note wl-mt-4">Тренд ({progTrend.n} зам.): сумма {progTrend.totalDelta > 0 ? '+' : ''}{progTrend.totalDelta}кг · вес {progTrend.bwDelta > 0 ? '+' : ''}{progTrend.bwDelta}кг{progTrend.sinclairDelta != null ? ` · Sinclair ${progTrend.sinclairDelta > 0 ? '+' : ''}${progTrend.sinclairDelta}` : ''}{progTrend.bestSinclair != null ? ` · лучший ${progTrend.bestSinclair} (${progTrend.bestDate})` : ''}{progTrend.qDelta != null ? ` · Q ${progTrend.qDelta > 0 ? '+' : ''}${progTrend.qDelta}` : ''}{progTrend.bestQ != null ? ` · лучший Q ${progTrend.bestQ} (${progTrend.bestQDate})` : ''}</div>}
          {ageScaleNote && <div data-wl="age-scale" className="wl-note wl-mt-4"><Icon name="calendar" size={13} aria-hidden /> {ageScaleNote.note}</div>}
          <div className="wl-row wl-mt-6">
            <button type="button" data-wl="phase-snap" onClick={takePhaseSnapshot} className="wl-btn wl-btn--info"><Icon name="layers" size={14} aria-hidden /> Фазы: снимок ({weakPoints.length || 0})</button>
            {phaseTrend ? <span data-wl="phase-trend" className="wl-inline">{phaseTrend.text} · пересними через 4–6 нед</span> : <span className="wl-inline">Re-screen фаз: 2+ снимка покажут «ушло/висит»</span>}
          </div>
        </div>
        {weakPoints.length > 0 && (
          <div data-wl="bridge-preview" className="wl-card wl-card--ok wl-mb-6">
            <div className="wl-subhead wl-tone-ok"><Icon name="inbox" size={13} aria-hidden /> Что уедет в конструктор ({ruCount(weakPoints.length, ['фаза', 'фазы', 'фаз'])} · {specPreview?.totalWeeks ?? 0} нед спец-блока)</div>
            {weakPoints.map((wp) => {
              const pref = (state.preferredCorr || {})[wp];
              const top = top3For(wp);
              const ordered = pref ? [...top.filter((c) => c.id === pref), ...top.filter((c) => c.id !== pref)] : top;
              const c = ordered[0];
              return c ? <div key={wp} className="wl-note wl-mt-3">{WL_WEAKPOINT_LABELS[wp] || wp} → {c.name} {c.protocol.sets}×{c.protocol.reps} @{c.protocol.pct}%{pref === c.id ? ' · выбрано' : ''}</div> : null;
            })}
            {/* ROUND-10: честный пустой стейт под фильтрами зала/уровня (иначе фаза молча исчезает) */}
            {(() => {
              try {
                const empty = weakPoints.filter((wp) => top3For(wp).length === 0);
                if (!empty.length) return null;
                return (
                  <div data-wl="corrections-empty" className="wl-card wl-card--compact wl-card--warn wl-note wl-tone-warn wl-mt-4">
                    <Icon name="alertTriangle" size={13} aria-hidden /> Нет вариантов под фильтр зала/уровня для фаз: {empty.map((wp) => WL_WEAKPOINT_LABELS[wp] || wp).join(', ')} — ослабь фильтры или добавь снаряд (штангу).
                  </div>
                );
              } catch { return null; }
            })()}
            <div className="wl-note wl-mt-4">Инъекция в план — кнопкой ниже (отмеченные — первыми); мост — «Применить».</div>
          </div>
        )}
        <div className="wl-actionbar wl-exportbar">
          <button type="button" data-wl="apply-bottom" onClick={applyToConstructor} className="wl-btn wl-btn--primary wl-btn-grow">→ Применить в ТА-конструктор ({weakPoints.join(', ') || 'баланс'})</button>
          <button type="button" data-wl="export-html" onClick={handleExport} className="wl-btn wl-btn--lg"><Icon name="file" size={14} aria-hidden /> HTML</button>
          <button type="button" data-wl="print" onClick={handlePrint} className="wl-btn wl-btn--lg"><Icon name="share" size={14} aria-hidden /> Печать</button>
          <button type="button" data-wl="export-csv" onClick={handleExportCsv} className="wl-btn wl-btn--lg"><Icon name="download" size={14} aria-hidden /> CSV</button>
        </div>
      </section>
    </div>
  );
};

export default WLDiagnosticsHub;
