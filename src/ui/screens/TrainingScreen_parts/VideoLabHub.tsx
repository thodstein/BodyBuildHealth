/**
 * VideoLabHub.tsx — ЕДИНЫЙ видео-инструмент в «Интеллект тренировки» (`video_lab_hub`).
 *
 * Все видео-функции изо всех диагностических хабов объединены здесь в ОДИН профессиональный
 * инструмент на базе `VideoAnalysisStage`:
 *  - ПЛ / База (12 лифтов), VBT скорость, Тяжёлая атлетика (рывок/взятие/толчок/присед),
 *    ББ OHS-поза (спереди/сбоку), Стронгмен (йок/лог/фермер/камень/мешок/ось),
 *    Армрестлинг (углы плечо/локоть/кисть + скорость), Армлифтинг (угол запястья + перекос снаряда),
 *    Суставы / Ортопедия.
 *  - После одного разбора автоматически рассчитывает профильные метрики выбранного вида спорта,
 *    публикует их в `video-hub-bridge` (синхронизирует `he_cv_reports` и открытые хабы) и даёт
 *    отправку в 1 тап в целевой хаб.
 *  - Содержит единый архив сессий и компактный ручной ввод скорости/углов без видео.
 */
import React, { useEffect, useMemo, useState } from 'react';
import type { Lift } from '../../../engines/lms/weakpoint-pl';
import type { PoseMetrics } from '../../../engines/cv/pose-engine';
import { analyzeTechnicalFaults } from '../../../engines/cv/video-fault-detector';
import {
  deleteVideoSession,
  loadVideoSessions,
  type VideoProSession,
} from '../../../engines/cv/video-session-store';
import {
  VIDEO_HUB_CONTEXT_EVENT,
  applyVideoToArmHub,
  applyVideoToArmliftingHub,
  applyVideoToBbHub,
  applyVideoToStrongmanHub,
  applyVideoToWlHub,
  consumeVideoHubContext,
  publishVideoHubResult,
  type VideoHubOpenContext,
  type VideoHubSport,
  type VideoHubSyncedResult,
} from '../../../engines/cv/video-hub-bridge';
import {
  bbPoseHasPatch,
  bbPoseLines,
  bbPoseScreeningPatch,
  summarizeBbPose,
  type BbPoseSummary,
  type BbPoseView,
} from '../../../engines/bb/bb-pose-metrics.engine';
import { summarizeArmPoseFrames } from '../../../engines/cv/pose-angles.engine';
import { estimateAnglesFromLandmarks, type Landmark } from '../../../engines/strength-sport/strength-sport-pose.engine';
import { analyzeBarTracking, saveBarTracking } from '../../../engines/strength-sport/strength-sport-video.engine';
import { VideoAnalysisStage } from './VideoAnalysisStage';
import { dispatchTrainingOpenTab } from './training-open-tab';

const SPORTS: ReadonlyArray<{ id: VideoHubSport; label: string; icon: string }> = [
  { id: 'pl', label: 'ПЛ / База', icon: '🏋️' },
  { id: 'vbt', label: 'VBT скорость', icon: '⚡' },
  { id: 'wl', label: 'Тяжёлая атлетика', icon: '🥇' },
  { id: 'bb', label: 'ББ · OHS поза', icon: '💪' },
  { id: 'sm', label: 'Стронгмен', icon: '🪨' },
  { id: 'arm', label: 'Армрестлинг', icon: '🤝' },
  { id: 'armlift', label: 'Армлифтинг', icon: '✊' },
  { id: 'ortho', label: 'Суставы / Орто', icon: '🦴' },
];

const PL_LIFTS: ReadonlyArray<{ id: Lift; label: string }> = [
  { id: 'squat', label: 'Присед' },
  { id: 'bench', label: 'Жим лёжа' },
  { id: 'deadlift', label: 'Тяга' },
  { id: 'sumo', label: 'Сумо' },
  { id: 'ohp', label: 'Жим стоя' },
  { id: 'incline_press', label: 'Наклонный жим' },
  { id: 'row', label: 'Тяга в наклоне' },
  { id: 'pulldown', label: 'Тяга блока' },
  { id: 'biceps', label: 'Бицепс' },
  { id: 'triceps', label: 'Трицепс' },
  { id: 'calf', label: 'Икры' },
  { id: 'shrug', label: 'Шраги' },
];

