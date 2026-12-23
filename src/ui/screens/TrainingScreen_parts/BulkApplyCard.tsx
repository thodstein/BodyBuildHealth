/**
 * BulkApplyCard.tsx — P2-3 + PRO bulk (прогрессия, DUP, специализация, тапер, autoreg)
 *
 * Расширен для PRO: bulk прогрессия (double/linear/wave/rpe), DUP внутри недели,
 * специализация/tradeoff, taper/peak. Использует engines manual-progression/autoreg/periodization-pro.
 */
import React, { useEffect, useState } from 'react';
import { newId, type UserProgram, type UserWeek } from '../../../engines/user-program/user-program.types';
import { INTENSITY_TECHNIQUES, type IntensityTechnique } from '../../../engines/bb/bb-autocoach.engine';
import { tempoFor } from '../../../engines/bb/bb-tempo-rest';
import { ACCENT, CARD, DIM, BTN_GHOST } from './ManualUI';
import { EditorPopupSelect } from './EditorPopup';
import { NumericDraftInput } from './NumericDraftInput';
import { bulkProgressWeeks } from '../../../engines/manual-constructor/manual-progression.engine';
import type { LoadStrategy } from '../../../engines/bb/bb-autocoach.engine';
import {
  applyDUPToProgram,
  type DupPreset,
  DUP_PRESETS,
  applySpecializationToProgram,
  applyTaperToProgram,
} from '../../../engines/manual-constructor/manual-periodization-pro.engine';
import { applyDeloadProtocol } from './program-editor-logic';
import { cloneBlocksWithNewIds } from './program-block-ops';
import { ruAdjCount, ruCount, RU_ADJ_EMPTY_F, RU_BLOCKS, RU_WEEKS } from '../../../engines/ru-plural';
import { getVolumeLandmarks, MUSCLE_LABEL_RU } from '../../../engines/volume-landmarks.engine';

/** Канонические ключи мышц для специализации (валидность фильтруется по getVolumeLandmarks). */
const SPEC_MUSCLE_KEYS = [
  'chest',
  'back',
  'quads',
  'hamstrings',
  'shoulders',
  'delt_front',
  'delt_mid',
  'delt_rear',
  'biceps',
  'triceps',
  'calves',
  'glutes',
  'abs',
  'traps',
  'forearms',
] as const;

const CHAR_LABELS = {
  тяж: 'Тяж. день → 180с/отдых',
  памп: 'Памп день → 60с/отдых',
  лёг: 'Лёгкий день → 90с/отдых',
} as const;

interface Props {
  program: UserProgram;
  onChange: (p: UserProgram) => void;
  showToast: (m: string) => void;
}

