/**
 * arm-hub-pick.tsx — инлайн-блок «методы с выбором упражнения» для табов движения
 * (паритет с ТА top3Block): выбираешь упражнение → оно идёт первым в инъекцию и мост.
 * Чистая презентация; логика предпочтения (persist/plumbing) — в ArmDiagnosticsHub.
 */
import React from 'react';
import type { ArmWeakPoint } from '../../../engines/arm/arm-biomechanics.engine';
import { Icon } from '../../kit/Icon';
import { armExerciseRu, armL } from './arm-hub-shared';
import { useArmLang } from '../../../data/arm-i18n';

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
    <div data-arm="wp-top3" className="ad-pick">
      <div className="ad-muted ad-pick-title">
        {armL('Методы с выбором упражнения ')}
        {pref ? armL('· выбрано') : armL('· нажми — пойдёт первым в план')}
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
            className="ad-pick-btn"
          >
            <span aria-hidden className="ad-pick-star">
              <Icon name="star" size={16} />
            </span>
            <b className="ad-pick-name">{armL(armExerciseRu(t.id))}</b>
            <span className="ad-pick-score">
              {armL('балл ')}
              {t.score}
            </span>
            <span className="ad-pick-state">{sel ? <Icon name="check" size={14} /> : armL('Выбрать')}</span>
          </button>
        );
      })}
    </div>
  );
}
