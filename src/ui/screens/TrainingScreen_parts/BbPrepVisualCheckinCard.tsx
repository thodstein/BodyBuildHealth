/**
 * BbPrepVisualCheckinCard.tsx — Визуальный чек-ин трекер Contest Prep:
 * антропометрия (вес, талия, плечи, бёдра, бедро, рука), баллы кондиции /
 * наполненности / симметрии, опциональное локальное превью фото позинга,
 * оценка пропорций относительно канона категории и 1-клик применение
 * отстающих зон в специализацию мезоцикла.
 */
import React from 'react';
import {
  analyzePrepVisualCheckin,
  deletePrepVisualCheckin,
  loadPrepVisualCheckins,
  savePrepVisualCheckin,
  type PrepVisualCheckin,
  type VisualCategoryInput,
} from '../../../engines/bb/bb-prep-checkin-visual.engine';
import { CONTEST_CATEGORY_LABELS, isoToday } from '../../../engines/bb/bb-contest-prep.engine';
import type { BbPoseSummary } from '../../../engines/bb/bb-pose-metrics.engine';
import { BbPoseCard } from './bb-hub-pose-card';
import { muscleLabel } from './bb-labels';

function compressPoseThumbnail(dataUrl: string, maxDim = 480): Promise<string> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || typeof Image === 'undefined') {
      resolve(dataUrl.slice(0, 260000));
      return;
    }
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width || maxDim;
        const h = img.naturalHeight || img.height || maxDim;
        const scale = Math.min(1, maxDim / Math.max(w, h));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl.slice(0, 260000));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const compressed = canvas.toDataURL('image/jpeg', 0.72);
        resolve(compressed || dataUrl.slice(0, 260000));
      } catch {
        resolve(dataUrl.slice(0, 260000));
      }
    };
    img.onerror = () => resolve(dataUrl.slice(0, 260000));
    img.src = dataUrl;
  });
}

export interface BbPrepVisualCheckinCardProps {
  category: VisualCategoryInput;
  weeksOut: number;
  defaultWeightKg?: number;
  onApplySpecTargets?: (muscles: string[]) => void;
}

const SCORE_LEVELS = [1, 2, 3, 4, 5] as const;