export const BulkApplyCard: React.FC<Props> = ({ program, onChange, showToast }) => {
  const [weekRange, setWeekRange] = useState<'all' | 'range'>('all');
  const [rangeStart, setRangeStart] = useState(1);
  const [rangeEnd, setRangeEnd] = useState(program.bb?.weeks?.length ?? 1);
  const [progStrategy, setProgStrategy] = useState<LoadStrategy>('double_progression');
  const [dupPreset, setDupPreset] = useState<DupPreset>('heavy_light');
  const [specTargets, setSpecTargets] = useState<string[]>([]);
  const [taperWeeks, setTaperWeeks] = useState(2);

  // totalWeeks и синхронизация диапазона — безусловные хуки ДО early-return:
  // программа могла сократиться (5→3 недель), state 4..5 больше не должен
  // уходить в движки/тосты. Итог всегда 1 ≤ rangeStart ≤ rangeEnd ≤ totalWeeks.
  const totalWeeks = Math.max(1, program.bb?.weeks?.length ?? 1);
  useEffect(() => {
    const nextEnd = Math.max(1, Math.min(rangeEnd, totalWeeks));
    const nextStart = Math.max(1, Math.min(rangeStart, nextEnd));
    if (nextEnd !== rangeEnd) setRangeEnd(nextEnd);
    if (nextStart !== rangeStart) setRangeStart(nextStart);
  }, [totalWeeks, rangeStart, rangeEnd]);

  if (!program.bb || program.bb.weeks.length === 0) return null;

  // Эффективный диапазон для рендера и применения: даже в переходном рендере
  // до эффекта синхронизации недели не выходят за [1, totalWeeks] и start ≤ end.
  const effEnd = Math.max(1, Math.min(rangeEnd, totalWeeks));
  const effStart = Math.max(1, Math.min(rangeStart, effEnd));
  const curIntensity = (program.bb.progression?.intensityTechniques ?? ['none'])[0];
  const scopeRu = weekRange === 'all' ? 'все недели' : `нед ${effStart}–${effEnd}`;
  const taperEffWeeks = Math.max(1, Math.min(taperWeeks, 3));
  // Чипы специализации: только мышцы, для которых движок реально знает MEV/MAV/MRV.
  const specOptions = SPEC_MUSCLE_KEYS.filter((key) => getVolumeLandmarks(program.meta.level, key) !== null).map(
    (key) => ({ id: key, label: MUSCLE_LABEL_RU[key] ?? key }),
  );
  const toggleSpecTarget = (muscle: string) => {
    if (specTargets.includes(muscle)) {
      setSpecTargets(specTargets.filter((m) => m !== muscle));
      return;
    }
    if (specTargets.length >= 2) {
      showToast('⚠ Максимум 2 мышцы — снимите одну, чтобы выбрать другую');
      return;
    }
    setSpecTargets([...specTargets, muscle]);
  };

  const shouldApplyToWeek = (wi: number) => {
    if (weekRange === 'all') return true;
    return wi >= effStart - 1 && wi <= effEnd - 1;
  };

  const applyTechnique = (key: IntensityTechnique | 'none') => {
    const next: UserProgram = {
      ...program,
      bb: {
        ...program.bb!,
        weeks: program.bb!.weeks.map((w, wi) =>
          shouldApplyToWeek(wi)
            ? {
                ...w,
                sessions: w.sessions.map((s) => ({
                  ...s,
                  blocks: s.blocks.map((b) => ({
                    ...b,
                    sets: (b.sets ?? []).map((st) => {
                      const nextSet = {
                        ...st,
                        technique: key === 'none' ? undefined : key,
                        techniques: key === 'none' ? [] : [key],
                      };
                      if (key === 'none') delete nextSet.technique;
                      return nextSet;
                    }),
                  })),
                })),
              }
            : w,
        ),
        progression: {
          ...(program.bb!.progression ?? {
            loadStrategy: 'double_progression',
            deloadProtocol: 'pump',
            intensityTechniques: ['none'],
          }),
          intensityTechniques: key === 'none' ? ['none'] : [key],
        },
      },
    };
    onChange(next);
    const scope = weekRange === 'all' ? 'всем неделям' : `неделям ${effStart}-${effEnd}`;
    showToast(
      '🔧 Применено к ' +
        scope +
        ': ' +
        (key === 'none' ? 'без техники' : INTENSITY_TECHNIQUES[key as IntensityTechnique].label),
    );
  };

  const applyCharacter = (char: 'тяж' | 'памп' | 'лёг') => {
    const restByChar = { тяж: 180, памп: 60, лёг: 90 } as const;
    const next: UserProgram = {
      ...program,
      bb: {
        ...program.bb!,
        weeks: program.bb!.weeks.map((w, wi) => {
          if (!shouldApplyToWeek(wi)) return w;
          const tempo = tempoFor(char, undefined, w.phase);
          return {
            ...w,
            sessions: w.sessions.map((s) => ({
              ...s,
              blocks: s.blocks.map((b) => ({
                ...b,
                sets: (b.sets ?? []).map((st, i) => ({
                  ...st,
                  restSec: restByChar[char],
                  tempo: i === 0 ? tempo.notation : st.tempo || tempo.notation,
                })),
              })),
            })),
          };
        }),
      },
    };
    onChange(next);
    const scope = weekRange === 'all' ? 'всем неделям' : `неделям ${effStart}-${effEnd}`;
    showToast('🏋 Характер ' + char + ' → ' + scope + ': отдых ' + restByChar[char] + 'с, темп по фазе');
  };

  const applyProgression = () => {
    const from = weekRange === 'all' ? 1 : effStart;
    const to = weekRange === 'all' ? totalWeeks : effEnd;
    const res = bulkProgressWeeks(program, from, to, { strategy: progStrategy, totalWeeks, skipDeload: true });
    onChange(res.program);
    showToast(
      `📈 Прогрессия ${progStrategy}: ${ruCount(res.changedBlocks, RU_BLOCKS)}, делод пропущено ${res.deloadSkipped} (нед ${from}-${to})`,
    );
  };

  const applyDup = () => {
    const from = weekRange === 'all' ? 1 : effStart;
    const to = weekRange === 'all' ? totalWeeks : effEnd;
    const next = applyDUPToProgram(program, dupPreset, from, to);
    onChange(next);
    showToast(`🔄 DUP ${DUP_PRESETS[dupPreset].label} → нед ${from}-${to}`);
  };

  const applySpec = () => {
    const targets = specTargets
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 2);
    if (targets.length === 0) {
      showToast('⚠ Укажите 1-2 мышцы');
      return;
    }
    const from = weekRange === 'all' ? 1 : effStart;
    const to = weekRange === 'all' ? totalWeeks : effEnd;
    const next = applySpecializationToProgram(program, { targets }, from, to, program.meta.level);
    onChange(next);
    const targetLabels = targets.map((t) => MUSCLE_LABEL_RU[t] ?? t).join(', ');
    showToast(`🎯 Специализация: ${targetLabels} → нед ${from}-${to}`);
  };

  const applyTaper = () => {
    // Движок applyTaperToProgram всегда режет финальные taperWeeks недель всей программы
    // (диапазон он не принимает), поэтому тост/подписи обещают именно финал, а не область.
    const weeks = program.bb!.weeks;
    if (weeks.length < 4) {
      showToast('⚠ Taper не применён: в программе меньше 4 недель');
      return;
    }
    const next = applyTaperToProgram(program, { weeks: taperEffWeeks, mode: 'classic' });
    onChange(next);
    const taperWeekNums = weeks.slice(-taperEffWeeks).map((w) => w.week);
    const first = taperWeekNums[0];
    const last = taperWeekNums[taperWeekNums.length - 1];
    const span = taperWeekNums.length === 1 ? `нед ${first}` : `нед ${first}–${last}`;
    showToast(`📉 Taper: финальные ${taperEffWeeks} нед программы (${span}) — вне выбранной области`);
  };

  const applyInherit = () => {
    const from = 1;
    const toStart = weekRange === 'all' ? 2 : effStart;
    const toEnd = weekRange === 'all' ? totalWeeks : effEnd;
    const baseWeek = program.bb!.weeks.find((w) => w.week === from);
    if (!baseWeek) {
      showToast('⚠ Нет недели 1 для наследования');
      return;
    }
    const baseIsDeload = baseWeek.deload || baseWeek.phase === 'deload';
    const {
      note: _baseNote,
      deloadApplied: _baseDeloadApplied,
      taperApplied: _baseTaperApplied,
      ...baseRest
    } = baseWeek;
    let nextWeeks = [...program.bb!.weeks];
    let inherited = 0;
    for (let wi = toStart; wi <= toEnd; wi++) {
      const idx = nextWeeks.findIndex((w) => w.week === wi);
      if (idx < 0) continue;
      const target = nextWeeks[idx];
      const isEmpty = target.sessions.every((s) => s.blocks.length === 0);
      if (!isEmpty) continue;
      // Пустая неделя наследует упражнения недели 1, но со своими id (иначе дубли
      // id между неделями и общие ссылки), сохраняя phase/deload/делод-протокол цели.
      const targetIsDeload = target.deload || target.phase === 'deload';
      const sessions = baseWeek.sessions.map((s) => {
        const blocks = cloneBlocksWithNewIds(s.blocks ?? []);
        return {
          ...s,
          id: newId('ses'),
          blocks: targetIsDeload && !baseIsDeload ? applyDeloadProtocol(blocks) : blocks,
        };
      });
      const finalWeek: UserWeek = {
        ...baseRest,
        week: target.week,
        phase: target.phase,
        deload: target.deload,
        sessions,
        ...(target.note !== undefined ? { note: target.note } : {}),
        ...(target.taperApplied !== undefined ? { taperApplied: target.taperApplied } : {}),
        ...(targetIsDeload
          ? { deloadApplied: true }
          : target.deloadApplied !== undefined
            ? { deloadApplied: target.deloadApplied }
            : {}),
      };
      nextWeeks[idx] = finalWeek;
      inherited++;
    }
    if (inherited === 0) {
      showToast('ℹ Нет пустых недель в диапазоне');
      return;
    }
    onChange({ ...program, bb: { ...program.bb!, weeks: nextWeeks } });
    showToast(`🧬 Наследование: неделя 1 → ${ruAdjCount(inherited, RU_ADJ_EMPTY_F, RU_WEEKS)}`);
  };

  return (
    <div className="train-bulk" style={{ ...CARD, padding: 10 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
        <span style={{ fontSize: 11, fontWeight: 800, color: ACCENT }}>🔧 Массовые операции PRO</span>
        <span style={{ fontSize: 11, color: DIM, fontWeight: 500 }}>
          (сейчас: {INTENSITY_TECHNIQUES[curIntensity as IntensityTechnique]?.label ?? curIntensity})
        </span>
        <span data-bulk-undo-hint="" style={{ fontSize: 10, color: DIM, marginLeft: 'auto' }}>
          ↩ отменяется Ctrl+Z
        </span>
      </div>
      <div
        data-bulk-scope={weekRange === 'all' ? 'all' : `${effStart}-${effEnd}`}
        style={{ fontSize: 10, color: DIM, marginBottom: 8 }}
      >
        Область: {weekRange === 'all' ? 'все недели' : `нед ${effStart}–${effEnd}`}
      </div>

      {/* Диапазон */}
      <div style={{ display: 'flex', gap: 4, alignItems: 'center', marginBottom: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 10, color: DIM }}>Диапазон:</span>
        <button
          type="button"
          aria-label="Все недели"
          aria-pressed={weekRange === 'all'}
          onClick={() => setWeekRange('all')}
          style={{
            padding: '4px 10px',
            borderRadius: 6,
            fontSize: 10,
            cursor: 'pointer',
            border: weekRange === 'all' ? '1px solid #00e68a' : '1px solid rgba(255,255,255,0.08)',
            background: weekRange === 'all' ? 'rgba(0,230,138,0.15)' : 'transparent',
            color: weekRange === 'all' ? '#00e68a' : DIM,
            fontWeight: 700,
            minHeight: 44,
          }}
        >
          Все недели
        </button>
        <button
          type="button"
          aria-label="Выбрать"
          aria-pressed={weekRange === 'range'}
          onClick={() => setWeekRange('range')}
          style={{
            padding: '4px 10px',
            borderRadius: 6,
            fontSize: 10,
            cursor: 'pointer',
            border: weekRange === 'range' ? '1px solid #00e68a' : '1px solid rgba(255,255,255,0.08)',
            background: weekRange === 'range' ? 'rgba(0,230,138,0.15)' : 'transparent',
            color: weekRange === 'range' ? '#00e68a' : DIM,
            fontWeight: 700,
            minHeight: 44,
          }}
        >
          Выбрать
        </button>
        {weekRange === 'range' && (
          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            <NumericDraftInput
              ariaLabel="Начало диапазона недель"
              value={effStart}
              min={1}
              max={effEnd}
              integer
              live
              onCommit={(v) => {
                if (v !== undefined) setRangeStart(Math.max(1, Math.min(v, effEnd)));
              }}
              style={{
                width: 40,
                padding: '3px 4px',
                fontSize: 10,
                textAlign: 'center',
                background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                borderRadius: 4,
                color: 'var(--text, #f8fafc)',
                minHeight: 30,
              }}
            />
            <span style={{ fontSize: 10, color: DIM }}>—</span>
            <NumericDraftInput
              ariaLabel="Конец диапазона недель"
              value={effEnd}
              min={effStart}
              max={totalWeeks}
              integer
              live
              onCommit={(v) => {
                if (v !== undefined) setRangeEnd(Math.max(effStart, Math.min(v, totalWeeks)));
              }}
              style={{
                width: 40,
                padding: '3px 4px',
                fontSize: 10,
                textAlign: 'center',
                background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                borderRadius: 4,
                color: 'var(--text, #f8fafc)',
                minHeight: 30,
              }}
            />
            <span style={{ fontSize: 10, color: DIM }}>из {totalWeeks}</span>
          </div>
        )}
      </div>

      <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(167,139,250,0.7)', marginBottom: 4 }}>
        Интенсив-техника:
      </div>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 8 }}>
        {(Object.entries(INTENSITY_TECHNIQUES) as [IntensityTechnique, { label: string; description: string }][]).map(
          ([key, meta]) => (
            <button
              key={key}
              type="button"
              data-bulk-action={`tech-${key}`}
              title={meta.description}
              aria-label={`${meta.label}: применить технику (${scopeRu})`}
              onClick={() => applyTechnique(key)}
              style={{
                padding: '8px 14px',
                borderRadius: 8,
                fontSize: 11,
                cursor: 'pointer',
                background: 'rgba(167,139,250,0.10)',
                border: '1px solid rgba(167,139,250,0.25)',
                color: 'var(--accent-purple, #a78bfa)',
                fontWeight: 700,
                minHeight: 44,
              }}
            >
              {meta.label}
            </button>
          ),
        )}
      </div>

      <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(34,197,94,0.7)', marginBottom: 4 }}>
        Характер дня (отдых + темп):
      </div>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 10 }}>
        {(['тяж', 'памп', 'лёг'] as const).map((char) => (
          <button
            key={char}
            type="button"
            data-bulk-action={`char-${char}`}
            title={`${char}-характер дня: темп адаптируется по фазе, отдых ${{ тяж: 180, памп: 60, лёг: 90 }[char]}с`}
            aria-label={`${CHAR_LABELS[char]}: применить характер дня (${scopeRu})`}
            onClick={() => applyCharacter(char)}
            style={{
              padding: '8px 14px',
              borderRadius: 8,
              fontSize: 11,
              cursor: 'pointer',
              background: 'rgba(34,197,94,0.10)',
              border: '1px solid rgba(34,197,94,0.25)',
              color: '#22c55e',
              fontWeight: 700,
              minHeight: 44,
            }}
          >
            {CHAR_LABELS[char]}
          </button>
        ))}
      </div>

      {/* PRO: прогрессия */}
      <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 8, marginTop: 4 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(96,165,250,0.9)', marginBottom: 4 }}>
          📈 Прогрессия (bulk +1 нед)
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <EditorPopupSelect
            value={progStrategy}
            options={[
              { id: 'double_progression', label: 'double' },
              { id: 'linear', label: 'linear' },
              { id: 'wave', label: 'wave' },
              { id: 'rpe_based', label: 'rpe' },
            ]}
            onChange={(v) => setProgStrategy(v as LoadStrategy)}
            ariaLabel="Стратегия прогрессии"
            title="Стратегия прогрессии"
            buttonStyle={{ fontSize: 11, padding: '6px 10px' }}
          />
          <button
            type="button"
            data-bulk-action="progression-apply"
            aria-label={`▶ Прогрессировать (${scopeRu})`}
            onClick={applyProgression}
            style={{
              padding: '6px 12px',
              borderRadius: 8,
              fontSize: 11,
              cursor: 'pointer',
              background: 'rgba(96,165,250,0.12)',
              border: '1px solid rgba(96,165,250,0.25)',
              color: '#60a5fa',
              fontWeight: 700,
              minHeight: 44,
            }}
          >
            ▶ Прогрессировать
          </button>
          <span style={{ fontSize: 10, color: DIM }}>double: repCap изоляция15/12 compound12/8; deload skip</span>
        </div>
      </div>

      {/* PRO: DUP */}
      <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 8, marginTop: 8 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(245,158,11,0.9)', marginBottom: 4 }}>
          🔄 DUP внутри недели
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <EditorPopupSelect
            value={dupPreset}
            options={[
              { id: 'heavy_light', label: 'Тяж/Лёг' },
              { id: 'strength_hypertrophy', label: 'Сила/Гипер' },
              { id: 'full_dup', label: 'Full DUP' },
            ]}
            onChange={(v) => setDupPreset(v as DupPreset)}
            ariaLabel="Режим DUP"
            title="DUP внутри недели"
            buttonStyle={{ fontSize: 11, padding: '6px 10px' }}
          />
          <button
            type="button"
            data-bulk-action="dup-apply"
            aria-label="Применить DUP"
            onClick={applyDup}
            style={{
              padding: '6px 12px',
              borderRadius: 8,
              fontSize: 11,
              cursor: 'pointer',
              background: 'rgba(245,158,11,0.12)',
              border: '1px solid rgba(245,158,11,0.25)',
              color: 'var(--warning, #f59e0b)',
              fontWeight: 700,
              minHeight: 44,
            }}
          >
            Применить DUP
          </button>
        </div>
      </div>

      {/* PRO: специализация */}
      <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 8, marginTop: 8 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 4 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(236,72,153,0.9)' }}>
            🎯 Специализация (tradeoff)
          </div>
          <span data-spec-count="" style={{ fontSize: 10, color: DIM, marginLeft: 'auto' }}>
            выбрано {specTargets.length}/2
          </span>
        </div>
        <div
          data-spec-chips=""
          role="group"
          aria-label="Мышцы-цели специализации (1-2)"
          style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 6 }}
        >
          {specOptions.map((o) => {
            const selected = specTargets.includes(o.id);
            return (
              <button
                key={o.id}
                type="button"
                data-spec-muscle={o.id}
                aria-pressed={selected}
                aria-label={o.label}
                title={`${o.label} — цель специализации`}
                onClick={() => toggleSpecTarget(o.id)}
                style={{
                  padding: '6px 10px',
                  borderRadius: 8,
                  fontSize: 11,
                  cursor: 'pointer',
                  background: selected ? 'rgba(236,72,153,0.20)' : 'rgba(255,255,255,0.04)',
                  border: selected ? '1px solid #ec4899' : '1px solid rgba(255,255,255,0.10)',
                  color: selected ? '#f9a8d4' : '#fff',
                  fontWeight: selected ? 800 : 600,
                  minHeight: 44,
                }}
              >
                {selected ? '✓ ' : ''}
                {o.label}
              </button>
            );
          })}
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            data-bulk-action="spec-apply"
            aria-label={`Применить: специализация (${scopeRu})`}
            onClick={applySpec}
            style={{
              padding: '6px 12px',
              borderRadius: 8,
              fontSize: 11,
              cursor: 'pointer',
              background: 'rgba(236,72,153,0.12)',
              border: '1px solid rgba(236,72,153,0.25)',
              color: '#ec4899',
              fontWeight: 700,
              minHeight: 44,
            }}
          >
            Применить
          </button>
          <span style={{ fontSize: 10, color: DIM }}>
            {specTargets.length === 0
              ? '1-2 мышцы, доноры срежутся до MEV, цели + объём'
              : `Цели: ${specTargets.map((t) => MUSCLE_LABEL_RU[t] ?? t).join(', ')} · доноры до MEV, цели + объём`}
          </span>
        </div>
      </div>

      {/* PRO: taper */}
      <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 8, marginTop: 8 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(139,92,246,0.9)', marginBottom: 4 }}>
          📉 Taper/Pick
        </div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <NumericDraftInput
            ariaLabel="Taper недель"
            value={taperWeeks}
            min={1}
            max={3}
            integer
            live
            onCommit={(v) => {
              if (v !== undefined) setTaperWeeks(v);
            }}
            style={{
              width: 50,
              fontSize: 11,
              padding: '6px 8px',
              borderRadius: 6,
              background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
              color: 'var(--text, #f8fafc)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              textAlign: 'center',
            }}
          />
          <span style={{ fontSize: 11, color: DIM }}>нед</span>
          <button
            type="button"
            data-bulk-action="taper-apply"
            aria-label={`Применить taper: финальные ${taperEffWeeks} нед программы (вне выбранной области)`}
            onClick={applyTaper}
            style={{
              padding: '6px 12px',
              borderRadius: 8,
              fontSize: 11,
              cursor: 'pointer',
              background: 'rgba(139,92,246,0.12)',
              border: '1px solid rgba(139,92,246,0.25)',
              color: 'var(--accent-purple, #a78bfa)',
              fontWeight: 700,
              minHeight: 44,
            }}
          >
            Применить taper
          </button>
        </div>
        <div data-taper-hint="" style={{ fontSize: 10, color: DIM, marginTop: 4 }}>
          Taper режет финальные {taperEffWeeks} нед программы — не выбранный диапазон недель.
        </div>
      </div>

      {/* PRO: наследование */}
      <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 8, marginTop: 8 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(16,185,129,0.9)', marginBottom: 4 }}>
          🧬 Наследование блоков (base → custom)
        </div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <button
            type="button"
            data-bulk-action="inherit"
            aria-label={`Наследовать из недели 1 → пустые (${scopeRu})`}
            onClick={applyInherit}
            style={{
              padding: '6px 12px',
              borderRadius: 8,
              fontSize: 11,
              cursor: 'pointer',
              background: 'rgba(16,185,129,0.12)',
              border: '1px solid rgba(16,185,129,0.25)',
              color: '#10b981',
              fontWeight: 700,
              minHeight: 44,
            }}
          >
            Наследовать из недели 1 → пустые
          </button>
          <span style={{ fontSize: 10, color: DIM }}>Копирует упражнения недели 1 в пустые недели диапазона</span>
        </div>
      </div>

      <div style={{ fontSize: 11, color: DIM, marginTop: 8, fontStyle: 'italic' }}>
        PRO bulk использует effective объём, per-head, deload skip, кап 5/8. Темп/RIR — из RIR_MATRIX[goal][level].
      </div>
    </div>
  );
};
