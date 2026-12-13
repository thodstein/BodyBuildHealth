/**
 * ExecWarmupBody.tsx — раскрытая разминка дня: режим объёма и чек-лист блоков.
 *
 * Вынесено из ExecutionZone по двум причинам:
 *  1. Разминка считается лениво (`generateWarmup` — не самый дешёвый расчёт), и
 *     тело блока существует в разметке только когда он раскрыт: закрытый блок
 *     не держит 20 пунктов списка и не перерисовывает их на каждый таймер.
 *  2. `backdropFilter: blur(10px)` у карточки убран — в Android WebView сплошное
 *     размытие поддерева стоит кадров; фон и так градиентный.
 */
import React from 'react';
import { NativeIcon } from '../../../native/NativeIcons';
import type { WarmupBlock, WarmupMode } from '../../../../engines/warmup.engine';
import { warmupLabel, warmupSpecificLabel } from '../../../../engines/warmup.engine';
import { EXEC_MUTED, EXEC_TEXT } from './exec-styles';

const MODE_CFG: Record<WarmupMode, { label: string; sub: string; color: string; bg: string; border: string }> = {
  quick: { label: 'Быстро', sub: '5м', color: '#f59e0b', bg: 'rgba(245,158,11,0.12)', border: 'rgba(245,158,11,0.28)' },
  standard: {
    label: 'Стандарт',
    sub: '9м',
    color: '#22c55e',
    bg: 'rgba(34,197,94,0.12)',
    border: 'rgba(34,197,94,0.28)',
  },
  full: {
    label: 'Полная',
    sub: '14м',
    color: '#a78bfa',
    bg: 'rgba(167,139,250,0.12)',
    border: 'rgba(167,139,250,0.28)',
  },
};

const BLOCK_META: Record<
  WarmupBlock['type'],
  { icon: 'activity' | 'move' | 'zap' | 'dumbbell'; title: string; color: string; bg: string; border: string }
> = {
  general: {
    icon: 'activity',
    title: 'Общая',
    color: '#06b6d4',
    bg: 'rgba(6,182,214,0.08)',
    border: 'rgba(6,182,214,0.22)',
  },
  mobility: {
    icon: 'move',
    title: 'Суставы + зоны',
    color: '#f59e0b',
    bg: 'rgba(245,158,11,0.08)',
    border: 'rgba(245,158,11,0.22)',
  },
  activation: {
    icon: 'zap',
    title: 'Активация',
    color: '#22c55e',
    bg: 'rgba(34,197,94,0.08)',
    border: 'rgba(34,197,94,0.22)',
  },
  specific: {
    icon: 'dumbbell',
    title: 'Подводящие',
    color: '#a78bfa',
    bg: 'rgba(167,139,250,0.08)',
    border: 'rgba(167,139,250,0.22)',
  },
};

export interface ExecWarmupBodyProps {
  blocks: WarmupBlock[];
  mode: WarmupMode;
  onMode: (mode: WarmupMode) => void;
  done: Record<string, boolean>;
  onToggle: (key: string) => void;
}