export const BbPrepVisualCheckinCard: React.FC<BbPrepVisualCheckinCardProps> = ({
  category,
  weeksOut,
  defaultWeightKg = 80,
  onApplySpecTargets,
}) => {
  const [history, setHistory] = React.useState<PrepVisualCheckin[]>(() => loadPrepVisualCheckins());
  const latest = history[history.length - 1];

  const [weightKg, setWeightKg] = React.useState<number>(() => latest?.weightKg ?? defaultWeightKg);
  const [waistCm, setWaistCm] = React.useState<string>(() => (latest?.waistCm != null ? String(latest.waistCm) : ''));
  const [shoulderCm, setShoulderCm] = React.useState<string>(() =>
    latest?.shoulderCm != null ? String(latest.shoulderCm) : '',
  );
  const [hipCm, setHipCm] = React.useState<string>(() => (latest?.hipCm != null ? String(latest.hipCm) : ''));
  const [thighCm, setThighCm] = React.useState<string>(() => (latest?.thighCm != null ? String(latest.thighCm) : ''));
  const [armCm, setArmCm] = React.useState<string>(() => (latest?.armCm != null ? String(latest.armCm) : ''));
  const [condScore, setCondScore] = React.useState<number>(() => latest?.conditioningScore ?? 3);
  const [fullScore, setFullScore] = React.useState<number>(() => latest?.fullnessScore ?? 3);
  const [symScore, setSymScore] = React.useState<number>(() => latest?.symmetryScore ?? 3);
  const [photoUrl, setPhotoUrl] = React.useState<string | undefined>(undefined);
  const [poseScanOpen, setPoseScanOpen] = React.useState(false);
  const [poseSummary, setPoseSummary] = React.useState<BbPoseSummary | null>(() => latest?.poseSummary ?? null);
  const [savedToast, setSavedToast] = React.useState<string | null>(null);

  const draftCheckin: PrepVisualCheckin = React.useMemo(
    () => ({
      id: `vchk_${isoToday()}`,
      date: isoToday(),
      weeksOut: Math.max(0, Math.round(weeksOut || 0)),
      weightKg: Number.isFinite(weightKg) && weightKg > 0 ? weightKg : defaultWeightKg,
      ...(Number(waistCm) > 0 ? { waistCm: Number(waistCm) } : {}),
      ...(Number(shoulderCm) > 0 ? { shoulderCm: Number(shoulderCm) } : {}),
      ...(Number(hipCm) > 0 ? { hipCm: Number(hipCm) } : {}),
      ...(Number(thighCm) > 0 ? { thighCm: Number(thighCm) } : {}),
      ...(Number(armCm) > 0 ? { armCm: Number(armCm) } : {}),
      conditioningScore: condScore,
      fullnessScore: fullScore,
      symmetryScore: symScore,
      ...(photoUrl ? { posePhotoDataUrl: photoUrl } : {}),
      ...(poseSummary ? { poseSummary } : {}),
    }),
    [weeksOut, weightKg, defaultWeightKg, waistCm, shoulderCm, hipCm, thighCm, armCm, condScore, fullScore, symScore, photoUrl, poseSummary],
  );

  const analysis = React.useMemo(
    () => analyzePrepVisualCheckin(draftCheckin, category, history),
    [draftCheckin, category, history],
  );

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        void compressPoseThumbnail(reader.result).then(setPhotoUrl);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = () => {
    const updated = savePrepVisualCheckin({
      ...draftCheckin,
      id: `vchk_${isoToday()}_${Date.now().toString(36)}`,
    });
    setHistory(updated);
    setSavedToast(`Визуальный чек-ин сохранён (${updated.length} в истории).`);
  };

  const handleDelete = (id: string) => {
    setHistory(deletePrepVisualCheckin(id));
  };

  const renderScoreRow = (label: string, val: number, setVal: (n: number) => void, testKey: string) => (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
      <span style={{ fontSize: 11, color: 'var(--text, #e2e8f0)', minWidth: 115 }}>{label}</span>
      <div style={{ display: 'flex', gap: 4 }}>
        {SCORE_LEVELS.map((n) => {
          const active = val === n;
          return (
            <button
              key={n}
              type="button"
              data-bb={`visual-${testKey}-${n}`}
              aria-pressed={active}
              onClick={() => setVal(n)}
              style={{
                minWidth: 36,
                minHeight: 36,
                borderRadius: 8,
                border: active ? '1px solid #ec4899' : '1px solid var(--border, rgba(148,163,184,0.28))',
                background: active ? 'rgba(236,72,153,0.22)' : 'transparent',
                color: active ? '#f472b6' : 'var(--text-secondary, #94a3b8)',
                fontSize: 11,
                fontWeight: active ? 800 : 600,
                cursor: 'pointer',
              }}
            >
              {n}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div
      data-bb="prep-visual-checkin-card"
      style={{
        marginTop: 10,
        padding: '10px 12px',
        borderRadius: 12,
        border: '1px solid rgba(236,72,153,0.34)',
        background: 'rgba(236,72,153,0.06)',
        color: 'var(--text, #e2e8f0)',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: '#f472b6' }}>
          📸 Визуальный трекер и пропорции · {(CONTEST_CATEGORY_LABELS as Record<string, string>)[category] || category}
        </div>
        <div
          data-bb="prep-visual-readiness"
          style={{
            fontSize: 11,
            fontWeight: 800,
            padding: '4px 8px',
            borderRadius: 8,
            background: analysis.readinessScore >= 80 ? 'rgba(16,185,129,0.18)' : 'rgba(245,158,11,0.18)',
            color: analysis.readinessScore >= 80 ? '#10b981' : '#fbbf24',
          }}
        >
          Готовность: {analysis.readinessScore}/100
        </div>
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <label style={{ fontSize: 10, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span>Вес (кг)</span>
          <input
            data-bb="visual-weight"
            type="number"
            step="0.1"
            value={weightKg}
            onChange={(e) => setWeightKg(Number(e.target.value) || 0)}
            style={{ width: 72, padding: '6px 8px', borderRadius: 6, border: '1px solid var(--border, rgba(148,163,184,0.3))', background: 'rgba(15,23,42,0.35)', color: 'var(--text, #fff)', fontSize: 11 }}
          />
        </label>
        <label style={{ fontSize: 10, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span>Талия (см)</span>
          <input
            data-bb="visual-waist"
            type="number"
            step="0.5"
            placeholder="74"
            value={waistCm}
            onChange={(e) => setWaistCm(e.target.value)}
            style={{ width: 68, padding: '6px 8px', borderRadius: 6, border: '1px solid var(--border, rgba(148,163,184,0.3))', background: 'rgba(15,23,42,0.35)', color: 'var(--text, #fff)', fontSize: 11 }}
          />
        </label>
        <label style={{ fontSize: 10, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span>Плечи (см)</span>
          <input
            data-bb="visual-shoulder"
            type="number"
            step="0.5"
            placeholder="122"
            value={shoulderCm}
            onChange={(e) => setShoulderCm(e.target.value)}
            style={{ width: 68, padding: '6px 8px', borderRadius: 6, border: '1px solid var(--border, rgba(148,163,184,0.3))', background: 'rgba(15,23,42,0.35)', color: 'var(--text, #fff)', fontSize: 11 }}
          />
        </label>
        <label style={{ fontSize: 10, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span>Бёдра (см)</span>
          <input
            data-bb="visual-hip"
            type="number"
            step="0.5"
            placeholder="96"
            value={hipCm}
            onChange={(e) => setHipCm(e.target.value)}
            style={{ width: 68, padding: '6px 8px', borderRadius: 6, border: '1px solid var(--border, rgba(148,163,184,0.3))', background: 'rgba(15,23,42,0.35)', color: 'var(--text, #fff)', fontSize: 11 }}
          />
        </label>
        <label style={{ fontSize: 10, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span>Бедро (см)</span>
          <input
            data-bb="visual-thigh"
            type="number"
            step="0.5"
            placeholder="62"
            value={thighCm}
            onChange={(e) => setThighCm(e.target.value)}
            style={{ width: 68, padding: '6px 8px', borderRadius: 6, border: '1px solid var(--border, rgba(148,163,184,0.3))', background: 'rgba(15,23,42,0.35)', color: 'var(--text, #fff)', fontSize: 11 }}
          />
        </label>
        <label style={{ fontSize: 10, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span>Рука (см)</span>
          <input
            data-bb="visual-arm"
            type="number"
            step="0.5"
            placeholder="42"
            value={armCm}
            onChange={(e) => setArmCm(e.target.value)}
            style={{ width: 64, padding: '6px 8px', borderRadius: 6, border: '1px solid var(--border, rgba(148,163,184,0.3))', background: 'rgba(15,23,42,0.35)', color: 'var(--text, #fff)', fontSize: 11 }}
          />
        </label>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {renderScoreRow('Рельеф / кондиция:', condScore, setCondScore, 'cond')}
        {renderScoreRow('Наполненность:', fullScore, setFullScore, 'full')}
        {renderScoreRow('Симметрия позы:', symScore, setSymScore, 'sym')}
      </div>

      {analysis.metrics.length > 0 && (
        <div data-bb="prep-visual-metrics" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {analysis.metrics.map((m) => (
            <div key={m.key} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, alignItems: 'center' }}>
              <span>{m.label}</span>
              <span
                style={{
                  fontWeight: 700,
                  color: m.status === 'on_target' ? '#10b981' : m.status === 'near_target' ? '#fbbf24' : '#f87171',
                }}
              >
                {m.actual} / цель {m.target}
              </span>
            </div>
          ))}
        </div>
      )}

      {analysis.trendSummary && (
        <div style={{ fontSize: 10, color: '#93c5fd' }}>{analysis.trendSummary}</div>
      )}

      <div style={{ fontSize: 10, color: 'var(--text-secondary, #cbd5e1)', lineHeight: 1.4 }}>
        {analysis.coachingNotes.map((n, i) => (
          <div key={i}>• {n}</div>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button
          type="button"
          data-bb="prep-visual-save"
          onClick={handleSave}
          style={{
            minHeight: 44,
            padding: '8px 12px',
            borderRadius: 10,
            border: '1px solid rgba(236,72,153,0.5)',
            background: 'rgba(236,72,153,0.16)',
            color: '#f472b6',
            fontSize: 11,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          💾 Сохранить визуальный чек-ин
        </button>

        {onApplySpecTargets && analysis.recommendedSpecTargets.length > 0 && (
          <button
            type="button"
            data-bb="prep-visual-apply-spec"
            onClick={() => onApplySpecTargets(analysis.recommendedSpecTargets)}
            style={{
              minHeight: 44,
              padding: '8px 12px',
              borderRadius: 10,
              border: '1px solid rgba(16,185,129,0.5)',
              background: 'rgba(16,185,129,0.16)',
              color: '#10b981',
              fontSize: 11,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            🎯 В специализацию: {analysis.recommendedSpecTargets.map((m) => muscleLabel(m)).join(', ')}
          </button>
        )}

        <label style={{ fontSize: 11, color: '#93c5fd', cursor: 'pointer', minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>
          <span>📷 Фото позы</span>
          <input type="file" accept="image/*" onChange={handlePhotoUpload} style={{ display: 'none' }} />
        </label>

        <button
          type="button"
          data-bb="prep-visual-pose-toggle"
          onClick={() => setPoseScanOpen((v) => !v)}
          style={{
            minHeight: 44,
            padding: '8px 12px',
            borderRadius: 10,
            border: '1px solid rgba(56,189,248,0.45)',
            background: 'rgba(56,189,248,0.12)',
            color: '#38bdf8',
            fontSize: 11,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          {poseScanOpen ? '▲ Скрыть скан BlazePose' : poseSummary ? '✅ Скан BlazePose учтён' : '🎥 Скан позы BlazePose'}
        </button>
      </div>

      {poseScanOpen && (
        <div data-bb="prep-visual-pose-panel" style={{ marginTop: 6 }}>
          <BbPoseCard
            view="front"
            onView={() => undefined}
            saved={poseSummary}
            applied={!!poseSummary}
            onResult={(s) => setPoseSummary(s)}
            onApply={() => {
              setPoseScanOpen(false);
              setSavedToast('Метрики симметрии BlazePose учтены в анализе пропорций.');
            }}
          />
        </div>
      )}

      {photoUrl && (
        <img
          src={photoUrl}
          alt="Превью позинга"
          style={{ maxWidth: 160, maxHeight: 160, borderRadius: 8, objectFit: 'cover', border: '1px solid var(--border, rgba(148,163,184,0.3))' }}
        />
      )}

      {savedToast && (
        <div data-bb="prep-visual-toast" style={{ fontSize: 10, color: '#10b981' }}>
          {savedToast}
        </div>
      )}

      {history.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 2 }}>
          <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-secondary, #94a3b8)' }}>
            История визуальных чек-инов ({history.length}):
          </div>
          {history.slice(-3).reverse().map((h) => (
            <div key={h.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10 }}>
              <span>
                {h.date} ({h.weeksOut} нед): {h.weightKg} кг · рельеф {h.conditioningScore}/5 · наполн. {h.fullnessScore}/5
              </span>
              <button
                type="button"
                aria-label={`Удалить чек-ин ${h.date}`}
                onClick={() => handleDelete(h.id)}
                style={{ border: 'none', background: 'transparent', color: '#f87171', cursor: 'pointer', fontSize: 11, padding: '2px 6px' }}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
