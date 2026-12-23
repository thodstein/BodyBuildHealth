/**
 * BbPreBuildPreviewBar.tsx — превью ожидаемого недельного объёма (vs MEV/MRV)
 * ДО сборки плана + 3 шаблона специализаций в 1 клик.
 * Все цвета — строго через CSS-токены `var(--token, #fallback)`.
 */
import React, { useMemo } from 'react';
import { getVolumeLandmarks } from '../../../engines/volume-landmarks.engine';
import { AthIcon } from '../../kit/athletic-ui';
import type { NativeIconName } from '../../native/NativeIcons';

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

const SPEC_PRESETS: Array<{ id: string; label: string; icon: NativeIconName; targets: string[] }> = [
  { id: 'arms_delts', label: 'Руки + Дельты', icon: 'dumbbell', targets: ['biceps', 'shoulders'] },
  { id: 'upper_chest_back', label: 'Грудь + Спина', icon: 'zap', targets: ['chest', 'back'] },
  { id: 'glutes_hams', label: 'Ягодицы + Бицепс б.', icon: 'target', targets: ['glutes', 'hamstrings'] },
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
    <section
      data-bb="prebuild-volume-preview"
      className="ath-card"
      style={{ margin: '8px 0 10px' }}
    >
      <div className="ath-card__head" style={{ marginBottom: 8 }}>
        <span className="ath-card__icon" aria-hidden="true">
          <AthIcon name="chart" size={16} />
        </span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="ath-card__title">Прогноз недельного объёма</div>
          <div className="ath-card__sub">До сборки · {bbDays} дн/нед · ориентир подходов к MRV</div>
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
        {rows.map((r) => {
          const tone =
            r.proj > r.mrv
              ? 'ath-badge--danger'
              : r.proj < r.mev
                ? 'ath-badge--warn'
                : r.isSpec
                  ? 'ath-badge--accent'
                  : 'ath-badge--info';
          return (
            <span key={r.id} className={`ath-badge ath-num ${tone}`}>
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
            className="ath-btn"
            onClick={() => onApplySpecPreset(p.targets, p.label)}
            style={{ fontSize: 12, padding: '8px 12px' }}
          >
            <AthIcon name={p.icon} size={14} />
            <span>{p.label}</span>
          </button>
        ))}
      </div>
    </section>
  );
};
