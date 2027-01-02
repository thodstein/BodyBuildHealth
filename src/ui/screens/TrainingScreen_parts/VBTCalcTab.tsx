/**
 * VBTCalcTab.tsx — ВПТ-калькулятор (тренировка по скорости): целевая скорость по цели →
 * прогнозируемый %1RM и вес. Также: e1RM по скорости штанги, анализ потери скорости,
 * пороги потери по цели. Источники: Gonzalez-Badillo, Jovanovic — без выдумок.
 * Использует pro/vbt.engine. Питается от хаба (snapshot).
 */
import React, { useMemo, useState, useEffect } from 'react';
import { VideoHubLinkCard } from './VideoHubLinkCard';
import {
  VIDEO_HUB_RESULT_EVENT,
  readLatestVideoHubResult,
  type VideoHubSyncedResult,
} from '../../../engines/cv/video-hub-bridge';
import {
  LOAD_VELOCITY_PROFILE,
  INTENT_ZONES,
  velocityForPct,
  pctForVelocity,
  targetVelocity,
  targetPct,
  loadForPct,
  estimate1RMFromVelocity,
  velocityLoss,
  thresholdForIntent,
  velocityLossZone,
  diagnoseVelocity,
  calibrateLVP,
  lvrStale,
  dailyReadinessCheck,
  adjustVelocityForMetric,
  e1RMFromCalibrated,
  expectedVelocityFromCalib,
  calibrationQuality,
  mvtForLift,
  type VBTLift,
  type VBTIntent,
  type VelocityLossThreshold,
  type VelocityMetric,
} from '../../../engines/pro/vbt.engine';
import { analyzeStickingCorrections, type AssistanceAnalysis } from '../../../engines/pro/lift-assistance.engine';
import type { Lift } from '../../../engines/lms/weakpoint-pl';
import { PopupNumber, PopupSelect, ExpandableCard, MetricCard } from '../SRCBBScreen_parts/TrainingPopups';
import { applyToPlanner } from './planner-bridge';
import type { HubSnapshot } from './StrengthAnalysisHub';
import { ruCount, RU_POINTS } from '../../../engines/ru-plural';

const ACCENT = '#00e68a';
const DIM = '#fff';
const SMALL: React.CSSProperties = { color: '#fff', fontSize: 11, lineHeight: 1.45 };
const H: React.CSSProperties = { fontSize: 14, fontWeight: 700, color: ACCENT, margin: '4px 0 8px' };
const CARD: React.CSSProperties = {
  padding: 14,
  borderRadius: 12,
  background: 'rgba(24,24,27,0.4)',
  border: '1px solid rgba(255,255,255,0.05)',
  marginBottom: 12,
};
const IN: React.CSSProperties = {
  background: '#18181b',
  color: '#fff',
  border: '1px solid rgba(255,255,255,0.08)',
  borderRadius: 8,
  padding: 10,
  minHeight: 40,
  width: '100%',
  boxSizing: 'border-box' as const,
  fontSize: 13,
  textAlign: 'center' as const,
};

const LIFT_RU: Record<VBTLift, string> = {
  squat: 'Присед',
  bench: 'Жим лёжа',
  deadlift: 'Тяга',
  ohp: 'Армейский жим',
  row: 'Тяга штанги в наклоне',
};
const INTENT_RU: Record<VBTIntent, string> = {
  absolute_strength: 'Абсолютная сила (≥90%)',
  strength: 'Сила (85-95%)',
  power_heavy: 'Мощность тяжёлая (70-85%)',
  power_light: 'Мощность лёгкая (40-60%)',
  hypertrophy: 'Гипертрофия (60-80%)',
  speed: 'Скорость (30-50%)',
};

const liftOpts: { id: VBTLift; label: string; desc: string }[] = (Object.keys(LOAD_VELOCITY_PROFILE) as VBTLift[]).map(
  (k) => ({
    id: k,
    label: LIFT_RU[k],
    desc: `Профиль: ${ruCount(LOAD_VELOCITY_PROFILE[k].length, RU_POINTS)} %[1RM]→скорость (м/с)`,
  }),
);
const intentOpts: { id: VBTIntent; label: string; desc: string }[] = (Object.keys(INTENT_ZONES) as VBTIntent[]).map(
  (k) => ({
    id: k,
    label: INTENT_RU[k],
    desc: `Целевые %1RM: ${(INTENT_ZONES[k].pct[0] * 100).toFixed(0)}–${(INTENT_ZONES[k].pct[1] * 100).toFixed(0)}%`,
  }),
);

interface Props {
  snapshot?: HubSnapshot;
  onHubPatch?: (patch: Partial<HubSnapshot>) => void;
}

const LS_KEY = 'he_vbt_tab_v1';

/** V-02: подпись источника скоростной e1RM (LVP-регрессия / одиночная по LOAD_VELOCITY_PROFILE / нет данных). */
function e1rmSourceLabel(method: 'LVP' | 'VELOCITY_SINGLE' | 'NONE', r2?: number | null): string {
  if (method === 'LVP') return `e1RM по скорости (LVP${r2 != null ? `, r²=${r2.toFixed(2)}` : ''})`;
  if (method === 'VELOCITY_SINGLE') return 'e1RM по скорости (одиночная по LOAD_VELOCITY_PROFILE, pro/vbt.engine)';
  return 'e1RM: метод не указан (NONE)';
}

/**
 * V-04: последний видео-разбор только на чтение — из `video-hub-bridge` (`he_video_hub_latest_v1`)
 * или совместимого журнала `he_cv_reports`; без сети и без записи.
 */
function readLatestVideoReport(): VideoHubSyncedResult | null {
  const candidates = [readLatestVideoHubResult(), readLatestVideoHubResult('vbt')].filter(
    (r): r is VideoHubSyncedResult => !!r && r.measured === true,
  );
  candidates.sort((a, b) => (b.ts ?? 0) - (a.ts ?? 0));
  if (candidates.length) return candidates[0];
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = JSON.parse(localStorage.getItem('he_cv_reports') || '[]');
    const list = Array.isArray(raw) ? raw : [];
    const found = list.find((e: any) => e?.result?.measured && e?.result?.barVelocity != null);
    if (found?.result) {
      const r = found.result;
      return {
        ts: typeof found.ts === 'number' ? found.ts : 0,
        sport: 'vbt',
        lift: typeof found.lift === 'string' ? found.lift : '',
        measured: true,
        barVelocity: r.barVelocity ?? null,
        meanConcentricMs: r.meanConcentricMs ?? null,
        velocityLossPct: r.velocityLossPct ?? null,
        mpvMps: r.mpvMps ?? null,
        e1rmKg: r.e1rmKg ?? null,
        e1rmMethod: r.e1rmMethod,
        e1rmVelocityKg: r.e1rmVelocityKg ?? null,
        e1rmVelocityMethod: r.e1rmVelocityMethod,
        e1rmVelocityR2: r.e1rmVelocityR2 ?? null,
        tempoLabel: r.tempoLabel ?? null,
        vlByMcvPct: r.vlByMcvPct ?? null,
        vlByPeakPct: r.vlByPeakPct ?? null,
        trackQuality: r.trackQuality,
        note: r.note,
      };
    }
  } catch {
    /* битый JSON журнала — честно пусто */
  }
  return null;
}

