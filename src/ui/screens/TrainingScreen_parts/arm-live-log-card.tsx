import React, { useEffect, useMemo, useState } from 'react';
import { localIsoDate } from '../../../core/local-date';
import {
  armLivePainSummary,
  loadArmLivePain,
  saveArmLiveLogToDiary,
  type ArmLiveSetInput,
} from '../../../engines/arm/arm-live-log.engine';
import { armConsentGranted } from '../../../engines/arm/arm-consent';
import { armL, armLDeep, armLocalize, armPick, useArmLang } from '../../../data/arm-i18n';

interface LiveDayExercise {
  name: string;
  muscleGroup?: string;
  targetSets?: Array<{ weight?: number; reps?: number; rir?: number; holdSec?: number; holdSeconds?: number }>;
}

/**
 * ARM live-лог внутри SessionPlayer (track === 'arm'):
 * подходы (вес/повторы/RIR/холд) → общий дневник (workout-logger → loadHubDiarySessions),
 * боль локтя/запястья (0..10) → `he_arm_live_pain_v1` под согласием ARM.
 * Карточка компактная и необязательная: обычный плеер продолжает работать сам.
 */
export function ArmLiveLogCard(props: {
  days: Array<{ label?: string; exercises?: LiveDayExercise[] }>;
  dayIdx: number;
  weekNumber: number;
  focus: string;
  onSaved?: () => void;
}) {
  const locale = useArmLang();
  const day = props.days?.[props.dayIdx] || props.days?.[0];
  const exercises = useMemo(
    () => (Array.isArray(day?.exercises) ? day!.exercises! : []).filter((e) => e && e.name),
    [day],
  );
  const [open, setOpen] = useState(false);
  const [exIdx, setExIdx] = useState(0);
  const [rows, setRows] = useState<
    Array<{
      weightKg: string;
      reps: string;
      rir: string;
      holdSec: string;
      exerciseName: string;
      muscleGroup: string;
    }>
  >([]);
  const [weight, setWeight] = useState('');
  const [reps, setReps] = useState('');
  const [rir, setRir] = useState('');
  const [holdSec, setHoldSec] = useState('');
  const [elbow, setElbow] = useState('');
  const [wrist, setWrist] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const consent = armConsentGranted();
  // Сброс индекса и черновиков при смене дня (не пишем подходы в чужое упражнение).
  useEffect(() => {
    setExIdx(0);
    setWeight('');
    setReps('');
    setRir('');
    setHoldSec('');
  }, [props.dayIdx]);
  // Не мемоизируем: после сохранения боли сводка должна обновиться сразу.
  const painSummary = armLivePainSummary(loadArmLivePain());

  const current = exercises[Math.min(exIdx, Math.max(0, exercises.length - 1))];
  const target = current?.targetSets?.[0];
  const prefill = () => {
    if (!target) return;
    setWeight(target.weight != null ? String(target.weight) : '');
    setReps(target.reps != null ? String(target.reps) : '');
    setRir(target.rir != null ? String(target.rir) : '');
    const h = target.holdSec ?? target.holdSeconds;
    setHoldSec(h != null ? String(h) : '');
  };
  const addRow = () => {
    if (!current) return;
    const w = Number(weight.replace(',', '.'));
    const r = Number(reps);
    const h = holdSec.trim() !== '' ? Number(holdSec) : undefined;
    if (!Number.isFinite(w) || w < 0 || w > 500) {
      setMsg('Вес должен быть 0..500 кг (0 — собственный вес/изометрия).');
      return;
    }
    if ((!Number.isFinite(r) || r <= 0 || r > 100) && !(w === 0 && h != null && Number.isFinite(h) && h >= 1)) {
      setMsg('Повторы должны быть 1..100 (или вес 0 + холд ≥1 с).');
      return;
    }
    setRows((prev) => [
      ...prev,
      {
        weightKg: weight,
        reps: Number.isFinite(r) && r > 0 ? reps : '1',
        rir,
        holdSec,
        exerciseName: current.name,
        muscleGroup: current.muscleGroup || 'arm',
      },
    ]);
    setMsg(null);
  };
  const save = () => {
    const byExercise = new Map<string, ArmLiveSetInput>();
    for (const r of rows) {
      if (!r.exerciseName) continue;
      const list = byExercise.get(r.exerciseName) || {
        exerciseName: r.exerciseName,
        muscleGroup: r.muscleGroup || 'arm',
        sets: [],
      };
      list.sets.push({
        weightKg: Number(r.weightKg.replace(',', '.')),
        reps: Number(r.reps),
        ...(r.rir.trim() !== '' && Number.isFinite(Number(r.rir)) ? { rir: Number(r.rir) } : {}),
        ...(r.holdSec.trim() !== '' && Number.isFinite(Number(r.holdSec)) ? { holdSec: Number(r.holdSec) } : {}),
      });
      byExercise.set(r.exerciseName, list);
    }
    const clampPain = (raw: string): number | undefined => {
      if (raw.trim() === '') return undefined;
      const n = Number(raw);
      return Number.isFinite(n) ? Math.max(0, Math.min(10, Math.round(n))) : undefined;
    };
    const e = clampPain(elbow);
    const w = clampPain(wrist);
    if (rows.length === 0 && e === undefined && w === undefined) {
      setMsg('Добавьте хотя бы подход или отметьте боль.');
      return;
    }
    const res = saveArmLiveLogToDiary({
      weekNumber: props.weekNumber,
      focus: props.focus,
      dateIso: localIsoDate(),
      dayLabel: day?.label || '',
      exercises: Array.from(byExercise.values()),
      ...(e !== undefined ? { elbowPain010: e } : {}),
      ...(w !== undefined ? { wristPain010: w } : {}),
    });
    const parts: string[] = [];
    if (res.setsLogged > 0) parts.push(armL(`подходов в дневник: ${res.setsLogged}`));
    if (res.skippedSets > 0) parts.push(armL(`пропущено: ${res.skippedSets}`));
    if (res.painSaved) parts.push(armL('боль сохранена'));
    if (res.errors.length) parts.push(armLDeep(res.errors.slice(0, 2)).join('; '));
    setMsg(parts.join(' · ') || armL('Нет данных для сохранения.'));
    if (res.saved) {
      setRows([]);
      setElbow('');
      setWrist('');
      props.onSaved?.();
    }
  };

  if (exercises.length === 0) return null;

  return (
    <div
      className="ath-scope"
      data-arm="live-log"
      style={{
        marginBottom: 10,
        borderRadius: 'var(--ath-radius, 14px)',
        border: '1px solid var(--border-subtle)',
        background: 'var(--surface-2)',
        padding: '8px 10px',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <strong style={{ fontSize: 12 }}>{armL('ARM live-лог')}</strong>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          style={{
            minHeight: 44,
            padding: '6px 10px',
            borderRadius: 'var(--ath-radius-sm, 10px)',
            border: '1px solid var(--border-subtle)',
            background: 'var(--surface-3)',
            color: 'var(--text)',
            fontSize: 11,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          {open ? armL('Свернуть') : armL('Открыть')}
        </button>
      </div>
      {!open ? (
        <div style={{ fontSize: 10, opacity: 0.8, marginTop: 2 }}>
          {painSummary.lastElbow != null || painSummary.lastWrist != null
            ? armL(
                `Последняя боль: локоть ${painSummary.lastElbow ?? '—'}/10 · запястье ${painSummary.lastWrist ?? '—'}/10`,
              )
            : armL('Подходы (вес/повторы/RIR/холд) и боль локтя/запястья — по желанию.')}
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
          <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
            {exercises.map((e, i) => (
              <button
                key={`${e.name}-${i}`}
                type="button"
                aria-pressed={i === exIdx}
                onClick={() => {
                  setExIdx(i);
                  setMsg(null);
                }}
                style={{
                  minHeight: 44,
                  padding: '6px 10px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  border: i === exIdx ? '1px solid var(--accent-line)' : '1px solid var(--border-subtle)',
                  background: i === exIdx ? 'var(--accent-soft)' : 'var(--surface-3)',
                  color: i === exIdx ? 'var(--accent)' : 'var(--text)',
                  fontSize: 11,
                  whiteSpace: 'nowrap',
                  cursor: 'pointer',
                }}
              >
                {armLocalize(locale, e.name)}
              </button>
            ))}
          </div>
          <div style={{ fontSize: 10, opacity: 0.8 }}>
            {armLocalize(locale, current?.name || '')}
            {target
              ? ' ' + armL(`· цель: ${target.weight ?? 0} кг × ${target.reps ?? 0}, RIR ${target.rir ?? '—'}`)
              : ''}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            {(
              [
                ['Вес, кг', weight, setWeight, 'decimal'],
                ['Повторы', reps, setReps, 'numeric'],
                ['RIR', rir, setRir, 'numeric'],
                ['Холд, с', holdSec, setHoldSec, 'numeric'],
              ] as const
            ).map(([label, val, set, mode]) => (
              <label
                key={label}
                style={{
                  display: 'grid',
                  gap: 2,
                  fontSize: 11,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  color: 'var(--text-muted)',
                  minWidth: 68,
                }}
              >
                <span>{armL(label)}</span>
                <input
                  value={val}
                  inputMode={mode as any}
                  onChange={(e) => set(e.target.value.replace(/[^\d.,]/g, ''))}
                  aria-label={armL(label)}
                  style={{
                    minHeight: 48,
                    width: 72,
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--surface-1)',
                    color: 'var(--text)',
                    padding: '6px 8px',
                    fontSize: 16,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                />
              </label>
            ))}
            <button
              type="button"
              onClick={prefill}
              style={{
                minHeight: 44,
                padding: '6px 10px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                border: '1px solid var(--border-subtle)',
                background: 'var(--surface-3)',
                color: 'var(--text)',
                fontSize: 11,
                cursor: 'pointer',
              }}
            >
              {armL('Цель')}
            </button>
            <button
              type="button"
              onClick={addRow}
              style={{
                minHeight: 44,
                padding: '6px 12px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                border: '1px solid var(--accent-line)',
                background: 'var(--accent-soft)',
                color: 'var(--accent)',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {armL('+ подход')}
            </button>
          </div>
          {rows.length > 0 ? (
            <div style={{ display: 'grid', gap: 4, fontSize: 11 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <strong>
                  {armL('Записано (')}
                  {rows.length}):
                </strong>
                <button
                  type="button"
                  onClick={() => setRows([])}
                  style={{
                    minHeight: 44,
                    padding: '4px 10px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    border: '1px solid var(--border-subtle)',
                    background: 'transparent',
                    color: 'var(--text-muted)',
                    fontSize: 11,
                    cursor: 'pointer',
                  }}
                >
                  {armL('Очистить')}
                </button>
              </div>
              {rows.map((r, i) => (
                <div
                  key={`${r.exerciseName}-${i}`}
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}
                >
                  <span>
                    {i + 1}) {armLocalize(locale, r.exerciseName)}: {r.weightKg}×{r.reps}
                    {r.rir ? ` RIR${r.rir}` : ''}
                    {r.holdSec ? ` ${r.holdSec}${armPick(locale, 'с', 's')}` : ''}
                  </span>
                  <button
                    type="button"
                    aria-label={armL(`Удалить подход ${i + 1}`)}
                    onClick={() => setRows((prev) => prev.filter((_, idx) => idx !== i))}
                    style={{
                      minWidth: 44,
                      minHeight: 44,
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      border: '1px solid var(--border-subtle)',
                      background: 'transparent',
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                      fontSize: 13,
                    }}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          ) : null}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            {(
              [
                ['Боль локтя 0–10', elbow, setElbow],
                ['Боль запястья 0–10', wrist, setWrist],
              ] as const
            ).map(([label, val, set]) => (
              <label
                key={label}
                style={{
                  display: 'grid',
                  gap: 2,
                  fontSize: 11,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  color: 'var(--text-muted)',
                }}
              >
                <span>{armL(label)}</span>
                <input
                  value={val}
                  inputMode="numeric"
                  onChange={(e) => {
                    const digits = e.target.value.replace(/[^\d]/g, '').slice(0, 2);
                    if (digits === '') {
                      set('');
                      return;
                    }
                    set(String(Math.max(0, Math.min(10, Number(digits)))));
                  }}
                  aria-label={armL(label)}
                  style={{
                    minHeight: 48,
                    width: 96,
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--surface-1)',
                    color: 'var(--text)',
                    padding: '6px 8px',
                    fontSize: 16,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                />
              </label>
            ))}
            <button
              type="button"
              onClick={save}
              style={{
                minHeight: 44,
                padding: '6px 12px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                border: '1px solid var(--accent-line)',
                background: 'var(--accent-soft)',
                color: 'var(--accent)',
                fontSize: 12,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {armL('Сохранить live-лог')}
            </button>
          </div>
          {!consent ? (
            <div style={{ fontSize: 10, opacity: 0.75 }}>
              {armL(
                'Боль локтя/запястья сохраняется только при согласии ARM на health-данные; подходы в дневник — без гейта.',
              )}
            </div>
          ) : null}
          {msg ? (
            <div role="status" style={{ fontSize: 11 }}>
              {armL(msg)}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
