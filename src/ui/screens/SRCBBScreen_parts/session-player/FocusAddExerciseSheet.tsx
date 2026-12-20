/**
 * FocusAddExerciseSheet.tsx — добавление упражнения в ЖИВУЮ сессию (гибкий зал).
 * План не меняется: упражнение живёт в сессии/дневнике. Поиск по каталогу,
 * фильтр по мышце, начальные подходы/вес/повторы/RIR.
 */
import React, { useMemo, useState } from 'react';
import { EXERCISE_CATALOG } from '../../../../core/exercise-catalog';
import { getProfileUnits, weightUnitLabel } from '../../../../core/profile-units';
import { inputWeightCanonical, inputWeightDisplay } from './player-units';
import type { Exercise } from '../../../../core/types';

export interface FocusAddExerciseInput {
  name: string;
  muscleGroup: string;
  pattern?: string;
  sets: number;
  weight: number;
  reps: number;
  rir: number;
}

const GROUP_RU: Record<string, string> = {
  chest: 'Грудь',
  back: 'Спина',
  shoulders: 'Плечи',
  biceps: 'Бицепс',
  triceps: 'Трицепс',
  legs: 'Ноги',
  quads: 'Квадрицепс',
  hamstrings: 'Бицепс бедра',
  glutes: 'Ягодицы',
  calves: 'Голени',
  core: 'Кор',
  abs: 'Пресс',
  forearms: 'Предплечья',
  arms: 'Руки',
  cardio: 'Кардио',
};

const norm = (s: unknown) =>
  String(s ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

const INPUT: React.CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  minHeight: 44,
  padding: '9px 11px',
  borderRadius: 10,
  border: '1px solid rgba(255,255,255,0.14)',
  background: 'rgba(255,255,255,0.05)',
  color: '#fff',
  fontSize: 13,
  fontWeight: 600,
};

const ROW: React.CSSProperties = {
  display: 'block',
  width: '100%',
  minHeight: 44,
  padding: '10px 12px',
  marginTop: 4,
  borderRadius: 10,
  border: '1px solid rgba(255,255,255,0.08)',
  background: 'rgba(255,255,255,0.04)',
  color: '#fff',
  fontSize: 12,
  fontWeight: 600,
  textAlign: 'left',
  cursor: 'pointer',
};

export interface FocusAddExerciseSheetProps {
  open: boolean;
  takenNames: string[];
  onClose: () => void;
  onAdd: (input: FocusAddExerciseInput) => boolean;
}

