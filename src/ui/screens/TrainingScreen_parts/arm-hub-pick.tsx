/**
 * arm-hub-pick.tsx — инлайн-блок «методы с выбором упражнения» для табов движения
 * (паритет с ТА top3Block): выбираешь упражнение → оно идёт первым в инъекцию и мост.
 * Чистая презентация; логика предпочтения (persist/plumbing) — в ArmDiagnosticsHub.
 */
import React from 'react';
import type { ArmWeakPoint } from '../../../engines/arm/arm-biomechanics.engine';
import { armExerciseRu } from './arm-hub-shared';
import { armL, useArmLang } from '../../../data/arm-i18n';

export function ArmPickBlock({
  wp,
  top,
  pref,
  onPick,
}: {
  wp: ArmWeakPoint;
  top: Array<{ id: string; score: number; reason?: string }>;
  pref?: string;
  onPick: (wp: ArmWeakPoint, id: string) => void;
}) {
  useArmLang();
  if (!top || !top.length) return null;
  return (
    <div
      data-arm="wp-top3"
      style={{
        marginTop: 6,
        padding: '6px 8px',
        borderRadius: 10,
        background: 'rgba(var(--ad-c-blue-strong-rgb), 0.06)',
        border: '1px solid rgba(var(--ad-c-blue-strong-rgb), 0.16)',
      }}
    >
      <div className="ad-muted" style={{ fontWeight: 700 }}>
        {armL('🏋️ Методы с выбором упражнения ')}
        {pref ? armL('· ⭐ выбрано') : armL('· нажми — пойдёт первым в план')}
      </div>
      {top.map((t) => {
        const sel = pref === t.id;
        return (
          <button
            key={t.id}
            type="button"
            data-arm="wp-pick"
            data-selected={sel ? 'true' : 'false'}
            aria-pressed={sel}
            aria-label={`${sel ? armL('Выбрано') : armL('Выбрать')}: ${armL(armExerciseRu(t.id))}`}
            onClick={() => onPick(wp, t.id)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              width: '100%',
              minHeight: 44,
              marginTop: 4,
              padding: '6px 8px',
              borderRadius: 10,
              cursor: 'pointer',
              textAlign: 'left',
              color: 'var(--ad-text)',
              background: sel
                ? 'linear-gradient(135deg, rgba(var(--ad-c-blue-strong-rgb), 0.16), rgba(var(--ad-c-purple-rgb), 0.06))'
                : 'var(--ad-bg3)',
              border: sel ? '2px solid rgba(var(--ad-c-blue-strong-rgb), 0.65)' : '1px solid var(--ad-edge)',
            }}
          >
            <span
              aria-hidden
              style={{
                minWidth: 32,
                minHeight: 32,
                borderRadius: 8,
                border: '1px solid rgba(var(--ad-c-blue-strong-rgb), 0.4)',
                background: sel ? 'rgba(var(--ad-c-blue-strong-rgb), 0.25)' : 'transparent',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 14,
                flexShrink: 0,
              }}
            >
              {sel ? '⭐' : '☆'}
            </span>
            <b style={{ flex: 1, minWidth: 0, fontSize: 12 }}>{armL(armExerciseRu(t.id))}</b>
            <span style={{ fontSize: 11, color: 'var(--ad-c-blue)', fontWeight: 800 }}>
              {armL('балл ')}
              {t.score}
            </span>
            <span
              style={{
                fontSize: 11,
                fontWeight: 800,
                color: sel ? 'var(--ad-c-blue)' : 'var(--ad-text)',
              }}
            >
              {sel ? '✓' : armL('Выбрать')}
            </span>
          </button>
        );
      })}
    </div>
  );
}