const VBT_LIFTS: ReadonlyArray<{ id: Lift; label: string }> = [
  { id: 'squat', label: 'Присед' },
  { id: 'bench', label: 'Жим лёжа' },
  { id: 'deadlift', label: 'Тяга' },
  { id: 'ohp', label: 'Жим стоя' },
  { id: 'row', label: 'Тяга в наклоне' },
];

const WL_LIFTS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'snatch', label: 'Рывок' },
  { id: 'clean', label: 'Взятие' },
  { id: 'jerk', label: 'Толчок' },
  { id: 'squat', label: 'Присед' },
];

const SM_EXERCISES: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'yoke_walk', label: 'Йок' },
  { id: 'log_press', label: 'Лог-пресс' },
  { id: 'farmers_walk', label: 'Фермер' },
  { id: 'atlas_stone', label: 'Камень Атласа' },
  { id: 'sandbag', label: 'Мешок' },
  { id: 'axle_deadlift', label: 'Тяга оси' },
];

const ARM_MODES: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'arm_table', label: 'Стол / захват' },
  { id: 'arm_toproll', label: 'Верх / Toproll' },
  { id: 'arm_hook', label: 'Крюк / Hook' },
];

const ARMLIFT_MODES: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'rt', label: 'Rolling Thunder' },
  { id: 'axle', label: 'Axle Deadlift' },
  { id: 'pinch', label: 'Pinch' },
  { id: 'hub', label: 'Hub' },
];

const CAMERA_GUIDE: Record<VideoHubSport, string> = {
  pl: 'Сбоку строго 90° (присед/тяга) или 45° сбоку-сзади (жим). Дистанция 2.5–3.5 м, штатив, полный рост и штанга в кадре.',
  vbt: 'Сбоку перпендикулярно грифу, 30+ fps, стабильная камера. Для точной скорости в м/с выполните 2-точковую калибровку диска 45 см.',
  wl: 'Строго сбоку, высота ~1.2 м, дистанция 3.5–4.5 м (вся фаза от помоста до фиксации над головой).',
  bb: 'Босиком, штатив на уровне таза, 5 повторов OHS. «Спереди» — вальгус и сдвиг таза; «Сбоку» — глубина, завал корпуса, отрыв пяток. Это 2D-оценка.',
  sm: 'Сбоку для углов (таз/колено/голеностоп/плечо) или спереди для качания йока/фермера. Весь корпус в кадре.',
  arm: 'Сбоку-спереди под 30–45° к столу: плечо, локоть и кисть должны оставаться открытыми весь спарринг.',
  armlift: 'Сбоку-спереди для угла запястья и контроля параллельности снаряда (Rolling Thunder / Axle / Pinch / Hub).',
  ortho: 'Сбоку или спереди на уровне проблемного сустава. Хороший свет без контрового окна.',
};

const SPORT_DEFAULT_RETURN: Record<VideoHubSport, { tab: string; label: string }> = {
  pl: { tab: 'diagnostics_hub', label: 'Диагностику движения' },
  vbt: { tab: 'strength_analysis', label: 'Анализ силы (VBT)' },
  wl: { tab: 'wl_diagnostics_hub', label: 'ТА-диагностику' },
  bb: { tab: 'bb_diagnostics_hub', label: 'ББ-диагностику' },
  sm: { tab: 'strongman_diagnostics_hub', label: 'Стронг-диагностику' },
  arm: { tab: 'arm_diagnostics_hub', label: 'Арм-диагностику' },
  armlift: { tab: 'arm_lifting_diagnostics', label: 'Армлифтинг-диагностику' },
  ortho: { tab: 'joints_ortho', label: 'Суставы и ортопедию' },
};

const PILL_BASE: React.CSSProperties = {
  minHeight: 40,
  padding: '6px 12px',
  borderRadius: 999,
  borderWidth: 1,
  borderStyle: 'solid',
  borderColor: 'var(--border-subtle, rgba(255,255,255,0.12))',
  background: 'var(--surface-2, rgba(255,255,255,0.06))',
  color: 'var(--text, #f8fafc)',
  fontSize: 12,
  fontWeight: 700,
  whiteSpace: 'nowrap',
  cursor: 'pointer',
};

const PILL_ACTIVE: React.CSSProperties = {
  ...PILL_BASE,
  borderColor: 'var(--accent-line, rgba(56,189,248,0.55))',
  background: 'var(--accent-soft, rgba(56,189,248,0.18))',
  color: 'var(--accent, #38bdf8)',
};

