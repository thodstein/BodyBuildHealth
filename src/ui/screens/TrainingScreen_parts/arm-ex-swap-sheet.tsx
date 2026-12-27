import React, { useMemo, useState } from 'react';
import { ARM_EXERCISES } from '../../../core/exercise-catalog-arm';
import { ARM_MUSCLES, ARM_MUSCLE_RU } from '../../../engines/arm/arm-types';
import { armExerciseWhy } from '../../../engines/arm/arm-exercise-why';
import { armEquipmentAllows } from '../../../engines/arm/arm-builder.engine';
import { scoreArmExerciseCandidate } from '../../../engines/arm/arm-exercise-selector.engine';
import { ARM_EQUIP_RU, armRu } from './arm-labels-ru';
import { ArmBadge, ArmSheet } from './arm-ui-states';

export type ArmCatalogExercise = (typeof ARM_EXERCISES)[number];

/**
 * Поисковая шторка выбора / замены упражнения ARM (все 167 упражнений каталога).
 * Без raw hex и запрещённых APK API.
 */
export function ArmExSwapSheet(props: {
  open: boolean;
  title?: string;
  targetMuscle?: string;
  currentExerciseId?: string;
  equipment?: string[];
  technique?: string;
  level?: string;
  avoidAxialLoad?: boolean;
  onSelect: (ex: ArmCatalogExercise) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [muscleFilter, setMuscleFilter] = useState<string>('all');
  const [onlyAllowedEquip, setOnlyAllowedEquip] = useState<boolean>(
    Array.isArray(props.equipment) && props.equipment.length > 0,
  );
  const [visibleLimit, setVisibleLimit] = useState(60);
  const resetLimit = () => setVisibleLimit(60);

  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    const targetLow = String(props.targetMuscle || '').toLowerCase();
    const equipList = onlyAllowedEquip && Array.isArray(props.equipment) ? props.equipment : [];
    const list = ARM_EXERCISES.filter((ex) => {
      if (q) {
        const hay = `${ex.name} ${ex.id} ${ex.targetMuscle || ''} ${ex.equipment || ''} ${ex.substitutionGroup || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (muscleFilter !== 'all') {
        const sg = String(ex.substitutionGroup || '').toLowerCase();
        const mp = String(ex.movementPattern || '').toLowerCase();
        const tm = String(ex.targetMuscle || '').toLowerCase();
        const mKey = muscleFilter.toLowerCase();
        const hit =
          sg.includes(mKey.replace('wrist_', '').replace('grip_', '')) ||
          mp.includes(mKey.split('_')[0]) ||
          tm.includes((ARM_MUSCLE_RU[muscleFilter] || '').toLowerCase().slice(0, 5));
        if (!hit) return false;
      }
      if (equipList.length > 0 && !armEquipmentAllows(String(ex.equipment || ''), equipList)) return false;
      return true;
    });
    const opts = {
      style: props.technique || '',
      level: props.level || 'intermediate',
      avoidAxialLoad: props.avoidAxialLoad,
    };
    return list
      .map((ex) => {
        let score = scoreArmExerciseCandidate(ex, opts);
        const sg = String(ex.substitutionGroup || '').toLowerCase();
        if (targetLow && (sg.includes(targetLow.split('_')[0]) || String(ex.targetMuscle || '').toLowerCase().includes(targetLow))) {
          score += 50;
        }
        if (ex.id === props.currentExerciseId) score -= 100;
        return { ex, score };
      })
      .sort((a, b) => b.score - a.score || a.ex.name.localeCompare(b.ex.name));
  }, [query, muscleFilter, onlyAllowedEquip, props.equipment, props.targetMuscle, props.currentExerciseId, props.technique, props.level, props.avoidAxialLoad]);

  return (
    <ArmSheet open={props.open} title={props.title || 'Выбор / замена упражнения'} onClose={props.onClose}>
      <div className="av2-stack" data-arm="v2-swap-sheet">
        <input
          className="av2-input"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            resetLimit();
          }}
          placeholder="Поиск: пронация, молот, пинч, блок…"
          aria-label="Поиск упражнения"
        />
        <div className="av2-row" style={{ flexWrap: 'wrap' }}>
          <button
            type="button"
            className="av2-chip"
            aria-pressed={muscleFilter === 'all'}
            onClick={() => {
              setMuscleFilter('all');
              resetLimit();
            }}
          >
            Все ({ARM_EXERCISES.length})
          </button>
          {ARM_MUSCLES.map((m) => (
            <button
              key={m}
              type="button"
              className="av2-chip"
              aria-pressed={muscleFilter === m}
              onClick={() => {
                setMuscleFilter(muscleFilter === m ? 'all' : m);
                resetLimit();
              }}
            >
              {ARM_MUSCLE_RU[m] || m}
            </button>
          ))}
        </div>
        {Array.isArray(props.equipment) && props.equipment.length > 0 ? (
          <div className="av2-row">
            <button
              type="button"
              className="av2-chip"
              aria-pressed={onlyAllowedEquip}
              onClick={() => {
                setOnlyAllowedEquip((v) => !v);
                resetLimit();
              }}
            >
              Только мой инвентарь
            </button>
          </div>
        ) : null}
        <div style={{ maxHeight: '52vh', overflow: 'auto', display: 'grid', gap: 6 }}>
          {candidates.length === 0 ? (
            <p className="av2-sub">Ничего не найдено. Сбросьте фильтр или поиск.</p>
          ) : (
            <>
              {candidates.slice(0, visibleLimit).map(({ ex }) => {
              const why = armExerciseWhy(ex.id);
              const isCur = ex.id === props.currentExerciseId;
              return (
                <button
                  key={ex.id}
                  type="button"
                  className="av2-card av2-card-tight"
                  style={{
                    textAlign: 'left',
                    width: '100%',
                    minHeight: 48,
                    cursor: 'pointer',
                    marginBottom: 0,
                  }}
                  onClick={() => {
                    props.onSelect(ex);
                    props.onClose();
                  }}
                >
                  <div className="av2-row av2-row-between">
                    <strong>{ex.name}</strong>
                    <div className="av2-row">
                      {isCur ? <ArmBadge tone="info">текущее</ArmBadge> : null}
                      <ArmBadge>{armRu(ARM_EQUIP_RU, ex.equipment, 'инвентарь')}</ArmBadge>
                      {ex.difficulty === 'advanced' ? <ArmBadge tone="warn">про</ArmBadge> : null}
                    </div>
                  </div>
                  <p className="av2-sub" style={{ marginTop: 4 }}>
                    {ex.targetMuscle || 'ARM'} · {why?.what ? String(why.what).slice(0, 72) : 'Каталог ARM'}
                  </p>
                </button>
              );
            })}
              {candidates.length > visibleLimit ? (
                <button
                  type="button"
                  className="av2-btn av2-btn-ghost"
                  data-arm="v2-swap-show-more"
                  onClick={() => setVisibleLimit((v) => v + 60)}
                >
                  Показать ещё ({candidates.length - visibleLimit})
                </button>
              ) : null}
            </>
          )}
        </div>
      </div>
    </ArmSheet>
  );
}
