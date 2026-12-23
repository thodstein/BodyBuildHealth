/**
 * editor-panels/summary.tsx — сводная таблица плана (мобильная).
 * F4.6: вынесено из ProgramEditorPanels.tsx.
 * Модель всех направлений (BB/ARM/COMBAT/HYBRID/PL custom/PL LMS) — plan-summary-model.ts.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { CARD, DIM, DIM_STRONG, ACCENT } from '../ManualUI';
import { GROUP_RU } from '../program-types';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';
import { PHASE_LABELS } from './shared';
import { buildPlanSummaryModel } from './plan-summary-model';

const PHASE_LABELS_SP = PHASE_LABELS;
const CHAR_MAP: Record<string, string> = { тяж: '#ef4444', памп: '#3b82f6', лёг: '#6b7280' };

const PlanSummaryTableInner: React.FC<{
  program: UserProgram;
  showWeek?: number;
  onShowWeekChange?: (w: number) => void;
}> = ({ program, showWeek = 1, onShowWeekChange }) => {
  const [expandedEx, setExpandedEx] = useState<string | null>(null);
  const model = useMemo(() => buildPlanSummaryModel(program, showWeek), [program, showWeek]);
  const programId = program.meta.id;
  // Раскрытый блок привязан к индексу внутри выбранной недели: при смене недели
  // или программы сбрасываем его, чтобы детали не «переезжали» на другой блок.
  useEffect(() => {
    setExpandedEx(null);
  }, [showWeek, programId]);
  if (!model || model.weeks.length === 0) {
    return (
      <div
        data-plan-summary-empty="1"
        role="status"
        style={{
          ...CARD,
          padding: 12,
          borderLeft: '3px solid #00e68a',
          fontSize: 12,
          color: DIM,
          lineHeight: 1.4,
        }}
      >
        📋 Таблица недоступна: в программе нет недель для отображения — вернитесь в режим «✏️ Редактор».
      </div>
    );
  }

  const week = model.weeks.find((w) => w.week === showWeek) || model.weeks[0];
  const totalWeeks = model.weeks.length;
  const DAY_NAMES = ['ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ', 'ВС'];
  const phaseColors: Record<string, string> = {
    accumulation: '#22c55e',
    intensification: '#f59e0b',
    deload: '#ef4444',
    peaking: '#a78bfa',
  };

  return (
    <div style={{ ...CARD, padding: 12, borderLeft: '3px solid #00e68a' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 8,
          flexWrap: 'wrap',
          gap: 6,
        }}
      >
        <div>
          <span role="heading" aria-level={2} style={{ fontSize: 14, fontWeight: 800, color: ACCENT }}>
            📋 План: {model.title}
          </span>
          <span style={{ fontSize: 11, color: DIM, marginLeft: 8 }}>
            {totalWeeks} нед · {program.meta.daysPerWeek} дн/нед
          </span>
        </div>
        <div role="tablist" aria-label="Недели плана" style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
          {model.weeks.map((w, i) => {
            const pc = phaseColors[w.phase] || '#666';
            // Выбранная неделя — эффективная (при showWeek вне диапазона контент
            // падает на первую неделю, значит и таб должен быть выбран первым).
            const selected = w.week === week.week;
            return (
              <button
                key={w.week}
                id={`plan-summary-tab-${w.week}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls="plan-summary-panel"
                tabIndex={selected ? 0 : -1}
                aria-label={`Неделя ${w.week}${w.deload ? ', разгрузка' : ''}`}
                className="panel-week-tab"
                onClick={() => onShowWeekChange?.(w.week)}
                onKeyDown={(e) => {
                  // Alt/Ctrl/Meta — навигация браузера/ОС: не перехватываем.
                  if (e.altKey || e.ctrlKey || e.metaKey) return;
                  let target: (typeof model.weeks)[number] | undefined;
                  if (e.key === 'ArrowRight') target = model.weeks[(i + 1) % model.weeks.length];
                  else if (e.key === 'ArrowLeft') {
                    target = model.weeks[(i - 1 + model.weeks.length) % model.weeks.length];
                  } else if (e.key === 'Home') target = model.weeks[0];
                  else if (e.key === 'End') target = model.weeks[model.weeks.length - 1];
                  if (!target) return;
                  e.preventDefault();
                  const targetWeek = target.week;
                  onShowWeekChange?.(targetWeek);
                  setTimeout(() => document.getElementById(`plan-summary-tab-${targetWeek}`)?.focus(), 0);
                }}
                style={{
                  padding: '8px 10px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  fontSize: 11,
                  cursor: 'pointer',
                  minHeight: 44,
                  minWidth: 44,
                  background: selected ? pc + '20' : 'rgba(255,255,255,0.04)',
                  border: selected ? '1px solid ' + pc : '1px solid rgba(255,255,255,0.06)',
                  color: selected ? pc : DIM,
                  fontWeight: selected ? 700 : 400,
                }}
              >
                Н{w.week}
                {w.deload ? '🟢' : ''}
              </button>
            );
          })}
        </div>
      </div>
      <div id="plan-summary-panel" role="tabpanel" aria-labelledby={`plan-summary-tab-${week.week}`} tabIndex={0}>
        <div
          style={{
            fontSize: 11,
            color: DIM,
            marginBottom: 6,
            padding: '4px 8px',
            borderRadius: 6,
            background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
          }}
        >
          Фаза: <b style={{ color: phaseColors[week.phase] || '#fff' }}>{PHASE_LABELS_SP[week.phase] || week.phase}</b>
          {week.deload && <span style={{ color: '#22c55e', marginLeft: 6 }}>🟢 Разгрузка</span>}
        </div>
        {week.days.map((session, si) => {
          const totalSets = session.blocks.reduce((s, b) => s + (b.setCount ?? b.sets.length), 0);
          return (
            <div
              key={si}
              style={{
                marginBottom: 8,
                borderRadius: 'var(--ath-radius-sm, 10px)',
                overflow: 'hidden',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                background: 'rgba(24,24,27,0.3)',
              }}
            >
              <div
                style={{
                  padding: '8px 12px',
                  background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 4,
                }}
              >
                <span role="heading" aria-level={3} style={{ fontSize: 13, fontWeight: 800, color: ACCENT }}>
                  {DAY_NAMES[(session.dayOfWeek ?? si) % 7]} — {session.title || `День ${si + 1}`}
                </span>
                <span style={{ fontSize: 11, color: DIM }}>
                  {session.focus || ''} · {totalSets} подх.{session.estimatedMin ? ` · ~${session.estimatedMin}м` : ''}
                </span>
              </div>
              {session.warmup && (
                <div
                  style={{
                    padding: '3px 12px',
                    fontSize: 11,
                    color: DIM,
                    fontStyle: 'italic',
                    borderBottom: '1px solid rgba(255,255,255,0.03)',
                  }}
                >
                  🔥 {session.warmup}
                </div>
              )}
              {session.cooldown && (
                <div
                  style={{
                    padding: '3px 12px',
                    fontSize: 11,
                    color: DIM,
                    fontStyle: 'italic',
                    borderBottom: '1px solid rgba(255,255,255,0.03)',
                  }}
                >
                  🧊 {session.cooldown}
                </div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '5px 12px',
                    borderBottom: '1px solid rgba(255,255,255,0.05)',
                    fontSize: 11,
                    color: DIM,
                    fontWeight: 700,
                  }}
                >
                  <span style={{ flex: 1, minWidth: 100 }}>Упражнение</span>
                  <span style={{ width: 52, textAlign: 'center' }}>Схема</span>
                  <span style={{ width: 44, textAlign: 'center' }}>RIR</span>
                  <span style={{ width: 52, textAlign: 'center' }}>Вес</span>
                  <span style={{ width: 48, textAlign: 'center' }}>Темп</span>
                  <span style={{ width: 44, textAlign: 'center' }}>Отдых</span>
                  <span style={{ width: 44, textAlign: 'center' }}>Режим</span>
                </div>
                {session.blocks.map((block, bi) => {
                  const exId = `${si}-${bi}`;
                  const isExpanded = expandedEx === exId;
                  const chars = block.character || (block.role ? (block.role === 'primary' ? 'тяж' : 'памп') : '');
                  const bs = block.sets;
                  const reps = bs[0]?.reps ?? '—';
                  const scheme = block.schemeLabel ?? `${bs.length}×${reps}`;
                  const rir = bs[0]?.rir ?? '—';
                  const firstSet = bs[0];
                  const wgt = firstSet?.weight ? (
                    <>
                      {`${firstSet.weight}кг`}
                      {firstSet.pctLabel ? (
                        <span style={{ display: 'block', fontSize: 9, color: DIM, lineHeight: 1.1 }}>
                          {firstSet.pctLabel}
                        </span>
                      ) : null}
                    </>
                  ) : firstSet?.pctOf1RM ? (
                    `${firstSet.pctOf1RM}%`
                  ) : firstSet?.pctLabel ? (
                    firstSet.pctLabel
                  ) : (
                    '—'
                  );
                  const tmp = bs[0]?.tempo || block.tempoSpec || '—';
                  const rst = bs[0]?.restSec ? `${bs[0].restSec}с` : '—';
                  return (
                    <div key={exId}>
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        aria-controls={`plan-ex-details-${exId}`}
                        onClick={() => setExpandedEx(isExpanded ? null : exId)}
                        onKeyDown={(e) => {
                          // Native button сам синтезирует click на Enter/Space; в jsdom
                          // этого нет, поэтому обрабатываем явно и гасим дефолт,
                          // чтобы не было двойного переключения.
                          // Alt/Ctrl/Meta — навигация браузера/ОС: не перехватываем.
                          if (e.altKey || e.ctrlKey || e.metaKey) return;
                          if ((e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') || e.repeat) return;
                          e.preventDefault();
                          setExpandedEx(isExpanded ? null : exId);
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                          width: '100%',
                          minHeight: 44,
                          margin: 0,
                          padding: '8px 12px',
                          cursor: 'pointer',
                          border: 'none',
                          borderBottom: '1px solid rgba(255,255,255,0.03)',
                          background: isExpanded ? 'rgba(0,230,138,0.06)' : 'transparent',
                          color: 'inherit',
                          fontFamily: 'inherit',
                          textAlign: 'left',
                          fontSize: 12,
                          transition: 'background 0.15s',
                        }}
                      >
                        <span
                          style={{
                            flex: 1,
                            minWidth: 100,
                            fontWeight: 600,
                            color: 'var(--text, #fff)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          {block.exerciseName || <span style={{ color: DIM, fontStyle: 'italic' }}>Пусто</span>}
                          {block.role && block.role !== 'primary' && (
                            <span
                              style={{
                                fontSize: 10,
                                padding: '1px 4px',
                                borderRadius: 4,
                                background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                                color: DIM,
                              }}
                            >
                              {block.role === 'accessory' ? 'АКС' : block.role}
                            </span>
                          )}
                        </span>
                        <span style={{ width: 52, textAlign: 'center', color: ACCENT }}>{scheme}</span>
                        <span
                          style={{
                            width: 44,
                            textAlign: 'center',
                            color: typeof rir === 'number' && rir <= 1 ? '#ef4444' : DIM_STRONG,
                          }}
                        >
                          R{rir}
                        </span>
                        <span style={{ width: 52, textAlign: 'center', color: DIM_STRONG }}>{wgt}</span>
                        <span style={{ width: 48, textAlign: 'center', color: DIM }}>{tmp}</span>
                        <span style={{ width: 44, textAlign: 'center', color: DIM }}>{rst}</span>
                        <span
                          style={{
                            width: 44,
                            textAlign: 'center',
                            fontSize: 11,
                            fontWeight: 700,
                            color: CHAR_MAP[chars] || DIM,
                          }}
                        >
                          {chars || block.type || '—'}
                        </span>
                      </button>
                      {isExpanded && (
                        <div
                          id={`plan-ex-details-${exId}`}
                          style={{
                            padding: '6px 12px',
                            borderBottom: '1px solid rgba(255,255,255,0.04)',
                            background: 'rgba(0,230,138,0.03)',
                          }}
                        >
                          {block.muscle && (
                            <div style={{ fontSize: 11, color: DIM }}>
                              Мышца: <b style={{ color: DIM_STRONG }}>{GROUP_RU[block.muscle] || block.muscle}</b>
                            </div>
                          )}
                          {block.rationale && (
                            <div style={{ fontSize: 11, color: '#60a5fa' }}>📝 {block.rationale}</div>
                          )}
                          {block.note && <div style={{ fontSize: 11, color: 'var(--warning, #f59e0b)' }}>💬 {block.note}</div>}
                          {block.comment && (
                            <div style={{ fontSize: 11, color: DIM, fontStyle: 'italic' }}>{block.comment}</div>
                          )}
                          {block.repsRange && (
                            <div style={{ fontSize: 11, color: DIM }}>Диапазон: {block.repsRange}</div>
                          )}
                          {(block.warmupSetsCount ?? 0) > 0 && (
                            <div style={{ fontSize: 11, color: DIM }}>Разминка: {block.warmupSetsCount} подх.</div>
                          )}
                          {(bs.length > 1 || (bs[0]?.setCount ?? 1) > 1) && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3, marginTop: 4 }}>
                              {bs.map((set, si2) => (
                                <span
                                  key={si2}
                                  style={{
                                    fontSize: 11,
                                    padding: '2px 8px',
                                    borderRadius: 4,
                                    background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                    color: DIM_STRONG,
                                  }}
                                >
                                  {(set.setCount ?? 1) > 1 ? `${set.setCount}×` : ''}
                                  {set.reps}×R{set.rir ?? '—'}
                                  {set.weight ? `@${set.weight}кг` : ''}
                                  {set.pctLabel ? ` · ${set.pctLabel}` : ''}
                                  {set.note ? ` — ${set.note}` : ''}
                                </span>
                              ))}
                            </div>
                          )}
                          {block.techniques && block.techniques.length > 0 && block.techniques[0] !== 'none' && (
                            <div style={{ fontSize: 11, color: 'var(--accent-purple, #a78bfa)', marginTop: 4 }}>
                              🔧 {block.techniques.map((t) => t.replace(/_/g, ' ')).join(', ')}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/** Сводка плана перерисовывалась на каждый рендер редактора (52 недели = ~230 мс
 * в jsdom). memo по `program`/`showWeek` снимает эту работу с посторонних апдейтов. */
export const PlanSummaryTable = React.memo(PlanSummaryTableInner);