const CARD: React.CSSProperties = {
  padding: 12,
  borderRadius: 14,
  borderWidth: 1,
  borderStyle: 'solid',
  borderColor: 'var(--border-subtle, rgba(255,255,255,0.1))',
  background: 'var(--surface-1, rgba(15,23,42,0.55))',
};

function mapStageLift(sport: VideoHubSport, selectedLift: string, smExercise: string): Lift {
  if (sport === 'bb') return 'squat';
  if (sport === 'arm') return 'biceps';
  if (sport === 'armlift') return 'deadlift';
  if (sport === 'sm') {
    if (smExercise === 'log_press') return 'ohp';
    if (smExercise === 'axle_deadlift') return 'deadlift';
    return 'squat';
  }
  if (sport === 'wl') {
    if (selectedLift === 'snatch' || selectedLift === 'clean' || selectedLift === 'jerk') {
      return selectedLift as Lift;
    }
    return 'squat';
  }
  return (selectedLift as Lift) || 'squat';
}

function buildStrongmanAngleRows(m: PoseMetrics): string[] {
  const frames = m.frames ?? [];
  if (!frames.length) return [];
  const vw = m.videoSize?.w || 360;
  const vh = m.videoSize?.h || 640;
  const step = Math.max(1, Math.floor(frames.length / 8));
  const rows: string[] = [];
  for (let i = 0; i < frames.length && rows.length < 8; i += step) {
    const f = frames[i];
    const pts = f.landmarks;
    if (!pts || pts.length < 33) continue;
    const leftVis = (pts[11]?.visibility ?? 0) + (pts[23]?.visibility ?? 0) + (pts[25]?.visibility ?? 0) + (pts[27]?.visibility ?? 0);
    const rightVis = (pts[12]?.visibility ?? 0) + (pts[24]?.visibility ?? 0) + (pts[26]?.visibility ?? 0) + (pts[28]?.visibility ?? 0);
    const R = rightVis > leftVis;
    const map = (idx: number): Landmark => ({
      x: Math.round(pts[idx].x * vw * 10) / 10,
      y: Math.round(pts[idx].y * vh * 10) / 10,
    });
    try {
      const a = estimateAnglesFromLandmarks({
        landmarks: {
          shoulder: map(R ? 12 : 11),
          elbow: map(R ? 14 : 13),
          hip: map(R ? 24 : 23),
          knee: map(R ? 26 : 25),
          ankle: map(R ? 28 : 27),
          foot: map(R ? 32 : 31),
        },
        t: f.t,
      });
      rows.push(`${(Math.round(f.t * 100) / 100)},${a.hip},${a.knee},${a.ankle},${a.shoulder}`);
    } catch {
      /* skip broken frame */
    }
  }
  return rows;
}

export interface VideoLabHubProps {
  /**
   * Встроен в единый хаб «Биомеханика» (секция «Моё видео» → подрежим «Видео-лаборатория PRO»):
   * не дублирует заголовок/описание (они уже в переключателе подрежимов хаба); кнопка возврата сохраняется.
   */
  embedded?: boolean;
}