export const FocusAddExerciseSheet: React.FC<FocusAddExerciseSheetProps> = ({ open, takenNames, onClose, onAdd }) => {
  const units = getProfileUnits();
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('');
  const [picked, setPicked] = useState<Exercise | null>(null);
  const [sets, setSets] = useState(3);
  // Канон — кг; в поле храним черновик в единицах профиля, чтобы не перетирать ввод.
  const [weight, setWeight] = useState(20);
  const [weightText, setWeightText] = useState<string>(() => String(inputWeightDisplay(20, units)));
  const [weightInvalid, setWeightInvalid] = useState(false);
  const [reps, setReps] = useState(10);
  const [rir, setRir] = useState(2);
  const [error, setError] = useState('');

  const taken = useMemo(() => new Set((takenNames || []).map(norm)), [takenNames]);
  const groups = useMemo(() => {
    const out: { key: string; label: string }[] = [];
    const seen = new Set<string>();
    for (const ex of EXERCISE_CATALOG) {
      const key = String(ex.group || '').trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push({ key, label: GROUP_RU[key] || key });
      if (out.length >= 14) break;
    }
    return out;
  }, []);
  const q = norm(query);
  const results = useMemo(() => {
    return EXERCISE_CATALOG.filter((ex) => {
      if (group && ex.group !== group) return false;
      if (q && !norm(ex.name).includes(q)) return false;
      return true;
    }).slice(0, 40);
  }, [q, group]);

  if (!open) return null;

  const close = () => {
    setQuery('');
    setGroup('');
    setPicked(null);
    setError('');
    onClose();
  };

  const submit = () => {
    if (!picked) return;
    if (taken.has(norm(picked.name))) {
      setError('Такое упражнение уже есть в тренировке');
      return;
    }
    if (weightInvalid || !(Number(weight) >= 0) || !(Number(reps) > 0) || !(Number(sets) > 0)) {
      setError('Проверьте вес, повторы и число подходов');
      return;
    }
    const ok = onAdd({
      name: picked.name,
      muscleGroup: GROUP_RU[picked.group] || picked.group || 'Другое',
      pattern: picked.group || '',
      sets: Math.max(1, Math.min(20, Math.round(Number(sets) || 1))),
      weight: Math.max(0, Number(weight) || 0),
      reps: Math.max(1, Math.min(100, Math.round(Number(reps) || 1))),
      rir: Math.max(0, Math.min(10, Math.round(Number(rir) || 0))),
    });
    if (ok) close();
    else setError('Не удалось добавить упражнение');
  };

  return (
    <div
      data-sheet="add-exercise"
      role="dialog"
      aria-modal="true"
      aria-label="Добавить упражнение"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 80,
        background: 'rgba(0,0,0,0.62)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        padding: '12px 12px calc(12px + env(safe-area-inset-bottom, 0px))',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 480,
          maxHeight: '88vh',
          display: 'flex',
          flexDirection: 'column',
          background: '#141821',
          border: '1px solid rgba(255,255,255,0.12)',
          borderRadius: 18,
          padding: 14,
          boxShadow: '0 18px 44px rgba(0,0,0,0.5)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ flex: 1, color: '#fff', fontSize: 15, fontWeight: 800 }}>＋ Упражнение в тренировку</div>
          <button
            type="button"
            aria-label="Закрыть добавление упражнения"
            onClick={close}
            style={{
              minWidth: 44,
              minHeight: 44,
              borderRadius: 12,
              border: '1px solid rgba(255,255,255,0.14)',
              background: 'rgba(255,255,255,0.05)',
              color: '#fff',
              fontSize: 14,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </div>
        <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.65)', marginTop: 4, lineHeight: 1.4 }}>
          Только эта тренировка — план не изменится. Упражнение появится в сессии и дневнике.
        </div>

        <input
          type="search"
          aria-label="Поиск упражнения"
          placeholder="Поиск: жим, тяга, присед…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{ ...INPUT, marginTop: 10 }}
        />
        <div style={{ display: 'flex', gap: 6, overflowX: 'auto', padding: '8px 0' }} role="tablist" aria-label="Мышца">
          <button
            type="button"
            role="tab"
            aria-selected={!group}
            onClick={() => setGroup('')}
            style={{
              flex: '0 0 auto',
              minHeight: 44,
              padding: '8px 12px',
              borderRadius: 20,
              border: !group ? '1px solid var(--accent, #00e68a)' : '1px solid rgba(255,255,255,0.12)',
              background: !group ? 'rgba(0,230,138,0.12)' : 'rgba(255,255,255,0.04)',
              color: !group ? 'var(--accent, #00e68a)' : '#fff',
              fontSize: 11,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            Все
          </button>
          {groups.map((g) => {
            const active = group === g.key;
            return (
              <button
                key={g.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setGroup(g.key)}
                style={{
                  flex: '0 0 auto',
                  minHeight: 44,
                  padding: '8px 12px',
                  borderRadius: 20,
                  border: active ? '1px solid var(--accent, #00e68a)' : '1px solid rgba(255,255,255,0.12)',
                  background: active ? 'rgba(0,230,138,0.12)' : 'rgba(255,255,255,0.04)',
                  color: active ? 'var(--accent, #00e68a)' : '#fff',
                  fontSize: 11,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {g.label}
              </button>
            );
          })}
        </div>

        <div style={{ overflowY: 'auto', flex: '1 1 auto', minHeight: 120, maxHeight: 260, paddingRight: 2 }}>
          {results.length === 0 && (
            <div style={{ color: 'rgba(255,255,255,0.65)', fontSize: 12, padding: '12px 0' }}>
              Ничего не найдено — измените запрос или фильтр
            </div>
          )}
          {results.map((ex) => {
            const already = taken.has(norm(ex.name));
            const active = picked?.id === ex.id;
            return (
              <button
                key={ex.id}
                type="button"
                data-act="add-exercise-pick"
                disabled={already}
                onClick={() => {
                  setPicked(ex);
                  const nextWeight = ex.weight != null && Number(ex.weight) > 0 ? Number(ex.weight) : 20;
                  setWeight(nextWeight);
                  setWeightInvalid(false);
                  setWeightText(String(inputWeightDisplay(nextWeight, units)));
                  setReps(ex.reps != null && Number(ex.reps) > 0 ? Number(ex.reps) : 10);
                  setSets(ex.sets != null && Number(ex.sets) > 0 ? Number(ex.sets) : 3);
                  setError('');
                }}
                style={{
                  ...ROW,
                  border: active ? '1px solid var(--accent, #00e68a)' : '1px solid rgba(255,255,255,0.08)',
                  background: active ? 'rgba(0,230,138,0.10)' : 'rgba(255,255,255,0.04)',
                  opacity: already ? 0.4 : 1,
                  cursor: already ? 'not-allowed' : 'pointer',
                }}
              >
                <span style={{ display: 'block' }}>{ex.name}</span>
                <span style={{ display: 'block', fontSize: 10, color: 'rgba(255,255,255,0.55)', marginTop: 2 }}>
                  {GROUP_RU[ex.group] || ex.group}
                  {ex.equipment ? ` · ${ex.equipment}` : ''}
                  {already ? ' · уже в тренировке' : ''}
                </span>
              </button>
            );
          })}
        </div>

        {picked && (
          <div
            data-sheet="add-exercise-form"
            style={{
              marginTop: 10,
              padding: 10,
              borderRadius: 12,
              border: '1px solid rgba(255,255,255,0.10)',
              background: 'rgba(255,255,255,0.03)',
            }}
          >
            <div style={{ color: '#fff', fontSize: 12, fontWeight: 800, marginBottom: 8 }}>{picked.name}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
              <label style={{ fontSize: 10, color: 'rgba(255,255,255,0.65)', fontWeight: 700 }}>
                Подходы
                <input
                  aria-label="Число подходов"
                  style={{ ...INPUT, marginTop: 4, padding: '8px 4px', textAlign: 'center' }}
                  type="number"
                  min={1}
                  max={20}
                  value={sets}
                  onChange={(e) => setSets(Number(e.target.value) || 1)}
                />
              </label>
              <label style={{ fontSize: 10, color: 'rgba(255,255,255,0.65)', fontWeight: 700 }}>
                Вес, {weightUnitLabel(units)}
                <input
                  aria-label="Вес нового упражнения"
                  style={{ ...INPUT, marginTop: 4, padding: '8px 4px', textAlign: 'center' }}
                  type="text"
                  inputMode="decimal"
                  value={weightText}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setWeightText(raw);
                    const trimmed = raw.trim();
                    if (trimmed === '') {
                      setWeightInvalid(false);
                      setWeight(0);
                      return;
                    }
                    const parsed = Number(trimmed.replace(',', '.'));
                    if (!Number.isFinite(parsed)) {
                      setWeightInvalid(true);
                      return;
                    }
                    setWeightInvalid(false);
                    setWeight(inputWeightCanonical(parsed, units));
                  }}
                />
              </label>
              <label style={{ fontSize: 10, color: 'rgba(255,255,255,0.65)', fontWeight: 700 }}>
                Повторы
                <input
                  aria-label="Повторы нового упражнения"
                  style={{ ...INPUT, marginTop: 4, padding: '8px 4px', textAlign: 'center' }}
                  type="number"
                  min={1}
                  max={100}
                  value={reps}
                  onChange={(e) => setReps(Number(e.target.value) || 1)}
                />
              </label>
              <label style={{ fontSize: 10, color: 'rgba(255,255,255,0.65)', fontWeight: 700 }}>
                RIR
                <input
                  aria-label="RIR нового упражнения"
                  style={{ ...INPUT, marginTop: 4, padding: '8px 4px', textAlign: 'center' }}
                  type="number"
                  min={0}
                  max={10}
                  value={rir}
                  onChange={(e) => setRir(Number(e.target.value) || 0)}
                />
              </label>
            </div>
            {error && (
              <div role="alert" style={{ color: '#fca5a5', fontSize: 11, fontWeight: 600, marginTop: 8 }}>
                {error}
              </div>
            )}
            <button
              type="button"
              data-act="add-exercise-confirm"
              onClick={submit}
              style={{
                width: '100%',
                minHeight: 48,
                marginTop: 10,
                borderRadius: 12,
                border: 'none',
                background: 'var(--accent, #00e68a)',
                color: '#0a0a0a',
                fontSize: 13,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              ✓ Добавить в тренировку
            </button>
          </div>
        )}
        {!picked && error && (
          <div role="alert" style={{ color: '#fca5a5', fontSize: 11, fontWeight: 600, marginTop: 8 }}>
            {error}
          </div>
        )}
      </div>
    </div>
  );
};
