/**
 * LiftMasterCard.tsx — ЕДИНЫЙ ИНСТРУМЕНТ НА ДВИЖЕНИЕ (универсальный: 12 движений).
 *
 * 13 пронумерованных блоков (номера совпадают с навигацией 1…13):
 *   0. Антропометрия (настройка, вне нумерации, открыта отдельной карточкой)
 *   1. Безопасность и зачёт (red-flag / правила соревнований)
 *   2. Слабые мышцы (e1RM-тренд + выбор по циклу, BB-грануляр)
 *   3. Слабые точки (фаза срыва)
 *   4. Мёртвые точки (углы/сустав/биомеханика)
 *   5. Движение штанги (bar-path)
 *   6. Геометрия техники (technique_geometry — хват/локти/мост/ноги/кисть/траектория)
 *   7. VBT (скорость, LVP-калибровка)
 *   8. Видео-анализ (Kinovea CSV / оценка по записи)
 *   9. Срывы — дневник RPE≥8
 *  10. RIR-калибровка
 *  11. Коррекция мезоцикла (ACWR / монотонность / объём / RIR)
 *  12. Остальные лимитирующие факторы
 *  13. День старта (стратегия попыток)
 *
 * Все входы — живые: ACWR/монотонность из sRPE, объём/RIR из дневника,
 * VBT — только измеренные значения (без фабрикации «лучшего» замера).
 * Универсален для всех Lift (bench/squat/deadlift/ohp/row/pulldown/incline/sumo/biceps/triceps/calf/shrug), дефолт bench.
 * Срывы (StickingPointAnalysisCard) — ОТДЕЛЬНО: авто-анализ дневника RPE≥8, не ручной ввод.
 * Оставляет LimiterCalculatorCard как эксперт-режим (категория-first), данный мастер — lift-first.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { localIsoDate } from '../../../core/local-date';
import { dispatchTrainingOpenTab } from './training-open-tab';
import {
  LIMITER_CATEGORIES, limiterOptionsFor, analyzeLimiterOption, limiterOptionById,
  type LimiterOption, type LimiterCategory, type LimiterExerciseItem,
} from '../../../engines/pro/limiter-calculator.engine';
import { unifiedLiftDiagnosis, groupsForPhase } from '../../../engines/pro/unified-lift-diagnosis.engine';
import { barPathIssuesForLift, phaseForReps, type BarPathIssue } from '../../../engines/pro/lift-diagnostics.engine';
import { analyzePhaseAssistance, analyzeStickingCorrections, analyzeBarPathAssistance, protocolFromCycle } from '../../../engines/pro/lift-assistance.engine';
import { WEAK_POINTS_BY_LIFT, diagnoseWeakPoint, type Lift, type WeakPoint } from '../../../engines/lms/weakpoint-pl';
import { detectWeakMusclesByE1rm, snapshotWeakE1rm, diffWeakE1rm, type E1rmSnapshot } from '../../../engines/pro/weak-muscle-detection.engine';
import { diagnoseVelocity, thresholdForGoal, mvtForPLLift, lvrStale, adjustVelocityForMetric, metricConversion, calibrateLVP, dailyReadinessCheck, expectedVelocityFromCalib, rpeVbtDiscrepancy, trainingMax, velocityForPct, type VelocityLossThreshold, type VBTLift } from '../../../engines/pro/vbt.engine';
import { estimate1RMConsensus } from '../../../engines/pro/estimate1rm.engine';
import { epley1RM } from '../../../engines/e1rm';
import { meetAttemptsFor, warmupToOpener, MEET_STRATEGY_PCT_LABEL, type MeetStrategy } from '../../../engines/lms/competition-attempts';
import { daysBetweenIso } from '../../../engines/lms/pl-meet-registry.engine';
import { ruAdjCount, ruCount, RU_ADJ_PAUSED, RU_SETS, RU_SLICES } from '../../../engines/ru-plural';
import { relativeStrengthFullReport, type Sex } from '../../../engines/pro/relative-strength.engine';
import { getISOWeekNumber } from '../../../engines/workout-logger.engine';
import { getPLWeakGroupExerciseCandidates, diagnosticProtocolFromCycle } from '../../../engines/lms/lms-builder.engine';
import type { SRCycleTemplate } from '../../../data/lms-cycles/lms-types';
import { applyToPlanner } from './planner-bridge';
import { getExerciseById } from '../../../core/exercise-catalog';
import { parseKinoveaCSV, analyzeBarTracking, segmentBarReps, barRepOverlay, videoQualityForCapture, cameraAngleCheck, cameraAngleShortLine, sideConflictCheck, sideFrameConflict as sideFrameConflictOf, sessionAngleMismatch, barDriftDirection, meanVelocitySummary, barSpeedHeat, BAR_HEAT_COLORS, snapshotBarRep, compareBarSessions, barSetStats, barSetOverlay, heatSummary, scaleBarPoints, repSetIndex, type BarRepCamera, type BarTrackingResult, type BarRepSegment, type BarRepSnapshot, type VideoCaptureMeta, type VideoSide } from '../../../engines/strength-sport/strength-sport-video.engine';
import { barLoopFlag } from '../../../engines/pro/bar-path-core.engine';
import { diagnoseAsymmetry } from '../../../engines/pro/pl-asymmetry.engine';
import { RULE_CHECKS, checkLiftRules } from '../../../engines/pro/pl-competition-rules.engine';
import { RED_FLAGS, checkRedFlags, type RedFlagId } from '../../../engines/pro/pl-red-flags.engine';
import { buildMovementDiagnosticsHtml, buildMovementDiagnosticsCsv, buildTrajectorySvg, movementDiagnosticsFilename, buildHeatTrendCsv, type MovementDiagnosticsExportInput } from '../../../engines/pro/movement-diagnostics-export.engine';
import { renderTrajectoryPng, recordTrajectoryWebm, recordVideoWithOverlay, canRecordTrajectory, dataUrlToBlob, grabVideoFrame, openVideoFramesFrom, calibrationFromTaps, isCalibrationSane, calibrationFrameFit, calibrationFrameFitOf, mapTrackToVideo, referenceAngleCheck, referenceAngleCrossCheck, referenceSideCheck, referenceHorizontalCorrection, referencePrecisionNote, referenceMeasurementDrift, perspectiveTrackYForVideoY, perspectiveFromAnchors, isPerspectiveSane, perspectiveSkewPct, perspectiveLocalScale, perspectiveFrameFit, renderFrameWithMapping, mapTrackToVideoPerspective, type ReferenceAxis, type VideoCalibration, type PerspectiveCalibration, type VideoFrameSession } from '../../../engines/pro/trajectory-overlay.engine';
import { copyOrShareText, saveCsvApk, printHtmlApk, saveTextFileApk, saveBlobApk, shareOutcomeLabel } from '../../../core/apk-share';
import { VideoHubLinkCard } from './VideoHubLinkCard';
import StickingPointAnalysisCard from './StickingPointAnalysisCard';
import { RIRCalibrationCard } from './RIRCalibrationCard';
import MesoCorrectionCard from './MesoCorrectionCard';
import type { TrainingProfile } from './training-profile';

const ACCENT = 'var(--dl-accent, var(--accent))';
const DIM = 'var(--dl-muted, var(--text-muted))';
const FG = 'var(--dl-fg, var(--text))';
const LINE = 'var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))';
const PANEL = 'var(--dl-panel, var(--card-bg))';
const PANEL2 = 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))';
const ACCENT_SOFT = 'var(--dl-accent-soft, var(--accent-dim))';
const ACCENT_LINE = 'var(--dl-accent-line, var(--accent-line))';

const CARD: React.CSSProperties = {
  padding: 12, borderRadius: 12, background: PANEL,
  border: `1px solid ${LINE}`, marginTop: 8,
};
const btn: React.CSSProperties = { padding: '10px 12px', borderRadius: 10, cursor: 'pointer', fontSize: 11, fontWeight: 700, minHeight: 44 };
const LM_BTN_BASE: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, padding: '9px 13px', borderRadius: 12, cursor: 'pointer', fontSize: 11.5, fontWeight: 800, lineHeight: 1.2, textAlign: 'center' };
const LM_BTN_SOFT: React.CSSProperties = { ...LM_BTN_BASE, border: `1px solid ${ACCENT_LINE}`, background: ACCENT_SOFT, color: ACCENT };
const LM_BTN_GHOST: React.CSSProperties = { ...LM_BTN_BASE, border: `1px solid ${LINE}`, background: 'transparent', color: DIM };
const LM_BTN_PLAIN: React.CSSProperties = { ...LM_BTN_BASE, border: `1px solid ${LINE}`, background: PANEL2, color: FG };

// Точечные BB-упражнения секции «Слабые мышцы»: 12 изолятов по головкам (bb_*)
// + 8 ПЛ-спецдвижений. Экспортировано для теста: каждый id обязан существовать
// в EXERCISE_CATALOG (см. lift-master-card.test.tsx).
export const BB_GRANULAR_GROUPS: { id: string; label: string }[] = [
  {id:'bb_cable_upper', label:'Верх груди (ключичная)'}, {id:'bb_cable_mid', label:'Середина груди'}, {id:'bb_cable_lower', label:'Низ груди'},
  {id:'bb_lateral_mid', label:'Средняя дельта'}, {id:'bb_rear_cable', label:'Задняя дельта'}, {id:'bb_front_raise', label:'Передняя дельта'},
  {id:'bb_triceps_long', label:'Трицепс длинная'}, {id:'bb_triceps_lateral', label:'Трицепс латер.'}, {id:'bb_triceps_medial', label:'Трицепс медиал.'},
  {id:'bb_biceps_long', label:'Бицепс длинная'}, {id:'bb_biceps_short', label:'Бицепс короткая'}, {id:'bb_brachialis', label:'Брахиалис'},
  {id:'bench_floor', label:'Жим с пола (старт)'}, {id:'bench_board', label:'Жим с досок (дожим)'},
  {id:'deadlift_deficit', label:'Тяга с дефицитом (старт)'}, {id:'rack_pull', label:'Тяга с плинтов (дожим)'},
  {id:'squat_tempo', label:'Темповой присед'}, {id:'front_squat', label:'Фронтальный присед'},
  {id:'good_morning', label:'Гудморнинг (наклоны)'}, {id:'pl_bench_pause', label:'Жим с паузой (старт)'},
];
// ── сворачиваемые секции-«приборные панели» Blackline Lab ──
const collapsibleCard = (_accent: string): React.CSSProperties => ({
  padding: 0, overflow: 'hidden', borderRadius: 'var(--dl-radius, 12px)', marginTop: 8, scrollMarginTop: 64,
  background: PANEL, border: `1px solid ${LINE}`,
} as React.CSSProperties);
const headerBtnStyle = (_accent: string, isCollapsed: boolean): React.CSSProperties => ({
  width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
  minHeight: 54, padding: '10px 12px', cursor: 'pointer', border: 'none', textAlign: 'left' as const,
  /* Шапка секции — обычный в потоке (раньше была sticky top:0 и наезжала на контент). */
  position: 'static',
  background: 'transparent',
  borderBottom: isCollapsed ? 'none' : `1px solid ${LINE}`,
  color: FG,
  transition: 'background-color 0.15s ease',
} as React.CSSProperties);

const CATEGORY_COLOR: Record<LimiterCategory, { color: string; bg: string }> = {
  speed_strength: { color: 'var(--dl-warn, var(--warning))', bg: 'rgba(251,191,36,0.12)' },
  partial_amplitude: { color: 'var(--dl-accent, var(--accent))', bg: 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' },
  stabilization: { color: '#f97316', bg: 'rgba(249,115,22,0.12)' },
  contraction_mode: { color: 'var(--dl-accent, var(--accent))', bg: 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' },
  limiter_hypertrophy: { color: 'var(--dl-ok, var(--success))', bg: 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' },
  anthropometry: { color: 'var(--dl-accent, var(--accent))', bg: 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' },
  start_specific: { color: 'var(--dl-accent, var(--accent))', bg: 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' },
  grip_stiffness: { color: 'var(--dl-danger, var(--danger))', bg: 'rgba(251,113,133,0.12)' },
  coordination: { color: 'var(--dl-ok, var(--success))', bg: 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' },
  endurance_profile: { color: 'var(--dl-accent, var(--accent))', bg: 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' },
  technique_geometry: { color: 'var(--dl-accent, var(--accent))', bg: 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' },
};

const LIFT_RU: Record<Lift, string> = {
  bench: 'Жим лёжа', squat: 'Присед', deadlift: 'Становая тяга (классика)',
  ohp: 'Жим стоя', row: 'Тяга в наклоне', pulldown: 'Тяга верхнего блока', incline_press: 'Жим на наклонной',
  sumo: 'Становая тяга (сумо)', biceps: 'Подъём на бицепс',
  triceps: 'Трицепс', calf: 'Икры', shrug: 'Шраги (трапеции)',
};
const STRENGTH_CLASS_RU: Record<string, string> = {
  novice: 'Новичок', intermediate: 'Средний', advanced: 'Продвинутый', elite: 'Элита', world_class: 'Мировой уровень',
};
const PHASE_RU: Record<string, string> = {
  off_chest: 'Сход с груди', mid: 'Средняя точка', lockout: 'Дожим', start: 'Старт',
  bottom: 'Низ (выход из ямы)', sumo_start: 'Сумо: старт', sumo_lockout: 'Сумо: дожим',
  sumo_mid: 'Сумо: середина', ohp_start: 'Старт с плеч', ohp_mid: 'Середина', ohp_lockout: 'Дожим вверх',
  row_start: 'Старт (съём)', row_mid: 'Середина', row_squeeze: 'Сведение лопаток',
  pd_top: 'Верх (старт)', pd_mid: 'Середина', pd_squeeze: 'Сведение к груди',
  inc_off: 'Сход с груди (верх)', inc_mid: 'Середина', inc_lockout: 'Дожим',
  biceps_start: 'Старт', biceps_mid: 'Середина', biceps_top: 'Пик',
};
const ISSUE_RU: Record<BarPathIssue, string> = {
  forward_drift: 'Уход штанги вперёд',
  hips_shoot_up: 'Таз выстреливает вверх',
  good_morning: 'Good-morning присед',
  bar_loops: 'Петлеобразная траектория',
  asymmetric: 'Асимметрия сторон',
};

// ── слабые мышцы детали (копия из PlDeadpointsBarPathCard для parity) ──
const WEAK_MUSCLE_DETAIL: Array<{ id: string; label: string; subs: Array<{ sub: string; label: string; patterns: string[]; nameRe?: RegExp }> }> = [
  { id: 'chest', label: 'Грудь', subs: [
    { sub: 'upper', label: 'Верх груди', patterns: ['incline_push'] },
    { sub: 'lower', label: 'Низ груди', patterns: ['dip_push', 'decline_push'] },
    { sub: 'mid', label: 'Середина (изоляция)', patterns: ['isolation_chest'] },
  ]},
  { id: 'back', label: 'Спина', subs: [
    { sub: 'width', label: 'Широчайшие (ширина)', patterns: ['vertical_pull'] },
    { sub: 'thickness', label: 'Толщина (ромбовидные)', patterns: ['horizontal_pull'] },
    { sub: 'lats', label: 'Изоляция широчайших', patterns: ['isolation_back'] },
    { sub: 'rear_delt', label: 'Задние дельты', patterns: ['isolation_shoulders'] },
  ]},
  { id: 'legs', label: 'Ноги', subs: [
    { sub: 'quads', label: 'Квадрицепсы', patterns: ['lunge', 'isolation_legs_quad'] },
    { sub: 'hams', label: 'Бицепс бедра', patterns: ['isolation_legs_ham', 'hinge'] },
    { sub: 'glutes', label: 'Ягодицы', patterns: ['glute_squat', 'hinge'] },
    { sub: 'calves', label: 'Икры', patterns: ['isolation_calves'] },
  ]},
  { id: 'shoulders', label: 'Плечи', subs: [
    { sub: 'front', label: 'Передние дельты', patterns: ['isolation_shoulders'], nameRe: /передн|фронтальные|фронт|жим стоя|армейск/i },
    { sub: 'side', label: 'Средние дельты', patterns: ['isolation_shoulders'], nameRe: /средн|в сторону|в стороны|махи|подбородку/i },
    { sub: 'rear', label: 'Задние дельты', patterns: ['isolation_shoulders'], nameRe: /задн|в наклоне|к лицу|разведен/i },
  ]},
  { id: 'arms', label: 'Руки', subs: [
    { sub: 'biceps', label: 'Бицепс', patterns: ['isolation_arms'], nameRe: /бицепс|сгибан|молот|скотт|брахи|curl/i },
    { sub: 'triceps', label: 'Трицепс', patterns: ['isolation_arms'], nameRe: /трицепс|разгибан|француз|узким хватом|tricep/i },
  ]},
  { id: 'core', label: 'Кор', subs: [
    { sub: 'abs', label: 'Пресс', patterns: ['core'] },
    { sub: 'obliques', label: 'Косые/антиротация', patterns: ['rotation', 'anti_rotation'] },
  ]},
];

/** Упражнение из дневника → лифт. Варианты НЕ смешиваются:
 *  сумо ≠ классика, наклонный жим ≠ жим лёжа, фронтальный присед ≠ соревновательный,
 *  румынская тяга ≠ становая. Раньше широкие regex давали двойной учёт (e1RM, подсказка
 *  фазы и счётчик паузных сетов считались по чужим вариантам). Экспортировано для тестов. */
export function exerciseMatchesLift(name: string, lift: Lift): boolean {
  const n = String(name || '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
  if (!n) return false;
  const isSumo = /сумо|sumo/.test(n);
  const isIncline = /наклон|incline/.test(n);
  const isOhp = /жим.*(стоя|армейск|с плеч|вверх)|ohp|overhead|милитари|жим штанги стоя/.test(n);
  const isPulldown = /верхнего блока|pulldown|тяга.*блок/.test(n);
  const isRow = /тяга.*(наклон|в наклон|к поясу|к животу)|row/.test(n);
  const isDeadLike = /становая|deadlift/.test(n);
  const isRdl = /румынск|rdl|дефицит|плинт|rack pull|рама|на прямых ногах/.test(n);
  const isSquatLike = /присед|приседа|squat/.test(n);
  const isFrontSquat = /фронтальн|front|болгар|выпад|гоблет|box|ящик/.test(n);
  const isBenchLike = /жим.*(леж|груд)|bench|жим лежа/.test(n);
  switch (lift) {
    case 'bench': return isBenchLike && !isIncline && !isOhp;
    case 'incline_press': return isIncline && /жим|press|развод|fly|махи/.test(n);
    case 'ohp': return isOhp;
    case 'squat': return isSquatLike && !isSumo && !isFrontSquat;
    case 'sumo': return isSumo && !isSquatLike;
    case 'deadlift': return isDeadLike && !isSumo && !isRdl;
    case 'row': return isRow && !isPulldown;
    case 'pulldown': return isPulldown;
    case 'biceps': return /бицепс|biceps|curl|молот|брахи|сгибание.*рук/.test(n) && !/бедр|ног|hamstring|голен/.test(n);
    case 'triceps': return /трицепс|tricep|разгибание.*рук|француз|дожим узким/.test(n);
    case 'calf': return /икр|calf|подъем.*нос|подъём.*нос/.test(n);
    case 'shrug': return /шраг|shrug|трапец/.test(n);
    default: return false;
  }
}

const MASTER_KEY = 'he_lift_master_v1';
const TREND_KEY = 'he_lift_master_trend_v1';
/** История недельных срезов диагностики (B9): фаза/bar-path/слабые на дату. */
const HISTORY_KEY = 'he_lift_master_history_v1';

interface MasterHistoryEntry {
  ts: number; lift: Lift; phase: WeakPoint | ''; issues: BarPathIssue[]; weakCount: number; e1rmBest?: number | null;
  /** Доля медленных отрезков heatmap, % (только если траекторию реально разбирали). */
  slowPct?: number | null;
  /** Отклонение траектории (xLoop), см. */
  xLoopCm?: number | null;
  /** vmax концентрической фазы, м/с. */
  vmaxMS?: number | null;
}

/** Правдоподобные пределы метрик: мусор в localStorage не должен портить тренд. */
const inRange = (v: unknown, min: number, max: number): number | null => {
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? Math.round(n * 10) / 10 : null;
};

function loadMasterHistory(): MasterHistoryEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((h: any) => h && typeof h.ts === 'number' && typeof h.lift === 'string' && (h.e1rmBest == null || typeof h.e1rmBest === 'number'))
      .map((h: any) => ({
        ...h,
        slowPct: inRange(h.slowPct, 0, 100),
        xLoopCm: inRange(h.xLoopCm, 0, 200),
        vmaxMS: inRange(h.vmaxMS, 0, 10),
      }))
      .slice(-60) as MasterHistoryEntry[];
  } catch { return []; }
}
/** Один срез на лифт в неделю: тот же ISO-период — перезапись, иначе добавление (cap 60).
 *  Метрики, которых в новом срезе нет (CSV не разбирали), берутся из прежнего среза той же недели. */
function pushMasterHistory(entry: MasterHistoryEntry): MasterHistoryEntry[] {
  const arr = loadMasterHistory();
  const isoOf = (ts: number) => localIsoDate(new Date(ts));
  const weekOf = (ts: number) => `${getISOWeekNumber(isoOf(ts))}/${isoOf(ts).slice(0, 4)}`;
  const w = weekOf(entry.ts);
  const idx = arr.findIndex(h => h.lift === entry.lift && weekOf(h.ts) === w);
  if (idx >= 0) {
    const prev = arr[idx];
    arr[idx] = {
      ...prev, ...entry,
      e1rmBest: entry.e1rmBest ?? prev.e1rmBest ?? null,
      slowPct: entry.slowPct ?? prev.slowPct ?? null,
      xLoopCm: entry.xLoopCm ?? prev.xLoopCm ?? null,
      vmaxMS: entry.vmaxMS ?? prev.vmaxMS ?? null,
    };
  } else arr.push(entry);
  const trimmed = arr.slice(-60);
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed)); } catch {}
  return trimmed;
}

/** Одна неделя динамики heat для лифта. */
export interface HeatTrendRow { ts: number; slowPct: number; xLoopCm: number | null; vmaxMS: number | null }

/** Недели, где реально разбирали траекторию (есть heat-сводка), от старой к новой. */
export function weeklyHeatTrend(history: MasterHistoryEntry[], lift: Lift, limit = 6): HeatTrendRow[] {
  const rows = (Array.isArray(history) ? history : [])
    .filter(h => h && h.lift === lift && Number.isFinite(h.slowPct as number))
    .map(h => ({
      ts: h.ts,
      slowPct: Math.max(0, Math.min(100, Number(h.slowPct))),
      xLoopCm: Number.isFinite(h.xLoopCm as number) ? Number(h.xLoopCm) : null,
      vmaxMS: Number.isFinite(h.vmaxMS as number) ? Number(h.vmaxMS) : null,
    }))
    .sort((a, b) => a.ts - b.ts);
  return rows.slice(-Math.max(1, limit));
}

/** Вывод по недельной динамике: порог 3 п.п. — чтобы не выдавать шум за прогресс. */
export function heatTrendVerdict(rows: HeatTrendRow[]): { deltaSlowPct: number; text: string } | null {
  if (!Array.isArray(rows) || rows.length < 2) return null;
  const first = rows[0], last = rows[rows.length - 1];
  const deltaSlowPct = Math.round(last.slowPct - first.slowPct);
  const parts: string[] = [];
  if (deltaSlowPct <= -3) parts.push(`медленных отрезков меньше на ${Math.abs(deltaSlowPct)} п.п. — скорость держится`);
  else if (deltaSlowPct >= 3) parts.push(`медленных отрезков больше на ${deltaSlowPct} п.п. — срыв усиливается`);
  else parts.push(`доля медленных отрезков без изменений (±${Math.abs(deltaSlowPct)} п.п.)`);
  if (first.xLoopCm != null && last.xLoopCm != null) {
    parts.push(`xLoop ${first.xLoopCm.toFixed(1)} → ${last.xLoopCm.toFixed(1)} см`);
  }
  return { deltaSlowPct, text: parts.join(' · ') };
}

function loadTrend(): E1rmSnapshot | null {
  try {
    const raw = JSON.parse(localStorage.getItem(TREND_KEY) || 'null');
    if (!raw || typeof raw.ts !== 'number' || !raw.e1rms || typeof raw.e1rms !== 'object') return null;
    return raw as E1rmSnapshot;
  } catch { return null; }
}
function saveTrend(s: E1rmSnapshot) { try { localStorage.setItem(TREND_KEY, JSON.stringify(s)); } catch {} }

interface MasterState {
  lift: Lift;
  phase: WeakPoint | '';
  issues: BarPathIssue[];
  selectedGeom: Record<string, string[]>;
  daysGeom: Record<string, number[]>;
  selectedDiag: Record<string, string[]>;
  daysDiag: Record<string, number[]>;
  weakMuscleGroups: string[];
  weakMuscleSubs: string[];
  asymSide: 'left' | 'right' | null;
  asymL: string; asymR: string;
  vbtBest: string; vbtLast: string; vbtWeight: string;
  vbtGoal: string; vbtUpdatedAt: number | null;
  /** Пауза в нижней точке, мс (ввод + персист + экспорт). */
  vbtPauseMs: string;
  /**
   * Метрика скорости датчика. Персистится, потому что от неё зависит шкала: сброс
   * «Пиковая → Средняя» при перезагрузке молча менял бы зону MVT и e1RM.
   */
  vbtMetric?: 'mcv' | 'mpv' | 'peak';
  /** Порог потери скорости, % — по нему выносится вердикт, поэтому он тоже настройка, а не ввод сессии. */
  vbtThreshold?: VelocityLossThreshold;
  /** Фазовая асимметрия L/R (старт/середина/дожим) — персистится, идёт в диагноз/экспорт. */
  asymPhase: { startL: string; startR: string; midL: string; midR: string; lockL: string; lockR: string };
  /** Двойной сенсор (скорости втулок L/R) — персистится. */
  dualSensor: { left: string; right: string };
  /** Фаза/bar-path по каждому движению: один общий state терял выбор при переключении лифта. */
  perLift: Record<string, { phase: WeakPoint | ''; issues: BarPathIssue[] }>;
  redFlags: RedFlagId[];
  ruleChecks: Record<string, boolean>;
  /** День старта (секция 11): дата, стратегия, соревновательные ПМ. */
  meetDate: string;
  meetStrategy: MeetStrategy;
  meetMaxS: string; meetMaxB: string; meetMaxD: string;
  /** LVP-калибровка per-lift (начало/наклон, м/с): персистентная готовность между сессиями. */
  lvp: Record<string, { slope: number; intercept: number; r2: number }>;
  /** Параметры захвата видео: влияют на достоверность xLoop/vmax (Shah 2026). */
  capture: { heightM: string; distM: string; side: string; device: string };
  /** Прошлая серия повторов per-lift — для сравнения «прошлая сессия vs текущая». */
  series?: Record<string, { savedAt: number; weightKg?: number | null; reps: BarRepSnapshot[] }>;
  /** Калибровка «см → пиксель видео» per-lift: без неё траектория рисуется панелью. */
  videoCalib?: Record<string, VideoCalibration>;
  /** Смещение начала трека относительно начала видео, с (per-lift). */
  videoOffsetSec?: Record<string, number>;
  /** Перспективная калибровка по 3 кадрам (камера под углом); приоритетнее единого масштаба. */
  videoPersp?: Record<string, PerspectiveCalibration>;
  /**
   * Ракурс, измеренный по эталону в кадре (per-lift). Хранится результат, а не тапы:
   * тапы живут в пикселях конкретного кадра, а угол — свойство съёмки этой сессии.
   */
  refAngle?: Record<string, {
    azimuthDeg: number;
    /** observed / expected: при эталоне поперёк движения это cos φ, вдоль штанги — sin φ. */
    ratio: number;
    /** cos φ из замера: именно он сжимает горизонталь кадра (1 — камера в плоскости). */
    cosPhi?: number | null;
    /** Относительная точность cos φ, %: у оси «вдоль штанги» она усиливается у фронта. */
    cosPhiRelErrPct?: number | null;
    /** По какой оси мерили: формула угла зависит от неё, поэтому она хранится. */
    axis?: 'across' | 'along';
    lengthCm: number;
    atSec: number | null;
    /** Длина эталона в пикселях кадра — задаёт точность поправки (±тап/длина). */
    spanPx?: number | null;
    /**
     * Чем подтверждён угол: `'both'` — вторым эталоном на другой оси (cos²+sin²≈1).
     * Поле есть только у подтверждённого замера: «не проверено» — это отсутствие поля,
     * а не отдельное значение, которое можно перепутать с «проверено и не сошлось».
     */
    checked?: 'both';
    /** Расхождение осей, %: cos² φ + sin² φ − 1 в процентах (0 — идеально). */
    crossDevPct?: number;
    /**
     * Сторона камеры, **измеренная по кадру** (порядок концов поперечного эталона).
     * Поле есть только у замера: «сторона из параметров» — это отсутствие поля, чтобы
     * отчёт не выдал заявленное за измеренное.
     */
    side?: 'left' | 'right';
    /** Замер стороны шёл по зеркальному кадру: без этого бита знак в отчёте не пересчитать. */
    sideMirrored?: boolean;
  }>;
  /** Длина эталона в кадре, см: скамья (поперёк движения) или гриф между насечками (вдоль штанги). */
  refLengthCm?: string;
  /** Ось эталона, выбранная пользователем: 'across' по умолчанию. */
  refAxis?: 'across' | 'along';
  /**
   * Какой конец эталона отмечен первым: у головы (жим) / вперёд (стоя). Один этот бит
   * превращает порядок тапов в **измеренную** сторону камеры, поэтому он хранится.
   */
  refHeadFirst?: boolean;
  /** Зеркальная запись (селфи-камера): кадр перевёрнут, порядок концов обратный. */
  refMirror?: boolean;
}

function isRecord(v: unknown): v is Record<string, unknown> { return !!v && typeof v === 'object' && !Array.isArray(v); }
function cleanStringMap(raw: unknown): Record<string, string[]> {
  if (!isRecord(raw)) return {};
  const out: Record<string, string[]> = {};
  for (const [k, list] of Object.entries(raw)) {
    if (!Array.isArray(list)) continue;
    const names = list.filter((n): n is string => typeof n === 'string').slice(0, 40);
    if (names.length) out[k.slice(0,120)] = names;
  }
  return out;
}
function cleanDayMap(raw: unknown): Record<string, number[]> {
  if (!isRecord(raw)) return {};
  const out: Record<string, number[]> = {};
  for (const [k, list] of Object.entries(raw)) {
    if (!Array.isArray(list)) continue;
    const days = list.filter((d): d is number => typeof d === 'number' && Number.isFinite(d) && d>=1 && d<=7).slice(0,7);
    if (days.length) out[k.slice(0,120)] = days;
  }
  return out;
}
function loadMaster(): MasterState {
  try {
    const raw = JSON.parse(localStorage.getItem(MASTER_KEY) || 'null');
    if (!isRecord(raw)) throw new Error('bad');
    const allowedLifts = Object.keys(WEAK_POINTS_BY_LIFT) as Lift[];
    const lift: Lift = allowedLifts.includes(raw.lift as Lift) ? (raw.lift as Lift) : 'bench';
    const phases = (WEAK_POINTS_BY_LIFT[lift] ?? []) as string[];
    const phase = typeof raw.phase === 'string' && phases.includes(raw.phase) ? raw.phase as WeakPoint : '' as WeakPoint | '';
    const issues = Array.isArray(raw.issues) ? (raw.issues as BarPathIssue[]).filter(i => barPathIssuesForLift(lift).includes(i)) : [];
    return {
      lift, phase, issues,
      selectedGeom: cleanStringMap(raw.selectedGeom),
      daysGeom: cleanDayMap(raw.daysGeom),
      selectedDiag: cleanStringMap(raw.selectedDiag),
      daysDiag: cleanDayMap(raw.daysDiag),
      weakMuscleGroups: Array.isArray(raw.weakMuscleGroups) ? raw.weakMuscleGroups.filter((g: unknown): g is string => typeof g==='string' && WEAK_MUSCLE_DETAIL.some(d=>d.id===g)) : [],
      weakMuscleSubs: Array.isArray(raw.weakMuscleSubs) ? raw.weakMuscleSubs.filter((s: unknown) => typeof s==='string' && (s as string).includes('|')) as string[] : [],
      asymSide: raw.asymSide==='left'||raw.asymSide==='right'?raw.asymSide:null,
      asymL: typeof raw.asymL==='string'?raw.asymL.slice(0,20):'',
      asymR: typeof raw.asymR==='string'?raw.asymR.slice(0,20):'',
      vbtBest: typeof raw.vbtBest==='string'?raw.vbtBest.slice(0,20):'',
      vbtLast: typeof raw.vbtLast==='string'?raw.vbtLast.slice(0,20):'',
      vbtWeight: typeof raw.vbtWeight==='string'?raw.vbtWeight.slice(0,20):'',
      vbtGoal: typeof raw.vbtGoal==='string'?raw.vbtGoal.slice(0,20):'strength',
      vbtUpdatedAt: typeof raw.vbtUpdatedAt==='number' && Number.isFinite(raw.vbtUpdatedAt) ? raw.vbtUpdatedAt : null,
      vbtPauseMs: typeof raw.vbtPauseMs==='string'?raw.vbtPauseMs.slice(0,10):'',
      vbtMetric: raw.vbtMetric === 'peak' ? 'peak' : raw.vbtMetric === 'mpv' ? 'mpv' : 'mcv',
      vbtThreshold: cleanVbtThreshold(raw.vbtThreshold),
      asymPhase: cleanAsymPhase(raw.asymPhase),
      dualSensor: cleanDualSensor(raw.dualSensor),
      perLift: cleanPerLift(raw.perLift),
      redFlags: Array.isArray(raw.redFlags) ? raw.redFlags.filter((f: unknown): f is RedFlagId => f === 'sharp_pain' || f === 'swelling' || f === 'numbness' || f === 'dizzy' || f === 'painful_click') : [],
      ruleChecks: cleanRuleChecks(raw.ruleChecks),
      meetDate: typeof raw.meetDate === 'string' ? raw.meetDate.slice(0, 10) : '',
      meetStrategy: raw.meetStrategy === 'conservative' || raw.meetStrategy === 'aggressive' ? raw.meetStrategy : 'balanced',
      meetMaxS: typeof raw.meetMaxS === 'string' ? raw.meetMaxS.slice(0, 20) : '',
      meetMaxB: typeof raw.meetMaxB === 'string' ? raw.meetMaxB.slice(0, 20) : '',
      meetMaxD: typeof raw.meetMaxD === 'string' ? raw.meetMaxD.slice(0, 20) : '',
      lvp: cleanLvp(raw.lvp),
      capture: cleanCapture(raw.capture),
      series: cleanSeries(raw.series),
      videoCalib: cleanVideoCalib(raw.videoCalib),
      videoOffsetSec: cleanVideoOffset(raw.videoOffsetSec),
      videoPersp: cleanVideoPersp(raw.videoPersp),
      refAngle: cleanRefAngle(raw.refAngle),
      refLengthCm: typeof raw.refLengthCm === 'string' ? raw.refLengthCm.slice(0, 6) : '',
      refAxis: raw.refAxis === 'along' ? 'along' : 'across',
      refHeadFirst: raw.refHeadFirst !== false,
      refMirror: raw.refMirror === true,
    };
  } catch { return { lift:'bench', phase:'' as WeakPoint|'', issues:[], selectedGeom:{}, daysGeom:{}, selectedDiag:{}, daysDiag:{}, weakMuscleGroups:[], weakMuscleSubs:[], asymSide:null, asymL:'', asymR:'', vbtBest:'', vbtLast:'', vbtWeight:'', vbtGoal:'strength', vbtUpdatedAt:null, vbtPauseMs:'', asymPhase:{ startL:'', startR:'', midL:'', midR:'', lockL:'', lockR:'' }, dualSensor:{ left:'', right:'' }, perLift:{}, redFlags:[], ruleChecks:{}, meetDate:'', meetStrategy:'balanced' as MeetStrategy, meetMaxS:'', meetMaxB:'', meetMaxD:'', lvp:{}, capture:{ heightM:'', distM:'', side:'', device:'' }, series:{}, videoCalib:{}, videoOffsetSec:{}, videoPersp:{}, refAngle:{}, refLengthCm:'', refAxis:'across' as const, refHeadFirst:true, refMirror:false }; }
}
function saveMaster(s: MasterState) { try{ localStorage.setItem(MASTER_KEY, JSON.stringify(s)); }catch{} }
/** VL-порог: настройка вердикта, а не замер. Мусор и выход за 5–60 % → 20 % (значение по умолчанию). */
function cleanVbtThreshold(raw: unknown): VelocityLossThreshold {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 5 && n <= 60 ? (Math.round(n) as VelocityLossThreshold) : 20;
}
function cleanRuleChecks(raw: unknown): Record<string, boolean> {
  if (!isRecord(raw)) return {};
  const out: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'boolean') out[k.slice(0, 80)] = v;
  }
  return out;
}

/** Параметры захвата: только известные ракурсы/устройства, числа как строки ввода. */
function cleanCapture(raw: unknown): MasterState['capture'] {
  const o = isRecord(raw) ? raw : {};
  const str = (v: unknown, max = 8) => (typeof v === 'string' ? v.slice(0, max) : '');
  const side = o.side === 'left' || o.side === 'right' || o.side === 'front' ? o.side : '';
  const device = o.device === 'kinovea' || o.device === 'enode' || o.device === 'phone' ? o.device : '';
  return { heightM: str(o.heightM), distM: str(o.distM), side, device };
}

/** Перспективные калибровки: только те, что проходят проверку движка (иначе линия наврала бы). */
function cleanVideoPersp(raw: unknown): Record<string, PerspectiveCalibration> {
  if (!isRecord(raw)) return {};
  const out: Record<string, PerspectiveCalibration> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k.length > 20 || !isRecord(v) || !Array.isArray(v.anchors)) continue;
    const anchors = v.anchors.slice(0, 8).map((a: any) => ({
      timeSec: Number(a?.timeSec), trackX: Number(a?.trackX), trackY: Number(a?.trackY),
      videoX: Number(a?.videoX), videoY: Number(a?.videoY),
    }));
    const c: PerspectiveCalibration = {
      anchors,
      vA: Number(v.vA), vB: Number(v.vB), vC: Number(v.vC), fitPx: Number(v.fitPx),
      ...(v.mirrorX === true ? { mirrorX: true } : {}),
      // Размеры кадра — только парой: одинокое значение бессмысленно для проверки попадания.
      ...(Number(v.frameW) > 0 && Number(v.frameH) > 0
        ? { frameW: Number(v.frameW), frameH: Number(v.frameH) }
        : {}),
    };
    if (isPerspectiveSane(c)) out[k] = c;
  }
  return out;
}

/**
 * Ракурс по эталону: угол в 0…90°, положительный ratio (это cos φ) и осмысленная
 * длина. Мусор отбрасывается — иначе вердикт «камера в плоскости» и поправка
 * горизонтали строились бы на битом замере.
 */
function cleanRefAngle(raw: unknown): NonNullable<MasterState['refAngle']> {
  if (!isRecord(raw)) return {};
  const out: NonNullable<MasterState['refAngle']> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k.length > 20 || !isRecord(v)) continue;
    const deg = Number(v.azimuthDeg);
    const lengthCm = Number(v.lengthCm);
    const ratio = Number(v.ratio);
    if (!(deg >= 0 && deg <= 90) || !(lengthCm > 0 && lengthCm <= 500)) continue;
    // ratio > 1.12 — это не угол, а эталон ближе камеры/не та длина (см. referenceAngleCheck).
    if (!(ratio > 0) || ratio > 1.12) continue;
    const atSec = typeof v.atSec === 'number' && Number.isFinite(v.atSec) && v.atSec >= 0 ? v.atSec : null;
    const spanRaw = Number(v.spanPx);
    const spanPx = Number.isFinite(spanRaw) && spanRaw > 0 ? spanRaw : null;
    const axis: 'across' | 'along' = v.axis === 'along' ? 'along' : 'across';
    // cos φ ∈ (0, 1.12]: за 1 он быть не может, а 0 — камера под прямым углом (замер бесполезен).
    const cosRaw = Number(v.cosPhi);
    const cosPhi = Number.isFinite(cosRaw) && cosRaw > 0 && cosRaw <= 1.12 ? cosRaw : null;
    const errRaw = Number(v.cosPhiRelErrPct);
    const cosPhiRelErrPct = Number.isFinite(errRaw) && errRaw >= 0 ? errRaw : null;
    // Сверка вторым эталоном: сохраняется только как факт «проверено», вместе с
    // расхождением. Без числа расхождения флаг ничего не доказывает — не храним.
    const devRaw = Number(v.crossDevPct);
    const crossDevPct = Number.isFinite(devRaw) && Math.abs(devRaw) <= 50 ? devRaw : null;
    const checked: 'both' | undefined = v.checked === 'both' && crossDevPct != null ? 'both' : undefined;
    // Сторона по кадру: только известные значения; «front» сюда не попадает — впереди
    // порядок концов не читается, и признавать такой замер стороной нельзя.
    const side: 'left' | 'right' | undefined = v.side === 'left' || v.side === 'right' ? v.side : undefined;
    out[k] = {
      azimuthDeg: Math.round(deg), ratio, lengthCm, atSec, spanPx, axis, cosPhi, cosPhiRelErrPct,
      ...(checked ? { checked, crossDevPct: crossDevPct as number } : {}),
      ...(side ? { side, ...(v.sideMirrored === true ? { sideMirrored: true } : {}) } : {}),
    };
  }
  return out;
}

/** Смещения трека: только конечные неотрицательные секунды в разумных пределах. */
function cleanVideoOffset(raw: unknown): Record<string, number> {
  if (!isRecord(raw)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k.length > 20) continue;
    const n = Number(v);
    if (Number.isFinite(n) && n >= 0 && n <= 600) out[k] = Math.round(n * 100) / 100;
  }
  return out;
}

/** Прошлые серии повторов: только конечные числа, ≤12 повторов по ≤24 точки.
 *  Bit-мусор в localStorage не должен ломать сравнение сессий. */
function cleanSeries(raw: unknown): NonNullable<MasterState['series']> {
  if (!isRecord(raw)) return {};
  const out: NonNullable<MasterState['series']> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (key.length > 20 || !isRecord(val)) continue;
    const savedAt = Number(val.savedAt);
    if (!Number.isFinite(savedAt) || savedAt <= 0) continue;
    const repsRaw = Array.isArray(val.reps) ? val.reps : [];
    const reps: BarRepSnapshot[] = [];
    for (const r of repsRaw.slice(0, 12)) {
      if (!isRecord(r)) continue;
      const vmax = Number(r.vmax), xLoop = Number(r.xLoop), amplitude = Number(r.amplitude), index = Number(r.index);
      if (!Number.isFinite(vmax) || !Number.isFinite(xLoop) || !Number.isFinite(amplitude)) continue;
      const pts: Array<[number, number]> = [];
      for (const p of Array.isArray(r.points) ? r.points.slice(0, 24) : []) {
        if (!Array.isArray(p) || p.length < 2) continue;
        const x = Number(p[0]), y = Number(p[1]);
        if (Number.isFinite(x) && Number.isFinite(y)) pts.push([x, y]);
      }
      const azRaw = Number(r.angleDeg);
      const cosRaw2 = Number(r.cosPhi);
      const camera = Number.isFinite(cosRaw2) && cosRaw2 > 0 && cosRaw2 <= 1.12
        ? { cosPhi: cosRaw2, angleDeg: Number.isFinite(azRaw) && azRaw >= 0 && azRaw <= 90 ? Math.round(azRaw) : null }
        : undefined;
      // Средняя скорость: только правдоподобное значение, иначе поля просто нет.
      const vmRaw = Number(r.vMean);
      const vMean = Number.isFinite(vmRaw) && vmRaw > 0 && vmRaw < 20 ? Math.round(vmRaw * 100) / 100 : null;
      reps.push({ index: Number.isFinite(index) ? index : reps.length + 1, vmax, xLoop, amplitude, points: pts, setIndex: (() => { const s = Number(r.setIndex); return Number.isFinite(s) && s > 0 ? Math.round(s) : undefined; })(), ...(camera ? { cosPhi: camera.cosPhi, ...(camera.angleDeg != null ? { angleDeg: camera.angleDeg } : {}) } : {}), ...(vMean != null ? { vMean } : {}) });
    }
    if (reps.length) {
      const w = Number(val.weightKg);
      out[key] = { savedAt, reps, ...(Number.isFinite(w) && w > 0 ? { weightKg: Math.round(w * 10) / 10 } : {}) };
    }
  }
  return out;
}

/** Калибровки «см → пиксель видео»: только конечные числа в правдоподобных пределах. */
function cleanVideoCalib(raw: unknown): Record<string, VideoCalibration> {
  if (!isRecord(raw)) return {};
  const out: Record<string, VideoCalibration> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k.length > 20 || !isRecord(v)) continue;
    const c: VideoCalibration = {
      videoX: Number(v.videoX), videoY: Number(v.videoY),
      trackX: Number(v.trackX), trackY: Number(v.trackY),
      pxPerCm: Number(v.pxPerCm),
      ...(v.mirrorX === true ? { mirrorX: true } : {}),
      // Размеры кадра — только парой: одинокое значение бессмысленно для проверки попадания.
      ...(Number(v.frameW) > 0 && Number(v.frameH) > 0
        ? { frameW: Number(v.frameW), frameH: Number(v.frameH) }
        : {}),
    };
    if (isCalibrationSane(c)) out[k] = c;
  }
  return out;
}

/** LVP-калибровки per-lift: только конечные числа, ключ = имя лифта. */function cleanLvp(raw: unknown): Record<string, { slope: number; intercept: number; r2: number }> {
  if (!isRecord(raw)) return {};
  const out: Record<string, { slope: number; intercept: number; r2: number }> = {};
  for (const [k, v] of Object.entries(raw)) {
    const o = v as { slope?: unknown; intercept?: unknown; r2?: unknown } | null;
    if (o && typeof o.slope === 'number' && Number.isFinite(o.slope)
      && typeof o.intercept === 'number' && Number.isFinite(o.intercept)
      && typeof o.r2 === 'number' && Number.isFinite(o.r2)) {
      out[k.slice(0, 40)] = { slope: o.slope, intercept: o.intercept, r2: o.r2 };
    }
  }
  return out;
}

/** Раскрытые по умолчанию разделы: «Безопасность» и «Слабые мышцы» (первый вход).
 *  Остальные свёрнуты — иначе SSR-рендер раздувается до ~214 КБ и ~500 кнопок. */
export const DEFAULT_COLLAPSED: Record<string, boolean> = {
  secAnthro: true, sec2: true, sec3: true, sec4: true, sec5: true, sec6: true,
  secVideo: true, sec7: true, sec8: true, sec9: true, sec10: true, secMeet: true,
};

/** Множество допустимых id движений — единый источник для валидации персиста. */
export const ALL_LIFTS = Object.keys(LIFT_RU) as Lift[];
const isLiftId = (v: unknown): v is Lift => typeof v === 'string' && (ALL_LIFTS as string[]).includes(v);

/** Карта блоков хаба: навигация, поиск и «быстрый старт» прыгают по одному списку.
 *  words — то, что реально ищут («видео», «xLoop», «1ПМ»), а не текст заголовка. */
export const HUB_SECTIONS: Array<{ id: string; label: string; key: string; words: string }> = [
  { id: 'sec-0', label: 'Антропометрия', key: 'secAnthro', words: 'размах рук ширина плеч хват локти геометрия' },
  { id: 'sec-1', label: '1 Безопасность', key: 'sec0', words: 'красные флаги правила зачёт соревнование травмы' },
  { id: 'sec-2', label: '2 Слабые мышцы', key: 'sec1', words: 'мышцы отставание e1rm дневник' },
  { id: 'sec-3', label: '3 Слабые точки', key: 'sec2', words: 'фаза движения стикинг point срыв' },
  { id: 'sec-4', label: '4 Мёртвые точки', key: 'sec3', words: 'мёртвая точка диапазон угол' },
  { id: 'sec-5', label: '5 Траектория', key: 'sec4', words: 'bar path траектория xloop отклонения' },
  { id: 'sec-6', label: '6 Геометрия', key: 'sec5', words: 'углы геометрия техника' },
  { id: 'sec-7', label: '7 VBT', key: 'sec6', words: 'скорость vbt м/с lvp 1пм порог vl вес дневник подстановка' },
  { id: 'sec-8', label: '8 Видео', key: 'secVideo', words: 'видео csv kinovea серия повторов heatmap экспорт png webm калибровка кадра пиксель px см смещение трека mp4 динамика тренд недели heat перспектива проектив угол камера' },
  { id: 'sec-9', label: '9 Срывы', key: 'sec7', words: 'срывы дневник rpe тяжёлые подходы' },
  { id: 'sec-10', label: '10 RIR', key: 'sec8', words: 'rir калибровка bias' },
  { id: 'sec-11', label: '11 Мезо', key: 'sec9', words: 'мезо объём подходы коррекция' },
  { id: 'sec-12', label: '12 Лимитеры', key: 'sec10', words: 'лимитеры ограничители приоритет' },
  { id: 'sec-13', label: '13 Старт', key: 'secMeet', words: 'старт встреча дата попытки стратегия' },
];

/** Поиск по блокам хаба: пустой запрос — ничего не показываем. */
export function searchHubSections(query: string): typeof HUB_SECTIONS {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  return HUB_SECTIONS.filter((s) => `${s.label} ${s.words}`.toLowerCase().includes(q)).slice(0, 6);
}

/** Фазовая асимметрия L/R: только строки; числовая санитизация — при разборе в UI. */
function cleanAsymPhase(raw: unknown): MasterState['asymPhase'] {
  const o = isRecord(raw) ? raw : {};
  const s = (v: unknown) => (typeof v === 'string' ? v.slice(0, 10) : '');
  return { startL: s(o.startL), startR: s(o.startR), midL: s(o.midL), midR: s(o.midR), lockL: s(o.lockL), lockR: s(o.lockR) };
}
function cleanDualSensor(raw: unknown): MasterState['dualSensor'] {
  const o = isRecord(raw) ? raw : {};
  const s = (v: unknown) => (typeof v === 'string' ? v.slice(0, 10) : '');
  return { left: s(o.left), right: s(o.right) };
}
/** Фаза/bar-path по лифтам: неизвестные ключи/фазы/отклонения отбрасываются. */
function cleanPerLift(raw: unknown): MasterState['perLift'] {
  if (!isRecord(raw)) return {};
  const out: MasterState['perLift'] = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!isLiftId(k) || !isRecord(v)) continue;
    const phases = (WEAK_POINTS_BY_LIFT[k] ?? []) as string[];
    const phase = typeof v.phase === 'string' && phases.includes(v.phase) ? (v.phase as WeakPoint) : ('' as WeakPoint | '');
    const issues = Array.isArray(v.issues)
      ? (v.issues as BarPathIssue[]).filter((i) => barPathIssuesForLift(k).includes(i))
      : [];
    out[k] = { phase, issues };
  }
  return out;
}

/**
 * Оставляет только записи, относящиеся к выбранному движению.
 * Ключи карточек: `${lift}|…` (фазы/дни/лимитеры), `bb|<id>` (BB-грануляр),
 * `${group}|${sub}` (слабые мышцы). Раньше в план уезжали выборы ВСЕХ лифтов:
 * выбрал геометрию приседа → переключился на жим → приседания попали в жимовой план.
 */
function pickLiftScoped<T>(map: Record<string, T>, lift: Lift): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [k, v] of Object.entries(map)) {
    const owner = k.split('|')[0];
    if (owner === lift || owner === 'bb' || WEAK_MUSCLE_DETAIL.some((d) => d.id === owner)) out[k] = v;
  }
  return out;
}

const protocolText = (p: { sets:number; reps:number; pct:number; rir:number; tempo?:string; rest?:string; holdSec?:number; note?:string }) => {  const base = `${p.sets}×${p.reps} @${Math.round(p.pct*100)}% RIR ${p.rir}`;
  const extras = [p.holdSec?`удержание ${p.holdSec}с`:'', p.tempo?`темп ${p.tempo}`:'', p.rest?`отдых ${p.rest}`:''].filter(Boolean).join(' · ');
  return extras? `${base} · ${extras}`: base;
};

const ExerciseRow: React.FC<{ item: LimiterExerciseItem | any; selected:boolean; onToggle:()=>void; onAdd:()=>void; tag?:string }> = ({ item, selected, onToggle, onAdd, tag }) => (
  <div style={{ display:'flex', alignItems:'center', gap:6, padding:'5px 6px', marginTop:3, borderRadius:6, background: selected?'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))':'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border: selected?'1px solid var(--dl-accent-line, var(--accent-line))':'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))' }}>
    <button type="button" onClick={onToggle} aria-label={selected ? `Убрать ${item.exercise.name}` : `Добавить ${item.exercise.name}`} aria-pressed={selected} style={{ minWidth:44, height:44, borderRadius:5, cursor:'pointer', border:'none', background: selected?ACCENT:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', color:selected?'#000':DIM, fontWeight:800, fontSize:14 }}>{selected?'✓':'＋'}</button>
    <div style={{ flex:1, minWidth:0 }}>
      <div style={{ fontSize:10, fontWeight:700, color:'var(--dl-fg, var(--text))' }}>
        {item.optimal?'⭐ ':''}{item.exercise.name} <span style={{ color:ACCENT, fontWeight:800 }}>{protocolText(item.protocol)}</span>{tag ? <span style={{ fontSize: 10, marginLeft:6, padding:'1px 5px', borderRadius:4, background:'var(--dl-accent-soft, var(--accent-dim))', color:'var(--dl-accent, var(--accent))', fontWeight:700 }}>{tag}</span> : null}
      </div>
      <div style={{ fontSize: 10, color:DIM, lineHeight:1.3, marginTop:1 }}>{item.rationale}</div>
    </div>
    <button type="button" onClick={onAdd} style={{ ...btn, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', color:ACCENT, border:'1px solid var(--dl-accent-soft, var(--accent-dim))' }}>➕</button>
  </div>
);

export const LiftMasterCard: React.FC<{
  dayCount?: number; template?: SRCycleTemplate | null; sessions?: any[];
  profile?: TrainingProfile;
  acwr?: number; monotony?: number;
  readinessRecovery?: number; readinessFatigue?: number;
  mesoWeeks?: number; missedSessions?: number;
  currentVolume?: number; currentRir?: number | null;
  exercises?: Array<{ name: string; e1rmBefore: number; e1rmAfter: number }>;
}> = ({ dayCount=7, template=null, sessions=[], profile, acwr, monotony, readinessRecovery=70, readinessFatigue=30, mesoWeeks=12, missedSessions=0, currentVolume=0, currentRir=null, exercises=[] }) => {
  const initial = useMemo(loadMaster, []);
  const [lift, setLiftRaw] = useState<Lift>(initial.lift);
  const [phase, setPhase] = useState<WeakPoint|''>(initial.phase);
  const [issues, setIssues] = useState<BarPathIssue[]>(initial.issues);
  const [selectedGeom, setSelectedGeom] = useState<Record<string,string[]>>(initial.selectedGeom);
  const [daysGeom, setDaysGeom] = useState<Record<string,number[]>>(initial.daysGeom);
  const [selectedDiag, setSelectedDiag] = useState<Record<string,string[]>>(initial.selectedDiag);
  const [daysDiag, setDaysDiag] = useState<Record<string,number[]>>(initial.daysDiag);
  const [weakMuscleGroups, setWeakMuscleGroups] = useState<string[]>(initial.weakMuscleGroups);
  const [weakMuscleSubs, setWeakMuscleSubs] = useState<string[]>(initial.weakMuscleSubs);
  const [asymSide, setAsymSide] = useState<'left'|'right'|null>(initial.asymSide);
  const [asymStartL, setAsymStartL] = useState(initial.asymPhase.startL);
  const [asymStartR, setAsymStartR] = useState(initial.asymPhase.startR);
  const [asymMidL, setAsymMidL] = useState(initial.asymPhase.midL);
  const [asymMidR, setAsymMidR] = useState(initial.asymPhase.midR);
  const [asymLockL, setAsymLockL] = useState(initial.asymPhase.lockL);
  const [asymLockR, setAsymLockR] = useState(initial.asymPhase.lockR);
  const [dualLeft, setDualLeft] = useState(initial.dualSensor.left);
  const [dualRight, setDualRight] = useState(initial.dualSensor.right);
  /** Фаза/отклонения по лифтам: при переключении движения сохраняем выбор и восстанавливаем. */
  const [perLift, setPerLift] = useState<MasterState['perLift']>(initial.perLift);
  const [asymL, setAsymL] = useState(initial.asymL);
  const [triageFlags, setTriageFlags] = useState<{ cns: boolean; joint: boolean; tech: boolean }>({ cns: false, joint: false, tech: false });
  const [techSnaps, setTechSnaps] = useState<Record<string, Array<{ id: string; date: string; lift: string; issuesCount: number; phase: string; note: string }>>>(() => {
    try {
      const raw = localStorage.getItem('he_lift_tech_snaps_v1');
      if (raw) return JSON.parse(raw);
    } catch { /* ignore */ }
    return {};
  });
  const [techNote, setTechNote] = useState('');
  const [asymR, setAsymR] = useState(initial.asymR);
  const asymDiag = useMemo(()=>{
    const l = parseFloat(asymL), r = parseFloat(asymR);
    if (!Number.isFinite(l) || !Number.isFinite(r)) return null;
    return diagnoseAsymmetry(l, r);
  }, [asymL, asymR]);
  const [vbtBest, setVbtBest] = useState(initial.vbtBest);
  const [vbtLast, setVbtLast] = useState(initial.vbtLast);
  const [vbtWeight, setVbtWeight] = useState(initial.vbtWeight);
  const [vbtGoal, setVbtGoal] = useState(initial.vbtGoal || 'strength');
  const [vbtUpdatedAt, setVbtUpdatedAt] = useState<number | null>(initial.vbtUpdatedAt);
  const [vbtThreshold, setVbtThreshold] = useState<VelocityLossThreshold>(initial.vbtThreshold ?? 20);
  const [vbtMetric, setVbtMetric] = useState<'mcv' | 'mpv' | 'peak'>(initial.vbtMetric ?? 'mcv');
  const [vbtPauseMs, setVbtPauseMs] = useState(initial.vbtPauseMs);
  const [lvpPoints, setLvpPoints] = useState<Array<{ pct: number; velocity: number }>>([]);
  const [lvpPctInput, setLvpPctInput] = useState('');
  const [lvpVelInput, setLvpVelInput] = useState('');
  const [lvpResult, setLvpResult] = useState<{ slope: number; intercept: number; r2: number } | null>(null);
  const [redFlags, setRedFlags] = useState<RedFlagId[]>(initial.redFlags);
  const [ruleChecks, setRuleChecks] = useState<Record<string, boolean>>(initial.ruleChecks);
  const [meetDate, setMeetDate] = useState(initial.meetDate);
  const [meetStrategy, setMeetStrategy] = useState<MeetStrategy>(initial.meetStrategy);
  const [meetMaxS, setMeetMaxS] = useState(initial.meetMaxS);
  const [meetMaxB, setMeetMaxB] = useState(initial.meetMaxB);
  const [meetMaxD, setMeetMaxD] = useState(initial.meetMaxD);
  const [lvpSaved, setLvpSaved] = useState<Record<string, { slope: number; intercept: number; r2: number }>>(initial.lvp);
  const [masterHistory, setMasterHistory] = useState<MasterHistoryEntry[]>(loadMasterHistory);
  const [bwSex, setBwSex] = useState<Sex>('male');
  const [videoBarLoop, setVideoBarLoop] = useState<{ xLoop: number; flag: string } | null>(null);
  const [videoSticking, setVideoSticking] = useState<{ phase: string; joint: 'knee' | 'elbow'; deg: number } | null>(null);
  /** Метаданные съёмки: без них качество xLoop/vmax не проверить. */
  const [capture, setCapture] = useState(initial.capture);
  const redRes = useMemo(()=> checkRedFlags(redFlags), [redFlags]);
  const ruleDefs = useMemo(()=> RULE_CHECKS[lift] ?? [], [lift]);
  const ruleRes = useMemo(()=>{
    const per: Record<string, boolean | null> = {};
    for (const d of ruleDefs) {
      const k = `${lift}|${d.id}`;
      per[d.id] = k in ruleChecks ? ruleChecks[k] : null;
    }
    return checkLiftRules(lift, per);
  }, [lift, ruleChecks, ruleDefs]);
  const toggleRed = (id: RedFlagId)=> setRedFlags(cur=> cur.includes(id) ? cur.filter(x=>x!==id) : [...cur, id]);
  const setRule = (id: string, v: boolean | null)=>{
    const k = `${lift}|${id}`;
    setRuleChecks(cur=>{ if (v == null) { const n = { ...cur }; delete n[k]; return n; } return { ...cur, [k]: v }; });
  };
  const touchVbt = ()=> setVbtUpdatedAt(Date.now());
  /** Откуда взялся вес в VBT — чтобы после подстановки было видно источник. */
  const [vbtWeightNote, setVbtWeightNote] = useState<string | null>(null);
  const vbtStale = useMemo(()=> lvrStale(vbtUpdatedAt), [vbtUpdatedAt]);
  const vbtMvt = useMemo(()=> mvtForPLLift(lift), [lift]);
  const [armSpanInput, setArmSpanInput] = useState('');
  const [shoulderInput, setShoulderInput] = useState('');
  const [kinoveaText, setKinoveaText] = useState('');
  const [kinoveaMsg, setKinoveaMsg] = useState<string | null>(null);
  const [kinoveaResult, setKinoveaResult] = useState<BarTrackingResult | null>(null);
  /** Повторы, нарезанные из Kinovea-серии (для overlay «первый vs последний»). */
  const [kinoveaReps, setKinoveaReps] = useState<BarRepSegment[]>([]);
  /** Текущий подход внутри тренировки: новые повторы получают setIndex. */
  const [curSet, setCurSet] = useState(1);
  /** Масштаб CSV («см на единицу»): Kinovea отдаёт см → 1, «сырые» пиксели требуют калибровки. */
  const [kinoveaScale, setKinoveaScale] = useState('1');
  /** Поиск по блокам хаба (14 раскрывающихся секций — иначе их не найти). */
  const [hubQuery, setHubQuery] = useState('');
  /** Прошлые серии повторов per-lift (персист) — сравнение «прошлая сессия vs текущая». */
  const [seriesStore, setSeriesStore] = useState<NonNullable<MasterState['series']>>(initial.series ?? {});
  /** Калибровки кадра per-lift: «см трека → пиксель видео». */
  const [videoCalib, setVideoCalib] = useState<NonNullable<MasterState['videoCalib']>>(initial.videoCalib ?? {});
  /** Смещение начала трека относительно начала видео, с (per-lift). */
  const [videoOffset, setVideoOffset] = useState<NonNullable<MasterState['videoOffsetSec']>>(initial.videoOffsetSec ?? {});
  /** Перспективные калибровки per-lift (камера под углом). */
  const [videoPersp, setVideoPersp] = useState<NonNullable<MasterState['videoPersp']>>(initial.videoPersp ?? {});
  /** Четыре кадра перспективы: время, картинка и тап по штанге. */
  const [perspRows, setPerspRows] = useState<Array<{ timeSec: string; frame: { dataUrl: string; width: number; height: number } | null; tap: { videoX: number; videoY: number } | null }>>([
    { timeSec: '', frame: null, tap: null },
    { timeSec: '', frame: null, tap: null },
    { timeSec: '', frame: null, tap: null },
    { timeSec: '', frame: null, tap: null },
  ]);
  /**
   * Эталон в кадре — отрезок известной длины, и его **ось** входит в формулу:
   * отрезок в плоскости движения (длина скамьи, глубина стойки) сжимается как
   * cos φ, а отрезок вдоль штанги (гриф между насечками, ширина стойки) при
   * камере в плоскости направлен в объектив и растёт как sin φ. Перепутать их —
   * значит получить угол, обратный правде, поэтому ось выбирается явно.
   */
  const [refLength, setRefLength] = useState(initial.refLengthCm ?? '');
  /** Ось эталона: по умолчанию «поперёк движения» — она прямо даёт cos φ. */
  const [refAxis, setRefAxis] = useState<ReferenceAxis>(initial.refAxis === 'along' ? 'along' : 'across');
  const [refFrame, setRefFrame] = useState<{ dataUrl: string; width: number; height: number; timeSec: number | null } | null>(null);
  const [refTaps, setRefTaps] = useState<Array<{ videoX: number; videoY: number }>>([]);
  /**
   * Второй эталон — контроль, а не второй угол: он лежит на **другой** оси, поэтому
   * обязан дать sin φ там, где первый дал cos φ. Вместе они проверяют сами себя
   * (cos² + sin² = 1) — единственный способ увидеть, что отрезок взят не в плоскости
   * движения или ось указана неверно.
   */
  const [refCrossOn, setRefCrossOn] = useState(false);
  const [refAltTaps, setRefAltTaps] = useState<Array<{ videoX: number; videoY: number }>>([]);
  const [refAltLength, setRefAltLength] = useState('');
  /**
   * Какой конец эталона отмечен первым: у головы (жим) / вперёд (стоя) или наоборот.
   * Это последний пользовательский бит, который нужен, чтобы **измерить** сторону
   * камеры, а не спрашивать её отдельно: длина отрезка сторону не даёт, а порядок
   * концов — даёт.
   */
  const [refHeadFirst, setRefHeadFirst] = useState(initial.refHeadFirst !== false);
  /** Зеркальная запись (селфи-камера) переворачивает кадр — тогда порядок обратный. */
  const [refMirror, setRefMirror] = useState(initial.refMirror === true);
  /**
   * Модель поворота в выгрузках: тот же измеренный путь, но растянутый по
   * горизонтали до камеры «в плоскости движения». Включается явно и подписывается
   * как модель — иначе пунктир прочитают как второй, «правильный» замер.
   */
  const [exportModel, setExportModel] = useState(false);
  const [refMsg, setRefMsg] = useState<string | null>(null);
  /** Сохранённые замеры ракурса per-lift (в master, чтобы не терять между сессиями). */
  const [refAngle, setRefAngle] = useState<NonNullable<MasterState['refAngle']>>(initial.refAngle ?? {});
  /** Видео для нарезки трёх кадров: в памяти, файл не персистится. */
  const [perspFile, setPerspFile] = useState<File | null>(null);
  /**
   * Мини-плеер перспективы: один `<video>` на сессию — и просмотр, и кадры.
   * Раньше каждый кадр декодировал файл заново (4 кадра = 4 декодирования).
   */
  const perspVideoRef = useRef<HTMLVideoElement | null>(null);
  const perspSessionRef = useRef<VideoFrameSession | null>(null);
  const [perspUrl, setPerspUrl] = useState<string | null>(null);
  const [perspMirror, setPerspMirror] = useState(false);
  const [perspMsg, setPerspMsg] = useState<string | null>(null);
  /** Предпросмотр линии на кадре перспективы: какой кадр и готовая картинка. */
  const [perspPreview, setPerspPreview] = useState<{ idx: number; url: string } | null>(null);
  /** URL мини-плеера: один объект-URL на выбранный файл, освобождается при смене файла. */
  useEffect(() => {
    // Новый файл — новая сессия: старый декодер закрываем, чтобы не держать память.
    perspSessionRef.current?.close();
    perspSessionRef.current = null;
    if (!perspFile) { setPerspUrl(null); return; }
    let url: string | null = null;
    try {
      url = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
        ? URL.createObjectURL(perspFile)
        : null;
    } catch { url = null; }
    setPerspUrl(url);
    return () => {
      if (url) { try { URL.revokeObjectURL(url); } catch { /* уже освобождён */ } }
    };
  }, [perspFile]);
  useEffect(() => () => {
    perspSessionRef.current?.close();
    perspSessionRef.current = null;
  }, []);
  /**
   * Кадр для перспективы из общей сессии: тот же `<video>`, что и мини-плеер.
   * Если плеер не поднялся (нет canvas/декодера) — честный разовый путь.
   */
  const grabPerspFrame = useCallback(async (timeSec?: number) => {
    if (!perspFile) return null;
    const el = perspVideoRef.current;
    // Сессию открываем только на уже декодированном видео: иначе каждый клик ждал бы
    // появления данных до 8 с, а разовый путь ниже справляется сам.
    if (!perspSessionRef.current && el && el.readyState >= 2) {
      perspSessionRef.current = await openVideoFramesFrom(el);
    }
    const session = perspSessionRef.current;
    if (session) return session.grab(timeSec);
    return grabVideoFrame(perspFile, { timeSec });
  }, [perspFile]);
  /** Кадр по кнопке взят один раз: второй клик во время работы ничего не ломает. */
  const perspBusyRef = useRef(false);
  /**
   * Захват кадра для точки — одна логика для обеих кнопок: 📷 берёт введённое время,
   * ⤓ — позицию мини-плеера. Серия захватов не запускается параллельно: два seek
   * подряд показывают в плеере не тот момент, который пользователь выбрал.
   */
  const capturePerspFrame = useCallback(async (i: number, timeSec: number) => {
    if (!perspFile) { setPerspMsg('Сначала выберите видео.'); return; }
    if (perspBusyRef.current) return;
    perspBusyRef.current = true;
    const tt = Math.round(timeSec * 100) / 100;
    setPerspRows((rows) => rows.map((r, j) => (j === i ? { ...r, timeSec: String(tt), tap: null } : r)));
    setPerspMsg(`⏳ Беру кадр ${i + 1} на ${tt} с…`);
    try {
      const frame = await grabPerspFrame(tt);
      if (!frame) { setPerspMsg('Кадр не получился: видео не декодировалось в этом WebView.'); return; }
      setPerspRows((rows) => rows.map((r, j) => (j === i ? { ...r, timeSec: String(tt), frame, tap: null } : r)));
      setPerspPreview(null);
      setPerspMsg(`Кадр ${i + 1} (${tt} с) готов — ткните в штангу.`);
    } finally {
      perspBusyRef.current = false;
    }
  }, [perspFile, grabPerspFrame]);
  /** Превью кадра и тапы: якорь (штанга на 0 с) → два конца известного отрезка. */
  const [calibFrame, setCalibFrame] = useState<{ dataUrl: string; width: number; height: number } | null>(null);
  const [calibAnchor, setCalibAnchor] = useState<{ videoX: number; videoY: number } | null>(null);
  const [calibRefA, setCalibRefA] = useState<{ videoX: number; videoY: number } | null>(null);
  const [calibRefB, setCalibRefB] = useState<{ videoX: number; videoY: number } | null>(null);
  const [calibRefCm, setCalibRefCm] = useState('45');
  const [calibMirror, setCalibMirror] = useState(false);
  const [calibMsg, setCalibMsg] = useState<string | null>(null);
  /** Предпросмотр линии по кадру (до сохранения калибровки). */
  const [calibPreview, setCalibPreview] = useState<string | null>(null);
  /** Наложение прошлой сессии на текущую траекторию. */
  const [compareOn, setCompareOn] = useState(false);
  const [videoNote, setVideoNote] = useState('');
  /** Пояснение «демо-оценка не записана в VBT» (честность данных). */
  const [videoMsg, setVideoMsg] = useState<string | null>(null);
  const [shareMsg, setShareMsg] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem('he_lift_master_collapsed_v1');
      // Первый заход (ключа нет) — открыты только «Безопасность» и «Слабые мышцы»:
      // 14 раскрытых блоков давали 214 КБ HTML и ~500 кнопок на один рендер.
      return raw ? JSON.parse(raw) : { ...DEFAULT_COLLAPSED };
    } catch { return { ...DEFAULT_COLLAPSED }; }
  });
  const toggleCollapsed = (id: string) => setCollapsed(p => ({ ...p, [id]: !p[id] }));
  /** Онбординг «Быстрый старт»: скрывается навсегда по кнопке (флаг в localStorage). */
  const [onboardHidden, setOnboardHidden] = useState<boolean>(() => {
    try { return localStorage.getItem('he_lift_master_onboard_v1') === '1'; } catch { return false; }
  });
  /** Раскрыть блок и прокрутить к нему (шаги быстрого старта). */
  const jumpToSection = useCallback((key: string, domId: string) => {
    setCollapsed(prev => ({ ...prev, [key]: false }));
    try { document.getElementById(domId)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch {}
  }, []);
  useEffect(() => { try { localStorage.setItem('he_lift_master_collapsed_v1', JSON.stringify(collapsed)); } catch {} }, [collapsed]);
  useEffect(()=>{
    try{
      const raw = JSON.parse(localStorage.getItem('he_profile_v2')||'null');
      const personal = raw?.personal ?? raw?.settings?.personal ?? {};
      if (typeof personal.armSpanCm==='number') setArmSpanInput(String(personal.armSpanCm));
      if (typeof personal.shoulderWidthCm==='number') setShoulderInput(String(personal.shoulderWidthCm));
      if (personal.sex==='female') setBwSex('female');
      else if (personal.sex==='male') setBwSex('male');
    }catch{}
  }, []);

  useEffect(()=>{ saveMaster({ lift, phase, issues, selectedGeom, daysGeom, selectedDiag, daysDiag, weakMuscleGroups, weakMuscleSubs, asymSide, asymL, asymR, vbtBest, vbtLast, vbtWeight, vbtGoal, vbtUpdatedAt, vbtPauseMs, vbtThreshold, vbtMetric, asymPhase: { startL: asymStartL, startR: asymStartR, midL: asymMidL, midR: asymMidR, lockL: asymLockL, lockR: asymLockR }, dualSensor: { left: dualLeft, right: dualRight }, perLift, redFlags, ruleChecks, meetDate, meetStrategy, meetMaxS, meetMaxB, meetMaxD, lvp: lvpSaved, capture, series: seriesStore, videoCalib, videoOffsetSec: videoOffset, videoPersp, refAngle, refLengthCm: refLength, refAxis, refHeadFirst, refMirror }); }, [lift, phase, issues, selectedGeom, daysGeom, selectedDiag, daysDiag, weakMuscleGroups, weakMuscleSubs, asymSide, asymL, asymR, vbtBest, vbtLast, vbtWeight, vbtGoal, vbtUpdatedAt, vbtPauseMs, vbtThreshold, vbtMetric, asymStartL, asymStartR, asymMidL, asymMidR, asymLockL, asymLockR, dualLeft, dualRight, perLift, redFlags, ruleChecks, meetDate, meetStrategy, meetMaxS, meetMaxB, meetMaxD, lvpSaved, capture, seriesStore, videoCalib, videoOffset, videoPersp, refAngle, refLength, refAxis, refHeadFirst, refMirror]);

  /** Переключение лифта: сохраняем фазу/отклонения текущего и восстанавливаем выбор целевого.
   *  Раньше общий state обнулялся — пользователь терял выбранную фазу после каждого щелчка. */
  const setLift = useCallback((next: Lift) => {
    if (next === lift) return;
    setPerLift(prev => ({ ...prev, [lift]: { phase, issues } }));
    setLiftRaw(next);
    const saved = perLift[next];
    setPhase(saved?.phase ?? '');
    setIssues(saved?.issues ?? []);
    setLvpPoints([]);
    setLvpResult(null);
  }, [lift, phase, issues, perLift]);

  const diag = useMemo(()=> unifiedLiftDiagnosis({ lift, phase, barPathIssues: issues, vbtBest, vbtLast, vbtWeight, vbtThreshold, sessions, template }), [lift, phase, issues, vbtBest, vbtLast, vbtWeight, vbtThreshold, sessions, template]);
  const effectivePhase = diag.phases.effectivePhase;
  const movement = diag.phases.movement;

  // Каталог лимитеров на текущий лифт: анализ считается один раз на смену движения,
  // а не на каждый рендер (в геометрии и лимитерах было ~40 вызовов analyzeLimiterOption за рендер).
  const limiterCatalog = useMemo(() => {
    const byCat: Record<string, Array<{ option: LimiterOption; analysis: ReturnType<typeof analyzeLimiterOption> }>> = {};
    for (const cat of LIMITER_CATEGORIES) {
      byCat[cat.id] = limiterOptionsFor(cat.id, lift).map(o => ({ option: o, analysis: analyzeLimiterOption(o) }));
    }
    return byCat;
  }, [lift]);
  const geomCatalog = limiterCatalog['technique_geometry'] ?? [];
  const geomRawOptions = useMemo(() => geomCatalog.map(g => g.option), [geomCatalog]);
  const weakHints = useMemo(()=> detectWeakMusclesByE1rm(sessions), [sessions]);
  const [trendBase, setTrendBase] = useState<E1rmSnapshot | null>(null);
  useEffect(()=>{ setTrendBase(loadTrend()); }, []);
  const trendDelta = useMemo(()=> diffWeakE1rm(trendBase, weakHints), [trendBase, weakHints]);

  const phaseAnalysis = useMemo(()=> effectivePhase ? analyzePhaseAssistance(lift, effectivePhase as WeakPoint, template ?? undefined) : null, [lift, effectivePhase, template]);
  const stickingAnalysis = useMemo(()=> effectivePhase ? analyzeStickingCorrections(lift, effectivePhase as WeakPoint, template ?? undefined) : null, [lift, effectivePhase, template]);
  const barAnalyses = useMemo(()=> Object.fromEntries(issues.map(i=>[i, analyzeBarPathAssistance(lift, i, template ?? undefined)])), [issues, lift, template]);
  /** Overlay «первый vs последний повтор» из нарезанной Kinovea-серии. */
  const kinoveaOverlay = useMemo(()=> barRepOverlay(kinoveaReps), [kinoveaReps]);
  /** Метаданные съёмки для оценки качества (высота/дистанция/ракурс/устройство). */
  const captureMeta = useMemo<VideoCaptureMeta>(()=>({
    heightM: Number.parseFloat(capture.heightM) || null,
    distM: Number.parseFloat(capture.distM) || null,
    side: (capture.side || null) as VideoCaptureMeta['side'],
    device: (capture.device || null) as VideoCaptureMeta['device'],
  }), [capture]);
  const captureQuality = useMemo(()=> videoQualityForCapture(captureMeta), [captureMeta]);
  /**
   * Подписи для выгрузок собираются один раз: SVG, PNG и видео-оверлей несут один
   * и тот же набор оговорок, иначе картинка, пересланная отдельно, читается как вывод.
   */
  const captureQualityText = captureQuality.flag === 'unknown'
    ? ''
    : `${captureQuality.flag === 'ok' ? 'в норме' : 'грубо'} — ${captureQuality.reason}`;
  /** Heatmapping: отрезки траектории, окрашенные по скорости (нужно ≥2 точки с временем). */
  const kinoveaHeat = useMemo(()=> kinoveaResult ? barSpeedHeat(kinoveaResult.points) : [], [kinoveaResult]);
  /** Сводка heatmap числами — едет в CSV/HTML и в подпись под графиком. */
  const kinoveaHeatSummary = useMemo(()=> kinoveaResult ? heatSummary(kinoveaResult.points) : null, [kinoveaResult]);
  /** Подходы: средний vmax по подходу и сравнение «первый подход vs последний». */
  const kinoveaSetStats = useMemo(()=> barSetStats(kinoveaReps), [kinoveaReps]);
  const kinoveaSetOverlay = useMemo(()=> barSetOverlay(kinoveaReps), [kinoveaReps]);
  /**
   * Средняя скорость концентрической фазы — то, с чем сравнивают MVT/LVP. Пиковая
   * (vmax) всегда выше, поэтому в отчёт они едут двумя разными числами, а не одним
   * «v». Нет замеров — `null`, а не подставленное значение.
   */
  const kinoveaVMean = useMemo(()=> meanVelocitySummary(kinoveaReps), [kinoveaReps]);
  /**
   * Чем пересчитана введённая скорость: если пользователь выбрал «Пиковая», раньше
   * она молча умножалось на 0.9. Теперь множитель либо из его же видео (пик/средняя),
   * либо названная оценкой константа — и подпись рядом говорит, что именно.
   */
  const vbtConversion = useMemo(
    ()=> metricConversion(vbtMetric, kinoveaVMean?.peakToMean ?? null),
    [vbtMetric, kinoveaVMean],
  );
  /** Текущий вес: если он отличается от сохранённого, сравнение сессий нечестно. */
  const curWeightKg = useMemo(()=> { const w = parseFloat(vbtWeight); return Number.isFinite(w) && w > 0 ? Math.round(w * 10) / 10 : null; }, [vbtWeight]);
  /** Разбор CSV с масштабом: если файл в пикселях, «см на единицу» делает метрики осмысленными. */
  const parseScaledPoints = useCallback((text: string) => {
    const raw = parseKinoveaCSV(text);
    if (!raw) return null;
    const k = parseFloat(kinoveaScale);
    return scaleBarPoints(raw, Number.isFinite(k) && k > 0 ? k : 1);
  }, [kinoveaScale]);
  /** Текущая калибровка кадра для движения. */
  const curCalib = videoCalib[lift] ?? null;
  /** Смещение начала трека: кадр берётся с этой секунды и это его первая точка. */
  const curOffset = videoOffset[lift] ?? 0;
  /** Кандидат калибровки из тапов: считается на лету, пока не сохранён. */
  const calibCandidate = useMemo(() => {
    const first = kinoveaResult?.points?.[0];
    if (!first || !calibAnchor || !calibRefA || !calibRefB) return null;
    return calibrationFromTaps({
      anchor: { videoX: calibAnchor.videoX, videoY: calibAnchor.videoY, trackX: first.x, trackY: first.y },
      refA: calibRefA,
      refB: calibRefB,
      refCm: parseFloat(calibRefCm),
      mirrorX: calibMirror,
    });
  }, [kinoveaResult, calibAnchor, calibRefA, calibRefB, calibRefCm, calibMirror]);
  /** Тап по кадру: якорь → точка A эталона → точка B эталона. */
  const onCalibTap = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!calibFrame) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
    const relY = (e.clientY - rect.top) / Math.max(1, rect.height);
    // Тап по превью пересчитывается в пиксели исходного видео.
    const pt = { videoX: Math.round(relX * calibFrame.width), videoY: Math.round(relY * calibFrame.height) };
    if (!calibAnchor) { setCalibAnchor(pt); setCalibMsg('Якорь поставлен. Теперь два конца эталонного отрезка (например, край→край блина).'); return; }
    if (!calibRefA) { setCalibRefA(pt); setCalibMsg('Точка A есть. Ткните точку B эталона.'); return; }
    if (!calibRefB) { setCalibRefB(pt); setCalibMsg('Точка B есть. Укажите реальную длину отрезка в см.'); return; }
    setCalibMsg('Тапы заполнены — сбросьте их, чтобы переснять кадр.');
  }, [calibFrame, calibAnchor, calibRefA, calibRefB]);
  const resetCalibTaps = () => {
    setCalibAnchor(null); setCalibRefA(null); setCalibRefB(null);
  };
  /** Доля точек трека в кадре для сохранённой калибровки — видно, сходится ли она. */
  const calibFit = useMemo(() => {
    if (!curCalib || !kinoveaResult?.points?.length) return null;
    // Кадр в памяти точнее: после перезагрузки остаётся сохранённый размер кадра.
    if (calibFrame) {
      const mapped = mapTrackToVideo(kinoveaResult.points, curCalib);
      if (!mapped.length) return null;
      return Math.round(calibrationFrameFit(mapped, calibFrame.width, calibFrame.height) * 100);
    }
    const saved = calibrationFrameFitOf(curCalib, kinoveaResult.points);
    return saved == null ? null : Math.round(saved * 100);
  }, [curCalib, calibFrame, kinoveaResult]);

  /** Доля точек трека в кадре для ещё не сохранённого кандидата — видно до «Сохранить». */
  const calibCandidateFit = useMemo(() => {
    if (!calibCandidate || !calibFrame || !kinoveaResult?.points?.length) return null;
    const mapped = mapTrackToVideo(kinoveaResult.points, calibCandidate);
    if (!mapped.length) return null;
    return Math.round(calibrationFrameFit(mapped, calibFrame.width, calibFrame.height) * 100);
  }, [calibCandidate, calibFrame, kinoveaResult]);

  /** Предпросмотр линии на кадре: проверка калибровки без записи всего видео. */
  const showCalibPreview = useCallback(async () => {
    if (!calibCandidate) return;
    if (!calibFrame) { setCalibMsg('Сначала возьмите кадр из видео.'); return; }
    if (!kinoveaResult?.points?.length) { setCalibMsg('Нужны точки трека: сначала разберите CSV.'); return; }
    const mapped = mapTrackToVideo(kinoveaResult.points, calibCandidate);
    if (mapped.length < 2) { setCalibMsg('Точек трека слишком мало для линии.'); return; }
    const fit = Math.round(calibrationFrameFit(mapped, calibFrame.width, calibFrame.height) * 100);
    const anchors = [calibAnchor, calibRefA, calibRefB]
      .filter((p): p is { videoX: number; videoY: number } => !!p)
      .map((p) => [p.videoX, p.videoY] as [number, number]);
    const url = await renderFrameWithMapping(calibFrame, mapped, {
      anchors,
      caption: `калибровка ${calibCandidate.pxPerCm.toFixed(2)} px/см · в кадре ${fit}%`,
    });
    if (!url) {
      setCalibMsg('Предпросмотр недоступен в этом WebView — линия всё равно нарисуется в видео.');
      return;
    }
    setCalibPreview(url);
    setCalibMsg(`Проверка на кадре: точек трека в кадре ${fit}%.`);
  }, [calibCandidate, calibFrame, kinoveaResult, calibAnchor, calibRefA, calibRefB]);
  // Точки/кадр изменились — старый предпросмотр уже не про этот кадр.
  useEffect(() => { setCalibPreview(null); }, [calibCandidate, calibFrame]);

  /** Сохранённая перспектива для движения. */
  const curPersp = videoPersp[lift] ?? null;
  /**
   * Ракурс по замеру: горизонтальный ход штанги и разброс масштаба по высоте.
   * Ракурс «спереди/сбоку» так не определяется — он берётся из метаданных съёмки
   * и меняет трактовку горизонтали (сбоку — путь вглубь, спереди — уход вбок).
   */
  /** Сохранённый замер ракурса по эталону для текущего движения. */
  const curRefAngle = refAngle[lift] ?? null;
  /**
   * Масштаб кадра для эталона. У перспективы он локальный (зависит от высоты),
   * поэтому берём высоту самого эталона, а не среднюю по видео: иначе угол
   * считался бы по чужому масштабу. Источник запоминается, чтобы в UI было
   * видно, по какому масштабу посчитан угол.
   */
  const refScale = useMemo<{ pxPerCm: number | null; source: 'persp' | 'calib' | null }>(() => {
    if (refTaps.length < 2) return { pxPerCm: null, source: null };
    const midY = (refTaps[0].videoY + refTaps[1].videoY) / 2;
    if (curPersp) {
      const yTrack = perspectiveTrackYForVideoY(curPersp, midY);
      if (yTrack != null) {
        const s = perspectiveLocalScale(curPersp, yTrack);
        if (s > 0) return { pxPerCm: s, source: 'persp' };
      }
    }
    return isCalibrationSane(curCalib)
      ? { pxPerCm: curCalib.pxPerCm, source: 'calib' }
      : { pxPerCm: null, source: null };
  }, [refTaps, curPersp, curCalib]);
  const refScalePxPerCm = refScale.pxPerCm;
  /** Тот же расчёт масштаба для второго эталона: его высота в кадре своя. */
  const refAltScale = useMemo<{ pxPerCm: number | null; source: 'persp' | 'calib' | null }>(() => {
    if (refAltTaps.length < 2) return { pxPerCm: null, source: null };
    const midY = (refAltTaps[0].videoY + refAltTaps[1].videoY) / 2;
    if (curPersp) {
      const yTrack = perspectiveTrackYForVideoY(curPersp, midY);
      if (yTrack != null) {
        const s = perspectiveLocalScale(curPersp, yTrack);
        if (s > 0) return { pxPerCm: s, source: 'persp' };
      }
    }
    return isCalibrationSane(curCalib)
      ? { pxPerCm: curCalib.pxPerCm, source: 'calib' }
      : { pxPerCm: null, source: null };
  }, [refAltTaps, curPersp, curCalib]);
  /** Черновой замер по двум тапам: показывается сразу, к ракурсу применяется кнопкой. */
  const refCandidate = useMemo(() => {
    const lenCm = Number.parseFloat(refLength);
    if (refTaps.length < 2 || !Number.isFinite(lenCm) || lenCm <= 0) return null;
    return referenceAngleCheck(
      {
        a: { x: refTaps[0].videoX, y: refTaps[0].videoY },
        b: { x: refTaps[1].videoX, y: refTaps[1].videoY },
        lengthCm: lenCm,
        axis: refAxis,
      },
      { pxPerCm: refScalePxPerCm },
    );
  }, [refTaps, refLength, refScalePxPerCm, refAxis]);
  /** Точность замера словами: ±% по cos φ и предупреждение, если тап слишком грубый. */
  const refPrecision = useMemo(
    () => referencePrecisionNote(refCandidate ? refCandidate.cosPhiRelErrPct : null),
    [refCandidate],
  );
  /** Ось второго эталона всегда противоположная — иначе сверка ничего не докажет. */
  const refAltAxis: ReferenceAxis = refAxis === 'across' ? 'along' : 'across';
  const refAltCandidate = useMemo(() => {
    const lenCm = Number.parseFloat(refAltLength);
    if (refAltTaps.length < 2 || !Number.isFinite(lenCm) || lenCm <= 0) return null;
    return referenceAngleCheck(
      {
        a: { x: refAltTaps[0].videoX, y: refAltTaps[0].videoY },
        b: { x: refAltTaps[1].videoX, y: refAltTaps[1].videoY },
        lengthCm: lenCm,
        axis: refAltAxis,
      },
      { pxPerCm: refAltScale.pxPerCm },
    );
  }, [refAltTaps, refAltLength, refAltScale, refAltAxis]);
  /** Сверка осей: cos² φ + sin² φ обязано быть единицей, иначе разметка врёт. */
  const refCross = useMemo(
    () => (refCrossOn
      ? referenceAngleCrossCheck(
        refAxis === 'across' ? refCandidate : refAltCandidate,
        refAxis === 'across' ? refAltCandidate : refCandidate,
      )
      : null),
    [refCrossOn, refAxis, refCandidate, refAltCandidate],
  );
  /** Свежий замер против сохранённого: молча перекрыть сохранённый нельзя. */
  const refDrift = useMemo(
    () => referenceMeasurementDrift(
      { cosPhi: curRefAngle ? (curRefAngle.cosPhi ?? curRefAngle.ratio) : null, azimuthDeg: curRefAngle ? curRefAngle.azimuthDeg : null },
      { cosPhi: refCandidate ? refCandidate.cosPhi : null, azimuthDeg: refCandidate ? refCandidate.azimuthDeg : null },
    ),
    [curRefAngle, refCandidate],
  );
  /**
   * Сторона камеры **по кадру**: порядок концов поперечного эталона вдоль оси
   * «голова ↔ ноги». Это уже замер, а не параметры — но только если пользователь
   * сказал, какой конец у головы, и если кадр не зеркальный.
   */
  const refSide = useMemo(() => {
    if (refTaps.length < 2) return null;
    const a = { x: refTaps[0].videoX, y: refTaps[0].videoY };
    const b = { x: refTaps[1].videoX, y: refTaps[1].videoY };
    return referenceSideCheck({
      head: refHeadFirst ? a : b,
      feet: refHeadFirst ? b : a,
      axis: refAxis,
      mirrored: refMirror,
    });
  }, [refTaps, refHeadFirst, refAxis, refMirror]);
  /** Измеренная сторона, если она вообще читается по кадру. */
  const measuredSide = refSide && refSide.side !== 'unknown' ? refSide.side : null;
  /**
   * Какая сторона идёт в слова о направлении: живой замер по кадру → сохранённый
   * замер того же кадра → параметры съёмки. Источник едет в подпись: «измерено» и
   * «заявлено» — разные утверждения, и в отчёте они не должны сливаться.
   */
  const effectiveSide = useMemo<{ side: VideoSide | ''; source: 'frame' | 'meta'; mirrored: boolean }>(() => {
    if (measuredSide) return { side: measuredSide as VideoSide, source: 'frame' as const, mirrored: refMirror };
    if (curRefAngle?.side) {
      return { side: curRefAngle.side as VideoSide, source: 'frame' as const, mirrored: curRefAngle.sideMirrored === true };
    }
    return { side: (captureMeta.side ?? '') as VideoSide | '', source: 'meta' as const, mirrored: refMirror };
  }, [measuredSide, curRefAngle, captureMeta.side, refMirror]);
  /**
   * Измеренная по кадру сторона спорит с параметрами — чинится одной кнопкой.
   * Спор с «видом спереди» тоже спор: кадр доказывает, что съёмка боковая, а
   * спереди направление ухода не читается вовсе (см. `sideFrameConflict`).
   */
  const sideFrameConflict = useMemo(
    () => sideFrameConflictOf(measuredSide, captureMeta.side),
    [measuredSide, captureMeta.side],
  );
  /**
   * Направление ухода штанги словами: знак `x` в кадре — это «вправо», и только
   * сторона камеры превращает его в «к голове»/«вперёд». Сторона берётся из замера,
   * если он есть; иначе — из параметров, и подпись говорит, откуда она.
   */
  const driftDir = useMemo(
    () => barDriftDirection(kinoveaResult ? kinoveaResult.xBias : null, effectiveSide.side, lift, {
      sideSource: effectiveSide.source,
      mirrored: effectiveSide.mirrored,
    }),
    [kinoveaResult, effectiveSide, lift],
  );
  /**
   * Модель поворота: во сколько раз горизонталь выросла бы при камере в плоскости
   * движения (1/cos φ). Третьего измерения в данных нет — это пересчёт одной оси
   * измеренного пути, поэтому и в подписи сказано «модель», а не «уточнённый xLoop».
   */
  const modelScaleBase = useMemo<number | null>(() => {
    const cos = curRefAngle ? curRefAngle.cosPhi : null;
    return cos != null && cos > 0.1 && cos <= 1 ? 1 / cos : null;
  }, [curRefAngle]);
  const modelXScale = exportModel ? modelScaleBase : null;
  const modelNote = useMemo(() => {
    if (!exportModel || modelScaleBase == null) return null;
    const az = curRefAngle ? curRefAngle.azimuthDeg : null;
    const head = `Модель поворота: при камере в плоскости движения (${az}° → 0°) горизонталь была бы ×${modelScaleBase.toFixed(2)}`;
    const xl = kinoveaResult ? kinoveaResult.xLoop : null;
    const tail = xl != null ? ` — xLoop ≈ ${(xl * modelScaleBase).toFixed(1)} см вместо ${xl.toFixed(1)}` : '';
    return `${head}${tail}. Это пересчёт измеренного пути, а не второй замер: вертикаль и форма те же.`;
  }, [exportModel, modelScaleBase, curRefAngle, kinoveaResult]);
  const angleCheck = useMemo(
    () => (kinoveaResult
      ? cameraAngleCheck(kinoveaResult.points, {
        skewPct: curPersp ? perspectiveSkewPct(curPersp) : null,
        side: captureMeta.side,
        // Измеренный по эталону угол важнее метаданных: он получен из кадра.
        azimuthDeg: curRefAngle?.azimuthDeg ?? null,
      })
      : null),
    [kinoveaResult, curPersp, captureMeta, curRefAngle],
  );
  /** Короткая строка ракурса для картинок — один текст на SVG, PNG и отчёт. */
  const angleShortText = useMemo(() => cameraAngleShortLine(angleCheck), [angleCheck]);
  /**
   * Поправка горизонтали на измеренный ракурс. Считается по сохранённому замеру,
   * а не по черновику: вердикт и отчёт должны опираться на одно и то же число.
   */
  const xLoopFix = useMemo(
    () => referenceHorizontalCorrection(kinoveaResult ? kinoveaResult.xLoop : null, curRefAngle),
    [kinoveaResult, curRefAngle],
  );
  /**
   * Параметры съёмки и замер могут спорить о ракурсе — тогда экран показывает
   * две противоположные фразы. Спор называется, и чинится он одним тапом.
   */
  const sideConflict = useMemo(
    () => sideConflictCheck(captureMeta.side, curRefAngle?.azimuthDeg),
    [captureMeta, curRefAngle],
  );
  /** Подсказка времён для четырёх кадров: 5%, 35%, 65%, 95% длительности трека. */
  const perspSuggestedTimes = useMemo(() => {
    const pts = kinoveaResult?.points;
    if (!pts || pts.length < 2) return null;
    const last = pts[pts.length - 1];
    const dur = last?.t ?? (pts.length - 1) / 30;
    if (!(dur > 0)) return null;
    const at = (f: number) => (Math.round((dur * f + curOffset) * 100) / 100).toFixed(2);
    return [at(0.05), at(0.35), at(0.65), at(0.95)];
  }, [kinoveaResult, curOffset]);
  /** Кандидат перспективы: три кадра с тапами и точки трека на эти моменты.
   *  Время в поле — по видео, поэтому переводим его в время трека через смещение. */
  const perspCandidate = useMemo(() => {
    const pts = kinoveaResult?.points;
    if (!pts?.length) return null;
    const filled = perspRows
      .map((r) => ({ t: parseFloat(r.timeSec) - curOffset, tap: r.tap }))
      .filter((r) => r.tap && Number.isFinite(r.t));
    if (filled.length < 4) return null;
    return perspectiveFromAnchors(
      filled.map((r) => ({ timeSec: r.t, videoX: r.tap!.videoX, videoY: r.tap!.videoY })),
      pts,
      { mirrorX: perspMirror },
    );
  }, [kinoveaResult, perspRows, perspMirror, curOffset]);
  /** Размер кадра для проверки попадания: вынутый кадр или сохранённый в калибровке. */
  const perspFrameDims = useMemo(() => {
    const f = perspRows.find((r) => r.frame)?.frame;
    if (f) return { width: f.width, height: f.height };
    if (curPersp?.frameW && curPersp?.frameH) return { width: curPersp.frameW, height: curPersp.frameH };
    return null;
  }, [perspRows, curPersp]);
  /** Доля точек трека в кадре для сохранённой перспективы — без повторной выемки кадра. */
  const perspFitSaved = useMemo(() => {
    if (!curPersp || !kinoveaResult?.points?.length) return null;
    const f = perspectiveFrameFit(curPersp, kinoveaResult.points);
    return f == null ? null : Math.round(f * 100);
  }, [curPersp, kinoveaResult]);
  /** То же для кандидата (ещё не сохранённого). */
  const perspCandidateFit = useMemo(() => {
    if (!perspCandidate || !perspFrameDims || !kinoveaResult?.points?.length) return null;
    const mapped = mapTrackToVideoPerspective(kinoveaResult.points, perspCandidate);
    if (!mapped.length) return null;
    return Math.round(calibrationFrameFit(mapped, perspFrameDims.width, perspFrameDims.height) * 100);
  }, [perspCandidate, perspFrameDims, kinoveaResult]);
  /** Предпросмотр перспективы на одном из четырёх кадров — до сохранения. */
  const showPerspPreview = useCallback(async (idx: number) => {
    const calib = perspCandidate ?? curPersp;
    if (!calib) { setPerspMsg('Сначала заполните четыре точки перспективы.'); return; }
    const row = perspRows[idx];
    if (!row?.frame) { setPerspMsg(`Кадр ${idx + 1} не вынут — нажмите «📷 Кадр».`); return; }
    if (!kinoveaResult?.points?.length) { setPerspMsg('Нужны точки трека: сначала разберите CSV.'); return; }
    const mapped = mapTrackToVideoPerspective(kinoveaResult.points, calib);
    if (mapped.length < 2) { setPerspMsg('Точки трека не легли в кадр — проверьте привязки.'); return; }
    const fit = Math.round(calibrationFrameFit(mapped, row.frame.width, row.frame.height) * 100);
    const skew = perspectiveSkewPct(calib);
    const url = await renderFrameWithMapping(row.frame, mapped, {
      anchors: calib.anchors.map((a) => [a.videoX, a.videoY] as [number, number]),
      caption: `перспектива${skew != null ? ` · разброс ${skew}%` : ''} · в кадре ${fit}%`,
    });
    if (!url) {
      setPerspMsg('Предпросмотр недоступен в этом WebView — линия всё равно нарисуется в видео.');
      return;
    }
    setPerspPreview({ idx, url });
    setPerspMsg(`Проверка на кадре ${idx + 1}: точек трека в кадре ${fit}%.`);
  }, [perspCandidate, curPersp, perspRows, kinoveaResult]);
  /** Тап по кадру N: пиксели исходного видео, не превью. */
  const onPerspTap = useCallback((i: number, e: React.MouseEvent<HTMLDivElement>) => {
    setPerspRows((rows) => {
      const row = rows[i];
      if (!row?.frame) return rows;
      const rect = e.currentTarget.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
      const relY = (e.clientY - rect.top) / Math.max(1, rect.height);
      const tap = { videoX: Math.round(relX * row.frame.width), videoY: Math.round(relY * row.frame.height) };
      const next = rows.slice();
      next[i] = { ...row, tap };
      return next;
    });
    setPerspMsg(`Точка ${i + 1}: штанга отмечена. Нужны все четыре точки на разных высотах.`);
    setPerspPreview(null);
  }, []);

  /** Кадр для эталона — из того же мини-плеера, что и перспектива (координаты совпадут). */
  const grabRefFrame = useCallback(async () => {
    if (!perspFile) { setRefMsg('Сначала выберите видео в блоке перспективы: кадр должен быть из того же видео, иначе масштаб не совпадёт.'); return; }
    const el = perspVideoRef.current;
    const t = typeof el?.currentTime === 'number' && Number.isFinite(el.currentTime) ? el.currentTime : undefined;
    setRefMsg('⏳ Достаю кадр…');
    const frame = await grabPerspFrame(t);
    if (!frame) { setRefMsg('Кадр не получился: видео не декодировалось в этом WebView.'); return; }
    setRefFrame({ dataUrl: frame.dataUrl, width: frame.width, height: frame.height, timeSec: t ?? null });
    setRefTaps([]);
    setRefAltTaps([]);
    setRefMsg('Ткните один конец эталона, затем второй — по прямой линии в реальности.');
  }, [perspFile, grabPerspFrame]);

  /**
   * Тап по кадру эталона: ровно две точки на отрезок. Третий тап начинает заново,
   * а не копит мусор. Когда включён контроль вторым эталоном и первый отрезок уже
   * отмечен, тапы идут во второй — иначе второй разметить нечем.
   */
  const onRefTap = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!refFrame) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
    const relY = (e.clientY - rect.top) / Math.max(1, rect.height);
    const tap = { videoX: Math.round(relX * refFrame.width), videoY: Math.round(relY * refFrame.height) };
    if (refCrossOn && refTaps.length >= 2) {
      setRefAltTaps((prev) => (prev.length >= 2 ? [tap] : [...prev, tap]));
      return;
    }
    setRefTaps((prev) => (prev.length >= 2 ? [tap] : [...prev, tap]));
  }, [refFrame, refCrossOn, refTaps.length]);

  /** Применить замер к ракурсу: с этого момента горизонталь трактуется однозначно. */
  const applyRefAngle = useCallback(() => {
    // Сверка двух осей — не украшение: если cos²+sin² не сходится с единицей,
    // сохранять угол нельзя, иначе поправка посчитается по неверной оси.
    if (refCross && refCross.flag === 'inconsistent') {
      setRefMsg(`Угол не применён: ${refCross.text}`);
      return;
    }
    const crossOk = refCross != null && refCross.flag === 'ok';
    const appliedDeg = crossOk ? refCross.azimuthDeg : (refCandidate && refCandidate.flag === 'ok' ? refCandidate.azimuthDeg : null);
    if (appliedDeg == null) {
      setRefMsg('Угол не измерен — применять нечего.');
      return;
    }
    const lengthCm = Number.parseFloat(refLength);
    setRefAngle((s) => ({
      ...s,
      [lift]: {
        azimuthDeg: appliedDeg as number,
        ratio: refCandidate ? refCandidate.ratio : 0,
        // cos φ — то, что нужно поправке горизонтали: для оси «вдоль штанги» ratio тут не годится.
        cosPhi: crossOk ? refCross.cosPhi : (refCandidate ? refCandidate.cosPhi : null),
        cosPhiRelErrPct: refCandidate ? refCandidate.cosPhiRelErrPct : null,
        axis: refCandidate ? refCandidate.axis : (refAxis === 'along' ? 'along' : 'across'),
        lengthCm,
        atSec: refFrame?.timeSec ?? null,
        spanPx: refCandidate ? refCandidate.spanPx : null,
        // Как получен угол: по одному эталону или подтверждён вторым. В отчёте
        // это разные утверждения, и разница должна быть видна, а не сглажена.
        checked: crossOk ? ('both' as const) : undefined,
        crossDevPct: crossOk && refCross.dev != null ? Math.round(refCross.dev * 1000) / 10 : undefined,
        // Сторона по кадру сохраняется вместе с углом: это замер того же кадра, и в
        // отчёте «сторона измерена» — другое утверждение, чем «пользователь сказал».
        ...(measuredSide ? { side: measuredSide, ...(refMirror ? { sideMirrored: true } : {}) } : {}),
      },
    }));
    const sideNote = measuredSide
      ? ` Сторона по кадру: ${measuredSide === 'left' ? 'слева' : 'справа'}${refMirror ? ' (кадр зеркальный)' : ''}.`
      : '';
    setRefMsg((crossOk
      ? `Ракурс применён: камера ${appliedDeg}° от плоскости движения — угол подтверждён вторым эталоном (расхождение ${Math.round((refCross.dev ?? 0) * 1000) / 10}%).`
      : `Ракурс применён: камера ${appliedDeg}° от плоскости движения. Горизонталь теперь трактуется по замеру, а не по догадке.`) + sideNote);
  }, [refCandidate, refCross, refLength, refFrame, lift, refAxis, measuredSide, refMirror]);

  /** Убрать сохранённый замер: ракурс снова будет только по метаданным. */
  const clearRefAngle = useCallback(() => {
    setRefAngle((s) => {
      const next = { ...s };
      delete next[lift];
      return next;
    });
    setRefTaps([]);
    setRefAltTaps([]);
    setRefFrame(null);
    setRefMsg('Замер ракурса убран — вернулись к метаданным съёмки.');
  }, [lift]);

  /**
   * Взять за основу уже снятый кадр калибровки. Это тот же кадр, по которому
   * считался px/см, — значит масштаб и координаты гарантированно совпадают,
   * и ракурс можно измерить, даже не открыв блок перспективы.
   */
  const useCalibFrameAsRef = useCallback(() => {
    if (!calibFrame) { setRefMsg('Кадр калибровки ещё не взят — возьмите его в блоке калибровки кадра.'); return; }
    setRefFrame({
      dataUrl: calibFrame.dataUrl,
      width: calibFrame.width,
      height: calibFrame.height,
      timeSec: curOffset > 0 ? curOffset : null,
    });
    setRefTaps([]);
    setRefAltTaps([]);
    setRefMsg('Кадр калибровки взят за основу: ткните два конца эталона.');
  }, [calibFrame, curOffset]);
  /** Сохранённая серия прошлого раза для текущего движения. */
  const savedSeries = seriesStore[lift] ?? null;
  /** Ракурс текущей съёмки — едет в снимок серии, иначе ΔxLoop между сессиями неоднозначен. */
  const cameraRef = useMemo<BarRepCamera | null>(() => (curRefAngle
    ? { cosPhi: curRefAngle.cosPhi ?? curRefAngle.ratio, azimuthDeg: curRefAngle.azimuthDeg }
    : null), [curRefAngle]);
  const curFirstSnapshot = useMemo(
    () => (kinoveaReps.length ? snapshotBarRep(kinoveaReps[0], 24, cameraRef) : null),
    [kinoveaReps, cameraRef],
  );
  const sessionCompare = useMemo(()=> compareBarSessions(savedSeries?.reps?.[0], curFirstSnapshot), [savedSeries, curFirstSnapshot]);
  /** Прошлая и текущая сессии сняты под разными углами: ΔxLoop — про камеру, а не про технику. */
  const angleMismatch = useMemo(
    () => sessionAngleMismatch(savedSeries?.reps?.[0], curFirstSnapshot),
    [savedSeries, curFirstSnapshot],
  );
  /** Прошлая сессия в виде {x,y} — для SVG/PNG/видео-оверлея (в персисте точки компактные). */
  const savedRepPoints = useMemo(()=> (savedSeries?.reps?.[0]?.points ?? []).map(([x, y]) => ({ x, y })), [savedSeries]);
  /** Вес прошлой записи vs текущий: при разнице >2.5% сравнение vmax нечестно. */
  const weightMismatch = useMemo(()=> {
    const prev = savedSeries?.weightKg ?? null;
    if (prev == null || curWeightKg == null || prev <= 0) return null;
    const diff = Math.abs(curWeightKg - prev);
    return diff / prev > 0.025 ? { prev, cur: curWeightKg, diffKg: Math.round(diff * 10) / 10 } : null;
  }, [savedSeries, curWeightKg]);
  /**
   * Оговорки к сравнению сессий одной строкой: другой вес / другой ракурс. Одна на все
   * выходы (хаб → отчёт → SVG/PNG): дельта без оговорки читается как прогресс техники,
   * даже когда это разница съёмки.
   */
  const sessionCaveat = useMemo(() => {
    const parts: string[] = [];
    if (weightMismatch) parts.push(`⚠ вес ${weightMismatch.prev} → ${weightMismatch.cur} кг: скорость сравнивайте при равном весе`);
    if (angleMismatch) {
      parts.push(`⚠ ракурс ${angleMismatch.prevDeg ?? '?'}° → ${angleMismatch.curDeg ?? '?'}°: ΔxLoop — разница ракурсов, а не техники`);
      if (angleMismatch.correctedDeltaCm != null) {
        parts.push(`ΔxLoop с поправкой ${angleMismatch.correctedDeltaCm > 0 ? '+' : ''}${angleMismatch.correctedDeltaCm} см (оценка)`);
      }
    }
    return parts.join(' · ');
  }, [weightMismatch, angleMismatch]);

  // diary hint (каноника phaseForReps)
  const diaryHint = useMemo(()=>{
    if (!sessions.length) return null;
    const counts: Record<string,number> = {};
    let totalHard=0;
    for (const w of sessions) for (const e of (w.exercises||[])) {
      const en = (e.exerciseName||e.exerciseId||'').toLowerCase();
      if (!exerciseMatchesLift(en, lift)) continue;
      for (const s of (e.sets||[])) {
        const weight = s.weightKg||s.weight||0, reps=s.reps||0;
        const rpe = (s.rpe&&s.rpe>0)?s.rpe:(s.rir!=null?10-s.rir:0);
        const isHard = rpe>=8 && weight>0 && reps>0;
        if (!isHard) continue;
        totalHard++;
        const cand = phaseForReps(reps, lift);
        if (cand) counts[cand]=(counts[cand]||0)+1;
      }
    }
    if (!totalHard || !Object.keys(counts).length) return null;
    const sorted = Object.entries(counts).sort((a,b)=>b[1]-a[1]);
    const top = sorted[0];
    return { phase: top[0] as WeakPoint, count: top[1], totalHard, top3: sorted.slice(0,3) as Array<[string, number]> };
  }, [sessions, lift]);

  // Консенсус 1RM по лучшему сету дневника этого лифта (A2) + последний тяжёлый сет.
  const lift1rm = useMemo(()=>{
    let best: { weight:number; reps:number; e1rm:number } | null = null;
    let lastHard: { weight:number; reps:number; rpe:number } | null = null;
    let lastHardDate = '';
    for (const w of sessions) for (const e of (w.exercises||[])) {
      const en=(e.exerciseName||e.exerciseId||'').toLowerCase();
      if (!exerciseMatchesLift(en, lift)) continue;
      for (const s of (e.sets||[])) {
        const weight=s.weightKg||s.weight||0, reps=s.reps||0;
        if (weight<=0||reps<=0) continue;
        const e1=epley1RM(weight,reps);
        if (!best||e1>best.e1rm) best={weight,reps,e1rm:e1};
        const rpe=(s.rpe&&s.rpe>0)?s.rpe:(s.rir!=null?10-s.rir:0);
        if (rpe>=7&&((w.date||'')>=lastHardDate)) { lastHardDate=w.date||''; lastHard={weight,reps,rpe}; }
      }
    }
    return { best, lastHard, consensus: best ? estimate1RMConsensus(best.weight, best.reps) : null };
  }, [sessions, lift]);

  // Последний рабочий вес этого лифта из дневника — чтобы не вбивать его руками в VBT/серию.
  const diaryLastWeight = useMemo(()=>{
    let last: { weight: number; reps: number; date: string } | null = null;
    for (const w of sessions) for (const e of (w.exercises||[])) {
      const en = (e.exerciseName||e.exerciseId||'').toLowerCase();
      if (!exerciseMatchesLift(en, lift)) continue;
      const date = w.date || '';
      for (const s of (e.sets||[])) {
        const weight = s.weightKg||s.weight||0, reps = s.reps||0;
        if (!(weight>0) || !(reps>0)) continue;
        // Поздняя дата важнее; при равной дате выигрывает более поздний сет в списке.
        if (!last || date >= last.date) last = { weight, reps, date };
      }
    }
    return last;
  }, [sessions, lift]);

  // Недельный срез истории (B9): один на лифт в ISO-неделю, с e1RM консенсуса.
  useEffect(()=>{
    setMasterHistory(pushMasterHistory({
      ts: Date.now(), lift, phase, issues: [...issues], weakCount: weakMuscleSubs.length, e1rmBest: lift1rm.consensus?.value ?? null,
      // Метрики из разобранного CSV; без него null — тогда push сохранит метрики прежнего среза этой недели.
      slowPct: kinoveaHeatSummary ? kinoveaHeatSummary.slowPct : null,
      xLoopCm: kinoveaResult ? kinoveaResult.xLoop : null,
      vmaxMS: kinoveaResult ? kinoveaResult.vmax : null,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lift, phase, issues, weakMuscleSubs.length, lift1rm.consensus?.value, kinoveaHeatSummary?.slowPct, kinoveaResult?.xLoop, kinoveaResult?.vmax]);

  // Паузная работа (C1): сеты с флагом pause по лифту за 28 дней (жим/присед/тяга).
  const pauseSets = useMemo(()=>{
    if (!(lift==='bench'||lift==='squat'||lift==='deadlift'||lift==='sumo')) return 0;
    const cutoff = localIsoDate(new Date(Date.now()-28*86400000));
    let cnt=0;
    for (const w of sessions) {
      if ((w.date||'') < cutoff) continue;
      for (const e of (w.exercises||[])) {
        const en=(e.exerciseName||e.exerciseId||'').toLowerCase();
        if (!exerciseMatchesLift(en, lift)) continue;
        for (const s of (e.sets||[])) if (s.pause===true) cnt++;
      }
    }
    return cnt;
  }, [sessions, lift]);

  // Лифты, для которых VBT-движок имеет канонические профили (сумо → становая).
  const vbtLift: VBTLift | null = lift==='sumo' ? 'deadlift'
    : (['squat','bench','deadlift','ohp','row'] as Lift[]).includes(lift) ? (lift as VBTLift) : null;

  // ── День старта (секция 11): попытки/разминка/нормы ──
  const meetMaxState: Record<'meetMaxS'|'meetMaxB'|'meetMaxD', string> = { meetMaxS, meetMaxB, meetMaxD };
  const setMeetMax = (key: 'meetMaxS'|'meetMaxB'|'meetMaxD', v: string) => {
    if (key==='meetMaxS') setMeetMaxS(v); else if (key==='meetMaxB') setMeetMaxB(v); else setMeetMaxD(v);
  };
  const daysToMeet = useMemo(()=> meetDate ? daysBetweenIso(meetDate, localIsoDate()) : null, [meetDate]);
  const meetRows = useMemo(()=>{
    const profilePm: Record<string, number> = { squat: profile?.pmSquat ?? 0, bench: profile?.pmBench ?? 0, deadlift: profile?.pmDead ?? 0 };
    const defs: Array<{ lift:'squat'|'bench'|'deadlift'; label:string; max:string }> = [
      { lift:'squat', label:'Присед', max: meetMaxS },
      { lift:'bench', label:'Жим лёжа', max: meetMaxB },
      { lift:'deadlift', label:'Тяга', max: meetMaxD },
    ];
    const rows: Array<{ lift:string; label:string; attempts: ReturnType<typeof meetAttemptsFor>; warmup: Array<{ pct:number; weight:number; reps:number }> }> = [];
    for (const d of defs) {
      const pm = parseFloat(d.max) || profilePm[d.lift] || 0;
      if (pm<=0) continue;
      const attempts = meetAttemptsFor(pm, meetStrategy);
      rows.push({ lift:d.lift, label:d.label, attempts, warmup: warmupToOpener(attempts.opener) });
    }
    return rows;
  }, [meetMaxS, meetMaxB, meetMaxD, meetStrategy, profile?.pmSquat, profile?.pmBench, profile?.pmDead]);
  const sexFromProfile = useMemo(()=>{
    try {
      const raw = JSON.parse(localStorage.getItem('he_profile_v2')||'null');
      const personal = raw?.personal ?? raw?.settings?.personal ?? {};
      return personal.sex==='male'||personal.sex==='female';
    } catch { return false; }
  }, []);
  const relReport = useMemo(()=>{
    // ПМ: введённые вручную → из профиля (pmSquat/pmBench/pmDead) → нет данных.
    const s = parseFloat(meetMaxS) || (profile?.pmSquat ?? 0);
    const b = parseFloat(meetMaxB) || (profile?.pmBench ?? 0);
    const d = parseFloat(meetMaxD) || (profile?.pmDead ?? 0);
    const bw = profile?.bodyWeight ?? 0;
    if (s<=0||b<=0||d<=0||bw<=0) return null;
    return relativeStrengthFullReport(s, b, d, bw, bwSex);
  }, [meetMaxS, meetMaxB, meetMaxD, profile?.bodyWeight, profile?.pmSquat, profile?.pmBench, profile?.pmDead, bwSex]);

  const anthroHint = useMemo(()=>{
    try {
      const raw = JSON.parse(localStorage.getItem('he_profile_v2') || 'null');
      const personal = raw?.personal ?? raw?.settings?.personal ?? {};
      const armSpan = parseFloat(armSpanInput) || (typeof personal?.armSpanCm === 'number' ? personal.armSpanCm : NaN);
      const height = typeof personal?.height === 'number' ? personal.height : NaN;
      if (Number.isFinite(armSpan) && Number.isFinite(height) && height>0) {
        const diff = Math.round(armSpan - height);
        if (diff > 5) return `🦴 Длинные руки (размах +${diff}см к росту) → рекомендуем уже хват (1.0×) + локти 30-45° tucked + акцент на трицепс/широчайшие.`;
        if (diff < -5) return `🦴 Короткие руки (размах ${diff}см) → выгодно шире хват (до 81см) + локти 60-70° flared + грудь-доминант.`;
      }
      const sh = parseFloat(shoulderInput) || (typeof personal?.shoulderWidthCm === 'number' ? personal.shoulderWidthCm : NaN);
      if (Number.isFinite(sh)) return `🦴 Ширина плеч ${sh}см — ориентир: narrow = 1.0× биакром., wide = 1.5×.`;
      return null;
    } catch { return null; }
  }, [armSpanInput, shoulderInput]);

  const toggleWeakGroup = (g:string)=> setWeakMuscleGroups(cur=> cur.includes(g)?cur.filter(x=>x!==g):[...cur,g]);
  const toggleWeakSub = (k:string)=> setWeakMuscleSubs(cur=> cur.includes(k)?cur.filter(x=>x!==k):[...cur,k]);
  const toggleIssue = (iss:BarPathIssue)=> setIssues(cur=> cur.includes(iss)?cur.filter(x=>x!==iss):[...cur,iss]);
  const geomKey = (o:LimiterOption)=> `${o.lift}|${o.category}|${o.id}`;

  const toggleGeom = (o:LimiterOption, name:string)=>{
    const k=geomKey(o);
    setSelectedGeom(cur=>{ const s=new Set(cur[k]||[]); if(s.has(name)) s.delete(name); else s.add(name); return {...cur, [k]:[...s]}; });
  };
  const addGeom = (o:LimiterOption, names:string[])=>{
    if(!names.length) return;
    const k=geomKey(o);
    setSelectedGeom(cur=> ({...cur, [k]:[...new Set([...(cur[k]||[]), ...names])]}));
  };
  const toggleGeomDay = (o:LimiterOption, day:number)=>{
    const k=geomKey(o);
    setDaysGeom(cur=>{ const s=new Set(cur[k]||[]); if(s.has(day)) s.delete(day); else s.add(day); return {...cur, [k]:[...s].sort((a,b)=>a-b)}; });
  };
  const diagKey = (prefix:string, id:string)=> `${lift}|${prefix}|${id}`;
  const toggleDiag = (k:string, name:string)=> setSelectedDiag(cur=>{ const s=new Set(cur[k]||[]); if(s.has(name)) s.delete(name); else s.add(name); return {...cur, [k]:[...s]}; });
  const addDiag = (k:string, names:string[])=>{ if(!names.length) return; setSelectedDiag(cur=> ({...cur, [k]:[...new Set([...(cur[k]||[]), ...names])]})); };
  const toggleDiagDay = (k:string, day:number)=> setDaysDiag(cur=>{ const s=new Set(cur[k]||[]); if(s.has(day)) s.delete(day); else s.add(day); return {...cur, [k]:[...s].sort((a,b)=>a-b)}; });

  const applyAll = ()=>{
    // P4: red-flag стоп — вставка заблокирована, к врачу
    const red = checkRedFlags(redFlags);
    if (red.blocked) {
      setShareMsg(red.text);
      setTimeout(()=>setShareMsg(null), 4000);
      return;
    }
    // P7: baseline «было» для Δ-тренда
    if (weakHints.length) {
      const snap = snapshotWeakE1rm(weakHints);
      saveTrend(snap);
      setTrendBase(snap);
    }
    // 1) слабые мышцы + слабые точки + bar-path + sticking через weakpoints
    const phaseGroups = effectivePhase ? groupsForPhase(lift, effectivePhase as WeakPoint) : [];
    const weakGroups = [...new Set([...weakMuscleSubs.map(k=>k.split('|')[0]), ...phaseGroups.filter(Boolean)])];
    const plWeakPoints = effectivePhase ? [{ lift, weakPoint: effectivePhase, days: daysDiag[`${lift}|${effectivePhase}`] ?? [] }] : [];
    // Добавим technique_geometry как диагностические? Нет — как limiter
    // P0: только выборы текущего движения. Раньше сюда уезжали ВСЕ лифты сразу:
    // выбрал геометрию приседа → переключился на жим → приседания попали в жимовой план.
    const diagnosticExerciseMap: Record<string,string[]> = pickLiftScoped(selectedDiag, lift);
    const diagnosticDayMap: Record<string,number[]> = pickLiftScoped(daysDiag, lift);
    // Слабые мышцы (выбранные подгруппы) уже отражены в selectedDiag через muscleAnalyses —
    // дополнительная автогенерация кандидатов не требуется (избегаем дублей в планировщике).
    // weakpoints apply (P2: слабая сторона едет только при замере ≥10%)
    const weakSide = asymDiag && asymDiag.verdict !== 'ok' ? asymDiag.weaker : (asymSide ?? null);
    // P5: протокол каждого имени из раскладки цикла — мост вставит показанное, не фикс
    const diagnosticProtocolMap: Record<string, { pct: number; reps: number; sets: number; rir: number }> = {};
    for (const names of Object.values(diagnosticExerciseMap)) for (const n of names ?? []) {
      if (typeof n === 'string' && !(n in diagnosticProtocolMap)) diagnosticProtocolMap[n] = diagnosticProtocolFromCycle(template ?? undefined, n);
    }
    const hasWeak = weakGroups.length>0 || plWeakPoints.length>0 || Object.keys(diagnosticExerciseMap).length>0;
    const limiterExerciseMap: Record<string,string[]> = pickLiftScoped(selectedGeom, lift);
    const limiterProtocolMap: Record<string,{protocol:any; category:string}> = {};
    const limiterDayMap: Record<string,number[]> = pickLiftScoped(daysGeom, lift);
    for (const cat of LIMITER_CATEGORIES) for (const o of limiterOptionsFor(cat.id, lift)) {
      const k=geomKey(o);
      if ((limiterExerciseMap[k]||[]).length) limiterProtocolMap[k]={ protocol:o.protocol, category:o.category };
    }
    const totalLim = Object.values(limiterExerciseMap).reduce((s,n)=>s+n.length,0);
    // Очередь пакетов: исключает перезапись слабых точек синхронным вызовом limiter.
    const queue: any[] = [];
    if (hasWeak) {
      queue.push({ kind:'weakpoints', label:`Мастер ${LIFT_RU[lift]}: слабые ${weakGroups.join(', ')||'—'} + фаза ${effectivePhase||'—'}`, ts: Date.now(), data:{ groups: weakGroups, plWeakPoints, diagnosticExerciseMap, diagnosticDayMap, weakGroupExerciseMap: {}, weakGroupDayMap:{}, diagnosticWeakSide: weakSide, diagnosticProtocolMap, redBlocked: false } });
    }
    if (totalLim>0) {
      const geomCnt = Object.keys(limiterExerciseMap).filter(k=>k.includes('|technique_geometry|')).reduce((s,k)=>s+(limiterExerciseMap[k]?.length||0),0);
      const otherCnt = totalLim - geomCnt;
      queue.push({ kind:'limiter', label:`Мастер ${LIFT_RU[lift]}: геометрия ${geomCnt} + лимитеры ${otherCnt} = ${totalLim} упр.`, ts: Date.now(), data:{ limiterExerciseMap, limiterProtocolMap, limiterDayMap } });
    }
    if (queue.length > 0) {
      try {
        const existing = JSON.parse(localStorage.getItem('he_planner_apply_queue') || '[]');
        const next = Array.isArray(existing) ? [...existing, ...queue] : queue;
        localStorage.setItem('he_planner_apply_queue', JSON.stringify(next));
      } catch (e) { console.warn('[LiftMasterCard] queue save failed:', e); }
      // Доставляем первый пакет сразу, остальные SRCBBScreen подтянет из очереди.
      applyToPlanner(queue[0]);
    }
    if (!hasWeak && totalLim===0) {
      // если ничего не выбрано — подсказка
      applyToPlanner({ kind:'limiter', label:`Мастер ${LIFT_RU[lift]}: просмотр (ничего не выбрано)`, data:{ limiterExerciseMap:{}, limiterProtocolMap:{}, limiterDayMap:{} } });
    }
  };

  /** Единый вход экспорта — все поля, которые поддерживает движок.
   *  Раньше 9 из них (наклон/turnover Kinovea, асимметрия, метрика и порог VBT, пауза, LVP r²)
   *  не передавались, и отчёт выходил беднее, чем реально посчитано в карточке. */
  const diagExportInput = (): MovementDiagnosticsExportInput => {
    const best = parseFloat(vbtBest), last = parseFloat(vbtLast), w = parseFloat(vbtWeight);
    const vd = (Number.isFinite(best) && Number.isFinite(last) && best > 0 && last > 0 && last <= best)
      ? diagnoseVelocity(lift, best, last, Number.isFinite(w) && w > 0 ? w : undefined)
      : null;
    const lvp = lvpResult ?? lvpSaved[lift] ?? null;
    const pauseMs = parseFloat(vbtPauseMs);
    const SIDE_RU: Record<string, string> = { left: 'слева', right: 'справа', front: 'фронт' };
    const DEVICE_RU: Record<string, string> = { phone: 'телефон', kinovea: 'Kinovea', enode: 'Enode' };
    const VERDICT_RU: Record<string, string> = { worse: 'vmax упал', better: 'vmax вырос', same: 'vmax без изменений' };
    const csvK = parseFloat(kinoveaScale);
    return {
      lift, liftRu: LIFT_RU[lift],
      phase: effectivePhase ?? '',
      phaseRu: (PHASE_RU as Record<string,string>)[String(effectivePhase ?? '')] ?? String(effectivePhase ?? ''),
      issues, issuesRu: issues.map(i=>ISSUE_RU[i]),
      vbtBest: Number.isFinite(best) ? best : null,
      vbtLast: Number.isFinite(last) ? last : null,
      vbtWeightKg: Number.isFinite(w) ? w : null,
      vbtLossPct: vd ? vd.lossPct : null,
      vbtZone: vd ? vd.zone : '',
      videoNote,
      kinoveaXLoop: kinoveaResult ? kinoveaResult.xLoop : null,
      kinoveaXBias: kinoveaResult ? kinoveaResult.xBias : null,
      kinoveaTurnoverMs: kinoveaResult && kinoveaResult.turnoverMs != null ? kinoveaResult.turnoverMs : null,
      kinoveaReps: kinoveaReps.length > 0 ? kinoveaReps.length : null,
      // Средняя и пиковая — разные величины: средняя едет числом, а оговорка рядом
      // говорит, что MVT/LVP считаются по ней, а не по vmax.
      videoVMeanMS: kinoveaVMean ? kinoveaVMean.mean : null,
      videoVMeanNote: kinoveaVMean
        ? `средняя по ${kinoveaVMean.reps} повт.`
          + (kinoveaVMean.peak > 0 ? `, пиковая ${kinoveaVMean.peak} м/с (в ${kinoveaVMean.peakToMean} раза выше)` : '')
          + '; MVT и LVP считаются по средней скорости, а не по пиковой'
        : (kinoveaResult
          ? 'в видео есть только пиковая скорость (vmax) — это не средняя; с MVT/LVP её не сравнивайте'
          : null),
      overlayVelocityLossPct: kinoveaOverlay ? kinoveaOverlay.velocityLossPct : null,
      heatSlowPct: kinoveaHeatSummary ? kinoveaHeatSummary.slowPct : null,
      heatStickingHeightCm: kinoveaHeatSummary ? kinoveaHeatSummary.stickingHeightCm : null,
      heatStickingSpeedCmS: kinoveaHeatSummary ? kinoveaHeatSummary.stickingSpeedCmS : null,
      weightKg: curWeightKg,
      captureQuality: captureQuality.flag === 'unknown' ? 'не задано'
        : `${captureQuality.flag === 'ok' ? 'в норме' : 'грубо'} — ${captureQuality.reason}`,
      // Отчёт должен объяснять, откуда взялась линия: без этого его нельзя воспроизвести.
      captureDetails: [
        capture.heightM.trim() ? `камера ${capture.heightM.trim()} м` : '',
        capture.distM.trim() ? `дистанция ${capture.distM.trim()} м` : '',
        capture.side ? SIDE_RU[capture.side] ?? '' : '',
        capture.device ? DEVICE_RU[capture.device] ?? '' : '',
      ].filter(Boolean).join(' · ') || null,
      angleCheck: angleCheck ? angleCheck.reason : '',
      angleDriftPct: angleCheck ? angleCheck.driftPct : null,
      angleBasis: angleCheck ? angleCheck.basis : undefined,
      refAzimuthDeg: curRefAngle ? curRefAngle.azimuthDeg : null,
      refLengthCm: curRefAngle ? curRefAngle.lengthCm : null,
      // Только когда поправка реально применена: «поправка меньше точности» в отчёт не идёт как число.
      xLoopRefCorrectedCm: xLoopFix.flag === 'ok' ? xLoopFix.correctedCm : null,
      xLoopRefCorrectionPct: xLoopFix.flag === 'ok' ? xLoopFix.pct : null,
      // Неразрешённый спор параметров и замера не должен прятаться в отчёте.
      angleMetaConflict: sideConflict ? sideConflict.text : null,
      // Сторона камеры: живой замер по кадру важнее сохранённого, а отсутствие
      // замера — тоже факт, который в отчёте называется словами.
      refSideNote: refSide && refSide.side !== 'unknown'
        ? refSide.text
        : curRefAngle?.side
          ? `замер по кадру: камера ${curRefAngle.side === 'left' ? 'слева' : 'справа'}${curRefAngle.sideMirrored ? ' (зеркальный кадр)' : ''}`
          : refSide && refTaps.length >= 2
            ? refSide.text
            : null,
      // Чем подтверждён угол: проверенный вторым эталоном и одиночный — разные утверждения.
      refCrossNote: curRefAngle
        ? (curRefAngle.checked === 'both'
          ? `угол подтверждён вторым эталоном на другой оси (расхождение ${curRefAngle.crossDevPct ?? 0}%, cos²+sin²≈1)`
          : 'проверен один эталон: ось размечена по выбору пользователя и вторым отрезком не подтверждена')
        : null,
      // Направление ухода: без него «+0.5 см» в отчёте не читается вовсе.
      driftDirection: driftDir.dir === 'unknown' ? null : driftDir.text,
      // Модель поворота — только вместе с подписью «это пересчёт»: цифра без неё
      // читается как второй замер.
      modelNote,
      // Прошлая сессия: дельта едет в отчёт вместе со своими оговорками. Без них отчёт
      // молча повторял бы две ошибки, которые в хабе уже помечены — другой вес и другой ракурс.
      sessionDeltaVmaxPct: sessionCompare ? sessionCompare.deltaPct : null,
      sessionDeltaXLoopCm: sessionCompare ? sessionCompare.deltaXLoopCm : null,
      sessionDeltaXLoopCorrectedCm: angleMismatch ? angleMismatch.correctedDeltaCm : null,
      sessionNote: sessionCompare
        ? [
            savedSeries ? `прошлая сессия ${new Date(savedSeries.savedAt).toLocaleDateString('ru-RU')}` : '',
            VERDICT_RU[sessionCompare.verdict] ?? '',
            sessionCaveat,
          ].filter(Boolean).join(' · ')
        : null,
      refAxis: curRefAngle ? (curRefAngle.axis === 'along' ? 'along' : 'across') : null,
      videoOverlayMode: kinoveaResult ? (curPersp ? 'perspective' : curCalib ? 'calibration' : 'panel') : '',
      videoScalePxPerCm: curCalib ? Math.round(curCalib.pxPerCm * 100) / 100 : null,
      videoPerspSkewPct: curPersp ? perspectiveSkewPct(curPersp) : null,
      videoPerspAnchors: curPersp ? curPersp.anchors.length : null,
      videoOffsetSec: curOffset > 0 ? curOffset : null,
      csvScaleCmPerUnit: Number.isFinite(csvK) && csvK > 0 ? csvK : null,
      asymmetryPct: asymDiag ? asymDiag.pct : null,
      asymmetryVerdict: asymDiag ? asymDiag.text : '',
      vbtMetric,
      vbtMetricNote: vbtConversion.text
        ? `${vbtConversion.basis === 'measured' ? 'по своим видео' : 'оценка'}: ${vbtConversion.text} На потерю скорости не влияет (она — отношение), на зону MVT и e1RM влияет.`
        : null,
      vbtThreshold,
      vbtPauseMs: Number.isFinite(pauseMs) ? pauseMs : null,
      lvpR2: lvp ? lvp.r2 : null,
      createdAt: new Date().toISOString(),
    };
  };

  // Счётчики — только по текущему движению (это то, что реально уйдёт в план).
  const scopedGeom = useMemo(()=> pickLiftScoped(selectedGeom, lift), [selectedGeom, lift]);
  const scopedDiag = useMemo(()=> pickLiftScoped(selectedDiag, lift), [selectedDiag, lift]);
  const selectedGeomCount = Object.values(scopedGeom).reduce((s,n)=>s+n.length,0);
  const selectedDiagCount = Object.values(scopedDiag).reduce((s,n)=>s+n.length,0);
  const totalSelected = selectedGeomCount + selectedDiagCount + weakMuscleSubs.length;
  const totalSelectedAllLifts = Object.values(selectedGeom).reduce((s,n)=>s+n.length,0) + Object.values(selectedDiag).reduce((s,n)=>s+n.length,0) + weakMuscleSubs.length;
  /** Ничего не заполнено → вместо пустых блоков показываем «Быстрый старт». */
  const nothingFilled = !phase
    && !String(vbtLast).trim()
    && !kinoveaResult
    && kinoveaReps.length === 0
    && totalSelected === 0
    && issues.length === 0
    && redFlags.length === 0
    && !String(capture.heightM).trim()
    && !String(capture.distM).trim();

  // analyses for weak muscle subs
  const muscleAnalyses = useMemo(()=>{
    if (!template) return {} as Record<string, any>;
    const out: Record<string, any> = {};
    for (const k of weakMuscleSubs) {
      const [group, subId]=k.split('|');
      const detail = WEAK_MUSCLE_DETAIL.find(d=>d.id===group);
      const sub = detail?.subs.find(s=>s.sub===subId);
      if (!detail||!sub) continue;
      const cands = getPLWeakGroupExerciseCandidates(template, group).filter(ex=> sub.patterns.includes(ex.movementPattern||'')).filter(ex=> !sub.nameRe || sub.nameRe.test(`${ex.name} ${ex.targetMuscle||''}`)).slice(0,5);
      out[k]={ items: cands.map((ex,idx)=>({ exercise:ex, targetGroup:group, optimal:idx===0, rationale:`Слабая мышца «${sub.label}» — ассистент из раскладки цикла`, protocol: protocolFromCycle(template, group), pattern: ex.movementPattern||'' }))};
    }
    return out;
  }, [template, weakMuscleSubs]);

  return (
    <div className="train-lift lm-lab" style={{ padding: 10, color: FG }}>
      {/* Лабораторная шапка: выбранное движение + счётчик 12 движений */}
      <header className="dl-panel lm-head">
        <div className="dl-hero-top lm-head__top">
          <div className="dl-hero-icon lm-head__icon" aria-hidden="true">🏋️</div>
          <div className="dl-hero-copy">
            <div className="dl-eyebrow">ЕДИНЫЙ ИНСТРУМЕНТ</div>
            <h3 className="dl-panel-title lm-head__title">{LIFT_RU[lift]} — единый инструмент</h3>
            <p className="dl-panel-hint">13 блоков: безопасность → слабые мышцы → слабые точки → мёртвые точки → траектория → геометрия → VBT → видео → срывы → RIR → мезо → лимитеры → старт (+ антропометрия)</p>
          </div>
          <span className="dl-chip dl-chip--accent lm-head__count">{Object.keys(LIFT_RU).length} движений</span>
        </div>
        <p className="lm-head__hint">Один экран — полный выбор по движению, <b>видео</b> (BlazePose) и доп.движения. Выбери движение ниже — все блоки перестроятся.</p>
      </header>
      <div className="dl-callout lm-pairs">
        <span aria-hidden="true">📐</span>
        <span>Геометрия техники — <b>{diag.limiter.techniqueGeometry.length}</b> парам. для {LIFT_RU[lift]} · {diag.headerHint}</span>
      </div>
      {anthroHint && (
        <div className="dl-callout dl-callout--accent lm-anthro">
          <span aria-hidden="true">🦴</span>
          <span>{anthroHint} <span className="lm-anthro__note">(задаётся ниже; пока без видео — планируем VBT/видео-замер скорости и углов).</span></span>
        </div>
      )}
      {/* выбор движения — сетка pill-кнопок .dl-tab в потоке (не липкая шапка) */}
      <section className="dl-panel lm-picker" aria-label="Выбор движения">
        <div className="dl-panel__head lm-picker__head">
          <div>
            <div className="dl-kicker">Движение</div>
            <div className="dl-panel-title">{LIFT_RU[lift]}</div>
          </div>
          <span className="dl-chip">{Object.keys(LIFT_RU).length} вариантов</span>
        </div>
        <div className="lm-lift-grid" role="group" aria-label="Двенадцать движений">
          {(Object.keys(LIFT_RU) as Lift[]).map(l=>{ const on=lift===l; return <button type="button" key={l} data-lift-nav={l} aria-pressed={on} className={`dl-tab lm-lift-tab ${on ? 'is-active' : ''}`} onClick={()=>setLift(l)} style={{ minHeight: 44, padding: '8px 10px', borderRadius: 999, cursor: 'pointer', fontSize: 11, fontWeight: 800, lineHeight: 1.15, textAlign: 'center', border: `1px solid ${on ? ACCENT_LINE : LINE}`, background: on ? ACCENT_SOFT : PANEL, color: on ? ACCENT : DIM, boxShadow: on ? `inset 0 0 0 1px ${ACCENT_LINE}` : 'none' }}>{LIFT_RU[l]}{on?' ✓':''}</button>; })}
        </div>
      </section>
      {/* Экспресс-триаж: почему не идёт движение сегодня */}
      <div className="dl-card lm-triage" data-testid="lift-express-triage">
        <div className="lm-card-head">
          <span className="lm-card-title">🩺 Экспресс-триаж: почему не идёт {LIFT_RU[lift]} сегодня?</span>
        </div>
        <div className="lm-chip-row">
          {[
            { k:'cns' as const, label:'😴 Недосып / ЦНС' },
            { k:'joint' as const, label:'🩹 Дискомфорт в суставе' },
            { k:'tech' as const, label:'🌀 Плывёт техника' },
          ].map(({ k, label }) => {
            const on = triageFlags[k];
            return (
              <button
                key={k}
                type="button"
                aria-pressed={on}
                className={`lm-chip-btn ${on ? 'is-on' : ''}`}
                onClick={() => setTriageFlags((prev) => ({ ...prev, [k]: !prev[k] }))}
              >
                {label}
              </button>
            );
          })}
        </div>
        {(triageFlags.cns || triageFlags.joint || triageFlags.tech) && (
          <div className="dl-callout lm-triage__out" role="status">
            {triageFlags.cns && <div>• <b>ЦНС / усталость:</b> снимите 5–10% веса или оставьте +2 RIR, увеличьте отдых до 3–4 мин.</div>}
            {triageFlags.joint && <div>• <b>Сустав:</b> замените угол/хват (нейтральный, пауза 2с без отскока) и выполните прехаб до рабочих подходов.</div>}
            {triageFlags.tech && <div>• <b>Техника:</b> 2–3 разминочных сета в темпе 3-1-1-0 на 60–70% 1RM с фокусом на траекторию и упор.</div>}
            <div className="lm-chip-row lm-triage__links">
              {triageFlags.joint && (
                <button type="button" className="lm-chip-btn is-on is-danger" onClick={() => dispatchTrainingOpenTab('joints_ortho')}>
                  🦴 Открыть суставы →
                </button>
              )}
              {triageFlags.cns && (
                <button type="button" className="lm-chip-btn is-on is-warn" onClick={() => dispatchTrainingOpenTab('taper_planner')}>
                  📉 Проверить разгрузку / тапер →
                </button>
              )}
            </div>
          </div>
        )}
      </div>
      {/* Снимки техники: До / После */}
      {(() => {
        const list = Array.isArray(techSnaps[lift]) ? techSnaps[lift] : [];
        const curIssues = issues.length + redFlags.length;
        const first = list.length >= 2 ? list[0] : null;
        const last = list.length >= 2 ? list[list.length - 1] : null;
        const delta = first && last ? last.issuesCount - first.issuesCount : 0;
        const saveSnap = () => {
          const entry = {
            id: `snap_${Date.now()}`,
            date: localIsoDate(),
            lift,
            issuesCount: curIssues,
            phase: phase || 'не задана',
            note: techNote.trim(),
          };
          const nextList = [...list, entry].slice(-10);
          const nextMap = { ...techSnaps, [lift]: nextList };
          setTechSnaps(nextMap);
          setTechNote('');
          try {
            localStorage.setItem('he_lift_tech_snaps_v1', JSON.stringify(nextMap));
          } catch { /* ignore */ }
        };
        const clearSnaps = () => {
          const nextMap = { ...techSnaps };
          delete nextMap[lift];
          setTechSnaps(nextMap);
          try {
            localStorage.setItem('he_lift_tech_snaps_v1', JSON.stringify(nextMap));
          } catch { /* ignore */ }
        };
        return (
          <div className="dl-card lm-snaps" data-testid="lift-before-after">
            <div className="lm-card-head lm-snaps__head">
              <span className="lm-card-title">📸 Снимки техники: До / После ({list.length}/10)</span>
              <span className="lm-snaps__meta">Сейчас замечаний: <b>{curIssues}</b> · фаза: <b>{phase || '—'}</b></span>
            </div>
            <div className="lm-form-row">
              <input
                type="text"
                aria-label="Заметка к снимку техники"
                placeholder="Короткая заметка (например: шире хват)…"
                value={techNote}
                onChange={(e) => setTechNote(e.target.value)}
                style={{ flex: 1, minWidth: 160, minHeight: 44, padding: '8px 10px', borderRadius: 10, border: `1px solid ${LINE}`, background: PANEL2, color: FG, fontSize: 12 }}
              />
              <button type="button" onClick={saveSnap} className="dl-btn dl-btn--soft" style={LM_BTN_SOFT}>💾 Сохранить снимок</button>
              {list.length > 0 && (
                <button type="button" onClick={clearSnaps} className="dl-btn dl-btn--ghost" style={LM_BTN_GHOST}>Очистить</button>
              )}
            </div>
            {first && last && (
              <div className={`dl-callout lm-snaps__delta ${delta <= 0 ? 'is-ok' : 'is-warn'}`}>
                <span>
                  <b>До ({first.date})</b> → <b>После ({last.date})</b>: замечаний{' '}
                  <b>{first.issuesCount} → {last.issuesCount}</b>{' '}
                  <span className={`lm-snaps__verdict ${delta <= 0 ? 'is-ok' : 'is-warn'}`}>
                    ({delta > 0 ? `+${delta} ⚠️` : `${delta} ✅`})
                  </span>
                  {last.note ? <span className="lm-snaps__note">Заметка: {last.note}</span> : null}
                </span>
              </div>
            )}
          </div>
        );
      })()}
      {/* Поиск по блокам: 14 свёрнутых секций — глазами по ленте их не найти. */}
      <div className="dl-panel lm-search">
        <div className="lm-search__row">
          <input
            data-lift="hub-search"
            aria-label="Поиск по блокам хаба"
            type="search"
            placeholder="Поиск по блокам: видео, vmax, мезо…"
            value={hubQuery}
            onChange={e=>setHubQuery(e.target.value)}
            onKeyDown={e=>{
              if (e.key !== 'Enter') return;
              const hit = searchHubSections(hubQuery)[0];
              if (hit) { jumpToSection(hit.key, hit.id); setHubQuery(''); }
            }}
            className="lm-search__input"
            style={{ flex:'1 1 150px', minHeight:44 }}
          />
          {hubQuery !== '' && (
            <button type="button" data-lift="hub-search-clear" aria-label="Очистить поиск" onClick={()=>setHubQuery('')} className="dl-btn dl-btn--ghost lm-search__clear" style={{ ...LM_BTN_GHOST, minWidth: 44, padding: '9px 11px' }}>✕</button>
          )}
        </div>
        {hubQuery.trim().length >= 2 && (
          <div className="lm-chip-row lm-search__hits">
            {searchHubSections(hubQuery).map(hit => (
              <button type="button" key={hit.id} data-lift="hub-search-hit" data-section={hit.id} onClick={()=>{ jumpToSection(hit.key, hit.id); setHubQuery(''); }} className="dl-tab lm-search-hit" style={{ minHeight: 44, padding: '8px 12px', borderRadius: 999, cursor: 'pointer', border: `1px solid ${LINE}`, background: PANEL, color: FG, fontSize: 11, fontWeight: 800 }}>{hit.label}</button>
            ))}
            {searchHubSections(hubQuery).length === 0 && (
              <span className="lm-muted" style={{ fontSize: 10.5, color: DIM }}>Ничего не нашлось — попробуйте «видео», «VBT», «срывы».</span>
            )}
          </div>
        )}
      </div>
      {/* Быстрый старт: пока ничего не заполнено — три честных шага вместо пустых блоков. */}
      {!onboardHidden && nothingFilled && (
        <div data-lift="quick-start" className="dl-panel lm-quick">
          <div className="dl-panel__head lm-quick__head">
            <div>
              <div className="dl-kicker">Быстрый старт</div>
              <div className="dl-panel-title">🚀 3 шага для {LIFT_RU[lift]}</div>
            </div>
            <button type="button" data-lift="quick-start-hide" aria-label="Скрыть быстрый старт" onClick={()=>{
              setOnboardHidden(true);
              try { localStorage.setItem('he_lift_master_onboard_v1', '1'); } catch {}
            }} className="dl-btn dl-btn--ghost lm-quick__hide" style={{ ...LM_BTN_GHOST, padding: '8px 12px' }}>Скрыть</button>
          </div>
          <div className="lm-quick__steps">
            {[
              { n:1, key:'sec2', dom:'sec-3', text:'Слабая точка в фазе движения', hint:'что тормозит штангу' },
              { n:2, key:'sec6', dom:'sec-7', text:'Замер скорости (VBT)', hint:'лучшая и последняя, м/с' },
              { n:3, key:'secVideo', dom:'sec-8', text:'Видео сбоку и разбор CSV', hint:'xLoop, серия повторов, экспорт' },
            ].map(step => (
              <button type="button" key={step.n} data-lift={`quick-start-${step.n}`} onClick={()=> jumpToSection(step.key, step.dom)} className="lm-quick-step">
                <span className="lm-quick-num" aria-hidden="true">{step.n}</span>
                <span className="lm-quick-copy">
                  <span className="lm-quick-title">{step.text}</span>
                  <span className="lm-quick-hint">{step.hint}</span>
                </span>
                <span className="lm-quick-arrow" aria-hidden="true">→</span>
              </button>
            ))}
          </div>
          <p className="lm-quick__note">Данные сохраняются на устройстве; хаб ничего не отправляет в сеть. Шаги можно пропускать в любом порядке.</p>
        </div>
      )}
      {/* антропометрия редактор */}
      <div id="sec-0" style={collapsibleCard('var(--dl-accent, var(--accent))')}>
        <button type="button" onClick={()=> toggleCollapsed('secAnthro')} aria-expanded={!collapsed['secAnthro']} style={headerBtnStyle('var(--dl-accent, var(--accent))', !!collapsed['secAnthro'])}>
          <span style={{ display:'flex', alignItems:'center', gap:8, minWidth:0 }}>
            <span style={{ width:26, height:26, borderRadius:7, display:'flex', alignItems:'center', justifyContent:'center', background:'linear-gradient(135deg,var(--dl-accent, var(--accent)),var(--dl-accent, var(--accent)))', boxShadow:'0 2px 8px var(--dl-accent-line, var(--accent-line))', fontSize:13, flexShrink:0 }}>📏</span>
            <span style={{ minWidth:0 }}>
              <span style={{ fontSize:11, fontWeight:800, color:'var(--dl-accent, var(--accent))' }}>Антропометрия</span>
              <span style={{ fontSize: 10, color:'var(--dl-fg, var(--text))', opacity:0.72, display:'block', marginTop:1 }}>Размах рук · ширина плеч · подсказки хвата/локтей</span>
            </span>
          </span>
          <span style={{ width:22, height:22, borderRadius:6, display:'flex', alignItems:'center', justifyContent:'center', background: collapsed['secAnthro'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'var(--dl-accent-soft, var(--accent-dim))', border:`1px solid ${collapsed['secAnthro'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'var(--dl-accent-line, var(--accent-line))'}`, color: collapsed['secAnthro'] ? 'rgba(255,255,255,0.5)' : 'var(--dl-accent, var(--accent))', fontSize:10, transform: collapsed['secAnthro'] ? 'rotate(-90deg)' : 'rotate(0deg)', transition:'transform 0.2s' }}>{collapsed['secAnthro'] ? '▶' : '▼'}</span>
        </button>
        {!collapsed['secAnthro'] && <div style={{ padding:12 }}>
        <div style={{ fontSize:11, fontWeight:800, color:'var(--dl-accent, var(--accent))', display:'none' }}>📏 Антропометрия (для геометрии)</div>
        <div style={{ fontSize:10, color:DIM, lineHeight:1.4 }}>Размах рук и ширина плеч влияют на подсказки хвата/локтей. Сохраняется в профиль.</div>
        <div style={{ display:'flex', gap:6, flexWrap:'wrap', marginTop:6, alignItems:'center' }}>
          <label style={{ fontSize:10, color:DIM }}>Размах рук (см): <input value={armSpanInput} onChange={e=>setArmSpanInput(e.target.value)} placeholder="180" style={{ width:70, marginLeft:4, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', color:'var(--dl-fg, var(--text))', borderRadius:6, padding:'4px 6px', fontSize:11 }} /></label>
          <label style={{ fontSize:10, color:DIM }}>Плечи (см): <input value={shoulderInput} onChange={e=>setShoulderInput(e.target.value)} placeholder="42" style={{ width:60, marginLeft:4, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', color:'var(--dl-fg, var(--text))', borderRadius:6, padding:'4px 6px', fontSize:11 }} /></label>
          <button type="button" onClick={()=>{
            try{
              const raw = JSON.parse(localStorage.getItem('he_profile_v2')||'{}');
              const personal = raw.personal ?? raw.settings?.personal ?? {};
              const ns = parseFloat(armSpanInput); if(Number.isFinite(ns)&&ns>0) personal.armSpanCm=ns;
              const sh = parseFloat(shoulderInput); if(Number.isFinite(sh)&&sh>0) personal.shoulderWidthCm=sh;
              if(raw.personal) raw.personal=personal; else if(raw.settings?.personal) raw.settings.personal=personal; else raw.personal=personal;
              localStorage.setItem('he_profile_v2', JSON.stringify(raw));
              // force re-render hint
              if (Number.isFinite(ns) && ns > 0) setArmSpanInput(String(ns));
               if (Number.isFinite(sh) && sh > 0) setShoulderInput(String(sh));
            }catch{}
          }} style={{ ...btn, background:'var(--dl-accent-soft, var(--accent-dim))', color:'var(--dl-accent, var(--accent))', border:'1px solid var(--dl-accent-line, var(--accent-line))' }}>💾 Сохранить</button>
        </div>
      </div>}</div>

      {typeof navigator !== 'undefined' && !navigator.onLine && (
        <div className="dl-callout dl-callout--warn lm-offline">
          <span aria-hidden="true">📴</span>
          <span>Офлайн-режим: CV-видео недоступно, используйте ручной ввод и Kinovea CSV.</span>
        </div>
      )}
      {/* Навигация по блокам — обычный ряд в потоке. Номера совпадают с заголовками карточек
          (1→13); «Антропометрия» (sec-0) — настройка без номера и без пункта в ленте. */}
      <nav className="lm-nav" aria-label="Блоки диагностики движения">
        {HUB_SECTIONS.filter(s => s.id !== 'sec-0').map(({ id, label, key: collapseKey }) => (
          <button type="button"
            key={id}
            data-lift="nav-jump"
            className="dl-tab lm-navjump"
            onClick={() => {
              // Прыжок должен ПРИВЕСТИ К СОДЕРЖИМОМУ: по умолчанию блоки свёрнуты,
              // и раньше клик по «7 VBT» открывал пустую шапку.
              setCollapsed(cur => ({ ...cur, [collapseKey]: false }));
              requestAnimationFrame(() => {
                const el = document.getElementById(id);
                if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
              });
            }}
            style={{ minHeight: 44, padding: '8px 11px', borderRadius: 999, cursor: 'pointer', border: `1px solid ${LINE}`, background: PANEL, color: DIM, fontSize: 11, fontWeight: 800, whiteSpace: 'nowrap' }}>{label}</button>
        ))}
      </nav>
      {sessions.length === 0 && totalSelected === 0 && (
        <div className="dl-callout lm-onboard">
          <span aria-hidden="true">🧭</span>
          <span>
            <b>Онбординг:</b> выберите движение выше, затем пройдите блоки 1→13. Блоки 1–2 раскрыты, остальные
            открываются по нужде. Добавьте данные (VBT, Kinovea, L/R) — мастер подстроит рекомендации. Без дневника
            подсказки будут базовыми.
          </span>
        </div>
      )}
      {/* ── 0. Безопасность: red-флаги + зачёт IPF ── */}
      <div id="sec-1" style={collapsibleCard(redRes.blocked ? 'var(--dl-danger, var(--danger))' : 'var(--dl-warn, var(--warning))')}>
        <button type="button" data-lift="safety" aria-label="Безопасность и зачёт" onClick={()=> toggleCollapsed('sec0')} aria-expanded={!collapsed['sec0']} style={headerBtnStyle(redRes.blocked ? 'var(--dl-danger, var(--danger))' : 'var(--dl-warn, var(--warning))', !!collapsed['sec0'])}>
          <span style={{ display:'flex', alignItems:'center', gap:8, minWidth:0 }}>
            <span style={{ width:26, height:26, borderRadius:7, display:'flex', alignItems:'center', justifyContent:'center', background: redRes.blocked ? 'linear-gradient(135deg,var(--dl-danger, var(--danger)),#dc2626)' : 'linear-gradient(135deg,var(--dl-warn, var(--warning)),var(--dl-warn, var(--warning)))', boxShadow:'0 2px 8px rgba(245,158,11,0.35)', fontSize:13, flexShrink:0 }}>🛡</span>
            <span style={{ minWidth:0 }}>
              <span style={{ fontSize:11, fontWeight:800, color: redRes.blocked ? 'var(--dl-danger, var(--danger))' : 'var(--dl-warn, var(--warning))' }}>1 · Безопасность и зачёт {redRes.blocked ? '· СТОП' : ruleRes.verdict === 'clean' ? '· чисто' : ruleRes.verdict === 'fail' ? '· незачёт' : ''}</span>
              <span style={{ fontSize: 10, color:'var(--dl-fg, var(--text))', opacity:0.72, display:'block', marginTop:1 }}>Red-флаги · чек-лист IPF/USAPL</span>
            </span>
          </span>
          <span style={{ width:22, height:22, borderRadius:6, display:'flex', alignItems:'center', justifyContent:'center', background: collapsed['sec0'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'rgba(245,158,11,0.18)', border:`1px solid ${collapsed['sec0'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'rgba(245,158,11,0.28)'}`, color: collapsed['sec0'] ? 'rgba(255,255,255,0.5)' : 'var(--dl-warn, var(--warning))', fontSize:10, transform: collapsed['sec0'] ? 'rotate(-90deg)' : 'rotate(0deg)', transition:'transform 0.2s' }}>{collapsed['sec0'] ? '▶' : '▼'}</span>
        </button>
        {!collapsed['sec0'] && <div style={{ padding:12 }}>
          <div style={{ fontSize:10, fontWeight:800, color:'var(--dl-warn, var(--warning))' }}>🚩 Red-флаги (стоп вставки → к врачу, не диагноз)</div>
          <div style={{ display:'flex', gap:5, flexWrap:'wrap', marginTop:6 }}>
            {RED_FLAGS.map(f=>{ const on = redFlags.includes(f.id); return <button type="button" key={f.id} data-lift="red-flag" aria-label={`Флаг ${f.label}`} aria-pressed={on} onClick={()=>toggleRed(f.id)} style={{ minHeight:44, padding:'10px 12px', borderRadius:8, cursor:'pointer', border: on ? '1px solid var(--dl-danger, var(--danger))' : '1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', background: on ? 'rgba(239,68,68,0.15)' : 'transparent', color: on ? 'var(--dl-danger, var(--danger))' : DIM, fontSize:12, fontWeight:700 }}>{f.label}{on ? ' ✓' : ''}</button>; })}
          </div>
          <div role="status" style={{ marginTop:6, fontSize:10, color: redRes.blocked ? 'var(--dl-danger, var(--danger))' : redRes.cautionItems.length ? 'var(--dl-warn, var(--warning))' : 'var(--dl-ok, var(--success))', lineHeight:1.4 }}>{redRes.text}</div>
          <div style={{ fontSize:10, fontWeight:800, color:'var(--dl-accent, var(--accent))', marginTop:10 }}>🏁 Зачёт {LIFT_RU[lift]} (IPF/USAPL)</div>
          {ruleDefs.length === 0 && <div style={{ fontSize:10, color:DIM, marginTop:4 }}>Чек-листа для этого движения нет — только базовые лифты.</div>}
          {ruleDefs.map(d=>{
            const k = `${lift}|${d.id}`;
            const v = k in ruleChecks ? ruleChecks[k] : null;
            return (
              <div key={d.id} style={{ display:'flex', gap:6, alignItems:'center', marginTop:6, flexWrap:'wrap' }}>
                <span style={{ flex:1, minWidth:180, fontSize:10, color:'var(--dl-fg, var(--text))' }}>{d.label}{d.critical ? ' · крит.' : ''}</span>
                <button type="button" data-lift="rule-ok" aria-label={`Соблюдено: ${d.label}`} onClick={()=>setRule(d.id, v === true ? null : true)} style={{ minHeight:44, minWidth:52, borderRadius:8, cursor:'pointer', border: v === true ? '1px solid var(--dl-ok, var(--success))' : '1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', background: v === true ? 'var(--dl-ok-soft, var(--success-dim))' : 'transparent', color: v === true ? 'var(--dl-ok, var(--success))' : DIM, fontSize:12, fontWeight:700 }}>✓</button>
                <button type="button" data-lift="rule-fail" aria-label={`Нарушено: ${d.label}`} onClick={()=>setRule(d.id, v === false ? null : false)} style={{ minHeight:44, minWidth:52, borderRadius:8, cursor:'pointer', border: v === false ? '1px solid var(--dl-danger, var(--danger))' : '1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', background: v === false ? 'rgba(239,68,68,0.15)' : 'transparent', color: v === false ? 'var(--dl-danger, var(--danger))' : DIM, fontSize:12, fontWeight:700 }}>✕</button>
              </div>
            );
          })}
          <div role="status" style={{ marginTop:6, fontSize:10, color: ruleRes.verdict === 'clean' ? 'var(--dl-ok, var(--success))' : ruleRes.verdict === 'fail' ? 'var(--dl-danger, var(--danger))' : 'var(--dl-warn, var(--warning))', lineHeight:1.4 }}>{ruleRes.text}</div>
        </div>}</div>

      {/* ── 1. Слабые мышцы + BB-грануляр ── */}
      <div id="sec-2" style={collapsibleCard('var(--dl-ok, var(--success))')}>
        <button type="button" onClick={()=> toggleCollapsed('sec1')} aria-expanded={!collapsed['sec1']} style={headerBtnStyle('var(--dl-ok, var(--success))', !!collapsed['sec1'])}>
          <span style={{ display:'flex', alignItems:'center', gap:8, minWidth:0 }}>
            <span style={{ width:26, height:26, borderRadius:7, display:'flex', alignItems:'center', justifyContent:'center', background:'linear-gradient(135deg,var(--dl-ok, var(--success)),var(--dl-ok, var(--success)))', boxShadow:'0 2px 8px var(--dl-accent-line, var(--accent-line))', fontSize:13, flexShrink:0 }}>💪</span>
            <span style={{ minWidth:0 }}>
              <span style={{ fontSize:11, fontWeight:800, color:'var(--dl-ok, var(--success))', display:'flex', alignItems:'center', gap:6, flexWrap:'wrap' }}>2 · Слабые мышцы · BB-грануляр {weakMuscleSubs.length>0 && <span style={{ fontSize: 10, padding:'1px 6px', borderRadius:20, background:'var(--dl-ok-soft, var(--success-dim))', border:'1px solid var(--dl-accent-line, var(--accent-line))', color:'var(--dl-ok, var(--success))' }}>{weakMuscleSubs.length} выбр.</span>}</span>
              <span style={{ fontSize: 10, color:'var(--dl-fg, var(--text))', opacity:0.72, display:'block', marginTop:1, lineHeight:1.2 }}>5 ассистентов из цикла + 20 точечных BB-упражнений</span>
            </span>
          </span>
          <span style={{ display:'flex', alignItems:'center', gap:6, flexShrink:0 }}>
            <span style={{ width:22, height:22, borderRadius:6, display:'flex', alignItems:'center', justifyContent:'center', background: collapsed['sec1'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'var(--dl-ok-soft, var(--success-dim))', border:`1px solid ${collapsed['sec1'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'var(--dl-ok, var(--success))'}`, color: collapsed['sec1'] ? 'rgba(255,255,255,0.5)' : 'var(--dl-ok, var(--success))', fontSize:10, transition:'transform 0.2s', transform: collapsed['sec1'] ? 'rotate(-90deg)' : 'rotate(0deg)' }}>{collapsed['sec1'] ? '▶' : '▼'}</span>
          </span>
        </button>
        {!collapsed['sec1'] && <div style={{ padding:12 }}>
        <div style={{ fontSize:10, color:DIM, lineHeight:1.4 }}>Выберите слабую мышцу — 5 ассистентов из раскладки цикла. Ниже — 20 точечных BB-упражнений: 12 изолятов по головкам (верх/середина/низ груди, 3 головки дельт, 3 трицепса, 3 бицепса) + 8 ПЛ-спецдвижений (жим с пола/досок, тяга с дефицитом/плинтов, темповой/фронтальный присед, гудморнинг, паузный жим).</div>
        <div style={{ marginTop:8, padding:8, borderRadius:8, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-accent-soft, var(--accent-dim))' }}>
          <div style={{ fontSize:10, fontWeight:700, color:'var(--dl-accent, var(--accent))', marginBottom:6 }}>💎 BB-грануляр — 20 точечных упражнений</div>
          <div className="lm-opt-grid">
            {BB_GRANULAR_GROUPS.map(g=>{
              const k = `bb|${g.id}`; const on = selectedDiag[k]?.length>0;
              return <button type="button" key={g.id} className="lm-opt-chip" onClick={()=>{
                // Название — из EXERCISE_CATALOG по реальному id (головки bb_* + ПЛ-спецдвижения).
                const name = getExerciseById(g.id)?.name ?? g.label;
                if (on) setSelectedDiag(cur=>{ const n={...cur}; delete n[k]; return n; });
                else addDiag(k, [name]);
              }} style={{ minHeight: 44, padding:'8px 10px', borderRadius: 999, cursor:'pointer', fontSize: 11, fontWeight: 800, lineHeight: 1.2, textAlign:'center', border: on ? `1px solid ${ACCENT}` : `1px solid ${LINE}`, background: on ? ACCENT_SOFT : PANEL2, color: on ? ACCENT : DIM }}>{g.label}{on?' ✓':''}</button>;
            })}
          </div>
          <div style={{ fontSize: 10, color:DIM, marginTop:6, lineHeight:1.3 }}>Клик — добавить/убрать (протокол гипертрофии блока 8: 3×10 @65% RIR2, дни Авто). Название берётся из EXERCISE_CATALOG по реальному id.</div>
        </div>
        <div style={{ display:'flex', gap:5, flexWrap:'wrap', marginTop:6 }}>
          {WEAK_MUSCLE_DETAIL.map(d=>{ const on=weakMuscleGroups.includes(d.id); return <button type="button" key={d.id} onClick={()=>toggleWeakGroup(d.id)} aria-pressed={on} style={{ minHeight:44, padding:'10px 12px', borderRadius:14, cursor:'pointer', border: on?'1px solid var(--dl-ok, var(--success))':'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', background: on?'var(--dl-ok-soft, var(--success-dim))':'transparent', color: on?'var(--dl-ok, var(--success))':DIM, fontWeight:700, fontSize:10 }}>{d.label}{on?' ✓':''}</button>; })}
        </div>
        {weakHints.length>0 && (
          <div style={{ marginTop:8, padding:8, borderRadius:8, background:'rgba(245,158,11,0.06)', border:'1px solid rgba(245,158,11,0.2)' }}>
            <div style={{ fontSize:10, fontWeight:700, color:'var(--dl-warn, var(--warning))', marginBottom:4 }}>📊 Дневник: e1RM-тренд (28д) — подсказка</div>
            {weakHints.map(s=> (
              <div key={s.group} style={{ display:'flex', gap:6, alignItems:'center', marginTop:3, flexWrap:'wrap' }}>
                <span style={{ fontSize:10, color:DIM }}>{s.status==='weak'?'📉':'🟡'} {s.label}: {s.currentE1rm}{s.priorE1rm>0?` кг (было ${s.priorE1rm}, ${s.deltaPct>0?'+':''}${s.deltaPct}%)`:' кг'} · {s.sessions} сесс.</span>
                <button type="button" onClick={()=>{ if(!weakMuscleGroups.includes(s.group)) toggleWeakGroup(s.group); }} style={{ padding:'10px 10px', borderRadius:6, cursor:'pointer', fontSize:10, border:'1px solid rgba(245,158,11,0.3)', background:'rgba(245,158,11,0.1)', color:'var(--dl-warn, var(--warning))', fontWeight:700, minHeight:44 }}>➕ в слабые</button>
              </div>
            ))}
          </div>
        )}
        {!template && <div style={{ marginTop:6, fontSize:10, color:'var(--dl-fg, var(--text))' }}>Выберите цикл в ПЛ-авто — ассистенты подбираются по его раскладке.</div>}
        {trendDelta.length>0 && (
          <div style={{ marginTop:8, padding:8, borderRadius:8, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-accent-soft, var(--accent-dim))' }}>
            <div style={{ fontSize:10, fontWeight:700, color:'var(--dl-accent, var(--accent))', marginBottom:4 }}>📈 Было → стало (с применения {trendBase ? new Date(trendBase.ts).toLocaleDateString('ru-RU') : '—'})</div>
            {trendDelta.map(d=> (
              <div key={d.group} style={{ fontSize:10, color:DIM, marginTop:2 }}>
                {d.label}: {d.before} → {d.after ?? '—'} кг{d.deltaPct != null ? ` (${d.deltaPct > 0 ? '+' : ''}${d.deltaPct}%)` : ''}{d.recovered ? ' · вне слабых (восстановилась или мало данных)' : ''}
              </div>
            ))}
          </div>
        )}
        {weakMuscleGroups.map(group=>{
          const detail=WEAK_MUSCLE_DETAIL.find(d=>d.id===group); if(!detail) return null;
          return (
            <div key={group} style={{ marginTop:8, padding:8, borderRadius:8, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' }}>
              <div style={{ fontSize:10, fontWeight:700, color:'var(--dl-ok, var(--success))', marginBottom:4 }}>{detail.label} — выберите мышцу:</div>
              <div style={{ display:'flex', gap:4, flexWrap:'wrap' }}>
                {detail.subs.map(s=>{ const k=`${group}|${s.sub}`; const on=weakMuscleSubs.includes(k); return <button type="button" key={s.sub} onClick={()=>toggleWeakSub(k)} aria-pressed={on} style={{ minHeight:44, padding:'10px 10px', borderRadius:10, cursor:'pointer', fontSize:10, border: on?'1px solid var(--dl-ok, var(--success))':'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', background: on?'var(--dl-ok-soft, var(--success-dim))':'transparent', color: on?'var(--dl-ok, var(--success))':DIM, fontWeight:700 }}>{s.label}{on?' ✓':''}</button>; })}
              </div>
              {detail.subs.filter(s=>weakMuscleSubs.includes(`${group}|${s.sub}`)).map(s=>{
                const k=`${group}|${s.sub}`; const an=muscleAnalyses[k]; if(!an||!an.items.length) return null;
                return (
                  <div key={k} style={{ marginTop:8, padding:8, borderRadius:8, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-accent-soft, var(--accent-dim))' }}>
                    <div style={{ fontSize:10, fontWeight:700, color:'var(--dl-ok, var(--success))', marginBottom:4 }}>🏋️ {s.label} — ассистенты (выберите):</div>
                    {an.items.map((it:any,idx:number)=> <ExerciseRow key={idx} item={it} selected={!!selectedDiag[k]?.includes(it.exercise.name)} onToggle={()=>toggleDiag(k,it.exercise.name)} onAdd={()=>addDiag(k,[it.exercise.name])} />)}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>}</div>

      {/* ── 2. Слабые точки ── */}
      <div id="sec-3" style={collapsibleCard('var(--dl-accent, var(--accent))')}>
        <button type="button" onClick={()=> toggleCollapsed('sec2')} aria-expanded={!collapsed['sec2']} style={headerBtnStyle('var(--dl-accent, var(--accent))', !!collapsed['sec2'])}>
          <span style={{ display:'flex', alignItems:'center', gap:8, minWidth:0 }}>
            <span style={{ width:26, height:26, borderRadius:7, display:'flex', alignItems:'center', justifyContent:'center', background:'linear-gradient(135deg,var(--dl-accent, var(--accent)),var(--dl-accent, var(--accent)))', boxShadow:'0 2px 8px var(--dl-accent-line, var(--accent-line))', fontSize:13, flexShrink:0 }}>🎯</span>
            <span style={{ minWidth:0 }}>
              <span style={{ fontSize:11, fontWeight:800, color:'var(--dl-accent, var(--accent))', display:'flex', alignItems:'center', gap:6 }}>3 · Слабые точки {effectivePhase ? <span style={{ fontSize: 10, padding:'1px 6px', borderRadius:20, background:'var(--dl-accent-soft, var(--accent-dim))', border:'1px solid var(--dl-accent-line, var(--accent-line))', color:'var(--dl-accent, var(--accent))' }}>{PHASE_RU[effectivePhase]||effectivePhase}</span> : null}</span>
              <span style={{ fontSize: 10, color:'var(--dl-fg, var(--text))', opacity:0.72, display:'block', marginTop:1 }}>Фаза срыва · подсказка из дневника</span>
            </span>
          </span>
          <span style={{ width:22, height:22, borderRadius:6, display:'flex', alignItems:'center', justifyContent:'center', background: collapsed['sec2'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'var(--dl-accent-soft, var(--accent-dim))', border:`1px solid ${collapsed['sec2'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'var(--dl-accent-line, var(--accent-line))'}`, color: collapsed['sec2'] ? 'rgba(255,255,255,0.5)' : 'var(--dl-accent, var(--accent))', fontSize:10, transform: collapsed['sec2'] ? 'rotate(-90deg)' : 'rotate(0deg)', transition:'transform 0.2s' }}>{collapsed['sec2'] ? '▶' : '▼'}</span>
        </button>
        {!collapsed['sec2'] && <div style={{ padding:12 }}>
        <div style={{ fontSize:11, fontWeight:800, color:ACCENT, display:'none' }}>3 · Слабые точки (фаза срыва)</div>
        <div style={{ display:'flex', gap:5, flexWrap:'wrap', marginTop:6 }}>
          {(WEAK_POINTS_BY_LIFT[lift]??[]).map(p=>{ const on=effectivePhase===p; return <button type="button" key={p} data-lift="phase-option" data-phase={p} onClick={()=>setPhase(p as WeakPoint)} aria-pressed={on} style={{ minHeight:44, padding:'10px 10px', borderRadius:8, cursor:'pointer', border: on?'1px solid var(--dl-accent, var(--accent))':'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', background: on?'var(--dl-accent-soft, var(--accent-dim))':'transparent', color: on?'var(--dl-accent, var(--accent))':DIM, fontWeight:700, fontSize:10 }}>{PHASE_RU[p]||p}</button>; })}
        </div>
        {effectivePhase && (
          <div style={{ display:'flex', gap:4, flexWrap:'wrap', alignItems:'center', marginTop:6 }}>
            <span style={{ fontSize: 10, color:DIM }}>Дни инъекции:</span>
            <button type="button" onClick={()=>{ const k=`${lift}|${effectivePhase}`; setDaysDiag(cur=>{ const n={...cur}; delete n[k]; return n; }); }} style={{ minHeight:44, minWidth:44, padding:'8px 10px', borderRadius:6, cursor:'pointer', fontSize: 10, border: !daysDiag[`${lift}|${effectivePhase}`]?.length?'1px solid var(--dl-accent, var(--accent))':'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', background: !daysDiag[`${lift}|${effectivePhase}`]?.length?'var(--dl-accent-soft, var(--accent-dim))':'transparent', color: !daysDiag[`${lift}|${effectivePhase}`]?.length?'var(--dl-accent, var(--accent))':DIM }}>Авто</button>
            {Array.from({length:Math.max(1,dayCount)},(_,i)=>i+1).map(d=> <button type="button" key={d} onClick={()=>toggleDiagDay(`${lift}|${effectivePhase}`, d)} style={{ minHeight:44, minWidth:44, padding:'8px 10px', borderRadius:6, cursor:'pointer', fontSize: 10, border: daysDiag[`${lift}|${effectivePhase}`]?.includes(d)?'1px solid var(--dl-accent, var(--accent))':'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', background: daysDiag[`${lift}|${effectivePhase}`]?.includes(d)?'var(--dl-accent-soft, var(--accent-dim))':'transparent', color: daysDiag[`${lift}|${effectivePhase}`]?.includes(d)?'var(--dl-accent, var(--accent))':DIM }}>Д{d}</button>)}
          </div>
        )}
        {diaryHint && (
          <div style={{ marginTop:6, padding:7, borderRadius:8, background:'rgba(251,191,36,0.07)', border:'1px solid rgba(251,191,36,0.25)', fontSize:10, color:'var(--dl-warn, var(--warning))', lineHeight:1.5 }}>
            📊 Дневник: {diaryHint.count} из {diaryHint.totalHard} тяжёлых подходов срываются в «{PHASE_RU[diaryHint.phase]||diaryHint.phase}» (эвристика phaseForReps).
            {diaryHint.top3 && diaryHint.top3.length>1 && (
              <div style={{ marginTop:2, fontSize: 10, color:DIM }}>Тренд срывов (28д): {diaryHint.top3.map(([p,c])=>`${PHASE_RU[p]||p} ${c}`).join(' · ')}</div>
            )}
          </div>
        )}
        {(lift==='bench'||lift==='squat'||lift==='deadlift'||lift==='sumo') && (
          <div style={{ marginTop:6, padding:7, borderRadius:8, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-accent-soft, var(--accent-dim))', fontSize:10, lineHeight:1.5, color: pauseSets>0?'var(--dl-accent, var(--accent))':'var(--dl-warn, var(--warning))' }}>
            {pauseSets>0
              ? `⏸ Паузная работа: ${ruAdjCount(pauseSets, RU_ADJ_PAUSED, RU_SETS)} за 28 дней${lift==='bench'?' — старт «на паузе» без отбива отрабатывается.':' — пауза в слабой фазе отрабатывается.'}`
              : lift==='bench'
                ? '⏸ Паузных сетов нет за 28 дней — IPF-отбив под запретом: добавьте 1-2 жима с паузой в неделю (⏸ в дневнике или «Жим с паузой»).'
                : '⏸ Паузных сетов нет за 28 дней — паузные варианты (⏸ в дневнике) точечно грузят слабую фазу.'}
          </div>
        )}
        {masterHistory.filter(h=>h.lift===lift).length>0 && (()=>{
          const mine = masterHistory.filter(h=>h.lift===lift).slice(-4).reverse();
          const prev = mine[1];
          return (
            <div style={{ marginTop:6, padding:7, borderRadius:8, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-accent-soft, var(--accent-dim))', fontSize: 10, lineHeight:1.5 }}>
              <span style={{ color:'var(--dl-accent, var(--accent))', fontWeight:700 }}>📜 История ({masterHistory.filter(h=>h.lift===lift).length} срезов):</span>
              {mine.map((h,i)=> (
                <div key={h.ts} style={{ color:DIM, marginTop:1 }}>
                  {new Date(h.ts).toLocaleDateString('ru-RU')} — фаза {h.phase?(PHASE_RU[h.phase]||h.phase):'—'} · bar-path {h.issues.length} · слабых {h.weakCount}{h.e1rmBest!=null?` · e1RM ${h.e1rmBest} кг`:''}{i===0&&prev?` (было: фаза ${prev.phase?(PHASE_RU[prev.phase]||prev.phase):'—'}, bar-path ${prev.issues.length}${prev.e1rmBest!=null?`, e1RM ${prev.e1rmBest}`:''})`:''}
                </div>
              ))}
            </div>
          );
        })()}
        {movement && (
          <div style={{ marginTop:8 }}>
            <div style={{ fontWeight:800, color:'var(--dl-danger, var(--danger))', fontSize:12 }}>⚠ {movement.weakPoint.label}</div>
            <div style={{ fontSize:10, color:DIM, marginTop:2 }}>{movement.weakPoint.description}</div>
            {phaseAnalysis && phaseAnalysis.items.length>0 && (
              <div style={{ marginTop:8, padding:8, borderRadius:8, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' }}>
                <div style={{ fontSize:10, fontWeight:700, color:ACCENT, marginBottom:4 }}>🏋️ Упражнения фазы (из раскладки цикла):</div>
                {phaseAnalysis.items.map((it:any,idx:number)=> <ExerciseRow key={idx} item={it} selected={!!selectedDiag[`${lift}|${effectivePhase}`]?.includes(it.exercise.name)} onToggle={()=>toggleDiag(`${lift}|${effectivePhase}`, it.exercise.name)} onAdd={()=>addDiag(`${lift}|${effectivePhase}`, [it.exercise.name])} />)}
                <div style={{ display:'flex', gap:6, marginTop:6 }}>
                  <button type="button" onClick={()=>addDiag(`${lift}|${effectivePhase}`, phaseAnalysis.items.filter((i:any)=>i.optimal).map((i:any)=>i.exercise.name))} style={{ ...btn, background:'var(--dl-accent-soft, var(--accent-dim))', color:ACCENT, border:'1px solid var(--dl-accent-line, var(--accent-line))' }}>➕ Рекомендуемые</button>
                  <button type="button" onClick={()=>addDiag(`${lift}|${effectivePhase}`, phaseAnalysis.items.map((i:any)=>i.exercise.name))} style={{ ...btn, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', color:'var(--dl-accent, var(--accent))', border:'1px solid var(--dl-accent-soft, var(--accent-dim))' }}>➕ Все</button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>}</div>

      {/* ── 3. Мёртвые точки ── */}
      <div id="sec-4" style={collapsibleCard('var(--dl-accent, var(--accent))')}>
        <button type="button" onClick={()=> toggleCollapsed('sec3')} aria-expanded={!collapsed['sec3']} style={headerBtnStyle('var(--dl-accent, var(--accent))', !!collapsed['sec3'])}>
          <span style={{ display:'flex', alignItems:'center', gap:8, minWidth:0 }}>
            <span style={{ width:26, height:26, borderRadius:7, display:'flex', alignItems:'center', justifyContent:'center', background:'linear-gradient(135deg,var(--dl-accent, var(--accent)),var(--dl-accent, var(--accent)))', boxShadow:'0 2px 8px var(--dl-accent-line, var(--accent-line))', fontSize:13, flexShrink:0 }}>🧱</span>
            <span style={{ minWidth:0 }}>
              <span style={{ fontSize:11, fontWeight:800, color:'var(--dl-accent, var(--accent))' }}>4 · Мёртвые точки {effectivePhase ? `· ${PHASE_RU[effectivePhase]||effectivePhase}` : ''}</span>
              <span style={{ fontSize: 10, color:'var(--dl-fg, var(--text))', opacity:0.72, display:'block', marginTop:1 }}>Углы суставов · биомеханика · коррекции</span>
            </span>
          </span>
          <span style={{ width:22, height:22, borderRadius:6, display:'flex', alignItems:'center', justifyContent:'center', background: collapsed['sec3'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'var(--dl-accent-soft, var(--accent-dim))', border:`1px solid ${collapsed['sec3'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'var(--dl-accent-line, var(--accent-line))'}`, color: collapsed['sec3'] ? 'rgba(255,255,255,0.5)' : 'var(--dl-accent, var(--accent))', fontSize:10, transform: collapsed['sec3'] ? 'rotate(-90deg)' : 'rotate(0deg)', transition:'transform 0.2s' }}>{collapsed['sec3'] ? '▶' : '▼'}</span>
        </button>
        {!collapsed['sec3'] && <div style={{ padding:12 }}>
        <div style={{ fontSize:11, fontWeight:800, color:'var(--dl-accent, var(--accent))', display:'none' }}>3 · Мёртвые точки (углы) · {effectivePhase ? (PHASE_RU[effectivePhase]||effectivePhase) : ''}</div>
        {movement?.sticking ? (
          <div style={{ marginTop:6, padding:8, borderRadius:8, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-accent-soft, var(--accent-dim))', fontSize:10, color:DIM, lineHeight:1.5 }}>
            <div>📐 Угол: {movement.sticking.angleRangeDeg[0]}°–{movement.sticking.angleRangeDeg[1]}° · сустав: {movement.sticking.keyJoint}</div>
            <div style={{ marginTop:2 }}>🧠 {movement.sticking.biomechanicalReason}</div>
            <div style={{ marginTop:2 }}>💪 Слабые мышцы: {movement.sticking.weakMuscles.join(', ')}</div>
            <div style={{ color:'var(--dl-warn, var(--warning))', marginTop:3 }}>Коррекции: {movement.sticking.corrections.join(' · ')}</div>
            <div style={{ color:'var(--dl-accent, var(--accent))', marginTop:3 }}>💡 Cue: {movement.sticking.loadCues}</div>
          </div>
        ) : <div style={{ marginTop:6, fontSize:10, color:DIM }}>Угловая диагностика недоступна для этой фазы — используйте блок 2.</div>}
        {stickingAnalysis && stickingAnalysis.items.length>0 && (
          <div style={{ marginTop:8, padding:8, borderRadius:8, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-accent-soft, var(--accent-dim))' }}>
            <div style={{ fontSize:10, fontWeight:700, color:'var(--dl-accent, var(--accent))', marginBottom:4 }}>🏋️ Коррекции мёртвой точки:</div>
            {stickingAnalysis.items.map((it:any,idx:number)=> <ExerciseRow key={idx} item={it} selected={!!selectedDiag[`${lift}|sticking|${effectivePhase}`]?.includes(it.exercise.name)} onToggle={()=>toggleDiag(`${lift}|sticking|${effectivePhase}`, it.exercise.name)} onAdd={()=>addDiag(`${lift}|sticking|${effectivePhase}`, [it.exercise.name])} />)}
          </div>
        )}
      </div>}</div>

      {/* ── 4. Движение штанги ── */}
      <div id="sec-5" style={collapsibleCard('var(--dl-warn, var(--warning))')}>
        <button type="button" onClick={()=> toggleCollapsed('sec4')} aria-expanded={!collapsed['sec4']} style={headerBtnStyle('var(--dl-warn, var(--warning))', !!collapsed['sec4'])}>
          <span style={{ display:'flex', alignItems:'center', gap:8, minWidth:0 }}>
            <span style={{ width:26, height:26, borderRadius:7, display:'flex', alignItems:'center', justifyContent:'center', background:'linear-gradient(135deg,var(--dl-warn, var(--warning)),var(--dl-warn, var(--warning)))', boxShadow:'0 2px 8px rgba(245,158,11,0.35)', fontSize:13, flexShrink:0 }}>📈</span>
            <span style={{ minWidth:0 }}>
              <span style={{ fontSize:11, fontWeight:800, color:'var(--dl-warn, var(--warning))' }}>5 · Движение штанги {issues.length>0 && <span style={{ fontSize: 10, padding:'1px 6px', borderRadius:20, background:'rgba(245,158,11,0.18)', border:'1px solid rgba(245,158,11,0.28)', color:'var(--dl-warn, var(--warning))' }}>{issues.length} откл.</span>}</span>
              <span style={{ fontSize: 10, color:'var(--dl-fg, var(--text))', opacity:0.72, display:'block', marginTop:1 }}>Bar-path · отклонения траектории</span>
            </span>
          </span>
          <span style={{ width:22, height:22, borderRadius:6, display:'flex', alignItems:'center', justifyContent:'center', background: collapsed['sec4'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'rgba(245,158,11,0.18)', border:`1px solid ${collapsed['sec4'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'rgba(245,158,11,0.28)'}`, color: collapsed['sec4'] ? 'rgba(255,255,255,0.5)' : 'var(--dl-warn, var(--warning))', fontSize:10, transform: collapsed['sec4'] ? 'rotate(-90deg)' : 'rotate(0deg)', transition:'transform 0.2s' }}>{collapsed['sec4'] ? '▶' : '▼'}</span>
        </button>
        {!collapsed['sec4'] && <div style={{ padding:12 }}>
        <div style={{ fontSize:11, fontWeight:800, color:'var(--dl-accent, var(--accent))', display:'none' }}>4 · Движение штанги (bar-path)</div>
        <div style={{ display:'flex', gap:5, flexWrap:'wrap', marginTop:8 }}>
          {barPathIssuesForLift(lift).map(iss=>{ const on=issues.includes(iss); return <button type="button" key={iss} onClick={()=>toggleIssue(iss)} aria-pressed={on} style={{ minHeight:44, padding:'10px 10px', borderRadius:7, cursor:'pointer', border: on?'1px solid var(--dl-accent, var(--accent))':'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', background: on?'var(--dl-accent-soft, var(--accent-dim))':'transparent', color: on?'var(--dl-accent, var(--accent))':DIM, fontSize:10 }}>{ISSUE_RU[iss]}</button>; })}
        </div>
        <div style={{ marginTop: 6 }}>
          <svg width="100%" height="90" viewBox="0 0 220 90" style={{ background: 'rgba(0,0,0,0.25)', borderRadius: 8 }}>
            <rect x="90" y="10" width="40" height="70" fill="rgba(0,230,138,0.08)" stroke="#00e68a" strokeDasharray="4 3" />
            <text x="110" y="8" fontSize="8" fill="#00e68a" textAnchor="middle">target-zone</text>
            {kinoveaResult && kinoveaResult.points && kinoveaResult.points.length > 2 ? (
              kinoveaHeat.length ? (
                /* Heatmapping: цвет отрезка = скорость (медленно = срыв). */
                <g data-lift="bar-heat">
                  {(() => {
                    const xs = kinoveaResult.points.map(q=>q.x); const ys = kinoveaResult.points.map(q=>q.y);
                    const minX = Math.min(...xs), maxX = Math.max(...xs); const minY = Math.min(...ys), maxY = Math.max(...ys);
                    const mx = (v: number) => 30 + ((v - minX) / Math.max(0.001, maxX - minX)) * 160;
                    const my = (v: number) => 80 - ((v - minY) / Math.max(0.001, maxY - minY)) * 60;
                    return kinoveaHeat.map((s, i) => (
                      <line key={i} x1={mx(s.x1)} y1={my(s.y1)} x2={mx(s.x2)} y2={my(s.y2)} stroke={BAR_HEAT_COLORS[s.level]} strokeWidth="1.8" strokeLinecap="round" />
                    ));
                  })()}
                </g>
              ) : (
                <polyline points={(() => {
                  // Было O(n²): границы min/max пересчитывались заново внутри
                  // .map для КАЖДОЙ точки (n массивов + spread). Считаем один раз.
                  const pts = kinoveaResult.points;
                  const xs = pts.map(q => q.x);
                  const ys = pts.map(q => q.y);
                  const minX = Math.min(...xs), maxX = Math.max(...xs);
                  const minY = Math.min(...ys), maxY = Math.max(...ys);
                  const dx = Math.max(0.001, maxX - minX);
                  const dy = Math.max(0.001, maxY - minY);
                  return pts.map(p => {
                    const x = 30 + ((p.x - minX) / dx) * 160;
                    const y = 80 - ((p.y - minY) / dy) * 60;
                    return x + ',' + y;
                  }).join(' ');
                })()} fill="none" stroke="#38bdf8" strokeWidth="1.5" />
              )
            ) : null}
            {kinoveaResult ? (
              <ellipse cx="110" cy="45" rx={Math.max(4, kinoveaResult.xLoop * 4)} ry="22" fill="none" stroke="#f59e0b" strokeWidth="2" />
            ) : (
              <text x="110" y="48" fontSize="9" fill="#ffffff" textAnchor="middle">нет данных Kinovea</text>
            )}
            <line x1="20" y1="45" x2="200" y2="45" stroke="rgba(255,255,255,0.15)" />
          </svg>
        </div>
        {/* Overlay повторов: первый vs последний (P1 #11). Без ≥2 повторов — честно не рисуем. */}
        {kinoveaOverlay && (
          <div data-lift="rep-overlay" style={{ marginTop:6, padding:8, borderRadius:8, background:'rgba(245,158,11,0.05)', border:'1px solid rgba(245,158,11,0.2)' }}>
            <div style={{ fontSize:10, fontWeight:800, color:'var(--dl-warn, var(--warning))', marginBottom:4 }}>🔁 Overlay повторов: первый vs последний</div>
            <svg width="100%" height="80" viewBox="0 0 220 90" style={{ background:'rgba(0,0,0,0.25)', borderRadius:8 }}>
              {(() => {
                const a = kinoveaOverlay.first.points;
                const b = kinoveaOverlay.last.points;
                const all = [...a, ...b];
                const minX = Math.min(...all.map(p=>p.x)), maxX = Math.max(...all.map(p=>p.x));
                const minY = Math.min(...all.map(p=>p.y)), maxY = Math.max(...all.map(p=>p.y));
                const toPts = (arr: typeof a) => arr.map(p =>
                  (30 + ((p.x - minX) / Math.max(0.001, maxX - minX)) * 160).toFixed(1) + ',' +
                  (80 - ((p.y - minY) / Math.max(0.001, maxY - minY)) * 60).toFixed(1)
                ).join(' ');
                return (
                  <>
                    <polyline points={toPts(a)} fill="none" stroke="#38bdf8" strokeWidth="1.6" />
                    <polyline points={toPts(b)} fill="none" stroke="#f59e0b" strokeWidth="1.6" strokeDasharray="4 3" />
                  </>
                );
              })()}
            </svg>
            <div style={{ marginTop:4, fontSize: 10, color:'var(--dl-fg, var(--text))', opacity:0.72 }}>— первый повтор (сплошная) · последний повтор (пунктир)</div>
            <div role="status" style={{ marginTop:4, fontSize:10, lineHeight:1.45, color: kinoveaOverlay.verdict === 'crit' ? 'var(--dl-danger, var(--danger))' : kinoveaOverlay.verdict === 'warn' ? 'var(--dl-warn, var(--warning))' : 'var(--dl-ok, var(--success))' }}>
              {kinoveaOverlay.text}
            </div>
          </div>
        )}
        {!kinoveaOverlay && kinoveaResult && (
          <div data-lift="rep-overlay-none" style={{ marginTop:6, fontSize:10, color:'var(--dl-fg, var(--text))', opacity:0.75 }}>
            {kinoveaReps.length === 1
              ? 'ℹ В CSV один повтор — overlay «первый vs последний» появится, когда в файле ≥2 повтора.'
              : 'ℹ В файле не найдено ≥2 полных повторов (низ→верх) — overlay недоступен, траектория показана как есть.'}
          </div>
        )}
        {/* Числовая heat-сводка: цвет без цифр не проверяем, а в CSV эти значения уходят. */}
        {kinoveaHeatSummary && (
          <div data-lift="heat-summary" role="status" style={{ marginTop:6, display:'flex', gap:10, flexWrap:'wrap', alignItems:'center', fontSize:10, color:'var(--dl-muted, var(--text-muted))' }}>
            <span style={{ display:'inline-flex', alignItems:'center', gap:4 }}><span style={{ width:14, height:6, borderRadius:3, background:BAR_HEAT_COLORS.fast }} />быстро</span>
            <span style={{ display:'inline-flex', alignItems:'center', gap:4 }}><span style={{ width:14, height:6, borderRadius:3, background:BAR_HEAT_COLORS.mid }} />средне</span>
            <span style={{ display:'inline-flex', alignItems:'center', gap:4 }}><span style={{ width:14, height:6, borderRadius:3, background:BAR_HEAT_COLORS.slow }} />медленно</span>
            <span style={{ color:'var(--dl-warn, var(--warning))' }}>
              медленных отрезков {kinoveaHeatSummary.slowPct}%
              {kinoveaHeatSummary.stickingHeightCm != null
                ? ` · минимум скорости на ${kinoveaHeatSummary.stickingHeightCm} см`
                  + (kinoveaHeatSummary.stickingSpeedCmS != null ? ` (${kinoveaHeatSummary.stickingSpeedCmS} см/с)` : '')
                : ''}
            </span>
          </div>
        )}
        {/* Динамика heat по неделям: только недели, где реально разбирали CSV. */}
        {(() => {
          const rows = weeklyHeatTrend(masterHistory, lift);
          if (!rows.length) return null;
          const verdict = heatTrendVerdict(rows);
          const W = 240, H = 34, pad = 4;
          const values = rows.map(r => r.slowPct);
          const minV = Math.min(...values), maxV = Math.max(...values);
          const span = Math.max(1, maxV - minV);
          const pts = rows.map((r, i) => {
            const x = rows.length === 1 ? W / 2 : pad + (i * (W - pad * 2)) / (rows.length - 1);
            const y = H - pad - ((r.slowPct - minV) / span) * (H - pad * 2);
            return [x, y] as const;
          });
          const tone = verdict ? (verdict.deltaSlowPct <= -3 ? 'var(--dl-ok, var(--success))' : verdict.deltaSlowPct >= 3 ? 'var(--dl-danger, var(--danger))' : DIM) : DIM;
          return (
            <div data-lift="heat-trend" style={{ marginTop:6, padding:7, borderRadius:8, background:'rgba(251,191,36,0.05)', border:'1px solid rgba(251,191,36,0.2)' }}>
              <div style={{ fontSize:10, fontWeight:800, color:'var(--dl-warn, var(--warning))' }}>📈 Динамика heat по неделям · {ruCount(rows.length, RU_SLICES)}</div>
              <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={40} preserveAspectRatio="none" role="img" aria-label="Доля медленных отрезков траектории по неделям">
                <polyline points={pts.map(p => p.join(',')).join(' ')} fill="none" stroke="#fbbf24" strokeWidth={2} strokeLinejoin="round" />
                {pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={2.5} fill="#fbbf24" />)}
              </svg>
              {rows.slice().reverse().slice(0, 4).map(r => (
                <div key={r.ts} data-lift="heat-trend-row" style={{ fontSize: 10, color:'var(--dl-fg, var(--text))', opacity:0.85, marginTop:1 }}>
                  {new Date(r.ts).toLocaleDateString('ru-RU')} — медленных {r.slowPct}%
                  {r.xLoopCm != null ? ` · xLoop ${r.xLoopCm.toFixed(1)} см` : ''}
                  {r.vmaxMS != null ? ` · vmax ${r.vmaxMS.toFixed(2)} м/с` : ''}
                </div>
              ))}
              {verdict && (
                <div data-lift="heat-trend-verdict" role="status" style={{ marginTop:4, fontSize:10, color:tone, lineHeight:1.45 }}>
                  {verdict.text}
                </div>
              )}
              {!verdict && (
                <div style={{ marginTop:4, fontSize: 10, color:DIM }}>Одна неделя с разбором — динамика появится со вторым CSV.</div>
              )}
              <button type="button"
                data-lift="export-heat-trend"
                aria-label="Сохранить динамику heat по неделям в CSV"
                onClick={async()=>{
                  const csv = buildHeatTrendCsv(rows, LIFT_RU[lift]);
                  const o = await saveCsvApk(movementDiagnosticsFilename(lift, 'csv').replace(/\.csv$/, '-trend.csv'), csv);
                  setShareMsg(shareOutcomeLabel(o)); setTimeout(()=>setShareMsg(null), 2500);
                }}
                style={{ minHeight:44, marginTop:6, padding:'10px 12px', borderRadius:8, cursor:'pointer', background:'rgba(251,191,36,0.1)', color:'var(--dl-warn, var(--warning))', border:'1px solid rgba(251,191,36,0.28)', fontWeight:700, fontSize:11 }}
              >📈 Динамика в CSV</button>
            </div>
          );
        })()}
        <div style={{ marginTop: 6, padding: 6, borderRadius: 8, background: 'rgba(245,158,11,0.05)', border: '1px solid rgba(245,158,11,0.15)', fontSize: 10, color: 'var(--dl-fg, var(--text))', lineHeight: 1.4 }}>
          <b>Легенда heatmapping:</b> xLoop &lt;4 см — норма (зелёный), 4–6 — внимание (жёлтый), &gt;6 — критично (красный). Target-zone: жим лёжа — J-образная кривая к лицу; присед — вертикаль над серединой стопы; тяга — вертикаль над серединой стопы.
        </div>
        {issues.includes('asymmetric' as BarPathIssue) && (
          <div style={{ marginTop:6, padding:6, borderRadius:8, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-accent-soft, var(--accent-dim))' }}>
            <div style={{ fontSize:10, color:DIM, marginBottom:4 }}>⚖️ Замер сторон (e1RM или вес×повторы одной схемы):</div>
            <div style={{ display:'flex', gap:6, flexWrap:'wrap', alignItems:'center' }}>
              <label style={{ fontSize:10, color:DIM }}>Левая: <input data-lift="asym-l" aria-label="Левая сторона, кг" type="number" step="0.5" min="0" value={asymL} onChange={e=>setAsymL(e.target.value)} placeholder="100" style={{ width:70, marginLeft:4, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', color:'var(--dl-fg, var(--text))', borderRadius:6, padding:'4px 6px', fontSize:12 }} /></label>
              <label style={{ fontSize:10, color:DIM }}>Правая: <input data-lift="asym-r" aria-label="Правая сторона, кг" type="number" step="0.5" min="0" value={asymR} onChange={e=>setAsymR(e.target.value)} placeholder="100" style={{ width:70, marginLeft:4, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', color:'var(--dl-fg, var(--text))', borderRadius:6, padding:'4px 6px', fontSize:12 }} /></label>
            </div>
            {asymDiag && <div role="status" style={{ marginTop:4, fontSize:10, color: asymDiag.verdict==='ok' ? 'var(--dl-ok, var(--success))' : asymDiag.verdict==='watch' ? 'var(--dl-warn, var(--warning))' : 'var(--dl-danger, var(--danger))', lineHeight:1.4 }}>{asymDiag.text}</div>}
            <div style={{ marginTop:6, padding:6, borderRadius:8, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-accent-soft, var(--accent-dim))' }}>
              <div style={{ fontSize:10, fontWeight:800, color:'var(--dl-accent, var(--accent))', marginBottom:4 }}>Двойной сенсор L/R (скорости втулок)</div>
              <div style={{ display:'flex', gap:6, flexWrap:'wrap', alignItems:'center' }}>
                <input placeholder="Левая м/с" value={dualLeft} onChange={e=>setDualLeft(e.target.value)} style={{ width:80, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', color:'var(--dl-fg, var(--text))', borderRadius:6, padding:'4px 6px', fontSize:11 }} />
                <input placeholder="Правая м/с" value={dualRight} onChange={e=>setDualRight(e.target.value)} style={{ width:80, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', color:'var(--dl-fg, var(--text))', borderRadius:6, padding:'4px 6px', fontSize:11 }} />
                {(() => {
                  const l = parseFloat(dualLeft), r = parseFloat(dualRight);
                  if (!Number.isFinite(l) || !Number.isFinite(r) || l <= 0 || r <= 0) return null;
                  const pct = Math.round((Math.abs(l - r) / Math.max(l, r)) * 1000) / 10;
                  const weaker = l < r ? 'левая' : 'правая';
                  const verdict = pct >= 15 ? 'выраженная' : pct >= 10 ? 'наблюдение' : 'норма';
                  return <span style={{ fontSize:10, color: pct >= 15 ? 'var(--dl-danger, var(--danger))' : pct >= 10 ? 'var(--dl-warn, var(--warning))' : 'var(--dl-ok, var(--success))' }}>Δ {pct}% · слабее {weaker} · {verdict}</span>;
                })()}
              </div>
            </div>
            <div style={{ marginTop:6, padding:6, borderRadius:8, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-accent-soft, var(--accent-dim))' }}>
              <div style={{ fontSize:10, fontWeight:800, color:'var(--dl-accent, var(--accent))', marginBottom:4 }}>Фазовая асимметрия L/R (по фазам)</div>
              {[
                { label: 'Старт', l: asymStartL, r: asymStartR, setL: setAsymStartL, setR: setAsymStartR },
                { label: 'Середина', l: asymMidL, r: asymMidR, setL: setAsymMidL, setR: setAsymMidR },
                { label: 'Дожим', l: asymLockL, r: asymLockR, setL: setAsymLockL, setR: setAsymLockR },
              ].map(ph => {
                const lp = parseFloat(ph.l), rp = parseFloat(ph.r);
                const pct = (Number.isFinite(lp) && Number.isFinite(rp) && lp > 0 && rp > 0) ? Math.round((Math.abs(lp - rp) / Math.max(lp, rp)) * 1000) / 10 : null;
                const verdict = pct == null ? '' : pct >= 15 ? 'выраженная' : pct >= 10 ? 'наблюдение' : 'норма';
                return (
                  <div key={ph.label} style={{ display:'flex', gap:6, flexWrap:'wrap', alignItems:'center', marginTop:4 }}>
                    <span style={{ fontSize:10, color:'var(--dl-fg, var(--text))', minWidth:70 }}>{ph.label}</span>
                    <input placeholder="L" value={ph.l} onChange={e=>ph.setL(e.target.value)} style={{ width:60, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', color:'var(--dl-fg, var(--text))', borderRadius:6, padding:'4px 6px', fontSize:11 }} />
                    <input placeholder="R" value={ph.r} onChange={e=>ph.setR(e.target.value)} style={{ width:60, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', color:'var(--dl-fg, var(--text))', borderRadius:6, padding:'4px 6px', fontSize:11 }} />
                    {pct != null && <span style={{ fontSize:10, color: pct >= 15 ? 'var(--dl-danger, var(--danger))' : pct >= 10 ? 'var(--dl-warn, var(--warning))' : 'var(--dl-ok, var(--success))' }}>{pct}% · {verdict}</span>}
                  </div>
                );
              })}
            </div>
            <div style={{ fontSize:10, color:DIM, marginTop:4, marginBottom:4 }}>Какая сторона слабее (если замера нет)?</div>
            <div style={{ display:'flex', gap:5 }}>
              {(['left','right'] as const).map(side=>{ const on=asymSide===side; return <button type="button" key={side} onClick={()=>setAsymSide(cur=> cur===side?null:side)} style={{ minHeight:44, padding:'10px 14px', borderRadius:7, cursor:'pointer', border: on?'1px solid var(--dl-accent, var(--accent))':'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', background: on?'var(--dl-accent-soft, var(--accent-dim))':'transparent', color: on?'var(--dl-accent, var(--accent))':DIM, fontSize:12, fontWeight:700 }}>{side==='left'?'Левая':'Правая'}{on?' ✓':''}</button>; })}
            </div>
          </div>
        )}
        {kinoveaResult && (
          <div role="status" data-lift="kinovea-tilt" style={{ marginTop:6, fontSize:10, color:'var(--dl-accent, var(--accent))', lineHeight:1.4 }}>
            Наклон штанги из Kinovea: {kinoveaResult.xBias > 0 ? '+' : ''}{kinoveaResult.xBias} см · xLoop {kinoveaResult.xLoop} см · разворот {kinoveaResult.turnoverMs != null ? `${kinoveaResult.turnoverMs} мс` : '—'}
          </div>
        )}
        {/*
          Знак смещения без слов бесполезен: «+0.5 см» — это «вправо в кадре», а куда
          это по телу, знает только сторона съёмки. Нет стороны — честно не называем.
        */}
        {kinoveaResult && (
          <div data-lift="drift-dir" role="status" style={{ marginTop:4, fontSize:10, lineHeight:1.4, color: driftDir.dir === 'unknown' ? DIM : 'var(--dl-accent, var(--accent))' }}>
            {driftDir.text}
          </div>
        )}
        {diag.barPath.analysis && diag.barPath.analysis.diagnoses.map((d:any)=>(
          <div key={d.issue} style={{ marginTop:6, padding:7, borderRadius:8, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-accent-soft, var(--accent-dim))', fontSize:10 }}>
            <div style={{ fontWeight:700, color:'var(--dl-accent, var(--accent))' }}>{(ISSUE_RU as Record<string,string>)[d.issue]}{d.relatedPhase?` · фаза ${String(d.relatedPhase)}`:''}</div>
            <div style={{ color:DIM, marginTop:2 }}>{d.cause} <span style={{ color:ACCENT }}>→ {d.correction}</span></div>
            <div style={{ marginTop:4 }}>
              {(barAnalyses[d.issue]?.items ?? []).map((it:any,idx:number)=> <ExerciseRow key={idx} item={it} selected={!!selectedDiag[`${lift}|barpath|${d.issue}`]?.includes(it.exercise.name)} onToggle={()=>toggleDiag(`${lift}|barpath|${d.issue}`, it.exercise.name)} onAdd={()=>addDiag(`${lift}|barpath|${d.issue}`, [it.exercise.name])} />)}
            </div>
          </div>
        ))}
      </div>}</div>

      {/* ── 5. Геометрия техники — для выбранного движения ── */}
      <div id="sec-6" style={collapsibleCard('var(--dl-accent, var(--accent))')}>
        <button type="button" onClick={()=> toggleCollapsed('sec5')} aria-expanded={!collapsed['sec5']} style={headerBtnStyle('var(--dl-accent, var(--accent))', !!collapsed['sec5'])}>
          <span style={{ display:'flex', alignItems:'center', gap:8, minWidth:0 }}>
            <span style={{ width:26, height:26, borderRadius:7, display:'flex', alignItems:'center', justifyContent:'center', background:'linear-gradient(135deg,var(--dl-accent, var(--accent)),var(--dl-accent, var(--accent)))', boxShadow:'0 2px 8px var(--dl-accent-line, var(--accent-line))', fontSize:13, flexShrink:0 }}>📐</span>
            <span style={{ minWidth:0 }}>
              <span style={{ fontSize:11, fontWeight:800, color:'var(--dl-accent, var(--accent))' }}>6 · Геометрия техники — {geomRawOptions.length} парам. {selectedGeomCount>0 && <span style={{ fontSize: 10, padding:'1px 6px', borderRadius:20, background:'var(--dl-accent-soft, var(--accent-dim))', border:'1px solid var(--dl-accent-line, var(--accent-line))', color:'var(--dl-accent, var(--accent))' }}>{selectedGeomCount} выбр.</span>}</span>
              <span style={{ fontSize: 10, color:'var(--dl-fg, var(--text))', opacity:0.72, display:'block', marginTop:1 }}>{LIFT_RU[lift]} · хват / локти / мост / ноги / кисть</span>
            </span>
          </span>
          <span style={{ width:22, height:22, borderRadius:6, display:'flex', alignItems:'center', justifyContent:'center', background: collapsed['sec5'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'var(--dl-accent-soft, var(--accent-dim))', border:`1px solid ${collapsed['sec5'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'var(--dl-accent-line, var(--accent-line))'}`, color: collapsed['sec5'] ? 'rgba(255,255,255,0.5)' : 'var(--dl-accent, var(--accent))', fontSize:10, transform: collapsed['sec5'] ? 'rotate(-90deg)' : 'rotate(0deg)', transition:'transform 0.2s' }}>{collapsed['sec5'] ? '▶' : '▼'}</span>
        </button>
        {!collapsed['sec5'] && <div style={{ padding:12 }}>
        <div style={{ fontSize:11, fontWeight:800, color:'var(--dl-accent, var(--accent))', display:'none' }}>6 · Геометрия техники — {geomRawOptions.length} парам. для {LIFT_RU[lift]}</div>
        <div style={{ fontSize:10, color:DIM, lineHeight:1.4 }}>{lift==='bench'?'Хват / локти / мост / ноги / кисть / траектория — частые лимитеры «на бумаге всё по плану, а жим не идёт»':'Геометрия постановки/хвата/трекинга/брейсинга для выбранного движения — то же, что для жима, но под его механику.'} Каждая — метод + протокол + упражнения.</div>
        {geomCatalog.map(({ option: opt, analysis: an })=>{
          const k=geomKey(opt); const col=CATEGORY_COLOR[opt.category];
          return (
            <div key={opt.id} style={{ marginTop:8, padding:9, borderRadius:8, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-accent-soft, var(--accent-dim))' }}>
              <div style={{ fontSize:10, fontWeight:800, color:col.color }}>{opt.label}</div>
              <div style={{ fontSize: 10, color:DIM, marginTop:2, lineHeight:1.4 }}>{opt.description}</div>
              <div style={{ fontSize: 10, color:'var(--dl-accent, var(--accent))', marginTop:4, lineHeight:1.4 }}>📋 {opt.method}</div>
              <div style={{ fontSize: 10, color:'var(--dl-fg, var(--text))', marginTop:3, lineHeight:1.4 }}>🧠 {opt.rationale}</div>
              {an.items.map((it,idx)=> <ExerciseRow key={idx} item={it} selected={!!selectedGeom[k]?.includes(it.exercise.name)} onToggle={()=>toggleGeom(opt,it.exercise.name)} onAdd={()=>addGeom(opt,[it.exercise.name])} tag={`📐 ${opt.label.split(' ')[0]}`} />)}
              <div style={{ display:'flex', gap:6, marginTop:6, flexWrap:'wrap', alignItems:'center' }}>
                <button type="button" onClick={()=>addGeom(opt, an.items.filter(i=>i.optimal).map(i=>i.exercise.name))} style={{ ...btn, background:'var(--dl-accent-soft, var(--accent-dim))', color:'var(--dl-accent, var(--accent))', border:'1px solid var(--dl-accent-line, var(--accent-line))' }}>➕ Рекомендуемое</button>
                <button type="button" onClick={()=>addGeom(opt, an.items.map(i=>i.exercise.name))} style={{ ...btn, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', color:'var(--dl-accent, var(--accent))', border:'1px solid var(--dl-accent-soft, var(--accent-dim))' }}>➕ Все</button>
                <span style={{ fontSize: 10, color:DIM }}>Дни:</span>
                <button type="button" onClick={()=>{ setDaysGeom(cur=>{ const n={...cur}; delete n[k]; return n; }); }} style={{ minHeight:44, minWidth:44, padding:'8px 10px', borderRadius:6, cursor:'pointer', fontSize: 10, border: !daysGeom[k]?.length?'1px solid var(--dl-accent, var(--accent))':'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', background: !daysGeom[k]?.length?'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))':'transparent', color: !daysGeom[k]?.length?'var(--dl-accent, var(--accent))':DIM }}>Авто</button>
                {Array.from({length:Math.max(1,dayCount)},(_,i)=>i+1).map(d=> <button type="button" key={d} onClick={()=>toggleGeomDay(opt,d)} style={{ minHeight:44, minWidth:44, padding:'8px 10px', borderRadius:6, cursor:'pointer', fontSize: 10, border: daysGeom[k]?.includes(d)?'1px solid var(--dl-accent, var(--accent))':'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', background: daysGeom[k]?.includes(d)?'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))':'transparent', color: daysGeom[k]?.includes(d)?'var(--dl-accent, var(--accent))':DIM }}>Д{d}</button>)}
              </div>
            </div>
          );
        })}
      </div>}</div>

      {/* ── 6. VBT ── */}
      <div id="sec-7" style={collapsibleCard('var(--dl-accent, var(--accent))')}>
        <button type="button" onClick={()=> toggleCollapsed('sec6')} aria-expanded={!collapsed['sec6']} style={headerBtnStyle('var(--dl-accent, var(--accent))', !!collapsed['sec6'])}>
          <span style={{ display:'flex', alignItems:'center', gap:8, minWidth:0 }}>
            <span style={{ width:26, height:26, borderRadius:7, display:'flex', alignItems:'center', justifyContent:'center', background:'linear-gradient(135deg,var(--dl-accent, var(--accent)),var(--dl-accent, var(--accent)))', boxShadow:'0 2px 8px var(--dl-accent-line, var(--accent-line))', fontSize:13, flexShrink:0 }}>⚡</span>
            <span style={{ minWidth:0 }}>
              <span style={{ fontSize:11, fontWeight:800, color:'var(--dl-accent, var(--accent))' }}>7 · VBT — скорость штанги</span>
              <span style={{ fontSize: 10, color:'var(--dl-fg, var(--text))', opacity:0.72, display:'block', marginTop:1 }}>Потеря скорости · зона · фаза срыва</span>
            </span>
          </span>
          <span style={{ width:22, height:22, borderRadius:6, display:'flex', alignItems:'center', justifyContent:'center', background: collapsed['sec6'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'var(--dl-accent-soft, var(--accent-dim))', border:`1px solid ${collapsed['sec6'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'var(--dl-accent-line, var(--accent-line))'}`, color: collapsed['sec6'] ? 'rgba(255,255,255,0.5)' : 'var(--dl-accent, var(--accent))', fontSize:10, transform: collapsed['sec6'] ? 'rotate(-90deg)' : 'rotate(0deg)', transition:'transform 0.2s' }}>{collapsed['sec6'] ? '▶' : '▼'}</span>
        </button>
        {!collapsed['sec6'] && <div style={{ padding:12 }}>
        <div style={{ fontSize:11, fontWeight:800, color:'var(--dl-accent, var(--accent))', display:'none' }}>7 · VBT: скорость штанги (м/с)</div>
        <div style={{ fontSize:10, color:DIM, lineHeight:1.4 }}>Лучший vs последний повтор → потеря скорости → зона → вероятная фаза срыва (максимальный момент). План не меняется — диагностика. MVT {LIFT_RU[lift]}: {vbtMvt.mvt.toFixed(2)} м/с{vbtMvt.isEstimate ? ' (ориентир, не замер)' : ''}.</div>
        <div style={{ display:'flex', gap:5, flexWrap:'wrap', marginTop:6, alignItems:'center' }}>
          <span style={{ fontSize:10, color:DIM }}>Цель:</span>
          {([['strength','Сила · 20%'],['speed','Скорость · 10%'],['mass','Масса · 25%']] as const).map(([g,label])=>{ const on=vbtGoal===g; return <button type="button" key={g} data-lift="vbt-goal" aria-label={`VBT цель ${label}`} onClick={()=>{ setVbtGoal(g); touchVbt(); }} style={{ minHeight:44, padding:'10px 12px', borderRadius:8, cursor:'pointer', border: on?'1px solid var(--dl-accent, var(--accent))':'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', background: on?'var(--dl-accent-soft, var(--accent-dim))':'transparent', color: on?'var(--dl-accent, var(--accent))':DIM, fontSize:12, fontWeight:700 }}>{label}{on?' ✓':''}</button>; })}
        </div>
        <div style={{ display:'flex', gap:5, flexWrap:'wrap', marginTop:6, alignItems:'center' }}>
          <span style={{ fontSize:10, color:'var(--dl-fg, var(--text))' }}>Метрика:</span>
          {(['mcv','mpv','peak'] as const).map(m=>{ const on=vbtMetric===m; const label = m==='mcv'?'Средняя':m==='mpv'?'MPV':'Пиковая'; return <button type="button" key={m} data-lift="vbt-metric" title={m==='mcv'?'Средняя скорость концентрической фазы':m==='mpv'?'Средняя скорость по всему подъёму':'Пиковая скорость'} onClick={()=>setVbtMetric(m)} aria-pressed={on} style={{ minHeight:44, padding:'10px 10px', borderRadius:8, cursor:'pointer', border: on?'1px solid var(--dl-accent, var(--accent))':'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', background: on?'var(--dl-accent-soft, var(--accent-dim))':'transparent', color: on?'var(--dl-accent, var(--accent))':'var(--dl-fg, var(--text))', fontSize:10, fontWeight:700 }}>{label}{on?' ✓':''}</button>; })}
          <label style={{ fontSize:10, color:'var(--dl-fg, var(--text))' }}>VL-порог %: <input data-lift="vbt-threshold" aria-label="Порог потери скорости, %" type="number" min="5" max="60" step="5" value={vbtThreshold} onChange={e=>{ const v=parseFloat(e.target.value); if(Number.isFinite(v)&&v>0) setVbtThreshold(v as VelocityLossThreshold); touchVbt(); }} style={{ width:60, marginLeft:4, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', color:'var(--dl-fg, var(--text))', borderRadius:6, padding:'4px 6px', fontSize:11 }} /></label>
          <label style={{ fontSize:10, color:'var(--dl-fg, var(--text))' }}>Пауза (мс): <input type="number" min="0" step="50" value={vbtPauseMs} onChange={e=>setVbtPauseMs(e.target.value)} placeholder="напр: 1000-2000" style={{ width:80, marginLeft:4, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', color:'var(--dl-fg, var(--text))', borderRadius:6, padding:'4px 6px', fontSize:11 }} /></label>
        </div>
        {/* Пиковая скорость не равна средней, а MVT/LVP считаются по средней. Если
            пересчёт есть, он назван: либо по своему замеру по видео, либо как оценка. */}
        {vbtConversion.text && (
          <div data-lift="vbt-metric-note" role="status" style={{ marginTop:5, fontSize:10, lineHeight:1.45, color: vbtConversion.basis === 'measured' ? 'var(--dl-ok, var(--success))' : 'var(--dl-warn, var(--warning))' }}>
            {vbtConversion.basis === 'measured' ? '✓ ' : 'ℹ '}{vbtConversion.text}
            {' '}На потерю скорости это не влияет (она считается как отношение), а на зону MVT и e1RM — влияет.
          </div>
        )}
        <div style={{ marginTop:8, padding:8, borderRadius:8, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-accent-soft, var(--accent-dim))' }}>
          <div style={{ fontSize:10, fontWeight:800, color:'var(--dl-accent, var(--accent))', marginBottom:4 }}>LVP-калибровка (3+ точки: %1RM / скорость)</div>
          <div style={{ display:'flex', gap:6, flexWrap:'wrap', alignItems:'center', marginBottom:6 }}>
            <label style={{ fontSize:10, color:'var(--dl-fg, var(--text))' }}>%1RM: <input type="number" min="30" max="100" step="5" value={lvpPctInput} onChange={e=>setLvpPctInput(e.target.value)} placeholder="80" style={{ width:60, marginLeft:4, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', color:'var(--dl-fg, var(--text))', borderRadius:6, padding:'4px 6px', fontSize:11 }} /></label>
            <label style={{ fontSize:10, color:'var(--dl-fg, var(--text))' }}>Скорость: <input type="number" min="0.1" step="0.01" value={lvpVelInput} onChange={e=>setLvpVelInput(e.target.value)} placeholder="0.60" style={{ width:70, marginLeft:4, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', color:'var(--dl-fg, var(--text))', borderRadius:6, padding:'4px 6px', fontSize:11 }} /></label>
            <button type="button" data-lift="lvp-add" onClick={()=>{ const p=parseFloat(lvpPctInput)/100, v=parseFloat(lvpVelInput); if (Number.isFinite(p)&&p>0&&Number.isFinite(v)&&v>0) { setLvpPoints(cur=>[...cur,{pct:p,velocity:v}]); setLvpPctInput(''); setLvpVelInput(''); } }} style={{ ...btn, background:'var(--dl-accent-soft, var(--accent-dim))', color:'var(--dl-accent, var(--accent))', border:'1px solid var(--dl-accent-line, var(--accent-line))' }}>+ точка</button>
            <button type="button" data-lift="lvp-calibrate" onClick={()=>{ const r = calibrateLVP(lvpPoints); setLvpResult(r); if (r) setLvpSaved(prev => ({ ...prev, [lift]: { slope: r.slope, intercept: r.intercept, r2: r.r2 } })); }} style={{ ...btn, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', color:'var(--dl-fg, var(--text))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))' }}>Калибровать</button>
            <button type="button" data-lift="lvp-clear" aria-label="Очистить LVP-калибровку" onClick={()=>{ setLvpPoints([]); setLvpResult(null); setLvpSaved(prev => { const n = { ...prev }; delete n[lift]; return n; }); }} style={{ ...btn, background:'transparent', color:'var(--dl-fg, var(--text))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))' }}>X</button>
          </div>
          {lvpPoints.length>0 && <div style={{ fontSize: 10, color:'var(--dl-fg, var(--text))', lineHeight:1.4, marginBottom:4 }}>Точки: {lvpPoints.length} · {lvpPoints.map(p=>`${Math.round(p.pct*100)}%/${p.velocity}`).join(', ')}</div>}
          {lvpResult && <div role="status" style={{ fontSize:10, color:'var(--dl-accent, var(--accent))', lineHeight:1.4 }}>r2={lvpResult.r2.toFixed(3)} · slope={lvpResult.slope.toFixed(3)} · intercept={lvpResult.intercept.toFixed(3)} {lvpResult.r2<0.9?' — мало данных (нужно ≥3 точки)':''}</div>}
        </div>
        {lift1rm.consensus && lift1rm.best && (
          <div style={{ marginTop:8, padding:8, borderRadius:8, background:'rgba(251,191,36,0.06)', border:'1px solid rgba(251,191,36,0.2)', fontSize:10, lineHeight:1.5 }}>
            <span style={{ fontWeight:800, color:'var(--dl-warn, var(--warning))' }}>🏆 Тренировочный максимум (консенсус {lift1rm.consensus.n} формул)</span>
            <div style={{ color:DIM, marginTop:2 }}>
              Лучший сет дневника: {lift1rm.best.weight}×{lift1rm.best.reps} → e1RM ≈ <b>{lift1rm.consensus.value} кг</b> (разброс {(lift1rm.consensus.max-lift1rm.consensus.min).toFixed(1)} кг) · ТМ 90%: {trainingMax(lift1rm.consensus.value)} кг
            </div>
          </div>
        )}
        {vbtStale?.stale && <div role="status" style={{ marginTop:6, fontSize:10, color:'var(--dl-warn, var(--warning))', lineHeight:1.4 }}>⚠ Замеру {vbtStale.weeksAgo} нед. — LVP дрейфует, перекалибруйте (введите свежие скорости).</div>}
        <div style={{ display:'flex', gap:6, flexWrap:'wrap', marginTop:6, alignItems:'center' }}>
          <label style={{ fontSize:10, color:DIM }}>Лучший (м/с): <input type="number" step="0.01" min="0" value={vbtBest} onChange={e=>{ setVbtBest(e.target.value); touchVbt(); }} placeholder="0.60" style={{ width:70, marginLeft:4, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', color:'var(--dl-fg, var(--text))', borderRadius:6, padding:'4px 6px', fontSize:11 }} /></label>
          <label style={{ fontSize:10, color:DIM }}>Последний (м/с): <input type="number" step="0.01" min="0" value={vbtLast} onChange={e=>{ setVbtLast(e.target.value); touchVbt(); }} placeholder="0.40" style={{ width:70, marginLeft:4, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', color:'var(--dl-fg, var(--text))', borderRadius:6, padding:'4px 6px', fontSize:11 }} /></label>
          <label style={{ fontSize:10, color:DIM }}>Вес (кг): <input data-lift="vbt-weight" aria-label="Вес штанги для VBT, кг" type="number" step="0.5" min="0" value={vbtWeight} onChange={e=>{ setVbtWeight(e.target.value); touchVbt(); }} placeholder="100" style={{ width:64, marginLeft:4, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', color:'var(--dl-fg, var(--text))', borderRadius:6, padding:'4px 6px', fontSize:11 }} /></label>
          <button type="button"
            data-lift="vbt-weight-from-diary"
            aria-label="Взять вес последнего сета этого движения из дневника"
            aria-disabled={!diaryLastWeight}
            onClick={()=>{
              if (!diaryLastWeight) return;
              setVbtWeight(String(diaryLastWeight.weight));
              setVbtWeightNote(`Вес ${diaryLastWeight.weight} кг × ${diaryLastWeight.reps} из дневника (${diaryLastWeight.date || 'без даты'}).`);
              touchVbt();
            }}
            style={{ minHeight:44, padding:'10px 12px', borderRadius:6, cursor: diaryLastWeight?'pointer':'default', border:'1px solid var(--dl-accent-line, var(--accent-line))', background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', color: diaryLastWeight?'var(--dl-accent, var(--accent))':DIM, fontSize:11, fontWeight:700, opacity: diaryLastWeight?1:0.55 }}
          >
            📒 {diaryLastWeight ? `Вес из дневника · ${diaryLastWeight.weight} кг` : 'Вес из дневника — нет сетов'}
          </button>
        </div>
        {vbtWeightNote && <div data-lift="vbt-weight-source" role="status" style={{ marginTop:5, fontSize:10, color:'var(--dl-accent, var(--accent))', lineHeight:1.4 }}>{vbtWeightNote}</div>}
        {(()=>{
          const best=parseFloat(vbtBest), last=parseFloat(vbtLast);
          if (!Number.isFinite(best)||!Number.isFinite(last)||best<=0||last<=0||last>best) return <div style={{ marginTop:6, fontSize:10, color:'var(--dl-fg, var(--text))' }}>Введите скорости (последний не может быть быстрее лучшего).</div>;
          const weight=parseFloat(vbtWeight);
           const bestAdj = adjustVelocityForMetric(best, vbtMetric, kinoveaVMean?.peakToMean ?? null);
           const lastAdj = adjustVelocityForMetric(last, vbtMetric, kinoveaVMean?.peakToMean ?? null);
           const d=diagnoseVelocity(lift, bestAdj, lastAdj, Number.isFinite(weight)&&weight>0?weight:undefined, vbtThreshold);
           const vbtPhase=(d.suggestedPhase ?? effectivePhase) as WeakPoint|null;
          const vbtSticking = vbtPhase ? analyzeStickingCorrections(lift, vbtPhase, template ?? undefined) : null;
          const vbtKey=`${lift}|vbt|${vbtPhase??'none'}`;
          return (
            <div style={{ marginTop:6, padding:8, borderRadius:8, background: d.exceeded?'rgba(239,68,68,0.07)':'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:`1px solid ${d.exceeded?'rgba(239,68,68,0.25)':'var(--dl-accent-soft, var(--accent-dim))'}` }}>
              <div style={{ fontSize:10, color:'var(--dl-accent, var(--accent))', fontWeight:700 }}>Потеря скорости: {d.lossPct}% · {d.zone}</div>
              {d.e1RMByVelocity!=null && <div style={{ fontSize:10, color:DIM, marginTop:2 }}>e1RM по скорости: {d.e1RMByVelocity} кг</div>}
              {d.exceeded && d.suggestedPhase && <div style={{ marginTop:4, fontSize:10, color:'var(--dl-warn, var(--warning))' }}>⚠ Отказ близко — вероятная фаза «{PHASE_RU[d.suggestedPhase]||d.suggestedPhase}» (максимальный момент).</div>}
              {vbtSticking && vbtSticking.items.length>0 && (
                <div style={{ marginTop:6 }}>
                  <div style={{ fontSize:10, fontWeight:700, color:'var(--dl-accent, var(--accent))', marginBottom:3 }}>🏋️ Коррекции фазы «{PHASE_RU[vbtPhase!]||vbtPhase}»:</div>
                  {vbtSticking.items.map((it:any,idx:number)=> <ExerciseRow key={idx} item={it} selected={!!selectedDiag[vbtKey]?.includes(it.exercise.name)} onToggle={()=>toggleDiag(vbtKey,it.exercise.name)} onAdd={()=>addDiag(vbtKey,[it.exercise.name])} />)}
                </div>
              )}
              {vbtLift && (()=>{
                // Готовность первым подходом (A3): ожидаемая скорость для этого веса
                // (LVP-калибровка или канонический профиль) vs фактическая (vbtLast).
                const e1 = lift1rm.consensus?.value ?? 0;
                const w = Number.isFinite(weight)&&weight>0 ? weight : 0;
                if (e1<=0 || w<=0) return null;
                const pct = Math.min(1, w/e1);
                // Приоритет: калибровка этой сессии → сохранённая per-lift → канонический профиль.
                const cal = lvpResult ?? lvpSaved[lift] ?? null;
                const expected = expectedVelocityFromCalib(cal, pct) ?? velocityForPct(vbtLift, pct);
                if (expected==null || expected<=0) return null;
                const rc = dailyReadinessCheck(expected, lastAdj);
                const actRu: Record<string,string> = { 'as-planned':'работаем по плану', 'reduce-volume-20':'снизить объём ~20%', 'deload':'делод' };
                return (
                  <div style={{ marginTop:6, padding:7, borderRadius:7, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-accent-soft, var(--accent-dim))', fontSize:10, lineHeight:1.45 }}>
                    <span style={{ color:'var(--dl-accent, var(--accent))', fontWeight:700 }}>🎯 Готовность (первый подход):</span> <span style={{ color:DIM }}>ожидание {expected.toFixed(2)} м/с @ {Math.round(pct*100)}% ({w} кг; {lvpResult?'калибровка сессии':cal?'сохранённая калибровка':'канон'}) · факт {lastAdj.toFixed(2)} · падение {rc.dropPct}% → {actRu[rc.action]}</span>
                  </div>
                );
              })()}
              {vbtLift && lastAdj>0 && lift1rm.lastHard && lift1rm.lastHard.rpe>0 && (()=>{
                // RPE vs скорость (A4): расхождение самооценки и механики — скрытая усталость.
                const disc = rpeVbtDiscrepancy(lift1rm.lastHard!.rpe, lastAdj, vbtLift, lift1rm.lastHard!.reps);
                if (disc.flag==='ok') return null;
                const flagRu: Record<string,string> = { 'ok':'', 'hidden-fatigue':'⚠ Скрытая усталость: RPE по скорости ниже самооценки — снизьте интенсивность следующей тяжёлой.', 'calibrate':'⚠ Скорость не согласуется с RPE — перекалибруйте LVP (3+ точки).' };
                return (
                  <div style={{ marginTop:5, fontSize:10, lineHeight:1.45, color: disc.flag==='hidden-fatigue'?'var(--dl-warn, var(--warning))':DIM }}>
                    RPE: дневник {lift1rm.lastHard!.rpe} ({lift1rm.lastHard!.weight}×{lift1rm.lastHard!.reps}) vs по скорости {disc.rpeByVelocity} (Δ{disc.delta>0?'+':''}{disc.delta}) — {flagRu[disc.flag]}
                  </div>
                );
              })()}
            </div>
          );
        })()}
      </div>}</div>

      {/* ── 6b. Видео + гид ── */}
      <div id="sec-8" style={collapsibleCard('var(--dl-accent, var(--accent))')}>
        <button type="button" onClick={()=> toggleCollapsed('secVideo')} aria-expanded={!collapsed['secVideo']} style={headerBtnStyle('var(--dl-accent, var(--accent))', !!collapsed['secVideo'])}>
          <span style={{ display:'flex', alignItems:'center', gap:8, minWidth:0 }}>
            <span style={{ width:26, height:26, borderRadius:7, display:'flex', alignItems:'center', justifyContent:'center', background:'linear-gradient(135deg,var(--dl-accent, var(--accent)),var(--dl-accent, var(--accent)))', boxShadow:'0 2px 8px var(--dl-accent-line, var(--accent-line))', fontSize:13, flexShrink:0 }}>📹</span>
            <span style={{ minWidth:0 }}>
              <span style={{ fontSize:11, fontWeight:800, color:'var(--dl-accent, var(--accent))' }}>8 · Видео-анализ PRO (скелет, углы, bar-path, VBT)</span>
              <span style={{ fontSize: 10, color:'var(--dl-fg, var(--text))', opacity:0.72, display:'block', marginTop:1 }}>Запись → скорость штанги → углы → автоподстановка в VBT</span>
            </span>
          </span>
          <span style={{ width:22, height:22, borderRadius:6, display:'flex', alignItems:'center', justifyContent:'center', background: collapsed['secVideo'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'var(--dl-accent-soft, var(--accent-dim))', border:`1px solid ${collapsed['secVideo'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'var(--dl-accent-line, var(--accent-line))'}`, color: collapsed['secVideo'] ? 'rgba(255,255,255,0.5)' : 'var(--dl-accent, var(--accent))', fontSize:10, transform: collapsed['secVideo'] ? 'rotate(-90deg)' : 'rotate(0deg)', transition:'transform 0.2s' }}>{collapsed['secVideo'] ? '▶' : '▼'}</span>
        </button>
        {!collapsed['secVideo'] && <div style={{ padding:12 }}>
          <VideoHubLinkCard
            sport="pl"
            lift={lift}
            returnTab="diagnostics_hub"
            returnLabel="Диагностику движения"
            onSyncResult={(r) => {
              if (r.measured && typeof r.barVelocity === 'number' && Number.isFinite(r.barVelocity) && r.barVelocity > 0) {
                const v = r.barVelocity;
                setVbtLast(v.toFixed(2));
                setVbtBest(prev => {
                  const p = parseFloat(prev);
                  return (!Number.isFinite(p) || v > p) ? v.toFixed(2) : prev;
                });
                touchVbt();
                setVideoMsg(null);
              } else if (!r.measured) {
                setVideoMsg('Демо/оценка не записана в VBT: нужен реальный замер (CV по видео или ручной ввод скорости).');
              }
              setVideoBarLoop(r.barXLoopCm != null && Number.isFinite(r.barXLoopCm) ? { xLoop: r.barXLoopCm, flag: barLoopFlag(r.barXLoopCm) } : null);
              const stickDeg = r.stickingKneeDeg ?? r.stickingElbowDeg;
              setVideoSticking(r.stickingPhase && stickDeg != null ? { phase: r.stickingPhase, joint: r.stickingKneeDeg != null ? 'knee' : 'elbow', deg: stickDeg } : null);
              if (r.measured && r.barPoints && r.barPoints.length >= 4) {
                const autoTrack = analyzeBarTracking(r.barPoints, captureMeta);
                if (autoTrack) {
                  const autoReps = segmentBarReps(r.barPoints);
                  setKinoveaResult(autoTrack);
                  if (autoReps.length) setKinoveaReps(autoReps.map((s) => ({ ...s, setIndex: curSet })));
                  setKinoveaMsg(
                    `Видео → bar-path: xLoop ${autoTrack.xLoop} см · yMax ${autoTrack.yMax} см · vmax ${autoTrack.vmax} м/с · точек ${autoTrack.points.length}` +
                      (autoReps.length ? ` · повторов ${autoReps.length}` : ''),
                  );
                }
              }
              setVideoNote(`Локти ${r.elbowAvgDeg ?? '—'}° · хват ${r.gripRatio ?? '—'} · скорость ${r.barVelocity ?? '—'} м/с${r.barXLoopCm != null ? ` · петля ${r.barXLoopCm} см (${barLoopFlag(r.barXLoopCm)==='crit'?'крит':barLoopFlag(r.barXLoopCm)==='warn'?'внимание':'норма'})` : ''} · ${r.note || 'Видео-лаборатория PRO'} (оценка, не LPT)`);
            }}
          />
          {videoMsg && (
            <div data-lift="video-not-measured" role="status" style={{ marginTop:6, padding:7, borderRadius:8, background:'rgba(251,191,36,0.08)', border:'1px solid rgba(251,191,36,0.22)', fontSize:10, color:'var(--dl-warn, var(--warning))', lineHeight:1.4 }}>
              ℹ {videoMsg}
            </div>
          )}
          {videoBarLoop && (
            <div style={{ marginTop:6, padding:7, borderRadius:8, background: videoBarLoop.flag==='crit'?'rgba(239,68,68,0.07)':'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:`1px solid ${videoBarLoop.flag==='crit'?'rgba(239,68,68,0.25)':'var(--dl-accent-soft, var(--accent-dim))'}`, fontSize:10, lineHeight:1.45 }}>
              <span style={{ color:'var(--dl-accent, var(--accent))', fontWeight:700 }}>〰 Bar-path из видео:</span> <span style={{ color:DIM }}>горизонтальный путь {videoBarLoop.xLoop} см — {videoBarLoop.flag==='crit'?'критическая петля (>6): жим в «J-траекторию», проверьте лопатки/мост':videoBarLoop.flag==='warn'?'повышенная петля (≥4): держите гриф над серединой стопы':'норма (<4 см)'}</span>
            </div>
          )}
          {videoSticking && (
            <div style={{ marginTop:6, padding:7, borderRadius:8, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-accent-soft, var(--accent-dim))', fontSize:10, lineHeight:1.45, display:'flex', gap:6, flexWrap:'wrap', alignItems:'center' }}>
              <span style={{ color:'var(--dl-accent, var(--accent))', fontWeight:700 }}>🕸 Фаза срыва (видео):</span>
              <span style={{ color:DIM }}>угол {videoSticking.joint==='knee'?'колена':'локтя'} {videoSticking.deg}° в точке минимальной скорости{videoSticking.phase?` → похоже на «${PHASE_RU[videoSticking.phase]||videoSticking.phase}»`:''} (оценка)</span>
              {videoSticking.phase && (WEAK_POINTS_BY_LIFT[lift]??[]).includes(videoSticking.phase as WeakPoint) && (
                <button type="button" onClick={()=>setPhase(videoSticking.phase as WeakPoint)} style={{ ...btn, background:'var(--dl-accent-soft, var(--accent-dim))', color:'var(--dl-accent, var(--accent))', border:'1px solid var(--dl-accent-line, var(--accent-line))' }}>Применить фазу</button>
              )}
            </div>
          )}
          {/* Kinovea CSV импорт (углы — да, скорость — оценка) */}
          <div style={{ marginTop:8, padding:8, borderRadius:8, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-accent-soft, var(--accent-dim))' }}>
            <div style={{ fontSize:10, fontWeight:800, color:'var(--dl-accent, var(--accent))' }}>📊 Kinovea CSV — трекинг штанги (t,x,y)</div>
            <div style={{ fontSize: 10, color:'var(--dl-fg, var(--text))', marginTop:2, lineHeight:1.4 }}>Файл из Kinovea или вставка текста. Углы/дистанции валидны при 90° и 5 м; скорость — оценка, не LPT.</div>
            {/* Масштаб CSV: без него «сырые» пиксели дают xLoop в 100 раз больше реального. */}
            <div style={{ display:'flex', gap:6, flexWrap:'wrap', alignItems:'center', marginTop:6 }}>
              <label style={{ fontSize:10, color:DIM }}>Масштаб, см/ед
                <input data-lift="kinovea-scale" aria-label="Масштаб CSV: сантиметров на единицу" type="number" step="0.01" min="0.001" value={kinoveaScale} onChange={e=>setKinoveaScale(e.target.value)} style={{ width:72, minHeight:44, marginLeft:4, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', color:'var(--dl-fg, var(--text))', borderRadius:8, padding:'10px 8px', fontSize:12 }} />
              </label>
              <span style={{ fontSize: 10, color:'var(--dl-fg, var(--text))', opacity:0.6, lineHeight:1.35, flex:'1 1 160px' }}>Kinovea уже в см → 1. Если CSV в пикселях, впишите см на единицу (например 0.25).</span>
            </div>
            <label data-lift="import-kinovea" aria-label="Импорт Kinovea CSV файлом" style={{ display:'inline-flex', alignItems:'center', minHeight:44, padding:'10px 14px', borderRadius:10, border:'1px solid var(--dl-accent-line, var(--accent-line))', background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', color:'var(--dl-accent, var(--accent))', fontSize:12, fontWeight:700, cursor:'pointer', marginTop:6 }}>
              📁 Импорт Kinovea CSV
              <input type="file" accept=".csv,text/csv" aria-label="Kinovea CSV файл" style={{ display:'none' }} onChange={e=>{
                const f = e.target.files?.[0]; if (!f) return;
                const rd = new FileReader();
                rd.onload = ()=>{ setKinoveaText(String(rd.result ?? '')); setKinoveaMsg(null); };
                rd.readAsText(f);
                e.target.value = '';
              }} />
            </label>
            <textarea data-lift="kinovea-text" aria-label="Текст Kinovea CSV" value={kinoveaText} onChange={e=>setKinoveaText(e.target.value)} placeholder="Frame,Time,X,Y …" rows={3} style={{ width:'100%', marginTop:6, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', color:'var(--dl-fg, var(--text))', borderRadius:8, padding:'8px 10px', fontSize:12, fontFamily:'monospace' }} />
            <div style={{ display:'flex', gap:6, flexWrap:'wrap', marginTop:6 }}>
              <button type="button" data-lift="parse-kinovea" aria-label="Разобрать Kinovea CSV" onClick={()=>{
                const pts = parseScaledPoints(kinoveaText);
                if (!pts) { setKinoveaMsg('CSV не распознан — нужны колонки t,x,y (разделитель , или ;).'); return; }
                const r = analyzeBarTracking(pts, captureMeta);
                if (!r) { setKinoveaMsg('Точек мало для анализа (нужно ≥2).'); return; }
                const badge = barLoopFlag(r.xLoop) === 'crit' ? 'крит. >6' : barLoopFlag(r.xLoop) === 'warn' ? 'внимание ≥4' : 'норма';
                const tilt = (r.xBias > 0 ? '+' : '') + r.xBias + ' см';
                const turn = (r.turnoverMs != null) ? (' · разворот ' + r.turnoverMs + ' мс') : '';
                const reps = segmentBarReps(pts);
                const overlay = barRepOverlay(reps);
                // Средняя скорость концентрической фазы — то, с чем сравнивают MVT:
                // рядом с пиковой, чтобы «vmax» не читалось как «скорость для MVT».
                const meanV = reps.length && reps[0].vMean != null ? ` · средняя ${reps[0].vMean} м/с` : '';
                setKinoveaResult(r);
                setKinoveaReps(reps.map(s => ({ ...s, setIndex: curSet })));
                setKinoveaMsg('xLoop ' + r.xLoop + ' см (' + badge + ') · наклон ' + tilt + ' · yMax ' + r.yMax + ' см · vmax ' + r.vmax + ' м/с (оценка)' + meanV + turn + ' · точек ' + r.points.length + (overlay ? ' · повторов ' + overlay.reps : ''));
              }} style={{ minHeight:44, padding:'10px 14px', borderRadius:10, cursor:'pointer', background:'var(--dl-accent-soft, var(--accent-dim))', color:'var(--dl-accent, var(--accent))', border:'1px solid var(--dl-accent-line, var(--accent-line))', fontWeight:700, fontSize:12 }}>📊 Разобрать CSV</button>
              <button type="button" data-lift="rep-series-add" aria-label="Добавить это видео в серию повторов" onClick={()=>{
                const pts = parseScaledPoints(kinoveaText);
                if (!pts) { setKinoveaMsg('CSV не распознан — нужны колонки t,x,y.'); return; }
                const segs = segmentBarReps(pts);
                if (!segs.length) { setKinoveaMsg('В этом файле не нашёл полный повтор (низ→верх) — overlay нельзя построить.'); return; }
                // Лимит серии — тот же, что в персисте (12): иначе память и сравнение расходятся.
                const room = 12 - kinoveaReps.length;
                if (room <= 0) { setKinoveaMsg('В серии уже 12 повторов — это лимит. Очистите серию или сохраните её.'); return; }
                const take = segs.slice(0, room);
                setKinoveaReps(cur => [...cur, ...take.map((s, i) => ({ ...s, index: cur.length + i + 1, setIndex: curSet }))]);
                setKinoveaMsg(`＋ добавлено повторов: ${take.length} (подход ${curSet})`
                  + (segs.length > take.length ? ` · остальные ${segs.length - take.length} не влезли: лимит 12.` : `.`));
              }} style={{ minHeight:44, padding:'10px 14px', borderRadius:10, cursor:'pointer', background:'rgba(245,158,11,0.15)', color:'var(--dl-warn, var(--warning))', border:'1px solid rgba(245,158,11,0.3)', fontWeight:700, fontSize:12 }}>＋ В серию</button>
              <button type="button" data-lift="clear-kinovea" aria-label="Очистить Kinovea" onClick={()=>{ setKinoveaText(''); setKinoveaMsg(null); setKinoveaResult(null); setKinoveaReps([]); setCurSet(1); }} style={{ minHeight:44, padding:'10px 14px', borderRadius:10, cursor:'pointer', background:'transparent', color:'var(--dl-fg, var(--text))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', fontWeight:700, fontSize:12 }}>✕ Очистить</button>
            </div>
            {kinoveaMsg && <div data-lift="kinovea-msg" role="status" style={{ marginTop:6, fontSize:10, color:'var(--dl-accent, var(--accent))', lineHeight:1.4 }}>{kinoveaMsg}</div>}
            {/* Склейка повторов: реальные экспорты Kinovea обычно по одному повтору, поэтому overlay
                собирается из нескольких файлов — серия живёт до «Очистить». */}
            {kinoveaReps.length > 0 && (
              <div data-lift="rep-series" style={{ marginTop:8, padding:7, borderRadius:8, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))' }}>
                <div style={{ display:'flex', alignItems:'center', gap:6, flexWrap:'wrap' }}>
                  <span style={{ fontSize:10, fontWeight:800, color:'var(--dl-warn, var(--warning))' }}>Серия повторов: {kinoveaReps.length}/12</span>
                  <span style={{ fontSize:10, color:'var(--dl-warn, var(--warning))', opacity:0.9 }}>· подход {curSet}</span>
                  <button type="button" data-lift="rep-set-next" aria-label="Начать новый подход" onClick={()=>{
                    setCurSet(n => n + 1);
                    setKinoveaMsg(`Подход ${curSet + 1}: следующие повторы пойдут в него.`);
                  }} style={{ minHeight:44, padding:'8px 12px', borderRadius:8, cursor:'pointer', background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', color:'var(--dl-accent, var(--accent))', border:'1px solid var(--dl-accent-line, var(--accent-line))', fontSize:11, fontWeight:700 }}>➕ Новый подход</button>
                  <button type="button" data-lift="rep-series-clear" aria-label="Очистить серию повторов" onClick={()=>{ setKinoveaReps([]); setCurSet(1); setKinoveaMsg('Серия очищена.'); }} style={{ minHeight:44, padding:'8px 12px', borderRadius:8, cursor:'pointer', background:'transparent', color:'var(--dl-fg, var(--text))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', fontSize:11 }}>✕ Очистить серию</button>
                </div>
                {/* Чипы повторов по подходам: «П1» внутри подхода — иначе 12 повторов в одну кашу. */}
                {kinoveaSetStats.map(set => (
                  <div key={set.setIndex} style={{ marginTop:6 }}>
                    <div style={{ fontSize: 10, fontWeight:800, color:'var(--dl-warn, var(--warning))', opacity:0.9 }}>
                      Подход {set.setIndex} · {set.reps} повт. · ср. vmax {set.vmaxMean.toFixed(2)} м/с · худший {set.vmaxMin.toFixed(2)} · xLoop {set.xLoopMean.toFixed(1)} см
                      {set.vMeanMean != null ? ` · ср. vMean ${set.vMeanMean.toFixed(2)} м/с` : ''}
                    </div>
                    <div style={{ display:'flex', gap:4, flexWrap:'wrap', marginTop:4 }}>
                      {kinoveaReps.map((s, i) => ({ s, i })).filter(({ s }) => repSetIndex(s) === set.setIndex).map(({ s, i })=>(
                        <span key={`${s.index}-${i}`} data-lift="rep-series-item" style={{ display:'inline-flex', alignItems:'center', gap:2, padding:'2px 2px 2px 7px', borderRadius:22, background:'rgba(245,158,11,0.12)', border:'1px solid rgba(245,158,11,0.25)', fontSize:10, color:'var(--dl-warn, var(--warning))' }}>
                          П{s.index}: {s.vmax != null ? `${s.vmax.toFixed(2)} м/с` : '—'}
                          <button type="button" aria-label={`Удалить повтор ${s.index}`} onClick={()=> setKinoveaReps(cur => cur.filter((_, k)=> k !== i).map((r, k)=>({ ...r, index: k + 1 })))} style={{ minWidth:44, minHeight:44, borderRadius:22, cursor:'pointer', background:'transparent', color:'var(--dl-warn, var(--warning))', border:'1px solid rgba(245,158,11,0.3)', fontSize:12, lineHeight:1 }}>✕</button>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
                {/* Средняя vs пиковая: два разных числа, и путать их нельзя —
                    MVT и LVP считаются по средней скорости концентрической фазы. */}
                {kinoveaVMean && (
                  <div data-lift="kinovea-vmean" role="status" style={{ marginTop:6, fontSize:10, lineHeight:1.45, color:'var(--dl-accent, var(--accent))' }}>
                    {kinoveaVMean.text}
                  </div>
                )}
                {/* Подход vs подход: падение среднего vmax — ранний признак перебора объёма. */}
                {kinoveaSetOverlay && (
                  <div role="status" data-lift="set-compare" style={{ marginTop:6, fontSize:10, lineHeight:1.45, color: kinoveaSetOverlay.deltaPct <= -5 ? 'var(--dl-danger, var(--danger))' : 'var(--dl-warn, var(--warning))' }}>
                    {kinoveaSetOverlay.text}
                  </div>
                )}
                {kinoveaReps.length < 2 && <div style={{ marginTop:4, fontSize: 10, color:'var(--dl-fg, var(--text))', opacity:0.7 }}>Добавьте ещё один файл кнопкой «＋ В серию» — overlay заработает с 2 повторов.</div>}
                <div style={{ display:'flex', gap:6, flexWrap:'wrap', marginTop:6 }}>
                  <button type="button" data-lift="series-save" aria-label="Запомнить серию для сравнения со следующей сессией" onClick={()=>{
                    setSeriesStore(s => ({ ...s, [lift]: { savedAt: Date.now(), weightKg: curWeightKg, reps: kinoveaReps.map(r => snapshotBarRep(r, 24, cameraRef)) } }));
                    setKinoveaMsg(`💾 Серия сохранена (${kinoveaReps.length} повт.${curWeightKg ? ` · ${curWeightKg} кг` : ''}) — на следующей тренировке будет сравнение.`);
                  }} style={{ minHeight:44, padding:'8px 12px', borderRadius:8, cursor:'pointer', background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', color:'var(--dl-accent, var(--accent))', border:'1px solid var(--dl-accent-soft, var(--accent-dim))', fontSize:11, fontWeight:700 }}>💾 Запомнить серию</button>
                  {savedSeries && (
                    <button type="button" data-lift="series-forget" aria-label="Удалить сохранённую серию прошлого раза" onClick={()=>{
                      setSeriesStore(s => { const next = { ...s }; delete next[lift]; return next; });
                      setCompareOn(false);
                      setKinoveaMsg('Сохранённая серия удалена.');
                    }} style={{ minHeight:44, padding:'8px 12px', borderRadius:8, cursor:'pointer', background:'transparent', color:'var(--dl-fg, var(--text))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', fontSize:11 }}>🗑 Забыть прошлую</button>
                  )}
                </div>
                {/* Эталон на другое движение: сравнение «присед vs присед» и разбор переноса техники. */}
                <div style={{ marginTop:6 }}>
                  <div style={{ fontSize: 10, color:'var(--dl-fg, var(--text))', opacity:0.6, marginBottom:3 }}>Сохранить эту серию как эталон для другого движения:</div>
                  <div style={{ display:'flex', gap:4, flexWrap:'wrap' }}>
                    {ALL_LIFTS.filter(l => l !== lift).map(l => (
                      <button type="button" key={l} data-lift={`series-copy-${l}`} aria-label={`Сохранить серию как эталон для ${LIFT_RU[l]}`} onClick={()=>{
                        const reps = kinoveaReps.map(r => snapshotBarRep(r, 24, cameraRef));
                        setSeriesStore(s => ({ ...s, [l]: { savedAt: Date.now(), weightKg: curWeightKg, reps } }));
                        setKinoveaMsg(`Серия скопирована как эталон для «${LIFT_RU[l]}» (${reps.length} повт.).`);
                      }} style={{ minHeight:44, padding:'8px 12px', borderRadius:8, cursor:'pointer', background:'rgba(148,163,184,0.1)', color:'var(--dl-muted, var(--text-muted))', border:'1px solid rgba(148,163,184,0.28)', fontSize:11 }}>→ {LIFT_RU[l]}</button>
                    ))}
                  </div>
                </div>
                {/* Сравнение сессий: одноимённый повтор (обычно первый) прошлого раза vs текущий. */}
                {savedSeries && (
                  <div data-lift="session-compare" style={{ marginTop:6, paddingTop:6, borderTop:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))' }}>
                    <div style={{ fontSize: 10, color:'var(--dl-fg, var(--text))', opacity:0.65 }}>
                      Прошлая сессия: {new Date(savedSeries.savedAt).toLocaleDateString('ru-RU')} · {savedSeries.reps.length} повт. · {savedSeries.weightKg ? `${savedSeries.weightKg} кг` : 'вес не указан'}
                    </div>
                    {weightMismatch && (
                      <div data-lift="weight-mismatch" role="status" style={{ marginTop:3, fontSize: 10, color:'var(--dl-warn, var(--warning))', lineHeight:1.4 }}>
                        ⚠ Вес изменился: {weightMismatch.prev} → {weightMismatch.cur} кг ({weightMismatch.diffKg > 0 ? `±${weightMismatch.diffKg}` : '0'} кг).
                        Сравнение скорости честно только при равном весе.
                      </div>
                    )}
                    {/*
                      Разные ракурсы — разная шкала горизонтали. Вес уже проверяется
                      выше; угол проверяется тем же способом, иначе ΔxLoop из
                      сравнения читается как изменение техники.
                    */}
                    {angleMismatch && (
                      <div data-lift="angle-mismatch" role="status" style={{ marginTop:3, fontSize: 10, color:'var(--dl-warn, var(--warning))', lineHeight:1.45 }}>
                        ⚠ {angleMismatch.text}
                      </div>
                    )}
                    {sessionCompare ? (
                      <>
                        <div role="status" style={{ marginTop:3, fontSize:10, lineHeight:1.45, color: sessionCompare.verdict === 'worse' ? 'var(--dl-danger, var(--danger))' : sessionCompare.verdict === 'better' ? 'var(--dl-ok, var(--success))' : 'var(--dl-warn, var(--warning))' }}>
                          {sessionCompare.text}
                        </div>
                        <button type="button" data-lift="session-overlay-toggle" aria-pressed={compareOn} onClick={()=> setCompareOn(v => !v)} style={{ minHeight:44, padding:'8px 12px', borderRadius:8, cursor:'pointer', marginTop:4, background: compareOn ? 'rgba(148,163,184,0.2)' : 'transparent', color:'var(--dl-muted, var(--text-muted))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', fontSize:11 }}>{compareOn ? '⇄ Скрыть наложение' : '⇄ Наложить прошлую'}</button>
                        {compareOn && curFirstSnapshot && curFirstSnapshot.points.length > 1 && (
                          <svg data-lift="session-overlay" width="100%" height="90" viewBox="0 0 220 90" style={{ marginTop:6, background:'rgba(0,0,0,0.25)', borderRadius:8 }}>
                            {(() => {
                              const prev = savedSeries.reps[0].points;
                              const cur = curFirstSnapshot.points;
                              const all = [...prev, ...cur];
                              const minX = Math.min(...all.map(p=>p[0])), maxX = Math.max(...all.map(p=>p[0]));
                              const minY = Math.min(...all.map(p=>p[1])), maxY = Math.max(...all.map(p=>p[1]));
                              const toPts = (arr: Array<[number, number]>) => arr.map(([x, y]) =>
                                (30 + ((x - minX) / Math.max(0.001, maxX - minX)) * 160).toFixed(1) + ',' +
                                (80 - ((y - minY) / Math.max(0.001, maxY - minY)) * 60).toFixed(1)
                              ).join(' ');
                              return (
                                <>
                                  <polyline points={toPts(prev)} fill="none" stroke="#94a3b8" strokeWidth="1.5" strokeDasharray="3 3" />
                                  <polyline points={toPts(cur)} fill="none" stroke="#38bdf8" strokeWidth="1.8" />
                                </>
                              );
                            })()}
                          </svg>
                        )}
                        <div style={{ marginTop:3, fontSize: 10, color:'var(--dl-fg, var(--text))', opacity:0.6 }}>· · прошлая сессия · — текущая (первый повтор)</div>
                      </>
                    ) : (
                      <div style={{ marginTop:3, fontSize:10, color:'var(--dl-fg, var(--text))', opacity:0.7 }}>Добавьте повтор в текущую серию — сравнение появится здесь.</div>
                    )}
                  </div>
                )}
              </div>
            )}
            {/* Сохранённая серия без текущей: показываем справку и «забыть», иначе данные
                «висят» в персисте без единого способа их увидеть. */}
            {savedSeries && kinoveaReps.length === 0 && (
              <div data-lift="session-compare" style={{ marginTop:8, padding:7, borderRadius:8, background:'rgba(148,163,184,0.06)', border:'1px solid rgba(148,163,184,0.18)' }}>
                <div style={{ fontSize:10, fontWeight:800, color:'var(--dl-muted, var(--text-muted))' }}>📌 Прошлая сессия (сохранена)</div>
                <div style={{ marginTop:3, fontSize:10, color:'var(--dl-fg, var(--text))', opacity:0.75 }}>
                  {new Date(savedSeries.savedAt).toLocaleDateString('ru-RU')} · {savedSeries.reps.length} повт. · vmax {savedSeries.reps[0].vmax.toFixed(2)} м/с · xLoop {savedSeries.reps[0].xLoop.toFixed(1)} см{savedSeries.weightKg ? ` · ${savedSeries.weightKg} кг` : ''}
                </div>
                {weightMismatch && (
                  <div data-lift="weight-mismatch" role="status" style={{ marginTop:3, fontSize: 10, color:'var(--dl-warn, var(--warning))', lineHeight:1.4 }}>
                    ⚠ Текущий вес в VBT — {weightMismatch.cur} кг против {weightMismatch.prev} кг на записи. Сравнивайте скорость при равном весе.
                  </div>
                )}
                <div style={{ marginTop:3, fontSize: 10, color:'var(--dl-fg, var(--text))', opacity:0.6 }}>Разберите CSV текущего подхода и нажмите «＋ В серию» — появится сравнение «прошлая vs текущая».</div>
                <button type="button" data-lift="series-forget" aria-label="Удалить сохранённую серию прошлого раза" onClick={()=>{
                  setSeriesStore(s => { const next = { ...s }; delete next[lift]; return next; });
                  setCompareOn(false);
                  setKinoveaMsg('Сохранённая серия удалена.');
                }} style={{ minHeight:44, marginTop:5, padding:'8px 12px', borderRadius:8, cursor:'pointer', background:'transparent', color:'var(--dl-fg, var(--text))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', fontSize:11 }}>🗑 Забыть прошлую</button>
              </div>
            )}
          </div>
          {/* Калибровка кадра: без неё видео-оверлей может быть только панелью.
              Якорь = штанга на 0 с трека, эталон = известное расстояние в кадре. */}
          <div data-lift="video-calib" style={{ marginTop:8, padding:8, borderRadius:8, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-accent-soft, var(--accent-dim))' }}>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:6, flexWrap:'wrap' }}>
              <div style={{ fontSize:10, fontWeight:800, color:'var(--dl-accent, var(--accent))' }}>🎯 Калибровка кадра для видео-линии</div>
              <span data-lift="video-calib-state" role="status" style={{ fontSize: 10, color: curCalib ? 'var(--dl-ok, var(--success))' : 'var(--dl-warn, var(--warning))' }}>
                {curCalib ? `✓ откалибровано · ${curCalib.pxPerCm.toFixed(1)} px/см` : 'не откалибровано — линия будет панелью'}{curOffset > 0 ? ` · трек с ${curOffset} с` : ''}
              </span>
            </div>
            <div style={{ marginTop:4, fontSize: 10, color:'var(--dl-fg, var(--text))', opacity:0.7, lineHeight:1.45 }}>
              Шаг 1: загрузите видео — кадр берётся с «смещения трека»; ткните в штангу, это его первая точка.
              Шаг 2: ткните два края известного отрезка (диаметр блина, ширина стойки) и укажите его длину.
            </div>
            <div style={{ display:'flex', gap:6, flexWrap:'wrap', alignItems:'center', marginTop:6 }}>
              <label data-lift="video-calib-file" aria-label="Видео для калибровки кадра" style={{ display:'inline-flex', alignItems:'center', minHeight:44, padding:'10px 14px', borderRadius:10, border:'1px solid var(--dl-accent-line, var(--accent-line))', background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', color:'var(--dl-accent, var(--accent))', fontSize:12, fontWeight:700, cursor:'pointer' }}>
                📷 Кадр из видео
                <input type="file" accept="video/*" aria-label="Видео подхода для калибровки" style={{ display:'none' }} onChange={async (e)=>{
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  setCalibMsg('⏳ Достаю кадр…');
                  const frame = await grabVideoFrame(f, { timeSec: curOffset });
                  if (!frame) { setCalibFrame(null); setCalibMsg('Кадр не получился: видео не декодировалось в этом WebView.'); return; }
                  setCalibFrame(frame);
                  resetCalibTaps();
                  setCalibMsg('Кадр готов: ткните в штангу (начало трека).');
                }} />
              </label>
              <label style={{ fontSize:10, color:DIM }}>Эталон, см
                <input data-lift="video-calib-ref-cm" aria-label="Реальная длина эталонного отрезка, см" type="number" step="0.5" min="1" value={calibRefCm} onChange={e=>setCalibRefCm(e.target.value)} style={{ width:78, minHeight:44, marginLeft:4, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', color:'var(--dl-fg, var(--text))', borderRadius:8, padding:'10px 8px', fontSize:12 }} />
              </label>
              <label style={{ fontSize:10, color:DIM }}>Смещение трека, с
                <input
                  data-lift="video-offset"
                  aria-label="Смещение начала трека относительно начала видео, секунды"
                  type="number" step="0.05" min="0" max="600" value={String(curOffset)}
                  onChange={e=>{
                    const raw = e.target.value;
                    setVideoOffset(o => {
                      const next = { ...o };
                      const n = parseFloat(raw);
                      if (raw === '' || !Number.isFinite(n) || n <= 0) delete next[lift];
                      else next[lift] = Math.min(600, Math.round(n * 100) / 100);
                      return next;
                    });
                  }}
                  style={{ width:78, minHeight:44, marginLeft:4, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', color:'var(--dl-fg, var(--text))', borderRadius:8, padding:'10px 8px', fontSize:12 }} />
              </label>
              <button type="button" data-lift="video-calib-mirror" aria-pressed={calibMirror} aria-label="Съёмка с зеркалом по горизонтали" onClick={()=>setCalibMirror(v => !v)} style={{ minHeight:44, padding:'8px 12px', borderRadius:8, cursor:'pointer', border: calibMirror ? '1px solid var(--dl-accent, var(--accent))' : '1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', background: calibMirror ? 'var(--dl-accent-soft, var(--accent-dim))' : 'transparent', color: calibMirror ? 'var(--dl-accent, var(--accent))' : DIM, fontSize:11 }}>⇄ зеркало X</button>
              <button type="button" data-lift="video-calib-taps-reset" aria-label="Сбросить точки калибровки" onClick={()=>{ resetCalibTaps(); setCalibMsg('Точки сброшены — начните с якоря.'); }} style={{ minHeight:44, padding:'8px 12px', borderRadius:8, cursor:'pointer', background:'transparent', color:'var(--dl-fg, var(--text))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', fontSize:11 }}>↺ Сбросить точки</button>
              {curCalib && (
                <button type="button" data-lift="video-calib-clear" aria-label="Удалить калибровку кадра" onClick={()=>{
                  setVideoCalib(s => { const next = { ...s }; delete next[lift]; return next; });
                  setCalibMsg('Калибровка удалена — линия вернётся на панель.');
                }} style={{ minHeight:44, padding:'8px 12px', borderRadius:8, cursor:'pointer', background:'transparent', color:'var(--dl-danger, var(--danger))', border:'1px solid rgba(248,113,113,0.3)', fontSize:11 }}>🗑 Удалить калибровку</button>
              )}
            </div>
            {calibFrame && (
              <div
                data-lift="video-calib-frame"
                role="button"
                tabIndex={0}
                aria-label="Кадр видео: ткните в штангу и в эталонный отрезок"
                onClick={onCalibTap}
                style={{ position:'relative', marginTop:6, borderRadius:8, overflow:'hidden', border:'1px solid var(--dl-accent-soft, var(--accent-dim))', cursor:'crosshair', lineHeight:0 }}
              >
                <img src={calibFrame.dataUrl} alt="Кадр для калибровки" style={{ width:'100%', display:'block' }} draggable={false} />
                {[
                  { pt: calibAnchor, color:'var(--dl-accent, var(--accent))', label:'якорь' },
                  { pt: calibRefA, color:'var(--dl-warn, var(--warning))', label:'A' },
                  { pt: calibRefB, color:'var(--dl-warn, var(--warning))', label:'B' },
                ].filter(m => m.pt).map((m, i) => (
                  <span key={i} style={{ position:'absolute', left:`${((m.pt!.videoX / Math.max(1, calibFrame.width)) * 100).toFixed(2)}%`, top:`${((m.pt!.videoY / Math.max(1, calibFrame.height)) * 100).toFixed(2)}%`, transform:'translate(-50%,-50%)', width:14, height:14, borderRadius:7, background:m.color, border:'2px solid #0b0f14', boxShadow:'0 0 0 1px rgba(255,255,255,0.35)' }} />
                ))}
              </div>
            )}
            {calibFit != null && (
              <div data-lift="video-calib-fit" role="status" style={{ marginTop:5, fontSize:10, color: calibFit >= 60 ? 'var(--dl-ok, var(--success))' : 'var(--dl-warn, var(--warning))', lineHeight:1.4 }}>
                {calibFit >= 60
                  ? `Точек трека в кадре: ${calibFit}% — линия ляжет по грифу.`
                  : `Точек трека в кадре: только ${calibFit}% — якорь или масштаб сходятся плохо, линия уйдёт за край.`}
              </div>
            )}
            {calibMsg && <div data-lift="video-calib-msg" role="status" style={{ marginTop:5, fontSize:10, color:'var(--dl-accent, var(--accent))', lineHeight:1.45 }}>{calibMsg}</div>}
            {calibCandidate && (
              <div style={{ marginTop:5, display:'flex', gap:6, flexWrap:'wrap', alignItems:'center' }}>
                <span role="status" style={{ fontSize:10, color:'var(--dl-muted, var(--text-muted))' }}>
                  Масштаб: {calibCandidate.pxPerCm.toFixed(2)} px/см · эталон {calibRefCm} см
                  {calibCandidateFit != null ? ` · в кадре ${calibCandidateFit}%` : ''}
                </span>
                <button type="button" data-lift="video-calib-preview" aria-label="Проверить линию на кадре" onClick={()=>{ void showCalibPreview(); }} style={{ minHeight:44, padding:'8px 12px', borderRadius:8, cursor:'pointer', background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', color:'var(--dl-accent, var(--accent))', border:'1px solid var(--dl-accent-line, var(--accent-line))', fontSize:11, fontWeight:700 }}>👁 Проверить на кадре</button>
                <button type="button" data-lift="video-calib-save" aria-label="Сохранить калибровку кадра" onClick={()=>{
                  // Размер кадра запоминаем: по нему потом проверяется попадание в кадр без кадра.
                  const saved = calibFrame
                    ? { ...calibCandidate, frameW: calibFrame.width, frameH: calibFrame.height }
                    : calibCandidate;
                  setVideoCalib(s => ({ ...s, [lift]: saved }));
                  setCalibMsg(`Калибровка сохранена (${calibCandidate.pxPerCm.toFixed(2)} px/см) — «Видео с траекторией» нарисует линию по грифу.`);
                }} style={{ minHeight:44, padding:'8px 12px', borderRadius:8, cursor:'pointer', background:'var(--dl-ok-soft, var(--success-dim))', color:'var(--dl-ok, var(--success))', border:'1px solid var(--dl-accent-line, var(--accent-line))', fontSize:11, fontWeight:700 }}>💾 Сохранить калибровку</button>
              </div>
            )}
            {calibPreview && (
              <div data-lift="video-calib-preview-img" style={{ marginTop:6, borderRadius:8, overflow:'hidden', border:'1px solid var(--dl-accent-line, var(--accent-line))', lineHeight:0 }}>
                <img src={calibPreview} alt="Предпросмотр: линия по грифу на кадре" style={{ width:'100%', display:'block' }} draggable={false} />
              </div>
            )}
            {!kinoveaResult && (
              <div style={{ marginTop:4, fontSize: 10, color:'var(--dl-warn, var(--warning))', lineHeight:1.4 }}>
                Нужны точки трека: сначала разберите CSV — якорь привязывается к его первой точке.
              </div>
            )}
          </div>
          {/* Перспектива: камера под углом → масштаб сверху и снизу разный, единый px/см врёт. */}
          <div data-lift="video-persp" style={{ marginTop:8, padding:8, borderRadius:8, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-accent-soft, var(--accent-dim))' }}>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:6, flexWrap:'wrap' }}>
              <div style={{ fontSize:10, fontWeight:800, color:'var(--dl-accent, var(--accent))' }}>📐 Перспектива по 4 кадрам</div>
              <span data-lift="video-persp-state" role="status" style={{ fontSize: 10, color: curPersp ? 'var(--dl-ok, var(--success))' : 'var(--dl-warn, var(--warning))' }}>
                {curPersp
                  ? `✓ перспектива · разброс масштаба ${perspectiveSkewPct(curPersp) ?? 0}%${perspFitSaved != null ? ` · в кадре ${perspFitSaved}%` : ''} (приоритет над единым масштабом)`
                  : 'не настроена — работает единый масштаб'}
              </span>
            </div>
            <div style={{ marginTop:4, fontSize: 10, color:'var(--dl-fg, var(--text))', opacity:0.7, lineHeight:1.45 }}>
              Если камера стоит сбоку под углом, сверху и снизу кадра сантиметры выглядят по-разному.
              Возьмите четыре кадра на разных высотах штанги и ткните в штангу на каждом: три точки
              дали бы точное, но непроверяемое решение, а четвёртая показывает, сходятся ли тапы.
            </div>
            <div style={{ display:'flex', gap:6, flexWrap:'wrap', alignItems:'center', marginTop:6 }}>
              <label data-lift="persp-file" aria-label="Видео для трёх кадров перспективы" style={{ display:'inline-flex', alignItems:'center', minHeight:44, padding:'10px 14px', borderRadius:10, border:'1px solid var(--dl-accent-line, var(--accent-line))', background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', color:'var(--dl-accent, var(--accent))', fontSize:12, fontWeight:700, cursor:'pointer' }}>
                🎞 {perspFile ? 'Видео выбрано' : 'Выбрать видео'}
                <input type="file" accept="video/*" aria-label="Видео подхода для перспективы" style={{ display:'none' }} onChange={(e)=>{
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  setPerspFile(f);
                  setPerspPreview(null);
                  setPerspRows((rows) => rows.map((r, i) => ({
                    ...r,
                    timeSec: perspSuggestedTimes?.[i] ?? r.timeSec,
                    frame: null, tap: null,
                  })));
                  setPerspMsg('Видео выбрано. Время подставлено (5/35/65/95% трека) — можно менять.');
                }} />
              </label>
              <button type="button" data-lift="persp-mirror" aria-pressed={perspMirror} aria-label="Съёмка с зеркалом по горизонтали (перспектива)" onClick={()=>setPerspMirror(v => !v)} style={{ minHeight:44, padding:'8px 12px', borderRadius:8, cursor:'pointer', border: perspMirror ? '1px solid var(--dl-accent, var(--accent))' : '1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', background: perspMirror ? 'var(--dl-accent-soft, var(--accent-dim))' : 'transparent', color: perspMirror ? 'var(--dl-accent, var(--accent))' : DIM, fontSize:11 }}>⇄ зеркало X</button>
              <button type="button" data-lift="persp-reset" aria-label="Сбросить кадры и точки перспективы" onClick={()=>{
                setPerspRows([
                  { timeSec: '', frame: null, tap: null },
                  { timeSec: '', frame: null, tap: null },
                  { timeSec: '', frame: null, tap: null },
                  { timeSec: '', frame: null, tap: null },
                ]);
                setPerspMsg('Кадры и точки сброшены.');
              }} style={{ minHeight:44, padding:'8px 12px', borderRadius:8, cursor:'pointer', background:'transparent', color:'var(--dl-fg, var(--text))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', fontSize:11 }}>↺ Сбросить</button>
              {curPersp && (
                <button type="button" data-lift="persp-clear" aria-label="Удалить перспективную калибровку" onClick={()=>{
                  setVideoPersp((s) => { const next = { ...s }; delete next[lift]; return next; });
                  setPerspMsg('Перспектива удалена — снова работает единый масштаб.');
                }} style={{ minHeight:44, padding:'8px 12px', borderRadius:8, cursor:'pointer', background:'transparent', color:'var(--dl-danger, var(--danger))', border:'1px solid rgba(248,113,113,0.3)', fontSize:11 }}>🗑 Удалить</button>
              )}
            </div>
            {/* Один <video> на сессию: и просмотр, и все четыре кадра (без повторных декодирований). */}
            {perspUrl ? (
              <div style={{ marginTop:6 }}>
                <video
                  ref={perspVideoRef}
                  data-lift="persp-player"
                  aria-label="Мини-плеер: поставьте нужный момент и возьмите кадр кнопкой ⤓ у точки"
                  src={perspUrl}
                  controls
                  playsInline
                  preload="auto"
                  style={{ width:'100%', maxHeight:200, borderRadius:8, background:'#000', display:'block' }}
                />
                <div style={{ marginTop:4, fontSize: 10, color:DIM, lineHeight:1.45 }}>
                  Поставьте момент в плеере и нажмите ⤓ у нужной точки — время и кадр подставятся сами.
                  Точное время можно ввести и вручную, кнопка 📷 берёт кадр по нему.
                </div>
              </div>
            ) : perspFile ? (
              <div data-lift="persp-player-unavailable" style={{ marginTop:6, fontSize: 10, color:'var(--dl-warn, var(--warning))', lineHeight:1.45 }}>
                Мини-плеер недоступен в этом WebView — работайте по времени кадра (поле «время в видео»).
              </div>
            ) : null}
            {perspRows.map((row, i) => (
              <div key={i} style={{ marginTop:6, padding:6, borderRadius:8, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-accent-soft, var(--accent-dim))' }}>
                <div style={{ display:'flex', gap:6, alignItems:'center', flexWrap:'wrap' }}>
                  <span style={{ fontSize:10, fontWeight:700, color:'var(--dl-accent, var(--accent))' }}>Точка {i + 1}</span>
                  <label style={{ fontSize:10, color:DIM }}>время в видео, с
                    <input
                      data-lift={`persp-time-${i}`}
                      aria-label={`Время кадра ${i + 1} в видео, секунды`}
                      type="number" step="0.05" min="0" max="600"
                      value={row.timeSec}
                      placeholder={perspSuggestedTimes?.[i] ?? '0.30'}
                      onChange={(e)=>{
                        const v = e.target.value;
                        setPerspRows((rows) => rows.map((r, j) => (j === i ? { ...r, timeSec: v, tap: null } : r)));
                        setPerspPreview(null);
                        // Введённое время сразу показываем в плеере: кадр, который возьмём, видно глазами.
                        const t = Number.parseFloat(v);
                        if (Number.isFinite(t) && t >= 0 && perspVideoRef.current) {
                          try { perspVideoRef.current.currentTime = t; } catch { /* плеер ещё не готов */ }
                        }
                      }}
                      style={{ width:82, minHeight:44, marginLeft:4, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', color:'var(--dl-fg, var(--text))', borderRadius:8, padding:'10px 8px', fontSize:12 }}
                    />
                  </label>
                  <button type="button"
                    data-lift={`persp-grab-${i}`}
                    aria-label={`Взять кадр ${i + 1} на указанном времени`}
                    aria-disabled={!perspFile || !Number.isFinite(parseFloat(row.timeSec))}
                    onClick={async ()=>{
                      const t = parseFloat(row.timeSec);
                      if (!perspFile) { setPerspMsg('Сначала выберите видео.'); return; }
                      if (!Number.isFinite(t) || t < 0) { setPerspMsg('Укажите время кадра в секундах.'); return; }
                      await capturePerspFrame(i, t);
                    }}
                    style={{ minHeight:44, padding:'8px 12px', borderRadius:8, cursor:(perspFile && Number.isFinite(parseFloat(row.timeSec))) ? 'pointer' : 'default', background:'var(--dl-accent-soft, var(--accent-dim))', color:'var(--dl-accent, var(--accent))', border:'1px solid var(--dl-accent-line, var(--accent-line))', fontSize:11, fontWeight:700, opacity:(perspFile && Number.isFinite(parseFloat(row.timeSec))) ? 1 : 0.55 }}
                  >📷 Кадр</button>
                  <button type="button"
                    data-lift={`persp-grab-player-${i}`}
                    aria-label={`Взять кадр ${i + 1} на текущем времени плеера`}
                    aria-disabled={!perspFile}
                    onClick={async ()=>{
                      if (!perspFile) { setPerspMsg('Сначала выберите видео.'); return; }
                      const t = perspVideoRef.current?.currentTime;
                      if (typeof t !== 'number' || !Number.isFinite(t) || t < 0) {
                        setPerspMsg('Мини-плеер не готов: включите видео и поставьте нужный момент.');
                        return;
                      }
                      await capturePerspFrame(i, t);
                    }}
                    style={{ minHeight:44, minWidth:44, padding:'8px 10px', borderRadius:8, cursor:perspFile ? 'pointer' : 'default', background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', color:'var(--dl-accent, var(--accent))', border:'1px solid var(--dl-accent-soft, var(--accent-dim))', fontSize:12, fontWeight:700, opacity:perspFile ? 1 : 0.55 }}
                  >⤓</button>
                  {row.tap && <span style={{ fontSize: 10, color:'var(--dl-ok, var(--success))', fontWeight:700 }}>✓ отмечено</span>}
                </div>
                {row.frame && (
                  <div
                    data-lift={`persp-frame-${i}`}
                    role="button"
                    tabIndex={0}
                    aria-label={`Кадр ${i + 1}: ткните в штангу`}
                    onClick={(e)=>onPerspTap(i, e)}
                    style={{ position:'relative', marginTop:6, borderRadius:8, overflow:'hidden', border:'1px solid var(--dl-accent-soft, var(--accent-dim))', cursor:'crosshair', lineHeight:0 }}
                  >
                    <img src={row.frame.dataUrl} alt={`Кадр ${i + 1} для перспективы`} style={{ width:'100%', display:'block' }} draggable={false} />
                    {row.tap && (
                      <span style={{ position:'absolute', left:`${((row.tap.videoX / Math.max(1, row.frame.width)) * 100).toFixed(2)}%`, top:`${((row.tap.videoY / Math.max(1, row.frame.height)) * 100).toFixed(2)}%`, transform:'translate(-50%,-50%)', width:14, height:14, borderRadius:7, background:'var(--dl-accent, var(--accent))', border:'2px solid #0b0f14', boxShadow:'0 0 0 1px rgba(255,255,255,0.35)' }} />
                    )}
                  </div>
                )}
              </div>
            ))}
            {perspCandidate && (() => {
              const ys = perspCandidate.anchors.map((a) => a.trackY);
              const lo = perspectiveLocalScale(perspCandidate, Math.min(...ys));
              const hi = perspectiveLocalScale(perspCandidate, Math.max(...ys));
              const skew = perspectiveSkewPct(perspCandidate) ?? 0;
              return (
                <div style={{ marginTop:6, display:'flex', gap:8, flexWrap:'wrap', alignItems:'center' }}>
                  <span role="status" style={{ fontSize:10, color:'var(--dl-muted, var(--text-muted))' }}>
                    Масштаб снизу {lo.toFixed(2)} px/см → сверху {hi.toFixed(2)} px/см (разброс {skew}%) · невязка {perspCandidate.fitPx} px
                    {perspCandidateFit != null ? ` · в кадре ${perspCandidateFit}%` : ''}
                  </span>
                  {skew > 60 && <span style={{ fontSize: 10, color:'var(--dl-warn, var(--warning))' }}>⚠ разброс слишком большой — проверьте, что точки взяты на разных высотах</span>}
                  <button type="button" data-lift="persp-save" aria-label="Сохранить перспективную калибровку" onClick={()=>{
                    // Размер кадра запоминаем: по нему потом проверяется попадание в кадр без нового кадра.
                    const dims = perspRows.find((r) => r.frame)?.frame ?? null;
                    const saved = dims ? { ...perspCandidate, frameW: dims.width, frameH: dims.height } : perspCandidate;
                    setVideoPersp((s) => ({ ...s, [lift]: saved }));
                    setPerspMsg(`Перспектива сохранена: разброс масштаба ${skew}%, невязка ${perspCandidate.fitPx} px. «Видео с траекторией» нарисует линию с учётом перспективы.`);
                  }} style={{ minHeight:44, padding:'8px 12px', borderRadius:8, cursor:'pointer', background:'var(--dl-ok-soft, var(--success-dim))', color:'var(--dl-ok, var(--success))', border:'1px solid var(--dl-accent-line, var(--accent-line))', fontSize:11, fontWeight:700 }}>💾 Сохранить перспективу</button>
                </div>
              );
            })()}
            {/* Проверка линии на кадре: до этого попадание в гриф видно было только после записи видео. */}
            {(perspCandidate || curPersp) && perspRows.some((r) => r.frame) && (
              <div style={{ marginTop:6, display:'flex', gap:6, flexWrap:'wrap', alignItems:'center' }}>
                <span style={{ fontSize: 10, color:DIM }}>👁 Проверить на кадре:</span>
                {perspRows.map((r, i) => (r.frame ? (
                  <button type="button"
                    key={i}
                    data-lift={`persp-preview-tab-${i}`}
                    aria-pressed={perspPreview?.idx === i}
                    aria-label={`Показать линию на кадре ${i + 1}`}
                    onClick={()=>{ void showPerspPreview(i); }}
                    style={{ minHeight:44, padding:'8px 12px', borderRadius:8, cursor:'pointer', border: perspPreview?.idx === i ? '1px solid var(--dl-accent, var(--accent))' : '1px solid var(--dl-accent-soft, var(--accent-dim))', background: perspPreview?.idx === i ? 'var(--dl-accent-soft, var(--accent-dim))' : 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', color:'var(--dl-accent, var(--accent))', fontSize:11, fontWeight:700 }}
                  >кадр {i + 1}</button>
                ) : null))}
              </div>
            )}
            {perspPreview && (
              <div data-lift="persp-preview-img" style={{ marginTop:6, borderRadius:8, overflow:'hidden', border:'1px solid var(--dl-accent-line, var(--accent-line))', lineHeight:0 }}>
                <img src={perspPreview.url} alt={`Предпросмотр перспективы на кадре ${perspPreview.idx + 1}`} style={{ width:'100%', display:'block' }} draggable={false} />
              </div>
            )}
            {!perspCandidate && (
              <div style={{ marginTop:5, fontSize: 10, color:DIM, lineHeight:1.4 }}>
                {!kinoveaResult
                  ? 'Нужны точки трека: сначала разберите CSV.'
                  : `Заполнено ${perspRows.filter((r) => r.tap && Number.isFinite(parseFloat(r.timeSec))).length} из 4 точек${perspRows.some((r) => r.tap) ? ' — кадры должны быть на разных высотах штанги, иначе проектив не проверить' : ''}.`}
              </div>
            )}
            {perspMsg && <div data-lift="persp-msg" role="status" style={{ marginTop:5, fontSize:10, color:'var(--dl-accent, var(--accent))', lineHeight:1.45 }}>{perspMsg}</div>}
          </div>
          {/* Качество съёмки: без метаданных vmax/xLoop нельзя сравнивать между сессиями. */}
          <div data-lift="capture-quality" style={{ marginTop:8, padding:8, borderRadius:8, background:'rgba(148,163,184,0.05)', border:'1px solid rgba(148,163,184,0.18)' }}>
            <div style={{ fontSize:10, fontWeight:800, color:'var(--dl-muted, var(--text-muted))' }}>🎥 Качество съёмки</div>
            <div style={{ display:'flex', gap:6, flexWrap:'wrap', alignItems:'center', marginTop:6 }}>
              <label style={{ fontSize:10, color:DIM }}>Высота, м
                <input data-lift="capture-height" aria-label="Высота камеры, м" type="number" step="0.1" min="0" value={capture.heightM} onChange={e=> setCapture(c=>({ ...c, heightM: e.target.value }))} placeholder="1.2" style={{ width:64, marginLeft:4, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', color:'var(--dl-fg, var(--text))', borderRadius:6, padding:'4px 6px', fontSize:11 }} />
              </label>
              <label style={{ fontSize:10, color:DIM }}>Дистанция, м
                <input data-lift="capture-dist" aria-label="Дистанция до штанги, м" type="number" step="0.1" min="0" value={capture.distM} onChange={e=> setCapture(c=>({ ...c, distM: e.target.value }))} placeholder="3" style={{ width:64, marginLeft:4, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', color:'var(--dl-fg, var(--text))', borderRadius:6, padding:'4px 6px', fontSize:11 }} />
              </label>
            </div>
            <div style={{ display:'flex', gap:4, flexWrap:'wrap', marginTop:6 }}>
              {(['left','right','front'] as const).map(s=>{
                const on = capture.side === s;
                const ru = s === 'left' ? 'слева' : s === 'right' ? 'справа' : 'фронт';
                return <button type="button" key={s} data-lift={`capture-side-${s}`} aria-pressed={on} onClick={()=> setCapture(c=>({ ...c, side: on ? '' : s }))} style={{ minHeight:44, padding:'8px 12px', borderRadius:8, cursor:'pointer', border: on ? '1px solid var(--dl-muted, var(--text-muted))' : '1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', background: on ? 'rgba(148,163,184,0.2)' : 'transparent', color: on ? 'var(--dl-muted, var(--text-muted))' : DIM, fontSize:11 }}>{ru}</button>;
              })}
              {(['phone','kinovea','enode'] as const).map(d=>{
                const on = capture.device === d;
                const ru = d === 'phone' ? 'телефон' : d === 'kinovea' ? 'Kinovea' : 'Enode';
                return <button type="button" key={d} data-lift={`capture-device-${d}`} aria-pressed={on} onClick={()=> setCapture(c=>({ ...c, device: on ? '' : d }))} style={{ minHeight:44, padding:'8px 12px', borderRadius:8, cursor:'pointer', border: on ? '1px solid var(--dl-muted, var(--text-muted))' : '1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', background: on ? 'rgba(148,163,184,0.2)' : 'transparent', color: on ? 'var(--dl-muted, var(--text-muted))' : DIM, fontSize:11 }}>{ru}</button>;
              })}
            </div>
            <div role="status" style={{ marginTop:6, fontSize:10, lineHeight:1.4, color: captureQuality.flag === 'ok' ? 'var(--dl-ok, var(--success))' : captureQuality.flag === 'rough' ? 'var(--dl-warn, var(--warning))' : 'var(--dl-muted, var(--text-muted))' }}>
              {captureQuality.flag === 'ok' ? '✓ ' : captureQuality.flag === 'rough' ? '⚠ ' : 'ℹ '}
              {captureQuality.reason}
            </div>
            {/* Ракурс по замеру: только измеримые сигналы, без догадки «спереди/сбоку». */}
            <div data-lift="angle-check" style={{ marginTop:8, paddingTop:6, borderTop:'1px solid rgba(148,163,184,0.18)' }}>
              <div style={{ fontSize:10, fontWeight:800, color:'var(--dl-muted, var(--text-muted))' }}>📐 Ракурс по замеру</div>
              <div role="status" style={{ marginTop:4, fontSize:10, lineHeight:1.4, color: angleCheck?.flag === 'ok' ? 'var(--dl-ok, var(--success))' : angleCheck && angleCheck.flag !== 'unknown' ? 'var(--dl-warn, var(--warning))' : 'var(--dl-muted, var(--text-muted))' }}>
                {!angleCheck
                  ? 'ℹ Разберите CSV-трек — геометрию съёмки проверим по самому замеру.'
                  : `${angleCheck.flag === 'ok' ? '✓ ' : angleCheck.flag === 'unknown' ? 'ℹ ' : '⚠ '}${angleCheck.reason}`}
              </div>
              {angleCheck && (angleCheck.driftPct != null || angleCheck.skewPct != null) && (
                <div style={{ marginTop:4, display:'flex', gap:10, flexWrap:'wrap', fontSize: 10, color:DIM }}>
                  {angleCheck.driftPct != null && <span data-lift="angle-drift">{angleCheck.basis === 'front' ? 'боковой уход' : 'горизонтальный ход'}: {angleCheck.driftPct}% хода</span>}
                  {angleCheck.skewPct != null && <span data-lift="angle-skew">разброс масштаба по высоте: {angleCheck.skewPct}%</span>}
                  <span data-lift="angle-basis">ракурс: {angleCheck.basis === 'side' ? 'сбоку' : angleCheck.basis === 'front' ? 'спереди' : 'не указан'}{angleCheck.azimuthKnown ? ' (измерено)' : ''}</span>
                  {angleCheck.azimuthDeg != null && <span data-lift="angle-azimuth">по эталону: камера {angleCheck.azimuthDeg}°</span>}
                </div>
              )}
              {/*
                Параметры съёмки и замер — разные проверки, и они могут разойтись.
                Без этой строки «✓ геометрия в допуске» читается как «всё хорошо»,
                хотя ниже тот же блок говорит об отклонении. Замер по данным не
                отменяет параметры, но и молчать о расхождении нельзя.
              */}
              {captureQuality.flag === 'ok' && angleCheck && angleCheck.flag !== 'ok' && angleCheck.flag !== 'unknown' && (
                <div data-lift="angle-vs-meta" style={{ marginTop:4, fontSize: 10, lineHeight:1.4, color:DIM }}>
                  ℹ Параметры съёмки в допуске, но по самому замеру есть отклонение — смотрите строку выше:
                  это либо техника, либо камера стоит не так, как указано в параметрах.
                </div>
              )}
              {/*
                Параметры съёмки и замер — разные проверки, и они могут спорить
                о ракурсе: бейдж качества судит по параметрам, вердикт ракурса —
                по замеру. Тогда экран показывает противоположные фразы, и
                пользователь верит зелёной. Спор называется и чинится одним тапом.
              */}
              {sideConflict && (
                <div data-lift="ref-vs-meta" role="alert" style={{ marginTop:6, padding:'6px 8px', borderRadius:8, background:'rgba(251,191,36,0.08)', border:'1px solid rgba(251,191,36,0.28)', fontSize: 10, lineHeight:1.45, color:'var(--dl-warn, var(--warning))' }}>
                  <div style={{ fontWeight:700 }}>⚠ Ракурс в параметрах не совпадает с замером</div>
                  <div style={{ marginTop:3, color:'var(--dl-muted, var(--text-muted))' }}>{sideConflict.text}</div>
                  <div style={{ display:'flex', gap:6, flexWrap:'wrap', marginTop:6 }}>
                    {sideConflict.kind === 'meta-front-measured-side' ? (
                      <>
                        <button type="button" data-lift="ref-vs-meta-fix-left" aria-label="Указать в параметрах съёмку слева" onClick={()=> setCapture(c=>({ ...c, side:'left' }))} style={{ minHeight:44, padding:'6px 12px', borderRadius:8, cursor:'pointer', background:'rgba(251,191,36,0.14)', color:'var(--dl-warn, var(--warning))', border:'1px solid rgba(251,191,36,0.35)', fontWeight:700, fontSize:11 }}>⇦ снимал слева</button>
                        <button type="button" data-lift="ref-vs-meta-fix-right" aria-label="Указать в параметрах съёмку справа" onClick={()=> setCapture(c=>({ ...c, side:'right' }))} style={{ minHeight:44, padding:'6px 12px', borderRadius:8, cursor:'pointer', background:'rgba(251,191,36,0.14)', color:'var(--dl-warn, var(--warning))', border:'1px solid rgba(251,191,36,0.35)', fontWeight:700, fontSize:11 }}>⇨ снимал справа</button>
                      </>
                    ) : (
                      <button type="button" data-lift="ref-vs-meta-fix-front" aria-label="Поставить в параметрах вид спереди" onClick={()=> setCapture(c=>({ ...c, side:'front' }))} style={{ minHeight:44, padding:'6px 12px', borderRadius:8, cursor:'pointer', background:'rgba(251,191,36,0.14)', color:'var(--dl-warn, var(--warning))', border:'1px solid rgba(251,191,36,0.35)', fontWeight:700, fontSize:11 }}>⇩ снимал спереди</button>
                    )}
                  </div>
                </div>
              )}
              {/*
                Эталон в кадре: без него «спереди/сбоку» по одной траектории не
                восстановить, и вердикт честно оставляет две версии. Отрезок
                известной длины поперёк движения даёт угол через укорочение cos φ.
              */}
              <div data-lift="ref-block" style={{ marginTop:8, paddingTop:6, borderTop:'1px dashed rgba(148,163,184,0.2)' }}>
                <div style={{ fontSize:10, fontWeight:800, color:'var(--dl-muted, var(--text-muted))' }}>📏 Эталон в кадре — ракурс по замеру</div>
                <div style={{ marginTop:4, fontSize: 10, color:DIM, lineHeight:1.45 }}>
                  Отрезок известной длины, видимый <b>целиком</b>. Сначала выберите, как он лежит — от этого зависит формула,
                  и перепутать нельзя: не та ось даёт угол, обратный правде (30° прочитаются как 60° и наоборот).
                  Диск не подходит: он круглый и с любого ракурса виден одинаково.
                </div>
                {/*
                  Ось эталона — не подпись, а половина формулы: «поперёк движения»
                  даёт cos φ, «вдоль штанги» — sin φ. Значение по умолчанию —
                  та ось, которая прямо даёт cos φ.
                */}
                <div style={{ display:'flex', gap:6, flexWrap:'wrap', marginTop:6 }}>
                  <button type="button" data-lift="ref-axis-across" aria-pressed={refAxis === 'across'} aria-label="Эталон поперёк движения: в плоскости движения, виден сбоку целиком" onClick={()=> setRefAxis('across')} style={{ minHeight:44, padding:'6px 12px', borderRadius:8, cursor:'pointer', background: refAxis === 'across' ? 'var(--dl-accent-soft, var(--accent-dim))' : 'transparent', color: refAxis === 'across' ? 'var(--dl-accent, var(--accent))' : DIM, border:`1px solid ${refAxis === 'across' ? 'var(--dl-accent-line, var(--accent-line))' : 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))'}`, fontWeight:700, fontSize:11 }}>⇱ поперёк движения</button>
                  <button type="button" data-lift="ref-axis-along" aria-pressed={refAxis === 'along'} aria-label="Эталон вдоль штанги: гриф между насечками, ширина стойки" onClick={()=> setRefAxis('along')} style={{ minHeight:44, padding:'6px 12px', borderRadius:8, cursor:'pointer', background: refAxis === 'along' ? 'var(--dl-accent-soft, var(--accent-dim))' : 'transparent', color: refAxis === 'along' ? 'var(--dl-accent, var(--accent))' : DIM, border:`1px solid ${refAxis === 'along' ? 'var(--dl-accent-line, var(--accent-line))' : 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))'}`, fontSize:11 }}>⇲ вдоль штанги</button>
                </div>
                <div data-lift="ref-axis-hint" style={{ marginTop:4, fontSize: 10, color:DIM, lineHeight:1.45 }}>
                  {refAxis === 'across'
                    ? 'Поперёк движения (в плоскости пути штанги): длина скамьи, глубина стойки, расстояние между метками на полу. Видно полностью при камере сбоку и сжимается как cos φ — основная ось.'
                    : 'Вдоль штанги: гриф между насечками ≈ 131 см, ширина стойки. Сбоку такой отрезок смотрит в объектив и почти не виден — он растёт как sin φ: годится как контроль ракурса, но не как основной эталон.'}
                </div>
                {/*
                  Сторона камеры по кадру. Длина отрезка сторону не даёт, а порядок
                  концов — даёт, поэтому нужен ровно один пользовательский бит
                  «какой конец у головы» и честный бит «кадр зеркальный». Оба
                  хранятся: без них порядок тапов ничего не доказывает.
                */}
                <div style={{ display:'flex', gap:6, flexWrap:'wrap', alignItems:'center', marginTop:6 }}>
                  <button type="button"
                    data-lift="ref-head-first"
                    aria-pressed={refHeadFirst}
                    aria-label={lift === 'bench' ? 'Первый тап — конец эталона у головы' : 'Первый тап — передний конец эталона'}
                    onClick={()=> { setRefHeadFirst((v)=> !v); setRefMsg(null); }}
                    style={{ minHeight:44, padding:'6px 12px', borderRadius:8, cursor:'pointer', background: refHeadFirst ? 'var(--dl-accent-soft, var(--accent-dim))' : 'transparent', color: refHeadFirst ? 'var(--dl-accent, var(--accent))' : DIM, border:`1px solid ${refHeadFirst ? 'var(--dl-accent-line, var(--accent-line))' : 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))'}`, fontWeight:700, fontSize:11 }}
                  >{refHeadFirst
                    ? (lift === 'bench' ? '1-й тап — у головы' : '1-й тап — вперёд')
                    : (lift === 'bench' ? '1-й тап — у ног' : '1-й тап — назад')}</button>
                  <button type="button"
                    data-lift="ref-mirror"
                    aria-pressed={refMirror}
                    aria-label="Кадр записан зеркально (селфи-камера)"
                    onClick={()=> { setRefMirror((v)=> !v); setRefMsg(null); }}
                    style={{ minHeight:44, padding:'6px 12px', borderRadius:8, cursor:'pointer', background: refMirror ? 'var(--dl-accent-soft, var(--accent-dim))' : 'transparent', color: refMirror ? 'var(--dl-accent, var(--accent))' : DIM, border:`1px solid ${refMirror ? 'var(--dl-accent-line, var(--accent-line))' : 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))'}`, fontSize:11 }}
                  >🪞 зеркальный кадр</button>
                  <span style={{ fontSize: 10, color:DIM, flex:'1 1 180px', lineHeight:1.45 }}>
                    Порядок концов поперёк движения — это и есть замер стороны камеры. Два бита, а не догадка.
                  </span>
                </div>
                {refSide && refTaps.length >= 2 && (
                  <div
                    data-lift="ref-side"
                    role="status"
                    style={{ marginTop:6, fontSize:10, lineHeight:1.45, color: refSide.side === 'unknown' ? DIM : 'var(--dl-ok, var(--success))' }}
                  >
                    <b>{refSide.side === 'unknown' ? 'Сторона не читается по кадру' : `Сторона по кадру: ${refSide.side === 'left' ? 'слева' : 'справа'}`}</b>
                    {' — '}{refSide.text}
                  </div>
                )}
                {sideFrameConflict && (
                  <div data-lift="ref-side-conflict" role="alert" style={{ marginTop:6, padding:'6px 8px', borderRadius:8, background:'rgba(251,191,36,0.08)', border:'1px solid rgba(251,191,36,0.28)', fontSize: 10, lineHeight:1.45, color:'var(--dl-warn, var(--warning))' }}>
                    <div style={{ fontWeight:700 }}>⚠ Параметры съёмки спорят с кадром</div>
                    <div style={{ marginTop:3, color:'var(--dl-muted, var(--text-muted))' }}>
                      {sideFrameConflict.text}
                      {' '}Направление ухода считается по кадру: у стороны из параметров нет ничего, кроме вашего слова.
                    </div>
                    <button type="button"
                      data-lift="ref-side-apply"
                      aria-label="Поставить сторону камеры по кадру в параметры"
                      onClick={()=> { setCapture((c)=> ({ ...c, side: sideFrameConflict.measuredSide })); setRefMsg(`Сторона в параметрах выставлена по кадру: ${sideFrameConflict.measuredSide === 'left' ? 'слева' : 'справа'}.`); }}
                      style={{ marginTop:6, minHeight:44, padding:'6px 12px', borderRadius:8, cursor:'pointer', background:'rgba(251,191,36,0.14)', color:'var(--dl-warn, var(--warning))', border:'1px solid rgba(251,191,36,0.35)', fontWeight:700, fontSize:11 }}
                    >⇦ поставить по кадру</button>
                  </div>
                )}
                {/* Контроль вторым эталоном. Один замер нельзя проверить: любая ошибка
                    разметки (не та ось, отрезок не в плоскости) выглядит как правдоподобный
                    угол. Второй отрезок на другой оси даёт sin φ там, где первый дал cos φ,
                    и вместе они обязаны дать единицу — это и есть проверка. */}
                <div style={{ display:'flex', gap:6, flexWrap:'wrap', alignItems:'center', marginTop:6 }}>
                  <button type="button"
                    data-lift="ref-cross-toggle"
                    aria-pressed={refCrossOn}
                    aria-label="Сверить ракурс вторым эталоном на другой оси"
                    onClick={()=> { setRefCrossOn((v)=> !v); setRefAltTaps([]); }}
                    style={{ minHeight:44, padding:'6px 12px', borderRadius:8, cursor:'pointer', background: refCrossOn ? 'rgba(250,204,21,0.14)' : 'transparent', color: refCrossOn ? '#facc15' : DIM, border:`1px solid ${refCrossOn ? 'rgba(250,204,21,0.4)' : 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))'}`, fontWeight:700, fontSize:11 }}
                  >⇄ Контроль вторым эталоном</button>
                  {refCrossOn && (
                    <span data-lift="ref-cross-help" style={{ fontSize: 10, color:DIM, flex:'1 1 160px', lineHeight:1.45 }}>
                      Второй отрезок — на <b>другой</b> оси ({refAltAxis === 'along' ? 'вдоль штанги: гриф между насечками ≈ 131 см' : 'поперёк движения: длина скамьи'}).
                      Один даёт cos φ, другой sin φ: если оба размечены верно, cos² + sin² = 1.
                    </span>
                  )}
                </div>
                <div style={{ display:'flex', gap:6, flexWrap:'wrap', alignItems:'flex-end', marginTop:6 }}>
                  <label style={{ fontSize: 10, color:DIM, display:'flex', flexDirection:'column', gap:2 }}>длина эталона, см
                    <input
                      data-lift="ref-length"
                      type="number"
                      inputMode="decimal"
                      min={1}
                      max={500}
                      placeholder={refAxis === 'along' ? '131' : '120'}
                      value={refLength}
                      onChange={(e)=> setRefLength(e.target.value.replace(/[^0-9.,]/g, '').slice(0, 6))}
                      style={{ width:84, minHeight:32, padding:'6px 8px', borderRadius:8, background:'rgba(0,0,0,0.35)', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', color:'var(--dl-fg, var(--text))', fontSize:11 }}
                    />
                  </label>
                  <button type="button" data-lift="ref-grab" aria-label="Взять кадр из мини-плеера для эталона" onClick={grabRefFrame} style={{ minHeight:44, padding:'6px 12px', borderRadius:8, cursor:'pointer', background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', color:'var(--dl-accent, var(--accent))', border:'1px solid var(--dl-accent-line, var(--accent-line))', fontWeight:700, fontSize:11 }}>⤓ Кадр из плеера</button>
                  {calibFrame && (
                    <button type="button" data-lift="ref-grab-calib" aria-label="Взять кадр калибровки за основу замера ракурса" onClick={useCalibFrameAsRef} style={{ minHeight:44, padding:'6px 12px', borderRadius:8, cursor:'pointer', background:'rgba(148,163,184,0.12)', color:'var(--dl-muted, var(--text-muted))', border:'1px solid rgba(148,163,184,0.3)', fontSize:11 }}>⤓ Кадр калибровки</button>
                  )}
                  {curRefAngle && <button type="button" data-lift="ref-clear" aria-label="Убрать сохранённый замер ракурса" onClick={clearRefAngle} style={{ minHeight:44, padding:'6px 12px', borderRadius:8, cursor:'pointer', background:'transparent', color:DIM, border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', fontSize:11 }}>Убрать замер</button>}
                </div>
                {!perspFile && !calibFrame && (
                  <div data-lift="ref-no-video" style={{ marginTop:4, fontSize: 10, color:'var(--dl-warn, var(--warning))', lineHeight:1.4 }}>
                    Кадр берётся из калибровки кадра или из видео в блоке перспективы — иначе масштаб не совпадёт с треком.
                  </div>
                )}
                {refFrame && (
                  <div data-lift="ref-frame" role="button" aria-label="Кадр эталона: ткните два конца известного отрезка" onClick={onRefTap} style={{ position:'relative', marginTop:6, borderRadius:8, overflow:'hidden', border:'1px solid var(--dl-accent-line, var(--accent-line))', cursor:'crosshair', lineHeight:0 }}>
                    <img src={refFrame.dataUrl} alt="Кадр для замера ракурса по эталону" style={{ width:'100%', display:'block' }} draggable={false} />
                    {refTaps.map((t, i) => (
                      <span key={i} data-lift={`ref-tap-${i}`} style={{ position:'absolute', left:`${((t.videoX / Math.max(1, refFrame.width)) * 100).toFixed(2)}%`, top:`${((t.videoY / Math.max(1, refFrame.height)) * 100).toFixed(2)}%`, transform:'translate(-50%,-50%)', width:14, height:14, borderRadius:7, background: i === 0 ? 'var(--dl-accent, var(--accent))' : 'var(--dl-accent, var(--accent))', border:'2px solid #0b0f14', boxShadow:'0 0 0 1px rgba(255,255,255,0.35)' }} />
                    ))}
                    {/* Второй эталон другим цветом: видно, что это отдельный отрезок, а не те же тапы. */}
                    {refCrossOn && refAltTaps.map((t, i) => (
                      <span key={`alt-${i}`} data-lift={`ref-alt-tap-${i}`} style={{ position:'absolute', left:`${((t.videoX / Math.max(1, refFrame.width)) * 100).toFixed(2)}%`, top:`${((t.videoY / Math.max(1, refFrame.height)) * 100).toFixed(2)}%`, transform:'translate(-50%,-50%)', width:12, height:12, borderRadius:6, background: '#facc15', border:'2px solid #0b0f14' }} />
                    ))}
                  </div>
                )}
                {refFrame && refTaps.length < 2 && (
                  <div style={{ marginTop:4, fontSize: 10, color:DIM }}>
                    Ткните {refTaps.length === 0 ? 'первый' : 'второй'} конец эталона.
                  </div>
                )}
                {refCrossOn && refFrame && refTaps.length >= 2 && (
                  <div style={{ marginTop:4, fontSize: 10, color: refAltTaps.length >= 2 ? DIM : '#facc15', lineHeight:1.45 }}>
                    {refAltTaps.length >= 2
                      ? 'Второй отрезок отмечен — сверка ниже. Следующий тап начнёт его заново; чтобы перемерить первый, выключите контроль.'
                      : `Ткните ${refAltTaps.length === 0 ? 'первый' : 'второй'} конец второго эталона (${refAltAxis === 'along' ? 'вдоль штанги' : 'поперёк движения'}).`}
                  </div>
                )}
                {refCrossOn && refFrame && refTaps.length >= 2 && (
                  <div style={{ display:'flex', gap:6, flexWrap:'wrap', alignItems:'flex-end', marginTop:6 }}>
                    <label style={{ fontSize: 10, color:DIM, display:'flex', flexDirection:'column', gap:2 }}>длина 2-го эталона, см
                      <input
                        data-lift="ref-alt-length"
                        type="number"
                        inputMode="decimal"
                        min={1}
                        max={500}
                        placeholder={refAltAxis === 'along' ? '131' : '120'}
                        value={refAltLength}
                        onChange={(e)=> setRefAltLength(e.target.value.replace(/[^0-9.,]/g, '').slice(0, 6))}
                        style={{ width:84, minHeight:32, padding:'6px 8px', borderRadius:8, background:'rgba(0,0,0,0.35)', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', color:'var(--dl-fg, var(--text))', fontSize:11 }}
                      />
                    </label>
                    <span data-lift="ref-alt-state" style={{ fontSize: 10, color:DIM }}>отмечено {refAltTaps.length} из 2</span>
                    {refAltTaps.length > 0 && (
                      <button type="button" data-lift="ref-alt-clear" aria-label="Сбросить второй эталон" onClick={()=> { setRefAltTaps([]); setRefMsg(null); }} style={{ minHeight:44, padding:'6px 12px', borderRadius:8, cursor:'pointer', background:'transparent', color:DIM, border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', fontSize:11 }}>Сброс 2-го</button>
                    )}
                  </div>
                )}
                {refCross && (
                  <div
                    data-lift="ref-cross"
                    role="status"
                    style={{ marginTop:6, fontSize:10, lineHeight:1.45, color: refCross.flag === 'ok' ? 'var(--dl-ok, var(--success))' : refCross.flag === 'inconsistent' ? 'var(--dl-danger, var(--danger))' : DIM }}
                  >
                    <b>{refCross.flag === 'ok' ? '✅ Сверка осей пройдена' : refCross.flag === 'inconsistent' ? '⛔ Сверка не сошлась' : 'Сверка неполная'}</b>
                    {' — '}{refCross.text}
                  </div>
                )}
                {refCandidate && (
                  <div data-lift="ref-result" role="status" style={{ marginTop:6, fontSize:10, lineHeight:1.45, color: refCandidate.flag === 'ok' ? 'var(--dl-ok, var(--success))' : 'var(--dl-warn, var(--warning))' }}>
                    <div style={{ fontWeight:700 }}>
                      {refCandidate.flag === 'ok' ? `камера ${refCandidate.azimuthDeg}° от плоскости движения` : 'угол не измерен'}
                      {` · видно ${refCandidate.observedCm} см из ${refCandidate.expectedCm} см`}
                    </div>
                    {/*
                      Точность — часть числа, а не сноска: при коротком эталоне
                      угол гуляет, и лучше сказать это здесь, чем в отчёте.
                      Показываем точность cos φ, а не «±N°»: у нуля угол обусловлен
                      плохо, а горизонталь при этом верна в пределах процентов.
                    */}
                    {(refPrecision || refScale.source) && (
                      <div data-lift="ref-precision" style={{ marginTop:2, fontSize: 10, color: refPrecision?.coarse ? 'var(--dl-warn, var(--warning))' : DIM }}>
                        {refPrecision ? refPrecision.text : 'точность тапа не оценена.'}
                        {refScale.source && (
                          <span style={{ marginLeft:4 }}>
                            · масштаб: {refScale.source === 'persp' ? 'перспектива по высоте кадра' : 'калибровка кадра'}
                          </span>
                        )}
                      </div>
                    )}
                    <div style={{ marginTop:2, color:'var(--dl-muted, var(--text-muted))' }}>{refCandidate.reason}</div>
                    {refDrift && (
                      <div data-lift="ref-vs-saved" style={{ marginTop:4, color:'var(--dl-warn, var(--warning))' }}>⚠ {refDrift.text}</div>
                    )}
                    {refCandidate.flag === 'ok' && (
                      <button type="button" data-lift="ref-save" aria-label="Применить измеренный ракурс к вердикту" onClick={applyRefAngle} style={{ marginTop:6, minHeight:44, padding:'6px 12px', borderRadius:8, cursor:'pointer', background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', color:'var(--dl-ok, var(--success))', border:'1px solid var(--dl-accent-line, var(--accent-line))', fontWeight:700, fontSize:11 }}>💾 Применить к ракурсу</button>
                    )}
                  </div>
                )}
                {curRefAngle && (
                  <div data-lift="ref-saved" style={{ marginTop:6, fontSize: 10, color:DIM, lineHeight:1.45 }}>
                    Применён замер: камера {curRefAngle.azimuthDeg}° · эталон {curRefAngle.lengthCm} см
                    {` (${curRefAngle.axis === 'along' ? 'вдоль штанги' : 'поперёк движения'})`}
                    {curRefAngle.cosPhiRelErrPct != null ? ` · ±${curRefAngle.cosPhiRelErrPct >= 10 ? Math.round(curRefAngle.cosPhiRelErrPct) : Math.round(curRefAngle.cosPhiRelErrPct * 10) / 10}%` : ''}
                    {curRefAngle.atSec != null ? ` · кадр ${curRefAngle.atSec.toFixed(2)} с` : ''}
                    {curRefAngle.checked === 'both'
                      ? ` · ✅ подтверждён вторым эталоном (расхождение осей ${curRefAngle.crossDevPct ?? 0}%)`
                      : ' · ось не проверена вторым эталоном'}
                    {curRefAngle.side
                      ? ` · сторона по кадру: ${curRefAngle.side === 'left' ? 'слева' : 'справа'}${curRefAngle.sideMirrored ? ' (зеркальный кадр)' : ''}`
                      : ' · сторона съёмки — только из параметров'}
                    {' '}— угол идёт в вердикт ракурса и в выгрузки.
                  </div>
                )}
                {refMsg && <div data-lift="ref-msg" role="status" style={{ marginTop:4, fontSize: 10, color:'var(--dl-muted, var(--text-muted))', lineHeight:1.4 }}>{refMsg}</div>}
                {/*
                  Поправка горизонтали: камера не в плоскости движения сжимает
                  горизонталь в cos φ раз, поэтому сравнение сессий «как есть»
                  сравнивает не технику, а ракурсы. Здесь — перенос в плоскость
                  движения с явной оговоркой, что это оценка.
                */}
                {curRefAngle && xLoopFix.flag !== 'unknown' && (
                  <div
                    data-lift="ref-xloop-fix"
                    role="status"
                    style={{ marginTop:6, fontSize: 10, lineHeight:1.45, color: xLoopFix.flag === 'ok' ? 'var(--dl-ok, var(--success))' : xLoopFix.flag === 'refused' ? 'var(--dl-warn, var(--warning))' : DIM }}
                  >
                    {xLoopFix.flag === 'ok' && kinoveaResult && (
                      <b>
                        xLoop с поправкой на ракурс: {xLoopFix.correctedCm} см
                        {' '}(измерено {Math.round(kinoveaResult.xLoop * 100) / 100} см, поправка +{xLoopFix.pct}%{xLoopFix.errPct != null ? `, точность ±${xLoopFix.errPct}%` : ''})
                      </b>
                    )}
                    {xLoopFix.flag === 'ok' && <div style={{ marginTop:2, color:DIM }}>Оценка для сравнения сессий — измеренное значение в отчёте остаётся как есть.</div>}
                    {xLoopFix.flag !== 'ok' && xLoopFix.reason}
                  </div>
                )}
              </div>
            </div>
          </div>
          {/* Выдача: HTML / CSV / Поделиться (АПК-слой) */}
          <div className="dl-card lm-export">
            <div className="lm-card-title">📤 Выдача диагностики</div>
            <div style={{ display:'flex', gap:6, flexWrap:'wrap', marginTop:6 }}>
              {/*
                Модель поворота: показать, сколько горизонтали съел ракурс. Без
                измеренного угла её не построить — тогда кнопка честно отказывает,
                а не рисует растяжку «на глаз».
              */}
              <button type="button"
                data-lift="export-model"
                aria-pressed={exportModel}
                aria-label="Показать модель поворота: путь при камере в плоскости движения"
                onClick={()=>{
                  if (!exportModel && modelScaleBase == null) {
                    setShareMsg(curRefAngle
                      ? 'Модель не построить: угол по эталону вне рабочего диапазона (cos φ ≤ 0.1).'
                      : 'Модель не построить: сначала измерьте ракурс эталоном в кадре — без угла растягивать нечего.');
                    setTimeout(()=>setShareMsg(null), 4000);
                    return;
                  }
                  setExportModel(v => !v);
                }}
                style={{ ...LM_BTN_PLAIN, ...(exportModel ? { borderColor: ACCENT_LINE, background: ACCENT_SOFT, color: ACCENT } : {}) }}
              >⟲ Модель поворота</button>
              {exportModel && modelNote && (
                <span data-lift="export-model-note" style={{ flex:'1 1 200px', fontSize: 10, color:'var(--dl-ok, var(--success))', lineHeight:1.45 }}>{modelNote}</span>
              )}
              <button type="button" data-lift="export-html" aria-label="Печать отчёта диагностики" onClick={async ()=>{
                const html = buildMovementDiagnosticsHtml(diagExportInput());
                const o = await printHtmlApk(html, movementDiagnosticsFilename(lift, 'html'));
                setShareMsg(shareOutcomeLabel(o)); setTimeout(()=>setShareMsg(null), 2500);
              }} style={LM_BTN_SOFT}>🖨 HTML</button>
              <button type="button" data-lift="export-csv" aria-label="Скачать таблицу диагностики" onClick={async ()=>{
                const csv = buildMovementDiagnosticsCsv(diagExportInput());
                const o = await saveCsvApk(movementDiagnosticsFilename(lift, 'csv'), csv);
                setShareMsg(shareOutcomeLabel(o)); setTimeout(()=>setShareMsg(null), 2500);
              }} style={LM_BTN_SOFT}>📊 CSV</button>
              <button type="button" data-lift="export-svg" aria-label="Сохранить траекторию штанги в SVG" onClick={async ()=>{
                const svg = buildTrajectorySvg({
                  liftRu: LIFT_RU[lift],
                  series: kinoveaResult ? kinoveaResult.points : null,
                  firstRep: kinoveaOverlay ? kinoveaOverlay.first.points : null,
                  lastRep: kinoveaOverlay ? kinoveaOverlay.last.points : null,
                  prevRep: savedRepPoints,
                  xLoopCm: kinoveaResult ? kinoveaResult.xLoop : null,
                  vmax: kinoveaResult ? kinoveaResult.vmax : null,
                  overlayText: kinoveaOverlay ? kinoveaOverlay.text : '',
                  sessionText: sessionCompare ? sessionCompare.text : '',
                  sessionCaveat,
                  angleText: angleShortText ?? '',
                  captureQuality: captureQualityText,
                  modelXScale,
                  modelNote,
                });
                const o = await saveTextFileApk(movementDiagnosticsFilename(lift, 'svg'), svg, 'image/svg+xml;charset=utf-8');
                setShareMsg(shareOutcomeLabel(o)); setTimeout(()=>setShareMsg(null), 2500);
              }} style={LM_BTN_PLAIN}>🖼 SVG траектории</button>
              <button type="button" data-lift="export-overlay-png" aria-label="Сохранить кадр с оверлеем (PNG)" onClick={async ()=>{
                const png = await renderTrajectoryPng({
                  liftRu: LIFT_RU[lift],
                  points: kinoveaResult ? kinoveaResult.points : null,
                  firstRep: kinoveaOverlay ? kinoveaOverlay.first.points : null,
                  lastRep: kinoveaOverlay ? kinoveaOverlay.last.points : null,
                  prevRep: savedRepPoints,
                  xLoopCm: kinoveaResult ? kinoveaResult.xLoop : null,
                  vmax: kinoveaResult ? kinoveaResult.vmax : null,
                  // Тот же набор подписей, что в SVG: PNG пересылают отдельно от отчёта.
                  overlayText: kinoveaOverlay ? kinoveaOverlay.text : '',
                  sessionText: sessionCompare ? sessionCompare.text : '',
                  sessionCaveat,
                  angleText: angleShortText ?? '',
                  captureQuality: captureQualityText,
                  modelNote: modelNote ?? undefined,
                });
                if (!png) { setShareMsg('PNG недоступен: нет данных траектории или canvas не поддерживается.'); setTimeout(()=>setShareMsg(null), 3000); return; }
                const blob = dataUrlToBlob(png);
                if (!blob) { setShareMsg('Не удалось собрать PNG-файл.'); setTimeout(()=>setShareMsg(null), 3000); return; }
                const o = await saveBlobApk(movementDiagnosticsFilename(lift, 'png'), blob);
                setShareMsg(shareOutcomeLabel(o)); setTimeout(()=>setShareMsg(null), 2500);
              }} style={LM_BTN_PLAIN}>🖼 Кадр с оверлеем</button>
              <button type="button" data-lift="export-overlay-video" aria-label="Записать анимацию траектории с оверлеем" onClick={async ()=>{
                if (!canRecordTrajectory()) { setShareMsg('Запись видео не поддерживается этим браузером — используйте PNG.'); setTimeout(()=>setShareMsg(null), 3000); return; }
                setShareMsg('⏺ Записываю анимацию…');
                const blob = await recordTrajectoryWebm({
                  liftRu: LIFT_RU[lift],
                  points: kinoveaResult ? kinoveaResult.points : null,
                  prevRep: savedRepPoints,
                  xLoopCm: kinoveaResult ? kinoveaResult.xLoop : null,
                  vmax: kinoveaResult ? kinoveaResult.vmax : null,
                });
                if (!blob) { setShareMsg('Анимацию собрать не удалось (нет точек).'); setTimeout(()=>setShareMsg(null), 3000); return; }
                const o = await saveBlobApk(movementDiagnosticsFilename(lift, 'webm'), blob);
                setShareMsg(shareOutcomeLabel(o)); setTimeout(()=>setShareMsg(null), 2500);
              }} style={LM_BTN_PLAIN}>▶ Видео-оверлей</button>
              {/* Видео подхода с траекторией: берём исходный файл и пишем композит (MediaRecorder). */}
              <label data-lift="video-overlay-file" aria-label="Наложить траекторию на видео подхода" style={LM_BTN_PLAIN}>
                🎬 Видео с траекторией
                <input type="file" accept="video/*" aria-label="Видео подхода для наложения" style={{ display:'none' }} onChange={async (e)=>{
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  const pts = kinoveaResult ? kinoveaResult.points : [];
                  if (pts.length < 2) { setShareMsg('Сначала разберите CSV — без точек накладывать нечего.'); setTimeout(()=>setShareMsg(null), 3500); return; }
                  if (!canRecordTrajectory()) { setShareMsg('Запись видео не поддерживается этим браузером.'); setTimeout(()=>setShareMsg(null), 3500); return; }
                  setShareMsg(curPersp
                    ? '⏺ Пишу видео с линией по перспективе…'
                    : curCalib
                      ? '⏺ Пишу видео с линией по калибровке…'
                      : '⏺ Пишу видео с панелью траектории (без калибровки кадра)…');
                  const res = await recordVideoWithOverlay({
                    file: f,
                    liftRu: LIFT_RU[lift],
                    points: pts,
                    xLoopCm: kinoveaResult ? kinoveaResult.xLoop : null,
                    vmax: kinoveaResult ? kinoveaResult.vmax : null,
                    calibration: curCalib,
                    perspective: curPersp,
                    offsetSec: curOffset,
                    angleText: angleShortText ?? '',
                  });
                  if (!res) { setShareMsg('Не удалось: видео не декодировалось или запись недоступна (PNG остаётся).'); setTimeout(()=>setShareMsg(null), 4000); return; }
                  // Контейнер и звук называются теми, что реально получились: mp4
                  // пишется не во всех WebView, а аудиодорожку отдаёт не каждый.
                  const container = res.mime.includes('mp4') ? 'mp4' : 'webm';
                  const o = await saveBlobApk(movementDiagnosticsFilename(lift, container), res.blob);
                  setShareMsg(`${shareOutcomeLabel(o)} · ${container}${res.audio ? ', со звуком' : ', без звука (WebView не отдал аудиодорожку)'}`);
                  setTimeout(()=>setShareMsg(null), 3000);
                }} />
              </label>
              <button type="button" data-lift="share" aria-label="Поделиться диагностикой" onClick={async ()=>{
                const t = `Диагностика ${LIFT_RU[lift]}: фаза ${(PHASE_RU as Record<string,string>)[String(effectivePhase ?? '')] ?? '—'} · откл. ${issues.map(i=>ISSUE_RU[i]).join('; ') || '—'} · VBT ${vbtBest || '—'}→${vbtLast || '—'} м/с${videoNote ? ` · Видео: ${videoNote}` : ''}`;
                const o = await copyOrShareText(t, 'Диагностика движений');
                setShareMsg(shareOutcomeLabel(o)); setTimeout(()=>setShareMsg(null), 2500);
              }} style={LM_BTN_SOFT}>📤 Поделиться</button>
              {shareMsg && <span role="status" style={{ fontSize:11, color:'var(--dl-fg, var(--text))', alignSelf:'center' }}>{shareMsg}</span>}
            </div>
          </div>
        </div>}</div>

      {/* ── 7. Дневник срывы ── */}
      <div id="sec-9" style={collapsibleCard('var(--dl-warn, var(--warning))')}>
        <button type="button" onClick={()=> toggleCollapsed('sec7')} aria-expanded={!collapsed['sec7']} style={headerBtnStyle('var(--dl-warn, var(--warning))', !!collapsed['sec7'])}>
          <span style={{ display:'flex', alignItems:'center', gap:8, minWidth:0 }}>
            <span style={{ width:26, height:26, borderRadius:7, display:'flex', alignItems:'center', justifyContent:'center', background:'linear-gradient(135deg,var(--dl-warn, var(--warning)),var(--dl-warn, var(--warning)))', boxShadow:'0 2px 8px rgba(251,191,36,0.35)', fontSize:13, flexShrink:0 }}>💥</span>
            <span style={{ minWidth:0 }}>
              <span style={{ fontSize:11, fontWeight:800, color:'var(--dl-warn, var(--warning))' }}>9 · Срывы — дневник RPE≥8</span>
              <span style={{ fontSize: 10, color:'var(--dl-fg, var(--text))', opacity:0.72, display:'block', marginTop:1 }}>Авто-детект тяжёлых подходов · подсказка слабых мышц</span>
            </span>
          </span>
          <span style={{ width:22, height:22, borderRadius:6, display:'flex', alignItems:'center', justifyContent:'center', background: collapsed['sec7'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'rgba(251,191,36,0.18)', border:`1px solid ${collapsed['sec7'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'rgba(251,191,36,0.28)'}`, color: collapsed['sec7'] ? 'rgba(255,255,255,0.5)' : 'var(--dl-warn, var(--warning))', fontSize:10, transform: collapsed['sec7'] ? 'rotate(-90deg)' : 'rotate(0deg)', transition:'transform 0.2s' }}>{collapsed['sec7'] ? '▶' : '▼'}</span>
        </button>
        {!collapsed['sec7'] && <div style={{ padding:12 }}>
        <div style={{ fontSize:11, fontWeight:800, color:'var(--dl-warn, var(--warning))', display:'none' }}>7 · Срывы (из дневника, RPE≥8)</div>
        <div style={{ fontSize:10, color:DIM, lineHeight:1.4 }}>Авто-детект тяжёлых подходов (фаза по phaseForReps, ≥6 повт. = неопределена). «Слабые мышцы → планировщик» — одним кликом.</div>
        <StickingPointAnalysisCard sessions={sessions} />
      </div>}</div>

      {/* ── 8. RIR-калибровка ── */}
      <div id="sec-10" style={collapsibleCard('var(--dl-accent, var(--accent))')}>
        <button type="button" onClick={()=> toggleCollapsed('sec8')} aria-expanded={!collapsed['sec8']} style={headerBtnStyle('var(--dl-accent, var(--accent))', !!collapsed['sec8'])}>
          <span style={{ display:'flex', alignItems:'center', gap:8, minWidth:0 }}>
            <span style={{ width:26, height:26, borderRadius:7, display:'flex', alignItems:'center', justifyContent:'center', background:'linear-gradient(135deg,var(--dl-accent, var(--accent)),var(--dl-accent, var(--accent)))', boxShadow:'0 2px 8px var(--dl-accent-line, var(--accent-line))', fontSize:13, flexShrink:0 }}>🎚️</span>
            <span style={{ minWidth:0 }}>
              <span style={{ fontSize:11, fontWeight:800, color:'var(--dl-accent, var(--accent))' }}>10 · RIR-калибровка</span>
              <span style={{ fontSize: 10, color:'var(--dl-fg, var(--text))', opacity:0.72, display:'block', marginTop:1 }}>Bias из дневника · сдвиг RIR одним кликом</span>
            </span>
          </span>
          <span style={{ width:22, height:22, borderRadius:6, display:'flex', alignItems:'center', justifyContent:'center', background: collapsed['sec8'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'var(--dl-accent-soft, var(--accent-dim))', border:`1px solid ${collapsed['sec8'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'var(--dl-accent-line, var(--accent-line))'}`, color: collapsed['sec8'] ? 'rgba(255,255,255,0.5)' : 'var(--dl-accent, var(--accent))', fontSize:10, transform: collapsed['sec8'] ? 'rotate(-90deg)' : 'rotate(0deg)', transition:'transform 0.2s' }}>{collapsed['sec8'] ? '▶' : '▼'}</span>
        </button>
        {!collapsed['sec8'] && <div style={{ padding:12 }}>
        <div style={{ fontSize:11, fontWeight:800, color:'var(--dl-accent, var(--accent))', display:'none' }}>8 · RIR-калибровка (bias из дневника)</div>
        <div style={{ fontSize:10, color:DIM, lineHeight:1.4 }}>Насколько вы пере-/недооцениваете RIR. «Применить калибровку к плану» — сдвиг RIR одним кликом.</div>
        <RIRCalibrationCard />
      </div>}</div>

      {/* ── 11. Коррекция мезоцикла. Блок есть ВСЕГДА: он есть в навигации,
              и раньше без profile кнопка «11 Мезо» вела в пустоту. ── */}
      <div id="sec-11" style={collapsibleCard('var(--dl-accent, var(--accent))')}>
          <button type="button" onClick={()=> toggleCollapsed('sec9')} aria-expanded={!collapsed['sec9']} style={headerBtnStyle('var(--dl-accent, var(--accent))', !!collapsed['sec9'])}>
            <span style={{ display:'flex', alignItems:'center', gap:8, minWidth:0 }}>
              <span style={{ width:26, height:26, borderRadius:7, display:'flex', alignItems:'center', justifyContent:'center', background:'linear-gradient(135deg,var(--dl-accent, var(--accent)),var(--dl-accent, var(--accent)))', boxShadow:'0 2px 8px var(--dl-accent-line, var(--accent-line))', fontSize:13, flexShrink:0 }}>🔄</span>
              <span style={{ minWidth:0 }}>
                <span style={{ fontSize:11, fontWeight:800, color:'var(--dl-accent, var(--accent))' }}>11 · Коррекция мезоцикла</span>
                <span style={{ fontSize: 10, color:'var(--dl-fg, var(--text))', opacity:0.72, display:'block', marginTop:1 }}>ACWR · монотонность · готовность · объём/RIR/делод</span>
              </span>
            </span>
            <span style={{ width:22, height:22, borderRadius:6, display:'flex', alignItems:'center', justifyContent:'center', background: collapsed['sec9'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'var(--dl-accent-soft, var(--accent-dim))', border:`1px solid ${collapsed['sec9'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'var(--dl-accent-line, var(--accent-line))'}`, color: collapsed['sec9'] ? 'rgba(255,255,255,0.5)' : 'var(--dl-accent, var(--accent))', fontSize:10, transform: collapsed['sec9'] ? 'rotate(-90deg)' : 'rotate(0deg)', transition:'transform 0.2s' }}>{collapsed['sec9'] ? '▶' : '▼'}</span>
          </button>
          {!collapsed['sec9'] && <div style={{ padding:12 }}>
          <div style={{ fontSize:11, fontWeight:800, color:'var(--dl-accent, var(--accent))', display:'none' }}>11 · Коррекция мезоцикла (объём/RIR/делод)</div>
          <div style={{ fontSize:10, color:DIM, lineHeight:1.4 }}>По ACWR, монотонности, готовности и дневнику — рекомендованный объём, RIR и частота делода. «Применить» меняет объём и RIR в планировщике (ББ и ПЛ).</div>
          {currentVolume <= 0 && (
            <div style={{ marginTop:6, padding:7, borderRadius:8, background:'rgba(251,191,36,0.08)', border:'1px solid rgba(251,191,36,0.22)', fontSize:10, color:'var(--dl-warn, var(--warning))', lineHeight:1.4 }}>
              ⚠ За последние 7 дней нет записанных сетов — объём и RIR берутся по умолчанию. Заполните дневник, чтобы коррекция была по вашим данным.
            </div>
          )}
          <MesoCorrectionCard
            profile={profile as TrainingProfile}
            acwr={acwr}
            monotony={monotony}
            avgReadiness={readinessRecovery}
            mesoWeeks={mesoWeeks}
            missedSessions={missedSessions}
            exercises={exercises}
            currentVolume={currentVolume}
            currentRir={currentRir}
          />
        </div>}</div>
      {/* ── 12. Остальные лимитирующие — ПОЛНЫЙ СПИСОК для выбранного движения ── */}
      <div id="sec-12" style={collapsibleCard('var(--dl-accent, var(--accent))')}>
        <button type="button" onClick={()=> toggleCollapsed('sec10')} aria-expanded={!collapsed['sec10']} style={headerBtnStyle('var(--dl-accent, var(--accent))', !!collapsed['sec10'])}>
          <span style={{ display:'flex', alignItems:'center', gap:8, minWidth:0 }}>
            <span style={{ width:26, height:26, borderRadius:7, display:'flex', alignItems:'center', justifyContent:'center', background:'linear-gradient(135deg,var(--dl-accent, var(--accent)),var(--dl-accent, var(--accent)))', boxShadow:'0 2px 8px var(--dl-accent-line, var(--accent-line))', fontSize:13, flexShrink:0 }}>🧩</span>
            <span style={{ minWidth:0 }}>
              <span style={{ fontSize:11, fontWeight:800, color:'var(--dl-accent, var(--accent))' }}>12 · Остальные лимитирующие — {LIFT_RU[lift]}</span>
              <span style={{ fontSize: 10, color:'var(--dl-fg, var(--text))', opacity:0.72, display:'block', marginTop:1 }}>10 категорий · параметры · упражнения · дни</span>
            </span>
          </span>
          <span style={{ width:22, height:22, borderRadius:6, display:'flex', alignItems:'center', justifyContent:'center', background: collapsed['sec10'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'var(--dl-accent-soft, var(--accent-dim))', border:`1px solid ${collapsed['sec10'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'var(--dl-accent-line, var(--accent-line))'}`, color: collapsed['sec10'] ? 'rgba(255,255,255,0.5)' : 'var(--dl-accent, var(--accent))', fontSize:10, transform: collapsed['sec10'] ? 'rotate(-90deg)' : 'rotate(0deg)', transition:'transform 0.2s' }}>{collapsed['sec10'] ? '▶' : '▼'}</span>
        </button>
        {!collapsed['sec10'] && <div style={{ padding:12 }}>
        <div style={{ fontSize:11, fontWeight:800, color:'var(--dl-accent, var(--accent))', display:'none' }}>12 · Остальные лимитирующие факторы — для {LIFT_RU[lift]} (все калькуляторы)</div>
        <div style={{ fontSize:10, color:DIM, lineHeight:1.4 }}>Кроме геометрии (блок 5) — ещё 10 категорий. Каждая — как в эксперт-режиме, но прямо здесь: выберите параметр → упражнения → дни. Один клик внизу добавит и геометрию, и эти.</div>
        {LIMITER_CATEGORIES.filter(c=>c.id!=='technique_geometry').map(cat=>{
          const entries = limiterCatalog[cat.id] ?? [];
          if (entries.length===0) return null;
          const col = CATEGORY_COLOR[cat.id];
          return (
            <div key={cat.id} style={{ marginTop:10, padding:9, borderRadius:8, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:`1px solid ${LINE}` }}>
              <div style={{ fontSize:10, fontWeight:800, color:col.color }}>{cat.icon} {cat.label} · {entries.length} парам.</div>
              <div style={{ fontSize: 10, color:DIM, marginTop:2, lineHeight:1.3 }}>{cat.description}</div>
              {entries.map(({ option: opt, analysis: an })=>{
                const k=geomKey(opt);
                return (
                  <div key={opt.id} style={{ marginTop:8, padding:8, borderRadius:7, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:`1px solid ${LINE}` }}>
                    <div style={{ fontSize:10, fontWeight:700, color:'var(--dl-fg, var(--text))' }}>{opt.label}</div>
                    <div style={{ fontSize: 10, color:DIM, marginTop:2, lineHeight:1.3 }}>{opt.description}</div>
                    <div style={{ fontSize: 10, color:col.color, marginTop:3, lineHeight:1.3 }}>📋 {opt.method}</div>
                    {an.items.map((it,idx)=> <ExerciseRow key={idx} item={it} selected={!!selectedGeom[k]?.includes(it.exercise.name)} onToggle={()=>toggleGeom(opt,it.exercise.name)} onAdd={()=>addGeom(opt,[it.exercise.name])} tag={cat.icon} />)}
                    <div style={{ display:'flex', gap:6, marginTop:6, flexWrap:'wrap', alignItems:'center' }}>
                      <button type="button" onClick={()=>addGeom(opt, an.items.filter(i=>i.optimal).map(i=>i.exercise.name))} style={{ ...btn, background:col.bg, color:col.color, border:`1px solid ${ACCENT_LINE}` }}>➕ Рекомендуемое</button>
                      <button type="button" onClick={()=>addGeom(opt, an.items.map(i=>i.exercise.name))} style={{ ...btn, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', color:DIM, border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))' }}>➕ Все</button>
                      <span style={{ fontSize: 10, color:DIM }}>Дни:</span>
                      <button type="button" onClick={()=>{ setDaysGeom(cur=>{ const n={...cur}; delete n[k]; return n; }); }} style={{ minHeight:44, minWidth:44, padding:'8px 10px', borderRadius:6, cursor:'pointer', fontSize: 10, border: !daysGeom[k]?.length?`1px solid ${ACCENT}`:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', background: !daysGeom[k]?.length?col.bg:'transparent', color: !daysGeom[k]?.length?col.color:DIM }}>Авто</button>
                      {Array.from({length:Math.max(1,dayCount)},(_,i)=>i+1).map(d=> <button type="button" key={d} onClick={()=>toggleGeomDay(opt,d)} style={{ minHeight:44, minWidth:44, padding:'8px 10px', borderRadius:6, cursor:'pointer', fontSize: 10, border: daysGeom[k]?.includes(d)?`1px solid ${ACCENT}`:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', background: daysGeom[k]?.includes(d)?col.bg:'transparent', color: daysGeom[k]?.includes(d)?col.color:DIM }}>Д{d}</button>)}
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>}</div>

      {/* ── 11. День старта: попытки · разминка · нормы · относительная сила ── */}
      <div id="sec-13" style={collapsibleCard('var(--dl-warn, var(--warning))')}>
        <button type="button" onClick={()=> toggleCollapsed('secMeet')} aria-expanded={!collapsed['secMeet']} style={headerBtnStyle('var(--dl-warn, var(--warning))', !!collapsed['secMeet'])}>
          <span style={{ display:'flex', alignItems:'center', gap:8, minWidth:0 }}>
            <span style={{ width:26, height:26, borderRadius:7, display:'flex', alignItems:'center', justifyContent:'center', background:'linear-gradient(135deg,var(--dl-warn, var(--warning)),var(--dl-warn, var(--warning)))', boxShadow:'0 2px 8px rgba(245,158,11,0.35)', fontSize:13, flexShrink:0 }}>🏆</span>
            <span style={{ minWidth:0 }}>
              <span style={{ fontSize:11, fontWeight:800, color:'var(--dl-warn, var(--warning))' }}>13 · День старта{meetDate && daysToMeet != null ? ` · ${daysToMeet>=0?`через ${Math.ceil(daysToMeet/7)} нед.`:`${-daysToMeet} дн. назад`}` : ''}</span>
              <span style={{ fontSize: 10, color:'var(--dl-fg, var(--text))', opacity:0.72, display:'block', marginTop:1 }}>Попытки · разминка до стартера · DOTS/нормы</span>
            </span>
          </span>
          <span style={{ width:22, height:22, borderRadius:6, display:'flex', alignItems:'center', justifyContent:'center', background: collapsed['secMeet'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'rgba(245,158,11,0.18)', border:`1px solid ${collapsed['secMeet'] ? 'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))' : 'rgba(245,158,11,0.28)'}`, color: collapsed['secMeet'] ? 'rgba(255,255,255,0.5)' : 'var(--dl-warn, var(--warning))', fontSize:10, transform: collapsed['secMeet'] ? 'rotate(-90deg)' : 'rotate(0deg)', transition:'transform 0.2s' }}>{collapsed['secMeet'] ? '▶' : '▼'}</span>
        </button>
        {!collapsed['secMeet'] && <div style={{ padding:12 }}>
          <div style={{ fontSize:10, color:DIM, lineHeight:1.4 }}>Соревновательные попытки по стратегии (округление 2.5 кг) и лестница разминки до стартера. ПМ можно взять из консенсуса 1RM секции 6 или ввести вручную.</div>
          <div style={{ display:'flex', gap:6, flexWrap:'wrap', marginTop:8, alignItems:'center' }}>
            <label style={{ fontSize:10, color:'var(--dl-fg, var(--text))' }}>Дата старта: <input type="date" value={meetDate} onChange={e=>setMeetDate(e.target.value)} style={{ width:140, marginLeft:4, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', color:'var(--dl-fg, var(--text))', borderRadius:6, padding:'4px 6px', fontSize:11 }} /></label>
            {meetDate && daysToMeet != null && (
              <span style={{ fontSize:10, color:'var(--dl-warn, var(--warning))', fontWeight:700 }}>{daysToMeet>0?`${daysToMeet} дн. (${Math.ceil(daysToMeet/7)} нед.) до старта`:daysToMeet===0?'Старт сегодня':`${-daysToMeet} дн. после старта`}</span>
            )}
          </div>
          <div style={{ display:'flex', gap:4, flexWrap:'wrap', marginTop:6, alignItems:'center' }}>
            <span style={{ fontSize:10, color:DIM }}>Стратегия:</span>
            {(['conservative','balanced','aggressive'] as MeetStrategy[]).map(s=>{ const on=meetStrategy===s; const label = s==='conservative'?`Консервативная ${MEET_STRATEGY_PCT_LABEL[s]}`:s==='balanced'?`Сбалансированная ${MEET_STRATEGY_PCT_LABEL[s]}`:`Агрессивная ${MEET_STRATEGY_PCT_LABEL[s]}`; return <button type="button" key={s} onClick={()=>setMeetStrategy(s)} aria-pressed={on} style={{ minHeight:44, padding:'8px 10px', borderRadius:8, cursor:'pointer', fontSize:10, border: on?'1px solid var(--dl-warn, var(--warning))':'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', background: on?'rgba(245,158,11,0.15)':'transparent', color: on?'var(--dl-warn, var(--warning))':DIM, fontWeight:700 }}>{label}{on?' ✓':''}</button>; })}
          </div>
          <div style={{ display:'flex', gap:6, flexWrap:'wrap', marginTop:6, alignItems:'center' }}>
            {([['meetMaxS', 'Присед'], ['meetMaxB', 'Жим'], ['meetMaxD', 'Тяга']] as const).map(([key,label])=>(
              <label key={key} style={{ fontSize:10, color:'var(--dl-fg, var(--text))' }}>{label} ПМ: <input type="number" step="2.5" min="0" value={meetMaxState[key]} placeholder={`${label} ПМ`} onChange={e=>setMeetMax(key, e.target.value)} style={{ width:76, marginLeft:4, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-line, var(--border-subtle, rgba(255,255,255,0.12)))', color:'var(--dl-fg, var(--text))', borderRadius:6, padding:'4px 6px', fontSize:11 }} /></label>
            ))}
          </div>
          <div style={{ display:'flex', gap:6, flexWrap:'wrap', marginTop:6 }}>
            {(profile?.pmSquat ?? 0) > 0 && (profile?.pmBench ?? 0) > 0 && (profile?.pmDead ?? 0) > 0 && (
              <button type="button" onClick={()=>{ setMeetMaxS(String(profile!.pmSquat)); setMeetMaxB(String(profile!.pmBench)); setMeetMaxD(String(profile!.pmDead)); }} style={{ ...btn, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', color:'var(--dl-accent, var(--accent))', border:'1px solid var(--dl-accent-soft, var(--accent-dim))' }}>⇩ Из профиля (pmS/pmB/pmD)</button>
            )}
            {lift1rm.consensus && (lift==='squat'||lift==='bench'||lift==='deadlift'||lift==='sumo') && (
              <button type="button" onClick={()=>{ const v = String(lift1rm.consensus!.value); if (lift==='squat') setMeetMaxS(v); else if (lift==='bench') setMeetMaxB(v); else setMeetMaxD(v); }} style={{ ...btn, background:'rgba(251,191,36,0.1)', color:'var(--dl-warn, var(--warning))', border:'1px solid rgba(251,191,36,0.25)' }}>
                ⇩ Консенсус {lift1rm.consensus.value} кг → {lift==='squat'?'присед':lift==='bench'?'жим':'тяга'}
              </button>
            )}
          </div>
          {meetDate && daysToMeet!=null && daysToMeet>0 && (
            <div style={{ marginTop:6, fontSize:10, color:DIM, lineHeight:1.5 }}>
              📅 Тапер: {daysToMeet>28?'силовой блок — специализация ближе к старту':daysToMeet>14?'специализация: интенсивность ↑, объём ↓':daysToMeet>7?'интенсификация: тяжело и мало':'финальный deload: объём ↓↓, раскрытие на старте'}.
            </div>
          )}
          {meetRows.length>0 && (
            <div style={{ marginTop:8 }}>
              {meetRows.map(r=>(
                <div key={r.lift} style={{ marginTop:6, padding:8, borderRadius:8, background:'rgba(245,158,11,0.05)', border:'1px solid rgba(245,158,11,0.18)' }}>
                  <div style={{ fontSize:10, fontWeight:800, color:'var(--dl-warn, var(--warning))' }}>{r.label} · цель {r.attempts.target} кг</div>
                  <div style={{ fontSize:10, color:DIM, marginTop:2, lineHeight:1.4 }}>Попытки: {r.attempts.opener} → {r.attempts.second} → {r.attempts.third} кг</div>
                  <div style={{ fontSize: 10, color:DIM, marginTop:2, lineHeight:1.4 }}>Разминка: {r.warmup.map(w=>`${Math.round(w.pct*100)}% ${w.weight}×${w.reps}`).join(' → ')}</div>
                </div>
              ))}
            </div>
          )}
          {relReport && (
            <div style={{ marginTop:8, padding:8, borderRadius:8, background:'var(--dl-panel-2, var(--surface-2, rgba(255,255,255,0.05)))', border:'1px solid var(--dl-accent-soft, var(--accent-dim))' }}>
              <div style={{ fontSize:10, fontWeight:800, color:'var(--dl-accent, var(--accent))' }}>⚖️ Относительная сила (сумма {relReport.total} кг @ {profile?.bodyWeight} кг, {bwSex==='female'?'жен':bwSex==='male'?'муж':''})</div>
              <div style={{ fontSize:10, color:DIM, marginTop:2, lineHeight:1.5 }}>
                DOTS {relReport.dots} · класс: {STRENGTH_CLASS_RU[relReport.classification.class]} · относительная {relReport.relative.toFixed(2)}×
                <div style={{ marginTop:2 }}>Присед {relReport.lifts.squat.value} кг ({relReport.lifts.squat.rs.toFixed(2)}×, {STRENGTH_CLASS_RU[relReport.lifts.squat.class]}) · Жим {relReport.lifts.bench.value} кг ({relReport.lifts.bench.rs.toFixed(2)}×, {STRENGTH_CLASS_RU[relReport.lifts.bench.class]}) · Тяга {relReport.lifts.deadlift.value} кг ({relReport.lifts.deadlift.rs.toFixed(2)}×, {STRENGTH_CLASS_RU[relReport.lifts.deadlift.class]})</div>
              </div>
              {sexFromProfile===false && <div style={{ fontSize: 10, color:'var(--dl-warn, var(--warning))', marginTop:3 }}>Пол не указан в профиле — расчёт по «муж». Поправьте пол в настройках.</div>}
            </div>
          )}
        </div>}</div>

      {/* ── Footer ── */}
      {redRes.blocked && (
        <div data-lift="red-block-banner" role="alert" className="dl-callout dl-callout--danger lm-redblock">
          <b>⛔ Вставка заблокирована red-flag:</b> {redRes.text}
          <div style={{ marginTop:4, color:'var(--dl-danger, var(--danger))' }}>Снимите флаг в блоке «Безопасность и зачёт», только когда симптомов нет. План не меняется — это защита от усугубления травмы.</div>
        </div>
      )}
      <button type="button"
        data-lift="apply-all"
        onClick={applyAll}
        disabled={!!redRes.blocked}
        aria-disabled={!!redRes.blocked}
        className="dl-btn dl-btn--primary lm-apply"
        style={{ width: '100%', minHeight: 44, border: '1px solid transparent', borderRadius: 'var(--dl-radius-sm, 12px)', cursor: redRes.blocked ? 'not-allowed' : 'pointer', opacity: redRes.blocked ? 0.55 : 1, background: ACCENT, color: 'var(--dl-accent-contrast, var(--accent-contrast, #06281c))', fontWeight: 800, fontSize: 12.5 }}>
        🛠 Добавить в ПЛ-авто — {LIFT_RU[lift]}: геометрия {selectedGeomCount} + диагностика {selectedDiagCount} + слабые {weakMuscleSubs.length} (всего {totalSelected})
      </button>
      {totalSelectedAllLifts > totalSelected && (
        <div style={{ marginTop:6, fontSize: 10, color:DIM, lineHeight:1.4 }}>
          Учтено {totalSelected} из {totalSelectedAllLifts} — остальные выборы относятся к другим движениям и не попадут в {LIFT_RU[lift]}.
        </div>
      )}
      <div className="dl-callout dl-callout--warn lm-rule-note">
        <span aria-hidden="true">📌</span>
        <span>Правило ПЛ-авто: исходные упражнения цикла не меняются — добавляются только ассистенты. Геометрия — 4×4-6 @70-75% (категорийный протокол), остальная диагностика — протокол из раскладки цикла.</span>
      </div>
    </div>
  );
};

export default LiftMasterCard;
