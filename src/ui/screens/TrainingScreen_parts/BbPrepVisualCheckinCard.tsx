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
import { VideoHubLinkCard } from './VideoHubLinkCard';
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
  const [poseView, setPoseView] = React.useState<'front' | 'side'>('front');
  const [poseApplied, setPoseApplied] = React.useState<boolean>(() => Boolean(latest?.poseSummary));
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
                minWidth: 44,
                minHeight: 44,
                borderRadius: 'var(--ath-radius-sm, 10px)',
                border: active ? '1px solid var(--accent, #00e68a)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                color: active ? 'var(--accent, #00e68a)' : 'var(--text-secondary, rgba(248,250,252,0.82))',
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
        padding: '12px 14px',
        borderRadius: 'var(--ath-radius, 14px)',
        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
        background: 'var(--surface-1, #12161d)',
        boxShadow: 'var(--ath-shadow-card, 0 8px 24px rgba(0,0,0,0.28))',
        color: 'var(--text, #f8fafc)',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--accent, #00e68a)' }}>
          📸 Визуальный трекер и пропорции · {(CONTEST_CATEGORY_LABELS as Record<string, string>)[category] || category}
        </div>
        <div
          data-bb="prep-visual-readiness"
          style={{
            fontSize: 11,
            fontWeight: 800,
            padding: '4px 8px',
            borderRadius: 8,
            background: analysis.readinessScore >= 80 ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--warn-soft, rgba(255,165,2,0.14))',
            color: analysis.readinessScore >= 80 ? 'var(--accent, #00e68a)' : 'var(--warning, #ffa502)',
          }}
        >
          Готовность: {analysis.readinessScore}/100
        </div>
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <label style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--text-muted, rgba(248,250,252,0.58))', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>Вес (кг)</span>
          <input
            data-bb="visual-weight"
            type="number"
            step="0.1"
            value={weightKg}
            onChange={(e) => setWeightKg(Number(e.target.value) || 0)}
            style={{ width: 72, minHeight: 48, padding: '8px 10px', borderRadius: 'var(--ath-radius-sm, 10px)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', background: 'var(--surface-2, #181d26)', color: 'var(--text, #f8fafc)', fontSize: 16, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}
          />
        </label>
        <label style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--text-muted, rgba(248,250,252,0.58))', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>Талия (см)</span>
          <input
            data-bb="visual-waist"
            type="number"
            step="0.5"
            placeholder="74"
            value={waistCm}
            onChange={(e) => setWaistCm(e.target.value)}
            style={{ width: 68, minHeight: 48, padding: '8px 10px', borderRadius: 'var(--ath-radius-sm, 10px)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', background: 'var(--surface-2, #181d26)', color: 'var(--text, #f8fafc)', fontSize: 16, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}
          />
        </label>
        <label style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--text-muted, rgba(248,250,252,0.58))', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>Плечи (см)</span>
          <input
            data-bb="visual-shoulder"
            type="number"
            step="0.5"
            placeholder="122"
            value={shoulderCm}
            onChange={(e) => setShoulderCm(e.target.value)}
            style={{ width: 68, minHeight: 48, padding: '8px 10px', borderRadius: 'var(--ath-radius-sm, 10px)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', background: 'var(--surface-2, #181d26)', color: 'var(--text, #f8fafc)', fontSize: 16, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}
          />
        </label>
        <label style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--text-muted, rgba(248,250,252,0.58))', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>Бёдра (см)</span>
          <input
            data-bb="visual-hip"
            type="number"
            step="0.5"
            placeholder="96"
            value={hipCm}
            onChange={(e) => setHipCm(e.target.value)}
            style={{ width: 68, minHeight: 48, padding: '8px 10px', borderRadius: 'var(--ath-radius-sm, 10px)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', background: 'var(--surface-2, #181d26)', color: 'var(--text, #f8fafc)', fontSize: 16, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}
          />
        </label>
        <label style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--text-muted, rgba(248,250,252,0.58))', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>Бедро (см)</span>
          <input
            data-bb="visual-thigh"
            type="number"
            step="0.5"
            placeholder="62"
            value={thighCm}
            onChange={(e) => setThighCm(e.target.value)}
            style={{ width: 68, minHeight: 48, padding: '8px 10px', borderRadius: 'var(--ath-radius-sm, 10px)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', background: 'var(--surface-2, #181d26)', color: 'var(--text, #f8fafc)', fontSize: 16, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}
          />
        </label>
        <label style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--text-muted, rgba(248,250,252,0.58))', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>Рука (см)</span>
          <input
            data-bb="visual-arm"
            type="number"
            step="0.5"
            placeholder="42"
            value={armCm}
            onChange={(e) => setArmCm(e.target.value)}
            style={{ width: 64, minHeight: 48, padding: '8px 10px', borderRadius: 'var(--ath-radius-sm, 10px)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', background: 'var(--surface-2, #181d26)', color: 'var(--text, #f8fafc)', fontSize: 16, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}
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
                  color: m.status === 'on_target' ? 'var(--accent, #00e68a)' : m.status === 'near_target' ? 'var(--warning, #ffa502)' : 'var(--danger, #ff4757)',
                }}
              >
                {m.actual} / цель {m.target}
              </span>
            </div>
          ))}
        </div>
      )}

      {analysis.trendSummary && (
        <div style={{ fontSize: 10.5, color: 'var(--info, #38bdf8)' }}>{analysis.trendSummary}</div>
      )}

      <div style={{ fontSize: 10.5, color: 'var(--text-dim, rgba(248,250,252,0.68))', lineHeight: 1.4 }}>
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
            borderRadius: 'var(--ath-radius-sm, 10px)',
            border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))',
            background: 'var(--accent-soft, rgba(0,230,138,0.14))',
            color: 'var(--accent, #00e68a)',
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
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))',
              background: 'var(--accent-soft, rgba(0,230,138,0.14))',
              color: 'var(--accent, #00e68a)',
              fontSize: 11,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            🎯 В специализацию: {analysis.recommendedSpecTargets.map((m) => muscleLabel(m)).join(', ')}
          </button>
        )}

        <label style={{ fontSize: 11, color: 'var(--info, #38bdf8)', cursor: 'pointer', minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>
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
            borderRadius: 'var(--ath-radius-sm, 10px)',
            border: '1px solid var(--info, #38bdf8)',
            background: 'var(--info-soft, rgba(56,189,248,0.14))',
            color: 'var(--info, #38bdf8)',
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
          <VideoHubLinkCard
            sport="bb"
            view={poseView}
            title="📹 Скан позы BlazePose → Видео-хаб PRO"
            returnTab="bb_diagnostics_hub"
            returnLabel="ББ чек-ин"
            onSyncResult={(res) => {
              if (res.bbSummary) {
                setPoseSummary(res.bbSummary as any);
                setPoseApplied(true);
                setSavedToast('Метрики симметрии BlazePose учтены в анализе пропорций.');
              }
            }}
          />
        </div>
      )}

      {photoUrl && (
        <img
          src={photoUrl}
          alt="Превью позинга"
          style={{ maxWidth: 160, maxHeight: 160, borderRadius: 'var(--ath-radius-sm, 10px)', objectFit: 'cover', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}
        />
      )}

      {savedToast && (
        <div data-bb="prep-visual-toast" style={{ fontSize: 11, color: 'var(--accent, #00e68a)' }}>
          {savedToast}
        </div>
      )}

      {history.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 2 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted, rgba(248,250,252,0.58))' }}>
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
                style={{ border: 'none', background: 'transparent', color: 'var(--danger, #ff4757)', cursor: 'pointer', fontSize: 11, padding: '2px 8px', minHeight: 44, minWidth: 44 }}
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