export const VideoLabHub: React.FC<VideoLabHubProps> = ({ embedded = false }) => {
  const [returnTarget, setReturnTarget] = useState<{ tab: string; label: string } | null>(null);
  const [sport, setSport] = useState<VideoHubSport>('pl');
  const [selectedLift, setSelectedLift] = useState<string>('squat');
  const [bbView, setBbView] = useState<BbPoseView>('front');
  const [smExercise, setSmExercise] = useState<string>('yoke_walk');
  const [armMode, setArmMode] = useState<string>('arm_table');
  const [armliftMode, setArmliftMode] = useState<string>('rt');

  const [lastBbSummary, setLastBbSummary] = useState<BbPoseSummary | null>(null);
  const [lastSmRows, setLastSmRows] = useState<string[]>([]);
  const [lastSmSway, setLastSmSway] = useState<number | null>(null);
  const [lastArmSummary, setLastArmSummary] = useState<ReturnType<typeof summarizeArmPoseFrames> | null>(null);
  const [lastArmlift, setLastArmlift] = useState<{ wristDeg: number | null; notParallel: boolean } | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>('');

  const [manualVel, setManualVel] = useState('');
  const [manualElbow, setManualElbow] = useState('');
  const [manualGrip, setManualGrip] = useState('');

  const [archiveFilter, setArchiveFilter] = useState<'all' | 'current'>('all');
  const [sessions, setSessions] = useState<VideoProSession[]>(() => loadVideoSessions());

  const applyContext = (ctx: VideoHubOpenContext | null) => {
    if (!ctx) return;
    setSport(ctx.sport);
    if (ctx.lift) setSelectedLift(ctx.lift);
    else if (ctx.sport === 'wl') setSelectedLift('snatch');
    else if (ctx.sport === 'pl' || ctx.sport === 'vbt' || ctx.sport === 'ortho') setSelectedLift('squat');
    if (ctx.view === 'front' || ctx.view === 'side') setBbView(ctx.view);
    if (ctx.exercise) {
      if (ctx.sport === 'sm') setSmExercise(ctx.exercise);
      else if (ctx.sport === 'arm') setArmMode(ctx.exercise);
      else if (ctx.sport === 'armlift') setArmliftMode(ctx.exercise);
    }
    if (ctx.returnTab) {
      setReturnTarget({
        tab: ctx.returnTab,
        label: ctx.returnLabel || SPORT_DEFAULT_RETURN[ctx.sport].label,
      });
    }
  };

  useEffect(() => {
    applyContext(consumeVideoHubContext());
    const onCtx = () => applyContext(consumeVideoHubContext());
    window.addEventListener(VIDEO_HUB_CONTEXT_EVENT, onCtx);
    return () => window.removeEventListener(VIDEO_HUB_CONTEXT_EVENT, onCtx);
  }, []);

  const stageLift = useMemo(
    () => mapStageLift(sport, selectedLift, smExercise),
    [selectedLift, smExercise, sport],
  );

  const stageTitle = useMemo(() => {
    const sp = SPORTS.find((s) => s.id === sport)?.label || 'Видео';
    if (sport === 'bb') return `${sp} · ${bbView === 'front' ? 'Спереди' : 'Сбоку'}`;
    if (sport === 'sm') return `${sp} · ${SM_EXERCISES.find((e) => e.id === smExercise)?.label || smExercise}`;
    if (sport === 'wl') return `${sp} · ${WL_LIFTS.find((e) => e.id === selectedLift)?.label || selectedLift}`;
    if (sport === 'arm') return `${sp} · ${ARM_MODES.find((e) => e.id === armMode)?.label || armMode}`;
    if (sport === 'armlift') return `${sp} · ${ARMLIFT_MODES.find((e) => e.id === armliftMode)?.label || armliftMode}`;
    return `${sp} · ${PL_LIFTS.find((e) => e.id === selectedLift)?.label || selectedLift}`;
  }, [armMode, armliftMode, bbView, selectedLift, smExercise, sport]);

  const handleAnalyzed = (m: PoseMetrics, fileName?: string) => {
    const sc = analyzeTechnicalFaults(m, stageLift);
    const cm = m.cmPerPx || 0.25;
    const vw = m.videoSize?.w || 360;
    const vh = m.videoSize?.h || 640;
    const barPoints = (m.frames ?? [])
      .filter((f) => f.barSmooth || f.barNorm)
      .map((f) => {
        const b = (f.barSmooth || f.barNorm)!;
        return { t: f.t, x: Math.round(b.x * vw * cm * 10) / 10, y: Math.round((1 - b.y) * vh * cm * 10) / 10 };
      });
    const repVelocities = (m.reps ?? [])
      .map((r) => r.meanConcentricMs ?? r.peakConcentricMs)
      .filter((v): v is number => v != null && v > 0.05);

    const payload: VideoHubSyncedResult = {
      ts: Date.now(),
      sport,
      lift: stageLift,
      measured: true,
      score: sc.score,
      grade: sc.grade,
      barVelocity: m.barVelocity ?? null,
      meanConcentricMs: m.meanConcentricMs ?? null,
      velocityLossPct: m.velocityLossPct ?? null,
      repVelocities,
      romCm: m.romCm ?? null,
      barXLoopCm: m.barXLoopCm ?? null,
      barXDriftCm: m.barXDriftCm ?? null,
      elbowAvgDeg: m.elbowAvgDeg ?? null,
      gripRatio: m.gripRatio ?? null,
      bridge: m.bridge ?? null,
      kneeMinDeg: m.kneeMinDeg ?? null,
      maxBarTiltDeg: m.maxBarTiltDeg ?? null,
      stickingKneeDeg: m.stickingKneeDeg ?? null,
      stickingElbowDeg: m.stickingElbowDeg ?? null,
      stickingPhase: m.stickingPhase ?? null,
      ...(barPoints.length >= 2 ? { barPoints } : {}),
      note: `Видео-лаборатория PRO (${fileName || stageTitle}): ${sc.score}/100 ${sc.grade}`,
    };

    if (sport === 'wl' && barPoints.length >= 2) {
      const saved = analyzeBarTracking(barPoints);
      if (saved) saveBarTracking(saved);
      applyVideoToWlHub({
        xLoopCm: m.barXLoopCm != null ? String(m.barXLoopCm) : undefined,
        yMaxCm: m.romCm != null ? String(m.romCm) : undefined,
        peakVelMs: m.barVelocity != null ? String(m.barVelocity) : undefined,
      });
    } else if (sport === 'bb') {
      const bbSum = summarizeBbPose((m.frames ?? []).map((f) => f.landmarks), bbView);
      setLastBbSummary(bbSum);
      payload.bbView = bbView;
      payload.bbSummary = bbSum;
    } else if (sport === 'sm') {
      const rows = buildStrongmanAngleRows(m);
      setLastSmRows(rows);
      setLastSmSway(m.barXLoopCm ?? null);
      payload.smAngleRows = rows;
    } else if (sport === 'arm') {
      const armSum = summarizeArmPoseFrames((m.frames ?? []).map((f) => f.landmarks));
      setLastArmSummary(armSum);
      payload.armPoseSummary = armSum;
      if (m.barVelocity != null) payload.armCycles = [{ vMax: m.barVelocity }];
    } else if (sport === 'armlift') {
      const elbows = (m.frames ?? []).map((f) => f.elbowDeg).filter((v): v is number => v != null);
      const wristDeg = elbows.length ? Math.round(elbows.reduce((a, b) => a + b, 0) / elbows.length) : null;
      const notParallel = (m.maxBarTiltDeg ?? 0) >= 6;
      setLastArmlift({ wristDeg, notParallel });
      payload.wristDeg = wristDeg;
      payload.notParallel = notParallel;
    }

    publishVideoHubResult(payload);
    setSessions(loadVideoSessions());
    setStatusMsg(`✅ Разбор синхронизирован с хабом (${sc.score}/100 · ${sc.grade}).`);
  };

  const handleManualApply = () => {
    const v = parseFloat(manualVel);
    const e = parseFloat(manualElbow);
    const g = parseFloat(manualGrip);
    if (!Number.isFinite(v) && !Number.isFinite(e) && !Number.isFinite(g)) {
      setStatusMsg('Введите хотя бы одно значение (скорость, локти или хват).');
      return;
    }
    publishVideoHubResult({
      ts: Date.now(),
      sport,
      lift: stageLift,
      measured: true,
      barVelocity: Number.isFinite(v) && v > 0 ? v : null,
      meanConcentricMs: Number.isFinite(v) && v > 0 ? v : null,
      elbowAvgDeg: Number.isFinite(e) ? e : null,
      gripRatio: Number.isFinite(g) ? g : null,
      note: 'Ручной ввод в Видео-лаборатории PRO',
    });
    setStatusMsg('✅ Ручной замер опубликован в профильный хаб.');
  };

  const filteredSessions = useMemo(
    () => (archiveFilter === 'current' ? sessions.filter((s) => s.lift === stageLift) : sessions),
    [archiveFilter, sessions, stageLift],
  );

  const defaultRet = SPORT_DEFAULT_RETURN[sport];

  const returnButton = returnTarget ? (
    <button
      type="button"
      data-testid="video-lab-return"
      onClick={() => dispatchTrainingOpenTab({ tab: returnTarget.tab })}
      style={{ ...PILL_ACTIVE, minHeight: 44 }}
    >
      ← Вернуться в {returnTarget.label}
    </button>
  ) : null;

  return (
    <div
      data-testid="video-lab-hub"
      className="ath-scope"
      data-embedded={embedded ? 'true' : undefined}
      style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
    >
      {/* Шапка (в embedded-режиме заголовок уже есть в переключателе подрежимов хаба — не дублируем) */}
      {!embedded && (
        <div style={{ ...CARD, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}
          >
            <div>
              <div style={{ fontSize: 16, fontWeight: 900, color: 'var(--text, #f8fafc)' }}>
                📹 Видео-лаборатория PRO
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-dim, rgba(248,250,252,0.72))', marginTop: 2 }}>
                Единый видео-инструмент для всех хабов: скелет BlazePose, дуги углов, отвес, ZNCC-трек блина, ЦМ/баланс,
                VBT e1RM, сравнение и экспорт.
              </div>
            </div>
            {returnButton}
          </div>
        </div>
      )}
      {embedded && returnButton && <div style={{ display: 'flex', justifyContent: 'flex-end' }}>{returnButton}</div>}

      {/* 1. Выбор вида спорта / режима */}
      <div data-testid="video-lab-sports" style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
        {SPORTS.map((s) => (
          <button
            key={s.id}
            type="button"
            data-video-lab-sport={s.id}
            aria-pressed={sport === s.id}
            onClick={() => {
              setSport(s.id);
              if (s.id === 'wl' && !WL_LIFTS.some((x) => x.id === selectedLift)) setSelectedLift('snatch');
              if ((s.id === 'pl' || s.id === 'vbt' || s.id === 'ortho') && !PL_LIFTS.some((x) => x.id === selectedLift)) {
                setSelectedLift('squat');
              }
              setStatusMsg('');
            }}
            style={sport === s.id ? PILL_ACTIVE : PILL_BASE}
          >
            {s.icon} {s.label}
          </button>
        ))}
      </div>

      {/* 2. Контекстный под-выбор упражнения / ракурса */}
      <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
        {(sport === 'pl' || sport === 'ortho') &&
          PL_LIFTS.map((l) => (
            <button
              key={l.id}
              type="button"
              aria-pressed={selectedLift === l.id}
              onClick={() => setSelectedLift(l.id)}
              style={selectedLift === l.id ? PILL_ACTIVE : PILL_BASE}
            >
              {l.label}
            </button>
          ))}
        {sport === 'vbt' &&
          VBT_LIFTS.map((l) => (
            <button
              key={l.id}
              type="button"
              aria-pressed={selectedLift === l.id}
              onClick={() => setSelectedLift(l.id)}
              style={selectedLift === l.id ? PILL_ACTIVE : PILL_BASE}
            >
              {l.label}
            </button>
          ))}
        {sport === 'wl' &&
          WL_LIFTS.map((l) => (
            <button
              key={l.id}
              type="button"
              aria-pressed={selectedLift === l.id}
              onClick={() => setSelectedLift(l.id)}
              style={selectedLift === l.id ? PILL_ACTIVE : PILL_BASE}
            >
              {l.label}
            </button>
          ))}
        {sport === 'bb' && (
          <>
            <button type="button" aria-pressed={bbView === 'front'} onClick={() => setBbView('front')} style={bbView === 'front' ? PILL_ACTIVE : PILL_BASE}>
              Спереди (вальгус / таз)
            </button>
            <button type="button" aria-pressed={bbView === 'side'} onClick={() => setBbView('side')} style={bbView === 'side' ? PILL_ACTIVE : PILL_BASE}>
              Сбоку (глубина / корпус / пятки)
            </button>
          </>
        )}
        {sport === 'sm' &&
          SM_EXERCISES.map((ex) => (
            <button
              key={ex.id}
              type="button"
              aria-pressed={smExercise === ex.id}
              onClick={() => setSmExercise(ex.id)}
              style={smExercise === ex.id ? PILL_ACTIVE : PILL_BASE}
            >
              {ex.label}
            </button>
          ))}
        {sport === 'arm' &&
          ARM_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={armMode === m.id}
              onClick={() => setArmMode(m.id)}
              style={armMode === m.id ? PILL_ACTIVE : PILL_BASE}
            >
              {m.label}
            </button>
          ))}
        {sport === 'armlift' &&
          ARMLIFT_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={armliftMode === m.id}
              onClick={() => setArmliftMode(m.id)}
              style={armliftMode === m.id ? PILL_ACTIVE : PILL_BASE}
            >
              {m.label}
            </button>
          ))}
      </div>

      {/* 3. Компактный гид по ракурсу */}
      <details style={{ ...CARD, padding: '8px 12px' }}>
        <summary style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent, #38bdf8)', cursor: 'pointer', minHeight: 36, display: 'flex', alignItems: 'center' }}>
          🎯 Как снимать ({SPORTS.find((s) => s.id === sport)?.label})
        </summary>
        <div style={{ fontSize: 11.5, color: 'var(--text-dim, rgba(248,250,252,0.78))', lineHeight: 1.45, marginTop: 4 }}>
          {CAMERA_GUIDE[sport]}
        </div>
      </details>

      {/* 4. ЕДИНЫЙ видео-инструмент PRO */}
      <div style={CARD}>
        <VideoAnalysisStage
          lift={stageLift}
          title={stageTitle}
          subtitle={CAMERA_GUIDE[sport]}
          captureLabel="Снять / открыть видео PRO"
          onAnalyzed={handleAnalyzed}
          testId="video-lab-stage"
        />
        {statusMsg && (
          <div
            role="status"
            style={{
              marginTop: 8,
              fontSize: 11.5,
              color: 'var(--ok, #22c55e)',
              fontWeight: 700,
            }}
          >
            {statusMsg}
          </div>
        )}
      </div>

      {/* 5. Профильный блок отправки результатов в хаб */}
      <div style={{ ...CARD, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {sport === 'bb' && lastBbSummary && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
              OHS-скрининг ({bbView === 'front' ? 'спереди' : 'сбоку'})
            </div>
            {bbPoseLines(lastBbSummary).map((line) => (
              <div key={line} style={{ fontSize: 11.5, color: 'var(--text-dim, rgba(248,250,252,0.8))' }}>{line}</div>
            ))}
            {bbPoseHasPatch(lastBbSummary) && (
              <button
                type="button"
                onClick={() => {
                  const patch = bbPoseScreeningPatch(lastBbSummary);
                  applyVideoToBbHub(bbView, lastBbSummary, patch as unknown as Record<string, unknown>);
                  setStatusMsg('✅ OHS-метрики отправлены в ББ-скрининг.');
                }}
                style={{ ...PILL_ACTIVE, alignSelf: 'flex-start', minHeight: 44 }}
              >
                → Отправить в ББ-скрининг
              </button>
            )}
          </div>
        )}

        {sport === 'sm' && (lastSmRows.length > 0 || lastSmSway != null) && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
              Стронгмен: {lastSmRows.length} кадров углов{lastSmSway != null ? ` · качание ${lastSmSway} см` : ''}
            </div>
            <button
              type="button"
              onClick={() => {
                applyVideoToStrongmanHub(lastSmRows, lastSmSway);
                setStatusMsg('✅ Углы и качание отправлены в Стронг-хаб.');
              }}
              style={{ ...PILL_ACTIVE, alignSelf: 'flex-start', minHeight: 44 }}
            >
              → Отправить в Стронг-хаб
            </button>
          </div>
        )}

        {sport === 'arm' && lastArmSummary && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
              Армрестлинг · кадров с позой: {lastArmSummary.n} из {lastArmSummary.frames}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-dim, rgba(248,250,252,0.8))' }}>
              Локоть L: {lastArmSummary.left.elbow.min ?? '—'}–{lastArmSummary.left.elbow.max ?? '—'}° · R: {lastArmSummary.right.elbow.min ?? '—'}–{lastArmSummary.right.elbow.max ?? '—'}°
            </div>
            <button
              type="button"
              onClick={() => {
                applyVideoToArmHub(lastArmSummary);
                setStatusMsg('✅ Углы отправлены в Арм-хаб.');
              }}
              style={{ ...PILL_ACTIVE, alignSelf: 'flex-start', minHeight: 44 }}
            >
              → Отправить в Арм-хаб
            </button>
          </div>
        )}

        {sport === 'armlift' && lastArmlift && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
              Армлифтинг: угол {lastArmlift.wristDeg ?? '—'}° · {lastArmlift.notParallel ? 'снаряд НЕ параллелен' : 'параллельно'}
            </div>
            <button
              type="button"
              onClick={() => {
                applyVideoToArmliftingHub({
                  videoWristDeg: lastArmlift.wristDeg != null ? String(lastArmlift.wristDeg) : undefined,
                  videoParallelBad: lastArmlift.notParallel,
                });
                setStatusMsg('✅ Метрики отправлены в Армлифтинг-хаб.');
              }}
              style={{ ...PILL_ACTIVE, alignSelf: 'flex-start', minHeight: 44 }}
            >
              → Отправить в Армлифтинг-хаб
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => dispatchTrainingOpenTab({ tab: defaultRet.tab })}
          style={{ ...PILL_BASE, alignSelf: 'flex-start', minHeight: 44 }}
        >
          → Открыть {defaultRet.label}
        </button>
      </div>

      {/* 6. Ручной ввод (fallback без видео) */}
      <details style={{ ...CARD, padding: '8px 12px' }}>
        <summary style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)', cursor: 'pointer', minHeight: 36, display: 'flex', alignItems: 'center' }}>
          ✍️ Ввести вручную без видео (VBT / углы)
        </summary>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
          <label style={{ fontSize: 11, color: 'var(--text-dim, rgba(248,250,252,0.8))' }}>
            Скорость (м/с){' '}
            <input
              type="number"
              step="0.01"
              value={manualVel}
              onChange={(e) => setManualVel(e.target.value)}
              placeholder="0.52"
              style={{ width: 72, minHeight: 36, borderRadius: 8, borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--border-subtle, rgba(255,255,255,0.16))', background: 'var(--surface-2, rgba(255,255,255,0.06))', color: 'var(--text, #f8fafc)', padding: '4px 6px' }}
            />
          </label>
          <label style={{ fontSize: 11, color: 'var(--text-dim, rgba(248,250,252,0.8))' }}>
            Локти (°){' '}
            <input
              type="number"
              value={manualElbow}
              onChange={(e) => setManualElbow(e.target.value)}
              placeholder="52"
              style={{ width: 64, minHeight: 36, borderRadius: 8, borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--border-subtle, rgba(255,255,255,0.16))', background: 'var(--surface-2, rgba(255,255,255,0.06))', color: 'var(--text, #f8fafc)', padding: '4px 6px' }}
            />
          </label>
          <label style={{ fontSize: 11, color: 'var(--text-dim, rgba(248,250,252,0.8))' }}>
            Хват (×){' '}
            <input
              type="number"
              step="0.05"
              value={manualGrip}
              onChange={(e) => setManualGrip(e.target.value)}
              placeholder="1.42"
              style={{ width: 64, minHeight: 36, borderRadius: 8, borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--border-subtle, rgba(255,255,255,0.16))', background: 'var(--surface-2, rgba(255,255,255,0.06))', color: 'var(--text, #f8fafc)', padding: '4px 6px' }}
            />
          </label>
          <button type="button" onClick={handleManualApply} style={{ ...PILL_ACTIVE, minHeight: 40 }}>
            Применить
          </button>
        </div>
      </details>

      {/* 7. Единый архив видео-разборов */}
      <div style={{ ...CARD, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
            🗂 Архив видео-разборов ({filteredSessions.length})
          </div>
          <div style={{ display: 'flex', gap: 4 }}>
            <button type="button" aria-pressed={archiveFilter === 'all'} onClick={() => setArchiveFilter('all')} style={archiveFilter === 'all' ? PILL_ACTIVE : PILL_BASE}>
              Все
            </button>
            <button type="button" aria-pressed={archiveFilter === 'current'} onClick={() => setArchiveFilter('current')} style={archiveFilter === 'current' ? PILL_ACTIVE : PILL_BASE}>
              Текущий вид
            </button>
          </div>
        </div>
        {filteredSessions.length === 0 ? (
          <div style={{ fontSize: 11.5, color: 'var(--text-dim, rgba(248,250,252,0.65))' }}>
            Сохранённых разборов пока нет — снимите или выберите видео выше.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {filteredSessions.slice(0, 12).map((s) => {
              const d = new Date(s.ts);
              const stamp = `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`;
              return (
                <div
                  key={s.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    flexWrap: 'wrap',
                    padding: '6px 8px',
                    borderRadius: 10,
                    borderWidth: 1,
                    borderStyle: 'solid',
                    borderColor: 'var(--border-subtle, rgba(255,255,255,0.08))',
                    background: 'var(--surface-0, rgba(0,0,0,0.22))',
                    fontSize: 11,
                  }}
                >
                  <span className="ath-num" style={{ color: 'var(--text-dim, rgba(248,250,252,0.6))' }}>{stamp}</span>
                  <span style={{ fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{s.lift}</span>
                  <span className="ath-num" style={{ color: s.score >= 85 ? 'var(--ok, #22c55e)' : s.score >= 65 ? 'var(--warning, #f59e0b)' : 'var(--danger, #f87171)', fontWeight: 800 }}>
                    {s.score}/100
                  </span>
                  {s.vmax != null && <span className="ath-num">vmax {s.vmax.toFixed(2)}</span>}
                  {s.xLoopCm != null && <span className="ath-num">xLoop {s.xLoopCm} см</span>}
                  {s.weightKg != null && <span className="ath-num">{s.weightKg} кг</span>}
                  {s.note && <span style={{ color: 'var(--accent, #38bdf8)' }}>· {s.note}</span>}
                  <button
                    type="button"
                    aria-label="Удалить разбор"
                    onClick={() => {
                      deleteVideoSession(s.id);
                      setSessions(loadVideoSessions());
                    }}
                    style={{ ...PILL_BASE, minHeight: 28, padding: '2px 8px', marginLeft: 'auto', fontSize: 10 }}
                  >
                    ✕
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default VideoLabHub;