export const ExecWarmupBody = React.memo(function ExecWarmupBody({
  blocks,
  mode,
  onMode,
  done,
  onToggle,
}: ExecWarmupBodyProps) {
  const total = blocks.reduce((sum, block) => sum + block.exercises.length, 0);
  const doneCount = blocks.reduce(
    (sum, block, blockIndex) =>
      sum + block.exercises.filter((_exercise, exerciseIndex) => done[`ew_${blockIndex}_${exerciseIndex}`]).length,
    0,
  );
  const pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;

  return (
    <div data-warmup-body="1" style={{ padding: '0 10px 10px', display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ height: 4, borderRadius: 2, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
        <div
          style={{
            height: '100%',
            width: `${pct}%`,
            borderRadius: 2,
            background: pct === 100 ? '#22c55e' : 'linear-gradient(90deg,#f97316,#fb923c)',
          }}
        />
      </div>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        {(Object.keys(MODE_CFG) as WarmupMode[]).map((key) => {
          const cfg = MODE_CFG[key];
          const active = mode === key;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              aria-label={`Режим разминки: ${cfg.label}`}
              onClick={() => onMode(key)}
              style={{
                flex: 1,
                minWidth: 60,
                minHeight: 44,
                padding: '4px 6px',
                borderRadius: 8,
                cursor: 'pointer',
                fontSize: 10,
                fontWeight: 700,
                background: active ? cfg.bg : 'rgba(255,255,255,0.04)',
                color: active ? cfg.color : 'rgba(255,255,255,0.55)',
                border: `1px solid ${active ? cfg.border : 'rgba(255,255,255,0.07)'}`,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 1,
              }}
            >
              <span>{cfg.label}</span>
              <span style={{ fontSize: 7, opacity: 0.85 }}>{cfg.sub}</span>
            </button>
          );
        })}
      </div>
      {blocks.map((block, blockIndex) => {
        const meta = BLOCK_META[block.type] ?? BLOCK_META.general;
        const blockTotal = block.exercises.length;
        const blockDone = block.exercises.filter(
          (_exercise, exerciseIndex) => done[`ew_${blockIndex}_${exerciseIndex}`],
        ).length;
        const blockPct = blockTotal > 0 ? Math.round((blockDone / blockTotal) * 100) : 0;
        const complete = blockDone === blockTotal && blockTotal > 0;
        return (
          <div
            key={blockIndex}
            style={{
              borderRadius: 10,
              padding: '8px 8px 6px',
              background: complete ? 'rgba(34,197,94,0.06)' : 'rgba(255,255,255,0.03)',
              border: `1px solid ${complete ? 'rgba(34,197,94,0.18)' : meta.border}`,
              borderLeft: `3px solid ${complete ? '#22c55e' : meta.color}`,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  color: complete ? '#22c55e' : meta.color,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <NativeIcon name={meta.icon} size={11} /> {meta.title}
              </span>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  padding: '2px 6px',
                  borderRadius: 20,
                  background: meta.bg,
                  color: meta.color,
                  border: `1px solid ${meta.border}`,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 3,
                }}
              >
                <NativeIcon name="clock" size={8} /> {block.durationSec}с · {blockDone}/{blockTotal}
              </span>
            </div>
            {block.notes ? (
              <div style={{ fontSize: 10, color: EXEC_MUTED, marginBottom: 5, lineHeight: 1.3 }}>{block.notes}</div>
            ) : null}
            <div
              style={{
                height: 2,
                borderRadius: 1,
                background: 'rgba(255,255,255,0.06)',
                overflow: 'hidden',
                marginBottom: 6,
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${blockPct}%`,
                  background: complete ? '#22c55e' : meta.color,
                }}
              />
            </div>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {block.exercises.map((exercise, exerciseIndex) => {
                const key = `ew_${blockIndex}_${exerciseIndex}`;
                const isDone = !!done[key];
                const isSpecific = Number(exercise.intensityPct) > 0;
                const label = isSpecific ? warmupSpecificLabel(exercise.exerciseId) : warmupLabel(exercise.exerciseId);
                const dose = isSpecific
                  ? `${exercise.intensityPct}% · ${exercise.sets}×${exercise.reps}`
                  : `${exercise.sets}×${exercise.reps}`;
                return (
                  <li key={exerciseIndex} style={{ listStyle: 'none' }}>
                    <button
                      type="button"
                      aria-pressed={isDone}
                      aria-label={`${label} — ${isDone ? 'выполнено' : 'отметить'}`}
                      onClick={() => onToggle(key)}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 9,
                        padding: '8px 9px',
                        borderRadius: 11,
                        cursor: 'pointer',
                        textAlign: 'left',
                        minWidth: 0,
                        background: isDone
                          ? 'linear-gradient(135deg, rgba(34,197,94,0.12), rgba(16,185,129,0.07))'
                          : 'rgba(255,255,255,0.035)',
                        border: `1px solid ${isDone ? 'rgba(34,197,94,0.24)' : 'rgba(255,255,255,0.06)'}`,
                        borderLeft: `3px solid ${isDone ? '#22c55e' : meta.color}`,
                        opacity: isDone ? 0.92 : 1,
                      }}
                    >
                      <span
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 8,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          marginTop: 1,
                          background: isDone
                            ? 'linear-gradient(135deg,#22c55e,#16a34a)'
                            : `linear-gradient(135deg, ${meta.color}, ${meta.color}CC)`,
                          color: EXEC_TEXT,
                          fontSize: 11,
                          fontWeight: 800,
                        }}
                      >
                        {isDone ? '✓' : exerciseIndex + 1}
                      </span>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: isDone ? 600 : 700,
                            color: isDone ? 'rgba(255,255,255,0.74)' : EXEC_TEXT,
                            textDecoration: isDone ? 'line-through' : 'none',
                            lineHeight: 1.3,
                            display: 'block',
                            wordBreak: 'break-word',
                          }}
                        >
                          {label}
                        </span>
                        <span style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center', marginTop: 3 }}>
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 800,
                              padding: '1px 6px',
                              borderRadius: 20,
                              background: isDone ? 'rgba(34,197,94,0.13)' : meta.bg,
                              color: isDone ? '#86efac' : meta.color,
                              border: `1px solid ${isDone ? 'rgba(34,197,94,0.20)' : meta.border}`,
                            }}
                          >
                            {dose}
                          </span>
                          {exercise.note ? (
                            <span
                              style={{
                                fontSize: 10,
                                color: isDone ? 'rgba(255,255,255,0.40)' : 'rgba(255,255,255,0.58)',
                                lineHeight: 1.3,
                              }}
                            >
                              {exercise.note}
                            </span>
                          ) : null}
                        </span>
                      </span>
                      <span
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: 22,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          marginTop: 1,
                          background: isDone ? '#22c55e' : 'rgba(255,255,255,0.06)',
                          color: isDone ? '#000' : 'rgba(255,255,255,0.34)',
                          border: `1px solid ${isDone ? '#22c55e' : 'rgba(255,255,255,0.08)'}`,
                          fontSize: 10,
                          fontWeight: 800,
                        }}
                      >
                        {isDone ? '✓' : '○'}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.38)', textAlign: 'center', lineHeight: 1.3 }}>
        Отмечайте пункты — прогресс сохранится до старта · без ленты — bodyweight-замены уже включены · подводящие — с %
        и кг в подсказке
      </div>
    </div>
  );
});
