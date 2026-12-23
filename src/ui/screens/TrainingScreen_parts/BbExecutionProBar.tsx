/**
 * BbExecutionProBar.tsx — PRO-панель проведения тренировки ББ-авто в `ExecutionZone`:
 *  1) Экспресс-режим (35–45 мин): суперсеты на изоляции + отдых 60с (с откатом).
 *  2) Быстрая замена занятого тренажёра с пересчётом веса и выбором по SFR.
 *  3) Ощущения после упражнения (Памп / Крепатура / Сустав → ±1 сет и sfr_swap).
 *
 * Все цвета — строго через CSS-токены `var(--token, #fallback)`.
 */
import React, { useMemo, useState } from 'react';
import { EXERCISE_CATALOG } from '../../../core/exercise-catalog';
import { trueMuscleOf } from '../../../engines/movement-pattern';
import { sfrOf } from '../../../engines/bb/bb-sfr-db';
import {
  compressRuntimeForExpressMode,
  persistClosedLoopRuntime,
} from '../../../engines/bb/bb-closed-loop.engine';
import {
  normalizeSfrExerciseKey,
  recordPersonalSfrObservation,
  suggestNextWeekSetDelta,
} from '../../../engines/bb/bb-personal-sfr.engine';
import { notifyIntelUpdated } from '../../../engines/pro/intel-signals.engine';

const EXPRESS_BACKUP_KEY = 'he_bb_express_backup_v1';

export interface BbExecutionProBarProps {
  runtime: { days?: any[]; [k: string]: any } | null;
  dayIndex: number;
  onRuntimeUpdated: () => void;
}

function calcTransferRatio(fromName: string, toEq: unknown): number {
  const f = fromName.toLowerCase();
  const eq = (Array.isArray(toEq) ? toEq.join(' ') : String(toEq || '')).toLowerCase();
  if (/штанг|barbell|жим лёжа|жим лежа|присед/.test(f) && eq.includes('dumbbell')) return 0.72;
  if (/трен|машин|machine|блок|cable|смит|smith/.test(f) && !/machine|cable|smith/.test(eq)) return 0.78;
  return 0.9;
}

function roundHalfKg(kg: number): number {
  return Math.max(0, Math.round(kg * 2) / 2);
}

const PILL_BTN: React.CSSProperties = {
  minHeight: 44,
  padding: '6px 10px',
  borderRadius: 10,
  cursor: 'pointer',
  fontSize: 10,
  fontWeight: 800,
  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
  background: 'var(--surface-subtle, rgba(255,255,255,0.05))',
  color: 'var(--text, #fff)',
};

