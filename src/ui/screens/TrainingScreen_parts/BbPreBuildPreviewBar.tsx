/**
 * BbPreBuildPreviewBar.tsx — превью ожидаемого недельного объёма (vs MEV/MRV)
 * ДО сборки плана + 3 шаблона специализаций в 1 клик.
 * Все цвета — строго через CSS-токены `var(--token, #fallback)`.
 */
import React, { useMemo } from 'react';
import { getVolumeLandmarks } from '../../../engines/volume-landmarks.engine';

export interface BbPreBuildPreviewBarProps {
  bbDays: number;
  bbLevel: string;
  bbGoal: string;
  specBlocks: Array<{ id: string; weeks: number; targets: string[]; tradeoffMode: 'none' | 'reduce_direct_to_floor' | 'remove_direct_when_indirect_covers_floor'; donors: string[] }>;
  onApplySpecPreset: (targets: string[], label: string) => void;
}

const PREVIEW_MUSCLES: Array<{ id: string; label: string }> = [
  { id: 'chest', label: 'Грудь' },
  { id: 'back', label: 'Спина' },
  { id: 'quads', label: 'Квадр.' },
  { id: 'hamstrings', label: 'Бицепс б.' },
  { id: 'shoulders', label: 'Дельты' },
  { id: 'biceps', label: 'Бицепс' },
  { id: 'triceps', label: 'Трицепс' },
];

const SPEC_PRESETS: Array<{ id: string; label: string; targets: string[] }> = [
  { id: 'arms_delts', label: '💪 Руки + Дельты', targets: ['biceps', 'shoulders'] },
  { id: 'upper_chest_back', label: '🔥 Грудь + Спина', targets: ['chest', 'back'] },
  { id: 'glutes_hams', label: '🍑 Ягодицы + ББ', targets: ['glutes', 'hamstrings'] },
];

export const BbPreBuildPreviewBar: React.FC<BbPreBuildPreviewBarProps> = ({
  bbDays,
  bbLevel,
  bbGoal,
  specBlocks,
  onApplySpecPreset,
}) => {
  const activeTargets = useMemo(
    () => new Set(specBlocks.flatMap((b) => b.targets || []).map((t) => String(t).toLowerCase())),
    [specBlocks],
  );

  const rows = useMemo(() => {
    const lvl = bbLevel === 'enhanced' ? 'advanced' : bbLevel === 'beginner' || bbLevel === 'advanced' ? bbLevel : 'intermediate';
    const dayScale = Math.max(0.6, Math.min(1.15, (Number(bbDays) || 4) / 4));
    const goalScale = bbGoal === 'cut' ? 0.78 : bbGoal === 'maintenance' ? 0.65 : 1.0;
    return PREVIEW_MUSCLES.map(({ id, label }) => {
      const lm = getVolumeLandmarks(lvl, id) || { mev: 8, mav: 14, mrv: 20 };
      const isSpec = activeTargets.has(id);
      const specMult = isSpec ? 1.2 : activeTargets.size > 0 ? 0.85 : 1.0;
      const proj = Math.max(4, Math.round(lm.mav * dayScale * goalScale * specMult));
      return { id, label, proj, mev: lm.mev, mrv: lm.mrv, isSpec };
    });
  }, [bbDays, bbLevel, bbGoal, activeTargets]);

  return (
    <div
      data-bb="prebuild-volume-preview"
      style={{
        marginTop: 8,
        marginBottom: 8,
        padding: 10,
        borderRadius: 12,
        background: 'var(--card-bg, rgba(24,24,27,0.45))',
        border: '1px solid var(--border, rgba(255,255,255,0.1))',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--info, #38bdf8)' }}>
        📊 Прогноз недельного объёма (до сборки · {bbDays} дн/нед)
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {rows.map((r) => {
          const color =
            r.proj > r.mrv
              ? 'var(--danger, #fda4af)'
              : r.proj < r.mev
                ? 'var(--warning, #fbbf24)'
                : r.isSpec
                  ? 'var(--accent, #00e68a)'
                  : 'var(--info, #7dd3fc)';
          return (
            <span
              key={r.id}
              style={{
                fontSize: 10,
                fontWeight: 700,
                padding: '3px 7px',
                borderRadius: 8,
                background: 'var(--surface-subtle, rgba(255,255,255,0.04))',
                border: `1px solid ${color}`,
                color,
              }}
            >
              {r.isSpec ? '★ ' : ''}
              {r.label}: ~{r.proj}/{r.mrv}
            </span>
          );
        })}
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} data-bb="spec-quick-presets">
        {SPEC_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onApplySpecPreset(p.targets, p.label)}
            style={{
              minHeight: 44,
              padding: '6px 10px',
              borderRadius: 10,
              cursor: 'pointer',
              fontSize: 10,
              fontWeight: 800,
              border: '1px solid var(--border, rgba(255,255,255,0.16))',
              background: 'var(--surface-subtle, rgba(255,255,255,0.05))',
              color: 'var(--text, #fff)',
            }}
          >
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
};