function hubLiftValue(snap: HubSnapshot | undefined, lift: VBTLift): number | null {
  if (!snap) return null;
  if (lift === 'squat') return snap.squat;
  if (lift === 'bench') return snap.bench;
  if (lift === 'deadlift') return snap.dead;
  if (lift === 'ohp') return snap.ohp;
  if (lift === 'row') return Math.round(snap.dead * 0.55);
  return null;
}

export const VBTCalcTab: React.FC<Props> = ({ snapshot, onHubPatch }) => {
  const [lift, setLift] = useState<VBTLift>(() => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const j = JSON.parse(raw);
        if (j.lift && LOAD_VELOCITY_PROFILE[j.lift as VBTLift]) return j.lift as VBTLift;
      }
    } catch {}
    return 'squat';
  });
  const [intent, setIntent] = useState<VBTIntent>(() => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const j = JSON.parse(raw);
        if (j.intent && INTENT_ZONES[j.intent as VBTIntent]) return j.intent as VBTIntent;
      }
    } catch {}
    return 'strength';
  });
  const [e1RM, setE1RM] = useState(() => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const j = JSON.parse(raw);
        if (typeof j.e1RM === 'number' && j.e1RM > 0) return j.e1RM;
      }
    } catch {}
    return snapshot ? hubLiftValue(snapshot, 'squat') || 180 : 180;
  });
  const [measuredVelocity, setMeasuredVelocity] = useState(() => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const j = JSON.parse(raw);
        if (typeof j.measuredVelocity === 'number') return j.measuredVelocity;
      }
    } catch {}
    return 0;
  });
  const [measuredWeight, setMeasuredWeight] = useState(() => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const j = JSON.parse(raw);
        if (typeof j.measuredWeight === 'number') return j.measuredWeight;
      }
    } catch {}
    return 0;
  });
  const [velocitiesStr, setVelocitiesStr] = useState(() => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const j = JSON.parse(raw);
        if (typeof j.velocitiesStr === 'string') return j.velocitiesStr;
      }
    } catch {}
    return '1.0,0.94,0.9,0.86,0.82';
  });
  const [metric, setMetric] = useState<VelocityMetric>(() => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const j = JSON.parse(raw);
        if (j.metric === 'mpv' || j.metric === 'peak') return j.metric as VelocityMetric;
      }
    } catch {}
    return 'mcv';
  });
  // калибровка личного LVP — ПО ДВИЖЕНИЯМ (профили скоростей разные: жим быстрее приседа).
  // Миграция: старые плоские calV60/75/90 без движения → слот текущего движения.
  interface CalibSlot {
    v60: number;
    v75: number;
    v90: number;
    at: number | null;
  }
  const emptySlot = (): CalibSlot => ({ v60: 0, v75: 0, v90: 0, at: null });
  const [calibByLift, setCalibByLift] = useState<Partial<Record<VBTLift, CalibSlot>>>(() => {
    try {
      const j = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
      if (j.calibByLift && typeof j.calibByLift === 'object') {
        const out: Partial<Record<VBTLift, CalibSlot>> = {};
        for (const k of Object.keys(LOAD_VELOCITY_PROFILE) as VBTLift[]) {
          const s = (j.calibByLift as any)[k];
          if (s && typeof s.v60 === 'number')
            out[k] = { v60: s.v60, v75: s.v75, v90: s.v90, at: typeof s.at === 'number' ? s.at : null };
        }
        if (Object.keys(out).length) return out;
      }
      if (typeof j.calV60 === 'number' || typeof j.calV75 === 'number' || typeof j.calV90 === 'number') {
        return {
          squat: {
            v60: j.calV60 || 0,
            v75: j.calV75 || 0,
            v90: j.calV90 || 0,
            at: typeof j.calAt === 'number' ? j.calAt : null,
          },
        };
      }
    } catch {}
    return {};
  });
  const slot: CalibSlot = calibByLift[lift] ?? emptySlot();
  const setSlot = (patch: Partial<CalibSlot>) =>
    setCalibByLift((prev) => ({ ...prev, [lift]: { ...(prev[lift] ?? emptySlot()), ...patch, at: Date.now() } }));
  const [readyActual, setReadyActual] = useState(() => {
    try {
      const j = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
      return typeof j.readyActual === 'number' ? j.readyActual : 0;
    } catch {
      return 0;
    }
  });
  // V-04: последний видео-разбор (только чтение; обновляется по событиям видео-хаба).
  const [videoReport, setVideoReport] = useState<VideoHubSyncedResult | null>(() => readLatestVideoReport());
  useEffect(() => {
    const refresh = () => setVideoReport(readLatestVideoReport());
    refresh();
    if (typeof window === 'undefined') return undefined;
    window.addEventListener(VIDEO_HUB_RESULT_EVENT, refresh);
    window.addEventListener('he-intel-updated', refresh);
    return () => {
      window.removeEventListener(VIDEO_HUB_RESULT_EVENT, refresh);
      window.removeEventListener('he-intel-updated', refresh);
    };
  }, []);

  // персист
  useEffect(() => {
    try {
      localStorage.setItem(
        LS_KEY,
        JSON.stringify({
          lift,
          intent,
          e1RM,
          measuredVelocity,
          measuredWeight,
          velocitiesStr,
          metric,
          calibByLift,
          readyActual,
        }),
      );
    } catch {}
  }, [lift, intent, e1RM, measuredVelocity, measuredWeight, velocitiesStr, metric, calibByLift, readyActual]);

  // поправка метрики датчика (peak завышает → ×0.9, ориентир)
  const adjV = (v: number) => adjustVelocityForMetric(v, metric);

  // личная калибровка текущего движения
  const calibration = useMemo(() => {
    const pts = [
      { pct: 0.6, velocity: slot.v60 },
      { pct: 0.75, velocity: slot.v75 },
      { pct: 0.9, velocity: slot.v90 },
    ].filter((p) => p.velocity > 0.05 && p.velocity <= 2.5);
    if (pts.length < 3) return null;
    return calibrateLVP(pts);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slot.v60, slot.v75, slot.v90]);
  const calQuality = calibrationQuality(calibration?.r2);
  const calStale = useMemo(() => lvrStale(slot.at ?? undefined), [slot.at]);
  const personalE1RM = useMemo(() => {
    if (!calibration || calQuality !== 'ok' || calStale?.stale) return null;
    if (measuredVelocity <= 0 || measuredWeight <= 0) return null;
    return e1RMFromCalibrated(calibration, adjV(measuredVelocity), safeWeight(measuredWeight));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calibration, calQuality, calStale, measuredVelocity, measuredWeight, metric]);
  // ожидание разминки: личный профиль приоритетнее группового
  const readyExpected: number = useMemo(() => {
    if (calibration && calQuality === 'ok' && !calStale?.stale)
      return expectedVelocityFromCalib(calibration, 0.6) ?? velocityForPct(lift, 0.6);
    return velocityForPct(lift, 0.6);
  }, [calibration, calQuality, calStale, lift]);

  // синхронизация e1RM с хабом при смене lift, если e1RM ещё дефолтный (не менялся вручную после переключения)
  const hubVal = hubLiftValue(snapshot, lift);
  useEffect(() => {
    if (hubVal == null) return;
    // если текущий e1RM сильно отличается от хаба и хаб менялся — предложить синхронизацию (не авто-перезапись, а мягко)
    // Для P0-1 делаем авто-синхронизацию только если e1RM ещё равен предыдущему хаб-значению или впервые
    // Упростим: если snapshot меняется и lift тот же — обновляем e1RM к хабу
    // Чтобы не мешать ручному вводу, обновляем только если пользователь не трогал e1RM после последнего hubVal
    // Здесь для простоты — не авто-заменяем, а показываем кнопку «Взять из хаба» в UI
  }, [hubVal]);

  // валидация скорости: 0..2.5, отрицательные — отклоняем
  const safeVelocity = (v: number) => Math.max(0, Math.min(2.5, v));
  const safeWeight = (w: number) => Math.max(0, Math.min(600, w));

  // Расчёт intent → цель
  const tgt = useMemo(() => {
    const tv = targetVelocity(intent);
    const tp = targetPct(intent);
    const workWeight = loadForPct(e1RM, tp);
    const predictedVel = velocityForPct(lift, tp);
    return { tv, tp, workWeight, predictedVel };
  }, [lift, intent, e1RM]);

  // e1RM по скорости и весу (с валидацией + поправка метрики)
  const velEst = useMemo(() => {
    if (measuredVelocity <= 0 || measuredWeight <= 0) return null;
    if (measuredVelocity < 0.05 || measuredVelocity > 2.5) return null;
    return estimate1RMFromVelocity(lift, adjV(safeVelocity(measuredVelocity)), safeWeight(measuredWeight));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lift, measuredVelocity, measuredWeight, metric]);

  // velocity-loss анализ (фильтр отрицательных, NaN, пустых + поправка метрики)
  const vlRes = useMemo(() => {
    const vs = velocitiesStr
      .split(/[\s,;]+/)
      .map((s: string) => Number(s.trim()))
      .filter((n: number) => Number.isFinite(n) && n > 0.05 && n <= 2.5)
      .map(adjV);
    if (vs.length === 0) return null;
    const thr = thresholdForIntent(intent);
    return velocityLoss(vs, thr);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [velocitiesStr, intent, metric]);

  // готовность по разминке 60%: ожидание (личный профиль → групповой) vs факт
  const readiness = useMemo(() => {
    if (readyActual <= 0) return null;
    return dailyReadinessCheck(readyExpected, adjV(readyActual));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readyExpected, readyActual, metric]);

  // Корректирующие упражнения фазы срыва
  const vbtCorrections = useMemo<AssistanceAnalysis | null>(() => {
    const vs = velocitiesStr
      .split(/[\s,;]+/)
      .map((s: string) => Number(s.trim()))
      .filter((n: number) => Number.isFinite(n) && n > 0.05 && n <= 2.5)
      .map(adjV);
    if (vs.length < 2) return null;
    const best = Math.max(...vs);
    const last = vs[vs.length - 1];
    const liftAsLift = lift as Lift;
    const d = diagnoseVelocity(liftAsLift, best, last, measuredWeight > 0 ? safeWeight(measuredWeight) : undefined);
    if (!d.exceeded || !d.suggestedPhase) return null;
    return analyzeStickingCorrections(liftAsLift, d.suggestedPhase);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [velocitiesStr, lift, measuredWeight, metric]);

  const lvpTable = LOAD_VELOCITY_PROFILE[lift];
  const vlThreshold = thresholdForIntent(intent);
  const mvtCanon = mvtForLift(lift);

  // V-04: производные для блока «Последний видео-разбор».
  const videoVelE1rm = videoReport?.e1rmVelocityKg ?? null;
  const videoMainE1rm = videoReport?.e1rmKg ?? videoVelE1rm;
  const videoFormulaE1rm =
    videoReport?.e1rmKg != null && videoVelE1rm != null && videoReport.e1rmKg !== videoVelE1rm
      ? videoReport.e1rmKg
      : null;
  const videoTq = videoReport?.trackQuality;
  const videoTqOk = videoTq ? videoTq.detectionRate >= 0.7 : null;
  const videoHasVbtFields =
    videoReport != null &&
    [
      videoReport.mpvMps,
      videoReport.e1rmKg,
      videoReport.e1rmVelocityKg,
      videoReport.tempoLabel,
      videoReport.vlByMcvPct,
      videoReport.vlByPeakPct,
      videoReport.trackQuality,
    ].some((x) => x != null);

  const velColor = (v: number) => {
    const z = INTENT_ZONES[intent];
    return v >= z.velocity[0] && v <= z.velocity[1] ? ACCENT : '#fff';
  };

  return (
    <div className="train-vbt" style={{ maxWidth: 720, margin: '0 auto', padding: 12, color: '#fff' }}>
      <div style={H}>⚡ ВПТ / Калькулятор скорости штанги (тренировка по скорости, VBT)</div>
      <div style={{ ...SMALL, color: '#fff', marginBottom: 10 }}>
        Тренировка по скорости штанги: нагрузка связана с %1RM через профиль «нагрузка–скорость» (load-velocity profile,
        Gonzalez-Badillo / Jovanovic).
        <b>1.</b> Целевая установка (цель) → прогнозируемый %1RM, скорость, рабочий вес.
        <br />
        <b>2.</b> e1RM по измеренной скорости и поднятому весу (через профиль нагрузка–скорость).
        <br />
        <b>3.</b> Анализ потери скорости: порог по цели для авторегулируемого окончания сета.
      </div>

      {/* Видео-захват VBT и импорт последнего замера */}
      <div style={{ ...CARD, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#fff' }}>
          📹 Скорость с камеры (BlazePose / Bar Path PRO)
        </div>
        <VideoHubLinkCard
          sport="vbt"
          lift={lift === 'row' ? 'bench' : lift}
          returnTab="strength_analysis"
          returnLabel="Анализ силы (VBT)"
          onSyncResult={(r) => {
            if (r.meanConcentricMs != null) setMeasuredVelocity(r.meanConcentricMs);
            else if (r.barVelocity != null) setMeasuredVelocity(r.barVelocity);
            if (r.repVelocities && r.repVelocities.length >= 2) {
              setVelocitiesStr(r.repVelocities.map((v) => v.toFixed(2)).join(', '));
            } else if (r.barVelocity != null) {
              setVelocitiesStr(r.barVelocity.toFixed(2));
            }
          }}
        />
        <button
          type="button"
          onClick={() => {
            const latest = readLatestVideoHubResult('vbt') || readLatestVideoHubResult();
            if (latest?.measured && (latest.meanConcentricMs != null || latest.barVelocity != null)) {
              const v = latest.meanConcentricMs ?? latest.barVelocity!;
              setMeasuredVelocity(Number(v));
              setVelocitiesStr(
                latest.repVelocities && latest.repVelocities.length >= 2
                  ? latest.repVelocities.map((x) => x.toFixed(2)).join(', ')
                  : String(v),
              );
              return;
            }
            try {
              const raw = JSON.parse(localStorage.getItem('he_cv_reports') || '[]');
              const list = Array.isArray(raw) ? raw : [];
              const found = list.find((e: any) => e?.result?.measured && e?.result?.barVelocity != null);
              if (found?.result?.barVelocity != null) {
                setMeasuredVelocity(Number(found.result.barVelocity));
                setVelocitiesStr(String(found.result.barVelocity));
              }
            } catch {}
          }}
          style={{
            minHeight: 40,
            padding: '8px 12px',
            borderRadius: 10,
            border: '1px solid rgba(56,189,248,0.35)',
            background: 'rgba(56,189,248,0.10)',
            color: '#38bdf8',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
            alignSelf: 'flex-start',
          }}
        >
          ↻ Взять скорость из последнего видео
        </button>
      </div>

      {/* V-04: Set-level VBT-отчёт последнего видео-разбора (только чтение, без сети) */}
      <div style={CARD} data-testid="vbt-video-report">
        <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', marginBottom: 6 }}>
          🎬 Последний видео-разбор{' '}
          <span style={{ fontSize: 10, fontWeight: 700, color: '#38bdf8' }}>· по видео-разбору</span>
        </div>
        {!videoReport ? (
          <div style={SMALL} data-testid="vbt-video-empty">
            Видео-разборов пока нет. Отправьте CV-разбор в хаб из видео-студии — MPV, e1RM, Velocity Loss, темп и
            качество трекинга появятся здесь (только чтение, офлайн).
          </div>
        ) : (
          <>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
                gap: 6,
                marginBottom: 6,
              }}
            >
              <SmallMetric
                label="MPV (по видео)"
                value={videoReport.mpvMps != null ? `${videoReport.mpvMps} м/с` : 'н/д'}
                color="#38bdf8"
              />
              <SmallMetric
                label="e1RM по скорости"
                value={videoMainE1rm != null ? `${videoMainE1rm} кг` : 'н/д'}
                color={ACCENT}
              />
              <SmallMetric
                label="VL по MCV (primary)"
                value={videoReport.vlByMcvPct != null ? `${videoReport.vlByMcvPct}%` : 'н/д'}
                color="#f59e0b"
              />
              <SmallMetric
                label="VL по пику"
                value={videoReport.vlByPeakPct != null ? `${videoReport.vlByPeakPct}%` : 'н/д'}
                color="#a855f7"
              />
            </div>
            <div style={ROWStyle(ACCENT)} data-testid="vbt-video-e1rm">
              <span style={{ color: '#fff' }}>e1RM по скорости (метод/источник)</span>
              <span>
                {videoVelE1rm != null ? (
                  <>
                    <b style={{ color: ACCENT }}>{videoVelE1rm} кг</b> ·{' '}
                    {e1rmSourceLabel(videoReport.e1rmVelocityMethod ?? 'NONE', videoReport.e1rmVelocityR2)}
                  </>
                ) : videoReport?.e1rmKg != null ? (
                  <>
                    <b style={{ color: ACCENT }}>{videoReport.e1rmKg} кг</b> · формульная оценка (скоростной метод не
                    указан)
                  </>
                ) : (
                  'н/д'
                )}
                {videoFormulaE1rm != null && (
                  <span style={{ color: '#fff' }}> · формульная оценка рядом: {videoFormulaE1rm} кг</span>
                )}
              </span>
            </div>
            <div style={ROWStyle(ACCENT)} data-testid="vbt-video-tempo">
              <span style={{ color: '#fff' }}>Темп (экс-пауза-конц-верх, с)</span>
              <span>{videoReport.tempoLabel ?? 'н/д'}</span>
            </div>
            <div style={ROWStyle(ACCENT)} data-testid="vbt-video-quality">
              <span style={{ color: '#fff' }}>Качество трекинга</span>
              <span>
                {videoTq
                  ? `${Math.round(videoTq.detectionRate * 100)}% детекция · окклюзия ${videoTq.occludedPct}% · разрывы ${videoTq.gapCount} · conf ${videoTq.meanConfidence.toFixed(2)}${videoTq.spreadPct != null ? ` · разброс ${videoTq.spreadPct}%` : ''} · ${videoTqOk ? 'ok' : 'низкое'}`
                  : 'н/д'}
              </span>
            </div>
            <div style={{ ...SMALL, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginTop: 4 }}>
              <span style={{ color: '#38bdf8', fontWeight: 700 }}>по видео-разбору</span>
              <span>
                · спорт {videoReport.sport}
                {videoReport.lift ? ` · ${videoReport.lift}` : ''}
              </span>
              {videoReport.barVelocity != null && <span>· vmax {videoReport.barVelocity.toFixed(2)} м/с</span>}
              {videoReport.vlQuality === 'low' && (
                <span data-testid="vbt-video-vl-warning" style={{ color: '#f59e0b', fontWeight: 700 }}>
                  · ⚠️ VL не принимается в решениях: низкое качество трекинга (detectionRate &lt; 0.7)
                </span>
              )}
              {videoReport.vlQuality === 'unknown' && (
                <span data-testid="vbt-video-vl-warning" style={{ color: '#f59e0b', fontWeight: 700 }}>
                  · ⚠️ VL не принимается в решениях: качество трекинга неизвестно
                </span>
              )}
            </div>
            {!videoHasVbtFields && (
              <div style={{ ...SMALL, marginTop: 4, color: '#f59e0b' }}>
                В разборе нет VBT-полей (MPV/e1RM/VL/темп/качество трека) — переотправьте CV-разбор из видео-студии.
              </div>
            )}
          </>
        )}
      </div>

      {snapshot && hubVal != null && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 6,
            marginBottom: 10,
            padding: '8px 10px',
            borderRadius: 10,
            background: 'rgba(59,130,246,0.06)',
            border: '1px solid rgba(59,130,246,0.18)',
            fontSize: 11,
            alignItems: 'center',
          }}
        >
          <span style={{ color: '#fff' }}>Хаб {LIFT_RU[lift]}:</span>
          <span style={{ color: '#3b82f6', fontWeight: 800 }}>
            {hubVal} кг{lift === 'row' ? ' (оценка ≈55% тяги)' : ''}
          </span>
          <span style={{ color: '#fff' }}>· e1RM сейчас {e1RM} кг</span>
          {hubVal !== e1RM && (
            <button
              type="button"
              onClick={() => setE1RM(hubVal)}
              style={{
                marginLeft: 'auto',
                padding: '4px 8px',
                borderRadius: 8,
                border: '1px solid rgba(59,130,246,0.3)',
                background: 'rgba(59,130,246,0.12)',
                color: '#3b82f6',
                fontWeight: 700,
                fontSize: 10,
                cursor: 'pointer',
              }}
            >
              Взять из хаба
            </button>
          )}
        </div>
      )}

      {/* Параметры */}
      <div style={CARD}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', marginBottom: 8 }}>⚙️ Параметры</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 8 }}>
          <PopupSelect label="Движение" value={lift} options={liftOpts} onChange={(v) => setLift(v as VBTLift)} />
          <PopupSelect
            label="Цель (намерение)"
            value={intent}
            options={intentOpts}
            onChange={(v) => setIntent(v as VBTIntent)}
          />
          <PopupNumber
            label="Оценочный 1RM"
            value={e1RM}
            min={20}
            max={600}
            suffix=" кг"
            onChange={(v) => setE1RM(Math.max(20, Math.min(600, v || 20)))}
          />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <PopupSelect
            label="Метрика датчика"
            value={metric}
            options={[
              { id: 'mcv', label: 'MCV — средняя', desc: 'Средняя концентрическая скорость (канон LVP)' },
              {
                id: 'mpv',
                label: 'MPV — средняя пропульсивная',
                desc: 'Средняя скорость до первого торможения (a < −9.81 м/с² после пика); ориентир VBT, не физиология',
              },
              {
                id: 'peak',
                label: 'Peak — пиковая (×0.9)',
                desc: 'Дешёвые датчики завышают — поправка ×0.9, ориентир',
              },
            ]}
            onChange={(v) => setMetric(v as VelocityMetric)}
          />
          <div style={{ fontSize: 10, color: DIM, lineHeight: 1.4, alignSelf: 'center' }}>
            {lift === 'row'
              ? '⚠️ «Тяга в наклоне» — ориентир по жимовому паттерну (измеренного профиля нет), не выдавать за замер.'
              : 'Профиль «нагрузка–скорость» — Gonzalez-Badillo / Jovanovic, групповой. Личный — ниже в «Мой профиль».'}
          </div>
        </div>
        <div style={{ fontSize: 10, color: '#fff', lineHeight: 1.4, marginTop: 6 }} data-testid="vbt-e1rm-source">
          «Оценочный 1RM» ({e1RM} кг) — формульная/ручная оценка (хаб или ввод), не скоростная. e1RM по скорости
          считается отдельно ниже: личный LVP (r² по 3 точкам) приоритетнее группового LOAD_VELOCITY_PROFILE (канон{' '}
          <code>pro/vbt.engine.ts</code>). MVT канон для «{LIFT_RU[lift]}»: {mvtCanon} м/с (pro/vbt.engine); таблица MVT
          vbtcoach — ориентир без peer-review, не канон. MPV — ориентир VBT (средняя скорость до первого торможения a
          &lt; −9.81 м/с² после пика), не физиология.
        </div>
        {snapshot && (
          <div style={{ fontSize: 10, color: '#fff', lineHeight: 1.4 }}>
            Хаб питает этот калькулятор: при смене движения кнопка «Взять из хаба» подставляет актуальный ПМ из единого
            снапшота (без дубля ввода).
          </div>
        )}
      </div>

      {/* Целевые значения по цели */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))',
          gap: 8,
          marginBottom: 12,
        }}
      >
        <MetricCard title="Целевой %1RM" icon="🎯" accent={ACCENT}>
          <div style={{ fontSize: 20, fontWeight: 800, color: ACCENT }}>{Math.round(tgt.tp * 100)}%</div>
          <div style={SMALL}>по цели</div>
        </MetricCard>
        <MetricCard title="Рабочий вес" icon="🏋️" accent={ACCENT}>
          <div style={{ fontSize: 20, fontWeight: 800, color: ACCENT }}>{tgt.workWeight}</div>
          <div style={SMALL}>кг (при 1RM {e1RM})</div>
        </MetricCard>
        <MetricCard title="Целевая скорость" icon="⚡" accent="#3b82f6">
          <div style={{ fontSize: 20, fontWeight: 800, color: '#3b82f6' }}>{tgt.tv.ideal}</div>
          <div style={SMALL}>
            м/с (диапазон {tgt.tv.min}–{tgt.tv.max})
          </div>
        </MetricCard>
        <MetricCard title="Прогноз скорости" icon="📈" accent={ACCENT}>
          <div style={{ fontSize: 20, fontWeight: 800, color: ACCENT }}>{tgt.predictedVel}</div>
          <div style={SMALL}>м/с из профиля для {Math.round(tgt.tp * 100)}%</div>
        </MetricCard>
      </div>

      {/* e1RM по измеренной скорости */}
      <div style={CARD}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', marginBottom: 8 }}>
          📏 Расчёт e1RM по скорости штанги (измеренной)
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
          <PopupNumber
            label="Скорость штанги (м/с)"
            value={measuredVelocity}
            min={0}
            max={2.5}
            step={0.01}
            suffix=" м/с"
            onChange={(v) => setMeasuredVelocity(safeVelocity(v || 0))}
          />
          <PopupNumber
            label="Поднятый вес (кг)"
            value={measuredWeight}
            min={0}
            max={600}
            suffix=" кг"
            onChange={(v) => setMeasuredWeight(safeWeight(v || 0))}
          />
        </div>
        {(measuredVelocity < 0 || measuredVelocity > 2.5) && (
          <div
            style={{
              padding: '6px 8px',
              borderRadius: 8,
              background: 'rgba(239,68,68,0.08)',
              border: '1px solid rgba(239,68,68,0.2)',
              color: '#ef4444',
              fontSize: 11,
              marginBottom: 8,
            }}
          >
            ⚠️ Скорость вне диапазона 0.05–2.5 м/с — проверьте датчик.
          </div>
        )}
        {velEst ? (
          <>
            <div style={ROWStyle(ACCENT)}>
              <span style={{ color: '#fff' }}>
                Прогноз <b style={{ color: ACCENT }}>e1RM</b> (групповой профиль{metric === 'peak' ? ', peak×0.9' : ''}
                ):
              </span>
              <span>
                <b style={{ color: ACCENT }}>{velEst.e1RM} кг</b> · %1RM = <b>{Math.round(velEst.pct1RM * 100)}%</b>
                {personalE1RM != null ? (
                  <span style={{ color: '#fff' }}>
                    {' '}
                    · личный <b style={{ color: '#3b82f6' }}>{personalE1RM} кг</b>
                  </span>
                ) : null}
              </span>
            </div>
            <div style={{ ...SMALL, marginBottom: 6 }} data-testid="vbt-e1rm-velocity-source">
              Источник:{' '}
              {personalE1RM != null ? e1rmSourceLabel('LVP', calibration?.r2) : e1rmSourceLabel('VELOCITY_SINGLE')} ·
              групповой профиль — канон <code>pro/vbt.engine.ts</code> (Gonzalez-Badillo / Jovanovic); таблицы vbtcoach
              — ориентир, не канон.
            </div>
            <div style={{ ...SMALL, marginBottom: 6 }} data-testid="vbt-mpv-source">
              Скорость в шкале LVP:{' '}
              <b style={{ color: '#fff' }}>{adjV(safeVelocity(measuredVelocity)).toFixed(2)} м/с</b> · метрика:{' '}
              {metric === 'mcv'
                ? 'MCV — средняя концентрическая'
                : metric === 'mpv'
                  ? 'MPV — средняя пропульсивная (средняя скорость до первого торможения a < −9.81 м/с² после пика; ориентир VBT)'
                  : 'Peak × 0.9 (пересчёт в среднюю — ориентир, не замер)'}
            </div>
            {e1RM > 0 &&
              (() => {
                const pctNow = Math.max(0.3, Math.min(1.0, measuredWeight / e1RM));
                const expected =
                  calibration && calQuality === 'ok' && !calStale?.stale
                    ? (expectedVelocityFromCalib(calibration, pctNow) ?? velocityForPct(lift, pctNow))
                    : velocityForPct(lift, pctNow);
                const factV = adjV(safeVelocity(measuredVelocity));
                const deltaV = Math.round((factV - expected) * 100) / 100;
                const col = deltaV >= 0.04 ? '#22c55e' : deltaV <= -0.05 ? '#ef4444' : '#60a5fa';
                const tag =
                  deltaV >= 0.04
                    ? '↑ прирост скорости / свежесть'
                    : deltaV <= -0.05
                      ? '↓ замедление / утомление'
                      : '≈ в коридоре профиля';
                return (
                  <div
                    style={{
                      marginTop: 6,
                      padding: '6px 8px',
                      borderRadius: 8,
                      background: `${col}14`,
                      border: `1px solid ${col}40`,
                      fontSize: 10,
                      color: col,
                      fontWeight: 700,
                    }}
                  >
                    📊 Сдвиг LVP на {measuredWeight} кг ({Math.round(pctNow * 100)}%): факт {factV.toFixed(2)} vs
                    ожидание {expected.toFixed(2)} м/с ({deltaV >= 0 ? '+' : ''}
                    {deltaV.toFixed(2)} м/с) · {tag}
                  </div>
                );
              })()}
          </>
        ) : (
          <div style={SMALL}>
            Введите скорость 0.05–2.5 м/с и вес → прогноз e1RM (через профиль «нагрузка–скорость» для {LIFT_RU[lift]}).
          </div>
        )}
        {velEst && onHubPatch && (
          <button
            type="button"
            onClick={() => {
              const patch: any = {};
              if (lift === 'squat') patch.squat = velEst.e1RM;
              else if (lift === 'bench') patch.bench = velEst.e1RM;
              else if (lift === 'deadlift') patch.dead = velEst.e1RM;
              else if (lift === 'ohp') patch.ohp = velEst.e1RM;
              if (Object.keys(patch).length) onHubPatch(patch);
            }}
            style={{
              marginTop: 8,
              width: '100%',
              padding: 10,
              borderRadius: 10,
              border: '1px solid rgba(0,230,138,0.3)',
              background: 'rgba(0,230,138,0.08)',
              color: ACCENT,
              fontWeight: 700,
              fontSize: 11,
              cursor: 'pointer',
            }}
          >
            ✏️ Обновить хаб ({LIFT_RU[lift]}) → {velEst.e1RM} кг
          </button>
        )}
      </div>

      {/* Мой профиль LVP (по движению) */}
      <div style={CARD}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', marginBottom: 6 }}>
          🧬 Мой профиль «нагрузка–скорость» ({LIFT_RU[lift]} — только это движение)
        </div>
        <div style={{ fontSize: 10, color: DIM, marginBottom: 8 }}>
          Замерьте скорость на 60/75/90% от e1RM ({Math.round(e1RM * 0.6)}/{Math.round(e1RM * 0.75)}/
          {Math.round(e1RM * 0.9)} кг). Нужно 3 точки; r²≥0.85 — профиль годится, иначе «замерьте ещё». Старше 6 нед —
          перекалибровать. У каждого движения свой профиль.
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 8 }}>
          <PopupNumber
            label="Скорость на 60% (м/с)"
            value={slot.v60}
            min={0}
            max={2.5}
            step={0.01}
            suffix=" м/с"
            onChange={(v) => setSlot({ v60: Math.max(0, Math.min(2.5, v || 0)) })}
          />
          <PopupNumber
            label="Скорость на 75% (м/с)"
            value={slot.v75}
            min={0}
            max={2.5}
            step={0.01}
            suffix=" м/с"
            onChange={(v) => setSlot({ v75: Math.max(0, Math.min(2.5, v || 0)) })}
          />
          <PopupNumber
            label="Скорость на 90% (м/с)"
            value={slot.v90}
            min={0}
            max={2.5}
            step={0.01}
            suffix=" м/с"
            onChange={(v) => setSlot({ v90: Math.max(0, Math.min(2.5, v || 0)) })}
          />
        </div>
        {!calibration ? (
          <div style={SMALL}>Введите все 3 скорости → slope/intercept/r² (линейная регрессия).</div>
        ) : (
          <div
            style={{
              fontSize: 11,
              color: '#fff',
              padding: '8px 10px',
              borderRadius: 8,
              background: calQuality === 'ok' && !calStale?.stale ? 'rgba(0,230,138,0.06)' : 'rgba(245,158,11,0.06)',
              border: `1px solid ${calQuality === 'ok' && !calStale?.stale ? 'rgba(0,230,138,0.2)' : 'rgba(245,158,11,0.2)'}`,
            }}
          >
            slope {calibration.slope.toFixed(2)} · intercept {calibration.intercept.toFixed(2)} · r²{' '}
            {calibration.r2.toFixed(2)} ·{' '}
            {calQuality !== 'ok' ? (
              <b style={{ color: '#f59e0b' }}>⚠️ r²&lt;0.85 — замерьте ещё (разброс точек)</b>
            ) : calStale?.stale ? (
              <b style={{ color: '#f59e0b' }}>⚠️ Профилю {calStale.weeksAgo} нед — перекалибровать (stale &gt;6 нед)</b>
            ) : (
              <b style={{ color: ACCENT }}>✅ Личный профиль активен — e1RM выше считается и по нему</b>
            )}
          </div>
        )}
      </div>

      {/* Готовность по разминке */}
      <div style={CARD}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', marginBottom: 6 }}>
          🌡 Готовность по разминке (60% = {readyExpected} м/с ожидание
          {calibration && calQuality === 'ok' && !calStale?.stale ? ', личный профиль' : ', групповой профиль'})
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
          <PopupNumber
            label="Факт разминки (м/с)"
            value={readyActual}
            min={0}
            max={2.5}
            step={0.01}
            suffix=" м/с"
            onChange={(v) => setReadyActual(Math.max(0, Math.min(2.5, v || 0)))}
          />
          <div
            style={{
              fontSize: 11,
              color: '#fff',
              alignSelf: 'center',
              padding: '8px 10px',
              borderRadius: 8,
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid rgba(255,255,255,0.06)',
            }}
          >
            {!readiness ? (
              'Введите факт → вердикт.'
            ) : readiness.action === 'as-planned' ? (
              <b style={{ color: ACCENT }}>✅ По плану ({readiness.dropPct}%)</b>
            ) : readiness.action === 'reduce-volume-20' ? (
              <b style={{ color: '#f59e0b' }}>⚠️ Объём −20% ({readiness.dropPct}%)</b>
            ) : (
              <b style={{ color: '#ef4444' }}>🔴 Делод ({readiness.dropPct}%)</b>
            )}
          </div>
        </div>
        <div style={{ fontSize: 10, color: DIM }}>
          Падение &gt;8% → объём −20%, &gt;15% → делод (dailyReadinessCheck).
        </div>
      </div>

      {/* Анализ потери скорости */}
      <div style={CARD}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', marginBottom: 6 }}>📉 Потеря скорости в сете</div>
        <div style={{ fontSize: 10, color: DIM, marginBottom: 8 }}>
          Скорости повторов через запятую/точку с запятой: стоп сета при превышении порога {vlThreshold}% (для цели «
          {INTENT_RU[intent]}»). Диапазон 0.05–2.5 м/с, отрицательные игнорируются.
        </div>
        <input
          type="text"
          value={velocitiesStr}
          onChange={(e) => setVelocitiesStr(e.target.value)}
          style={{ ...IN, textAlign: 'left' as const, marginBottom: 8 }}
          placeholder="1.0, 0.94, 0.9, 0.86, 0.82"
        />
        {vlRes ? (
          <>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(115px, 1fr))',
                gap: 6,
                marginBottom: 8,
              }}
            >
              <SmallMetric label="Лучш. скорость" value={vlRes.bestVelocity + ' м/с'} color="#3b82f6" />
              <SmallMetric label="Послед. скорость" value={vlRes.lastVelocity + ' м/с'} color="#a855f7" />
              <SmallMetric label="Потеря %" value={vlRes.lossPct + '%'} color={vlRes.exceeded ? '#ef4444' : ACCENT} />
              <SmallMetric label="Порог" value={vlRes.threshold + '%'} color={'#f59e0b'} />
            </div>
            {vlRes.exceeded ? (
              <div
                style={{
                  padding: 8,
                  borderRadius: 8,
                  background: 'rgba(239,68,68,0.08)',
                  border: '1px solid rgba(239,68,68,0.2)',
                  color: '#ef4444',
                  fontSize: 11,
                  fontWeight: 700,
                }}
              >
                ⛔ Стоп сет: потеря скорости {vlRes.lossPct}% ≥ порога {vlRes.threshold}%.{' '}
                {velocityLossZone(vlRes.lossPct)}.
              </div>
            ) : (
              <>
                <div
                  style={{
                    padding: 8,
                    borderRadius: 8,
                    background: 'rgba(0,230,138,0.06)',
                    border: '1px solid rgba(0,230,138,0.2)',
                    color: ACCENT,
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                >
                  ✅ Продолжать: потеря {vlRes.lossPct}% &lt; порога {vlRes.threshold}%.{' '}
                  {velocityLossZone(vlRes.lossPct)}.
                </div>
                {vlRes.remainingReps != null && (
                  <div style={{ ...SMALL, marginTop: 6 }}>
                    Осталось повторов до порога (грубая оценка, кап 3 — дальше стоп по порогу):{' '}
                    <b style={{ color: ACCENT }}>{vlRes.remainingReps}</b>
                  </div>
                )}
              </>
            )}
          </>
        ) : (
          <div style={SMALL}>
            Введите скорости повторов в формате «1.0, 0.9, 0.8...» (0.05–2.5 м/с, отрицательные игнорируются).
          </div>
        )}
      </div>

      {/* Корректирующие упражнения фазы срыва */}
      {vbtCorrections && vbtCorrections.items.length > 0 && (
        <div style={CARD}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', marginBottom: 6 }}>
            🏋️ Корректировки фазы срыва (по скорости)
          </div>
          <div style={{ fontSize: 10, color: DIM, marginBottom: 8 }}>
            Скорость упала за порог {vlThreshold}% — вероятная слабая фаза «{vbtCorrections.phase}» (максимальный
            момент). Корректирующие упражнения:
          </div>
          {vbtCorrections.items.map((item, i) => (
            <div key={i} style={ROWStyle(ACCENT)}>
              <span style={{ color: '#fff', fontWeight: 700 }}>{item.exercise.name}</span>
              <span style={{ color: DIM, whiteSpace: 'nowrap' }}>
                {item.protocol.sets}×{item.protocol.reps} @{Math.round(item.protocol.pct * 100)}% RIR{' '}
                {item.protocol.rir}
                {item.optimal ? ' · ⭐' : ''}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Таблица профиля нагрузка-скорость */}
      <ExpandableCard
        title={`📊 Профиль нагрузка–скорость: ${LIFT_RU[lift]}`}
        accent={ACCENT}
        short="Канон pro/vbt.engine.ts (Gonzalez-Badillo / Jovanovic); таблица MVT vbtcoach — ориентир"
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(60px, 1fr))', gap: 4 }}>
          {lvpTable.map(([pct, v], i) => (
            <div
              key={i}
              style={{
                padding: 6,
                borderRadius: 6,
                background: 'rgba(24,24,27,0.6)',
                border: '1px solid rgba(255,255,255,0.04)',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 800, color: velColor(v) }}>{Math.round(pct * 100)}%</div>
              <div style={{ fontSize: 10, color: '#fff' }}>{v} м/с</div>
            </div>
          ))}
        </div>
        <div style={{ ...SMALL, marginTop: 8 }} data-testid="vbt-lvp-table-note">
          Таблица — канон <code>pro/vbt.engine.ts</code> (LOAD_VELOCITY_PROFILE, Gonzalez-Badillo / Jovanovic). MVT для
          «{LIFT_RU[lift]}»: {mvtCanon} м/с (единый реестр <code>mvtForLift</code>). Отдельная таблица MVT vbtcoach
          (веб-гайд без peer-review) — только <b>ориентир</b>, в расчётах не используется.
        </div>
      </ExpandableCard>

      {/* Зоны по цели */}
      <ExpandableCard title="🎯 Зоны по цели" accent={ACCENT} short="Целевые %1RM, скорость, повторы по цели">
        <div style={{ overflowX: 'auto' }}>
          {Object.entries(INTENT_ZONES).map(([k, z]) => (
            <div
              key={k}
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(64px,1.2fr) 1fr 1fr 1fr 0.8fr 0.8fr',
                gap: 4,
                padding: '6px 0',
                borderBottom: '1px solid rgba(255,255,255,0.04)',
                fontSize: 10,
                color: '#fff',
                minWidth: 340,
              }}
            >
              <span style={{ color: '#fff', fontWeight: 700, fontSize: 11, overflowWrap: 'anywhere' }}>
                {INTENT_RU[k as VBTIntent]}
              </span>
              <span>
                {(z.pct[0] * 100).toFixed(0)}–{(z.pct[1] * 100).toFixed(0)}%
              </span>
              <span>
                {z.velocity[0]}–{z.velocity[1]} м/с
              </span>
              <span>
                повт: {z.reps[0]}–{z.reps[1]}
              </span>
              <span style={{ color: ACCENT }}>цел. {z.idealPct * 100}%</span>
              <span style={{ color: '#3b82f6' }}>{z.idealVelocity} м/с</span>
            </div>
          ))}
        </div>
      </ExpandableCard>

      <div style={{ fontSize: 10, color: DIM, marginTop: 12, lineHeight: 1.4 }}>
        Источники: Gonzalez-Badillo & Sanchez-Medina (2010) для приседа/жима; Jovanovic M. (2017) VBT-методология. Канон
        LVP/MVT — <code>pro/vbt.engine.ts</code> (squat 0.25, bench 0.15, deadlift 0.16, ohp 0.15, row 0.20 м/с);
        таблица MVT vbtcoach — ориентир без peer-review, не канон. MPV — средняя скорость до первого торможения (a &lt;
        −9.81 м/с² после пика), ориентир VBT, не физиология. Пороги потери скорости: power 10%, strength 20%,
        hypertrophy 25%, metabolic 40%. Ввод скоростей персистится (he_vbt_tab_v1).
      </div>
      {(lift === 'squat' || lift === 'bench' || lift === 'deadlift' || lift === 'ohp') && (
        <div
          style={{
            marginTop: 8,
            padding: 12,
            borderRadius: 12,
            background: 'rgba(0,230,138,0.06)',
            border: '1px solid rgba(0,230,138,0.2)',
          }}
        >
          <div style={{ fontSize: 10, color: '#fff', marginBottom: 8 }}>
            🔗 Применить e1RM ({LIFT_RU[lift]} = {e1RM} кг) как ПМ движения к планировщику и хабу.
          </div>
          <button
            type="button"
            onClick={() => {
              if (onHubPatch) {
                const patch: any = {};
                if (lift === 'squat') patch.squat = e1RM;
                else if (lift === 'bench') patch.bench = e1RM;
                else if (lift === 'deadlift') patch.dead = e1RM;
                else if (lift === 'ohp') patch.ohp = e1RM;
                if (Object.keys(patch).length) onHubPatch(patch);
              }
              applyToPlanner({
                kind: 'pm',
                label: 'e1RM ' + LIFT_RU[lift] + ' ' + e1RM + ' кг',
                data: { lift: lift === 'deadlift' ? 'dead' : lift, value: e1RM } as any,
              });
            }}
            style={{
              width: '100%',
              padding: 12,
              borderRadius: 10,
              border: 'none',
              cursor: 'pointer',
              background: 'var(--accent, #00e68a)',
              color: 'var(--accent-contrast, #000)',
              fontWeight: 800,
              fontSize: 13,
              minHeight: 44,
            }}
          >
            🛠 Применить e1RM к хабу и планировщику
          </button>
        </div>
      )}
    </div>
  );
};

// local helpers
function ROWStyle(c: string): React.CSSProperties {
  return {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '8px 0',
    borderBottom: '1px solid rgba(255,255,255,0.04)',
    fontSize: 12,
    color: '#fff',
  };
}
function SmallMetric({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div
      style={{
        padding: 8,
        borderRadius: 8,
        textAlign: 'center',
        background: `${color}0f`,
        border: `1px solid ${color}33`,
      }}
    >
      <div style={{ fontSize: 10, color: '#fff' }}>{label}</div>
      <div style={{ fontSize: 13, fontWeight: 800, color }}>{value}</div>
    </div>
  );
}

export default VBTCalcTab;