export const BbExecutionProBar: React.FC<BbExecutionProBarProps> = ({
  runtime,
  dayIndex,
  onRuntimeUpdated,
}) => {
  const [panel, setPanel] = useState<'none' | 'swap' | 'sfr'>('none');
  const [selectedEi, setSelectedEi] = useState<number>(0);
  const [pump, setPump] = useState<number>(4);
  const [soreness, setSoreness] = useState<number>(2);
  const [joint, setJoint] = useState<number>(0);
  const [msg, setMsg] = useState<string | null>(null);

  const day = Array.isArray(runtime?.days) ? runtime!.days[dayIndex] : null;
  const exercises: any[] = Array.isArray(day?.exercises) ? day.exercises : [];
  const isExpress = Boolean(day?.expressMode);

  const safeEi = Math.min(Math.max(0, selectedEi), Math.max(0, exercises.length - 1));
  const activeEx = exercises[safeEi] ?? null;

  const swapAlternatives = useMemo(() => {
    if (!activeEx) return [];
    const curName = String(activeEx.name || activeEx.exerciseName || '').trim();
    const curLow = curName.toLowerCase();
    const muscleRaw = String(activeEx.muscle || activeEx.muscleGroup || '').trim().toLowerCase();
    if (!muscleRaw) return [];
    const cands = (EXERCISE_CATALOG as any[]).filter((c) => {
      if (!c || !c.name) return false;
      if (String(c.name).trim().toLowerCase() === curLow) return false;
      const tm = String(trueMuscleOf(c) || c.group || '').trim().toLowerCase();
      if (tm !== muscleRaw && String(c.group || '').toLowerCase() !== muscleRaw) return false;
      return String(c.jointStress || '') !== 'high';
    });
    cands.sort((a, b) => (sfrOf(b) ?? 0) - (sfrOf(a) ?? 0));
    return cands.slice(0, 3);
  }, [activeEx]);

  if (!runtime || !day || exercises.length === 0) return null;

  const handleToggleExpress = () => {
    if (isExpress) {
      try {
        const raw = localStorage.getItem(EXPRESS_BACKUP_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.day && Array.isArray(runtime.days)) {
            const clone = JSON.parse(JSON.stringify(runtime));
            clone.days[dayIndex] = parsed.day;
            if (persistClosedLoopRuntime(clone)) {
              localStorage.removeItem(EXPRESS_BACKUP_KEY);
              setMsg('↩ Возвращён обычный темп тренировки.');
              onRuntimeUpdated();
              return;
            }
          }
        }
      } catch {
        /* ignore */
      }
      const clone = JSON.parse(JSON.stringify(runtime));
      if (clone.days?.[dayIndex]) clone.days[dayIndex].expressMode = false;
      if (persistClosedLoopRuntime(clone)) {
        setMsg('↩ Экспресс-режим выключен.');
        onRuntimeUpdated();
      }
      return;
    }
    try {
      localStorage.setItem(EXPRESS_BACKUP_KEY, JSON.stringify({ dayIndex, day }));
    } catch {
      /* ignore */
    }
    const next = compressRuntimeForExpressMode(runtime, dayIndex);
    if (next && persistClosedLoopRuntime(next)) {
      setMsg('⚡ Экспресс-режим включён: изоляции объединены в суперсеты, отдых 60с.');
      onRuntimeUpdated();
    }
  };

  const handleQuickSwap = (alt: any) => {
    if (!activeEx) return;
    const curName = String(activeEx.name || activeEx.exerciseName || '');
    const ratio = calcTransferRatio(curName, alt.equipment);
    const clone = JSON.parse(JSON.stringify(runtime));
    const target = clone.days?.[dayIndex]?.exercises?.[safeEi];
    if (!target) return;
    target.previousName = curName;
    target.name = alt.name;
    target.exerciseName = alt.name;
    if (alt.id) target.exerciseId = alt.id;
    if (typeof target.weight === 'number' && target.weight > 0) {
      target.weight = roundHalfKg(target.weight * ratio);
    }
    if (Array.isArray(target.targetSets)) {
      target.targetSets = target.targetSets.map((st: any) =>
        st && typeof st.weight === 'number' && st.weight > 0
          ? { ...st, weight: roundHalfKg(st.weight * ratio) }
          : st,
      );
    }
    if (persistClosedLoopRuntime(clone)) {
      setMsg(`🔄 Заменено на «${alt.name}» (перенос веса ×${ratio}).`);
      setPanel('none');
      onRuntimeUpdated();
    }
  };

  const handleSaveSfr = () => {
    if (!activeEx) return;
    const exName = String(activeEx.name || activeEx.exerciseName || '');
    const key = normalizeSfrExerciseKey(exName);
    recordPersonalSfrObservation({
      exerciseKey: key,
      exerciseName: exName,
      muscle: String(activeEx.muscle || activeEx.muscleGroup || ''),
      pumpScore: pump,
      sorenessScore: soreness,
      jointDiscomfort: joint,
      performanceDelta: 0,
      observedAt: new Date().toISOString(),
    });
    const rec = suggestNextWeekSetDelta({
      pumpScore: pump,
      sorenessScore: soreness,
      jointDiscomfort: joint,
    });
    notifyIntelUpdated();
    const deltaLabel = rec.delta > 0 ? `+${rec.delta} сет` : rec.delta < 0 ? `${rec.delta} сет` : '0 (держать)';
    setMsg(`📊 ${exName}: ${deltaLabel} — ${rec.reason}`);
    onRuntimeUpdated();
  };

  const liveRec = suggestNextWeekSetDelta({
    pumpScore: pump,
    sorenessScore: soreness,
    jointDiscomfort: joint,
  });

  return (
    <div
      data-bb="exec-pro-bar"
      style={{
        padding: 10,
        borderRadius: 12,
        background: 'var(--card-bg, rgba(24,24,27,0.55))',
        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button
          type="button"
          data-bb="exec-express-toggle"
          aria-pressed={isExpress}
          onClick={handleToggleExpress}
          style={{
            ...PILL_BTN,
            flex: 1,
            borderColor: isExpress ? 'var(--warning, #fbbf24)' : 'var(--border, rgba(255,255,255,0.14))',
            color: isExpress ? 'var(--warning, #fbbf24)' : 'var(--text, #fff)',
          }}
        >
          {isExpress ? '↩ Обычный темп' : '⚡ Экспресс 35–45м'}
        </button>
        <button
          type="button"
          data-bb="exec-swap-toggle"
          aria-pressed={panel === 'swap'}
          onClick={() => setPanel((p) => (p === 'swap' ? 'none' : 'swap'))}
          style={{
            ...PILL_BTN,
            flex: 1,
            borderColor: panel === 'swap' ? 'var(--info, #38bdf8)' : 'var(--border, rgba(255,255,255,0.14))',
            color: panel === 'swap' ? 'var(--info, #38bdf8)' : 'var(--text, #fff)',
          }}
        >
          🔄 Занят тренажёр
        </button>
        <button
          type="button"
          data-bb="exec-sfr-toggle"
          aria-pressed={panel === 'sfr'}
          onClick={() => setPanel((p) => (p === 'sfr' ? 'none' : 'sfr'))}
          style={{
            ...PILL_BTN,
            flex: 1,
            borderColor: panel === 'sfr' ? 'var(--accent, #00e68a)' : 'var(--border, rgba(255,255,255,0.14))',
            color: panel === 'sfr' ? 'var(--accent, #00e68a)' : 'var(--text, #fff)',
          }}
        >
          📊 Памп / Сустав
        </button>
      </div>

      {panel !== 'none' && (
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {exercises.map((ex, i) => {
            const label = String(ex?.name || ex?.exerciseName || `Упр ${i + 1}`);
            const on = i === safeEi;
            return (
              <button
                key={`${label}-${i}`}
                type="button"
                aria-pressed={on}
                onClick={() => setSelectedEi(i)}
                style={{
                  minHeight: 44,
                  padding: '6px 9px',
                  borderRadius: 8,
                  cursor: 'pointer',
                  fontSize: 10,
                  fontWeight: 700,
                  border: on
                    ? '1px solid var(--accent, #00e68a)'
                    : '1px solid var(--border, rgba(255,255,255,0.12))',
                  background: 'var(--surface-subtle, rgba(255,255,255,0.04))',
                  color: on ? 'var(--accent, #00e68a)' : 'var(--text, #fff)',
                }}
              >
                {label.slice(0, 22)}
              </button>
            );
          })}
        </div>
      )}

      {panel === 'swap' && activeEx && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }} data-bb="exec-swap-list">
          <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--info, #38bdf8)' }}>
            Быстрая замена по SFR для «{activeEx.name || activeEx.exerciseName}»:
          </div>
          {swapAlternatives.length > 0 ? (
            swapAlternatives.map((alt) => {
              const s = sfrOf(alt);
              const ratio = calcTransferRatio(String(activeEx.name || activeEx.exerciseName || ''), alt.equipment);
              return (
                <button
                  key={alt.id || alt.name}
                  type="button"
                  onClick={() => handleQuickSwap(alt)}
                  style={{
                    ...PILL_BTN,
                    textAlign: 'left',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <span>{alt.name}</span>
                  <span style={{ color: 'var(--accent, #00e68a)', fontSize: 10 }}>
                    {s != null ? `SFR ${s.toFixed(1)} · ` : ''}×{ratio}
                  </span>
                </button>
              );
            })
          ) : (
            <div style={{ fontSize: 10, color: 'var(--text-dim, rgba(255,255,255,0.75))' }}>
              Альтернативы без высокой нагрузки на суставы не найдены.
            </div>
          )}
        </div>
      )}

      {panel === 'sfr' && activeEx && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }} data-bb="exec-sfr-form">
          <div style={{ fontSize: 10, color: 'var(--text, #fff)', fontWeight: 700 }}>
            Памп (1–5):
          </div>
          <div style={{ display: 'flex', gap: 4 }}>
            {[1, 2, 3, 4, 5].map((v) => (
              <button
                key={`p-${v}`}
                type="button"
                aria-pressed={pump === v}
                onClick={() => setPump(v)}
                style={{
                  ...PILL_BTN,
                  flex: 1,
                  borderColor: pump === v ? 'var(--accent, #00e68a)' : 'var(--border, rgba(255,255,255,0.12))',
                  color: pump === v ? 'var(--accent, #00e68a)' : 'var(--text, #fff)',
                }}
              >
                {v}
              </button>
            ))}
          </div>
          <div style={{ fontSize: 10, color: 'var(--text, #fff)', fontWeight: 700 }}>
            Крепатура / усталость (1–5):
          </div>
          <div style={{ display: 'flex', gap: 4 }}>
            {[1, 2, 3, 4, 5].map((v) => (
              <button
                key={`s-${v}`}
                type="button"
                aria-pressed={soreness === v}
                onClick={() => setSoreness(v)}
                style={{
                  ...PILL_BTN,
                  flex: 1,
                  borderColor: soreness === v ? 'var(--warning, #fbbf24)' : 'var(--border, rgba(255,255,255,0.12))',
                  color: soreness === v ? 'var(--warning, #fbbf24)' : 'var(--text, #fff)',
                }}
              >
                {v}
              </button>
            ))}
          </div>
          <div style={{ fontSize: 10, color: 'var(--text, #fff)', fontWeight: 700 }}>
            Дискомфорт в суставе (0–3):
          </div>
          <div style={{ display: 'flex', gap: 4 }}>
            {[0, 1, 2, 3].map((v) => (
              <button
                key={`j-${v}`}
                type="button"
                aria-pressed={joint === v}
                onClick={() => setJoint(v)}
                style={{
                  ...PILL_BTN,
                  flex: 1,
                  borderColor:
                    joint === v
                      ? v >= 2
                        ? 'var(--danger, #fda4af)'
                        : 'var(--info, #38bdf8)'
                      : 'var(--border, rgba(255,255,255,0.12))',
                  color:
                    joint === v
                      ? v >= 2
                        ? 'var(--danger, #fda4af)'
                        : 'var(--info, #38bdf8)'
                      : 'var(--text, #fff)',
                }}
              >
                {v}
              </button>
            ))}
          </div>
          <div style={{ fontSize: 10, color: liveRec.delta < 0 ? 'var(--danger, #fda4af)' : liveRec.delta > 0 ? 'var(--accent, #00e68a)' : 'var(--text, #fff)' }}>
            Рекомендация на след. неделю: <b>{liveRec.delta > 0 ? '+1 сет' : liveRec.delta < 0 ? '−1 сет' : '0 (держать)'}</b> · {liveRec.reason}
          </div>
          <button
            type="button"
            data-bb="exec-sfr-save"
            onClick={handleSaveSfr}
            style={{
              ...PILL_BTN,
              borderColor: 'var(--accent, #00e68a)',
              color: 'var(--accent, #00e68a)',
            }}
          >
            💾 Сохранить отзыв и пересчитать SFR
          </button>
        </div>
      )}

      {msg && (
        <div
          role="status"
          style={{
            fontSize: 10,
            color: 'var(--text, #fff)',
            padding: '6px 8px',
            borderRadius: 8,
            background: 'var(--surface-subtle, rgba(255,255,255,0.05))',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          }}
        >
          {msg}
        </div>
      )}
    </div>
  );
};
